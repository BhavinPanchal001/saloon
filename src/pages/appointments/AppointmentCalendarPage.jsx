import { businessDateKey } from "../../utils/businessDate";
import { useConfirm } from "../../components/ui/ConfirmProvider";
import React, { useState, useEffect, useMemo, useRef } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  Calendar as CalendarIcon,
  Clock,
  User,
  Scissors,
  Plus,
  CheckCircle,
  XCircle,
  AlertCircle,
  Trash2,
  X,
  CreditCard,
  Check,
  Filter,
  Edit2,
  Search,
} from "lucide-react";
import {
  fetchAppointmentsAPI,
  createAppointmentAPI,
  updateAppointmentAPI,
  updateAppointmentStatusAPI,
  deleteAppointmentAPI,
  fetchOutletsFromAPI,
  fetchAppointmentServices,
  fetchStaff,
  fetchCustomersAPI,
} from "../../services/api";
import { useAuthStore } from "../../stores/authStore";

function editTime(value) {
  const match = /^(\d{1,2}):([0-5]\d)\s*(am|pm)?$/i.exec(value || "");
  if (!match) return "";
  let hour = Number(match[1]);
  if (match[3]) hour = hour % 12 + (match[3].toLowerCase() === "pm" ? 12 : 0);
  return String(hour).padStart(2, "0") + ":" + match[2];
}

const eligibleStaff = (staff, outlet) => staff.employmentStatus !== "inactive" &&
  (!staff.assignedOutletId || String(staff.assignedOutletId) === String(outlet));
const eligibleService = (item, outlet) =>
  !item.outletIds?.length || item.outletIds.map(String).includes(String(outlet));

export function AppointmentCalendarPage() {
  const confirmAction = useConfirm();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const queryDate = searchParams.get("date");
  const queryOutletId = searchParams.get("outletId");
  const queryAppointmentId = searchParams.get("appointmentId");
  const querySearch = searchParams.get("search");

  const user = useAuthStore((state) => state.user);
  const [outlets, setOutlets] = useState([]);
  const [selectedOutlet, setSelectedOutlet] = useState(queryOutletId || user?.outlet_id || "");
  const [selectedDate, setSelectedDate] = useState(queryDate || businessDateKey());
  const [searchTerm, setSearchTerm] = useState(querySearch || "");
  const [highlightedAppointmentId, setHighlightedAppointmentId] = useState(queryAppointmentId ? Number(queryAppointmentId) : null);
  const [otherDatesMatch, setOtherDatesMatch] = useState(null);
  const [statusFilter, setStatusFilter] = useState("all");
  const [appointments, setAppointments] = useState([]);
  const [services, setServices] = useState([]);
  const [staffList, setStaffList] = useState([]);
  const latestLoad = useRef(0);
  const submission = useRef(null);
  const [saving, setSaving] = useState(false);
  const [optionsError, setOptionsError] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [editingAppointmentId, setEditingAppointmentId] = useState(null);
  const [error, setError] = useState("");

  const [formData, setFormData] = useState({
    customerId: "",
    customerName: "",
    customerPhone: "",
    outletId: "",
    serviceId: "",
    staffId: "",
    appointmentDate: businessDateKey(),
    startTime: "10:00",
    endTime: "",
    notes: "",
  });

  const [customerSuggestions, setCustomerSuggestions] = useState([]);
  const [showCustomerDropdown, setShowCustomerDropdown] = useState(false);

  const handleCustomerSearch = async (query) => {
    if (!query || query.trim().length < 2) {
      setCustomerSuggestions([]);
      setShowCustomerDropdown(false);
      return;
    }
    try {
      const res = await fetchCustomersAPI({ search: query });
      setCustomerSuggestions(res.customers || []);
      setShowCustomerDropdown(true);
    } catch (err) {
      console.error(err);
    }
  };

  // Sync with URL query parameter changes
  useEffect(() => {
    const qDate = searchParams.get("date");
    const qOutlet = searchParams.get("outletId");
    const qAppt = searchParams.get("appointmentId");
    const qSearch = searchParams.get("search");

    if (qDate && qDate !== selectedDate) setSelectedDate(qDate);
    if (qOutlet && String(qOutlet) !== String(selectedOutlet)) setSelectedOutlet(qOutlet);
    if (qAppt) setHighlightedAppointmentId(Number(qAppt));
    if (qSearch !== null && qSearch !== searchTerm) setSearchTerm(qSearch);
  }, [searchParams]);

  useEffect(() => {
    const initData = async () => {
      try {
        const [outletsRes, servicesRes, staffRes] = await Promise.all([
          fetchOutletsFromAPI(),
          fetchAppointmentServices(),
          fetchStaff(),
        ]);
        setOutlets(outletsRes || []);
        if (outletsRes?.length > 0) {
          const defaultOutlet = queryOutletId || selectedOutlet || user?.outlet_id || outletsRes[0].id;
          setSelectedOutlet(defaultOutlet);
          setFormData((prev) => ({ ...prev, outletId: defaultOutlet }));
        }
        setServices(servicesRes || []);
        setStaffList(staffRes || []);
      } catch (err) {
        setOptionsError(true);
        setLoading(false);
      }
    };
    initData();
  }, []);

  const loadAppointments = async () => {
    const version = ++latestLoad.current;
    setAppointments([]);
    setLoadError("");
    if (!selectedOutlet) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setOtherDatesMatch(null);
    try {
      const params = { outletId: selectedOutlet, date: selectedDate };
      if (searchTerm.trim()) {
        params.search = searchTerm.trim();
      }
      const data = await fetchAppointmentsAPI(params);
      if (version !== latestLoad.current) return;
      setAppointments(data || []);

      // If no appointments on selected date, but searchTerm is provided, check if client has appointments on other dates
      if ((!data || data.length === 0) && searchTerm.trim()) {
        try {
          const allDatesData = await fetchAppointmentsAPI({
            outletId: selectedOutlet,
            search: searchTerm.trim(),
          });
          if (version === latestLoad.current && allDatesData && allDatesData.length > 0) {
            setOtherDatesMatch(allDatesData[0]);
          }
        } catch {
          // ignore
        }
      }
    } catch (err) {
      if (version === latestLoad.current) setLoadError("Unable to load appointments. Please retry.");
    } finally {
      if (version === latestLoad.current) setLoading(false);
    }
  };

  useEffect(() => {
    loadAppointments();
  }, [selectedOutlet, selectedDate, searchTerm]);

  useEffect(() => {
    const refresh = () => { if (!showModal && selectedOutlet) loadAppointments(); };
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, [showModal, selectedOutlet, selectedDate, searchTerm]);

  // Smooth scroll to highlighted appointment if present
  useEffect(() => {
    if (highlightedAppointmentId && appointments.length > 0) {
      setTimeout(() => {
        const el = document.getElementById(`appointment-${highlightedAppointmentId}`);
        if (el) {
          el.scrollIntoView({ behavior: "smooth", block: "center" });
        }
      }, 300);
    }
  }, [highlightedAppointmentId, appointments]);

  const modalStaff = staffList.filter(st => eligibleStaff(st, formData.outletId));
  const modalServices = services.filter(item => eligibleService(item, formData.outletId));

  const openBookingModal = () => {
    submission.current = null;
    setError("");
    setEditingAppointmentId(null);
    const defaultOutlet = selectedOutlet || (outlets.length > 0 ? outlets[0].id : "");
    setFormData({
      customerId: "",
      customerName: "",
      customerPhone: "",
      outletId: defaultOutlet,
      serviceId: "",
      staffId: "",
      appointmentDate: selectedDate,
      startTime: "10:00",
      endTime: "",
      notes: "",
    });
    setShowModal(true);
  };

  const openEditModal = (apt) => {
    setError("");
    setEditingAppointmentId(apt.id);
    setFormData({
      customerId: apt.customer_id || "",
      customerName: apt.customer_name || "",
      customerPhone: apt.customer_phone || "",
      outletId: apt.outlet_id || selectedOutlet,
      serviceId: apt.service_id || "",
      staffId: apt.staff_id || "",
      appointmentDate: apt.appointment_date || selectedDate,
      startTime: editTime(apt.start_time),
      endTime: editTime(apt.end_time),
      notes: apt.notes || "",
    });
    setShowModal(true);
  };

  // Helper to calculate end time from start time and duration
  const autoCalculateEndTime = (startTimeStr, serviceIdVal) => {
    if (!startTimeStr || !serviceIdVal) return "";
    const selectedSrv = services.find((s) => String(s.id) === String(serviceIdVal));
    const duration = selectedSrv?.duration || 30;

    const parts = startTimeStr.split(":");
    const hours = parseInt(parts[0], 10) || 0;
    const minutes = parseInt(parts[1], 10) || 0;
    const totalMinutes = hours * 60 + minutes + duration;
    const endH = Math.floor(totalMinutes / 60) % 24;
    const endM = totalMinutes % 60;
    return `${String(endH).padStart(2, "0")}:${String(endM).padStart(2, "0")}`;
  };

  const handleServiceChange = (serviceIdVal) => {
    const calculated = autoCalculateEndTime(formData.startTime, serviceIdVal);
    setFormData((prev) => ({
      ...prev,
      serviceId: serviceIdVal,
      endTime: calculated,
    }));
  };

  const handleStartTimeChange = (timeVal) => {
    const calculated = autoCalculateEndTime(timeVal, formData.serviceId);
    setFormData((prev) => ({
      ...prev,
      startTime: timeVal,
      endTime: calculated,
    }));
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setError("");
    const targetOutlet = formData.outletId || selectedOutlet;
    if (!targetOutlet) {
      setError("Please select an outlet.");
      return;
    }
    if (saving) return;
    const payload = {
      ...formData, outletId: targetOutlet, customerName: formData.customerName.trim(),
      customerPhone: formData.customerPhone.trim(), customerId: formData.customerId || null,
      serviceId: formData.serviceId || null, staffId: formData.staffId || null,
    };
    if (!payload.customerName || !payload.customerPhone) {
      setError("Enter the client name and phone number.");
      return;
    }
    setSaving(true);
    try {
      if (editingAppointmentId) {
        await updateAppointmentAPI(editingAppointmentId, payload);
      } else {
        const signature = JSON.stringify(payload);
        if (submission.current?.signature !== signature) {
          submission.current = { signature, id: crypto.randomUUID() };
        }
        await createAppointmentAPI({ ...payload, requestId: submission.current.id });
      }
      setShowModal(false);
      loadAppointments();
    } catch (err) {
      setError(err.message || "Failed to save appointment.");
    } finally {
      setSaving(false);
    }
  };

  const handleAssignStaff = async (id, staffId) => {
    try {
      await updateAppointmentAPI(id, { staffId: staffId && staffId !== "" ? Number(staffId) : null });
      loadAppointments();
    } catch (err) {
      alert(err.message || "Failed to assign staff.");
    }
  };

  const handleStatusChange = async (id, status) => {
    try {
      await updateAppointmentStatusAPI(id, status);
      loadAppointments();
    } catch (err) {
      alert(err.message || "Failed to update status.");
    }
  };

  const handleDelete = async (id) => {
    if (!await confirmAction("Are you sure you want to delete this appointment?")) return;
    try {
      await deleteAppointmentAPI(id);
      loadAppointments();
    } catch (err) {
      alert(err.message || "Failed to delete appointment.");
    }
  };

  const handleBillInPOS = (apt) => {
    navigate("/pos", {
      state: {
        customerName: apt.customer_name,
        customerPhone: apt.customer_phone,
        serviceId: apt.service_id,
        appointmentId: apt.id,
      },
    });
  };

  const getStatusColor = (status) => {
    switch (status) {
      case "requested":
        return "bg-purple-50 text-purple-700 border-purple-200";
      case "confirmed":
        return "bg-indigo-50 text-indigo-700 border-indigo-200";
      case "in_progress":
        return "bg-amber-50 text-amber-700 border-amber-200";
      case "completed":
        return "bg-emerald-50 text-emerald-700 border-emerald-200";
      case "cancelled":
        return "bg-rose-50 text-rose-700 border-rose-200";
      default:
        return "bg-slate-100 text-slate-700 border-slate-200";
    }
  };

  const filteredAppointments = useMemo(() => {
    let result = appointments;
    if (statusFilter !== "all") {
      result = result.filter((a) => a.status === statusFilter);
    }
    if (searchTerm.trim()) {
      const q = searchTerm.toLowerCase().trim();
      result = result.filter(
        (a) =>
          (a.customer_name && a.customer_name.toLowerCase().includes(q)) ||
          (a.customer_phone && a.customer_phone.toLowerCase().includes(q)) ||
          (a.service?.service_name && a.service.service_name.toLowerCase().includes(q))
      );
    }
    return result;
  }, [appointments, statusFilter, searchTerm]);

  const requestedCount = useMemo(
    () => appointments.filter((a) => a.status === "requested").length,
    [appointments]
  );

  return (
    <div className="space-y-3">
      {/* Compact Header */}
      <div className="glass-card flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-base font-semibold flex items-center gap-2">
            <CalendarIcon className="w-4 h-4 text-[var(--ui-accent)]" /> Appointment Calendar
          </h1>
          <p className="text-xs text-[var(--ui-muted)]">
            Book, track, and manage client salon appointments and stylist availability.
          </p>
        </div>
        <button type="button" className="btn-premium-secondary" disabled={loading}
          onClick={() => selectedOutlet && !optionsError ? loadAppointments() : window.location.reload()}>
          Refresh
        </button>
        <button
          disabled={optionsError || !outlets.length}
          onClick={openBookingModal}
          className="btn-premium-primary"
        >
          <Plus className="w-4 h-4" /> Book Appointment
        </button>
      </div>

      {/* Control & Filter Bar */}
      <div className="glass-card flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 flex-1">
          <div>
            <label className="premium-label">
              Select Outlet
            </label>
            <select
              value={selectedOutlet}
              onChange={(e) => setSelectedOutlet(e.target.value)}
              className="premium-input min-w-[170px]"
            >
              {outlets.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-500 uppercase mb-1">
              Date
            </label>
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => {
                setSelectedDate(e.target.value);
                setHighlightedAppointmentId(null);
              }}
              className="px-3.5 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-700 focus:outline-none focus:border-indigo-500"
            />
          </div>

          {/* Search Filter by Client Name/Phone */}
          <div className="min-w-[200px] flex-1 max-w-xs">
            <label className="block text-xs font-semibold text-slate-500 uppercase mb-1">
              Search Client
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                placeholder="Name or phone..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-9 pr-8 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-700 focus:outline-none focus:border-indigo-500"
              />
              {searchTerm && (
                <button
                  type="button"
                  onClick={() => setSearchTerm("")}
                  className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Status Filter Pills */}
        <div className="flex flex-wrap items-center gap-1.5 bg-slate-50 p-1.5 rounded-xl border border-slate-100">
          {[
            { id: "all", label: "All" },
            { id: "requested", label: `Requested ${requestedCount > 0 ? `(${requestedCount})` : ""}` },
            { id: "confirmed", label: "Confirmed" },
            { id: "in_progress", label: "In Progress" },
            { id: "completed", label: "Completed" },
            { id: "cancelled", label: "Cancelled" },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setStatusFilter(tab.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                statusFilter === tab.id
                  ? "bg-white text-indigo-600 shadow-sm border border-slate-200/60"
                  : "text-slate-500 hover:text-slate-800"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Suggested Appointment on Another Date Banner */}
      {otherDatesMatch && (
        <div className="flex items-center justify-between gap-3 bg-indigo-50 border border-indigo-200 rounded-2xl p-4 text-sm text-indigo-950 shadow-xs animate-fade-in">
          <div className="flex items-center gap-3 min-w-0">
            <CalendarIcon className="w-5 h-5 text-indigo-600 shrink-0" />
            <span className="truncate">
              Found booking for <strong>{otherDatesMatch.customer_name}</strong> on{" "}
              <strong>{otherDatesMatch.appointment_date}</strong> (current view is {selectedDate}).
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              setSelectedDate(otherDatesMatch.appointment_date);
              setHighlightedAppointmentId(otherDatesMatch.id);
            }}
            className="px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold rounded-xl text-xs transition-colors shrink-0 shadow-xs"
          >
            Switch to {otherDatesMatch.appointment_date}
          </button>
        </div>
      )}

      {/* Appointment Table */}
      {optionsError || loadError ? (
        <div role="alert" className="p-4 text-red-600">{optionsError ? "Could not load the calendar options." : loadError} Use Refresh to try again.</div>
      ) : loading ? (
        <div className="glass-card text-center py-8 text-xs text-[var(--ui-muted)]">Loading appointments...</div>
      ) : filteredAppointments.length === 0 ? (
        <div className="glass-card p-8 text-center">
          <CalendarIcon className="w-8 h-8 text-[var(--ui-muted)] mx-auto mb-2 opacity-60" />
          <h3 className="text-sm font-semibold">No Appointments Found</h3>
          <p className="text-xs text-[var(--ui-muted)] mt-1">
            There are no bookings matching the selected date, outlet, and filters.
          </p>
          {searchTerm && (
            <button
              type="button"
              onClick={() => setSearchTerm("")}
              className="mt-2.5 text-xs text-[var(--ui-accent)] font-semibold hover:underline"
            >
              Clear Search Filter
            </button>
          )}
        </div>
      ) : (
        <div className="table-container">
          <div className="overflow-x-auto">
            <table className="premium-table">
              <thead>
                <tr>
                  <th>Time</th>
                  <th>Client</th>
                  <th>Service</th>
                  <th>Employee</th>
                  <th>Status</th>
                  <th className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredAppointments.map((apt) => {
                  const isHighlighted = highlightedAppointmentId === apt.id;
                  return (
                    <tr
                      key={apt.id}
                      id={`appointment-${apt.id}`}
                      className={isHighlighted ? "bg-[var(--ui-accent-soft)]" : ""}
                    >
                      <td className="whitespace-nowrap tabular-nums">
                        <div className="flex items-center gap-1.5 font-semibold">
                          <Clock className="w-3.5 h-3.5 text-[var(--ui-accent)] shrink-0" />
                          <span>{apt.start_time}</span>
                          {apt.end_time && (
                            <span className="text-[var(--ui-muted)] font-normal">- {apt.end_time}</span>
                          )}
                        </div>
                        {isHighlighted && (
                          <span className="mt-1 inline-block px-1.5 py-0.5 rounded text-[10px] font-bold bg-[var(--ui-accent)] text-white">
                            Selected
                          </span>
                        )}
                      </td>

                      <td>
                        <div className="font-semibold text-[var(--ui-text)]">{apt.customer_name}</div>
                        <div className="text-[11px] text-[var(--ui-muted)] tabular-nums">{apt.customer_phone}</div>
                        {apt.notes && (
                          <div className="text-[11px] text-[var(--ui-muted)] italic mt-0.5 max-w-[220px] truncate" title={apt.notes}>
                            "{apt.notes}"
                          </div>
                        )}
                      </td>

                      <td>
                        {apt.service ? (
                          <div>
                            <div className="font-medium text-[var(--ui-text)] flex items-center gap-1.5">
                              <Scissors className="w-3.5 h-3.5 text-[var(--ui-accent)] shrink-0" />
                              <span>{apt.service.service_name}</span>
                            </div>
                            <div className="text-[11px] text-[var(--ui-muted)] tabular-nums">
                              RM {apt.service.price} • {apt.service.duration || 30}m
                            </div>
                          </div>
                        ) : (
                          <span className="text-[var(--ui-muted)]">—</span>
                        )}
                      </td>

                      <td>
                        <select
                          value={apt.staff_id || ""}
                          onChange={(e) => handleAssignStaff(apt.id, e.target.value)}
                          className="rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface)] text-[var(--ui-text)] text-xs font-medium py-1 px-2 max-w-[165px] focus:outline-none focus:border-[var(--ui-accent)]"
                        >
                          <option value="">-- Assign Employee --</option>
                          {apt.staff_id && !staffList.some(st => st.id === apt.staff_id && eligibleStaff(st, apt.outlet_id)) && (
                            <option value={apt.staff_id} disabled>{apt.staff?.first_name || "Assigned staff"} (unavailable)</option>
                          )}
                          {staffList.filter(st => eligibleStaff(st, apt.outlet_id)).map((st) => (
                            <option key={st.id} value={st.id}>
                              {st.name} {st.role ? `(${st.role})` : ""}
                            </option>
                          ))}
                        </select>
                      </td>

                      <td>
                        <div className="flex items-center gap-1.5">
                          <select
                            value={apt.status}
                            onChange={(e) => handleStatusChange(apt.id, e.target.value)}
                            className={`rounded-lg border px-2 py-1 text-xs font-semibold ${getStatusColor(apt.status)}`}
                          >
                            <option value="requested">Requested</option>
                            <option value="confirmed">Confirmed</option>
                            <option value="in_progress">In Progress</option>
                            <option value="completed">Completed</option>
                            <option value="cancelled">Cancelled</option>
                            <option value="no_show">No Show</option>
                          </select>

                          {apt.status === "requested" && (
                            <button
                              onClick={() => handleStatusChange(apt.id, "confirmed")}
                              className="inline-flex items-center gap-1 px-2 py-1 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors"
                              title="Accept Online Booking"
                            >
                              <Check className="w-3 h-3" /> Accept
                            </button>
                          )}
                        </div>
                      </td>

                      <td className="text-right whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            onClick={() => handleBillInPOS(apt)}
                            className="p-2 text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 rounded-lg transition-colors"
                            title="Bill at POS"
                          >
                            <CreditCard className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => openEditModal(apt)}
                            className="p-2 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                            title="Edit / Reschedule Appointment"
                          >
                            <Edit2 className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => handleDelete(apt.id)}
                            className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
                            title="Delete appointment"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Booking / Edit Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4 sm:p-6 overflow-y-auto">
          <div className="bg-white rounded-3xl shadow-2xl border border-slate-100 max-w-lg w-full my-8 max-h-[88vh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            {/* Modal Header (Fixed) */}
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between shrink-0 bg-white">
              <div>
                <h3 className="text-lg font-bold text-slate-800">
                  {editingAppointmentId ? "Edit / Reschedule Appointment" : "New Appointment Booking"}
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  {editingAppointmentId
                    ? "Update appointment details, employee, or scheduled time"
                    : "Fill in client details and reserve a salon slot"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-xl transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body (Scrollable Form) */}
            <form onSubmit={handleSave} className="flex flex-col flex-1 overflow-hidden">
              <div className="p-6 overflow-y-auto space-y-4 flex-1">
                {error && (
                  <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-600 text-sm font-medium">
                    {error}
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-slate-600 uppercase mb-1.5">
                    Outlet *
                  </label>
                  <select
                    required
                    value={formData.outletId}
                    onChange={(e) => {
                      const outletId = e.target.value;
                      setFormData(prev => ({
                        ...prev, outletId, staffId: "", serviceId: "", endTime: "",
                      }));
                    }}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm bg-white font-medium text-slate-700 focus:outline-none focus:border-indigo-500 shadow-sm"
                  >
                    <option value="">Select Outlet</option>
                    {outlets.filter(o => o.status === "active").map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="relative">
                  <label className="block text-xs font-semibold text-slate-600 uppercase mb-1.5">
                    Customer Name *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Type name or search CRM client..."
                    value={formData.customerName}
                    onChange={(e) => {
                      const val = e.target.value;
                      setFormData({ ...formData, customerName: val, customerId: "" });
                      handleCustomerSearch(val);
                    }}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-indigo-500 shadow-sm"
                  />

                  {/* Autocomplete Dropdown */}
                  {showCustomerDropdown && customerSuggestions.length > 0 && (
                    <div className="absolute left-0 right-0 top-full mt-1 z-30 bg-white rounded-xl shadow-xl border border-slate-200 overflow-hidden max-h-40 overflow-y-auto">
                      {customerSuggestions.map((c) => (
                        <div
                          key={c.id}
                          onClick={() => {
                            setFormData({
                              ...formData,
                              customerId: c.id,
                              customerName: c.name,
                              customerPhone: c.phone,
                            });
                            setShowCustomerDropdown(false);
                          }}
                          className="p-2.5 hover:bg-indigo-50 cursor-pointer transition-colors border-b border-slate-100 last:border-0 flex items-center justify-between text-xs"
                        >
                          <div>
                            <p className="font-bold text-slate-800">{c.name}</p>
                            <p className="text-slate-500 text-[11px]">{c.phone}</p>
                          </div>
                          <span className="text-[10px] font-bold text-amber-700 bg-amber-50 px-2 py-0.5 rounded-md border border-amber-200">
                            {c.loyalty_points || 0} pts
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 uppercase mb-1.5">
                    Phone Number *
                  </label>
                  <input
                    type="tel"
                    required
                    placeholder="e.g. 9876543210"
                    value={formData.customerPhone}
                    onChange={(e) => {
                      const val = e.target.value;
                      setFormData({ ...formData, customerPhone: val });
                      handleCustomerSearch(val);
                    }}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-indigo-500 shadow-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 uppercase mb-1.5">
                    Service
                  </label>
                  <select
                    value={formData.serviceId}
                    onChange={(e) => handleServiceChange(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm bg-white font-medium text-slate-700 focus:outline-none focus:border-indigo-500 shadow-sm"
                  >
                    <option value="">Select Service</option>
                    {formData.serviceId && !modalServices.some(item => String(item.id) === String(formData.serviceId)) && (
                      <option disabled value={formData.serviceId}>Previous service (unavailable)</option>
                    )}
                    {modalServices.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} (RM {s.outletPrices?.[formData.outletId] ?? s.price} • {s.duration || 30} min)
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 uppercase mb-1.5">
                    Assigned Employee
                  </label>
                  <select
                    value={formData.staffId}
                    onChange={(e) => setFormData({ ...formData, staffId: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm bg-white font-medium text-slate-700 focus:outline-none focus:border-indigo-500 shadow-sm"
                  >
                    <option value="">-- Select Employee (Optional) --</option>
                    {formData.staffId && !modalStaff.some(item => String(item.id) === String(formData.staffId)) && (
                      <option disabled value={formData.staffId}>Previous employee (unavailable)</option>
                    )}
                    {modalStaff.map((st) => (
                      <option key={st.id} value={st.id}>
                        {st.name} {st.role ? `(${st.role})` : ""}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 uppercase mb-1.5">
                      Date *
                    </label>
                    <input
                      type="date"
                      required
                      value={formData.appointmentDate}
                      onChange={(e) =>
                        setFormData({ ...formData, appointmentDate: e.target.value })
                      }
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-indigo-500 shadow-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 uppercase mb-1.5">
                      Start Time *
                    </label>
                    <input
                      type="time"
                      required
                      value={formData.startTime}
                      onChange={(e) => handleStartTimeChange(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-indigo-500 shadow-sm"
                    />
                  </div>
                </div>

                {formData.endTime && (
                  <div className="text-xs text-indigo-700 bg-indigo-50/80 border border-indigo-200 px-3.5 py-2.5 rounded-xl flex items-center gap-2 font-medium">
                    <Clock className="w-4 h-4 text-indigo-600 shrink-0" />
                    <span>Estimated Completion: <strong>{formData.endTime}</strong></span>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-slate-600 uppercase mb-1.5">
                    Notes & Special Requests
                  </label>
                  <textarea
                    rows="2"
                    placeholder="Allergies, preferences, stylist notes..."
                    value={formData.notes}
                    onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-indigo-500 shadow-sm resize-none"
                  ></textarea>
                </div>
              </div>

              {/* Modal Footer (Fixed at bottom) */}
              <div className="px-6 py-4 border-t border-slate-100 bg-slate-50/80 flex items-center justify-end gap-3 shrink-0 rounded-b-3xl">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-5 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-200/60 rounded-xl transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit" disabled={saving}
                  className="px-6 py-2.5 text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl shadow-md hover:shadow-indigo-200 transition-all cursor-pointer"
                >
                  {editingAppointmentId ? "Update Appointment" : "Confirm Booking"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}



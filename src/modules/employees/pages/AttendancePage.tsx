import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Calendar,
  MoreHorizontal,
  UserPlus,
  Users,
  UserCheck,
  UserX,
  Clock,
  LogIn,
  LogOut,
  Coffee,
  type LucideIcon,
} from "lucide-react";
import { useAuthStore } from "../../../stores/authStore";
import {
  fetchAttendanceData,
  markAttendance,
  checkInStaff,
  checkOutStaff,
  breakInStaff,
  breakOutStaff,
} from "../../../services/api";
import { PageHeader } from "../../../components/ui/PageHeader";
import { ListStatsBar, ListFilterBar } from "../../../components/ui/ListLayout";
import { CheckInOutModal } from "../components/CheckInOutModal";
import { useToastStore } from "../../../stores/toastStore";

interface BreakRecord {
  in: string;
  out: string | null;
}

interface AttendanceMember {
  id: string;
  name: string;
  role?: string;
  attendanceStatus: string;
  assignedOutletName?: string;
  checkIn: { timestamp: string; photo?: string; isLate?: boolean; lateMinutes?: number } | null;
  checkOut: { timestamp: string; photo?: string; isEarlyCheckout?: boolean; earlyMinutes?: number } | null;
  breaks: BreakRecord[];
  hasActiveContract?: boolean;
  contractStatus?: string;
  contractCode?: string;
  contractTitle?: string;
  shiftName?: string | null;
  shiftStartTime?: string | null;
  shiftEndTime?: string | null;
  gracePeriod?: number;
  breakDuration?: number;
  workWeekName?: string | null;
  operationalDays?: string[];
  isWorkingDay?: boolean;
  isWeeklyOff?: boolean;
}

interface StatCard {
  label: string;
  value: number;
  Icon: LucideIcon;
  color: string;
  iconBg: string;
}

export default function AttendancePage() {
  const user = useAuthStore((state) => state.user);
  const navigate = useNavigate();
  const toast = useToastStore();
  const malaysiaToday = () => new Date(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kuala_Lumpur' }).format(new Date()) + 'T00:00:00');
  const [date, setDate] = useState(malaysiaToday);
  const [attendance, setAttendance] = useState<AttendanceMember[]>([]);
  const [loading, setLoading] = useState(true);

  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [modalAction, setModalAction] = useState<"check-in" | "check-out" | "break-in" | "break-out">("check-in");
  const [selectedStaff, setSelectedStaff] = useState<AttendanceMember | null>(null);
  const [isToday, setIsToday] = useState(true);
  const [filterActiveContract, setFilterActiveContract] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("");

  useEffect(() => {
    const handleClickOutside = () => setOpenMenuId(null);
    window.addEventListener("click", handleClickOutside);
    return () => window.removeEventListener("click", handleClickOutside);
  }, []);

  const formatDateLabel = (d: Date) => {
    return new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).format(d);
  };

  const formatDateKey = (d: Date) => {
    // Use local date for the key to avoid UTC shifts
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  };

  const loadAttendance = async () => {
    setLoading(true);
    try {
      const data = await fetchAttendanceData({
        date: formatDateKey(date),
        outletId: (user?.role === "admin" || user?.role === "super_admin") ? undefined : user?.outlet_id,
      });
      setAttendance(data);
      const today = malaysiaToday();
      today.setHours(0, 0, 0, 0);
      setIsToday(formatDateKey(date) === formatDateKey(today));
    } catch (error) {
      console.error("Failed to load attendance", error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAttendance();
  }, [date, user]);

  const handleMark = async (staffId: string, status: string) => {
    const targetStaff = attendance.find((s) => s.id === staffId);
    if (targetStaff && targetStaff.hasActiveContract === false) {
      toast.error(`Cannot mark attendance for ${targetStaff.name}. Active contract required.`);
      return;
    }
    try {
      await markAttendance({
        staffId,
        date: formatDateKey(date),
        status,
      });
      setOpenMenuId(null);
      await loadAttendance();
    } catch (error) {
      console.error("Failed to mark attendance", error);
      toast.error("Failed to mark attendance");
    }
  };

  const openCheckInModal = (member: AttendanceMember) => {
    if (member.hasActiveContract === false) {
      toast.error(`Cannot check in ${member.name}. Active contract required.`);
      return;
    }
    setSelectedStaff(member);
    setModalAction("check-in");
    setModalOpen(true);
  };

  const openCheckOutModal = (member: AttendanceMember) => {
    if (member.hasActiveContract === false) {
      toast.error(`Cannot check out ${member.name}. Active contract required.`);
      return;
    }
    setSelectedStaff(member);
    setModalAction("check-out");
    setModalOpen(true);
  };

  const openBreakInModal = (member: AttendanceMember) => {
    if (member.hasActiveContract === false) {
      toast.error(`Cannot start break for ${member.name}. Active contract required.`);
      return;
    }
    setSelectedStaff(member);
    setModalAction("break-in");
    setModalOpen(true);
  };

  const openBreakOutModal = (member: AttendanceMember) => {
    if (member.hasActiveContract === false) {
      toast.error(`Cannot end break for ${member.name}. Active contract required.`);
      return;
    }
    setSelectedStaff(member);
    setModalAction("break-out");
    setModalOpen(true);
  };

  const handleCheckInSubmit = async (photoData: string) => {
    if (!selectedStaff) return;
    try {
      await checkInStaff({
        staffId: selectedStaff.id,
        date: formatDateKey(date),
        photoData,
      });
      toast.success(`${selectedStaff.name} checked in successfully`);
      setModalOpen(false);
      await loadAttendance();
    } catch (error) {
      toast.error("Failed to check in");
      console.error("Failed to check in", error);
    }
  };

  const handleCheckOutSubmit = async (photoData: string) => {
    if (!selectedStaff) return;
    try {
      await checkOutStaff({
        staffId: selectedStaff.id,
        date: formatDateKey(date),
        photoData,
      });
      toast.success(`${selectedStaff.name} checked out successfully`);
      setModalOpen(false);
      await loadAttendance();
    } catch (error) {
      toast.error("Failed to check out");
      console.error("Failed to check out", error);
    }
  };

  const handleBreakInSubmit = async (photoData: string) => {
    if (!selectedStaff) return;
    try {
      await breakInStaff({
        staffId: selectedStaff.id,
        date: formatDateKey(date),
        photoData,
      });
      toast.success(`${selectedStaff.name} break started`);
      setModalOpen(false);
      await loadAttendance();
    } catch (error) {
      toast.error("Failed to start break");
      console.error("Failed to break in", error);
    }
  };

  const handleBreakOutSubmit = async (photoData: string) => {
    if (!selectedStaff) return;
    try {
      await breakOutStaff({
        staffId: selectedStaff.id,
        date: formatDateKey(date),
        photoData,
      });
      toast.success(`${selectedStaff.name} break ended`);
      setModalOpen(false);
      await loadAttendance();
    } catch (error) {
      toast.error("Failed to end break");
      console.error("Failed to break out", error);
    }
  };

  const formatTime = (timestamp: string) => {
    return new Date(timestamp).toLocaleTimeString("en-GB", { timeZone: "Asia/Kuala_Lumpur", hour: "2-digit", minute: "2-digit" });
  };

  const isOnBreak = (member: AttendanceMember) => {
    const lastBreak = member.breaks[member.breaks.length - 1];
    return lastBreak && !lastBreak.out;
  };

  const contractFilteredAttendance = filterActiveContract
    ? attendance.filter((m) => m.hasActiveContract !== false)
    : attendance;

  const displayedAttendance = contractFilteredAttendance.filter((member) => {
    const q = searchQuery.trim().toLowerCase();
    const matchesSearch =
      !q ||
      member.name.toLowerCase().includes(q) ||
      (member.role || "").toLowerCase().includes(q) ||
      (member.assignedOutletName || "").toLowerCase().includes(q);
    if (!matchesSearch) return false;
    if (!statusFilter) return true;
    if (statusFilter === "off_leave") {
      return member.attendanceStatus === "paid_leave" || member.attendanceStatus === "weekly_off" || Boolean(member.isWeeklyOff);
    }
    return member.attendanceStatus === statusFilter;
  });

  const stats = contractFilteredAttendance.reduce(
    (acc, member) => {
      if (member.hasActiveContract === false) {
        acc.noContract++;
        return acc;
      }
      if (member.attendanceStatus === "present") acc.present++;
      else if (member.attendanceStatus === "absent") acc.absent++;
      else if (member.attendanceStatus === "half_day") acc.halfDay++;
      else if (member.attendanceStatus === "paid_leave") acc.paidLeave++;
      else if (member.attendanceStatus === "weekly_off" || member.isWeeklyOff) acc.weeklyOff++;
      return acc;
    },
    { present: 0, absent: 0, halfDay: 0, paidLeave: 0, weeklyOff: 0, noContract: 0 }
  );

  return (
    <div className="space-y-3">
      <PageHeader
        eyebrow="Team & HR"
        title="Attendance Tracking"
        description="Mark and monitor daily attendance strictly according to each employee's active contract."
        action={
          <div className="flex items-center gap-2">
            {/* Date picker with prev/next navigation */}
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  const prev = new Date(date);
                  prev.setDate(prev.getDate() - 1);
                  setDate(prev);
                }}
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface)] text-[var(--ui-muted)] hover:text-[var(--ui-text)] transition-colors"
                title="Previous day"
              >
                ‹
              </button>
              <label className="relative cursor-pointer">
                <input
                  type="date"
                  value={formatDateKey(date)}
                  max={formatDateKey(malaysiaToday())}
                  onChange={(e) => {
                    if (e.target.value) {
                      const [y, m, d] = e.target.value.split("-").map(Number);
                      setDate(new Date(y, m - 1, d));
                    }
                  }}
                  className="absolute inset-0 cursor-pointer opacity-0"
                />
                <span className="btn-premium-outline flex items-center gap-2 whitespace-nowrap">
                  <Calendar className="h-3.5 w-3.5" />
                  {formatDateLabel(date)}
                </span>
              </label>
              <button
                type="button"
                onClick={() => {
                  const next = new Date(date);
                  next.setDate(next.getDate() + 1);
                  const today = malaysiaToday();
                  today.setHours(0, 0, 0, 0);
                  if (next <= today) setDate(next);
                }}
                disabled={formatDateKey(date) === formatDateKey(malaysiaToday())}
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface)] text-[var(--ui-muted)] hover:text-[var(--ui-text)] transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
                title="Next day"
              >
                ›
              </button>
            </div>
          </div>
        }
      />

      <ListStatsBar
        items={[
          { label: "Present", value: stats.present, tone: "success" },
          { label: "Absent", value: stats.absent, tone: "danger" },
          { label: "Half Day", value: stats.halfDay, tone: "warning" },
          { label: "Weekly Off / Leave", value: stats.weeklyOff + stats.paidLeave, tone: "accent" },
        ]}
      />

      <ListFilterBar
        searchValue={searchQuery}
        onSearchChange={setSearchQuery}
        searchPlaceholder="Search employee name, role or outlet..."
        statusOptions={[
          { value: "", label: "All", count: contractFilteredAttendance.length },
          { value: "present", label: "Present", count: stats.present },
          { value: "absent", label: "Absent", count: stats.absent },
          { value: "half_day", label: "Half Day", count: stats.halfDay },
          { value: "off_leave", label: "Off / Leave", count: stats.weeklyOff + stats.paidLeave },
        ]}
        statusValue={statusFilter}
        onStatusChange={setStatusFilter}
        rightSlot={
          <button
            type="button"
            onClick={() => setFilterActiveContract(!filterActiveContract)}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap ${
              filterActiveContract
                ? "bg-[var(--ui-accent)] text-white border-[var(--ui-accent)]"
                : "bg-[var(--ui-surface)] text-[var(--ui-text)] border-[var(--ui-border)] hover:border-[var(--ui-accent)]"
            }`}
          >
            {filterActiveContract ? "Active Contract Only" : "All Staff"}
          </button>
        }
      />

      {/* Staff list */}
      <div className="glass-card !p-0 overflow-hidden">
        {/* Table header */}
        <div className="flex items-center justify-between px-6 py-3 border-b border-navy-50/50 bg-navy-900/[0.03]">
          <span className="text-[10px] font-black uppercase tracking-[0.2em] text-navy-400">Staff & Contract Shift Details</span>
          <span className="text-[10px] font-black uppercase tracking-[0.2em] text-navy-400">Actions</span>
        </div>

        {loading ? (
          <div className="py-12 text-center text-sm text-navy-400">Loading attendance data...</div>
        ) : displayedAttendance.length === 0 ? (
          <div className="py-12 text-center text-sm text-navy-400">
            {filterActiveContract ? "No staff with an active contract found for this date." : "No staff found for this date."}
          </div>
        ) : (
          <div className="divide-y divide-navy-50/50">
            {displayedAttendance.map((member) => {
              const isContractActive = member.hasActiveContract !== false;
              const elapsed = member.checkIn ? Date.now() - Date.parse(member.checkIn.timestamp) : Infinity;
              const canFinishShift = member.checkIn && !member.checkOut && elapsed >= 0 && elapsed < 48 * 3600000;

              return (
                <div
                  key={member.id}
                  style={{ zIndex: openMenuId === member.id ? 50 : 1 }}
                  className={`relative flex items-center justify-between px-6 py-4 transition-colors hover:bg-white/50 ${
                    !isContractActive ? "bg-slate-50/70" : member.isWeeklyOff ? "bg-indigo-50/20" : ""
                  }`}
                >
                  <div className="flex flex-col gap-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className={`text-sm font-bold ${isContractActive ? "text-navy-900" : "text-slate-500"}`}>
                        {member.name}
                      </span>
                      {member.role && (
                        <span className="text-xs text-navy-400 font-medium">({member.role})</span>
                      )}
                      {isContractActive ? (
                        <span className="inline-flex items-center rounded-md bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700 border border-emerald-200/60">
                          Active Contract
                        </span>
                      ) : (
                        <span className="inline-flex items-center rounded-md bg-rose-50 px-2 py-0.5 text-[10px] font-bold text-rose-600 border border-rose-200/60">
                          No Active Contract
                        </span>
                      )}
                      {member.isWeeklyOff && (
                        <span className="inline-flex items-center rounded-md bg-indigo-50 px-2 py-0.5 text-[10px] font-bold text-indigo-700 border border-indigo-200/60">
                          Weekly Off (Contract)
                        </span>
                      )}
                      {member.checkIn?.isLate && (
                        <span className="inline-flex items-center rounded-md bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-700 border border-amber-200/60">
                          Late ({member.checkIn.lateMinutes}m)
                        </span>
                      )}
                      {member.checkOut?.isEarlyCheckout && (
                        <span className="inline-flex items-center rounded-md bg-orange-50 px-2 py-0.5 text-[10px] font-bold text-orange-700 border border-orange-200/60">
                          Early ({member.checkOut.earlyMinutes}m)
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2 flex-wrap text-xs text-navy-500">
                      <span
                        className={`text-[11px] font-bold uppercase tracking-wide ${
                          member.attendanceStatus === "not_marked"
                            ? "text-slate-400"
                            : member.attendanceStatus === "present"
                            ? "text-emerald-600"
                            : member.attendanceStatus === "absent"
                            ? "text-rose-500"
                            : member.attendanceStatus === "half_day"
                            ? "text-amber-600"
                            : member.attendanceStatus === "weekly_off"
                            ? "text-indigo-600"
                            : "text-indigo-600"
                        }`}
                      >
                        {member.attendanceStatus === "not_marked"
                          ? "Not Marked"
                          : member.attendanceStatus.replace("_", " ")}
                      </span>

                      {member.shiftName && (
                        <span className="text-[11px] text-slate-500 font-medium">
                          · Shift: <strong className="text-navy-700">{member.shiftName}</strong> ({member.shiftStartTime || '--:--'} - {member.shiftEndTime || '--:--'})
                        </span>
                      )}

                      {member.workWeekName && (
                        <span className="text-[11px] text-slate-400">· {member.workWeekName}</span>
                      )}

                      {member.assignedOutletName && (
                        <span className="text-[11px] text-slate-400">· {member.assignedOutletName}</span>
                      )}

                      {/* Check-in/Check-out times */}
                      {member.checkIn && (
                        <span className="text-[11px] text-emerald-600 font-medium">
                          · In: {formatTime(member.checkIn.timestamp)}
                        </span>
                      )}
                      {member.checkOut && (
                        <span className="text-[11px] text-orange-600 font-medium">
                          · Out: {formatTime(member.checkOut.timestamp)}
                        </span>
                      )}

                      {/* Break records */}
                      {member.breaks.map((breakRecord, index) => (
                        <span key={index} className="text-[11px] text-amber-600 font-medium">
                          · Break {index + 1}: {formatTime(breakRecord.in)} - {breakRecord.out ? formatTime(breakRecord.out) : "ongoing"}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    {!isContractActive ? (
                      <div className="flex items-center gap-2">
                        <span className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50/80 px-3 py-1.5 text-xs font-bold text-rose-600">
                          <UserX className="h-3.5 w-3.5" />
                          Attendance Disabled
                        </span>
                        <button
                          type="button"
                          onClick={() => navigate('/contracts')}
                          className="px-2.5 py-1 text-[11px] font-bold text-navy-600 hover:text-navy-900 border border-slate-200 rounded-lg bg-white"
                        >
                          Add Contract
                        </button>
                      </div>
                    ) : (
                      <>
                        {/* Check In Button */}
                        {isToday && !member.checkIn && (
                          <button
                            onClick={() => openCheckInModal(member)}
                            className="flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-bold text-white transition-all hover:bg-emerald-700 active:scale-95 shadow-md shadow-emerald-600/20"
                          >
                            <LogIn className="h-3.5 w-3.5" />
                            Check In
                          </button>
                        )}

                        {/* Check Out Button */}
                        {canFinishShift && (
                          <button
                            onClick={() => openCheckOutModal(member)}
                            className="flex items-center gap-1.5 rounded-xl bg-orange-600 px-3 py-2 text-xs font-bold text-white transition-all hover:bg-orange-700 active:scale-95 shadow-md shadow-orange-600/20"
                          >
                            <LogOut className="h-3.5 w-3.5" />
                            Check Out
                          </button>
                        )}

                        {/* Break In/Out Buttons */}
                        {canFinishShift && (
                          isOnBreak(member) ? (
                            <button
                              onClick={() => openBreakOutModal(member)}
                              className="flex items-center gap-1.5 rounded-xl bg-amber-100 px-3 py-2 text-xs font-bold text-amber-700 transition-all hover:bg-amber-200 active:scale-95"
                            >
                              <Coffee className="h-3.5 w-3.5" />
                              End Break
                            </button>
                          ) : (
                            <button
                              onClick={() => openBreakInModal(member)}
                              className="flex items-center gap-1.5 rounded-xl border border-amber-200 bg-white px-3 py-2 text-xs font-bold text-amber-700 transition-all hover:bg-amber-50 active:scale-95"
                            >
                              <Coffee className="h-3.5 w-3.5" />
                              Break
                            </button>
                          )
                        )}

                        {/* Explicit attendance status for past days without punches */}
                        {date < malaysiaToday() && !member.checkIn && (
                          <div className="relative">
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                setOpenMenuId(openMenuId === member.id ? null : member.id);
                              }}
                              className={`flex h-8 w-8 items-center justify-center rounded-xl border transition-all active:scale-95 ${
                                openMenuId === member.id
                                  ? "bg-navy-900 text-white border-navy-900"
                                  : "border-navy-100 bg-white/60 text-navy-400 hover:bg-navy-50 hover:border-navy-200"
                              }`}
                            >
                              <MoreHorizontal className="h-4 w-4" />
                            </button>
                            {openMenuId === member.id && (
                              <div className="absolute right-0 top-full z-[100] mt-1.5 w-44 overflow-hidden rounded-2xl border border-white/50 bg-white/90 p-1.5 shadow-2xl backdrop-blur-xl">
                                <button
                                  onClick={() => handleMark(member.id, "absent")}
                                  className="w-full rounded-xl px-3 py-2.5 text-left text-sm font-bold text-navy-700 hover:bg-rose-50 hover:text-rose-700"
                                >
                                  Mark absent
                                </button>
                                <button
                                  onClick={() => handleMark(member.id, "half_day")}
                                  className="w-full rounded-xl px-3 py-2.5 text-left text-sm font-bold text-navy-700 hover:bg-amber-50 hover:text-amber-700"
                                >
                                  Half Day (HD)
                                </button>
                                <button
                                  onClick={() => handleMark(member.id, "paid_leave")}
                                  className="w-full rounded-xl px-3 py-2.5 text-left text-sm font-bold text-navy-700 hover:bg-indigo-50 hover:text-indigo-700"
                                >
                                  Paid Leave (PL)
                                </button>
                              </div>
                            )}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Check In/Out/Break Modal */}
      <CheckInOutModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        onSubmit={
          modalAction === "check-in"
            ? handleCheckInSubmit
            : modalAction === "check-out"
            ? handleCheckOutSubmit
            : modalAction === "break-in"
            ? handleBreakInSubmit
            : handleBreakOutSubmit
        }
        staffName={selectedStaff?.name || ""}
        action={modalAction}
      />
    </div>
  );
}

import { useConfirm } from "../../components/ui/ConfirmProvider";
import React, { useState, useEffect } from "react";
import { useSearchParams, useNavigate } from "react-router-dom";
import { Users, Search, Plus, Phone, Mail, Award, DollarSign, Calendar, Eye, Edit2, Trash2, Wallet, Ticket, MessageCircle, X, CheckCircle2 } from "lucide-react";
import { fetchCustomersAPI, createCustomerAPI, updateCustomerAPI, deleteCustomerAPI } from "../../services/api";
import { CustomerLedgerModal } from "../../components/customers/CustomerLedgerModal";
import { CustomerLoyaltyModal } from "../../components/customers/CustomerLoyaltyModal";
import { CustomerVouchersModal } from "../../components/customers/CustomerVouchersModal";
import { WhatsAppReminderModal } from "../../components/customers/WhatsAppReminderModal";
import { ListStatsBar, ListFilterBar } from "../../components/ui/ListLayout";
import { Modal } from "../../components/ui/Modal";
import { formatCurrency } from "../../utils/format";

export function CustomerListPage() {
  const confirmAction = useConfirm();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const customerIdParam = searchParams.get("customerId");
  const [customers, setCustomers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState(searchParams.get("search") || "");

  useEffect(() => {
    const urlSearch = searchParams.get("search");
    if (urlSearch !== null && urlSearch !== searchTerm) {
      setSearchTerm(urlSearch);
    }
  }, [searchParams]);

  useEffect(() => {
    if (customerIdParam && customers.length > 0) {
      const timer = setTimeout(() => {
        const el = document.getElementById(`customer-row-${customerIdParam}`);
        if (el) {
          el.scrollIntoView({ behavior: "smooth", block: "center" });
        }
      }, 150);
      return () => clearTimeout(timer);
    }
  }, [customerIdParam, customers]);
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingCustomerId, setEditingCustomerId] = useState(null);
  const [selectedLedgerCustomer, setSelectedLedgerCustomer] = useState(null);
  const [selectedLoyaltyCustomer, setSelectedLoyaltyCustomer] = useState(null);
  const [selectedVoucherCustomer, setSelectedVoucherCustomer] = useState(null);
  const [selectedReminderCustomer, setSelectedReminderCustomer] = useState(null);
  const [dueFilter, setDueFilter] = useState("all"); // "all" | "dues"

  const [formData, setFormData] = useState({
    name: "",
    phone: "",
    email: "",
    gender: "Female",
    dob: "",
    notes: "",
  });
  const [error, setError] = useState("");

  const loadCustomers = async () => {
    setLoading(true);
    try {
      const data = await fetchCustomersAPI({ search: searchTerm });
      setCustomers(data.customers || []);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCustomers();
  }, [searchTerm]);

  const handleOpenAddModal = () => {
    setEditingCustomerId(null);
    setFormData({ name: "", phone: "", email: "", gender: "Female", dob: "", notes: "" });
    setError("");
    setShowAddModal(true);
  };

  const handleEdit = (customer) => {
    let formattedDob = "";
    if (customer.dob) {
      const d = new Date(customer.dob);
      if (!isNaN(d.getTime())) {
        formattedDob = d.toISOString().split("T")[0];
      }
    }

    setEditingCustomerId(customer.id);
    setFormData({
      name: customer.name || "",
      phone: customer.phone || "",
      email: customer.email || "",
      gender: customer.gender || "Female",
      dob: formattedDob,
      notes: customer.notes || "",
    });
    setError("");
    setShowAddModal(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    try {
      if (editingCustomerId) {
        await updateCustomerAPI(editingCustomerId, formData);
      } else {
        await createCustomerAPI(formData);
      }
      setShowAddModal(false);
      setEditingCustomerId(null);
      setFormData({ name: "", phone: "", email: "", gender: "Female", dob: "", notes: "" });
      loadCustomers();
    } catch (err) {
      setError(err.message || "Failed to save customer profile.");
    }
  };

  const handleDelete = async (id) => {
    if (!await confirmAction(`Are you sure you want to delete ${customers.find((customer) => customer.id === id)?.name || "this customer"}?`)) return;
    try {
      await deleteCustomerAPI(id);
      loadCustomers();
    } catch (err) {
      alert(err.message || "Failed to delete customer.");
    }
  };

  if (selectedLedgerCustomer) {
    return (
      <CustomerLedgerModal
        customer={selectedLedgerCustomer}
        onClose={() => setSelectedLedgerCustomer(null)}
        onUpdate={loadCustomers}
      />
    );
  }

  return (
    <div className="space-y-3">
      {/* Compact Header */}
      <div className="glass-card flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-base font-semibold flex items-center gap-2">
            <Users className="w-4 h-4 text-[var(--ui-accent)]" /> Customer CRM
          </h1>
          <p className="text-xs text-[var(--ui-muted)]">Manage customer profiles, loyalty points, and purchase history.</p>
        </div>
        <button
          onClick={handleOpenAddModal}
          className="btn-premium-primary"
        >
          <Plus className="w-4 h-4" /> Add Customer
        </button>
      </div>

      <ListStatsBar
        items={[
          { label: "Total Customers", value: customers.length },
          {
            label: "Pending Dues",
            value: customers.filter((c) => Number(c.credit_balance || 0) < 0).length,
            tone: "danger",
          },
          {
            label: "Store Credits",
            value: customers.filter((c) => Number(c.credit_balance || 0) > 0).length,
            tone: "success",
          },
          {
            label: "Total Loyalty Pts",
            value: customers.reduce((s, c) => s + Number(c.loyalty_points || 0), 0).toLocaleString(),
            tone: "warning",
          },
        ]}
      />

      <ListFilterBar
        searchValue={searchTerm}
        onSearchChange={setSearchTerm}
        onClearSearch={() => {
          setSearchTerm("");
          navigate("/customers", { replace: true });
        }}
        searchPlaceholder="Search by name, phone, or email..."
        statusOptions={[
          { value: "all", label: "All Customers", count: customers.length },
          {
            value: "dues",
            label: "Pending Dues",
            count: customers.filter((c) => Number(c.credit_balance || 0) < 0).length,
          },
        ]}
        statusValue={dueFilter}
        onStatusChange={setDueFilter}
      />

      {/* Customer Grid / Table */}
      {loading ? (
        <div className="text-center py-12 text-[var(--ui-muted)] font-medium">Loading customers...</div>
      ) : customers.length === 0 ? (
        <div className="glass-card !p-10 text-center">
          <Users className="w-12 h-12 text-slate-300 mx-auto mb-3" />
          <h3 className="text-sm font-semibold text-[var(--ui-text)]">No Customers Found</h3>
          <p className="text-[var(--ui-muted)] text-xs mt-1">Get started by creating your first client profile.</p>
        </div>
      ) : customers.filter((c) => dueFilter !== "dues" || Number(c.credit_balance || 0) < 0).length === 0 ? (
        <div className="glass-card p-10 text-center">
          <CheckCircle2 className="w-10 h-10 text-emerald-500 mx-auto mb-2" />
          <h3 className="text-sm font-semibold">No Pending Dues</h3>
          <p className="text-xs text-[var(--ui-muted)] mt-1">All customers currently have zero outstanding bills!</p>
        </div>
      ) : (
        <div className="table-container">
          <div className="overflow-x-auto">
            <table className="premium-table [&_th]:px-2 [&_th]:py-2 [&_td]:px-2 [&_td]:py-2">
              <thead>
                <tr>
                  <th>Customer Name</th>
                  <th>Contact</th>
                  <th>Gender & DOB</th>
                  <th className="text-center">Total Visits</th>
                  <th>Total Spend</th>
                  <th>Loyalty Points</th>
                  <th>Credit / Due</th>
                  <th className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {customers
                  .filter((c) => dueFilter !== "dues" || Number(c.credit_balance || 0) < 0)
                  .map((c) => {
                    const isHighlighted = customerIdParam && String(c.id) === String(customerIdParam);
                    return (
                      <tr
                        key={c.id}
                        id={`customer-row-${c.id}`}
                        className={`transition-all duration-300 ${
                          isHighlighted
                            ? "bg-[var(--ui-accent-soft)]"
                            : ""
                        }`}
                      >
                        <td className="font-semibold text-[var(--ui-text)] max-w-[165px]">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="truncate max-w-[140px]" title={c.name}>{c.name}</span>
                            {isHighlighted && (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-gold-500 text-navy-950 animate-pulse">
                                Selected
                              </span>
                            )}
                            {c.loyaltyTier && (
                              <span
                                className="px-2 py-0.5 rounded-full text-[10px] font-bold text-white shadow-xs whitespace-nowrap"
                                style={{ backgroundColor: c.loyaltyTier.badge_color || "#b45309" }}
                              >
                                {c.loyaltyTier.name}
                              </span>
                            )}
                          </div>
                          {c.notes && <p className="text-[11px] text-[var(--ui-muted)] font-normal truncate max-w-[155px]" title={c.notes}>{c.notes}</p>}
                        </td>
                    <td className="max-w-[160px]">
                      <div className="flex items-center gap-1 text-[var(--ui-text)] whitespace-nowrap">
                        <Phone className="w-3 h-3 text-indigo-500 shrink-0" /> {c.phone}
                      </div>
                      {c.email && (
                        <div className="flex items-center gap-1 text-[11px] text-[var(--ui-muted)] mt-0.5 min-w-0" title={c.email}>
                          <Mail className="w-3 h-3 shrink-0" />
                          <span className="truncate max-w-[135px]">{c.email}</span>
                        </div>
                      )}
                    </td>
                    <td className="whitespace-nowrap">
                      <span className="inline-block px-2 py-0.5 rounded-full text-[11px] font-medium bg-[var(--ui-surface-2)] text-[var(--ui-muted)]">
                        {c.gender || "Unspecified"}
                      </span>
                      {c.dob && (
                        <div className="text-[11px] text-[var(--ui-muted)] mt-1 flex items-center gap-1">
                          <Calendar className="w-3 h-3 shrink-0" /> {c.dob}
                        </div>
                      )}
                    </td>
                    <td className="text-center font-semibold text-[var(--ui-text)] tabular-nums">{c.total_visits || 0}</td>
                    <td className="font-semibold text-emerald-600 tabular-nums whitespace-nowrap">
                      {formatCurrency(c.total_spend || 0)}
                    </td>
                    <td className="whitespace-nowrap">
                      <button
                        onClick={() => setSelectedLoyaltyCustomer(c)}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-700 font-bold text-[11px] border border-amber-200 transition-colors whitespace-nowrap"
                        title="View Loyalty Points & History"
                      >
                        <Award className="w-3 h-3 text-amber-500 shrink-0" /> {c.loyalty_points || 0} pts
                      </button>
                    </td>
                    <td className="whitespace-nowrap">
                      {Number(c.credit_balance || 0) > 0 ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-semibold text-[11px] border border-emerald-200 tabular-nums">
                          +{formatCurrency(c.credit_balance)} Credit
                        </span>
                      ) : Number(c.credit_balance || 0) < 0 ? (
                        <button
                          type="button"
                          onClick={() => setSelectedReminderCustomer(c)}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-50 hover:bg-rose-100 text-rose-700 font-semibold text-[11px] border border-rose-200 transition-all group tabular-nums"
                          title="Click to send WhatsApp payment reminder"
                        >
                          <span>-{formatCurrency(Math.abs(Number(c.credit_balance)))} Due</span>
                          <MessageCircle className="w-3 h-3 text-rose-500 group-hover:text-emerald-600 transition-colors shrink-0" />
                        </button>
                      ) : (
                        <span className="text-xs font-semibold text-[var(--ui-muted)] tabular-nums">{formatCurrency(0)}</span>
                      )}
                    </td>
                    <td className="text-right whitespace-nowrap w-[1%]">
                      <div className="inline-flex items-center justify-end gap-0.5">
                        <button
                          type="button"
                          onClick={() => setSelectedReminderCustomer(c)}
                          className={`p-1.5 rounded-md transition-all ${
                            Number(c.credit_balance || 0) < 0
                              ? "text-emerald-600 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 shadow-2xs"
                              : "text-[var(--ui-muted)] hover:text-emerald-600 hover:bg-emerald-50"
                          }`}
                          title={
                            Number(c.credit_balance || 0) < 0
                              ? "Send WhatsApp Pending Bill Reminder"
                              : "Send WhatsApp Reminder"
                          }
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => setSelectedLoyaltyCustomer(c)}
                          className="p-1.5 text-[var(--ui-muted)] hover:text-amber-600 hover:bg-amber-50 rounded-md transition-colors"
                          title="Loyalty Points & History"
                        >
                          <Award className="w-3.5 h-3.5 text-amber-500" />
                        </button>
                        <button
                          onClick={() => setSelectedVoucherCustomer(c)}
                          className="p-1.5 text-[var(--ui-muted)] hover:text-amber-600 hover:bg-amber-50 rounded-md transition-colors"
                          title="Customer Vouchers & Gift Cards"
                        >
                          <Ticket className="w-3.5 h-3.5 text-amber-600" />
                        </button>
                        <button
                          onClick={() => setSelectedLedgerCustomer(c)}
                          className="p-1.5 text-[var(--ui-muted)] hover:text-emerald-600 hover:bg-emerald-50 rounded-md transition-colors"
                          title="View Ledger & Settle Balance"
                        >
                          <Wallet className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => handleEdit(c)}
                          className="p-1.5 text-[var(--ui-muted)] hover:text-indigo-600 hover:bg-indigo-50 rounded-md transition-colors"
                          title="Edit Customer Profile"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => handleDelete(c.id)}
                          className="p-1.5 text-[var(--ui-muted)] hover:text-rose-600 hover:bg-rose-50 rounded-md transition-colors"
                          title="Delete Customer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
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

      {/* Add / Edit Customer Modal */}
      {showAddModal && (
        <Modal isOpen={showAddModal} onClose={() => setShowAddModal(false)} title={editingCustomerId ? "Edit Customer Profile" : "Add New Customer"}>
            {error && <div className="p-3 rounded-xl bg-rose-50 text-rose-600 text-sm font-medium">{error}</div>}
            <form onSubmit={handleSubmit} className="space-y-3">
              <div>
                <label className="premium-label">Full Name *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Ananya Sharma"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  className="premium-input"
                />
              </div>

              <div>
                <label className="premium-label">Phone Number *</label>
                <input
                  type="tel"
                  required
                  placeholder="e.g. 9876543210"
                  value={formData.phone}
                  onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                  className="premium-input"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="premium-label">Gender</label>
                  <select
                    value={formData.gender}
                    onChange={(e) => setFormData({ ...formData, gender: e.target.value })}
                    className="premium-input"
                  >
                    <option value="Female">Female</option>
                    <option value="Male">Male</option>
                    <option value="Other">Other</option>
                  </select>
                </div>
                <div>
                  <label className="premium-label">Date of Birth</label>
                  <input
                    type="date"
                    value={formData.dob}
                    onChange={(e) => setFormData({ ...formData, dob: e.target.value })}
                    className="premium-input"
                  />
                </div>
              </div>

              <div>
                <label className="premium-label">Email</label>
                <input
                  type="email"
                  placeholder="ananya@example.com"
                  value={formData.email}
                  onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                  className="premium-input"
                />
              </div>

              <div>
                <label className="premium-label">Notes / Preferences</label>
                <textarea
                  rows="2"
                  placeholder="Hair type, preferences, allergies..."
                  value={formData.notes}
                  onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                  className="premium-input"
                ></textarea>
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="btn-premium-outline"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn-premium-primary"
                >
                  {editingCustomerId ? "Update Profile" : "Save Profile"}
                </button>
              </div>
            </form>
        </Modal>
      )}
      {/* Customer Loyalty Modal */}
      {selectedLoyaltyCustomer && (
        <CustomerLoyaltyModal
          customerId={selectedLoyaltyCustomer.id}
          onClose={() => setSelectedLoyaltyCustomer(null)}
          onCustomerUpdated={() => {
            loadCustomers();
          }}
        />
      )}

      {/* Customer Vouchers Modal */}
      {selectedVoucherCustomer && (
        <CustomerVouchersModal
          customer={selectedVoucherCustomer}
          onClose={() => setSelectedVoucherCustomer(null)}
          onVoucherIssued={() => {
            loadCustomers();
          }}
        />
      )}

      {/* WhatsApp Payment Reminder Modal */}
      {selectedReminderCustomer && (
        <WhatsAppReminderModal
          customer={selectedReminderCustomer}
          onClose={() => setSelectedReminderCustomer(null)}
          onSent={() => {
            loadCustomers();
          }}
        />
      )}
    </div>
  );
}



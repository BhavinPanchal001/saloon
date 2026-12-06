import { useEffect, useState } from "react";
import { useSearchParams, useNavigate } from "react-router-dom";
import { PageHeader } from "../../components/ui/PageHeader";
import { fetchBillsFromAPI, printReceiptAPI, sendWhatsAppBillAPI, fetchOutletsFromAPI } from "../../services/api";
import { useAuthStore } from "../../stores/authStore";
import { useToastStore } from "../../stores/toastStore";
import { formatCurrency } from "../../utils/format";
import { InvoiceModal } from "./InvoiceModal";
import { EditInvoiceModal } from "./EditInvoiceModal";
import { AddPaymentModal } from "../../components/pos/AddPaymentModal";
import { Search, Download, Filter, FileText, Eye, Calendar, CreditCard, Printer, Edit2, MessageCircle, Bluetooth } from "lucide-react";
import { ListStatsBar, ListFilterBar } from "../../components/ui/ListLayout";
import { getBluetoothPrinterStatus, printBluetoothReceipt } from "../../utils/bluetoothPrinter";

const paymentFilters = ["All", "Cash", "Card", "UPI", "Split", "Store Credit", "Unpaid"];

const formatDate = (iso) => {
  if (!iso) return "—";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
};

const formatTime = (iso) => {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "";
  return d.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });
};

export default function BillingListPage() {
  const user = useAuthStore((s) => s.user);
  const toast = useToastStore();
  const [searchParams] = useSearchParams();
  const [bills, setBills] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState(searchParams.get("search") ?? "");
  const [paymentFilter, setPaymentFilter] = useState("All");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const navigate = useNavigate();
  const [selectedBill, setSelectedBill] = useState(null);
  const [paymentModalBill, setPaymentModalBill] = useState(null);
  const [editModalBill, setEditModalBill] = useState(null);
  const [error, setError] = useState(null);
  const [printingBillId, setPrintingBillId] = useState(null);
  const [sendingWaId, setSendingWaId] = useState(null);
  
  const isAdmin = user?.role === "admin" || user?.role === "super_admin";
  const [outlets, setOutlets] = useState([]);
  const [selectedOutlet, setSelectedOutlet] = useState(searchParams.get("outletId") ?? "");

  useEffect(() => {
    if (isAdmin) {
      fetchOutletsFromAPI().then(setOutlets).catch(console.error);
    }
  }, [isAdmin]);

  const handleThermalPrint = async (bill) => {
    const billId = bill.id;
    setPrintingBillId(billId);
    try {
      const btStatus = getBluetoothPrinterStatus();
      if (btStatus.connected || btStatus.hasPairedDevice) {
        await printBluetoothReceipt(bill);
        toast.success("Receipt printed to Bluetooth printer ✓");
      } else {
        const result = await printReceiptAPI(billId);
        toast.success(result.message || "Receipt sent to printer ✓");
      }
    } catch (err) {
      toast.error(err.message || "Printer not available");
    } finally {
      setPrintingBillId(null);
    }
  };

  const handleWhatsAppSend = async (billId) => {
    setSendingWaId(billId);
    try {
      const template = localStorage.getItem("glowy_print_template") || "thermal";
      const paperWidth = localStorage.getItem("glowy_printer_paper_width") ? parseInt(localStorage.getItem("glowy_printer_paper_width"), 10) : 48;
      const res = await sendWhatsAppBillAPI(billId, { format: template, paperWidth });
      toast.success(res.message || "WhatsApp receipt sent successfully!");
    } catch (err) {
      toast.error(err.message || "Failed to send WhatsApp message");
    } finally {
      setSendingWaId(null);
    }
  };


  useEffect(() => {
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const outletId = !isAdmin ? user?.outlet_id : (selectedOutlet || undefined);
        const billsData = await fetchBillsFromAPI({ outletId });
        setBills(billsData);
      } catch (err) {
        setError(err.message || "Failed to load billing history.");
      } finally {
        setLoading(false);
      }
    };
    if (user) load();
  }, [user, isAdmin, selectedOutlet]);

  const isCashier = user?.role === "cashier" || user?.role === "pos";

  const filtered = bills.filter((b) => {
    const matchesCashier = !isCashier || !b.createdBy || b.createdBy === user?.id;
    const matchesSearch =
      !search ||
      b.billNumber.toLowerCase().includes(search.toLowerCase()) ||
      b.customer?.name?.toLowerCase().includes(search.toLowerCase()) ||
      b.customer?.phone?.includes(search);
    const matchesPayment = paymentFilter === "All" || b.paymentMethod === paymentFilter;
    const billDate = new Date(b.createdAt);
    const matchesDateFrom = !dateFrom || billDate >= new Date(dateFrom);
    const matchesDateTo = !dateTo || billDate <= new Date(dateTo + "T23:59:59");
    return matchesCashier && matchesSearch && matchesPayment && matchesDateFrom && matchesDateTo;
  });

  const handleDownload = (bill) => {
    setSelectedBill(bill);
    // Trigger print after modal opens
    setTimeout(() => {
      window.print();
    }, 300);
  };

  const totalRevenue = filtered
    .filter((b) => ["paid", "completed"].includes(b.status))
    .reduce((s, b) => s + b.total, 0);

  return (
    <div className="space-y-3">
      <PageHeader
        eyebrow="POS"
        title="Billing History"
        description="View all past transactions, search invoices, and download receipts."
      />

      <ListStatsBar
        items={[
          { label: "Total Bills", value: bills.length },
          { label: "Revenue", value: formatCurrency(totalRevenue), tone: "success" },
          { label: "Showing", value: filtered.length, tone: "accent" },
        ]}
      />

      <ListFilterBar
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search by bill #, customer name, or phone..."
        statusOptions={paymentFilters.map((f) => ({ value: f, label: f }))}
        statusValue={paymentFilter}
        onStatusChange={setPaymentFilter}
        rightSlot={
          <>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface)] px-2.5 py-1.5 text-xs text-[var(--ui-text)]"
              title="From date"
            />
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface)] px-2.5 py-1.5 text-xs text-[var(--ui-text)]"
              title="To date"
            />
            {(dateFrom || dateTo) && (
              <button
                type="button"
                onClick={() => { setDateFrom(""); setDateTo(""); }}
                className="text-xs font-medium text-[var(--ui-accent)] hover:underline"
              >
                Clear
              </button>
            )}
            {isAdmin && (
              <select
                value={selectedOutlet}
                onChange={(e) => setSelectedOutlet(e.target.value)}
                className="rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface)] px-2.5 py-1.5 text-xs text-[var(--ui-text)]"
              >
                <option value="">All Outlets</option>
                {outlets.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </select>
            )}
          </>
        }
      />

      {/* Error Banner */}
      {error && (
        <div className="mb-6 rounded-2xl border border-red-200 bg-red-50 px-5 py-4 text-sm font-medium text-red-700">
          {error}
        </div>
      )}

      {/* Table */}
      {loading ? (
        <div className="flex justify-center py-20">
          <div className="h-8 w-8 animate-spin rounded-full border-4 border-navy-200 border-t-navy-600" />
        </div>
      ) : filtered.length === 0 ? (
        <div className="glass-card flex flex-col items-center justify-center py-16 text-center">
          <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-navy-50 text-3xl text-navy-300">
            📋
          </div>
          <p className="text-sm font-medium text-slate-500">No bills found matching your search.</p>
        </div>
      ) : (
        <div className="table-container">
          <table className="premium-table">
            <thead>
              <tr>
                <th>Bill #</th>
                <th>Date & Time</th>
                <th>Customer</th>
                <th>Items</th>
                <th>Payment</th>
                <th>Status</th>
                <th className="text-right">Total</th>
                <th className="text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((bill) => (
                <tr key={bill.id}>
                  <td>
                    <span className="inline-flex items-center rounded-xl bg-navy-50 px-3 py-1.5 text-xs font-bold text-navy-700">
                      {bill.billNumber}
                    </span>
                  </td>
                  <td>
                    <p className="text-sm font-semibold text-navy-800">{formatDate(bill.createdAt)}</p>
                    <p className="mt-0.5 text-xs text-slate-400">{formatTime(bill.createdAt)}</p>
                  </td>
                  <td>
                    <p className="font-semibold text-navy-900">{bill.customer?.name || "Walk-in"}</p>
                    <p className="mt-0.5 text-xs text-slate-400">{bill.customer?.phone || "—"}</p>
                  </td>
                  <td>
                    <span className="text-sm text-navy-600">
                      {bill.lineItems.length} item{bill.lineItems.length > 1 ? "s" : ""}
                    </span>
                  </td>
                  <td>
                    {bill.payments && bill.payments.length > 0 && bill.payments.some(p => p.details?.length > 1 || (bill.payments.length > 1)) ? (
                      <div className="flex flex-wrap gap-1">
                        {bill.payments.flatMap(p => p.details || []).map((d, i) => (
                          <span key={i} className="inline-flex items-center gap-1 rounded-full bg-navy-50 px-2 py-0.5 text-[10px] font-bold text-navy-700 capitalize">
                            {d.paymentMode?.replace("_", " ")}
                          </span>
                        ))}
                      </div>
                    ) : (
                      <span className={`status-badge ${
                        bill.paymentMethod === "Cash" ? "bg-emerald-50 text-emerald-700" :
                        bill.paymentMethod === "Card" ? "bg-indigo-50 text-indigo-700" :
                        bill.paymentMethod === "Split" ? "bg-purple-50 text-purple-700 border border-purple-200" :
                        "bg-violet-50 text-violet-700"
                      }`}>
                        {bill.paymentMethod}
                      </span>
                    )}
                  </td>
                  <td>
                    <span className={`status-badge ${
                      bill.status === "paid" ? "status-active" : bill.status === "partially_paid" ? "bg-amber-100 text-amber-800 border border-amber-200" : bill.status === "unpaid" ? "bg-rose-100 text-rose-800 border border-rose-200" : "status-danger"
                    }`}>
                      {bill.originalBillId ? "Return" : bill.hasReturns ? "Return recorded" : bill.status === "partially_paid" ? "Partial" : bill.status === "unpaid" ? "Unpaid" : bill.status}
                    </span>
                  </td>
                  <td className="text-right">
                    <span className="text-sm font-black text-navy-900">{formatCurrency(bill.total)}</span>
                  </td>
                  <td className="text-right">
                    <div className="flex items-center justify-end gap-1 whitespace-nowrap">
                      {!bill.originalBillId && !bill.hasReturns && !["paid", "completed"].includes(bill.status) && (
                        <button
                          onClick={() => setPaymentModalBill(bill)}
                          className="p-2 text-emerald-600 bg-emerald-50 hover:bg-emerald-100 rounded-lg transition-colors"
                          title="Collect / Add Payment"
                        >
                          <CreditCard className="w-4 h-4" />
                        </button>
                      )}
                      <button
                        onClick={() => navigate(`/pos/bills/${bill.id}`)}
                        className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors"
                        title="View Details"
                      >
                        <Eye className="w-4 h-4" />
                      </button>
                      {!bill.originalBillId && !bill.hasReturns && (
                        <button
                          onClick={() => navigate(`/pos?editBillId=${bill.id}`, { state: { editBill: bill } })}
                          className="p-2 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                          title="Edit Invoice in POS"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                      )}
                      {!bill.originalBillId && (
                        <>
                          <button
                            onClick={() => handleDownload(bill)}
                            className="p-2 text-slate-400 hover:text-amber-600 hover:bg-amber-50 rounded-lg transition-colors"
                            title="Print / Download Invoice"
                          >
                            <Download className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => handleThermalPrint(bill)}
                            disabled={printingBillId === bill.id}
                            className="p-2 text-slate-400 hover:text-purple-600 hover:bg-purple-50 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                            title="Print to Thermal Printer"
                          >
                            {printingBillId === bill.id ? (
                              <div className="h-4 w-4 animate-spin rounded-full border-2 border-purple-300 border-t-purple-700" />
                            ) : (
                              <Printer className="w-4 h-4" />
                            )}
                          </button>
                          <button
                            onClick={() => handleWhatsAppSend(bill.id)}
                            disabled={sendingWaId === bill.id}
                            className="p-2 text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                            title="Send WhatsApp Receipt"
                          >
                            {sendingWaId === bill.id ? (
                              <div className="h-4 w-4 animate-spin rounded-full border-2 border-emerald-300 border-t-emerald-700" />
                            ) : (
                              <MessageCircle className="w-4 h-4" />
                            )}
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Invoice Modal */}
      {selectedBill && (
        <InvoiceModal bill={selectedBill} onClose={() => setSelectedBill(null)} />
      )}

      {/* Add Payment Modal */}
      {paymentModalBill && (
        <AddPaymentModal
          bill={paymentModalBill}
          onClose={() => setPaymentModalBill(null)}
          onSuccess={(updatedBill) => {
            setBills((prev) =>
              prev.map((b) => (b.id === updatedBill.id ? updatedBill : b))
            );
          }}
        />
      )}

    </div>
  );
}

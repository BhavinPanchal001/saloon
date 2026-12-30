import { useConfirm } from "../../components/ui/ConfirmProvider";
import { Fragment, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { LoadingState } from "../../components/ui/LoadingState";
import { PageHeader } from "../../components/ui/PageHeader";
import { ListStatsBar, ListFilterBar } from "../../components/ui/ListLayout";
import { EmptyState } from "../../components/ui/EmptyState";
import { useToastStore } from "../../stores/toastStore";
import { formatCurrency } from "../../utils/format";
import {
  fetchPurchaseOrdersFromAPI,
  updatePurchaseOrderAPI,
  deletePurchaseOrderAPI,
  deletePaymentAPI,
} from "../../services/api";
import {
  Package,
  Calendar,
  CheckCircle,
  Search,
  ChevronDown,
  Plus,
  CreditCard,
  Banknote,
  Pencil,
  Trash2,
  X,
  Paperclip,
} from "lucide-react";

const statusColors = {
  received: { bg: "bg-emerald-50", text: "text-emerald-700", icon: CheckCircle },
};

export function PurchaseOrderHistoryPage() {
  const confirmAction = useConfirm();
  const toast = useToastStore();
  const navigate = useNavigate();
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [dateRange, setDateRange] = useState("all");
  const [paymentFilter, setPaymentFilter] = useState("all");
  const [expandedOrder, setExpandedOrder] = useState(null);


  useEffect(() => {
    loadOrders();
  }, []);

  const loadOrders = async () => {
    try {
      setLoading(true);
      const data = await fetchPurchaseOrdersFromAPI();
      setOrders(data);
    } catch (error) {
      toast.error("Failed to load purchase orders");
    } finally {
      setLoading(false);
    }
  };

  const handleEdit = (orderId) => {
    navigate(`/inventory/purchase-orders/${orderId}/edit`);
  };

  const handleDelete = async (orderId) => {
    if (!await confirmAction("Are you sure you want to delete this purchase order? This action cannot be undone.")) {
      return;
    }
    try {
      await deletePurchaseOrderAPI(orderId);
      toast.success("Purchase order deleted successfully");
      loadOrders();
    } catch (err) {
      toast.error(err.message || "Failed to delete purchase order");
    }
  };

  const handleDeletePayment = async (paymentId) => {
    if (!await confirmAction("Are you sure you want to delete this payment?")) {
      return;
    }
    try {
      await deletePaymentAPI(paymentId);
      toast.success("Payment deleted successfully");
      loadOrders();
    } catch (err) {
      toast.error(err.message || "Failed to delete payment");
    }
  };

  const getPaymentStatus = (order) => {
    if (!order.payments?.length) return "unpaid";
    const paid = order.payments.reduce((sum, payment) => sum + Number(payment.totalAmount || 0), 0);
    return order.payments.some(payment => payment.status === "pending") || paid < Number(order.totalCost || 0) ? "partial" : "paid";
  };
  const paymentCounts = orders.reduce((counts, order) => {
    counts[getPaymentStatus(order)]++;
    return counts;
  }, { paid: 0, partial: 0, unpaid: 0 });

  const filteredOrders = orders.filter((order) => {
    const matchesSearch =
      !searchQuery ||
      order.poNumber?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      order.supplierName?.toLowerCase().includes(searchQuery.toLowerCase());

    let matchesDate = true;
    if (dateRange !== "all" && order.orderDate) {
      const orderTime = new Date(order.orderDate).getTime();
      const now = new Date();
      if (dateRange === "thisMonth") {
        const start = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
        matchesDate = orderTime >= start;
      } else if (dateRange === "lastMonth") {
        const start = new Date(now.getFullYear(), now.getMonth() - 1, 1).getTime();
        const end = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
        matchesDate = orderTime >= start && orderTime < end;
      } else if (dateRange === "thisYear") {
        const start = new Date(now.getFullYear(), 0, 1).getTime();
        matchesDate = orderTime >= start;
      }
    }

    const matchesPayment = paymentFilter === "all" || getPaymentStatus(order) === paymentFilter;

    return matchesSearch && matchesDate && matchesPayment;
  });

  const stats = {
    total: orders.length,
    totalValue: orders.reduce((sum, o) => sum + Number(o.totalCost || 0), 0),
  };


  if (loading) {
    return (
      <div>
        <PageHeader title="Purchase Orders" />
        <LoadingState message="Loading purchase orders..." />
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {/* Header */}
      <PageHeader
        title="Purchase Orders"
        description="Track, manage and create purchase orders"
        action={
          <button
            onClick={() => navigate("/inventory/purchase-orders/new")}
            className="btn-premium-primary flex items-center gap-2"
          >
            <Plus className="h-4 w-4" /> New PO
          </button>
        }
      />

      <ListStatsBar items={[
        { label: "Total Orders", value: stats.total },
        { label: "Paid", value: paymentCounts.paid, tone: "success" },
        { label: "Unpaid", value: paymentCounts.unpaid, tone: "warning" },
        { label: "Total Value", value: formatCurrency(stats.totalValue), tone: "accent" },
      ]} />

      <ListFilterBar
        searchValue={searchQuery}
        onSearchChange={setSearchQuery}
        searchPlaceholder="Search PO number or supplier..."
        statusOptions={[
          { value: "all", label: "All", count: orders.length },
          { value: "paid", label: "Paid", count: paymentCounts.paid },
          { value: "partial", label: "Partial", count: paymentCounts.partial },
          { value: "unpaid", label: "Unpaid", count: paymentCounts.unpaid },
        ]}
        statusValue={paymentFilter}
        onStatusChange={setPaymentFilter}
        rightSlot={
          <select aria-label="Filter by date" value={dateRange} onChange={(e) => setDateRange(e.target.value)} className="rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface)] px-3 py-1.5 text-xs text-[var(--ui-text)]">
            <option value="all">All Time</option>
            <option value="thisMonth">This Month</option>
            <option value="lastMonth">Last Month</option>
            <option value="thisYear">This Year</option>
          </select>
        }
      />

      {/* Orders List */}
      {filteredOrders.length === 0 ? (
        <EmptyState
          icon="package"
          title="No purchase orders found"
          description="Try adjusting your filters or create a new purchase order."
          action={<button onClick={() => navigate("/inventory/purchase-orders/new")} className="btn-premium-primary">Create PO</button>}
        />
      ) : (
        <div className="table-container overflow-x-auto">
          <table className="premium-table min-w-[760px]">
            <thead><tr><th>PO Number</th><th>Supplier</th><th>Order Date</th><th>Items</th><th>Payment</th><th className="text-right">Total</th><th className="text-right">Actions</th></tr></thead>
            <tbody>
          {filteredOrders.map((order) => {
            const isExpanded = expandedOrder === order.id;
            const status = getPaymentStatus(order);
            const paymentStatus = status.charAt(0).toUpperCase() + status.slice(1);
            return (
              <Fragment key={order.id}>
                <tr>
                  <td><span className="inline-block rounded-lg border border-amber-200 bg-amber-100 px-2.5 py-1 text-xs font-bold tracking-wider text-amber-800">{order.poNumber}</span></td>
                  <td className="text-[var(--ui-text)]">{order.supplierName}</td>
                  <td className="text-[var(--ui-muted)]">{order.orderDate ? new Date(order.orderDate).toLocaleDateString() : "?"}</td>
                  <td className="text-[var(--ui-muted)]">{order.items?.length || 0}</td>
                  <td><span className={paymentStatus === "Paid" ? "status-badge status-success" : paymentStatus === "Partial" ? "status-badge status-warning" : "status-badge bg-slate-100 text-slate-600 dark:bg-slate-700 dark:text-slate-300"}>{paymentStatus}</span></td>
                  <td className="text-right font-semibold text-[var(--ui-text)]">{formatCurrency(order.totalCost)}</td>
                  <td className="text-right"><div className="flex items-center justify-end gap-1">
                    <button type="button" onClick={() => setExpandedOrder(isExpanded ? null : order.id)} aria-expanded={isExpanded} aria-label={isExpanded ? "Hide order details" : "View order details"} title={isExpanded ? "Hide details" : "View details"} className="rounded-xl p-2 text-[var(--ui-muted)] hover:bg-[var(--ui-surface-2)] hover:text-[var(--ui-text)]"><ChevronDown className={`h-4 w-4 transition-transform ${isExpanded ? "rotate-180" : ""}`} /></button>
                    <button type="button" onClick={() => handleEdit(order.id)} title="Edit order" aria-label="Edit order" className="rounded-xl p-2 text-[var(--ui-muted)] hover:bg-[var(--ui-surface-2)] hover:text-[var(--ui-text)]"><Pencil size={16} /></button>
                    <button type="button" onClick={() => handleDelete(order.id)} title="Delete order" aria-label="Delete order" className="rounded-xl p-2 text-rose-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/15"><Trash2 size={16} /></button>
                  </div></td>
                </tr>
                {/* Expanded Details */}
                {isExpanded && (
                  <tr><td colSpan={7}><div className="border-t border-[var(--ui-border)] bg-[var(--ui-surface-2)] p-5">
                    <div className="grid gap-6 md:grid-cols-2">
                      <div>
                        <h4 className="text-sm font-semibold text-[var(--ui-text)] mb-3">Order Details</h4>
                        <div className="space-y-2 text-sm">
                          <div className="flex justify-between">
                            <span className="text-[var(--ui-muted)]">PO Number:</span>
                            <span className="font-medium text-[var(--ui-text)]">{order.poNumber}</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-[var(--ui-muted)]">Order Date:</span>
                            <span className="font-medium text-[var(--ui-text)]">
                              {new Date(order.orderDate).toLocaleDateString()}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div>
                        <h4 className="text-sm font-semibold text-[var(--ui-text)] mb-3">Supplier Information</h4>
                        <div className="space-y-2 text-sm">
                          <div className="flex justify-between">
                            <span className="text-[var(--ui-muted)]">Supplier:</span>
                            <span className="font-medium text-[var(--ui-text)]">{order.supplierName}</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-[var(--ui-muted)]">Contact:</span>
                            <span className="font-medium text-[var(--ui-text)]">{order.supplierContact || "N/A"}</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-[var(--ui-muted)]">Phone:</span>
                            <span className="font-medium text-[var(--ui-text)]">{order.supplierPhone || "N/A"}</span>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Items Table */}
                    <div className="mt-6 overflow-hidden rounded-xl border border-[var(--ui-border)]">
                      <table className="w-full">
                        <thead className="bg-[var(--ui-surface-2)]">
                          <tr>
                            <th className="px-4 py-3 text-left text-xs font-semibold text-[var(--ui-muted)]">Product</th>
                            <th className="px-4 py-3 text-center text-xs font-semibold text-[var(--ui-muted)]">Qty</th>
                            <th className="px-4 py-3 text-right text-xs font-semibold text-[var(--ui-muted)]">Unit Price</th>
                            <th className="px-4 py-3 text-right text-xs font-semibold text-[var(--ui-muted)]">Total</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[var(--ui-border)] bg-[var(--ui-surface)]">
                          {order.items?.map((item, idx) => (
                            <tr key={idx}>
                              <td className="px-4 py-3 text-sm text-[var(--ui-text)]">{item.productName}</td>
                              <td className="px-4 py-3 text-center text-sm text-[var(--ui-muted)]">{item.qty}</td>
                              <td className="px-4 py-3 text-right text-sm text-[var(--ui-muted)]">
                                {formatCurrency(item.unitPrice)}
                              </td>
                              <td className="px-4 py-3 text-right text-sm font-medium text-[var(--ui-text)]">
                                {formatCurrency(item.qty * item.unitPrice)}
                              </td>
                            </tr>
                          ))}
                          <tr className="bg-[var(--ui-surface-2)] font-semibold">
                            <td colSpan={3} className="px-4 py-3 text-right text-sm text-[var(--ui-text)]">
                              Total
                            </td>
                            <td className="px-4 py-3 text-right text-sm text-[var(--ui-text)]">
                              {formatCurrency(order.totalCost)}
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    </div>

                    {/* Attachment */}
                    {order.attachmentPath && (
                      <div className="mt-4 flex items-center gap-2 p-3 rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface-2)]">
                        <Paperclip className="h-4 w-4 text-[var(--ui-muted)] shrink-0" />
                        <a
                          href={`http://localhost:5001/uploads/${order.attachmentPath}`}
                          target="_blank"
                          rel="noreferrer"
                          className="text-sm text-blue-600 hover:underline truncate"
                        >
                          {order.attachmentPath.split('/').pop()}
                        </a>
                      </div>
                    )}

                    {/* Payment Details */}
                    {order.payments && order.payments.length > 0 && (
                      <div className="mt-6">
                        <h4 className="text-sm font-semibold text-[var(--ui-text)] mb-3 flex items-center gap-2">
                          <CreditCard className="h-4 w-4 text-[var(--ui-accent)]" />
                          Payment Details
                        </h4>
                        <div className="overflow-hidden rounded-xl border border-[var(--ui-border)]">
                          <table className="w-full">
                            <thead className="bg-[var(--ui-surface-2)]">
                              <tr>
                                <th className="px-4 py-3 text-left text-xs font-semibold text-[var(--ui-muted)]">Date</th>
                                <th className="px-4 py-3 text-left text-xs font-semibold text-[var(--ui-muted)]">Mode</th>
                                <th className="px-4 py-3 text-right text-xs font-semibold text-[var(--ui-muted)]">Amount</th>
                                <th className="px-4 py-3 text-center text-xs font-semibold text-[var(--ui-muted)]">Status</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[var(--ui-border)] bg-[var(--ui-surface)]">
                              {order.payments.map((payment, idx) => (
                                payment.details?.map((detail, dIdx) => (
                                  <tr key={`${idx}-${dIdx}`}>
                                    <td className="px-4 py-3 text-sm text-[var(--ui-muted)]">
                                      {new Date(payment.paymentDate).toLocaleDateString()}
                                    </td>
                                    <td className="px-4 py-3 text-sm text-[var(--ui-text)] capitalize">
                                      {detail.paymentMode?.replace('_', ' ')}
                                    </td>
                                    <td className="px-4 py-3 text-right text-sm font-medium text-[var(--ui-text)]">
                                      {formatCurrency(detail.amount)}
                                    </td>
                                    <td className="px-4 py-3 text-center">
                                      <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${payment.status === 'completed'
                                        ? 'bg-green-50 text-green-700'
                                        : payment.status === 'pending'
                                          ? 'bg-amber-50 text-amber-700'
                                          : 'bg-rose-50 text-rose-700'
                                        }`}>
                                        {payment.status?.charAt(0).toUpperCase() + payment.status?.slice(1)}
                                      </span>
                                    </td>
                                  </tr>
                                ))
                              ))}
                              <tr className="bg-[var(--ui-surface-2)] font-semibold">
                                <td colSpan={2} className="px-4 py-3 text-right text-sm text-[var(--ui-text)]">
                                  Total Paid
                                </td>
                                <td className="px-4 py-3 text-right text-sm text-green-600">
                                  {formatCurrency(order.payments.reduce((sum, p) => sum + (p.totalAmount || 0), 0))}
                                </td>
                                <td></td>
                              </tr>
                            </tbody>
                          </table>
                        </div>
                        {order.payments[0]?.transactionReference && (
                          <p className="mt-2 text-xs text-[var(--ui-muted)]">
                            Transaction Ref: {order.payments[0].transactionReference}
                          </p>
                        )}
                        {order.payments[0]?.notes && (
                          <p className="mt-1 text-xs text-[var(--ui-muted)]">
                            Notes: {order.payments[0].notes}
                          </p>
                        )}
                      </div>
                    )}

                    {/* Action Buttons */}
                    <div className="mt-6 flex gap-3">
                      <button
                        onClick={() => handleEdit(order.id)}
                        className="flex-1 btn-premium-outline flex items-center justify-center gap-2 text-sm"
                      >
                        <Pencil className="h-4 w-4" />
                        Edit Order
                      </button>
                      <button
                        onClick={() => handleDelete(order.id)}
                        className="flex-1 flex items-center justify-center gap-2 text-sm bg-rose-50 text-rose-600 border border-rose-200 hover:bg-rose-100 rounded-lg px-4 py-2"
                      >
                        <Trash2 className="h-4 w-4" />
                        Delete
                      </button>
                    </div>
                  </div></td></tr>
                )}
              </Fragment>
            );
          })}
            </tbody></table>
        </div>
      )}
    </div>
  );
}

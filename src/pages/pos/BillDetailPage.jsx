import React, { useEffect, useState } from "react";
import { Link, useParams, useNavigate } from "react-router-dom";
import { ArrowLeft, Calendar, User, MapPin, Package, Scissors, CreditCard, Info, FlaskConical, Edit2, MessageCircle, Printer, RotateCcw } from "lucide-react";
import { formatCurrency } from "../../utils/format";
import { getUnitAbbr } from "../../utils/unitConversion";
import { fetchBillByIdFromAPI, fetchProductsFromAPI, sendWhatsAppBillAPI } from "../../services/api";
import { AddPaymentModal } from "../../components/pos/AddPaymentModal";
import { InvoiceModal } from "./InvoiceModal";
import { SaleReturnModal } from "./SaleReturnModal";
import { useAuthStore } from "../../stores/authStore";
import { useToastStore } from "../../stores/toastStore";

const formatDate = (iso) => {
  if (!iso) return "—";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-IN", { timeZone: 'Asia/Kuala_Lumpur', day: "2-digit", month: "short", year: "numeric" });
};

const formatTime = (iso) => {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "";
  return d.toLocaleTimeString("en-IN", { timeZone: 'Asia/Kuala_Lumpur', hour: "2-digit", minute: "2-digit" });
};

export default function BillDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToastStore();
  const canCreate = useAuthStore((state) => state.hasPermission("pos:create"));
  const [bill, setBill] = useState(null);
  const [productMasters, setProductMasters] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [showAddPayment, setShowAddPayment] = useState(false);
  const [showInvoiceModal, setShowInvoiceModal] = useState(false);
  const [showReturn, setShowReturn] = useState(false);
  const [sendingWa, setSendingWa] = useState(false);

  const handleSendWhatsApp = async () => {
    if (!bill?.id) return;
    setSendingWa(true);
    try {
      const template = localStorage.getItem("glowy_print_template") || "thermal";
      const paperWidth = localStorage.getItem("glowy_printer_paper_width")
        ? parseInt(localStorage.getItem("glowy_printer_paper_width"), 10)
        : 48;
      const res = await sendWhatsAppBillAPI(bill.id, { format: template, paperWidth });
      toast.success(res.message || "WhatsApp receipt sent successfully!");
    } catch (err) {
      toast.error(err.message || "Failed to send WhatsApp message");
    } finally {
      setSendingWa(false);
    }
  };

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const [data, products] = await Promise.all([
          fetchBillByIdFromAPI(id),
          fetchProductsFromAPI(),
        ]);
        setBill(data);
        setProductMasters(products);
      } catch (err) {
        setError(err.message || "Failed to load bill.");
      } finally {
        setLoading(false);
      }
    };
    setShowReturn(false);
    load();
  }, [id]);

  if (loading) {
    return (
      <div className="flex justify-center py-20">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-[var(--ui-border)] border-t-[var(--ui-accent)]" />
      </div>
    );
  }

  if (error || !bill) {
    return (
      <div className="space-y-3">
        <button onClick={() => navigate(-1)} className="btn-premium-outline !px-2.5 !py-1.5 text-xs">
          <ArrowLeft size={14} /> Back to Billing History
        </button>
        <div className="glass-card p-8 text-center text-xs text-rose-600">{error || "Bill not found."}</div>
      </div>
    );
  }

  const isReturn = Boolean(bill.originalBillId);
  const hasReturns = Boolean(bill.returns?.length);
  const canReturn =
    canCreate &&
    bill.canReturn &&
    Object.values(bill.returnableQuantities || {}).some((quantity) => quantity > 0);
  const lineItems = bill.lineItems || [];
  const totalPaid = (bill.payments || []).reduce((s, p) => s + Number(p.totalAmount || 0), 0);
  const balanceDue = Math.max(0, Number(bill.total || 0) - totalPaid);

  return (
    <div className="space-y-3.5">
      {/* Compact Header Card */}
      <div className="glass-card flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="btn-premium-outline !px-2.5 !py-1.5 text-xs shrink-0"
          >
            <ArrowLeft size={14} /> Back
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-base font-semibold text-[var(--ui-text)]">
                {isReturn ? "Sale Return" : "Bill"} #{bill.billNumber}
              </h1>
              <span
                className={`status-badge ${
                  isReturn
                    ? "status-warning"
                    : bill.status === "paid"
                    ? "status-active"
                    : bill.status === "partially_paid"
                    ? "status-warning"
                    : "status-danger"
                }`}
              >
                {isReturn
                  ? "Return recorded"
                  : bill.status === "partially_paid"
                  ? "Partial"
                  : bill.status === "unpaid"
                  ? "Unpaid"
                  : bill.status}
              </span>
            </div>
            <p className="text-xs text-[var(--ui-muted)] truncate">
              {formatDate(bill.createdAt)} at {formatTime(bill.createdAt)} · {bill.outletName || "Main Outlet"}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {!isReturn && (
            <button
              type="button"
              onClick={() => setShowInvoiceModal(true)}
              className="btn-premium-outline"
            >
              <Printer size={14} /> Invoice
            </button>
          )}
          {!isReturn && (
            <button
              type="button"
              onClick={handleSendWhatsApp}
              disabled={sendingWa}
              className="btn-premium bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-50"
            >
              <MessageCircle size={14} /> {sendingWa ? "Sending..." : "Send WhatsApp"}
            </button>
          )}
          {!isReturn && !hasReturns && (
            <button
              type="button"
              onClick={() => navigate(`/pos?editBillId=${bill.id}`, { state: { editBill: bill } })}
              className="btn-premium-outline"
            >
              <Edit2 size={14} /> Edit in POS
            </button>
          )}
          {canReturn && (
            <button
              type="button"
              onClick={() => setShowReturn(true)}
              className="btn-premium-outline"
            >
              <RotateCcw size={14} /> Return products
            </button>
          )}
          {!isReturn && !hasReturns && !["paid", "completed"].includes(bill.status) && (
            <button
              type="button"
              onClick={() => setShowAddPayment(true)}
              className="btn-premium-primary"
            >
              <CreditCard size={14} /> Collect Payment
            </button>
          )}
        </div>
      </div>

      {/* Sale Return / Linked Returns Callouts */}
      {isReturn && (
        <section className="glass-card space-y-1 text-xs">
          <Link className="font-semibold text-[var(--ui-accent)] underline" to={`/pos/bills/${bill.originalBillId}`}>
            Original invoice #{bill.originalBillNumber || bill.originalBillId}
          </Link>
          {bill.returnReason && (
            <p className="whitespace-pre-wrap break-words text-[var(--ui-muted)]">{bill.returnReason}</p>
          )}
        </section>
      )}
      {hasReturns && (
        <section className="glass-card space-y-2">
          <h2 className="text-xs font-semibold text-[var(--ui-text)]">Sale returns</h2>
          <ul className="space-y-1.5 text-xs">
            {bill.returns.map((entry) => (
              <li key={entry.id} className="flex flex-wrap justify-between gap-2">
                <Link className="font-semibold text-[var(--ui-accent)] underline" to={`/pos/bills/${entry.id}`}>
                  {entry.billNumber}
                </Link>
                <span className="text-[var(--ui-muted)] tabular-nums">
                  {formatDate(entry.createdAt)} · {formatCurrency(entry.amount)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Main 12-Column Split: Items & Payments (Left 8) + Summary & Info (Right 4) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-start">
        <div className="lg:col-span-8 space-y-3.5">
          {/* Items & Services */}
          <div className="table-container">
            <div className="px-3.5 py-2.5 border-b border-[var(--ui-border)] bg-[var(--ui-surface-2)] flex items-center justify-between">
              <span className="text-xs font-semibold text-[var(--ui-text)]">Items & Services</span>
              <span className="text-[11px] text-[var(--ui-muted)] tabular-nums">
                {lineItems.length} item{lineItems.length !== 1 ? "s" : ""}
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="premium-table">
                <thead>
                  <tr>
                    <th>Item</th>
                    <th>Served By</th>
                    <th className="text-center">Qty</th>
                    <th className="text-right">Price</th>
                  </tr>
                </thead>
                <tbody>
                  {lineItems.map((item, idx) => {
                    const serviceConsumptions = item.itemType === "service" ? (item.productConsumption || []) : [];
                    const packageServiceConsumptions = item.itemType === "package"
                      ? (item.includedServices || []).filter((s) => s.productConsumption?.length > 0)
                      : [];

                    return (
                      <React.Fragment key={`group-${idx}`}>
                        <tr>
                          <td>
                            <div className="flex items-center gap-2.5">
                              <div
                                className={`flex h-7 w-7 items-center justify-center rounded-lg shrink-0 ${
                                  item.itemType === "service"
                                    ? "bg-purple-50 text-purple-600 dark:bg-purple-500/15 dark:text-purple-300"
                                    : item.itemType === "package"
                                    ? "bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-300"
                                    : "bg-blue-50 text-blue-600 dark:bg-blue-500/15 dark:text-blue-300"
                                }`}
                              >
                                {item.itemType === "service" ? <Scissors size={13} /> : <Package size={13} />}
                              </div>
                              <div>
                                <p className="text-xs font-semibold text-[var(--ui-text)]">{item.itemName}</p>
                                <p className="text-[11px] text-[var(--ui-muted)] capitalize">{item.itemType}</p>
                              </div>
                            </div>
                          </td>
                          <td>
                            {item.staffAssigned ? (
                              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-[var(--ui-accent-soft)] text-[var(--ui-accent)] text-[11px] font-semibold">
                                {item.staffAssigned}
                              </span>
                            ) : (
                              <span className="text-xs text-[var(--ui-muted)]">—</span>
                            )}
                          </td>
                          <td className="text-center tabular-nums font-semibold">
                            {item.qty}
                            {(() => {
                              if (item.itemType === "product") {
                                const storedAbbr = item.productConsumption?.abbr;
                                if (storedAbbr) {
                                  return <span className="text-[11px] text-[var(--ui-muted)] font-normal ml-1">{storedAbbr}</span>;
                                }
                                const product = productMasters.find((p) => String(p.id) === String(item.itemId));
                                const um = product?.unitMaster;
                                const unitRole = item.productConsumption?.unit || "primary";
                                const abbr = um ? (unitRole === "secondary" ? um.secondaryAbbr : um.primaryAbbr) : "";
                                return abbr ? <span className="text-[11px] text-[var(--ui-muted)] font-normal ml-1">{abbr}</span> : null;
                              }
                              return null;
                            })()}
                          </td>
                          <td className="text-right font-semibold tabular-nums">
                            {formatCurrency(item.price * item.qty)}
                          </td>
                        </tr>

                        {serviceConsumptions.map((c, cIdx) => {
                          const product = productMasters.find((p) => String(p.id) === String(c.productId));
                          const um = product?.unitMaster;
                          const unitAbbr = um ? getUnitAbbr(um, c.unit || "primary") : "";
                          return (
                            <tr key={`svc-c-${idx}-${cIdx}`} className="bg-[var(--ui-surface-2)]">
                              <td className="pl-12" colSpan={2}>
                                <div className="flex items-center gap-2">
                                  <FlaskConical size={12} className="text-purple-500 shrink-0" />
                                  <div>
                                    <p className="text-[11px] font-medium text-[var(--ui-text)]">{product?.itemName || `Product #${c.productId}`}</p>
                                    {product?.productMeasureLabel && (
                                      <p className="text-[10px] text-[var(--ui-muted)]">Pack: {product.productMeasureLabel}</p>
                                    )}
                                  </div>
                                </div>
                              </td>
                              <td className="text-center tabular-nums text-[11px] font-semibold text-purple-600 dark:text-purple-300">
                                {c.qty} {unitAbbr}
                              </td>
                              <td className="text-right text-[11px] text-[var(--ui-muted)]">consumed</td>
                            </tr>
                          );
                        })}

                        {packageServiceConsumptions.map((svc, sIdx) =>
                          svc.productConsumption.map((c, cIdx) => {
                            const product = productMasters.find((p) => String(p.id) === String(c.productId));
                            const um = product?.unitMaster;
                            const unitAbbr = um ? getUnitAbbr(um, c.unit || "primary") : "";
                            return (
                              <tr key={`pkg-c-${idx}-${sIdx}-${cIdx}`} className="bg-[var(--ui-surface-2)]">
                                <td className="pl-12" colSpan={2}>
                                  <div className="flex items-center gap-2">
                                    <FlaskConical size={12} className="text-amber-500 shrink-0" />
                                    <div>
                                      <p className="text-[10px] text-amber-600 font-semibold">{svc.serviceName}</p>
                                      <p className="text-[11px] font-medium text-[var(--ui-text)]">{product?.itemName || `Product #${c.productId}`}</p>
                                    </div>
                                  </div>
                                </td>
                                <td className="text-center tabular-nums text-[11px] font-semibold text-amber-600 dark:text-amber-300">
                                  {c.qty} {unitAbbr}
                                </td>
                                <td className="text-right text-[11px] text-[var(--ui-muted)]">consumed</td>
                              </tr>
                            );
                          })
                        )}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Payment Details */}
          {bill.payments && bill.payments.length > 0 && (
            <div className="table-container">
              <div className="px-3.5 py-2.5 border-b border-[var(--ui-border)] bg-[var(--ui-surface-2)] flex items-center gap-2">
                <CreditCard size={14} className="text-[var(--ui-accent)]" />
                <span className="text-xs font-semibold text-[var(--ui-text)]">Payment History</span>
              </div>
              <div className="overflow-x-auto">
                <table className="premium-table">
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Mode</th>
                      <th className="text-right">Amount</th>
                      <th className="text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {bill.payments.map((payment) =>
                      (payment.details || []).map((detail, dIdx) => (
                        <tr key={`${payment.id}-${dIdx}`}>
                          <td className="text-[var(--ui-muted)] tabular-nums">
                            {payment.paymentDate
                              ? new Date(payment.paymentDate).toLocaleDateString("en-IN", { timeZone: 'Asia/Kuala_Lumpur', day: "2-digit", month: "short", year: "numeric" })
                              : "—"}
                          </td>
                          <td className="font-semibold capitalize">{detail.paymentMode?.replace("_", " ")}</td>
                          <td className="text-right font-semibold tabular-nums">
                            {formatCurrency(isReturn ? -detail.amount : detail.amount)}
                          </td>
                          <td className="text-right">
                            <span
                              className={`status-badge ${
                                payment.status === "completed"
                                  ? "status-active"
                                  : payment.status === "pending"
                                  ? "status-warning"
                                  : "status-danger"
                              }`}
                            >
                              {payment.status?.charAt(0).toUpperCase() + payment.status?.slice(1)}
                            </span>
                          </td>
                        </tr>
                      ))
                    )}
                    <tr className="bg-[var(--ui-surface-2)] font-semibold">
                      <td colSpan={2} className="text-right">{isReturn ? "Total Refund" : "Total Paid"}</td>
                      <td className="text-right text-emerald-600 dark:text-emerald-400 tabular-nums">
                        {formatCurrency(isReturn ? -bill.total : totalPaid)}
                      </td>
                      <td />
                    </tr>
                  </tbody>
                </table>
              </div>
              {bill.payments[0]?.transactionReference && (
                <p className="px-3.5 py-2 text-xs text-[var(--ui-muted)] border-t border-[var(--ui-border)]">
                  Transaction Ref: <span className="font-semibold text-[var(--ui-text)]">{bill.payments[0].transactionReference}</span>
                </p>
              )}
              {bill.payments[0]?.notes && (
                <p className="px-3.5 py-2 text-xs text-[var(--ui-muted)] border-t border-[var(--ui-border)]">
                  Notes: <span className="font-semibold text-[var(--ui-text)]">{bill.payments[0].notes}</span>
                </p>
              )}
            </div>
          )}
        </div>

        {/* Right Column: Summary & Transaction/Customer Info */}
        <div className="lg:col-span-4 space-y-3.5">
          <div className="glass-card space-y-2.5">
            <div className="pb-2 border-b border-[var(--ui-border)] flex items-center justify-between">
              <span className="text-xs font-semibold text-[var(--ui-text)]">Bill Summary</span>
              <span className="text-[11px] text-[var(--ui-muted)]">{bill.paymentMethod}</span>
            </div>

            <div className="space-y-1.5 text-xs">
              <div className="flex justify-between">
                <span className="text-[var(--ui-muted)]">Subtotal</span>
                <span className="font-semibold tabular-nums">{formatCurrency(bill.subtotal)}</span>
              </div>

              {bill.discountAmount > 0 && (
                <div className="flex justify-between items-center">
                  <span className="text-[var(--ui-muted)] flex items-center gap-1.5">
                    Discount
                    {bill.couponCode && (
                      <span className="px-1.5 py-0.5 rounded bg-[var(--ui-accent-soft)] text-[var(--ui-accent)] font-mono text-[10px] font-semibold">
                        {bill.couponCode}
                      </span>
                    )}
                  </span>
                  <span className="font-semibold text-emerald-600 tabular-nums">−{formatCurrency(bill.discountAmount)}</span>
                </div>
              )}

              {Number(bill.voucherDiscountAmount || 0) > 0 && (
                <div className="flex justify-between items-center">
                  <span className="text-[var(--ui-muted)] flex items-center gap-1.5">
                    Voucher
                    {bill.voucherCode && (
                      <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-600 font-mono text-[10px] font-semibold">
                        {bill.voucherCode}
                      </span>
                    )}
                  </span>
                  <span className="font-semibold text-emerald-600 tabular-nums">−{formatCurrency(bill.voucherDiscountAmount)}</span>
                </div>
              )}

              <div className="flex justify-between">
                <span className="text-[var(--ui-muted)]">Tax (8%)</span>
                <span className="font-semibold tabular-nums">{formatCurrency(bill.tax)}</span>
              </div>
            </div>

            <div className="pt-2.5 border-t border-[var(--ui-border)] space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[var(--ui-text)]">
                  {isReturn ? "Total Refunded" : "Total Charged"}
                </span>
                <span className="text-lg font-bold text-[var(--ui-accent)] tabular-nums">
                  {formatCurrency(bill.total)}
                </span>
              </div>
              {!isReturn && (
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[var(--ui-muted)]">Amount Paid</span>
                  <span className="font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
                    {formatCurrency(totalPaid)}
                  </span>
                </div>
              )}
              {!isReturn && balanceDue > 0.01 && (
                <div className="flex items-center justify-between text-xs">
                  <span className="text-rose-600 font-semibold">Balance Due</span>
                  <span className="font-bold text-rose-600 tabular-nums">{formatCurrency(balanceDue)}</span>
                </div>
              )}
            </div>

            {(bill.awardedVoucherCode || bill.awarded_voucher_code) && (
              <div className="p-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/20 text-xs flex items-center justify-between">
                <span className="text-emerald-700 dark:text-emerald-300 font-medium">Next-Visit Voucher</span>
                <span className="font-mono font-bold text-emerald-700 dark:text-emerald-300">
                  {bill.awardedVoucherCode || bill.awarded_voucher_code} (+{formatCurrency(bill.awardedVoucherAmount || bill.awarded_voucher_amount || 0)})
                </span>
              </div>
            )}
          </div>

          <div className="glass-card space-y-3">
            <div className="pb-2 border-b border-[var(--ui-border)] text-xs font-semibold text-[var(--ui-text)]">
              Transaction & Customer
            </div>

            <div className="space-y-2 text-xs">
              <div className="flex items-center gap-2.5">
                <Info size={14} className="text-[var(--ui-muted)] shrink-0" />
                <span className="font-semibold">#{bill.billNumber}</span>
              </div>
              <div className="flex items-center gap-2.5">
                <Calendar size={14} className="text-[var(--ui-muted)] shrink-0" />
                <span className="text-[var(--ui-muted)]">{formatDate(bill.createdAt)} at {formatTime(bill.createdAt)}</span>
              </div>
              <div className="flex items-center gap-2.5">
                <MapPin size={14} className="text-[var(--ui-muted)] shrink-0" />
                <span>{bill.outletName || "Main Outlet"}</span>
              </div>
            </div>

            <div className="pt-2.5 border-t border-[var(--ui-border)] space-y-2 text-xs">
              <div className="flex items-center gap-2.5">
                <User size={14} className="text-[var(--ui-muted)] shrink-0" />
                <span className="font-semibold">{bill.customer?.name || "Walk-in Guest"}</span>
              </div>
              {bill.customer?.phone && (
                <div className="pl-6 text-[var(--ui-muted)] tabular-nums">{bill.customer.phone}</div>
              )}
              {bill.payments && bill.payments.length > 0 && bill.payments.some((p) => (p.details || []).length > 0) && (
                <div className="pt-1.5 space-y-1">
                  {bill.payments.flatMap((p) => p.details || []).map((d, i) => (
                    <div key={i} className="flex items-center justify-between pl-6 text-[11px] text-[var(--ui-muted)]">
                      <span className="capitalize">{d.payment_mode || d.paymentMode}</span>
                      <span className="font-semibold text-[var(--ui-text)] tabular-nums">{formatCurrency(d.amount)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {showReturn && (
        <SaleReturnModal
          bill={bill}
          onClose={() => setShowReturn(false)}
          onSuccess={(record) => {
            setShowReturn(false);
            toast.success(`Sale return ${record.billNumber} recorded.`);
            navigate(`/pos/bills/${record.id}`);
          }}
        />
      )}

      {showAddPayment && (
        <AddPaymentModal
          bill={bill}
          onClose={() => setShowAddPayment(false)}
          onSuccess={(updated) => setBill(updated)}
        />
      )}

      {showInvoiceModal && (
        <InvoiceModal bill={bill} onClose={() => setShowInvoiceModal(false)} />
      )}
    </div>
  );
}

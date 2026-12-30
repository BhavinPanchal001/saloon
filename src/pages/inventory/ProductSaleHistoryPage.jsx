import { useEffect, useMemo, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { ArrowLeft, ShoppingBag, Scissors, X, Eye } from "lucide-react";
import { ListStatsBar } from "../../components/ui/ListLayout";
import { fetchProductsFromAPI, fetchBillsFromAPI, fetchServicesFromAPI, fetchProfitLossReportAPI, fetchOutletInventoryFromAPI } from "../../services/api";
import { useAuthStore } from "../../stores/authStore";
import { formatCurrency } from "../../utils/format";

export function ProductSaleHistoryPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const user = useAuthStore((state) => state.user);
  const isAdmin = user?.role === "admin" || user?.role === "super_admin";

  const canViewCost = isAdmin || user?.permissions?.includes("reports:view") || user?.permissions?.includes("*");
  const [profitSales, setProfitSales] = useState([]);
  const [product, setProduct] = useState(null);
  const [saleHistory, setSaleHistory] = useState([]);
  const [servicesList, setServicesList] = useState([]);
  const [isConnectedServicesModalOpen, setIsConnectedServicesModalOpen] = useState(false);
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");

  const filteredHistory = useMemo(() => {
    return saleHistory.filter((record) => {
      if (!record.createdAt) return true;
      const recordDate = new Date(record.createdAt);
      const checkDate = new Date(recordDate.getFullYear(), recordDate.getMonth(), recordDate.getDate());

      if (startDate) {
        const start = new Date(startDate);
        const startCompare = new Date(start.getFullYear(), start.getMonth(), start.getDate());
        if (checkDate < startCompare) return false;
      }

      if (endDate) {
        const end = new Date(endDate);
        const endCompare = new Date(end.getFullYear(), end.getMonth(), end.getDate());
        if (checkDate > endCompare) return false;
      }

      return true;
    });
  }, [saleHistory, startDate, endDate]);

  const connectedServices = useMemo(() => {
    if (!product || !servicesList) return [];
    return servicesList.filter((service) => {
      const linkages = service.productLinkages || service.product_linkages || [];
      return linkages.some(
        (linkage) =>
          String(linkage.inventoryId || linkage.inventory_id) === String(product.id)
      );
    });
  }, [product, servicesList]);

  const getProductQuantityUsed = (service) => {
    if (!product) return null;
    const linkages = service.productLinkages || service.product_linkages || [];
    const linkage = linkages.find(
      (l) => String(l.inventoryId || l.inventory_id) === String(product.id)
    );
    if (!linkage) return null;
    
    let unitAbbr = linkage.consumptionUnit || linkage.consumption_unit || 'primary';
    if (product.unitMaster) {
      if (unitAbbr === 'secondary') {
        unitAbbr = product.unitMaster.secondaryAbbr;
      } else if (unitAbbr === 'primary') {
        unitAbbr = product.unitMaster.primaryAbbr;
      }
    }
    return `${linkage.quantityUsed ?? linkage.quantity_used} ${unitAbbr}`;
  };

  useEffect(() => {
    const loadData = async () => {
      try {
        setIsLoading(true);
        setError("");

        const [products, bills, services, profit, inventory] = await Promise.all([
          fetchProductsFromAPI(),
          fetchBillsFromAPI(isAdmin ? {} : { outletId: user?.outlet_id }),
          fetchServicesFromAPI(),
          canViewCost ? fetchProfitLossReportAPI(isAdmin ? undefined : user?.outlet_id).catch(() => null) : Promise.resolve(null),
          fetchOutletInventoryFromAPI(isAdmin ? {} : { outletId: user?.outlet_id }),
        ]);

        const foundProduct = products.find((p) => String(p.id) === String(id));
        if (!foundProduct) {
          setError("Product not found.");
          return;
        }
        const issuedStock = inventory
          .filter((item) => String(item.productId) === String(id))
          .reduce((total, item) => total + (Number(item.currentStock) || 0), 0);
        setProduct({ ...foundProduct, issuedStock });
        setServicesList(services);
        setProfitSales((profit?.productSales || []).filter((sale) => String(sale.productId) === String(id)));

        const historyItems = [];
        bills.forEach((bill) => {
          const items = bill.lineItems || [];
          items.forEach((item) => {
            const type = item.itemType || item.item_type;
            const itemId = item.itemId || item.item_id;
            const name = item.itemName || item.item_name;
            const consumption = item.productConsumption || item.product_consumption;

            // Case 1: Product was sold directly
            if (type === 'product' && String(itemId) === String(id)) {
              let unitAbbr = '';
              if (consumption && consumption.abbr) {
                unitAbbr = consumption.abbr;
              } else if (foundProduct.unitMaster) {
                const unitRole = (consumption && consumption.unit) || 'primary';
                if (unitRole === 'secondary') {
                  unitAbbr = foundProduct.unitMaster.secondaryAbbr || foundProduct.unitMaster.secondary_abbr;
                } else {
                  unitAbbr = foundProduct.unitMaster.primaryAbbr || foundProduct.unitMaster.primary_abbr;
                }
              }

              historyItems.push({
                billId: bill.id,
                billNumber: bill.billNumber || bill.bill_number,
                createdAt: bill.createdAt || bill.created_at,
                customerName: bill.customer?.name || 'Walk-in Customer',
                outletName: bill.Outlet?.name || bill.outletName || 'Default Outlet',
                soldAs: 'Direct Sale',
                billLineId: item.id,
                barcode: item.barcode,
                qty: item.qty,
                unit: unitAbbr,
                price: Number(item.price),
                total: Number(item.price) * Number(item.qty),
              });
            }
            if (type === 'package') {
              (item.includedServices || []).forEach((svc) => {
                (svc.productConsumption || []).filter((c) => String(c.productId) === String(id)).forEach((c) => historyItems.push({
                  billId: bill.id, billNumber: bill.billNumber, createdAt: bill.createdAt,
                  customerName: bill.customer?.name || 'Walk-in Customer', outletName: bill.outletName,
                  soldAs: 'Consumed in Package', serviceName: `${name} → ${svc.serviceName}`, qty: c.qty,
                  unit: c.unit === 'secondary' ? foundProduct.unitMaster?.secondaryAbbr : foundProduct.unitMaster?.primaryAbbr,
                }));
              });
            }
            // Case 2: Product was consumed as part of a service
            if (type === 'service' && consumption) {
              const consumptions = Array.isArray(consumption) ? consumption : [];
              const matchingConsumption = consumptions.find(
                (c) => String(c.productId || c.inventoryId || c.inventory_id) === String(id)
              );
              if (matchingConsumption) {
                let unitAbbr = matchingConsumption.unit || matchingConsumption.consumptionUnit || 'primary';
                if (foundProduct.unitMaster) {
                  if (unitAbbr === 'secondary') {
                    unitAbbr = foundProduct.unitMaster.secondaryAbbr || foundProduct.unitMaster.secondary_abbr;
                  } else if (unitAbbr === 'primary') {
                    unitAbbr = foundProduct.unitMaster.primaryAbbr || foundProduct.unitMaster.primary_abbr;
                  }
                }

                historyItems.push({
                  billId: bill.id,
                  billNumber: bill.billNumber || bill.bill_number,
                  createdAt: bill.createdAt || bill.created_at,
                  customerName: bill.customer?.name || 'Walk-in Customer',
                  outletName: bill.Outlet?.name || bill.outletName || 'Default Outlet',
                  soldAs: 'Consumed in Service',
                  serviceName: name,
                  serviceId: itemId,
                  qty: matchingConsumption.qty || matchingConsumption.quantityUsed || 1,
                  unit: unitAbbr,
                  price: Number(item.price), // Service price
                  servicePrice: Number(item.price),
                });
              }
            }
          });
        });

        // Sort by date descending
        historyItems.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
        setSaleHistory(historyItems);
      } catch (err) {
        console.error("Failed to load product sale history:", err);
        setError("Failed to load sale history record.");
      } finally {
        setIsLoading(false);
      }
    };

    if (id) {
      loadData();
    }
  }, [id, isAdmin, user]);

  if (isLoading) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center">
        <div className="w-8 h-8 border-4 border-[var(--ui-border)] border-t-[var(--ui-accent)] rounded-full animate-spin"></div>
        <p className="mt-3 text-xs text-[var(--ui-muted)] font-medium">Loading sale history...</p>
      </div>
    );
  }

  if (error || !product) {
    return (
      <div className="space-y-3">
        <button
          type="button"
          onClick={() => navigate("/inventory")}
          className="btn-premium-outline !px-2.5 !py-1.5 text-xs"
        >
          <ArrowLeft size={14} /> Back to Inventory
        </button>
        <div className="glass-card p-8 text-center text-xs text-rose-600">
          {error || "Product not found."}
        </div>
      </div>
    );
  }

  const centralStockDisplay = `${
    product.unitMaster && product.consumptionUnit === "secondary"
      ? (Number(product.centralStock) * product.unitMaster.conversionRatio).toFixed(4).replace(/\.?0+$/, "")
      : product.centralStock
  }${product.unitMaster ? ` ${product.consumptionUnit === "secondary" ? product.unitMaster.secondaryAbbr : product.unitMaster.primaryAbbr}` : ""}`;

  const issuedStockDisplay = `${
    product.unitMaster && product.consumptionUnit === "secondary"
      ? (Number(product.issuedStock) * product.unitMaster.conversionRatio).toFixed(4).replace(/\.?0+$/, "")
      : product.issuedStock
  }${product.unitMaster ? ` ${product.consumptionUnit === "secondary" ? product.unitMaster.secondaryAbbr : product.unitMaster.primaryAbbr}` : ""}`;

  return (
    <div className="space-y-3.5">
      {/* Compact Header Card */}
      <div className="glass-card flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => navigate("/inventory")}
            className="btn-premium-outline !px-2.5 !py-1.5 text-xs shrink-0"
          >
            <ArrowLeft size={14} /> Back
          </button>
          <div className="min-w-0">
            <h1 className="text-base font-semibold text-[var(--ui-text)] truncate">{product.itemName}</h1>
            <p className="text-xs text-[var(--ui-muted)] truncate font-mono">
              Barcode: {product.barcode || "Not recorded"}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setIsConnectedServicesModalOpen(true)}
          className="btn-premium-outline shrink-0"
        >
          <Scissors size={14} />
          Linked Services ({connectedServices.length})
        </button>
      </div>

      <ListStatsBar
        items={[
          { label: "Base Price", value: formatCurrency(product.unitPrice), tone: "accent" },
          { label: "Central Stock", value: centralStockDisplay, tone: "success" },
          { label: isAdmin ? "Issued to Outlets" : "This Outlet", value: issuedStockDisplay, tone: "warning" },
          { label: "Transactions", value: filteredHistory.length },
        ]}
      />

      {/* 12-Column Split: Transactions Table (Left 8) + Product Info Card (Right 4) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-start">
        {/* Left (8 cols): Transactions Table */}
        <div className="lg:col-span-8 space-y-3">
          <div className="table-container">
            <div className="px-3.5 py-2.5 border-b border-[var(--ui-border)] bg-[var(--ui-surface-2)] flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[var(--ui-text)]">
                Sale & Utilization Log ({filteredHistory.length})
              </span>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface)] px-2 py-1 text-xs text-[var(--ui-text)]"
                  title="From date"
                />
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface)] px-2 py-1 text-xs text-[var(--ui-text)]"
                  title="To date"
                />
                {(startDate || endDate) && (
                  <button
                    type="button"
                    onClick={() => {
                      setStartDate("");
                      setEndDate("");
                    }}
                    className="text-xs text-[var(--ui-accent)] hover:underline font-medium"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>

            {filteredHistory.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="premium-table">
                  <thead>
                    <tr>
                      <th>Type</th>
                      <th>Bill #</th>
                      <th>Date</th>
                      <th>Customer / Outlet</th>
                      <th>Qty</th>
                      <th className="text-right">Total / Margin</th>
                      <th className="text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredHistory.map((record, index) => {
                      const sale = canViewCost && record.soldAs === "Direct Sale"
                        ? profitSales.find((entry) => entry.lineId === record.billLineId)
                        : null;
                      return (
                        <tr key={index}>
                          <td>
                            <span
                              className={`status-badge gap-1 ${
                                record.soldAs === "Direct Sale"
                                  ? "status-active"
                                  : "bg-purple-50 text-purple-700 dark:bg-purple-500/15 dark:text-purple-300"
                              }`}
                            >
                              {record.soldAs === "Direct Sale" ? <ShoppingBag size={11} /> : <Scissors size={11} />}
                              {record.soldAs}
                            </span>
                          </td>
                          <td className="font-mono font-semibold text-[var(--ui-text)]">
                            {record.billNumber}
                          </td>
                          <td className="text-[var(--ui-muted)] tabular-nums whitespace-nowrap">
                            {new Date(record.createdAt).toLocaleDateString("en-US", {
                              day: "numeric",
                              month: "short",
                              year: "numeric",
                            })}
                          </td>
                          <td>
                            <div className="font-semibold text-[var(--ui-text)]">{record.customerName}</div>
                            <div className="text-[11px] text-[var(--ui-muted)]">{record.outletName}</div>
                            {record.soldAs !== "Direct Sale" && record.serviceName && (
                              <button
                                type="button"
                                onClick={() => navigate(`/services/${record.serviceId}`)}
                                className="text-[11px] text-[var(--ui-accent)] hover:underline font-medium mt-0.5"
                              >
                                {record.serviceName}
                              </button>
                            )}
                          </td>
                          <td className="tabular-nums font-semibold">
                            {record.qty} {record.unit}
                          </td>
                          <td className="text-right tabular-nums">
                            {record.soldAs === "Direct Sale" ? (
                              <div>
                                <div className="font-semibold text-[var(--ui-text)]">{formatCurrency(record.total)}</div>
                                {sale && (
                                  <div className="text-[10px] text-[var(--ui-muted)]">
                                    Profit: {sale.grossProfit == null ? "—" : formatCurrency(sale.grossProfit)}
                                  </div>
                                )}
                              </div>
                            ) : (
                              <span className="text-[var(--ui-muted)]">Consumed</span>
                            )}
                          </td>
                          <td className="text-right">
                            <button
                              type="button"
                              onClick={() => navigate(`/pos/bills/${record.billId}`)}
                              className="p-2 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg transition-colors"
                              title="View Invoice"
                            >
                              <Eye className="w-4 h-4" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="p-10 text-center text-xs text-[var(--ui-muted)]">
                {startDate || endDate
                  ? "No transactions in the selected date range."
                  : "No sales history has been recorded for this product yet."}
              </div>
            )}
          </div>
        </div>

        {/* Right (4 cols): Product Info Card */}
        <div className="lg:col-span-4 space-y-3.5">
          <div className="glass-card space-y-2.5">
            <div className="pb-2 border-b border-[var(--ui-border)] text-xs font-semibold text-[var(--ui-text)]">
              Product Details
            </div>
            <div className="space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-[var(--ui-muted)]">Base Price</span>
                <span className="font-semibold tabular-nums">{formatCurrency(product.unitPrice)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--ui-muted)]">Unit Group</span>
                <span className="font-semibold">
                  {product.unitMaster
                    ? `${product.unitMaster.primaryAbbr} ↔ ${product.unitMaster.secondaryAbbr}`
                    : "—"}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--ui-muted)]">Central Stock</span>
                <span className="font-semibold tabular-nums">{centralStockDisplay}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--ui-muted)]">{isAdmin ? "Issued to Outlets" : "This Outlet"}</span>
                <span className="font-semibold tabular-nums">{issuedStockDisplay}</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Connected Services Modal */}
      {isConnectedServicesModalOpen && product ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 px-4 backdrop-blur-sm">
          <div className="card-solid w-full max-w-lg max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between pb-3 border-b border-[var(--ui-border)]">
              <div>
                <h2 className="text-base font-semibold text-[var(--ui-text)]">Connected Services</h2>
                <p className="text-xs text-[var(--ui-muted)]">
                  Services linked to <span className="font-semibold text-[var(--ui-text)]">{product.itemName}</span>
                </p>
              </div>
              <button
                type="button"
                className="p-1.5 rounded-lg text-[var(--ui-muted)] hover:bg-[var(--ui-surface-2)] hover:text-[var(--ui-text)]"
                onClick={() => setIsConnectedServicesModalOpen(false)}
              >
                <X size={16} />
              </button>
            </div>

            <div className="overflow-y-auto flex-1 mt-3 custom-scrollbar space-y-2">
              {connectedServices.length > 0 ? (
                connectedServices.map((service) => (
                  <div
                    key={service.id}
                    onClick={() => {
                      setIsConnectedServicesModalOpen(false);
                      navigate(`/services/${service.id}`);
                    }}
                    className="flex items-center justify-between rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface-2)] p-3 hover:border-[var(--ui-accent)] cursor-pointer transition-colors"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Scissors className="h-4 w-4 text-[var(--ui-accent)] shrink-0" />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[var(--ui-text)] truncate">
                          {service.serviceName || service.service_name}
                        </p>
                        <p className="text-[11px] text-[var(--ui-muted)] tabular-nums">
                          {service.duration} min • {formatCurrency(service.price)}
                        </p>
                      </div>
                    </div>
                    <span className="px-2 py-0.5 rounded-full bg-[var(--ui-accent-soft)] text-[var(--ui-accent)] text-[11px] font-semibold shrink-0 tabular-nums">
                      Qty: {getProductQuantityUsed(service)}
                    </span>
                  </div>
                ))
              ) : (
                <div className="rounded-lg border border-dashed border-[var(--ui-border)] p-6 text-center text-xs text-[var(--ui-muted)]">
                  This product is not linked to any services yet.
                </div>
              )}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

import { useConfirm } from "../../components/ui/ConfirmProvider";
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { X, ArrowLeftRight, Pencil, Trash2, Tag, Images, ChevronLeft, ChevronRight, Scissors, ShoppingBag, Barcode } from "lucide-react";
import { PageHeader } from "../../components/ui/PageHeader";
import { ImageUpload } from "../../components/ui/ImageUpload";
import { AuditHistoryButton, AuditHistoryModal } from "../../components/audit";
import {
  createProductAPI,
  fetchProductsFromAPI,
  updateProductAPI,
  deleteProductAPI,
} from "../../services/api";
import {
  fetchUnitMastersFromAPI,
  fetchOutletsFromAPI,
  fetchServicesFromAPI,
  fetchPackagesFromAPI,
  fetchPurchaseOrdersFromAPI,
  createPurchaseOrderAPI,
  fetchOutletInventoryFromAPI,
  issueProductToOutletAPI,
  fetchOutletProductPricesFromAPI,
  saveOutletProductPriceAPI,
  deleteOutletProductPriceAPI,
} from "../../services/api";
import { useAuthStore } from "../../stores/authStore";
import { formatCurrency } from "../../utils/format";
import { getAvailableUnits, getUnitAbbr, convertToBase, convertFromBase, formatStock } from "../../utils/unitConversion";

import { generateProductBarcode } from "../../utils/barcodeLabels";
import { BarcodePrintModal } from "./components/BarcodePrintModal";

const initialProductForm = {
  itemName: "",
  barcode: "",
  openingUnitCost: "",
  unitPrice: "",
  openingStock: "",
  unitMasterId: "",
  purchaseUnit: "primary",
  consumptionUnit: "primary",
  productMeasure: 1,
  productMeasureUnit: "primary",
  images: [],
};

const initialPoForm = {
  supplierName: "",
  productId: "",
  qty: 1,
  unit: "primary",
  totalCost: "",
};

const initialIssueForm = {
  productId: "",
  outletId: "",
  qty: 1,
  sellingPrice: "",
};

const initialOutletPriceForm = {
  type: "product",
  outletId: "",
  serviceId: "",
  packageId: "",
  productId: "",
  price: "",
};

export function InventoryPage() {
  const confirmAction = useConfirm();
  const navigate = useNavigate();
  const user = useAuthStore((state) => state.user);
  const isAdmin = user?.role === "admin" || user?.role === "super_admin";
  const scopedOutletId = isAdmin ? "" : user?.outlet_id || "";

  const [barcodePrintProducts, setBarcodePrintProducts] = useState(null);
  const [activeTab, setActiveTab] = useState("product_master");
  const [outletFilter, setOutletFilter] = useState("");
  const [productMasters, setProductMasters] = useState([]);
  const [inventory, setInventory] = useState([]);
  const [outlets, setOutlets] = useState([]);
  const [unitMasterList, setUnitMasterList] = useState([]);
  const [servicesList, setServicesList] = useState([]);
  const [packagesList, setPackagesList] = useState([]);
  const [outletPrices, setOutletPrices] = useState([]);
  const [outletPriceFilter, setOutletPriceFilter] = useState("");
  const [isProductModalOpen, setIsProductModalOpen] = useState(false);
  const [isPoModalOpen, setIsPoModalOpen] = useState(false);
  const [isIssueModalOpen, setIsIssueModalOpen] = useState(false);
  const [isOutletPriceModalOpen, setIsOutletPriceModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState(null);
  const [isEditProductModalOpen, setIsEditProductModalOpen] = useState(false);
  const [editProductForm, setEditProductForm] = useState(initialProductForm);
  const [editingOutletPrice, setEditingOutletPrice] = useState(null);
  const [productForm, setProductForm] = useState(initialProductForm);
  const [poForm, setPoForm] = useState(initialPoForm);
  const [readingImages, setReadingImages] = useState(false);
  const [issueForm, setIssueForm] = useState(initialIssueForm);
  const [outletPriceForm, setOutletPriceForm] = useState(initialOutletPriceForm);
  const [feedback, setFeedback] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [lightboxImages, setLightboxImages] = useState([]);
  const [lightboxIndex, setLightboxIndex] = useState(0);
  const [isLightboxOpen, setIsLightboxOpen] = useState(false);
  
  // Audit history state
  const [auditModalOpen, setAuditModalOpen] = useState(false);
  const [auditEntity, setAuditEntity] = useState({ type: null, id: null, name: null });

  // Connected services state
  const [selectedProductForServices, setSelectedProductForServices] = useState(null);
  const [isConnectedServicesModalOpen, setIsConnectedServicesModalOpen] = useState(false);

  const openLightbox = (images, index = 0) => {
    setLightboxImages(images);
    setLightboxIndex(index);
    setIsLightboxOpen(true);
  };

  const openAuditHistory = (entityType, entityId, entityName) => {
    setAuditEntity({ type: entityType, id: entityId, name: entityName });
    setAuditModalOpen(true);
  };

  const latestLoad = useRef(0);
  const loadInventoryPage = async () => {
    const request = ++latestLoad.current;
    try {
      const [productList, inventoryItems, outletList, unitMasters, serviceList, packageList, priceList] = await Promise.all([
        fetchProductsFromAPI({ status: 'active' }),
        fetchOutletInventoryFromAPI(isAdmin ? {} : { outletId: user?.outlet_id }),
        fetchOutletsFromAPI(),
        fetchUnitMastersFromAPI({ status: 'active' }),
        fetchServicesFromAPI(),
        fetchPackagesFromAPI(),
        fetchOutletProductPricesFromAPI(isAdmin ? {type:"all"} : {outletId: scopedOutletId}),
      ]);

      if (request !== latestLoad.current) return;
      const issuedByProduct = new Map();
      for (const item of inventoryItems) {
        issuedByProduct.set(item.productId, (issuedByProduct.get(item.productId) || 0) + Number(item.currentStock));
      }
      setProductMasters(productList.map(product => {
        const issuedStock = Number((issuedByProduct.get(product.id) || 0).toFixed(4));
        return {...product, issuedStock, totalNetworkStock: Number((product.centralStock + issuedStock).toFixed(4))};
      }));
      const overrides = new Map(priceList.filter(row => row.type === 'product')
        .map(row => [`${row.outletId}:${row.productId}`, row.price]));
      setInventory(inventoryItems.map(row => ({
        ...row, unitPrice: overrides.get(`${row.outletId}:${row.productId}`) ?? row.unitPrice,
      })));
      setOutlets(outletList || []);
      setUnitMasterList(unitMasters.map((u) => ({
        id: u.id,
        groupName: u.group_name,
        primaryUnit: u.primary_unit,
        primaryAbbr: u.primary_abbr,
        secondaryUnit: u.secondary_unit,
        secondaryAbbr: u.secondary_abbr,
        conversionRatio: Number(u.conversion_ratio),
        status: u.status,
      })));
      setServicesList(serviceList);
      setPackagesList(packageList);
      setOutletPrices(priceList);
    } catch (err) {
      if (request !== latestLoad.current) return;
      console.error('[Inventory] Failed to load data:', err);
      setErrorMessage('Failed to load inventory data: ' + (err.message || 'Unknown error'));
    }
  };

  useEffect(() => {
    if (!user) return;
    loadInventoryPage();
    window.addEventListener("focus", loadInventoryPage);
    return () => {
      latestLoad.current++;
      window.removeEventListener("focus", loadInventoryPage);
    };
  }, [isAdmin, user]);

  const closeIssue = () => {
    setIssueForm(initialIssueForm);
    setIsIssueModalOpen(false);
    setErrorMessage("");
  };

  const outletNameById = useMemo(
    () => Object.fromEntries(outlets.map((outlet) => [outlet.id, outlet.name])),
    [outlets],
  );

  const selectedPoProduct = useMemo(
    () => productMasters.find((item) => item.id === poForm.productId),
    [poForm.productId, productMasters],
  );

  const selectedPoUnitMaster = useMemo(
    () => selectedPoProduct?.unitMaster || null,
    [selectedPoProduct],
  );

  const selectedProductUnitMaster = useMemo(
    () => unitMasterList.find((u) => u.id === Number(productForm.unitMasterId)) || null,
    [productForm.unitMasterId, unitMasterList],
  );

  const selectedEditProductUnitMaster = useMemo(
    () => unitMasterList.find((u) => u.id === Number(editProductForm.unitMasterId)) || null,
    [editProductForm.unitMasterId, unitMasterList],
  );

  const openEditProduct = (item) => {
    resetMessages();
    setEditingProduct(item);
    const unitMaster = item.unitMaster;
    const isSecondary = item.productMeasureUnit === 'secondary';
    const rawOpeningStock = item.openingStock ?? item.opening_stock ?? item.centralStock ?? 0;
    const displayStock = unitMaster && isSecondary
      ? Number(rawOpeningStock) * unitMaster.conversionRatio
      : rawOpeningStock;

    setEditProductForm({
      itemName: item.itemName,
      barcode: item.barcode || "",
      openingUnitCost: item.opening_unit_cost ?? "",
      unitPrice: String(item.unitPrice),
      openingStock: String(displayStock !== undefined && displayStock !== null ? displayStock : ""),
      unitMasterId: item.unitMaster?.id ?? item.unit_master_id ?? "",
      purchaseUnit: item.purchaseUnit || "primary",
      consumptionUnit: item.consumptionUnit || "primary",
      productMeasure: item.productMeasure || 1,
      productMeasureUnit: item.productMeasureUnit || "primary",
      images: Array.isArray(item.images) ? item.images : [],
    });
    setReadingImages(false);
    setIsEditProductModalOpen(true);
  };

  const handleEditProductSubmit = async (event) => {
    event.preventDefault();
    resetMessages();
    try {
      const openingStockNum = editProductForm.openingStock !== "" ? Number(editProductForm.openingStock) : 0;
      const unitMaster = selectedEditProductUnitMaster;
      const baseOpeningStock = unitMaster && editProductForm.productMeasureUnit === 'secondary'
        ? openingStockNum / unitMaster.conversionRatio
        : openingStockNum;

      await updateProductAPI(editingProduct.id, {
        item_name: editProductForm.itemName,
        barcode: editProductForm.barcode,
        opening_unit_cost: editProductForm.openingUnitCost === "" ? null : editProductForm.openingUnitCost,
        unit_price: editProductForm.unitPrice,
        opening_stock: baseOpeningStock,
        unit_master_id: editProductForm.unitMasterId || null,
        purchase_unit: editProductForm.purchaseUnit,
        consumption_unit: editProductForm.consumptionUnit,
        product_measure: editProductForm.productMeasure,
        product_measure_unit: editProductForm.productMeasureUnit,
        images: editProductForm.images || [],
      });
      setIsEditProductModalOpen(false);
      setFeedback("Product updated successfully.");
      await loadInventoryPage();
    } catch (error) {
      setErrorMessage(error.message || "Unable to update product.");
    }
  };

  const handleDeleteProduct = async (item) => {
    if (!await confirmAction(`Archive "${item.itemName}"? It will be removed from the active catalog. Stock and transaction history will be preserved.`, { title: "Archive product", confirmText: "Archive" })) return;
    resetMessages();
    try {
      await deleteProductAPI(item.id);
      setFeedback(`"${item.itemName}" archived. Stock and transaction history have been preserved.`);
      await loadInventoryPage();
    } catch (error) {
      setErrorMessage(error.message || "Unable to delete product.");
    }
  };

  const selectedIssueProduct = useMemo(
    () => productMasters.find((item) => item.id === issueForm.productId),
    [issueForm.productId, productMasters],
  );

  const connectedServices = useMemo(() => {
    if (!selectedProductForServices || !servicesList) return [];
    return servicesList.filter((service) => {
      const linkages = service.productLinkages || service.product_linkages || [];
      return linkages.some(
        (linkage) =>
          String(linkage.inventoryId || linkage.inventory_id) === String(selectedProductForServices.id)
      );
    });
  }, [selectedProductForServices, servicesList]);

  const getProductQuantityUsed = (service) => {
    if (!selectedProductForServices) return null;
    const linkages = service.productLinkages || service.product_linkages || [];
    const linkage = linkages.find(
      (l) => String(l.inventoryId || l.inventory_id) === String(selectedProductForServices.id)
    );
    if (!linkage) return null;
    
    let unitAbbr = linkage.consumptionUnit || linkage.consumption_unit || 'primary';
    if (selectedProductForServices.unitMaster) {
      if (unitAbbr === 'secondary') {
        unitAbbr = selectedProductForServices.unitMaster.secondaryAbbr;
      } else if (unitAbbr === 'primary') {
        unitAbbr = selectedProductForServices.unitMaster.primaryAbbr;
      }
    }
    return `${linkage.quantityUsed ?? linkage.quantity_used} ${unitAbbr}`;
  };

  const resetMessages = () => {
    setFeedback("");
    setErrorMessage("");
  };

  const handleProductSubmit = async (event) => {
    event.preventDefault();
    resetMessages();

    try {
      const openingStock = productForm.openingStock ? Number(productForm.openingStock) : 0;
      const unitMaster = selectedProductUnitMaster;
      const baseOpeningStock = unitMaster && productForm.productMeasureUnit === 'secondary'
        ? openingStock / unitMaster.conversionRatio
        : openingStock;

      await createProductAPI({
        ...productForm,
        openingStock: baseOpeningStock,
        unitMasterId: productForm.unitMasterId || null,
      });
      setProductForm(initialProductForm);
      setIsProductModalOpen(false);
      setFeedback("Product master created. You can now raise a purchase order against it.");
      await loadInventoryPage();
    } catch (error) {
      setErrorMessage(error.message || "Unable to create product master.");
    }
  };

  const handlePoChange = (event) => {
    const { name, value } = event.target;

    setPoForm((current) => {
      const next = { ...current, [name]: value };
      const selectedItem = productMasters.find(
        (item) => item.id === (name === "productId" ? value : current.productId),
      );
      const qtyValue = Number(name === "qty" ? value : current.qty);

      if ((name === "productId" || name === "qty") && selectedItem && qtyValue > 0) {
        next.totalCost = selectedItem.opening_unit_cost == null ? "" : String(Number(selectedItem.opening_unit_cost) * convertToBase(qtyValue, selectedItem.unitMaster?.conversionRatio || 1, current.unit));
      }

      if ((name === "productId" || name === "qty") && (!selectedItem || qtyValue <= 0)) {
        next.totalCost = "";
      }

      return next;
    });
  };

  const handlePoSubmit = async (event) => {
    event.preventDefault();
    resetMessages();

    try {
      // Transform single-product form data to backend expected format
      const rawQty = Number(poForm.qty) || 1;
      const totalCost = Number(poForm.totalCost) || 0;
      
      const qty = poForm.unit === "secondary" && selectedPoUnitMaster
        ? rawQty / selectedPoUnitMaster.conversionRatio
        : rawQty;

      const unitPrice = qty > 0 ? totalCost / qty : 0;
      await createPurchaseOrderAPI({
        supplierName: poForm.supplierName,
        items: [{
          productId: poForm.productId,
          qty: qty,
          unitPrice: unitPrice,
        }],
        taxRate: 0,
      });
      setPoForm(initialPoForm);
      setIsPoModalOpen(false);
      setFeedback("Purchase order recorded and stock moved into central inventory.");
      await loadInventoryPage();
    } catch (error) {
      setErrorMessage(error.message || "Unable to create purchase order.");
    }
  };

  const filteredInventory = useMemo(() => {
    if (!outletFilter) return inventory;
    return inventory.filter((item) => String(item.outletId) === String(outletFilter));
  }, [inventory, outletFilter]);

  const filteredOutletPrices = useMemo(() => {
    if (!outletPriceFilter) return outletPrices;
    return outletPrices.filter((r) => String(r.outletId) === String(outletPriceFilter));
  }, [outletPrices, outletPriceFilter]);

  const outletPriceFormItemId = outletPriceForm.type === "service"
    ? outletPriceForm.serviceId
    : outletPriceForm.type === "package"
      ? outletPriceForm.packageId
      : outletPriceForm.productId;

  const outletPriceFormBasePrice = useMemo(() => {
    if (outletPriceForm.type === "service") {
      return servicesList.find((s) => String(s.id) === String(outletPriceForm.serviceId))?.price || 0;
    }
    if (outletPriceForm.type === "package") {
      return packagesList.find((p) => String(p.id) === String(outletPriceForm.packageId))?.price || 0;
    }
    if (outletPriceForm.type === "product") {
      return productMasters.find((p) => String(p.id) === String(outletPriceForm.productId))?.unitPrice || 0;
    }
    return 0;
  }, [outletPriceForm.type, outletPriceFormItemId, servicesList, packagesList, productMasters]);

  const handleIssueSubmit = async (event) => {
    event.preventDefault();
    resetMessages();

    // Frontend validation
    if (!issueForm.outletId || issueForm.outletId === '') {
      setErrorMessage("Please select an outlet.");
      return;
    }
    if (!issueForm.productId || issueForm.productId === '') {
      setErrorMessage("Please select a product.");
      return;
    }

    try {
      const quantity = Number(issueForm.qty);
      if (!Number.isFinite(quantity) || quantity <= 0) {
        setErrorMessage("Enter a quantity greater than zero.");
        return;
      }
      const selectedProd = productMasters.find((p) => String(p.id) === String(issueForm.productId));
      const isSecondary = selectedProd?.consumptionUnit === 'secondary';
      const qtyToIssue = isSecondary && selectedProd?.unitMaster
        ? quantity / selectedProd.unitMaster.conversionRatio
        : quantity;

      const issuedStock = await issueProductToOutletAPI({
        outletId: issueForm.outletId,
        productId: issueForm.productId,
        qty: qtyToIssue,
        sellingPrice: issueForm.sellingPrice,
      });
      setIssueForm({
        ...initialIssueForm,
        outletId: isAdmin ? "" : user?.outlet_id || "",
      });
      setIsIssueModalOpen(false);

      const isSecondaryRet = selectedProd?.consumptionUnit === 'secondary';
      const displayQty = isSecondaryRet && selectedProd?.unitMaster
        ? (Number(issuedStock.qty) * selectedProd.unitMaster.conversionRatio).toFixed(4).replace(/\.?0+$/, "")
        : issuedStock.qty;
      const displayUnit = selectedProd?.unitMaster
        ? (isSecondaryRet ? selectedProd.unitMaster.secondaryAbbr : selectedProd.unitMaster.primaryAbbr)
        : "units";

      setFeedback(
        `${displayQty} ${displayUnit} of ${issuedStock.itemName} issued to ${issuedStock.outletName}.`,
      );
      if (issuedStock.lowStockWarning) {
        const { productName, outletName, currentStock, isOutOfStock } = issuedStock.lowStockWarning;
        const warningMsg = isOutOfStock
          ? `⚠️ ${productName} is now OUT OF STOCK at ${outletName}.`
          : `⚠️ Low stock alert: ${productName} has only ${formatStock(currentStock, selectedProd)} left at ${outletName}.`;
        setErrorMessage(warningMsg);
      }
      await loadInventoryPage();
    } catch (error) {
      setErrorMessage(error.message || "Unable to issue stock to outlet.");
    }
  };

  const openAddOutletPrice = () => {
    resetMessages();
    setEditingOutletPrice(null);
    setOutletPriceForm(initialOutletPriceForm);
    setIsOutletPriceModalOpen(true);
  };

  const openEditOutletPrice = (record) => {
    resetMessages();
    setEditingOutletPrice(record);
    setOutletPriceForm({
      type: record.type,
      outletId: record.outletId,
      serviceId: record.serviceId || "",
      packageId: record.packageId || "",
      productId: record.productId || "",
      price: String(record.price),
    });
    setIsOutletPriceModalOpen(true);
  };

  const handleOutletPriceSubmit = async (event) => {
    event.preventDefault();
    resetMessages();
    try {
      await saveOutletProductPriceAPI({
        outletId: outletPriceForm.outletId,
        type: outletPriceForm.type,
        [outletPriceForm.type + "Id"]: outletPriceFormItemId,
        price: outletPriceForm.price,
      });
      setIsOutletPriceModalOpen(false);
      setOutletPriceForm(initialOutletPriceForm);
      setEditingOutletPrice(null);
      setFeedback("Outlet price saved successfully.");
      await loadInventoryPage();
    } catch (error) {
      setErrorMessage(error.message || "Unable to save outlet price.");
    }
  };

  const handleDeleteOutletPrice = async (record) => {
    if (!await confirmAction("Remove this outlet price? The base price will be used.", { title: "Remove outlet price", confirmText: "Remove" })) return;
    resetMessages();
    try {
      await deleteOutletProductPriceAPI(record.outletId, record[record.type + "Id"], record.type);
      setFeedback("Outlet price removed. Base price will be used.");
      await loadInventoryPage();
    } catch (error) {
      setErrorMessage(error.message || "Unable to remove outlet price.");
    }
  };

  return (
    <div className="min-w-0 max-w-full">
      <PageHeader
        eyebrow="Inventory Flow"
        title="Inventory"
        description="Create the product master, receive stock through purchase orders, and issue stock to outlets for selling or service use."
        action={
          isAdmin ? (
            <div className="flex flex-wrap gap-2">
              <button type="button" className="btn-premium-outline" onClick={() => setBarcodePrintProducts(productMasters)} disabled={!productMasters.length}>
                <Barcode size={16} className="mr-2" /> Print Barcodes
              </button>
              <button type="button" className="btn-premium-primary" onClick={() => { resetMessages(); setReadingImages(false); setProductForm(initialProductForm); setIsProductModalOpen(true); }}>
                Add Product Master
              </button>
            </div>
          ) : null
        }
      />

      {feedback ? (
        <div className="mb-6 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
          {feedback}
        </div>
      ) : null}

      {errorMessage ? (
        <div className="mb-6 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {errorMessage}
        </div>
      ) : null}

      <div className="grid min-w-0 grid-cols-1 gap-8">
        <div className="min-w-0 space-y-8">
          <section className="table-container min-w-0 max-w-full">
            <div className="flex flex-col gap-6 p-8 md:flex-row md:items-center md:justify-between">
              <div>
                <h2 className="text-3xl text-navy-900">Inventory views</h2>
                <p className="mt-1 text-sm text-slate-500">
                  Switch between the central product catalog and outlet-wise stock.
                </p>
              </div>
              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  className={
                    activeTab === "product_master" ? "btn-premium-primary" : "btn-premium-outline"
                  }
                  onClick={() => setActiveTab("product_master")}
                >
                  Product Master
                </button>
                <button
                  type="button"
                  className={activeTab === "outlet_stock" ? "btn-premium-primary" : "btn-premium-outline"}
                  onClick={() => setActiveTab("outlet_stock")}
                >
                  Outlet Stock
                </button>
                {isAdmin && (
                  <button
                    type="button"
                    className={activeTab === "outlet_prices" ? "btn-premium-primary" : "btn-premium-outline"}
                    onClick={() => setActiveTab("outlet_prices")}
                  >
                    Outlet Prices
                  </button>
                )}
              </div>
            </div>

            {activeTab === "outlet_prices" ? (
              <>
                <div className="px-8 pb-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-3">
                    <label className="text-sm font-medium text-slate-500">Filter by Outlet:</label>
                    <select
                      className="premium-input !py-2 !text-sm appearance-none max-w-full sm:min-w-[200px]"
                      value={outletPriceFilter}
                      onChange={(e) => setOutletPriceFilter(e.target.value)}
                    >
                      <option value="">All Outlets</option>
                      {outlets.map((outlet) => (
                        <option key={outlet.id} value={outlet.id}>{outlet.name}</option>
                      ))}
                    </select>
                  </div>
                  <button
                    type="button"
                    className="btn-premium-primary !py-2 !text-sm"
                    onClick={openAddOutletPrice}
                  >
                    + Set Outlet Price
                  </button>
                </div>
                {filteredOutletPrices.length === 0 ? (
                  <div className="px-8 pb-8 text-sm text-slate-400 italic">
                    No outlet-specific prices set. Items use their base price everywhere.
                  </div>
                ) : (
                  <div className="max-w-full overflow-x-auto" tabIndex={0}><table className="premium-table">
                    <thead>
                      <tr>
                        <th>Type</th>
                        <th>Item</th>
                        <th>Outlet</th>
                        <th>Base Price</th>
                        <th>Outlet Price</th>
                        <th>Actions</th>
                        <th>History</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredOutletPrices.map((record) => (
                        <tr key={`${record.type}-${record.id}`}>
                          <td>
                            <span className={`rounded-md px-2 py-0.5 text-[9px] font-black uppercase tracking-widest ${record.type === "service" ? "bg-navy-50 text-navy-600"
                              : record.type === "package" ? "bg-gold-50 text-gold-700"
                                : "bg-emerald-50 text-emerald-700"
                              }`}>{record.type}</span>
                          </td>
                          <td className="font-bold text-navy-900">{record.itemName}{record.archived && <span className="ml-2 text-slate-500">(Archived)</span>}</td>
                          <td>{outletNameById[record.outletId] || record.outletId}</td>
                          <td className="text-slate-400 line-through">{formatCurrency(record.basePrice)}</td>
                          <td className="font-bold text-navy-800">{formatCurrency(record.price)}</td>
                          <td>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => openEditOutletPrice(record)}
                                className="flex items-center justify-center rounded-lg border border-navy-200 bg-white p-2 text-navy-700 hover:bg-navy-50 hover:text-navy-900 transition-colors"
                                disabled={record.archived}
                                title="Edit Price"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteOutletPrice(record)}
                                className="flex items-center justify-center rounded-lg border border-rose-200 bg-rose-50 p-2 text-rose-700 hover:bg-rose-100 transition-colors"
                                title="Remove Price"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </td>
                          <td>
                            {record.type === 'product' ? <AuditHistoryButton
                              onClick={() => openAuditHistory('outlet_product_price', record.id, `${record.itemName} - ${outletNameById[record.outletId]}`)}
                              size="sm"
                              variant="ghost"
                              showText={false}
                            /> : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table></div>
                )}
              </>
            ) : activeTab === "product_master" ? (
              <div className="max-w-full overflow-x-auto" tabIndex={0}><table className="premium-table">
                <thead>
                  <tr>
                    <th>Item Name</th>
                    <th>Barcode</th>
                    <th>Unit Group</th>
                    <th>Unit Price</th>
                    <th>Central Stock</th>
                    <th>{isAdmin ? 'Issued to Outlets' : 'This Outlet'}</th>
                    <th>{isAdmin ? 'Network Stock' : 'Central + This Outlet'}</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {productMasters.map((item) => (
                    <tr key={item.id}>
                      <td>
                        <div className="flex items-center gap-2">
                          {Array.isArray(item.images) && item.images.length > 0 ? (
                            <button
                              type="button"
                              onClick={() => openLightbox(item.images, 0)}
                              className="relative flex-shrink-0 w-9 h-9 rounded-lg overflow-hidden border border-navy-100 hover:border-navy-400 transition-colors group"
                              title="View images"
                            >
                              <img src={item.images[0]} alt="" className="w-full h-full object-cover" />
                              {item.images.length > 1 && (
                                <span className="absolute bottom-0 right-0 bg-navy-800/70 text-white text-[8px] font-bold px-1 leading-4">
                                  +{item.images.length - 1}
                                </span>
                              )}
                            </button>
                          ) : (
                            <div className="flex-shrink-0 w-9 h-9 rounded-lg bg-navy-50 flex items-center justify-center">
                              <Images size={14} className="text-navy-300" />
                            </div>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              navigate(`/inventory/products/${item.id}/sales`);
                            }}
                            className="font-bold text-navy-900 hover:text-gold-600 hover:underline transition-colors text-left"
                            title="Click to view transaction history"
                          >
                            {item.itemName}
                          </button>
                        </div>
                      </td>
                      <td className="font-mono text-xs">{item.barcode || "—"}</td>
                      <td>
                        {item.unitMaster ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-navy-50 px-2.5 py-1 text-[11px] font-semibold text-navy-600">
                            <ArrowLeftRight size={10} />
                            {item.unitMaster.primaryAbbr} ↔ {item.unitMaster.secondaryAbbr}
                          </span>
                        ) : (
                          <span className="text-xs text-slate-400">—</span>
                        )}
                      </td>
                      <td>{formatCurrency(item.unitPrice)}</td>
                      <td>
                        {item.unitMaster && item.consumptionUnit === 'secondary'
                          ? (Number(item.centralStock) * item.unitMaster.conversionRatio).toFixed(4).replace(/\.?0+$/, "")
                          : item.centralStock}
                        {item.unitMaster ? (
                          <span className="ml-1 text-xs text-slate-400">
                            {item.consumptionUnit === 'secondary' ? item.unitMaster.secondaryAbbr : item.unitMaster.primaryAbbr}
                          </span>
                        ) : null}
                      </td>
                      <td>
                        {item.unitMaster && item.consumptionUnit === 'secondary'
                          ? (Number(item.issuedStock) * item.unitMaster.conversionRatio).toFixed(4).replace(/\.?0+$/, "")
                          : item.issuedStock}
                        {item.unitMaster ? (
                          <span className="ml-1 text-xs text-slate-400">
                            {item.consumptionUnit === 'secondary' ? item.unitMaster.secondaryAbbr : item.unitMaster.primaryAbbr}
                          </span>
                        ) : null}
                      </td>
                      <td>
                        {item.unitMaster && item.consumptionUnit === 'secondary'
                          ? (Number(item.totalNetworkStock) * item.unitMaster.conversionRatio).toFixed(4).replace(/\.?0+$/, "")
                          : item.totalNetworkStock}
                        {item.unitMaster ? (
                          <span className="ml-1 text-xs text-slate-400">
                            {item.consumptionUnit === 'secondary' ? item.unitMaster.secondaryAbbr : item.unitMaster.primaryAbbr}
                          </span>
                        ) : null}
                      </td>
                      <td>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedProductForServices(item);
                              setIsConnectedServicesModalOpen(true);
                            }}
                            className="flex items-center justify-center rounded-lg border border-navy-200 bg-white p-2 text-navy-700 hover:bg-navy-50 hover:text-navy-900 transition-colors"
                            title="View Connected Services"
                          >
                            <Scissors size={14} />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              navigate(`/inventory/products/${item.id}/sales`);
                            }}
                            className="flex items-center justify-center rounded-lg border border-navy-200 bg-white p-2 text-navy-700 hover:bg-navy-50 hover:text-navy-900 transition-colors"
                            title="View Sale History"
                          >
                            <ShoppingBag size={14} />
                          </button>
                          {isAdmin && (
                            <>
                              <button type="button" onClick={() => setBarcodePrintProducts([item])} className="btn-premium-outline !p-2" title="Print barcode labels" aria-label={`Print barcode labels for ${item.itemName}`}>
                                <Barcode size={14} />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  resetMessages();
                                  setIssueForm({...initialIssueForm, productId:item.id, outletId:scopedOutletId});
                                  setIsIssueModalOpen(true);
                                }}
                                className="flex items-center justify-center rounded-lg border border-navy-200 bg-white p-2 text-navy-700 hover:bg-navy-50 hover:text-navy-900 transition-colors"
                                title="Issue to Outlet"
                              >
                                <ArrowLeftRight size={14} />
                              </button>
                              <button
                                type="button"
                                onClick={() => openEditProduct(item)}
                                className="flex items-center justify-center rounded-lg border border-navy-200 bg-white p-2 text-navy-700 hover:bg-navy-50 hover:text-navy-900 transition-colors"
                                title="Edit Product"
                              >
                                <Pencil size={14} />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteProduct(item)}
                                className="flex items-center justify-center rounded-lg border border-rose-200 bg-rose-50 p-2 text-rose-700 hover:bg-rose-100 transition-colors"
                                title="Archive Product"
                              >
                                <Trash2 size={14} />
                              </button>
                              <AuditHistoryButton
                                onClick={() => openAuditHistory('central_stock', item.id, item.itemName)}
                                size="sm"
                                variant="ghost"
                                showText={false}
                              />
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table></div>
            ) : (
              <>
                {isAdmin && (
                  <div className="px-8 pb-4">
                    <div className="flex flex-wrap items-center gap-3">
                      <label className="text-sm font-medium text-slate-500">Filter by Outlet:</label>
                      <select
                        className="premium-input !py-2 !text-sm appearance-none max-w-full sm:min-w-[200px]"
                        value={outletFilter}
                        onChange={(e) => setOutletFilter(e.target.value)}
                      >
                        <option value="">All Outlets</option>
                        {outlets.map((outlet) => (
                          <option key={outlet.id} value={outlet.id}>
                            {outlet.name}
                          </option>
                        ))}
                      </select>
                      {outletFilter && (
                        <button
                          type="button"
                          onClick={() => setOutletFilter("")}
                          className="text-xs text-slate-400 hover:text-navy-600 underline"
                        >
                          Clear
                        </button>
                      )}
                    </div>
                  </div>
                )}
                <div className="max-w-full overflow-x-auto" tabIndex={0}><table className="premium-table">
                  <thead>
                    <tr>
                      <th>Item Name</th>
                      {isAdmin ? <th>Outlet</th> : null}
                      <th>Outlet Stock</th>
                      <th>Unit Price</th>
                      <th>History</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredInventory.map((item) => (
                      <tr key={item.id}>
                        <td className="font-bold text-navy-900">{item.itemName}{item.archived && <span className="ml-2 text-slate-500">(Archived)</span>}</td>
                        {isAdmin ? (
                          <td>{outletNameById[item.outletId] || "Outlet"}</td>
                        ) : null}
                        <td>
                          {item.unitMaster && item.consumptionUnit === 'secondary'
                            ? (Number(item.currentStock) * item.unitMaster.conversionRatio).toFixed(4).replace(/\.?0+$/, "")
                            : item.currentStock}
                          {item.unitMaster ? (
                            <span className="ml-1 text-xs text-slate-400">
                              {item.consumptionUnit === 'secondary' ? item.unitMaster.secondaryAbbr : item.unitMaster.primaryAbbr}
                            </span>
                          ) : null}
                        </td>
                        <td>{formatCurrency(item.unitPrice)}</td>
                        <td>
                          <AuditHistoryButton
                            onClick={() => openAuditHistory('outlet_inventory', item.id, item.itemName)}
                            size="sm"
                            variant="ghost"
                            showText={false}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table></div>
              </>
            )}
          </section>
        </div>

      </div>


      {barcodePrintProducts && (
        <BarcodePrintModal products={barcodePrintProducts} onClose={() => setBarcodePrintProducts(null)} />
      )}

      {isEditProductModalOpen && editingProduct ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/40 px-4 backdrop-blur-sm">
          <div className="card-solid w-full max-w-lg max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-3xl text-navy-900">Edit product</h2>
                <p className="mt-1 text-sm text-slate-500">{editingProduct.itemName}</p>
              </div>
              <button type="button" className="btn-premium-outline !p-2 rounded-full" onClick={() => setIsEditProductModalOpen(false)}>
                <X size={20} />
              </button>
            </div>
            <form className="mt-8 space-y-6" onSubmit={handleEditProductSubmit}>
              {errorMessage && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{errorMessage}</p>}
              <div>
                <label className="premium-label">Item Name</label>
                <input
                  className="premium-input"
                  value={editProductForm.itemName}
                  onChange={(e) => setEditProductForm((c) => ({ ...c, itemName: e.target.value }))}
                />
              </div>
              <div>
                  <label className="premium-label" htmlFor="editProductForm-barcode">Barcode (generated if blank)</label>
                  <div className="flex gap-2">
                    <input id="editProductForm-barcode" className="premium-input" maxLength={64} value={editProductForm.barcode}
                      onChange={(event) => setEditProductForm((current) => ({ ...current, barcode: event.target.value }))}
                      placeholder="Scan, enter, or generate a code" />
                    <button type="button" className="btn-premium-outline" onClick={() => setEditProductForm((current) => ({ ...current, barcode: generateProductBarcode() }))}>Generate</button>
                  </div>
                  <p className="mt-1 text-xs text-slate-500">Unique per product. Save before printing labels.</p>
                </div>
                <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="premium-label">Selling Price per Item / Pack (RM)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    required
                    className="premium-input"
                    value={editProductForm.unitPrice}
                    onChange={(e) => setEditProductForm((c) => ({ ...c, unitPrice: e.target.value }))}
                  />
                </div>
              <div>
                <label className="premium-label">Opening stock cost per base unit</label>
                <input type="number" min="0" step="0.000001" className="premium-input" value={editProductForm.openingUnitCost}
                  onChange={(e) => setEditProductForm((current) => ({ ...current, openingUnitCost: e.target.value }))} placeholder="Unknown" />
                <p className="mt-1 text-xs text-slate-500">Buying cost per primary stock unit. Applies to remaining uncosted opening stock; previous sales keep their saved costs. Leave blank if unknown.</p>
              </div>
                <div>
                  <label className="premium-label">Opening Stock</label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    className="premium-input"
                    placeholder="Initial qty"
                    value={editProductForm.openingStock}
                    onChange={(e) => setEditProductForm((c) => ({ ...c, openingStock: e.target.value }))}
                  />
                </div>
              </div>
              <div>
                <label className="premium-label">Unit Master</label>
                <select
                  className="premium-input appearance-none"
                  value={editProductForm.unitMasterId ?? ""}
                  onChange={(e) => {
                    const val = e.target.value;
                    setEditProductForm((c) => ({
                      ...c,
                      unitMasterId: val,
                      productMeasureUnit: "primary",
                      purchaseUnit: "primary",
                      consumptionUnit: "primary",
                    }));
                  }}
                >
                  <option value="">Select Unit Group</option>
                  {unitMasterList.map((um) => (
                    <option key={um.id} value={um.id}>{um.groupName}</option>
                  ))}
                </select>
              </div>

              {selectedEditProductUnitMaster ? (
                <>
                  <div>
                    <label className="premium-label">Primary Unit of Product</label>
                    <select
                      className="premium-input appearance-none"
                      value={editProductForm.productMeasureUnit}
                      onChange={(e) => {
                        const val = e.target.value;
                        setEditProductForm((c) => ({
                          ...c,
                          productMeasureUnit: val,
                          purchaseUnit: val,
                          consumptionUnit: val,
                          productMeasure: 1,
                        }));
                      }}
                    >
                      {getAvailableUnits(selectedEditProductUnitMaster).map((opt) => (
                        <option key={opt.value} value={opt.value}>{opt.label}</option>
                      ))}
                    </select>
                  </div>
                  <div className="flex items-center gap-2 rounded-2xl bg-navy-50/50 p-3 text-xs font-semibold text-navy-600 mt-2">
                    <ArrowLeftRight size={12} />
                    <span>
                      1 {selectedEditProductUnitMaster.primaryAbbr} = {selectedEditProductUnitMaster.conversionRatio} {selectedEditProductUnitMaster.secondaryAbbr}
                    </span>
                  </div>
                </>
              ) : null}
              <ImageUpload
                onReadingChange={setReadingImages}
                label="Product Images"
                value={editProductForm.images}
                onChange={(images) => setEditProductForm((c) => ({ ...c, images }))}
                accept="image/*"
                maxSize={5 * 1024 * 1024}
                multiple={true}
                maxImages={5}
              />
              <button type="submit" disabled={readingImages} className="btn-premium-primary w-full">
                Save Changes
              </button>
            </form>
          </div>
        </div>
      ) : null}

      {isProductModalOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/40 px-4 backdrop-blur-sm">
          <div className="card-solid w-full max-w-lg max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <div>
                <h2 className="text-3xl text-navy-900">Create product master</h2>
              </div>
              <button type="button" className="btn-premium-outline !p-2 rounded-full flex-shrink-0" onClick={() => setIsProductModalOpen(false)}>
                <X size={20} />
              </button>
            </div>

            <div className="overflow-y-auto flex-1 pr-1 mt-4 custom-scrollbar">
              <form className="space-y-4 pb-2" onSubmit={handleProductSubmit}>
                {errorMessage && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{errorMessage}</p>}
                <div>
                  <label className="premium-label">Item Name</label>
                  <input
                    className="premium-input"
                    value={productForm.itemName}
                    onChange={(event) =>
                      setProductForm((current) => ({ ...current, itemName: event.target.value }))
                    }
                    placeholder="Retail or service consumption SKU"
                  />
                </div>
                <div>
                  <label className="premium-label" htmlFor="productForm-barcode">Barcode (generated if blank)</label>
                  <div className="flex gap-2">
                    <input id="productForm-barcode" className="premium-input" maxLength={64} value={productForm.barcode}
                      onChange={(event) => setProductForm((current) => ({ ...current, barcode: event.target.value }))}
                      placeholder="Scan, enter, or generate a code" />
                    <button type="button" className="btn-premium-outline" onClick={() => setProductForm((current) => ({ ...current, barcode: generateProductBarcode() }))}>Generate</button>
                  </div>
                  <p className="mt-1 text-xs text-slate-500">Unique per product. Save before printing labels.</p>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="premium-label">Selling Price per Item / Pack (RM)</label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      required
                      className="premium-input"
                      value={productForm.unitPrice}
                      onChange={(event) =>
                        setProductForm((current) => ({
                          ...current,
                          unitPrice: event.target.value,
                        }))
                      }
                    />
                  </div>
              <div>
                <label className="premium-label">Opening stock cost per base unit</label>
                <input type="number" min="0" step="0.000001" className="premium-input" value={productForm.openingUnitCost}
                  onChange={(e) => setProductForm((current) => ({ ...current, openingUnitCost: e.target.value }))} placeholder="Unknown" />
                <p className="mt-1 text-xs text-slate-500">Buying cost per primary stock unit. Applies to remaining uncosted opening stock; previous sales keep their saved costs. Leave blank if unknown.</p>
              </div>
                  <div>
                    <label className="premium-label">Opening Stock</label>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      className="premium-input"
                      placeholder="Initial qty"
                      value={productForm.openingStock}
                      onChange={(event) =>
                        setProductForm((current) => ({
                          ...current,
                          openingStock: event.target.value,
                        }))
                      }
                    />
                  </div>
                </div>

                {/* Unit Master Selection */}
                <div>
                  <label className="premium-label">Unit Master</label>
                  <select
                    className="premium-input appearance-none"
                    value={productForm.unitMasterId}
                    onChange={(event) =>
                      setProductForm((current) => ({
                        ...current,
                        unitMasterId: event.target.value,
                        purchaseUnit: "primary",
                        consumptionUnit: "primary",
                      }))
                    }
                  >
                    <option value="">Select Unit Group</option>
                    {unitMasterList.map((um) => (
                      <option key={um.id} value={um.id}>
                        {um.groupName}
                      </option>
                    ))}
                  </select>
                </div>

                {
                  selectedProductUnitMaster ? (
                    <>
                      <div>
                        <label className="premium-label">Primary Unit of Product</label>
                        <select
                          className="premium-input appearance-none"
                          value={productForm.productMeasureUnit}
                          onChange={(e) => {
                            const val = e.target.value;
                            setProductForm((current) => ({
                              ...current,
                              productMeasureUnit: val,
                              purchaseUnit: val,
                              consumptionUnit: val,
                              productMeasure: 1,
                            }));
                          }}
                        >
                          {getAvailableUnits(selectedProductUnitMaster).map((opt) => (
                            <option key={opt.value} value={opt.value}>{opt.label}</option>
                          ))}
                        </select>
                      </div>
                      <div className="flex items-center gap-2 rounded-2xl bg-navy-50/50 p-3 text-xs font-semibold text-navy-600 mt-2">
                        <ArrowLeftRight size={12} />
                        <span>
                          1 {selectedProductUnitMaster.primaryAbbr} = {selectedProductUnitMaster.conversionRatio} {selectedProductUnitMaster.secondaryAbbr}
                        </span>
                      </div>
                    </>
                  ) : null
                }

                <ImageUpload
                  onReadingChange={setReadingImages}
                  label="Product Images"
                  value={productForm.images}
                  onChange={(images) =>
                    setProductForm((current) => ({ ...current, images }))
                  }
                  accept="image/*"
                  maxSize={5 * 1024 * 1024}
                  multiple={true}
                  maxImages={5}
                />
                <button type="submit" disabled={readingImages} className="btn-premium-primary w-full">
                  Save Product Master
                </button>
              </form >
            </div>
          </div >
        </div >
      ) : null
      }

      {
        isPoModalOpen ? (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/40 px-4 backdrop-blur-sm">
            <div className="card-solid w-full max-w-lg max-h-[90vh] flex flex-col">
              <div className="flex items-center justify-between pb-4 border-b border-slate-100">
                <div>
                  <h2 className="text-3xl text-navy-900">Create purchase order</h2>
                </div>
                <button type="button" className="btn-premium-outline !p-2 rounded-full flex-shrink-0" onClick={() => setIsPoModalOpen(false)}>
                  <X size={20} />
                </button>
              </div>

              <div className="overflow-y-auto flex-1 pr-1 mt-4 custom-scrollbar">
                <form className="space-y-4 pb-2" onSubmit={handlePoSubmit}>
                  <div>
                    <label className="premium-label">Supplier Name</label>
                    <input
                      name="supplierName"
                      className="premium-input"
                      value={poForm.supplierName}
                      onChange={handlePoChange}
                      placeholder="Supplier or brand partner"
                    />
                  </div>
                  <div>
                    <label className="premium-label">Select Product Master</label>
                    <select
                      name="productId"
                      className="premium-input appearance-none"
                      value={poForm.productId}
                      onChange={(e) => {
                        handlePoChange(e);
                        // Reset unit to product's default purchase unit
                        const prod = productMasters.find((p) => p.id === e.target.value);
                        setPoForm((current) => ({ ...current, unit: prod?.purchaseUnit || "primary" }));
                      }}
                    >
                      <option value="">Choose a product</option>
                      {productMasters.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.itemName}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="grid grid-cols-3 gap-4">
                    <div>
                      <label className="premium-label">Qty</label>
                      <input
                        name="qty"
                        type="number"
                        min="0.001"
                        step="any"
                        className="premium-input"
                        value={poForm.qty}
                        onChange={handlePoChange}
                      />
                    </div>
                    <div>
                      <label className="premium-label">Unit</label>
                      <select
                        name="unit"
                        className="premium-input appearance-none"
                        value={poForm.unit}
                        onChange={(e) => setPoForm((current) => ({ ...current, unit: e.target.value }))}
                      >
                        {selectedPoUnitMaster
                          ? getAvailableUnits(selectedPoUnitMaster).map((opt) => (
                            <option key={opt.value} value={opt.value}>{opt.label}</option>
                          ))
                          : <option value="primary">Unit</option>
                        }
                      </select>
                    </div>
                    <div>
                      <label className="premium-label">Total Cost</label>
                      <input
                        name="totalCost"
                        type="number"
                        className="premium-input"
                        value={poForm.totalCost}
                        onChange={handlePoChange}
                      />
                    </div>
                  </div>
                  {selectedPoProduct && selectedPoUnitMaster ? (
                    <div className="space-y-2">
                      <div className="flex items-center gap-2 rounded-2xl bg-navy-50/50 p-4 text-xs font-semibold text-navy-600">
                        <span className="h-2 w-2 rounded-full bg-navy-400"></span>
                        Current central stock: {selectedPoProduct.centralStock} {selectedPoUnitMaster.primaryAbbr}
                      </div>
                      {poForm.unit === "secondary" && poForm.qty ? (
                        <div className="flex items-center gap-2 rounded-2xl bg-gold-50/50 p-3 text-xs font-semibold text-gold-700">
                          <ArrowLeftRight size={12} />
                          {poForm.qty} {selectedPoUnitMaster.secondaryAbbr} = {convertToBase(poForm.qty, selectedPoUnitMaster.conversionRatio, "secondary").toFixed(4).replace(/\.?0+$/, "")} {selectedPoUnitMaster.primaryAbbr} (base unit)
                        </div>
                      ) : null}
                    </div>
                  ) : selectedPoProduct ? (
                    <div className="flex items-center gap-2 rounded-2xl bg-navy-50/50 p-4 text-xs font-semibold text-navy-600">
                      <span className="h-2 w-2 rounded-full bg-navy-400"></span>
                      Current central stock: {selectedPoProduct.centralStock}
                    </div>
                  ) : null}
                  <button type="submit" className="btn-premium-primary w-full">
                    Record PO
                  </button>
                </form>
              </div>
            </div>
          </div>
        ) : null
      }

      {
        isIssueModalOpen ? (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/40 px-4 backdrop-blur-sm">
            <div className="card-solid w-full max-w-lg max-h-[90vh] flex flex-col">
              <div className="flex items-center justify-between pb-4 border-b border-slate-100">
                <div>
                  <h2 className="text-3xl text-navy-900">Issue product to outlet</h2>
                </div>
                <button type="button" className="btn-premium-outline !p-2 rounded-full flex-shrink-0" onClick={closeIssue} aria-label="Close transfer">
                  <X size={20} />
                </button>
              </div>
              <div className="overflow-y-auto flex-1 pr-1 mt-4 custom-scrollbar">
                <form className="space-y-4 pb-2" onSubmit={handleIssueSubmit}>
                  {errorMessage && <p role="alert" className="text-sm text-rose-700">{errorMessage}</p>}
                  <div>
                    <label className="premium-label">Product Master</label>
                    {issueForm.productId && productMasters.find((p) => p.id === issueForm.productId) ? (
                      <div className="premium-input flex items-center gap-2 bg-navy-50/60 text-navy-800 font-semibold">
                        <ArrowLeftRight size={14} className="text-navy-400" />
                        {productMasters.find((p) => p.id === issueForm.productId)?.itemName}
                      </div>
                    ) : (
                      <select
                        className="premium-input appearance-none"
                        value={issueForm.productId}
                        onChange={(event) =>
                          setIssueForm({...initialIssueForm, productId:Number(event.target.value)})
                        }
                      >
                        <option value="">Choose a product</option>
                        {productMasters.map((item) => (
                          <option key={item.id} value={item.id}>
                            {item.itemName}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="premium-label">Target Outlet</label>
                      <select
                        className="premium-input appearance-none"
                        value={issueForm.outletId}
                        onChange={(event) =>
                          setIssueForm((current) => ({ ...current, outletId: event.target.value }))
                        }
                        disabled={outlets.length === 0}
                      >
                        <option value="">{outlets.length === 0 ? 'No outlets available' : 'Select outlet'}</option>
                        {outlets.map((outlet) => (
                          <option key={outlet.id} value={outlet.id}>
                            {outlet.name}
                          </option>
                        ))}
                      </select>
                      {outlets.length === 0 && (
                        <p className="mt-1.5 text-xs text-red-500">No outlets found. Please create outlets first.</p>
                      )}
                    </div>
                    <div>
                      <label className="premium-label">Qty to Issue ({getUnitAbbr(selectedIssueProduct?.unitMaster, selectedIssueProduct?.consumptionUnit) || "units"})</label>
                      <input
                        type="number"
                        min="1"
                        className="premium-input"
                        required
                        value={issueForm.qty}
                        onChange={(event) =>
                          setIssueForm((current) => ({ ...current, qty: event.target.value }))
                        }
                      />
                    </div>
                  </div>
                  <div>
                    <label className="premium-label">Outlet Selling Price (optional)</label>
                    <div className="relative">
                      <Tag className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        className="premium-input !pl-9"
                        placeholder={selectedIssueProduct ? `Base: ${formatCurrency(selectedIssueProduct.unitPrice)}` : "Leave blank to use base price"}
                        value={issueForm.sellingPrice}
                        onChange={(event) =>
                          setIssueForm((current) => ({ ...current, sellingPrice: event.target.value }))
                        }
                      />
                    </div>
                    <p className="mt-1.5 text-xs text-slate-400">Set a custom price for this product at the selected outlet. Leave blank to keep an existing outlet price, or use the base price if none exists.</p>
                  </div>
                  {selectedIssueProduct ? (
                    <div className="flex items-center gap-2 rounded-2xl bg-gold-50/50 p-4 text-xs font-semibold text-gold-700">
                      <span className="h-2 w-2 rounded-full bg-gold-400"></span>
                      Available central stock: {formatStock(selectedIssueProduct.centralStock, selectedIssueProduct)}
                    </div>
                  ) : null}
                  <button type="submit" className="btn-premium-primary w-full shadow-gold-500/20">
                    Confirm Issue
                  </button>
                </form>
              </div>
            </div>
          </div>
        ) : null
      }

      {
        isOutletPriceModalOpen ? (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/40 px-4 backdrop-blur-sm">
            <div className="card-solid w-full max-w-lg max-h-[90vh] flex flex-col">
              <div className="flex items-center justify-between pb-4 border-b border-slate-100">
                <div>
                  <h2 className="text-3xl text-navy-900 font-bold">
                    {editingOutletPrice ? "Edit outlet price" : "Set outlet price"}
                  </h2>
                  <p className="mt-1 text-xs text-slate-500">Override the default price for a service, package, or product at a specific outlet.</p>
                </div>
                <button type="button" className="btn-premium-outline !p-2 rounded-full flex-shrink-0" onClick={() => setIsOutletPriceModalOpen(false)}>
                  <X size={20} />
                </button>
              </div>

              <div className="overflow-y-auto flex-1 pr-1 mt-4 custom-scrollbar">
                <form className="space-y-4 pb-2" onSubmit={handleOutletPriceSubmit}>
                  {errorMessage && <p role="alert" className="text-sm text-rose-700">{errorMessage}</p>}
                  <div>
                    <label className="premium-label">Item Type</label>
                    <div className="flex gap-2">
                      {["service", "package", "product"].map((t) => (
                        <button
                          key={t}
                          type="button"
                          disabled={Boolean(editingOutletPrice)}
                          onClick={() => setOutletPriceForm((f) => ({ ...f, type: t, serviceId: "", packageId: "", productId: "" }))}
                          className={`flex-1 rounded-xl border py-2 text-xs font-black uppercase tracking-widest transition ${outletPriceForm.type === t
                            ? "bg-navy-900 text-white border-navy-900"
                            : "bg-white text-navy-600 border-navy-200 hover:bg-navy-50"
                            } disabled:opacity-50`}
                        >
                          {t}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="premium-label">Outlet</label>
                    <select
                      required
                      disabled={Boolean(editingOutletPrice)}
                      className="premium-input appearance-none disabled:opacity-60"
                      value={outletPriceForm.outletId}
                      onChange={(e) => setOutletPriceForm((f) => ({ ...f, outletId: e.target.value }))}
                    >
                      <option value="">Select outlet</option>
                      {outlets.map((o) => (
                        <option key={o.id} value={o.id}>{o.name}</option>
                      ))}
                    </select>
                  </div>

                  {outletPriceForm.type === "service" && (
                    <div>
                      <label className="premium-label">Service</label>
                      <select
                        required
                        disabled={Boolean(editingOutletPrice)}
                        className="premium-input appearance-none disabled:opacity-60"
                        value={outletPriceForm.serviceId}
                        onChange={(e) => setOutletPriceForm((f) => ({ ...f, serviceId: e.target.value }))}
                      >
                        <option value="">Choose a service</option>
                        {servicesList.filter(s => s.status === "active").map((s) => (
                          <option key={s.id} value={s.id}>{s.serviceName}</option>
                        ))}
                      </select>
                    </div>
                  )}

                  {outletPriceForm.type === "package" && (
                    <div>
                      <label className="premium-label">Package</label>
                      <select
                        required
                        disabled={Boolean(editingOutletPrice)}
                        className="premium-input appearance-none disabled:opacity-60"
                        value={outletPriceForm.packageId}
                        onChange={(e) => setOutletPriceForm((f) => ({ ...f, packageId: e.target.value }))}
                      >
                        <option value="">Choose a package</option>
                        {packagesList.filter(p => p.status === "active").map((p) => (
                          <option key={p.id} value={p.id}>{p.packageName}</option>
                        ))}
                      </select>
                    </div>
                  )}

                  {outletPriceForm.type === "product" && (
                    <div>
                      <label className="premium-label">Product</label>
                      <select
                        required
                        disabled={Boolean(editingOutletPrice)}
                        className="premium-input appearance-none disabled:opacity-60"
                        value={outletPriceForm.productId}
                        onChange={(e) => setOutletPriceForm((f) => ({ ...f, productId: e.target.value }))}
                      >
                        <option value="">Choose a product</option>
                        {productMasters.map((p) => (
                          <option key={p.id} value={p.id}>{p.itemName}</option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div>
                    <label className="premium-label">Outlet Price</label>
                    <div className="relative">
                      <Tag className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        required
                        className="premium-input !pl-9"
                        placeholder="Enter outlet-specific price"
                        value={outletPriceForm.price}
                        onChange={(e) => setOutletPriceForm((f) => ({ ...f, price: e.target.value }))}
                      />
                    </div>
                    {outletPriceFormBasePrice > 0 && (
                      <p className="mt-1.5 text-xs text-slate-400">
                        Base price: <span className="font-semibold text-slate-600">{formatCurrency(outletPriceFormBasePrice)}</span>
                      </p>
                    )}
                  </div>

                  <button type="submit" className="btn-premium-primary w-full">
                    Save Outlet Price
                  </button>
                </form>
              </div>
            </div>
          </div>
        ) : null
      }

      {isLightboxOpen && lightboxImages.length > 0 ? (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 backdrop-blur-sm"
          onClick={() => setIsLightboxOpen(false)}
        >
          <div
            className="relative flex flex-col items-center gap-4 p-4"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setIsLightboxOpen(false)}
              className="absolute -top-2 -right-2 z-10 p-1.5 bg-white rounded-full shadow hover:bg-gray-100"
            >
              <X size={16} />
            </button>

            <div className="relative flex items-center gap-3">
              {lightboxImages.length > 1 && (
                <button
                  type="button"
                  onClick={() => setLightboxIndex((i) => (i - 1 + lightboxImages.length) % lightboxImages.length)}
                  className="p-2 bg-white/20 hover:bg-white/40 text-white rounded-full transition-colors"
                >
                  <ChevronLeft size={20} />
                </button>
              )}
              <img
                src={lightboxImages[lightboxIndex]}
                alt={`Image ${lightboxIndex + 1}`}
                className="max-h-[75vh] max-w-[80vw] rounded-xl object-contain shadow-2xl"
              />
              {lightboxImages.length > 1 && (
                <button
                  type="button"
                  onClick={() => setLightboxIndex((i) => (i + 1) % lightboxImages.length)}
                  className="p-2 bg-white/20 hover:bg-white/40 text-white rounded-full transition-colors"
                >
                  <ChevronRight size={20} />
                </button>
              )}
            </div>

            {lightboxImages.length > 1 && (
              <div className="flex gap-2">
                {lightboxImages.map((img, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => setLightboxIndex(i)}
                    className={`w-10 h-10 rounded-lg overflow-hidden border-2 transition-colors ${
                      i === lightboxIndex ? 'border-white' : 'border-white/30 hover:border-white/60'
                    }`}
                  >
                    <img src={img} alt="" className="w-full h-full object-cover" />
                  </button>
                ))}
              </div>
            )}

            <p className="text-white/60 text-xs">
              {lightboxIndex + 1} / {lightboxImages.length}
            </p>
          </div>
        </div>
      ) : null}

      {/* Connected Services Modal */}
      {isConnectedServicesModalOpen && selectedProductForServices ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/40 px-4 backdrop-blur-sm">
          <div className="card-solid w-full max-w-lg max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <div>
                <h2 className="text-3xl text-navy-900 font-bold">Connected Services</h2>
                <p className="mt-1 text-sm text-slate-500">
                  Services linked to <span className="font-semibold text-navy-800">{selectedProductForServices.itemName}</span>
                </p>
              </div>
              <button
                type="button"
                className="btn-premium-outline !p-2 rounded-full flex-shrink-0"
                onClick={() => setIsConnectedServicesModalOpen(false)}
              >
                <X size={20} />
              </button>
            </div>

            <div className="overflow-y-auto flex-1 mt-4 custom-scrollbar pr-1 pb-4">
              {connectedServices.length > 0 ? (
                <div className="space-y-3">
                  {connectedServices.map((service) => (
                    <div
                      key={service.id}
                      onClick={() => {
                        setIsConnectedServicesModalOpen(false);
                        navigate(`/services/${service.id}`);
                      }}
                      className="flex items-center justify-between rounded-xl border border-slate-100 bg-white p-4 shadow-sm hover:border-gold-300 hover:bg-gold-50/10 cursor-pointer transition-all group/item"
                      title="Click to view service details"
                    >
                      <div className="flex items-center gap-3">
                        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gold-50 text-gold-600 group-hover/item:bg-gold-500 group-hover/item:text-navy-950 transition-colors">
                          <Scissors className="h-5 w-5" />
                        </div>
                        <div>
                          <p className="font-semibold text-navy-900 group-hover/item:text-gold-600 transition-colors">{service.serviceName || service.service_name}</p>
                          <p className="text-xs text-slate-500">
                            Duration: {service.duration} mins • Base Price: {formatCurrency(service.price)}
                          </p>
                        </div>
                      </div>
                      <div className="text-right">
                        <span className="inline-flex items-center rounded-full bg-navy-50 px-2.5 py-1 text-xs font-medium text-navy-600 group-hover/item:bg-gold-100 group-hover/item:text-gold-900 transition-colors">
                          Qty: {getProductQuantityUsed(service)}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/50 p-8 text-center">
                  <Scissors className="mx-auto h-12 w-12 text-slate-300 animate-pulse" />
                  <p className="mt-3 font-semibold text-navy-900">No Services Linked</p>
                  <p className="mt-1 text-sm text-slate-500">
                    This product is not linked to any services yet.
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      ) : null}



      {/* Audit History Modal */}
      <AuditHistoryModal
        key={`${auditEntity.type}-${auditEntity.id}`}
        isOpen={auditModalOpen}
        onClose={() => setAuditModalOpen(false)}
        entityType={auditEntity.type}
        entityId={auditEntity.id}
        entityName={auditEntity.name}
      />

    </div >
  );
}

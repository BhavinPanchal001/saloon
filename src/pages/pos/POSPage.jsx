import { useEffect, useMemo, useState, useRef } from "react";
import { useSearchParams, useLocation, useNavigate } from "react-router-dom";
import { PageHeader } from "../../components/ui/PageHeader";
import { fetchStaff, fetchSettings, fetchPOSCatalogFromAPI, checkoutBillAPI, fetchOutletsFromAPI, fetchProductsFromAPI, fetchOutletInventoryFromAPI, validateCouponAPI, fetchCustomerVouchersAPI, validateVoucherAPI, fetchCustomersAPI, fetchBillByIdFromAPI, updateBillAPI, fetchWhatsAppStatusAPI, fetchVoucherRewardRulesAPI, fetchRewardSettingsAPI } from "../../services/api";
import { useAuthStore } from "../../stores/authStore";
import { useToastStore } from "../../stores/toastStore";
import { formatCurrency } from "../../utils/format";
import { getAvailableUnits, getUnitAbbr, convertToBase, formatStock } from "../../utils/unitConversion";
import { InvoiceModal } from "./InvoiceModal";
import { CustomerLastOrder } from "./components/CustomerLastOrder";
import { TerminalSelectModal } from "./components/TerminalSelectModal";
import { OpenShiftModal } from "./components/OpenShiftModal";
import { CashMovementModal } from "./components/CashMovementModal";
import { XReportModal } from "./components/XReportModal";
import { CloseShiftModal } from "./components/CloseShiftModal";
import { ZReportPrintModal } from "./components/ZReportPrintModal";
import { fetchTerminalsAPI, createTerminalAPI, fetchActiveShiftAPI, openShiftAPI, addCashMovementAPI } from "../../services/posShiftApi";
import { Search, Minus, Plus, Trash2, ShoppingCart, ArrowLeftRight, Tag, Ticket, AlertCircle, CreditCard, Keyboard, HelpCircle, X, User, Edit, ChevronDown, ChevronUp, Monitor, PlayCircle, StopCircle, CheckCircle2, FileText, MessageCircle, Gift } from "lucide-react";
import BankSelector from "../../modules/bank/components/BankSelector";

import { TalentPicker } from "../../components/pos/TalentPicker";
import { getTalentEffort, getTalentNames, isTalentEffortValid, serializeTalentEffort } from "../../utils/talentAssignments";

const paymentMethods = ["Cash", "Card", "UPI", "Store Credit", "Split"];

const createLineId = () => `line_${Math.random().toString(36).slice(2, 9)}`;

export function POSPage() {
  const user = useAuthStore((state) => state.user);
  const toast = useToastStore();
  const [catalog, setCatalog] = useState([]);
  const [filteredCatalog, setFilteredCatalog] = useState([]);
  const [staffMembers, setStaffMembers] = useState([]);
  const [customer, setCustomer] = useState({ name: "", phone: "" });
  const [customerSuggestions, setCustomerSuggestions] = useState([]);
  const [showCustomerDropdown, setShowCustomerDropdown] = useState(false);
  const [selectedCrmCustomer, setSelectedCrmCustomer] = useState(null);
  const customerLookup = useRef(null);
  const [pointsToRedeem, setPointsToRedeem] = useState(0);
  const [loyaltySettings, setLoyaltySettings] = useState(null);
  useEffect(() => { fetchRewardSettingsAPI().then((result) => setLoyaltySettings(result.settings || null)).catch(() => {}); }, []);

  const [customerVouchers, setCustomerVouchers] = useState([]);
  const [voucherCodeInput, setVoucherCodeInput] = useState("");
  const [appliedVoucher, setAppliedVoucher] = useState(null);
  const [voucherLoading, setVoucherLoading] = useState(false);
  const [voucherRewardRules, setVoucherRewardRules] = useState(null);

  useEffect(() => {
    fetchVoucherRewardRulesAPI()
      .then((res) => {
        if (res?.success && res?.data) setVoucherRewardRules(res.data);
      })
      .catch(() => {});
  }, []);

  const clearCustomerLookup = () => {
    customerLookup.current?.abort();
    setCustomerSuggestions([]);
    setShowCustomerDropdown(false);
  };

  const clearCrmSelection = () => {
    setSelectedCrmCustomer(null);
    setPointsToRedeem(0);
    setCustomerVouchers([]);
    setAppliedVoucher(null);
    setVoucherCodeInput("");
  };

  const selectCrmCustomer = (client) => {
    clearCustomerLookup();
    clearCrmSelection();
    setCustomer({ id: client.id, name: client.name, phone: client.phone });
    setSelectedCrmCustomer(client);
  };

  const resetCustomerFields = () => {
    clearCustomerLookup();
    clearCrmSelection();
    setCustomer({ name: "", phone: "" });
  };

  const handleCustomerSearch = async (query) => {
    clearCustomerLookup();
    if (query.trim().length < 2) return;

    const request = new AbortController();
    customerLookup.current = request;
    try {
      const res = await fetchCustomersAPI({ search: query }, { signal: request.signal });
      if (request.signal.aborted) return;
      setCustomerSuggestions(res.customers || []);
      setShowCustomerDropdown(true);
    } catch (err) {
      if (!request.signal.aborted) console.error("Failed to fetch customer suggestions:", err);
    }
  };

  const handleCustomerFieldChange = (field, value) => {
    if (selectedCrmCustomer) clearCrmSelection();
    setCustomer(({ name, phone }) => ({ name, phone, [field]: value }));
    handleCustomerSearch(value);
  };

  useEffect(() => () => customerLookup.current?.abort(), []);
  const [cart, setCart] = useState([]);
  const checkoutRequest = useRef({ signature: "", key: "" });
  const [paymentMethod, setPaymentMethod] = useState("");
  const [selectedBankId, setSelectedBankId] = useState("");
  const [showInvoice, setShowInvoice] = useState(false);
  const [currentBill, setCurrentBill] = useState(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [activeCategory, setActiveCategory] = useState("All");
  const [outlets, setOutlets] = useState([]);
  const [selectedOutlet, setSelectedOutlet] = useState("");
  const [productMasters, setProductMasters] = useState([]);
  const [outletInventory, setOutletInventory] = useState([]);
  const [discountType, setDiscountType] = useState("percent");
  const [discountValue, setDiscountValue] = useState("");
  const [couponCodeInput, setCouponCodeInput] = useState("");
  const [appliedCoupon, setAppliedCoupon] = useState(null);
  const [couponLoading, setCouponLoading] = useState(false);
  const couponRequestId = useRef(0);
  const couponSubtotalRef = useRef(0);
  const resetCoupon = () => {
    couponRequestId.current++;
    setAppliedCoupon(null);
    setCouponCodeInput("");
    setCouponLoading(false);
    setDiscountType("percent");
    setDiscountValue("");
  };
  const [stockErrors, setStockErrors] = useState([]);
  const [allowOutOfStockCheckout, setAllowOutOfStockCheckout] = useState(false);
  const [autoSendWhatsAppOnPOS, setAutoSendWhatsAppOnPOS] = useState(true);
  const [whatsappProvider, setWhatsappProvider] = useState("business_api");
  const [paymentDetails, setPaymentDetails] = useState([]);

  const [transactionReference, setTransactionReference] = useState("");
  const [paymentNotes, setPaymentNotes] = useState("");
  const [showShortcutGuide, setShowShortcutGuide] = useState(false);
  const [showBillBreakdown, setShowBillBreakdown] = useState(false);
  const [showCatalogDropdown, setShowCatalogDropdown] = useState(false);
  const [expandedLineId, setExpandedLineId] = useState(null);
  const searchInputRef = useRef(null);
  const catalogContainerRef = useRef(null);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (catalogContainerRef.current && !catalogContainerRef.current.contains(event.target)) {
        setShowCatalogDropdown(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);
  const isAdmin = user?.role === "admin" || user?.role === "super_admin";

  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  const [editingBillId, setEditingBillId] = useState(null);
  const [editingBillNumber, setEditingBillNumber] = useState("");
  const [editingOutletId, setEditingOutletId] = useState("");
  const [editWhatsApp, setEditWhatsApp] = useState(false);
  const requestedEditId = searchParams.get("editBillId") || location.state?.editBill?.id;
  const pendingEdit = !!requestedEditId && String(editingBillId) !== String(requestedEditId);
  const sendWhatsApp = requestedEditId ? editWhatsApp : autoSendWhatsAppOnPOS;

  // POS Terminal & Shift state
  const [posTerminals, setPosTerminals] = useState([]);
  const [selectedTerminal, setSelectedTerminal] = useState(null);
  const [activeShift, setActiveShift] = useState(null);
  const [shiftLoading, setShiftLoading] = useState(false);

  // Shift Modals state
  const [showTerminalModal, setShowTerminalModal] = useState(false);
  const [showOpenShiftModal, setShowOpenShiftModal] = useState(false);
  const [showCashMovementModal, setShowCashMovementModal] = useState(false);
  const [showXReportModal, setShowXReportModal] = useState(false);
  const [showCloseShiftModal, setShowCloseShiftModal] = useState(false);
  const [showZReportModal, setShowZReportModal] = useState(false);
  const [zReportData, setZReportData] = useState(null);

  // Load terminals and check active shift
  useEffect(() => {
    const targetOutletId = selectedOutlet || user?.outlet_id;
    if (!targetOutletId) return;

    let cancelled = false;
    setSelectedTerminal(null);
    setActiveShift(null);
    setPosTerminals([]);
    const loadShiftData = async () => {
      setShiftLoading(true);
      try {
        const res = await fetchTerminalsAPI(targetOutletId);
        if (cancelled) return;
        if (res.success) {
          const list = res.terminals || [];
          setPosTerminals(list);

          let currentTerm = null;
          const savedTermId = localStorage.getItem("glowy-selected-terminal-id");
          if (savedTermId) {
            currentTerm = list.find((t) => t.id === parseInt(savedTermId, 10)) || null;
          }

          if (!currentTerm && list.length > 0) {
            currentTerm = list[0];
          }

          setSelectedTerminal(currentTerm);

          if (currentTerm) {
            const shiftRes = await fetchActiveShiftAPI(currentTerm.id);
            if (cancelled) return;
            if (shiftRes.success && shiftRes.shift) {
              setActiveShift(shiftRes.shift);
            } else {
              setActiveShift(null);
            }
          } else {
            setActiveShift(null);
          }
        }
      } catch (err) {
        console.error("Error loading terminal/shift data:", err);
      } finally {
        if (!cancelled) setShiftLoading(false);
      }
    };

    loadShiftData();
    return () => { cancelled = true; };
  }, [selectedOutlet, user?.outlet_id]);

  // Pre-fill customer from Appointment if navigated via location.state
  useEffect(() => {
    const { customerName, customerPhone } = location.state || {};
    if (!customerName && !customerPhone) return;

    clearCustomerLookup();
    clearCrmSelection();
    setCustomer({ name: customerName || "", phone: customerPhone || "" });
    if (!customerPhone) return;

    const request = new AbortController();
    customerLookup.current = request;
    fetchCustomersAPI({ search: customerPhone }, { signal: request.signal })
      .then((res) => {
        if (request.signal.aborted) return;
        const match = (res.customers || []).find((c) => c.phone === customerPhone);
        if (match) selectCrmCustomer(match);
      })
      .catch(() => {});
    return () => request.abort();
  }, [location.state]);

  const handleSelectTerminal = async (term) => {
    setSelectedTerminal(term);
    localStorage.setItem("glowy-selected-terminal-id", term.id.toString());
    setShowTerminalModal(false);

    try {
      const shiftRes = await fetchActiveShiftAPI(term.id);
      if (shiftRes.success && shiftRes.shift) {
        setActiveShift(shiftRes.shift);
        toast.info(`Switched to terminal "${term.name}" with active shift.`);
      } else {
        setActiveShift(null);
        setShowOpenShiftModal(true);
      }
    } catch (err) {
      console.error("Error checking terminal shift:", err);
    }
  };

  const handleCreateTerminal = async (payload) => {
    try {
      const targetOutletId = selectedOutlet || user?.outlet_id;
      const res = await createTerminalAPI({ ...payload, outlet_id: targetOutletId });
      if (res.success) {
        toast.success(`Terminal "${res.terminal.name}" created successfully.`);
        const termRes = await fetchTerminalsAPI(targetOutletId);
        if (termRes.success) setPosTerminals(termRes.terminals);
        handleSelectTerminal(res.terminal);
      }
    } catch (err) {
      toast.error(err.message || "Failed to create terminal");
    }
  };

  const handleOpenShift = async (payload) => {
    setShiftLoading(true);
    try {
      const targetOutletId = selectedOutlet || user?.outlet_id;
      const res = await openShiftAPI({ ...payload, outlet_id: targetOutletId });
      if (res.success) {
        setActiveShift(res.shift);
        setShowOpenShiftModal(false);
        toast.success(`Shift opened on terminal "${selectedTerminal?.name}" with float ${formatCurrency(payload.opening_cash)}`);
      }
    } catch (err) {
      toast.error(err.message || "Failed to open shift");
    } finally {
      setShiftLoading(false);
    }
  };

  const handleAddCashMovement = async (payload) => {
    if (!activeShift) return;
    setShiftLoading(true);
    try {
      const res = await addCashMovementAPI(activeShift.id, payload);
      if (res.success) {
        toast.success(`Cash ${payload.type === 'CASH_IN' ? 'In' : 'Out'} recorded successfully.`);
        setShowCashMovementModal(false);
        const shiftRes = await fetchActiveShiftAPI(selectedTerminal.id);
        if (shiftRes.success) setActiveShift(shiftRes.shift);
      }
    } catch (err) {
      toast.error(err.message || "Failed to record cash movement");
    } finally {
      setShiftLoading(false);
    }
  };

  const handleShiftClosed = (reportData) => {
    setActiveShift(null);
    setShowCloseShiftModal(false);
    setZReportData(reportData);
    setShowZReportModal(true);
    toast.success("Shift closed successfully. Z-Report generated.");
  };

  // Load bill for editing if editBillId query param or state exists
  useEffect(() => {
    const editBillId = searchParams.get("editBillId");
    const stateBill = location.state?.editBill;

    const id = editBillId || stateBill?.id;
    if (!id) return;
    let cancelled = false;
    setEditWhatsApp(false);

    const loadBillToEdit = async () => {
      try {
        // Fetch the authorized persisted invoice, not the potentially stale list row.
        const billData = await fetchBillByIdFromAPI(id);
        if (cancelled) return;
        if (!billData?.outletId) throw new Error("Invoice outlet is missing.");

        setEditingBillId(billData.id);
        setEditingBillNumber(billData.billNumber || "");
        setEditingOutletId(String(billData.outletId));
        setSelectedOutlet(String(billData.outletId));

        // Predefine customer
        clearCustomerLookup();
        clearCrmSelection();
        setCustomer({
          name: billData.customer?.name || "",
          phone: billData.customer?.phone || "",
        });

        // Treat an existing invoice's discount as its persisted historical snapshot.
        resetCoupon();
        setDiscountType(billData.discountType || "percent");
        setDiscountValue(billData.discountValue !== undefined && billData.discountValue !== null ? String(billData.discountValue) : "");
        if (billData.couponCode) {
          setAppliedCoupon({
            code: billData.couponCode,
            coupon_id: billData.couponId,
            discount_type: billData.discountType,
            discount_value: billData.discountValue,
            discount_amount: Number(billData.discountAmount || 0),
            historical: true,
            quotedSubtotal: Number(billData.subtotal),
          });
          setCouponCodeInput(billData.couponCode);
        }

        // Predefine payments
        if (billData.paymentMethod) {
          setPaymentMethod(billData.paymentMethod);
        }

        const rawPayments = billData.payments || [];
        const loadedPaymentDetails = rawPayments.flatMap((p) =>
          (p.details || []).map((d) => ({
            paymentMode: d.paymentMode || d.payment_mode || "cash",
            amount: d.amount !== undefined && d.amount !== null ? String(d.amount) : "",
            bankAccountId: d.bankAccountId || d.bank_account_id || "",
          }))
        );

        if (loadedPaymentDetails.length > 0) {
          setPaymentDetails(loadedPaymentDetails);
        } else if (billData.paymentMethod && billData.paymentMethod !== "Unpaid") {
          const modeMap = { Cash: "cash", Card: "card", UPI: "upi", "Store Credit": "store_credit", Split: "cash" };
          const mode = modeMap[billData.paymentMethod] || "cash";
          setPaymentDetails([{ paymentMode: mode, amount: String(billData.total || 0), bankAccountId: "" }]);
        } else {
          setPaymentDetails([]);
        }

        const firstPayment = rawPayments[0];
        if (firstPayment?.transactionReference) {
          setTransactionReference(firstPayment.transactionReference);
        } else {
          setTransactionReference("");
        }
        if (firstPayment?.notes) {
          setPaymentNotes(firstPayment.notes);
        } else {
          setPaymentNotes("");
        }

        // Map line items to cart lines
        const loadedCart = (billData.lineItems || []).map((li) => {
          return {
            lineId: createLineId(),
            id: li.itemId || li.id,
            billLineId: li.id,
            barcode: li.barcode || null,
            name: li.itemName,
            price: Number(li.price) || 0,
            type: li.itemType || "service",
            commissionType: li.commissionType,
            quantity: Number(li.qty) || 1,
            staffIds: li.staffIds,
            staffAssigned: li.staffAssigned,
            staffEffort: li.staffEffort,
            unit: li.productConsumption?.unit || "primary",
            productLinkages: (li.productConsumption && Array.isArray(li.productConsumption))
              ? li.productConsumption.map((c) => ({
                  inventoryId: c.productId,
                  currentQty: Number(c.qty) / (Number(li.qty) || 1),
                  currentUnit: c.unit || "primary",
                }))
              : [],
            serviceItems: (li.includedServices && Array.isArray(li.includedServices))
              ? li.includedServices.map((svc) => ({
                  serviceId: svc.serviceId,
                  serviceName: svc.serviceName,
                  sessions: svc.sessions,
                  enabled: true,
                  staffIds: svc.staffIds,
                  staffAssigned: svc.staffAssigned,
                  staffEffort: svc.staffEffort,
                  productLinkages: (svc.productConsumption || []).map((link) => ({
                    inventoryId: link.productId,
                    currentQty: Number(link.qty) / (Number(li.qty) || 1),
                    currentUnit: link.unit || "primary",
                    enabled: true,
                  })),
                }))
              : [],
          };
        });

        setCart(loadedCart);
        toast.info(`Editing Bill #${billData.billNumber}`);
      } catch (err) {
        if (cancelled) return;
        console.error("Failed to load bill for editing:", err);
        toast.error("Failed to load bill data for editing.");
      }
    };

    loadBillToEdit();
    return () => { cancelled = true; };
  }, [searchParams, location.state]);

  const cancelEditingMode = () => {
    setEditingBillId(null);
    setEditingBillNumber("");
    setEditingOutletId("");
    setEditWhatsApp(false);
    setCart([]);
    resetCustomerFields();
    resetCoupon();
    setPaymentMethod("");
    setPaymentDetails([]);
    setTransactionReference("");
    setPaymentNotes("");
    setSearchParams({});
    toast.info("Exited bill editing mode.");
  };

  useEffect(() => {
    const loadPOSSettings = async () => {
      try {
        const data = await fetchSettings();
        if (data?.inventory?.allowOutOfStockCheckout !== undefined) {
          setAllowOutOfStockCheckout(Boolean(data.inventory.allowOutOfStockCheckout));
        }
        if (data?.notifications?.autoSendWhatsAppOnPOS !== undefined) {
          setAutoSendWhatsAppOnPOS(Boolean(data.notifications.autoSendWhatsAppOnPOS));
        }
      } catch (err) {
        console.error("Failed to load settings in POS:", err);
      }

      try {
        const waData = await fetchWhatsAppStatusAPI();
        if (waData?.activeProvider) {
          setWhatsappProvider(waData.activeProvider);
        }
      } catch (_) {}
    };
    loadPOSSettings();
  }, []);


  const productNameById = useMemo(() => {
    return Object.fromEntries(productMasters.map((p) => [p.id, p.itemName]));
  }, [productMasters]);

  // Stock lookup by product ID from outlet inventory
  const stockByProductId = useMemo(() => {
    return { ...Object.fromEntries(catalog.filter((item) => item.type === "product").map((item) => [String(item.id), Number(item.stock || 0)])),
      ...Object.fromEntries(outletInventory.map((item) => [String(item.productId), Number(item.currentStock || 0)])) };
  }, [outletInventory, catalog]);

  // Fetch outlet inventory stock when outlet changes
  const refreshOutletInventory = async () => {
    if (!selectedOutlet) return;
    try {
      const items = await fetchOutletInventoryFromAPI({ outletId: selectedOutlet });
      setOutletInventory(items);
    } catch {
      setOutletInventory([]);
    }
  };

  useEffect(() => {
    refreshOutletInventory();
  }, [selectedOutlet]);

  // Load outlets and pre-select outlet
  useEffect(() => {
    fetchOutletsFromAPI().then((outletList) => {
      setOutlets(outletList);
      if (outletList.length > 0) {
        const defaultId = user?.outlet_id || outletList[0].id;
        // A late outlet response must not replace the invoice's persisted outlet.
        setSelectedOutlet(current => current || String(defaultId));
      }
    }).catch(() => {});
  }, [user]);

  useEffect(() => {
    let cancelled = false;
    const loadPos = async () => {
      try {
        const outletId = isAdmin ? (selectedOutlet || undefined) : user?.outlet_id;
        const [catalogItems, staffList, products] = await Promise.all([
          fetchPOSCatalogFromAPI({ outletId }),
          fetchStaff({ outletId }),
          fetchProductsFromAPI(),
        ]);

        if (cancelled) return;
        const productMeasureMap = Object.fromEntries(
          products.map((p) => [p.id, p.productMeasureLabel])
        );

        setCatalog(catalogItems.map(item => ({
          ...item,
          measureLabel: item.type === "product" ? productMeasureMap[item.id] : ""
        })));
        setFilteredCatalog(catalogItems.map(item => ({
          ...item,
          measureLabel: item.type === "product" ? productMeasureMap[item.id] : ""
        })));
        setStaffMembers(staffList);
        setProductMasters(products);
      } catch (err) {
        if (cancelled) return;
        console.error("Failed to load POS catalog:", err);
        toast.error("Failed to load catalog: " + (err.message || "Server error"));
      }
    };

    if (user) {
      loadPos();
    }
    return () => { cancelled = true; };
  }, [user, isAdmin, selectedOutlet]);

  const addToCart = (item) => {
    setCart((current) => {
      const existing = current.find((line) => {
        if (line.type !== item.type || String(line.id) !== String(item.id)) return false;
        if (item.type === "product") {
          return line.unit === "pack" && (line.barcode || null) === (item.barcode || null);
        }
        return true;
      });
      if (existing) {
        return current.map((line) =>
          line.lineId === existing.lineId ? { ...line, quantity: (Number(line.quantity) || 0) + 1 } : line,
        );
      }

      return [
        ...current,
        {
          lineId: createLineId(),
          id: item.id,
          barcode: item.barcode || null,
          productMeasure: item.productMeasure || 1,
          productMeasureUnit: item.productMeasureUnit || "primary",
          name: item.name,
          price: item.price,
          type: item.type,
          commissionType: item.commissionType,
          duration: item.duration,
          offerLabel: item.offerLabel,
          serviceCount: item.serviceCount,
          unit: item.type === "product" ? "pack" : undefined,
          unitMaster: item.type === "product" ? item.unitMaster : undefined,
          serviceItems: (item.serviceItems || []).map((svc) => ({
            ...svc,
            enabled: true,
            staffIds: [],
            productLinkages: (svc.productLinkages || []).map((link) => ({
              ...link,
              currentQty: Number(link.quantityUsed) * Number(svc.sessions || 1),
              currentUnit: link.consumptionUnit || "primary",
              unitMaster: link.unitMaster || null,
              unitMasterId: link.unitMasterId || null,
              enabled: true,
            })),
          })),
          productLinkages: (item.productLinkages || []).map((link) => ({
            ...link,
            currentQty: link.quantityUsed,
            currentUnit: link.consumptionUnit || "primary",
            unitMaster: link.unitMaster || null,
            unitMasterId: link.unitMasterId || null,
          })),
          quantity: 1,
          staffIds: [],
          customPrice: null,
        },
      ];
    });
  };

  useEffect(() => {
    if (!catalog.length) return;
    setCart((current) => current.map((line) => {
      if (line.type !== "product" || line.unitMaster) return line;
      const product = catalog.find((item) => item.type === "product" && String(item.id) === String(line.id));
      return product ? { ...line, unitMaster: product.unitMaster, productMeasure: product.productMeasure, productMeasureUnit: product.productMeasureUnit } : line;
    }));
  }, [catalog]);

  const updateLine = (lineId, key, value) => {
    setCart((current) =>
      current.map((line) => (line.lineId === lineId ? { ...line, [key]: value } : line)),
    );
  };

  const updateProductLinkageQty = (lineId, inventoryId, delta) => {
    setCart((current) =>
      current.map((line) => {
        if (line.lineId !== lineId) return line;
        return {
          ...line,
          productLinkages: line.productLinkages.map((link) => {
            if (link.inventoryId !== inventoryId) return link;
            const currentQty = Number(link.currentQty) || 0;
            let nextQty;
            if (delta < 0) {
              const floor = Math.floor(currentQty);
              nextQty = floor < currentQty ? floor : floor - 1;
            } else {
              const ceil = Math.ceil(currentQty);
              nextQty = ceil > currentQty ? ceil : ceil + 1;
            }
            return { ...link, currentQty: Math.max(0, nextQty) };
          }),
        };
      })
    );
  };

  const updateProductLinkageField = (lineId, inventoryId, field, value) => {
    setCart((current) =>
      current.map((line) => {
        if (line.lineId !== lineId) return line;
        return {
          ...line,
          productLinkages: line.productLinkages.map((link) => {
            if (link.inventoryId !== inventoryId) return link;
            // If switching unit, auto-convert the quantity
            if (field === "currentUnit" && link.unitMaster) {
              const oldUnit = link.currentUnit;
              const newUnit = value;
              if (oldUnit !== newUnit) {
                const ratio = link.unitMaster.conversionRatio;
                let newQty = link.currentQty;
                if (oldUnit === "primary" && newUnit === "secondary") {
                  newQty = (Number(link.currentQty) || 0) * ratio;
                } else if (oldUnit === "secondary" && newUnit === "primary") {
                  newQty = (Number(link.currentQty) || 0) / ratio;
                }
                return { ...link, currentUnit: newUnit, currentQty: Number(newQty.toFixed(4)) };
              }
            }
            return { ...link, [field]: value };
          }),
        };
      })
    );
  };

  const updateLinePrice = (lineId, newPrice) => {
    setCart((current) =>
      current.map((line) =>
        line.lineId === lineId ? { ...line, customPrice: newPrice ? Number(newPrice) : null } : line
      )
    );
  };

  const getLinePrice = (line) => line.customPrice ?? line.price;

  const removeLine = (lineId) => {
    setCart((current) => current.filter((line) => line.lineId !== lineId));
  };

  const clearCart = () => {
    if (cart.length === 0) return;
    setCart([]);
    setPaymentMethod("");
    setSelectedBankId("");
    if (!editingBillId) resetCoupon();
    else if (!appliedCoupon) setDiscountValue("");
    toast.success("Cart cleared");
  };

  const adjustQuantity = (lineId, delta) => {
    setCart((current) =>
      current.map((line) => {
        if (line.lineId === lineId) {
          const isProduct = line.type === "product";
          const minQty = isProduct ? 0.001 : 1;
          const currentQty = Number(line.quantity) || 0;
          let nextQty;
          if (delta < 0) {
            const floor = Math.floor(currentQty);
            nextQty = floor < currentQty ? floor : floor - 1;
          } else {
            const ceil = Math.ceil(currentQty);
            nextQty = ceil > currentQty ? ceil : ceil + 1;
          }
          return { ...line, quantity: Math.max(minQty, nextQty) };
        }
        return line;
      }),
    );
  };

  const togglePackageService = (lineId, serviceId) => {
    setCart((current) =>
      current.map((line) => {
        if (line.lineId !== lineId) return line;
        return {
          ...line,
          serviceItems: line.serviceItems.map((svc) =>
            svc.serviceId === serviceId ? { ...svc, enabled: !svc.enabled } : svc
          ),
        };
      })
    );
  };

  const updatePackageServiceField = (lineId, serviceId, field, value) => {
    setCart((current) =>
      current.map((line) => {
        if (line.lineId !== lineId) return line;
        return {
          ...line,
          serviceItems: line.serviceItems.map((svc) =>
            svc.serviceId === serviceId ? { ...svc, [field]: value } : svc
          ),
        };
      })
    );
  };

  const togglePackageServiceProduct = (lineId, serviceId, inventoryId) => {
    setCart((current) =>
      current.map((line) => {
        if (line.lineId !== lineId) return line;
        return {
          ...line,
          serviceItems: line.serviceItems.map((svc) => {
            if (svc.serviceId !== serviceId) return svc;
            return {
              ...svc,
              productLinkages: svc.productLinkages.map((link) =>
                link.inventoryId === inventoryId ? { ...link, enabled: !link.enabled } : link
              ),
            };
          }),
        };
      })
    );
  };

  const updatePackageServiceProductField = (lineId, serviceId, inventoryId, field, value) => {
    setCart((current) =>
      current.map((line) => {
        if (line.lineId !== lineId) return line;
        return {
          ...line,
          serviceItems: line.serviceItems.map((svc) => {
            if (svc.serviceId !== serviceId) return svc;
            return {
              ...svc,
              productLinkages: svc.productLinkages.map((link) => {
                if (link.inventoryId !== inventoryId) return link;
                if (field === "currentUnit" && link.unitMaster) {
                  const oldUnit = link.currentUnit;
                  const newUnit = value;
                  if (oldUnit !== newUnit) {
                    const ratio = link.unitMaster.conversionRatio;
                    let newQty = link.currentQty;
                    if (oldUnit === "primary" && newUnit === "secondary") {
                      newQty = (Number(link.currentQty) || 0) * ratio;
                    } else if (oldUnit === "secondary" && newUnit === "primary") {
                      newQty = (Number(link.currentQty) || 0) / ratio;
                    }
                    return { ...link, currentUnit: newUnit, currentQty: Number(newQty.toFixed(4)) };
                  }
                }
                return { ...link, [field]: value };
              }),
            };
          }),
        };
      })
    );
  };

  const updatePackageServiceProductQty = (lineId, serviceId, inventoryId, delta) => {
    setCart((current) =>
      current.map((line) => {
        if (line.lineId !== lineId) return line;
        return {
          ...line,
          serviceItems: line.serviceItems.map((svc) => {
            if (svc.serviceId !== serviceId) return svc;
            return {
              ...svc,
              productLinkages: svc.productLinkages.map((link) => {
                if (link.inventoryId !== inventoryId) return link;
                const currentQty = Number(link.currentQty) || 0;
                let nextQty;
                if (delta < 0) {
                  const floor = Math.floor(currentQty);
                  nextQty = floor < currentQty ? floor : floor - 1;
                } else {
                  const ceil = Math.ceil(currentQty);
                  nextQty = ceil > currentQty ? ceil : ceil + 1;
                }
                return { ...link, currentQty: Math.max(0, nextQty) };
              }),
            };
          }),
        };
      })
    );
  };

  // Filter catalog based on search and category
  useEffect(() => {
    let filtered = catalog;

    if (activeCategory !== "All") {
      filtered = filtered.filter((item) => item.type === activeCategory.toLowerCase());
    }

    if (searchQuery.trim()) {
      const query = searchQuery.toLowerCase();
      filtered = filtered.filter(
        (item) =>
          item.name.toLowerCase().includes(query) ||
          (item.barcode && item.barcode.toLowerCase().includes(query)) ||
          (item.category && item.category.toLowerCase().includes(query)),
      );
    }

    setFilteredCatalog(filtered);
  }, [searchQuery, activeCategory, catalog]);

  const quoteCoupon = async (code, quotedSubtotal, revalidating = false) => {
    const requestId = ++couponRequestId.current;
    setCouponLoading(true);
    try {
      const res = await validateCouponAPI(code, quotedSubtotal);
      if (requestId !== couponRequestId.current) return;
      if (couponSubtotalRef.current !== quotedSubtotal) {
        if (!revalidating) toast.info("Cart changed. Apply the coupon again.");
        return;
      }
      if (!res.success) throw new Error(res.message || "Invalid coupon");
      setAppliedCoupon({ ...res.data, quotedSubtotal });
      setCouponCodeInput(res.data.code);
      setDiscountType(res.data.discount_type);
      setDiscountValue(res.data.discount_value);
      if (!revalidating) toast.success(`Coupon ${res.data.code} applied! Saved ${formatCurrency(res.data.discount_amount)}`);
    } catch (err) {
      if (requestId !== couponRequestId.current || couponSubtotalRef.current !== quotedSubtotal) return;
      if (revalidating) resetCoupon();
      toast.error(err.message || "Failed to apply coupon");
    } finally {
      if (requestId === couponRequestId.current) setCouponLoading(false);
    }
  };
  const handleApplyCoupon = () => {
    if (editingBillId || pendingEdit || !cart.length || !couponCodeInput.trim()) return;
    return quoteCoupon(couponCodeInput, couponSubtotal);
  };
  const handleRemoveCoupon = () => {
    if (editingBillId) return;
    resetCoupon();
    toast.info("Coupon removed");
  };

  // Load active vouchers when customer is selected
  useEffect(() => {
    if (!selectedCrmCustomer?.id) return;
    let cancelled = false;
    fetchCustomerVouchersAPI(selectedCrmCustomer.id, { active_only: "true" })
      .then((res) => {
        if (!cancelled && res.success) {
          setCustomerVouchers(res.data?.filter((v) => v.status === "active") || []);
        }
      })
      .catch(() => {
        if (!cancelled) setCustomerVouchers([]);
      });
    return () => { cancelled = true; };
  }, [selectedCrmCustomer?.id]);

  const handleApplyVoucher = async (codeToUse) => {
    const code = (codeToUse || voucherCodeInput).trim();
    if (!code) {
      toast.error("Please enter a voucher code");
      return;
    }
    try {
      setVoucherLoading(true);
      const res = await validateVoucherAPI(code, subtotal, selectedCrmCustomer?.id);
      if (res.success) {
        setAppliedVoucher(res.data);
        setVoucherCodeInput(res.data.code);
        toast.success(`Voucher ${res.data.code} applied! Saved ${formatCurrency(res.data.discount_amount)}`);
      }
    } catch (err) {
      toast.error(err.message || "Failed to apply voucher");
    } finally {
      setVoucherLoading(false);
    }
  };

  const handleRemoveVoucher = () => {
    setAppliedVoucher(null);
    setVoucherCodeInput("");
    toast.info("Voucher removed");
  };

  // Match checkout's selling-price (6 places), quantity (4 places), and
  // final currency (2 places) rounding before requesting a coupon quote.
  const rounded = (value, factor) => Math.round((value + Number.EPSILON * Math.max(1, Math.abs(value))) * factor) / factor;
  const rawSubtotal = cart.reduce((sum, line) => sum + rounded(Number(getLinePrice(line)), 1e6) * rounded(Number(line.quantity), 1e4), 0);
  const subtotal = rounded(rawSubtotal, 100);
  const couponSubtotal = subtotal;
  couponSubtotalRef.current = couponSubtotal;
  const couponQuotePending = couponLoading || Boolean(appliedCoupon && !appliedCoupon.historical && appliedCoupon.quotedSubtotal !== couponSubtotal);
  const historicalSubtotalChanged = Boolean(appliedCoupon?.historical && appliedCoupon.quotedSubtotal !== couponSubtotal);

  useEffect(() => {
    if (editingBillId || pendingEdit) return;
    if (!cart.length) {
      if (appliedCoupon || couponLoading || couponCodeInput) resetCoupon();
      return;
    }
    if (appliedCoupon && !appliedCoupon.historical && appliedCoupon.quotedSubtotal !== couponSubtotal) {
      quoteCoupon(appliedCoupon.code, couponSubtotal, true);
    }
    // Each cart change invalidates prior responses; the quote itself is keyed by subtotal.
  }, [couponSubtotal, cart.length, appliedCoupon?.code, appliedCoupon?.quotedSubtotal, editingBillId, pendingEdit]);

  const discountAmount = appliedCoupon
    ? (couponQuotePending ? 0 : appliedCoupon.discount_amount)
    : discountValue
      ? discountType === "percent"
        ? Math.min(subtotal, (subtotal * Math.min(100, Number(discountValue))) / 100)
        : Math.min(subtotal, Number(discountValue))
      : 0;

  const voucherDiscountAmount = appliedVoucher
    ? Math.min(Number(appliedVoucher.discount_amount), Math.max(0, subtotal - discountAmount))
    : 0;

  const discountedSubtotal = Math.max(0, subtotal - discountAmount - voucherDiscountAmount);
  const tax = Math.round((discountedSubtotal * 0.08) * 100) / 100;
  const pointsDiscount = useMemo(() => {
    if (!loyaltySettings || !selectedCrmCustomer) return 0;
    const pointValue = Number(loyaltySettings.point_monetary_value || 1);
    const minimum = Number(loyaltySettings.min_points_to_redeem || 10);
    if (pointValue <= 0 || Number(selectedCrmCustomer.loyalty_points || 0) < minimum) return 0;
    const cap = discountedSubtotal * Math.min(100, Number(loyaltySettings.max_redeem_percentage || 50)) / 100;
    const points = Math.floor(Math.min(pointsToRedeem, Number(selectedCrmCustomer.loyalty_points || 0), Math.floor(cap / pointValue + 1e-9)));
    return points < minimum ? 0 : Number((points * pointValue).toFixed(2));
  }, [loyaltySettings, selectedCrmCustomer, pointsToRedeem, discountedSubtotal]);
  const total = Math.max(0, Math.round((discountedSubtotal + tax - pointsDiscount) * 100) / 100);

  const estimatedAwardedVoucher = useMemo(() => {
    if (!voucherRewardRules || !voucherRewardRules.enabled || total <= 0) return null;
    if (total < (Number(voucherRewardRules.min_bill_amount) || 0)) return null;

    if (voucherRewardRules.mode === "percentage") {
      const pct = Number(voucherRewardRules.percentage) || 0;
      let val = Math.round((total * pct) / 100);
      const cap = Number(voucherRewardRules.max_voucher_amount) || 0;
      if (cap > 0 && val > cap) val = cap;
      return val > 0 ? val : null;
    } else {
      const tiers = Array.isArray(voucherRewardRules.tiers) ? [...voucherRewardRules.tiers] : [];
      tiers.sort((a, b) => Number(b.min_spend) - Number(a.min_spend));
      const match = tiers.find((t) => total >= Number(t.min_spend));
      return match ? Number(match.voucher_amount) : null;
    }
  }, [voucherRewardRules, total]);

  const hasUnassignedService = cart.some(
    (line) =>
      (line.type === "service" && !getTalentEffort(line, staffMembers).length) ||
      (line.type === "package" && line.serviceItems?.some((svc) => svc.enabled && !getTalentEffort(svc, staffMembers).length))
  );
  const hasUnconfiguredCommission = cart.some(line =>
    line.type === "service" && !line.billLineId && !line.commissionType);
  const hasMissingCommissionTalent = cart.some(line =>
    line.type === "service" && line.commissionType && !getTalentEffort(line, staffMembers).length);
  const hasInvalidEffort = cart.some((line) =>
    [line, ...(line.serviceItems || []).filter((svc) => svc.enabled)]
      .some((item) => !isTalentEffortValid(getTalentEffort(item, staffMembers)))
  );

  // Validate stock for all cart items (only when a specific outlet is selected)
  const stockValidation = useMemo(() => {
    const requirements = new Map();
    const add = (id, amount, unit = "primary", product = null) => {
      const master = product || productMasters.find((p) => String(p.id) === String(id));
      const um = master?.unitMaster;
      const packFactor = Number(master?.productMeasure || 1) / (master?.productMeasureUnit === "secondary" ? Number(um?.conversionRatio || 1) : 1);
      const base = unit === "pack" ? amount * packFactor : convertToBase(amount, um?.conversionRatio || 1, unit);
      requirements.set(String(id), (requirements.get(String(id)) || 0) + base);
    };
    cart.forEach((line) => {
      if (line.type === "product") add(line.id, line.quantity, line.unit, line);
      if (line.type === "service") (line.productLinkages || []).forEach((link) => add(link.inventoryId, Number(link.currentQty || 0) * line.quantity, link.currentUnit));
      if (line.type === "package") (line.serviceItems || []).filter((svc) => svc.enabled).forEach((svc) =>
        (svc.productLinkages || []).filter((link) => link.enabled).forEach((link) => add(link.inventoryId, Number(link.currentQty || 0) * line.quantity, link.currentUnit)));
    });
    const errors = [];
    // While editing, the server accounts for the invoice's original allocations before validating.
    if (selectedOutlet && !editingBillId) for (const [id, required] of requirements) {
      const available = stockByProductId[id] ?? 0;
      if (required > available + 0.00001) errors.push({ lineId: id, itemName: productNameById[id] || id, type: "product", product: productMasters.find(p => String(p.id) === id), required, available, shortfall: required - available });
    }
    return { errors, hasErrors: errors.length > 0 };
  }, [cart, stockByProductId, productNameById, selectedOutlet, productMasters, editingBillId]);

  // Update stock errors when validation changes
  useEffect(() => {
    setStockErrors(stockValidation.errors);
  }, [stockValidation.errors]);

  // Bank required for any non-cash payment detail row
  const isBankRequired = paymentMethod && paymentMethod !== "Cash";
  const hasStockErrors = stockErrors.length > 0;

  const paymentModeMap = { Cash: "cash", Card: "card", UPI: "upi", "Store Credit": "store_credit", Split: "split" };

  const syncPaymentDetailsWithMethod = (method) => {
    if (method === "Split") {
      const half = Number((total / 2).toFixed(2));
      const rest = Number((total - half).toFixed(2));
      setPaymentDetails([
        { paymentMode: "cash", amount: half > 0 ? half : "", bankAccountId: "" },
        { paymentMode: "card", amount: rest > 0 ? rest : "", bankAccountId: "" },
      ]);
    } else {
      const mode = paymentModeMap[method] || "cash";
      setPaymentDetails([{ paymentMode: mode, amount: total > 0 ? total : "", bankAccountId: selectedBankId || "" }]);
    }
  };

  const addPaymentDetail = () => {
    if (paymentMethod !== "Split") {
      setPaymentMethod("Split");
    }
    const currentSum = paymentDetails.reduce((s, d) => s + (Number(d.amount) || 0), 0);
    const remaining = Math.max(0, Number((total - currentSum).toFixed(2)));
    setPaymentDetails((prev) => [
      ...prev,
      { paymentMode: "card", amount: remaining > 0 ? remaining : "", bankAccountId: "" },
    ]);
  };

  const removePaymentDetail = (idx) => {
    setPaymentDetails((prev) => {
      const next = prev.filter((_, i) => i !== idx);
      if (next.length === 0) {
        setPaymentMethod("");
        setSelectedBankId("");
      }
      return next;
    });
  };

  const clearPayment = () => {
    setPaymentDetails([]);
    setPaymentMethod("");
    setSelectedBankId("");
  };

  const updatePaymentDetail = (idx, field, value) => {
    setPaymentDetails((prev) =>
      prev.map((d, i) => (i === idx ? { ...d, [field]: value } : d))
    );
  };

  // Derive the primary bank for the Payment record: first non-cash detail's bank, fallback to selectedBankId
  const primaryBankAccountId = paymentDetails.find((d) => d.paymentMode !== "cash" && d.bankAccountId)?.bankAccountId || selectedBankId || null;

  // nonCashNeedsBank: true if any non-cash detail with an amount > 0 has no bank selected (excluding store credit)
  const nonCashNeedsBank = paymentDetails.some(
    (d) => d.paymentMode !== "cash" && d.paymentMode !== "store_credit" && Number(d.amount) > 0 && !d.bankAccountId
  );

  // Check if total entered in split breakdown matches the bill total
  const totalEnteredInBreakdown = paymentDetails.reduce((s, d) => s + (Number(d.amount) || 0), 0);
  const isSplitCovered = paymentMethod === "Split" || paymentDetails.length > 1
    ? (paymentDetails.length === 0 || Math.abs(total - totalEnteredInBreakdown) < 0.01)
    : true;

  const canCheckout = !couponQuotePending && !historicalSubtotalChanged && !pendingEdit && (!editingBillId || selectedOutlet === editingOutletId) && cart.length > 0 && isSplitCovered && !nonCashNeedsBank && !hasInvalidEffort && !hasUnconfiguredCommission && !hasMissingCommissionTalent && (!hasStockErrors || allowOutOfStockCheckout);

  const handleCheckout = async () => {
    if (couponQuotePending || historicalSubtotalChanged) {
      toast.error(historicalSubtotalChanged ? "Restore the original subtotal before updating this coupon invoice." : "Wait for the coupon to be revalidated.");
      return;
    }
    if (pendingEdit || (editingBillId && selectedOutlet !== editingOutletId)) {
      toast.error("Load the original invoice outlet before updating the bill.");
      return;
    }
    if (hasUnconfiguredCommission || hasMissingCommissionTalent) {
      toast.error("Configure service commission and assign talent before checkout.");
      return;
    }
    if (hasInvalidEffort) {
      toast.error("Correct the talent effort percentages before saving the bill.");
      return;
    }
    if (hasStockErrors && !allowOutOfStockCheckout) {
      toast.error("Checkout blocked: Product(s) out of stock. Enable out-of-stock checkout in Settings to proceed.");
      return;
    }

    const resolvedDetails = paymentDetails
      .map((d) => ({ paymentMode: d.paymentMode, amount: Number(d.amount) || 0, bankAccountId: d.bankAccountId || null }))
      .filter((d) => d.amount > 0);

    // Validate outlet selection with automatic fallback
    let outletId = selectedOutlet || user?.outlet_id;
    if (!outletId) {
      try {
        const outletList = outlets.length > 0 ? outlets : await fetchOutletsFromAPI();
        if (outletList && outletList.length > 0) {
          outletId = outletId || outletList[0].id;
          setSelectedOutlet(outletId);
        }
      } catch (e) {}
    }

    if (!outletId) {
      toast.error("Please ensure at least one outlet is registered in the system.");
      return;
    }

    if (shiftLoading || !activeShift || activeShift.status !== "OPEN" || !selectedTerminal || String(selectedTerminal.outlet_id) !== String(outletId)) {
      toast.error("Checkout blocked: An active POS Shift is required. Please select a terminal and open a shift.");
      if (!selectedTerminal) {
        setShowTerminalModal(true);
      } else {
        setShowOpenShiftModal(true);
      }
      return;
    }

    const payload = {
      customer,
      paymentMethod: paymentMethod || "Unpaid",
      sendWhatsApp,
      printTemplate: localStorage.getItem("glowy_print_template") || "thermal",
      paperWidth: localStorage.getItem("glowy_printer_paper_width") ? parseInt(localStorage.getItem("glowy_printer_paper_width"), 10) : 48,
      bankId: primaryBankAccountId,
      bankAccountId: primaryBankAccountId,

      outletId,
      subtotal,
      discountType: appliedCoupon ? appliedCoupon.discount_type : discountAmount > 0 ? discountType : null,
      discountValue: appliedCoupon ? Number(appliedCoupon.discount_value) : discountAmount > 0 ? Number(discountValue) : 0,
      discountAmount,
      tax,
      total,
      allowOutOfStockCheckout,
      pointsToRedeem: Number(pointsToRedeem) || 0,
      couponId: appliedCoupon?.coupon_id || undefined,
      couponCode: appliedCoupon?.code || undefined,
      voucherId: appliedVoucher?.voucher_id || undefined,
      voucherCode: appliedVoucher?.code || undefined,
      voucherDiscountAmount: voucherDiscountAmount || 0,
      posTerminalId: selectedTerminal?.id || undefined,
      posShiftId: activeShift?.id || undefined,
      createdBy: user?.id || undefined,
      paymentDetails: resolvedDetails,
      transactionReference: transactionReference.trim() || undefined,
      paymentNotes: paymentNotes.trim() || undefined,
      servedBy: [...new Set(cart.flatMap((line) => {
        const items = [line, ...(line.serviceItems || []).filter((svc) => svc.enabled)];
        return items.flatMap((item) => getTalentNames(getTalentEffort(item, staffMembers).map(({ staffId }) => staffId), staffMembers));
      }))].join(", ") || undefined,
      lineItems: cart.map((line) => ({
        itemId: line.id,
        billLineId: line.billLineId,
        barcode: line.barcode,
        itemType: line.type,
        itemName: line.name,
        qty: line.quantity,
        price: getLinePrice(line),
        ...serializeTalentEffort(line, staffMembers),
        unit: line.type === "product" ? (line.unit || "primary") : undefined,
        unitAbbr: line.type === "product" && line.unitMaster
          ? (line.unit === "pack" ? "item" : line.unit === "secondary" ? line.unitMaster.secondaryAbbr : line.unitMaster.primaryAbbr)
          : undefined,
        productConsumption:
          line.type === "service" && line.productLinkages?.length > 0
            ? line.productLinkages
              .filter((link) => link.inventoryId)
              .map((link) => ({
                productId: link.inventoryId,
                qty: (Number(link.currentQty) || 0) * line.quantity,
                unit: link.currentUnit || "primary",
              }))
            : undefined,
        includedServices:
          line.type === "package"
            ? line.serviceItems
                .filter((svc) => svc.enabled)
                .map((svc) => ({
                  serviceId: svc.serviceId,
                  serviceName: svc.serviceName,
                  sessions: svc.sessions,
                  ...serializeTalentEffort(svc, staffMembers),
                  productConsumption: (svc.productLinkages || [])
                    .filter((link) => link.enabled && link.inventoryId && (Number(link.currentQty) || 0) > 0)
                    .map((link) => ({
                      productId: link.inventoryId,
                      qty: (Number(link.currentQty) || 0) * line.quantity,
                      unit: link.currentUnit || "primary",
                    })),
                }))
            : undefined,
      })),
    };

    const requestSignature = JSON.stringify(payload);
    if (!checkoutRequest.current.key) checkoutRequest.current = { signature: requestSignature, key: crypto.randomUUID() };
    payload.checkoutKey = checkoutRequest.current.key;
    try {
      let result;
      if (editingBillId) {
        const updateRes = await updateBillAPI(editingBillId, payload);
        result = updateRes.bill || updateRes;
        toast.success(`Bill #${editingBillNumber || result.billNumber} updated successfully!`);
        setEditingBillId(null);
        setEditingBillNumber("");
        setEditingOutletId("");
        setEditWhatsApp(false);
        setSearchParams({});
      } else {
        result = await checkoutBillAPI(payload);
        toast.success(`Bill ${result.billNumber} created successfully!`);
      }

      const finalBill = {
        ...result,
        voucherId: result.voucherId || result.voucher_id || appliedVoucher?.voucher_id || undefined,
        voucherCode: result.voucherCode || result.voucher_code || appliedVoucher?.code || undefined,
        voucherDiscountAmount: Number(result.voucherDiscountAmount || result.voucher_discount_amount || voucherDiscountAmount || 0),
        awardedVoucherId: result.awardedVoucherId || result.awarded_voucher_id || null,
        awardedVoucherCode: result.awardedVoucherCode || result.awarded_voucher_code || null,
        awardedVoucherAmount: Number(result.awardedVoucherAmount || result.awarded_voucher_amount || 0),
        awardedVoucher: result.awardedVoucher || (result.awardedVoucherCode ? {
          code: result.awardedVoucherCode,
          amount: result.awardedVoucherAmount,
        } : null),
      };
      setCurrentBill(finalBill);
      setShowInvoice(true);
      checkoutRequest.current = { signature: "", key: "" };
      setCart([]);
      setPaymentMethod("");
      setSelectedBankId("");
      resetCoupon();
      resetCustomerFields();
      setPaymentDetails([{ paymentMode: "cash", amount: "", bankAccountId: "" }]);
      setTransactionReference("");
      setPaymentNotes("");
      // Refresh outlet inventory after successful checkout/update
      refreshOutletInventory();
    } catch (err) {
      console.error("Checkout/Update failed:", err);
      toast.error(err.message || "Operation failed. Please try again. Your cart has been preserved.");
    }
  };

  // POS Keyboard Shortcuts listener
  useEffect(() => {
    const handleKeyDown = (e) => {
      const isInput = ["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName);

      // F1 or Shift+? -> Toggle Shortcuts Guide
      if (e.key === "F1" || (e.shiftKey && e.key === "?")) {
        e.preventDefault();
        setShowShortcutGuide((prev) => !prev);
        return;
      }

      // Esc -> Close modals or clear search query
      if (e.key === "Escape") {
        if (showShortcutGuide) {
          setShowShortcutGuide(false);
          return;
        }
        if (showInvoice) {
          setShowInvoice(false);
          return;
        }
        if (showCatalogDropdown) {
          setShowCatalogDropdown(false);
          searchInputRef.current?.blur();
          return;
        }
        if (searchQuery) {
          setSearchQuery("");
          return;
        }
      }

      // F2 or Ctrl+K -> Focus Catalog Search input
      if (e.key === "F2" || (e.ctrlKey && e.key.toLowerCase() === "k")) {
        e.preventDefault();
        searchInputRef.current?.focus();
        setShowCatalogDropdown(true);
        return;
      }

      // F12 or Ctrl+Enter -> Complete Billing / Checkout
      if (e.key === "F12" || (e.ctrlKey && e.key === "Enter")) {
        e.preventDefault();
        if (canCheckout) {
          handleCheckout();
        } else if (cart.length === 0) {
          toast.error("Cart is empty.");
        } else if (!paymentMethod) {
          toast.error("Please select a payment method.");
        }
        return;
      }

      // Payment shortcuts (F4/Alt+1 -> Cash, F8/Alt+2 -> Card, F9/Alt+3 -> UPI, F10/Alt+4 -> Split)
      if (e.key === "F4" || (e.altKey && (e.key === "1" || e.key.toLowerCase() === "c"))) {
        e.preventDefault();
        setPaymentMethod("Cash");
        syncPaymentDetailsWithMethod("Cash");
        setSelectedBankId("");
        toast.info("Selected Cash Payment (F4)");
        return;
      }
      if (e.key === "F8" || (e.altKey && (e.key === "2" || e.key.toLowerCase() === "d"))) {
        e.preventDefault();
        setPaymentMethod("Card");
        syncPaymentDetailsWithMethod("Card");
        toast.info("Selected Card Payment (F8)");
        return;
      }
      if (e.key === "F9" || (e.altKey && (e.key === "3" || e.key.toLowerCase() === "u"))) {
        e.preventDefault();
        setPaymentMethod("UPI");
        syncPaymentDetailsWithMethod("UPI");
        toast.info("Selected UPI Payment (F9)");
        return;
      }
      if (e.key === "F11" || (e.altKey && (e.key === "5" || e.key.toLowerCase() === "r"))) {
        e.preventDefault();
        setPaymentMethod("Store Credit");
        syncPaymentDetailsWithMethod("Store Credit");
        setSelectedBankId("");
        toast.info("Selected Store Credit Payment (F11)");
        return;
      }
      if (e.key === "F10" || (e.altKey && (e.key === "4" || e.key.toLowerCase() === "s"))) {
        e.preventDefault();
        setPaymentMethod("Split");
        syncPaymentDetailsWithMethod("Split");
        toast.info("Selected Split Payment (F10)");
        return;
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [canCheckout, cart.length, paymentMethod, searchQuery, showCatalogDropdown, showInvoice, showShortcutGuide, toast, handleCheckout]);

  const totalCartQty = cart.reduce((sum, line) => sum + (Number(line.quantity) || 0), 0);

  return (
    <div className="flex flex-col gap-3 lg:h-[calc(100vh-84px)] lg:overflow-hidden">
      {/* Slim Unified POS Header & Register Bar */}
      <div className="shrink-0 flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-[var(--ui-border)] bg-[var(--ui-surface)] px-3.5 py-2 shadow-xs">
        <div className="flex flex-wrap items-center gap-3 min-w-0">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--ui-accent-soft)] text-[var(--ui-accent)]">
              <Monitor className="h-4 w-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-sm font-bold text-[var(--ui-text)]">
                  {editingBillId ? `Editing Bill #${editingBillNumber}` : "Point of Sale"}
                </h1>
                <span className="text-xs text-[var(--ui-muted)]">·</span>
                <span className="text-xs font-semibold text-[var(--ui-text)]">
                  {selectedTerminal ? selectedTerminal.name : "No Terminal"}
                </span>
                <button
                  type="button"
                  onClick={() => setShowTerminalModal(true)}
                  className="text-xs font-semibold text-[var(--ui-accent)] hover:underline"
                >
                  {selectedTerminal ? "Switch" : "Select"}
                </button>
              </div>
              <div className="text-xs text-[var(--ui-muted)] flex items-center gap-2">
                {activeShift ? (
                  <span className="text-emerald-600 dark:text-emerald-400 font-semibold inline-flex items-center gap-1">
                    <CheckCircle2 className="w-3 h-3" /> Shift Active ({new Date(activeShift.opened_at).toLocaleTimeString([], { timeZone: 'Asia/Kuala_Lumpur', hour: '2-digit', minute: '2-digit' })})
                  </span>
                ) : (
                  <span className="text-amber-600 dark:text-amber-400 font-semibold inline-flex items-center gap-1">
                    <AlertCircle className="w-3 h-3" /> No Open Shift (Billing Blocked)
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {isAdmin && (
            <select
              className="rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface-2)] px-2.5 py-1.5 text-xs font-medium text-[var(--ui-text)] focus:outline-none focus:border-[var(--ui-accent)]"
              aria-label="Billing outlet"
              value={selectedOutlet}
              disabled={!!requestedEditId}
              onChange={(e) => setSelectedOutlet(e.target.value)}
            >
              <option value="">All Outlets</option>
              {outlets.map((outlet) => (
                <option key={outlet.id} value={outlet.id}>
                  {outlet.name}
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            onClick={() => setShowShortcutGuide(true)}
            className="inline-flex items-center gap-1 rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface-2)] px-2.5 py-1.5 text-xs font-semibold text-[var(--ui-text)] hover:bg-[var(--ui-surface)] transition"
            title="Keyboard Shortcuts (F1 or Shift+?)"
          >
            <Keyboard className="h-3.5 w-3.5 text-[var(--ui-muted)]" />
            <span className="hidden sm:inline">Shortcuts</span>
            <kbd className="rounded border border-[var(--ui-border)] px-1 text-[10px] font-mono text-[var(--ui-muted)]">F1</kbd>
          </button>

          {activeShift ? (
            <>
              <button
                type="button"
                onClick={() => setShowCashMovementModal(true)}
                className="inline-flex items-center gap-1 rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface-2)] px-2.5 py-1.5 text-xs font-semibold text-[var(--ui-text)] hover:bg-[var(--ui-surface)] transition"
              >
                <ArrowLeftRight className="w-3.5 h-3.5 text-[var(--ui-accent)]" /> Cash In/Out
              </button>
              <button
                type="button"
                onClick={() => setShowXReportModal(true)}
                className="inline-flex items-center gap-1 rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface-2)] px-2.5 py-1.5 text-xs font-semibold text-[var(--ui-text)] hover:bg-[var(--ui-surface)] transition"
              >
                <FileText className="w-3.5 h-3.5 text-[var(--ui-accent)]" /> X-Report
              </button>
              <button
                type="button"
                onClick={() => setShowCloseShiftModal(true)}
                className="inline-flex items-center gap-1 rounded-lg bg-rose-600 hover:bg-rose-700 px-2.5 py-1.5 text-xs font-semibold text-white transition"
              >
                <StopCircle className="w-3.5 h-3.5" /> End Shift
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => {
                if (!selectedTerminal) {
                  setShowTerminalModal(true);
                } else {
                  setShowOpenShiftModal(true);
                }
              }}
              className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white transition"
            >
              <PlayCircle className="w-3.5 h-3.5" /> Open Register Shift
            </button>
          )}
        </div>
      </div>

      {requestedEditId && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-400/40 bg-amber-500/10 px-3.5 py-2 text-amber-900 dark:text-amber-200">
          <div className="flex items-center gap-2.5">
            <Edit className="h-4 w-4 text-amber-600 shrink-0" />
            <p className="text-xs font-semibold">
              {pendingEdit ? "Loading invoice for editing…" : <>Bill Editing Mode: Updating Invoice <span className="font-mono font-bold">#{editingBillNumber}</span></>}
            </p>
          </div>
          <button
            type="button"
            onClick={cancelEditingMode}
            className="inline-flex items-center gap-1 rounded-lg border border-rose-300 bg-[var(--ui-surface)] px-2.5 py-1 text-xs font-semibold text-rose-600 hover:bg-rose-50 transition"
          >
            <X size={13} /> Cancel Editing
          </button>
        </div>
      )}

      {/* Main 2-Column POS Layout: Left Workspace (Search Dropdown + Billing Table + Small Payment Pills) | Right Rail (Customer + Bill Summary) */}
      <div className="flex-1 min-h-0 grid gap-3.5 lg:grid-cols-[1fr_340px] xl:grid-cols-[1fr_360px]">
        {/* ── Left Billing Workspace ── */}
        <div className="min-w-0 min-h-0 flex flex-col gap-3 h-full">
          {/* Search / Barcode Input + Click-to-Open Catalog Dropdown */}
          <div ref={catalogContainerRef} className="relative shrink-0">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 min-w-[220px]">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--ui-muted)]" />
                <input
                  ref={searchInputRef}
                  onFocus={() => setShowCatalogDropdown(true)}
                  onClick={() => setShowCatalogDropdown(true)}
                  onKeyDown={(event) => {
                    if (event.key !== "Enter" || event.ctrlKey || event.metaKey) return;
                    event.preventDefault();
                    const code = event.currentTarget.value.trim();
                    const product = catalog.find((item) => item.type === "product" && item.barcode === code);
                    if (product) {
                      addToCart(product);
                      setSearchQuery("");
                      setShowCatalogDropdown(false);
                    } else if (code && filteredCatalog.length === 1) {
                      addToCart(filteredCatalog[0]);
                      setSearchQuery("");
                      setShowCatalogDropdown(false);
                    } else if (code) {
                      toast.error("No active product with this barcode at the selected outlet.");
                    }
                  }}
                  type="text"
                  placeholder="Search by item name, service, package or scan barcode (F2)"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    if (!showCatalogDropdown) setShowCatalogDropdown(true);
                  }}
                  className="w-full rounded-xl border border-[var(--ui-border)] bg-[var(--ui-surface)] py-2.5 pl-9 pr-16 text-sm text-[var(--ui-text)] placeholder:text-[var(--ui-muted)] shadow-xs focus:border-[var(--ui-accent)] focus:outline-none"
                />
                <div className="absolute right-2.5 top-1/2 -translate-y-1/2 flex items-center gap-1">
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery("");
                        searchInputRef.current?.focus();
                      }}
                      className="rounded p-0.5 text-[var(--ui-muted)] hover:text-[var(--ui-text)]"
                      title="Clear search"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                  <kbd className="pointer-events-none rounded border border-[var(--ui-border)] bg-[var(--ui-surface-2)] px-1.5 py-0.5 text-[10px] font-mono font-semibold text-[var(--ui-muted)]">
                    F2
                  </kbd>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  setShowCatalogDropdown((prev) => !prev);
                  if (!showCatalogDropdown) searchInputRef.current?.focus();
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--ui-accent)] px-3.5 py-2.5 text-xs font-semibold text-white shadow-xs hover:opacity-90 transition shrink-0"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{showCatalogDropdown ? "Hide Items" : "Add Item"}</span>
              </button>
            </div>

            {/* Floating Dropdown Catalog — only visible when search bar / Add Item is clicked */}
            {showCatalogDropdown && (
              <div className="absolute left-0 right-0 top-full z-40 mt-1.5 overflow-hidden rounded-xl border border-[var(--ui-border)] bg-[var(--ui-surface)] shadow-2xl">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--ui-border)] bg-[var(--ui-surface-2)] px-3 py-2">
                  <div className="flex flex-wrap gap-1">
                    {["All", "Service", "Package", "Product"].map((category) => (
                      <button
                        key={category}
                        type="button"
                        onClick={() => setActiveCategory(category)}
                        className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                          activeCategory === category
                            ? "bg-[var(--ui-accent)] text-white"
                            : "bg-[var(--ui-surface)] text-[var(--ui-muted)] border border-[var(--ui-border)] hover:text-[var(--ui-text)]"
                        }`}
                      >
                        {category}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-2 text-xs text-[var(--ui-muted)]">
                    <span>{filteredCatalog.length} items</span>
                    <button
                      type="button"
                      onClick={() => setShowCatalogDropdown(false)}
                      className="rounded px-1.5 py-0.5 text-xs font-semibold hover:bg-[var(--ui-surface)] hover:text-[var(--ui-text)]"
                    >
                      Esc ✕
                    </button>
                  </div>
                </div>

                {filteredCatalog.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-8 text-center">
                    <ShoppingCart className="h-7 w-7 text-[var(--ui-muted)] opacity-50" />
                    <p className="mt-2 text-xs font-medium text-[var(--ui-muted)]">
                      {searchQuery ? `No results for "${searchQuery}"` : "No items in this category"}
                    </p>
                  </div>
                ) : (
                  <div className="max-h-[360px] overflow-y-auto divide-y divide-[var(--ui-border)] custom-scrollbar">
                    {filteredCatalog.map((item) => {
                      const inCartLine = cart.find((line) => {
                        if (line.type !== item.type || String(line.id) !== String(item.id)) return false;
                        if (item.type === "product") {
                          return line.unit === "pack" && (line.barcode || null) === (item.barcode || null);
                        }
                        return true;
                      });
                      const currentStock =
                        selectedOutlet && stockByProductId[String(item.id)] !== undefined
                          ? stockByProductId[String(item.id)]
                          : item.stock;

                      return (
                        <div
                          key={`${item.type}-${item.id}`}
                          onClick={() => addToCart(item)}
                          className={`flex items-center justify-between gap-3 px-3.5 py-2.5 cursor-pointer transition ${
                            inCartLine
                              ? "bg-[var(--ui-accent-soft)]/50 hover:bg-[var(--ui-accent-soft)]"
                              : "hover:bg-[var(--ui-surface-2)]"
                          }`}
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                                  item.type === "service"
                                    ? "bg-indigo-500/10 text-indigo-600 dark:text-indigo-400"
                                    : item.type === "package"
                                      ? "bg-amber-500/10 text-amber-700 dark:text-amber-400"
                                      : "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                                }`}
                              >
                                {item.type}
                              </span>
                              <span className="text-xs font-bold text-[var(--ui-text)] truncate">
                                {item.name}
                              </span>
                              {item.measureLabel && (
                                <span className="text-xs text-[var(--ui-muted)]">({item.measureLabel})</span>
                              )}
                              {item.type === "package" && item.offerLabel && (
                                <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-300">
                                  {item.offerLabel}
                                </span>
                              )}
                            </div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-[var(--ui-muted)]">
                              <span className="font-semibold text-[var(--ui-text)] tabular-nums">
                                {formatCurrency(item.price)}
                              </span>
                              {item.totalOriginalPrice > item.price && (
                                <span className="line-through tabular-nums">{formatCurrency(item.totalOriginalPrice)}</span>
                              )}
                              <span>·</span>
                              {item.type === "service" ? (
                                <span>{item.duration} min</span>
                              ) : item.type === "package" ? (
                                <span>{item.serviceCount} items · {item.duration} min</span>
                              ) : (
                                <span className={currentStock <= 0 ? "text-rose-500 font-semibold" : ""}>
                                  {formatStock(currentStock, item)} in stock
                                </span>
                              )}
                              {item.barcode && <span className="font-mono text-[11px]">· {item.barcode}</span>}
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                            {inCartLine ? (
                              <div className="flex items-center rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface)]">
                                <button
                                  type="button"
                                  onClick={() => adjustQuantity(inCartLine.lineId, -1)}
                                  disabled={inCartLine.quantity <= (inCartLine.type === "product" ? 0.001 : 1)}
                                  className="px-2 py-1 text-xs font-bold text-[var(--ui-text)] hover:bg-[var(--ui-surface-2)] disabled:opacity-40"
                                >
                                  <Minus className="h-3 w-3" />
                                </button>
                                <span className="min-w-[26px] text-center text-xs font-bold tabular-nums text-[var(--ui-text)]">
                                  {inCartLine.quantity}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => adjustQuantity(inCartLine.lineId, 1)}
                                  className="px-2 py-1 text-xs font-bold text-[var(--ui-text)] hover:bg-[var(--ui-surface-2)]"
                                >
                                  <Plus className="h-3 w-3" />
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => addToCart(item)}
                                className="inline-flex items-center gap-1 rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface)] px-2.5 py-1 text-xs font-semibold text-[var(--ui-text)] hover:border-[var(--ui-accent)] hover:text-[var(--ui-accent)] transition"
                              >
                                <Plus className="h-3 w-3" /> Add
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* ── Billing Line-Item Table ── */}

          <div className="flex-1 min-h-0 flex flex-col overflow-hidden rounded-xl border border-[var(--ui-border)] bg-[var(--ui-surface)] shadow-xs">
            {/* Table Header */}
            <div className="shrink-0 hidden md:grid grid-cols-[28px_minmax(0,1.5fr)_88px_138px_minmax(0,1.1fr)_92px_32px] items-center gap-2 border-b border-[var(--ui-border)] bg-[var(--ui-surface-2)] px-3 py-2 text-[11px] font-bold uppercase tracking-wider text-[var(--ui-muted)]">
              <span>#</span>
              <span>Item</span>
              <span>Price</span>
              <span className="text-center">Qty</span>
              <span>Talent / Details</span>
              <span className="text-right">Amount</span>
              <span />
            </div>

            {cart.length ? (
              <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-[var(--ui-border)] custom-scrollbar">
                {cart.map((line, index) => {
                  const isExpanded = expandedLineId === line.lineId;
                  const talentNames = getTalentNames(getTalentEffort(line, staffMembers).map(({ staffId }) => staffId), staffMembers);
                  const hasExtras =
                    line.type === "service" ||
                    line.type === "package" ||
                    line.staffIds?.length > 0 ||
                    line.staffAssigned ||
                    line.staffEffort?.length > 0;
                  const enabledServiceCount = line.type === "package" ? (line.serviceItems || []).filter((s) => s.enabled).length : 0;
                  const linkageCount = line.type === "service" ? (line.productLinkages || []).length : 0;

                  return (
                    <div key={line.lineId} className="bg-[var(--ui-surface)]">
                      {/* Compact Single-Row Cart Item */}
                      <div className="grid grid-cols-1 md:grid-cols-[28px_minmax(0,1.5fr)_88px_138px_minmax(0,1.1fr)_92px_32px] items-center gap-2 px-3 py-2">
                        <span className="hidden md:inline text-xs font-semibold text-[var(--ui-muted)] tabular-nums">
                          {index + 1}
                        </span>

                        {/* Item Name & Type */}
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs font-bold text-[var(--ui-text)] truncate">{line.name}</span>
                            <span className="rounded bg-[var(--ui-surface-2)] px-1.5 py-0.5 text-[10px] font-semibold uppercase text-[var(--ui-muted)] shrink-0">
                              {line.type}
                            </span>
                          </div>
                          {line.barcode && (
                            <p className="font-mono text-[11px] text-[var(--ui-muted)] truncate">{line.barcode}</p>
                          )}
                        </div>

                        {/* Price Input */}
                        <div className="flex items-center gap-1.5 md:block">
                          <span className="text-xs text-[var(--ui-muted)] md:hidden">Price:</span>
                          <input
                            type="number"
                            min="0"
                            className="w-20 rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface-2)] px-2 py-1 text-xs font-semibold tabular-nums text-[var(--ui-text)] focus:border-[var(--ui-accent)] focus:outline-none"
                            value={getLinePrice(line)}
                            onChange={(e) => updateLinePrice(line.lineId, e.target.value)}
                          />
                        </div>

                        {/* Qty Stepper + Optional Product Unit */}
                        <div className="flex flex-wrap items-center gap-1 md:justify-center">
                          <div className="flex items-center rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface-2)]">
                            <button
                              type="button"
                              onClick={() => adjustQuantity(line.lineId, -1)}
                              className="flex h-6 w-6 items-center justify-center text-[var(--ui-text)] hover:bg-[var(--ui-surface)] disabled:opacity-40"
                              disabled={line.quantity <= (line.type === "product" ? 0.001 : 1)}
                            >
                              <Minus className="h-3 w-3" />
                            </button>
                            {line.type === "product" ? (
                              <input
                                type="number"
                                min="0.001"
                                step="any"
                                value={line.quantity}
                                onChange={(e) => updateLine(line.lineId, "quantity", parseFloat(e.target.value) || 0)}
                                className="w-11 bg-transparent text-center text-xs font-bold tabular-nums text-[var(--ui-text)] focus:outline-none"
                              />
                            ) : (
                              <span className="min-w-[26px] text-center text-xs font-bold tabular-nums text-[var(--ui-text)]">
                                {line.quantity}
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() => adjustQuantity(line.lineId, 1)}
                              className="flex h-6 w-6 items-center justify-center text-[var(--ui-text)] hover:bg-[var(--ui-surface)]"
                            >
                              <Plus className="h-3 w-3" />
                            </button>
                          </div>

                          {line.type === "product" && line.unitMaster && (
                            <select
                              className="rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface-2)] px-1.5 py-1 text-[11px] font-medium text-[var(--ui-text)] focus:outline-none"
                              value={line.unit || "primary"}
                              onChange={(e) => {
                                const newUnit = e.target.value;
                                const ratio = Number(line.unitMaster.conversionRatio || 1);
                                const pack = Number(line.productMeasure || 1) / (line.productMeasureUnit === "secondary" ? ratio : 1);
                                const factor = (unit) => unit === "pack" ? pack : unit === "secondary" ? 1 / ratio : 1;
                                const multiplier = factor(line.unit || "primary") / factor(newUnit);
                                setCart((current) => current.map((l) => l.lineId === line.lineId ? {
                                  ...l, unit: newUnit, quantity: Number((l.quantity * multiplier).toFixed(4)),
                                  price: l.price / multiplier,
                                  customPrice: l.customPrice == null ? null : Number(l.customPrice) / multiplier,
                                } : l));
                              }}
                            >
                              <option value="pack">Item / pack</option>
                              {getAvailableUnits(line.unitMaster).map((opt) => (
                                <option key={opt.value} value={opt.value}>{opt.label}</option>
                              ))}
                            </select>
                          )}
                        </div>

                        {/* Talent / Stock / Package Summary Toggle */}
                        <div className="min-w-0">
                          {hasExtras ? (
                            <button
                              type="button"
                              onClick={() => setExpandedLineId(isExpanded ? null : line.lineId)}
                              className={`inline-flex max-w-full items-center gap-1 rounded-lg border px-2 py-1 text-xs font-medium transition ${
                                isExpanded
                                  ? "border-[var(--ui-accent)] bg-[var(--ui-accent-soft)] text-[var(--ui-accent)]"
                                  : "border-[var(--ui-border)] bg-[var(--ui-surface-2)] text-[var(--ui-text)] hover:border-[var(--ui-accent)]"
                              }`}
                            >
                              <span className="truncate">
                                {line.type === "package"
                                  ? `${enabledServiceCount} svc`
                                  : talentNames.length > 0
                                    ? talentNames.join(", ")
                                    : "Assign talent"}
                                {linkageCount > 0 ? ` · ${linkageCount} stock` : ""}
                              </span>
                              {isExpanded ? <ChevronUp className="h-3 w-3 shrink-0" /> : <ChevronDown className="h-3 w-3 shrink-0" />}
                            </button>
                          ) : (
                            <span className="text-xs text-[var(--ui-muted)]">—</span>
                          )}
                        </div>

                        {/* Line Amount */}
                        <div className="text-right text-xs font-bold tabular-nums text-[var(--ui-text)]">
                          {formatCurrency(getLinePrice(line) * line.quantity)}
                        </div>

                        {/* Delete */}
                        <button
                          type="button"
                          onClick={() => removeLine(line.lineId)}
                          className="flex h-7 w-7 items-center justify-center rounded-lg text-[var(--ui-muted)] hover:bg-rose-500/10 hover:text-rose-500 transition justify-self-end"
                          title="Remove item"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      {/* Expandable Drawer for Talent / Product Consumption / Package Services */}
                      {isExpanded && hasExtras && (
                        <div className="border-t border-[var(--ui-border)] bg-[var(--ui-surface-2)] px-4 py-3 space-y-2.5">
                          {(line.type === "service" || line.staffIds?.length > 0 || line.staffAssigned || line.staffEffort?.length > 0) && (
                            <TalentPicker
                              staff={staffMembers}
                              value={getTalentEffort(line, staffMembers)}
                              onChange={(effort) => updateLine(line.lineId, "staffEffort", effort)}
                              label={`Assign talents for ${line.name}`}
                            />
                          )}

                          {line.type === "service" && line.productLinkages && line.productLinkages.length > 0 && (
                            <div className="space-y-1.5 rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface)] p-2.5">
                              <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--ui-muted)]">Product Consumption</p>
                              {line.productLinkages.map((link) => {
                                const finalQty = Math.max(0, Number(link.currentQty) || 0);
                                const um = link.unitMaster;
                                const unitOptions = um ? getAvailableUnits(um) : [];
                                const showConversion = um && link.currentUnit === 'secondary' && finalQty > 0;
                                const baseEquiv = showConversion
                                  ? convertToBase(finalQty, um.conversionRatio, 'secondary')
                                  : null;

                                return (
                                  <div key={link.inventoryId} className="space-y-1">
                                    <div className="flex items-center justify-between gap-2">
                                      <span className="text-xs text-[var(--ui-text)] truncate flex-1">
                                        {productNameById[link.inventoryId] || link.inventoryId}
                                      </span>
                                      <div className="flex items-center gap-1.5">
                                        <button
                                          type="button"
                                          onClick={() => updateProductLinkageQty(line.lineId, link.inventoryId, -1)}
                                          className="flex h-5 w-5 items-center justify-center rounded border border-[var(--ui-border)] bg-[var(--ui-surface-2)] text-[var(--ui-text)]"
                                          disabled={finalQty <= 0}
                                        >
                                          <Minus className="h-2.5 w-2.5" />
                                        </button>
                                        <input
                                          type="number"
                                          min="0"
                                          step="any"
                                          value={finalQty}
                                          onChange={(e) => updateProductLinkageField(line.lineId, link.inventoryId, 'currentQty', Number(e.target.value) || 0)}
                                          className="w-16 rounded border border-[var(--ui-border)] bg-[var(--ui-surface)] px-1 py-0.5 text-center text-xs font-semibold text-[var(--ui-text)] focus:outline-none"
                                        />
                                        <button
                                          type="button"
                                          onClick={() => updateProductLinkageQty(line.lineId, link.inventoryId, 1)}
                                          className="flex h-5 w-5 items-center justify-center rounded border border-[var(--ui-border)] bg-[var(--ui-surface-2)] text-[var(--ui-text)]"
                                        >
                                          <Plus className="h-2.5 w-2.5" />
                                        </button>
                                        {unitOptions.length > 0 && (
                                          <select
                                            className="rounded border border-[var(--ui-border)] bg-[var(--ui-surface)] px-1.5 py-0.5 text-xs font-medium text-[var(--ui-text)]"
                                            value={link.currentUnit || 'primary'}
                                            onChange={(e) => updateProductLinkageField(line.lineId, link.inventoryId, 'currentUnit', e.target.value)}
                                          >
                                            {unitOptions.map((opt) => (
                                              <option key={opt.value} value={opt.value}>{opt.label}</option>
                                            ))}
                                          </select>
                                        )}
                                      </div>
                                    </div>
                                    {showConversion && baseEquiv !== null && (
                                      <div className="flex items-center gap-1 text-[11px] text-[var(--ui-muted)] pl-1">
                                        <ArrowLeftRight className="h-2.5 w-2.5" />
                                        <span>= {baseEquiv.toFixed(4).replace(/\.?0+$/, '')} {um.primaryAbbr}</span>
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          )}

                          {line.type === "package" && line.serviceItems?.length > 0 && (
                            <div className="space-y-2 rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface)] p-2.5">
                              <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--ui-muted)]">Included Services</p>
                              {line.serviceItems.map((svc) => (
                                <div key={svc.serviceId} className={`rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface-2)] p-2 transition-opacity ${svc.enabled ? "opacity-100" : "opacity-50"}`}>
                                  <div className="flex items-center gap-2">
                                    <button
                                      type="button"
                                      onClick={() => togglePackageService(line.lineId, svc.serviceId)}
                                      className={`relative inline-flex h-4 w-7 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${svc.enabled ? "bg-[var(--ui-accent)]" : "bg-slate-400"}`}
                                    >
                                      <span className={`inline-block h-3 w-3 transform rounded-full bg-white shadow transition-transform ${svc.enabled ? "translate-x-3" : "translate-x-0"}`} />
                                    </button>
                                    <span className="flex-1 text-xs font-bold text-[var(--ui-text)] truncate">
                                      {svc.serviceName}
                                      {svc.sessions > 1 && <span className="ml-1 text-[11px] text-[var(--ui-muted)] font-normal">×{svc.sessions}</span>}
                                    </span>
                                  </div>

                                  {svc.enabled && (
                                    <div className="mt-2">
                                      <TalentPicker
                                        staff={staffMembers}
                                        value={getTalentEffort(svc, staffMembers)}
                                        onChange={(effort) => updatePackageServiceField(line.lineId, svc.serviceId, "staffEffort", effort)}
                                        label={`Assign talents for ${svc.serviceName}`}
                                      />
                                    </div>
                                  )}

                                  {svc.enabled && svc.productLinkages?.length > 0 && (
                                    <div className="mt-2 space-y-1.5 rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface)] p-2">
                                      <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--ui-muted)]">Product Consumption</p>
                                      {svc.productLinkages.map((link) => {
                                        const finalQty = Math.max(0, Number(link.currentQty) || 0);
                                        const um = link.unitMaster;
                                        const unitOptions = um ? getAvailableUnits(um) : [];
                                        const showConv = um && link.currentUnit === "secondary" && finalQty > 0;
                                        const baseEquiv = showConv ? convertToBase(finalQty, um.conversionRatio, "secondary") : null;
                                        return (
                                          <div key={link.inventoryId} className={`space-y-0.5 transition-opacity ${link.enabled ? "opacity-100" : "opacity-40"}`}>
                                            <div className="flex items-center gap-1.5">
                                              <button
                                                type="button"
                                                onClick={() => togglePackageServiceProduct(line.lineId, svc.serviceId, link.inventoryId)}
                                                className={`relative inline-flex h-3.5 w-6 shrink-0 rounded-full border-2 border-transparent transition-colors ${link.enabled ? "bg-emerald-500" : "bg-slate-400"}`}
                                              >
                                                <span className={`inline-block h-2.5 w-2.5 transform rounded-full bg-white shadow transition-transform ${link.enabled ? "translate-x-2.5" : "translate-x-0"}`} />
                                              </button>
                                              <span className="flex-1 text-xs text-[var(--ui-text)] truncate">
                                                {productNameById[link.inventoryId] || link.inventoryId}
                                              </span>
                                              {link.enabled && (
                                                <div className="flex items-center gap-1">
                                                  <button
                                                    type="button"
                                                    onClick={() => updatePackageServiceProductQty(line.lineId, svc.serviceId, link.inventoryId, -1)}
                                                    disabled={finalQty <= 0}
                                                    className="flex h-5 w-5 items-center justify-center rounded border border-[var(--ui-border)] bg-[var(--ui-surface-2)] text-[var(--ui-text)]"
                                                  >
                                                    <Minus className="h-2.5 w-2.5" />
                                                  </button>
                                                  <input
                                                    type="number"
                                                    min="0"
                                                    step="any"
                                                    value={finalQty}
                                                    onChange={(e) => updatePackageServiceProductField(line.lineId, svc.serviceId, link.inventoryId, "currentQty", Number(e.target.value) || 0)}
                                                    className="w-14 rounded border border-[var(--ui-border)] bg-[var(--ui-surface)] px-1 py-0.5 text-center text-xs font-semibold text-[var(--ui-text)] focus:outline-none"
                                                  />
                                                  <button
                                                    type="button"
                                                    onClick={() => updatePackageServiceProductQty(line.lineId, svc.serviceId, link.inventoryId, 1)}
                                                    className="flex h-5 w-5 items-center justify-center rounded border border-[var(--ui-border)] bg-[var(--ui-surface-2)] text-[var(--ui-text)]"
                                                  >
                                                    <Plus className="h-2.5 w-2.5" />
                                                  </button>
                                                  {unitOptions.length > 0 && (
                                                    <select
                                                      className="rounded border border-[var(--ui-border)] bg-[var(--ui-surface)] px-1 py-0.5 text-xs font-medium text-[var(--ui-text)]"
                                                      value={link.currentUnit || "primary"}
                                                      onChange={(e) => updatePackageServiceProductField(line.lineId, svc.serviceId, link.inventoryId, "currentUnit", e.target.value)}
                                                    >
                                                      {unitOptions.map((opt) => (
                                                        <option key={opt.value} value={opt.value}>{opt.label}</option>
                                                      ))}
                                                    </select>
                                                  )}
                                                </div>
                                              )}
                                            </div>
                                            {showConv && baseEquiv !== null && (
                                              <div className="flex items-center gap-1 text-[11px] text-[var(--ui-muted)] pl-6">
                                                <ArrowLeftRight className="h-2.5 w-2.5" />
                                                <span>= {baseEquiv.toFixed(4).replace(/\.?0+$/, "")} {um.primaryAbbr}</span>
                                              </div>
                                            )}
                                          </div>
                                        );
                                      })}
                                    </div>
                                  )}
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="flex-1 min-h-0 flex flex-col items-center justify-center py-8 text-center px-4">
                <ShoppingCart className="h-8 w-8 text-[var(--ui-muted)] opacity-40" />
                <p className="mt-2.5 text-sm font-semibold text-[var(--ui-text)]">
                  Add items by clicking the search bar above or scanning a barcode
                </p>
                <p className="mt-1 text-xs text-[var(--ui-muted)]">
                  Catalog items appear in a dropdown when you click the search field
                </p>
                <button
                  type="button"
                  onClick={() => {
                    searchInputRef.current?.focus();
                    setShowCatalogDropdown(true);
                  }}
                  className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface-2)] px-3 py-1.5 text-xs font-semibold text-[var(--ui-text)] hover:border-[var(--ui-accent)] transition"
                >
                  <Search className="h-3.5 w-3.5" /> Browse Items (F2)
                </button>
              </div>
            )}

            {/* Table Footer Strip */}
            <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--ui-border)] bg-[var(--ui-surface-2)] px-3 py-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-lg bg-[var(--ui-accent)] px-2.5 py-1 text-xs font-bold text-white tabular-nums">
                  Total Qty {Number(totalCartQty.toFixed(3))}
                </span>
                <span className="rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface)] px-2.5 py-1 text-xs font-semibold text-[var(--ui-text)] tabular-nums">
                  Items {cart.length}
                </span>
                {cart.length > 0 && (
                  <button
                    type="button"
                    onClick={clearCart}
                    className="inline-flex items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-500/20 transition"
                  >
                    <Trash2 className="h-3 w-3" /> Clear All
                  </button>
                )}
              </div>
              <div className="hidden xl:flex items-center gap-3 text-[11px] text-[var(--ui-muted)]">
                <span><kbd className="font-mono font-semibold">F2</kbd> Search</span>
                <span><kbd className="font-mono font-semibold">F4</kbd> Cash</span>
                <span><kbd className="font-mono font-semibold">F8</kbd> Card</span>
                <span><kbd className="font-mono font-semibold">F9</kbd> UPI</span>
                <span><kbd className="font-mono font-semibold">Ctrl+↵</kbd> Complete</span>
              </div>
            </div>
          </div>

          {/* Small Compact Payment Methods Strip */}
          <div className="rounded-xl border border-[var(--ui-border)] bg-[var(--ui-surface)] p-3 space-y-2.5 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs font-bold text-[var(--ui-muted)] mr-1">Payment:</span>
                {paymentMethods.map((method) => {
                  const hotkeys = { Cash: "F4", Card: "F8", UPI: "F9", "Store Credit": "F11", Split: "F10" };
                  const isSelected = paymentMethod === method;
                  return (
                    <button
                      key={method}
                      type="button"
                      className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                        isSelected
                          ? "bg-[var(--ui-accent)] text-white shadow-xs"
                          : "border border-[var(--ui-border)] bg-[var(--ui-surface-2)] text-[var(--ui-text)] hover:border-[var(--ui-accent)]"
                      }`}
                      onClick={() => {
                        if (isSelected) {
                          clearPayment();
                        } else {
                          setPaymentMethod(method);
                          syncPaymentDetailsWithMethod(method);
                          if (method === "Cash" || method === "Store Credit") {
                            setSelectedBankId("");
                          }
                        }
                      }}
                    >
                      <span>{method}</span>
                      <span className={`text-[10px] font-mono ${isSelected ? "text-white/80" : "text-[var(--ui-muted)]"}`}>
                        {hotkeys[method]}
                      </span>
                    </button>
                  );
                })}
              </div>

              {paymentMethod || paymentDetails.length > 0 ? (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={addPaymentDetail}
                    className="text-xs font-semibold text-[var(--ui-accent)] hover:underline"
                  >
                    + Add Method
                  </button>
                  <button
                    type="button"
                    onClick={clearPayment}
                    className="text-xs font-semibold text-rose-500 hover:underline"
                  >
                    Clear
                  </button>
                </div>
              ) : (
                <span className="text-xs font-medium text-amber-600 dark:text-amber-400">
                  Unpaid / Pay Later
                </span>
              )}
            </div>
          </div>
        </div>

        {/* ── Right Rail: Customer CRM + Bill Summary ── */}
        <div className="min-w-0 min-h-0 flex flex-col gap-3 h-full">
          {/* Customer Lookup Card */}
          <div className="shrink-0 rounded-xl border border-[var(--ui-border)] bg-[var(--ui-surface)] p-3 space-y-2.5 shadow-xs">
            <div className="relative space-y-2">
              <div className="grid grid-cols-2 gap-2">
                <input
                  className="w-full rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface-2)] px-2.5 py-1.5 text-xs text-[var(--ui-text)] placeholder:text-[var(--ui-muted)] focus:border-[var(--ui-accent)] focus:outline-none"
                  placeholder="Search customer (CRM)..."
                  value={customer.name}
                  onChange={(event) => handleCustomerFieldChange("name", event.target.value)}
                  onFocus={() => {
                    if (customer.name && customerSuggestions.length > 0) setShowCustomerDropdown(true);
                  }}
                />
                <input
                  className="w-full rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface-2)] px-2.5 py-1.5 text-xs text-[var(--ui-text)] placeholder:text-[var(--ui-muted)] focus:border-[var(--ui-accent)] focus:outline-none"
                  placeholder="Contact number"
                  value={customer.phone}
                  onChange={(event) => handleCustomerFieldChange("phone", event.target.value)}
                />
              </div>

              {selectedCrmCustomer && (
                <div className="space-y-2 rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface-2)] p-2.5 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-1.5 font-semibold text-[var(--ui-text)]">
                        <User className="h-3.5 w-3.5 text-[var(--ui-accent)] shrink-0" />
                        <span className="truncate">{selectedCrmCustomer.name}</span>
                        <span className="text-[var(--ui-muted)]">({selectedCrmCustomer.loyalty_points || 0} pts)</span>
                        {selectedCrmCustomer.loyaltyTier && (
                          <span
                            className="rounded px-1.5 py-0.5 text-[10px] font-bold text-white"
                            style={{ backgroundColor: selectedCrmCustomer.loyaltyTier.badge_color || "#b45309" }}
                          >
                            {selectedCrmCustomer.loyaltyTier.name}
                          </span>
                        )}
                      </div>
                      {Number(selectedCrmCustomer.credit_balance || 0) > 0 ? (
                        <p className="text-[11px] font-semibold text-emerald-600">
                          Store Credit: +RM {Number(selectedCrmCustomer.credit_balance).toLocaleString("en-MY", { minimumFractionDigits: 2 })}
                        </p>
                      ) : Number(selectedCrmCustomer.credit_balance || 0) < 0 ? (
                        <p className="text-[11px] font-semibold text-rose-500">
                          Outstanding Due: -RM {Math.abs(Number(selectedCrmCustomer.credit_balance)).toLocaleString("en-MY", { minimumFractionDigits: 2 })}
                        </p>
                      ) : (
                        <p className="text-[11px] text-[var(--ui-muted)]">Store Credit: RM 0.00</p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={resetCustomerFields}
                      className="text-[var(--ui-muted)] hover:text-rose-500 shrink-0"
                      title="Clear customer selection"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  {(selectedCrmCustomer.loyalty_points || 0) > 0 && loyaltySettings && (
                    <div className="flex items-center gap-2 pt-1.5 border-t border-[var(--ui-border)]">
                      <span className="text-[11px] font-semibold text-amber-700 dark:text-amber-400 shrink-0">Redeem Pts:</span>
                      <input
                        type="number"
                        min="0"
                        max={selectedCrmCustomer.loyalty_points || 0}
                        value={pointsToRedeem || ''}
                        onChange={(e) => {
                          const val = Math.min(
                            Math.max(0, parseInt(e.target.value, 10) || 0),
                            selectedCrmCustomer.loyalty_points || 0
                          );
                          setPointsToRedeem(val);
                        }}
                        placeholder={`Max ${selectedCrmCustomer.loyalty_points}`}
                        className="w-20 rounded border border-[var(--ui-border)] bg-[var(--ui-surface)] px-2 py-0.5 text-xs font-semibold text-[var(--ui-text)] focus:outline-none"
                      />
                      {pointsToRedeem > 0 && (
                        <span className="text-[11px] font-semibold text-emerald-600">
                          (-{formatCurrency(pointsDiscount)})
                        </span>
                      )}
                    </div>
                  )}
                </div>
              )}

              {showCustomerDropdown && customerSuggestions.length > 0 && (
                <div className="absolute left-0 right-0 top-full mt-1 z-30 rounded-xl border border-[var(--ui-border)] bg-[var(--ui-surface)] shadow-xl overflow-hidden max-h-48 overflow-y-auto">
                  <div className="border-b border-[var(--ui-border)] bg-[var(--ui-surface-2)] px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-wider text-[var(--ui-muted)]">
                    Matching CRM Clients ({customerSuggestions.length})
                  </div>
                  {customerSuggestions.map((c) => (
                    <div
                      key={c.id}
                      onClick={() => selectCrmCustomer(c)}
                      className="flex items-center justify-between border-b border-[var(--ui-border)] px-2.5 py-2 last:border-0 hover:bg-[var(--ui-surface-2)] cursor-pointer transition-colors"
                    >
                      <div>
                        <p className="text-xs font-bold text-[var(--ui-text)]">{c.name}</p>
                        <p className="text-[11px] text-[var(--ui-muted)]">{c.phone} {c.email ? `· ${c.email}` : ''}</p>
                      </div>
                      <div className="flex flex-col items-end gap-0.5 shrink-0">
                        <span className="rounded bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-400">
                          {c.loyalty_points || 0} pts
                        </span>
                        {Number(c.credit_balance || 0) > 0 ? (
                          <span className="text-[10px] font-semibold text-emerald-600">
                            +RM {Number(c.credit_balance).toLocaleString("en-MY")}
                          </span>
                        ) : Number(c.credit_balance || 0) < 0 ? (
                          <span className="text-[10px] font-semibold text-rose-500">
                            -RM {Math.abs(Number(c.credit_balance)).toLocaleString("en-MY")}
                          </span>
                        ) : null}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {selectedCrmCustomer && (
              <CustomerLastOrder
                key={`${selectedCrmCustomer.id}:${selectedOutlet}`}
                customerId={selectedCrmCustomer.id}
                outletId={selectedOutlet}
              />
            )}
          </div>

          {/* Bill Summary & Checkout Card */}
          <div className="flex-1 min-h-0 flex flex-col justify-between rounded-xl border border-[var(--ui-border)] bg-[var(--ui-surface)] p-3.5 gap-3 shadow-xs">
            <div className="flex-1 min-h-0 overflow-y-auto space-y-3 pr-0.5 custom-scrollbar">
              <div className="flex items-center justify-between border-b border-[var(--ui-border)] pb-2">
              <span className="text-xs font-bold uppercase tracking-wider text-[var(--ui-muted)]">Bill Summary</span>
              <button
                type="button"
                onClick={() => setShowBillBreakdown((prev) => !prev)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--ui-accent)] hover:underline"
              >
                <Tag className="h-3 w-3" />
                <span>
                  {appliedCoupon
                    ? `Coupon: ${appliedCoupon.code}`
                    : appliedVoucher
                      ? `Voucher: ${appliedVoucher.code}`
                      : discountAmount > 0
                        ? `Disc: -${formatCurrency(discountAmount)}`
                        : showBillBreakdown
                          ? "Hide Discounts"
                          : "+ Discount / Coupon"}
                </span>
                {showBillBreakdown ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
              </button>
            </div>

            {showBillBreakdown && (
              <div className="space-y-2.5 rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface-2)] p-2.5">
                {customerVouchers.length > 0 && !appliedVoucher && (
                  <div className="rounded-lg border border-amber-400/40 bg-amber-500/10 p-2 space-y-1">
                    <div className="flex items-center gap-1.5 text-[11px] font-bold text-amber-700 dark:text-amber-300">
                      <Gift className="h-3.5 w-3.5" />
                      <span>{customerVouchers.length} active voucher(s)</span>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {customerVouchers.map((cv) => (
                        <button
                          key={cv.id}
                          type="button"
                          onClick={() => handleApplyVoucher(cv.code)}
                          className="inline-flex items-center gap-1 rounded border border-amber-400/50 bg-[var(--ui-surface)] px-2 py-0.5 text-[11px] font-bold text-[var(--ui-text)] hover:border-amber-500"
                        >
                          <span>{cv.code}</span>
                          <span className="text-emerald-600">(RM {Number(cv.balance_value || cv.initial_value).toFixed(0)})</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    placeholder="Voucher Code (VCH-...)"
                    value={voucherCodeInput}
                    onChange={(e) => setVoucherCodeInput(e.target.value.toUpperCase())}
                    disabled={Boolean(appliedVoucher)}
                    className="flex-1 min-w-0 rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface)] px-2.5 py-1 text-xs font-mono font-bold uppercase text-[var(--ui-text)] focus:outline-none disabled:opacity-60"
                  />
                  {appliedVoucher ? (
                    <button
                      type="button"
                      onClick={handleRemoveVoucher}
                      className="rounded-lg bg-rose-500/10 px-2.5 py-1 text-xs font-semibold text-rose-600 hover:bg-rose-500/20"
                    >
                      Remove
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleApplyVoucher()}
                      disabled={voucherLoading || !voucherCodeInput.trim()}
                      className="rounded-lg bg-amber-500 px-2.5 py-1 text-xs font-semibold text-white hover:bg-amber-600 disabled:opacity-50"
                    >
                      {voucherLoading ? "..." : "Apply"}
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    placeholder="Coupon Code"
                    value={couponCodeInput}
                    onChange={(e) => setCouponCodeInput(e.target.value.toUpperCase())}
                    maxLength={50}
                    aria-label="Coupon code"
                    disabled={Boolean(appliedCoupon) || couponLoading || Boolean(editingBillId)}
                    className="flex-1 min-w-0 rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface)] px-2.5 py-1 text-xs font-mono font-bold uppercase text-[var(--ui-text)] focus:outline-none disabled:opacity-60"
                  />
                  {appliedCoupon ? (
                    <button
                      type="button"
                      onClick={handleRemoveCoupon}
                      disabled={Boolean(editingBillId)}
                      className="rounded-lg bg-rose-500/10 px-2.5 py-1 text-xs font-semibold text-rose-600 hover:bg-rose-500/20"
                    >
                      Remove
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleApplyCoupon}
                      disabled={couponLoading || !cart.length || Boolean(editingBillId) || !couponCodeInput.trim()}
                      className="rounded-lg bg-[var(--ui-accent)] px-2.5 py-1 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50"
                    >
                      {couponLoading ? "..." : "Apply"}
                    </button>
                  )}
                </div>

                {couponQuotePending && <p role="status" className="text-xs text-[var(--ui-muted)]">Validating coupon…</p>}
                {editingBillId && <p className="text-xs text-[var(--ui-muted)]">Coupon changes on existing invoices are not available.</p>}
                <div className={`flex items-center justify-between gap-2 ${appliedCoupon ? "opacity-40 pointer-events-none" : ""}`}>
                  <span className="text-xs font-semibold text-[var(--ui-muted)]">Manual Disc</span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={Boolean(appliedCoupon) || couponLoading}
                      onClick={() => { setDiscountType("percent"); setDiscountValue(""); }}
                      className={`rounded px-2 py-1 text-xs font-bold transition ${
                        discountType === "percent"
                          ? "bg-[var(--ui-accent)] text-white"
                          : "border border-[var(--ui-border)] bg-[var(--ui-surface)] text-[var(--ui-muted)]"
                      }`}
                    >
                      %
                    </button>
                    <button
                      type="button"
                      disabled={Boolean(appliedCoupon) || couponLoading}
                      onClick={() => { setDiscountType("flat"); setDiscountValue(""); }}
                      className={`rounded px-2 py-1 text-xs font-bold transition ${
                        discountType === "flat"
                          ? "bg-[var(--ui-accent)] text-white"
                          : "border border-[var(--ui-border)] bg-[var(--ui-surface)] text-[var(--ui-muted)]"
                      }`}
                    >
                      RM
                    </button>
                    <input
                      type="number"
                      min="0"
                      max={discountType === "percent" ? 100 : undefined}
                      placeholder={discountType === "percent" ? "0–100" : "Amount"}
                      value={discountValue}
                      disabled={Boolean(appliedCoupon) || couponLoading}
                      onChange={(e) => setDiscountValue(e.target.value)}
                      className="w-20 rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface)] px-2 py-1 text-right text-xs font-semibold text-[var(--ui-text)] focus:outline-none"
                    />
                  </div>
                </div>
              </div>
            )}

            {historicalSubtotalChanged && <p role="alert" className="text-xs text-amber-600">Restore the original subtotal to update this historical coupon invoice.</p>}
            {/* Summary Lines */}
            <div className="space-y-1.5 text-xs">
              <div className="flex items-center justify-between text-[var(--ui-muted)]">
                <span>Subtotal</span>
                <span className="font-semibold tabular-nums text-[var(--ui-text)]">{formatCurrency(subtotal)}</span>
              </div>
              {discountAmount > 0 && (
                <div className="flex items-center justify-between text-emerald-600">
                  <span>Discount {discountType === "percent" ? `(${discountValue}%)` : "(Flat)"}</span>
                  <span className="font-semibold tabular-nums">− {formatCurrency(discountAmount)}</span>
                </div>
              )}
              {voucherDiscountAmount > 0 && (
                <div className="flex items-center justify-between text-amber-600">
                  <span>Voucher ({appliedVoucher?.code})</span>
                  <span className="font-semibold tabular-nums">− {formatCurrency(voucherDiscountAmount)}</span>
                </div>
              )}
              {pointsDiscount > 0 && (
                <div className="flex items-center justify-between text-emerald-600">
                  <span>Points Redeemed</span>
                  <span className="font-semibold tabular-nums">− {formatCurrency(pointsDiscount)}</span>
                </div>
              )}
              <div className="flex items-center justify-between text-[var(--ui-muted)]">
                <span>Tax (8%)</span>
                <span className="font-semibold tabular-nums text-[var(--ui-text)]">{formatCurrency(tax)}</span>
              </div>

              <div className="flex items-center justify-between border-t border-[var(--ui-border)] pt-2 text-base font-bold text-[var(--ui-text)]">
                <span>Total Due</span>
                <span className="text-lg font-extrabold tabular-nums">{formatCurrency(total)}</span>
              </div>
            </div>

            {estimatedAwardedVoucher > 0 && (
              <div className="flex items-center justify-between rounded-lg border border-amber-400/40 bg-amber-500/10 px-2.5 py-1.5 text-xs font-semibold text-amber-800 dark:text-amber-300">
                <span className="flex items-center gap-1.5">
                  <Gift className="h-3.5 w-3.5 text-amber-600 shrink-0" />
                  <span>Next-Visit Reward</span>
                </span>
                <span className="font-bold">+{formatCurrency(estimatedAwardedVoucher)}</span>
              </div>
            )}

            {/* Compact Validation Notices */}
            {cart.length > 0 && paymentMethod && !isSplitCovered && (
              <div className="flex items-center gap-2 rounded-lg bg-amber-500/10 px-2.5 py-2 text-xs font-semibold text-amber-700 dark:text-amber-400">
                <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                <span>Split total ({totalEnteredInBreakdown.toFixed(2)}) must equal {total.toFixed(2)}</span>
              </div>
            )}

            {cart.length > 0 && nonCashNeedsBank && (
              <div className="flex items-center gap-2 rounded-lg bg-amber-500/10 px-2.5 py-2 text-xs font-semibold text-amber-700 dark:text-amber-400">
                <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                <span>Select a bank account for non-cash payment</span>
              </div>
            )}

            {(hasUnconfiguredCommission || hasMissingCommissionTalent || hasUnassignedService) && (
              <div className="flex items-center gap-2 rounded-lg bg-amber-500/10 px-2.5 py-2 text-xs font-semibold text-amber-700 dark:text-amber-400">
                <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                <span>{hasUnconfiguredCommission ? "Configure service commission before checkout" : hasMissingCommissionTalent ? "Assign talent to commissioned services before checkout" : "Talent not assigned — you can still proceed"}</span>
              </div>
            )}

            {stockErrors.length > 0 && (
              <div className={`rounded-lg border p-2.5 text-xs ${
                allowOutOfStockCheckout
                  ? "border-amber-400/40 bg-amber-500/10 text-amber-700 dark:text-amber-300"
                  : "border-rose-400/40 bg-rose-500/10 text-rose-700 dark:text-rose-300"
              }`}>
                <div className="flex items-center gap-1.5 font-bold mb-1">
                  <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                  <span>{allowOutOfStockCheckout ? "Stock Warning (Allowed)" : "Stock Error (Blocked)"}</span>
                </div>
                <div className="space-y-1 max-h-24 overflow-y-auto custom-scrollbar text-[11px]">
                  {stockErrors.map((error, idx) => (
                    <div key={idx}>
                      <span className="font-semibold">{error.itemName}</span>: need {formatStock(error.required, error.product)}, have {formatStock(error.available, error.product)} (short {formatStock(error.shortfall, error.product)})
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Payment Details as Compact Cards (above Complete Billing) */}
            {(paymentMethod || paymentDetails.length > 0) && (
              <div className="space-y-2 border-t border-[var(--ui-border)] pt-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-[var(--ui-muted)]">
                    <CreditCard className="h-3 w-3" /> Payment Details
                  </span>
                  {(() => {
                    const entered = paymentDetails.reduce((s, d) => s + (Number(d.amount) || 0), 0);
                    const balance = total - entered;
                    if (entered === 0) return null;
                    return (
                      <span className={`text-[11px] font-semibold ${
                        balance === 0 ? "text-emerald-600" : balance > 0 ? "text-amber-600" : "text-rose-500"
                      }`}>
                        {balance === 0 ? "Fully covered" : balance > 0 ? `Due ${formatCurrency(balance)}` : `Overpaid ${formatCurrency(Math.abs(balance))}`}
                      </span>
                    );
                  })()}
                </div>

                <div className="space-y-1.5">
                  {paymentDetails.map((detail, idx) => (
                    <div key={idx} className="space-y-1.5 rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface-2)] p-2">
                      <div className="flex items-center gap-1.5">
                        <select
                          value={detail.paymentMode}
                          onChange={(e) => {
                            updatePaymentDetail(idx, "paymentMode", e.target.value);
                            if (e.target.value === "cash") updatePaymentDetail(idx, "bankAccountId", "");
                          }}
                          className="flex-1 min-w-0 rounded-md border border-[var(--ui-border)] bg-[var(--ui-surface)] px-2 py-1 text-xs font-semibold text-[var(--ui-text)] focus:outline-none"
                        >
                          <option value="cash">Cash</option>
                          <option value="card">Card</option>
                          <option value="upi">UPI</option>
                          <option value="store_credit">Store Credit</option>
                          <option value="bank_transfer">Bank Transfer</option>
                          <option value="cheque">Cheque</option>
                        </select>
                        <input
                          type="number"
                          min="0"
                          step="any"
                          placeholder="Amount"
                          value={detail.amount}
                          onChange={(e) => updatePaymentDetail(idx, "amount", e.target.value)}
                          className="w-20 rounded-md border border-[var(--ui-border)] bg-[var(--ui-surface)] px-2 py-1 text-right text-xs font-semibold tabular-nums text-[var(--ui-text)] focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => removePaymentDetail(idx)}
                          className="rounded p-1 text-rose-500 hover:bg-rose-500/10 shrink-0"
                          title="Remove payment row"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      {detail.paymentMode !== "cash" && (
                        <BankSelector
                          value={detail.bankAccountId || ""}
                          onChange={(v) => updatePaymentDetail(idx, "bankAccountId", v)}
                          label=""
                          required={false}
                          placeholder="Select bank account"
                          showDefaultIndicator={true}
                        />
                      )}
                    </div>
                  ))}
                </div>

                {paymentMethod && (
                  <div className="grid grid-cols-2 gap-1.5">
                    <input
                      type="text"
                      value={transactionReference}
                      onChange={(e) => setTransactionReference(e.target.value)}
                      placeholder="Txn ref (optional)"
                      className="rounded-md border border-[var(--ui-border)] bg-[var(--ui-surface-2)] px-2 py-1 text-xs text-[var(--ui-text)] placeholder:text-[var(--ui-muted)] focus:outline-none"
                    />
                    <input
                      type="text"
                      value={paymentNotes}
                      onChange={(e) => setPaymentNotes(e.target.value)}
                      placeholder="Notes (optional)"
                      className="rounded-md border border-[var(--ui-border)] bg-[var(--ui-surface-2)] px-2 py-1 text-xs text-[var(--ui-text)] placeholder:text-[var(--ui-muted)] focus:outline-none"
                    />
                  </div>
                )}
              </div>
            )}
            </div>

            {/* Pinned Bottom Actions: WhatsApp Auto-Send + Complete Billing */}
            <div className="shrink-0 space-y-2.5 border-t border-[var(--ui-border)] pt-2.5">
              <div className="flex items-center justify-between rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface-2)] px-2.5 py-2">
                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={sendWhatsApp}
                    onChange={(e) => requestedEditId ? setEditWhatsApp(e.target.checked) : setAutoSendWhatsAppOnPOS(e.target.checked)}
                    className="h-4 w-4 rounded accent-[var(--ui-accent)]"
                  />
                  <MessageCircle className="h-3.5 w-3.5 text-emerald-600" />
                  <span className="text-xs font-semibold text-[var(--ui-text)]">Send on WhatsApp</span>
                </label>
                <span className="rounded bg-[var(--ui-surface)] border border-[var(--ui-border)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--ui-muted)]">
                  {whatsappProvider === 'baileys' ? 'Baileys' : 'Business API'}
                </span>
              </div>

              <button
                type="button"
                className="w-full flex items-center justify-center gap-2 rounded-xl bg-[var(--ui-accent)] px-4 py-2.5 text-sm font-bold text-white shadow-xs hover:opacity-90 disabled:opacity-45 disabled:grayscale transition"
                onClick={handleCheckout}
                disabled={!canCheckout}
              >
                <span>{editingBillId ? `Update Invoice #${editingBillNumber}` : "Complete Billing"}</span>
                <kbd className="rounded bg-white/20 px-1.5 py-0.5 text-[10px] font-mono font-bold text-white">Ctrl+↵ / F12</kbd>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Keyboard Shortcuts Reference Guide Modal */}
      {showShortcutGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/60 p-4 backdrop-blur-sm animate-fade-in">
          <div className="relative w-full max-w-lg rounded-3xl border border-white/20 bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-navy-100 pb-4">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-navy-900 text-white">
                  <Keyboard className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-black text-navy-900">Keyboard Shortcuts Guide</h3>
                  <p className="text-xs font-medium text-slate-500">Fast hands-on-keyboard POS controls</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowShortcutGuide(false)}
                className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition-colors"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 space-y-4 max-h-[60vh] overflow-y-auto pr-1 custom-scrollbar">
              <div>
                <h4 className="text-[10px] font-black uppercase tracking-widest text-navy-400 mb-2">POS & Billing Controls</h4>
                <div className="space-y-2">
                  <div className="flex items-center justify-between rounded-xl bg-slate-50 p-2.5">
                    <span className="text-xs font-semibold text-navy-800">Focus Catalog Search</span>
                    <div className="flex gap-1">
                      <kbd className="rounded bg-white border border-slate-200 px-2 py-0.5 text-xs font-mono font-bold text-navy-700 shadow-sm">F2</kbd>
                      <kbd className="rounded bg-white border border-slate-200 px-2 py-0.5 text-xs font-mono font-bold text-navy-700 shadow-sm">Ctrl+K</kbd>
                    </div>
                  </div>
                  <div className="flex items-center justify-between rounded-xl bg-slate-50 p-2.5">
                    <span className="text-xs font-semibold text-navy-800">Select Cash Payment</span>
                    <div className="flex gap-1">
                      <kbd className="rounded bg-white border border-slate-200 px-2 py-0.5 text-xs font-mono font-bold text-navy-700 shadow-sm">F4</kbd>
                      <kbd className="rounded bg-white border border-slate-200 px-2 py-0.5 text-xs font-mono font-bold text-navy-700 shadow-sm">Alt+1</kbd>
                    </div>
                  </div>
                  <div className="flex items-center justify-between rounded-xl bg-slate-50 p-2.5">
                    <span className="text-xs font-semibold text-navy-800">Select Card Payment</span>
                    <div className="flex gap-1">
                      <kbd className="rounded bg-white border border-slate-200 px-2 py-0.5 text-xs font-mono font-bold text-navy-700 shadow-sm">F8</kbd>
                      <kbd className="rounded bg-white border border-slate-200 px-2 py-0.5 text-xs font-mono font-bold text-navy-700 shadow-sm">Alt+2</kbd>
                    </div>
                  </div>
                  <div className="flex items-center justify-between rounded-xl bg-slate-50 p-2.5">
                    <span className="text-xs font-semibold text-navy-800">Select UPI Payment</span>
                    <div className="flex gap-1">
                      <kbd className="rounded bg-white border border-slate-200 px-2 py-0.5 text-xs font-mono font-bold text-navy-700 shadow-sm">F9</kbd>
                      <kbd className="rounded bg-white border border-slate-200 px-2 py-0.5 text-xs font-mono font-bold text-navy-700 shadow-sm">Alt+3</kbd>
                    </div>
                  </div>
                  <div className="flex items-center justify-between rounded-xl bg-slate-50 p-2.5">
                    <span className="text-xs font-semibold text-navy-800">Select Split Payment</span>
                    <div className="flex gap-1">
                      <kbd className="rounded bg-white border border-slate-200 px-2 py-0.5 text-xs font-mono font-bold text-navy-700 shadow-sm">F10</kbd>
                      <kbd className="rounded bg-white border border-slate-200 px-2 py-0.5 text-xs font-mono font-bold text-navy-700 shadow-sm">Alt+4</kbd>
                    </div>
                  </div>
                  <div className="flex items-center justify-between rounded-xl bg-emerald-50 border border-emerald-100 p-2.5">
                    <span className="text-xs font-bold text-emerald-900">Complete Billing</span>
                    <div className="flex gap-1">
                      <kbd className="rounded bg-emerald-700 px-2 py-0.5 text-xs font-mono font-bold text-white shadow-sm">Ctrl+↵</kbd>
                      <kbd className="rounded bg-emerald-700 px-2 py-0.5 text-xs font-mono font-bold text-white shadow-sm">F12</kbd>
                    </div>
                  </div>
                </div>
              </div>

              <div>
                <h4 className="text-[10px] font-black uppercase tracking-widest text-navy-400 mb-2">Global Navigation Hotkeys</h4>
                <div className="space-y-2">
                  <div className="flex items-center justify-between rounded-xl bg-slate-50 p-2.5">
                    <span className="text-xs font-semibold text-navy-800">Go to POS Desk</span>
                    <kbd className="rounded bg-white border border-slate-200 px-2 py-0.5 text-xs font-mono font-bold text-navy-700 shadow-sm">Alt+P</kbd>
                  </div>
                  <div className="flex items-center justify-between rounded-xl bg-slate-50 p-2.5">
                    <span className="text-xs font-semibold text-navy-800">Go to Billing Invoices</span>
                    <kbd className="rounded bg-white border border-slate-200 px-2 py-0.5 text-xs font-mono font-bold text-navy-700 shadow-sm">Alt+B</kbd>
                  </div>
                  <div className="flex items-center justify-between rounded-xl bg-slate-50 p-2.5">
                    <span className="text-xs font-semibold text-navy-800">Go to Inventory</span>
                    <kbd className="rounded bg-white border border-slate-200 px-2 py-0.5 text-xs font-mono font-bold text-navy-700 shadow-sm">Alt+I</kbd>
                  </div>
                  <div className="flex items-center justify-between rounded-xl bg-slate-50 p-2.5">
                    <span className="text-xs font-semibold text-navy-800">Go to Expenses</span>
                    <kbd className="rounded bg-white border border-slate-200 px-2 py-0.5 text-xs font-mono font-bold text-navy-700 shadow-sm">Alt+E</kbd>
                  </div>
                  <div className="flex items-center justify-between rounded-xl bg-slate-50 p-2.5">
                    <span className="text-xs font-semibold text-navy-800">Toggle Sidebar</span>
                    <kbd className="rounded bg-white border border-slate-200 px-2 py-0.5 text-xs font-mono font-bold text-navy-700 shadow-sm">Ctrl+B</kbd>
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-5 pt-3 border-t border-navy-100 flex justify-end">
              <button
                type="button"
                onClick={() => setShowShortcutGuide(false)}
                className="btn-premium-primary !py-2 !px-6 !text-xs"
              >
                Got it
              </button>
            </div>
          </div>
        </div>
      )}

      {showInvoice && currentBill && (
        <InvoiceModal bill={currentBill} onClose={() => setShowInvoice(false)} />
      )}

      {/* POS Shift Modals */}
      <TerminalSelectModal
        isOpen={showTerminalModal}
        onClose={() => setShowTerminalModal(false)}
        terminals={posTerminals}
        selectedTerminal={selectedTerminal}
        onSelectTerminal={handleSelectTerminal}
        onCreateTerminal={handleCreateTerminal}
        loading={shiftLoading}
      />

      <OpenShiftModal
        isOpen={showOpenShiftModal}
        onClose={() => setShowOpenShiftModal(false)}
        terminal={selectedTerminal}
        outletName={outlets?.find((o) => o.id === (selectedOutlet || user?.outlet_id))?.name || user?.outlet_name}
        user={user}
        onOpenShift={handleOpenShift}
        loading={shiftLoading}
      />

      <CashMovementModal
        isOpen={showCashMovementModal}
        onClose={() => setShowCashMovementModal(false)}
        onSubmit={handleAddCashMovement}
        loading={shiftLoading}
      />

      <XReportModal
        isOpen={showXReportModal}
        onClose={() => setShowXReportModal(false)}
        shiftId={activeShift?.id}
      />

      <CloseShiftModal
        isOpen={showCloseShiftModal}
        onClose={() => setShowCloseShiftModal(false)}
        shiftId={activeShift?.id}
        onShiftClosed={handleShiftClosed}
      />

      <ZReportPrintModal
        isOpen={showZReportModal}
        onClose={() => setShowZReportModal(false)}
        report={zReportData}
      />
    </div>
  );
}

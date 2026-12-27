import React, { useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Store } from 'lucide-react';
import {
  fetchServiceByIdFromAPI,
  createServiceAPI,
  updateServiceAPI,
  fetchServiceCategoriesFromAPI,
  fetchProductsFromAPI,
  fetchOutletsFromAPI,
  fetchOutletInventoryFromAPI,
} from '../../../services/api';
import { getAvailableUnits, getUnitAbbr, convertToBase } from '../../../utils/unitConversion';
import { ImageUpload } from '../../../components/ui/ImageUpload';
import { useAuthStore } from '../../../stores/authStore';
import '../styles/services.css';

interface ProductLinkage {
  inventoryId: string;
  quantityUsed: number;
  consumptionUnit?: string;
}

interface ServiceForm {
  serviceName: string;
  category: string;
  price: string;
  commissionType: string;
  commissionValue: string;
  duration: string;
  images: string[];
  productLinkages: ProductLinkage[];
  assignedOutletIds: number[];
}

const createInitialLinkage = (): ProductLinkage => ({
  inventoryId: "",
  quantityUsed: 1,
  consumptionUnit: "primary",
});

const createInitialServiceForm = (): ServiceForm => ({
  serviceName: "",
  category: "hair",
  price: "", commissionType: "", commissionValue: "",
  duration: "",
  images: [],
  productLinkages: [createInitialLinkage()],
  assignedOutletIds: [],
});

const ServiceFormPage: React.FC = () => {
  const user = useAuthStore((state) => state.user);
  const isAdmin = user?.role === 'admin' || user?.role === 'super_admin';
  const { id } = useParams();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const duplicateId = searchParams.get('duplicate');
  const [loading, setLoading] = useState(false);
  const [inventory, setInventory] = useState<any[]>([]);
  const [allProducts, setAllProducts] = useState<any[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [outlets, setOutlets] = useState<any[]>([]);
  const [selectedOutlet, setSelectedOutlet] = useState('');
  const [outletProductsLoading, setOutletProductsLoading] = useState(false);
  const [form, setForm] = useState<ServiceForm>(createInitialServiceForm());

  useEffect(() => {
    const loadData = async () => {
      const [inventoryList, categoryList, outletList] = await Promise.all([
        fetchProductsFromAPI(),
        fetchServiceCategoriesFromAPI(),
        fetchOutletsFromAPI(),
      ]);
      setAllProducts(inventoryList);
      setInventory(inventoryList);
      setCategories(categoryList);
      setOutlets(outletList);

      const targetId = id || duplicateId;
      if (targetId) {
        const service = await fetchServiceByIdFromAPI(targetId);
        setForm({
          serviceName: duplicateId ? `${service.service_name || ''} (Copy)` : (service.service_name || ''),
          category: service.category_id ? String(service.category_id) : '',
          commissionType: service.commission_type || '',
          commissionValue: String(service.commission_value ?? ''),
          price: String(service.price || ''),
          duration: String(service.duration || ''),
          images: service.images || [],
          productLinkages: (service.product_linkages || []).length > 0
            ? service.product_linkages.map((l: any) => ({
                inventoryId: String(l.inventoryId || l.inventory_id || ''),
                quantityUsed: l.quantityUsed ?? l.quantity_used ?? 1,
                consumptionUnit: l.consumptionUnit || l.consumption_unit || 'primary',
              }))
            : [createInitialLinkage()],
          assignedOutletIds: service.assigned_outlet_ids || [],
        });
      }
    };
    loadData();
  }, [id, duplicateId]);

  const handleOutletChange = async (outletId: string) => {
    setSelectedOutlet(outletId);
    if (!outletId) {
      setInventory(allProducts);
      return;
    }
    setOutletProductsLoading(true);
    try {
      const outletItems = await fetchOutletInventoryFromAPI({ outletId });
      // outletItems have { productId, itemName, unitPrice, unitMasterId, currentStock }
      // Map to same shape as allProducts so the dropdown works
      const mapped = outletItems.map((item: any) => ({
        id: String(item.productId),
        itemName: item.itemName,
        unitPrice: item.unitPrice,
        unitMasterId: item.unitMasterId,
        currentStock: item.currentStock,
      }));
      setInventory(mapped);
    } catch {
      setInventory([]);
    } finally {
      setOutletProductsLoading(false);
    }
  };

  const toggleOutlet = (outletId: number) => {
    setForm((current) => ({
      ...current,
      assignedOutletIds: current.assignedOutletIds.includes(outletId)
        ? current.assignedOutletIds.filter((id) => id !== outletId)
        : [...current.assignedOutletIds, outletId],
    }));
  };

  const updateLinkage = (index: number, key: string, value: any) => {
    setForm((current) => ({
      ...current,
      productLinkages: current.productLinkages.map((linkage, linkageIndex) =>
        linkageIndex === index ? { ...linkage, [key]: value } : linkage,
      ),
    }));
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setLoading(true);

    try {
      const cleanedLinkages = form.productLinkages.filter((linkage) => linkage.inventoryId);
      const payload = {
        service_name: form.serviceName,
        category_id: form.category ? Number(form.category) : null,
        price: Number(form.price),
        commission_type: form.commissionType || null,
        commission_value: form.commissionType ? form.commissionValue : null,
        duration: Number(form.duration),
        product_linkages: cleanedLinkages.map((l) => ({
          inventoryId: l.inventoryId,
          quantityUsed: Number(l.quantityUsed),
          consumptionUnit: l.consumptionUnit || 'primary',
        })),
        images: form.images,
        assigned_outlet_ids: form.assignedOutletIds,
      };
      if (id) {
        await updateServiceAPI(id, payload);
      } else {
        await createServiceAPI(payload);
      }
      navigate('/services');
    } catch (error) {
      window.alert(error instanceof Error ? error.message : 'Could not save service.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-3">
      <form onSubmit={handleSubmit} className="space-y-3">
        {/* Compact Header Action Bar */}
        <div className="glass-card flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => navigate('/services')}
              className="btn-premium-outline !px-2.5 !py-1.5 text-xs shrink-0"
            >
              ← Back
            </button>
            <div className="min-w-0">
              <h1 className="text-base font-semibold leading-tight truncate">
                {id ? 'Edit Service' : duplicateId ? 'Duplicate Service' : 'Add New Service'}
              </h1>
              <p className="text-xs text-[var(--ui-muted)] truncate">
                Define service details and product consumption in one view.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              className="btn-premium-outline"
              onClick={() => navigate('/services')}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="btn-premium-primary"
              disabled={loading}
            >
              {loading ? 'Saving...' : id ? 'Update Service' : duplicateId ? 'Create Duplicate' : 'Create Service'}
            </button>
          </div>
        </div>

        {/* Side-by-Side Split: General Information (Left) + Product Consumption (Right) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-start">
          {/* Left: General Information */}
          <div className="lg:col-span-7 glass-card space-y-3.5">
            <div className="flex items-center justify-between pb-2 border-b border-[var(--ui-border)]">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--ui-muted)]">
                General Information
              </h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label className="premium-label">Service Name</label>
                <input
                  className="premium-input"
                  value={form.serviceName}
                  onChange={(e) => setForm({ ...form, serviceName: e.target.value })}
                  placeholder="e.g. Hair Cut, Facial, etc."
                  required
                />
              </div>

              <div>
                <label className="premium-label">Category</label>
                <select
                  className="premium-input"
                  value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value })}
                >
                  {categories.map((cat) => (
                    <option key={cat.id} value={cat.id}>{cat.name}</option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="premium-label">Price (RM)</label>
                  <input
                    type="number"
                    className="premium-input tabular-nums"
                    value={form.price}
                    onChange={(e) => setForm({ ...form, price: e.target.value })}
                    required
                  />
                </div>
                <div>
                  <label className="premium-label">Duration (min)</label>
                  <input
                    type="number"
                    className="premium-input tabular-nums"
                    value={form.duration}
                    onChange={(e) => setForm({ ...form, duration: e.target.value })}
                    required
                  />
                </div>
              </div>
            </div>

            <div className="glass-card grid gap-3 sm:grid-cols-2">
              <label className="premium-label">Service commission
                <select className="premium-input" required value={form.commissionType} onChange={e=>setForm({...form,commissionType:e.target.value,commissionValue:''})}>
                  <option value="" disabled>Choose a commission method</option><option value="fixed">Fixed per service (RM)</option>
                  <option value="percentage">Percentage after discount</option>
                </select>
              </label>
              {form.commissionType && <label className="premium-label">Commission {form.commissionType==='fixed'?'(RM)':'(%)'}
                <input className="premium-input" required type="number" step="0.01" min="0.01" max={form.commissionType==='percentage'?100:999999999}
                  value={form.commissionValue} onChange={e=>setForm({...form,commissionValue:e.target.value})}/>
              </label>}
              <p className="text-xs sm:col-span-2">New sales use this rate for all employees. Set each employee’s share at checkout.</p>
            </div>
            {/* Image Upload & Outlet Selection Row */}
            <div className="grid gap-3.5 md:grid-cols-2 pt-3 border-t border-[var(--ui-border)]">
              <ImageUpload
                label="Service Images"
                value={form.images}
                onChange={(images: string[]) => setForm({ ...form, images })}
                accept="image/*"
                maxSize={5 * 1024 * 1024}
                multiple={true}
                maxImages={5}
              />

              {isAdmin && (
                <div>
                  <div className="flex items-center gap-1.5 mb-1">
                    <Store size={14} className="text-[var(--ui-accent)]" />
                    <label className="text-xs font-semibold text-[var(--ui-text)]">Select Outlets</label>
                  </div>
                  <p className="text-[11px] text-[var(--ui-muted)] mb-2">
                    Leave empty to make available at all outlets.
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-44 overflow-y-auto custom-scrollbar pr-0.5">
                    {outlets.map((outlet) => {
                      const isSelected = form.assignedOutletIds.includes(outlet.id);
                      return (
                        <label
                          key={outlet.id}
                          className={`flex items-center gap-2 p-2 rounded-lg border transition-colors cursor-pointer ${
                            isSelected
                              ? 'border-[var(--ui-accent)] bg-[var(--ui-accent-soft)]'
                              : 'border-[var(--ui-border)] bg-[var(--ui-surface)] hover:bg-[var(--ui-surface-2)]'
                          }`}
                        >
                          <input
                            type="checkbox"
                            className="h-3.5 w-3.5 rounded accent-blue-600"
                            checked={isSelected}
                            onChange={() => toggleOutlet(outlet.id)}
                          />
                          <div className="flex flex-col leading-tight min-w-0">
                            <span className="text-xs font-semibold truncate">{outlet.name}</span>
                            <span className="text-[10px] text-[var(--ui-muted)] uppercase truncate">{outlet.city}</span>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Right: Product Consumption */}
          <div className="lg:col-span-5 glass-card space-y-3">
            <div className="flex items-center justify-between pb-2 border-b border-[var(--ui-border)]">
              <div>
                <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--ui-muted)]">
                  Product Consumption
                </h2>
                <p className="text-[11px] text-[var(--ui-muted)] mt-0.5">
                  Inventory items deducted per service
                </p>
              </div>
              <button
                type="button"
                className="btn-premium-outline !py-1 !px-2.5 text-xs"
                onClick={() =>
                  setForm((current) => ({
                    ...current,
                    productLinkages: [...current.productLinkages, createInitialLinkage()],
                  }))
                }
              >
                + Add Linkage
              </button>
            </div>

            <div>
              <label className="premium-label">
                Filter by Outlet <span className="font-normal">(optional)</span>
              </label>
              <select
                className="premium-input"
                value={selectedOutlet}
                onChange={(e) => handleOutletChange(e.target.value)}
              >
                <option value="">All Products (no outlet filter)</option>
                {outlets.map((o: any) => (
                  <option key={o.id} value={o.id}>{o.name}</option>
                ))}
              </select>
              {outletProductsLoading && (
                <p className="text-[11px] text-[var(--ui-muted)] mt-1">Loading outlet products...</p>
              )}
              {selectedOutlet && !outletProductsLoading && inventory.length === 0 && (
                <p className="text-[11px] text-rose-500 mt-1">No products assigned to this outlet yet.</p>
              )}
            </div>

            <div className="space-y-2 max-h-[420px] overflow-y-auto custom-scrollbar pr-0.5">
              {form.productLinkages.map((linkage, index) => {
                const selectedProduct = allProducts.find((p: any) => String(p.id) === String(linkage.inventoryId));
                const unitMaster = selectedProduct?.unitMaster || null;
                const unitOptions = unitMaster ? getAvailableUnits(unitMaster) : [];
                const baseAbbr = unitMaster ? unitMaster.primaryAbbr : '';
                const showConversion = unitMaster && linkage.consumptionUnit === 'secondary' && linkage.quantityUsed;
                const baseEquiv = showConversion
                  ? convertToBase(linkage.quantityUsed, unitMaster.conversionRatio, 'secondary')
                  : null;

                return (
                  <div
                    key={index}
                    className="p-2.5 rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface-2)] space-y-1.5"
                  >
                    <div className="grid grid-cols-[1fr_72px_92px_30px] gap-1.5 items-end">
                      <div className="min-w-0">
                        <label className="premium-label">Product</label>
                        <select
                          className="premium-input"
                          value={linkage.inventoryId}
                          onChange={(e) => {
                            updateLinkage(index, "inventoryId", e.target.value);
                            const prod = allProducts.find((p: any) => String(p.id) === String(e.target.value));
                            if (prod) {
                              updateLinkage(index, "consumptionUnit", prod.consumptionUnit || "primary");
                            }
                          }}
                        >
                          <option value="">Select Item</option>
                          {inventory.map((item: any) => (
                            <option key={item.id} value={item.id}>
                              {item.itemName}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="premium-label">Qty</label>
                        <input
                          type="number"
                          min="0.001"
                          step="any"
                          className="premium-input tabular-nums"
                          value={linkage.quantityUsed}
                          onChange={(e) => updateLinkage(index, "quantityUsed", e.target.value)}
                        />
                      </div>

                      <div>
                        <label className="premium-label">Unit</label>
                        <select
                          className="premium-input"
                          value={linkage.consumptionUnit || 'primary'}
                          onChange={(e) => updateLinkage(index, "consumptionUnit", e.target.value)}
                        >
                          {unitOptions.length > 0
                            ? unitOptions.map((opt) => (
                              <option key={opt.value} value={opt.value}>{opt.label}</option>
                            ))
                            : <option value="primary">Unit</option>
                          }
                        </select>
                      </div>

                      <button
                        type="button"
                        title="Remove"
                        className="h-[30px] w-[30px] flex items-center justify-center rounded-lg bg-rose-500/10 text-rose-600 hover:bg-rose-500/20 text-sm font-bold"
                        onClick={() =>
                          setForm((current) => ({
                            ...current,
                            productLinkages:
                              current.productLinkages.length === 1
                                ? [createInitialLinkage()]
                                : current.productLinkages.filter((_, linkageIndex) => linkageIndex !== index),
                          }))
                        }
                      >
                        ×
                      </button>
                    </div>

                    {showConversion && baseEquiv !== null && (
                      <div className="text-[11px] text-[var(--ui-muted)]">
                        = {baseEquiv.toFixed(4).replace(/\.?0+$/, '')} {baseAbbr} (base unit)
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </form>
    </div>
  );
};

export default ServiceFormPage;

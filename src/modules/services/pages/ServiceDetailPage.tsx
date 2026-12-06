import React, { useEffect, useState } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { PageHeader } from '../../../components/ui/PageHeader';
import { ListStatsBar } from '../../../components/ui/ListLayout';
import { ConfirmModal } from '../../../components/ui/Modal';
import { LoadingState } from '../../../components/ui/LoadingState';
import { EmptyState } from '../../../components/ui/EmptyState';
import { useToastStore } from '../../../stores/toastStore';
import { fetchServiceByIdFromAPI, deleteServiceAPI, fetchOutletsFromAPI } from '../../../services/api';
import { formatCurrency } from '../../../utils/format';
import {
  Package,
  ArrowLeft,
  Edit2,
  Trash2,
  ChevronRight,
  Copy,
} from 'lucide-react';

const ServiceDetailPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const toast = useToastStore();
  const [service, setService] = useState<any>(null);
  const [outlets, setOutlets] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [lightboxIndex, setLightboxIndex] = useState(0);
  const [isLightboxOpen, setIsLightboxOpen] = useState(false);

  useEffect(() => {
    loadService();
  }, [id]);

  const loadService = async () => {
    try {
      setLoading(true);
      const [found, outletList] = await Promise.all([
        fetchServiceByIdFromAPI(id),
        fetchOutletsFromAPI(),
      ]);
      setOutlets(outletList);
      setService({
        ...found,
        serviceName: found.service_name,
        servicePrice: found.price,
        serviceDuration: found.duration,
        serviceDescription: found.description || '',
        serviceType: found.category?.name || 'Standard Service',
        category: found.category?.name || '',
        productLinkages: found.product_linkages || [],
        active: found.status === 'active',
        assignedOutletIds: found.assigned_outlet_ids || [],
      });
    } catch (err) {
      toast.error('Service not found');
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = () => {
    setShowDeleteConfirm(true);
  };

  const confirmDelete = async () => {
    if (!id) return;
    try {
      await deleteServiceAPI(id);
      toast.success('Service deleted successfully');
      navigate('/services');
    } catch (err) {
      toast.error('Failed to delete service');
    }
  };

  if (loading) {
    return (
      <div>
        <PageHeader title="Service Details" />
        <LoadingState message="Loading service information..." />
      </div>
    );
  }

  if (!service) {
    return (
      <div>
        <PageHeader title="Service Not Found" />
        <EmptyState
          icon="search"
          title="Service not found"
          description="The requested service could not be found."
          action={<button onClick={() => navigate('/services')} className="btn-premium-primary">Back to Services</button>}
        />
      </div>
    );
  }

  const linkedOutletNames = service.assignedOutletIds?.length
    ? outlets.filter((o) => service.assignedOutletIds.includes(o.id)).map((o) => o.name)
    : [];

  return (
    <div className="space-y-3.5">
      {/* Compact Header Card */}
      <div className="glass-card flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <Link
            to="/services"
            className="btn-premium-outline !px-2.5 !py-1.5 text-xs shrink-0"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back
          </Link>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-base font-semibold text-[var(--ui-text)] truncate">{service.serviceName}</h1>
              <span className={`status-badge ${service.active ? 'status-active' : 'status-danger'}`}>
                {service.active ? 'Active' : 'Inactive'}
              </span>
            </div>
            <p className="text-xs text-[var(--ui-muted)]">
              Service #{service.id} · {service.category || 'General'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => navigate(`/services/add?duplicate=${id}`)}
            className="btn-premium-outline"
          >
            <Copy className="h-3.5 w-3.5" /> Duplicate
          </button>
          <button
            type="button"
            onClick={handleDelete}
            className="btn-premium border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300"
          >
            <Trash2 className="h-3.5 w-3.5" /> Delete
          </button>
          <Link to={`/services/edit/${id}`} className="btn-premium-primary">
            <Edit2 className="h-3.5 w-3.5" /> Edit Service
          </Link>
        </div>
      </div>

      <ListStatsBar
        items={[
          { label: 'Menu Price', value: formatCurrency(service.servicePrice), tone: 'accent' },
          { label: 'Duration', value: `${service.serviceDuration} min` },
          { label: 'Linked Products', value: service.product_linkages?.length || 0, tone: 'warning' },
          { label: 'Outlets', value: linkedOutletNames.length > 0 ? linkedOutletNames.length : 'All', tone: 'success' },
        ]}
      />

      {/* 12-Column Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-start">
        {/* Left (8 cols): Service Info & Images */}
        <div className="lg:col-span-8 space-y-3.5">
          <div className="glass-card space-y-3">
            <div className="pb-2 border-b border-[var(--ui-border)] text-xs font-semibold text-[var(--ui-text)]">
              Service Information
            </div>
            <div className="grid gap-3 sm:grid-cols-2 text-xs">
              <div className="p-3 rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface-2)]">
                <p className="text-[11px] text-[var(--ui-muted)]">Service Type</p>
                <p className="mt-0.5 font-semibold text-[var(--ui-text)]">{service.serviceType || 'Standard Service'}</p>
              </div>
              <div className="p-3 rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface-2)]">
                <p className="text-[11px] text-[var(--ui-muted)]">Category</p>
                <p className="mt-0.5 font-semibold text-[var(--ui-text)]">{service.category || 'General'}</p>
              </div>
              <div className="sm:col-span-2 p-3 rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface-2)]">
                <p className="text-[11px] text-[var(--ui-muted)]">Linked Outlets</p>
                <p className="mt-0.5 font-semibold text-[var(--ui-text)]">
                  {linkedOutletNames.length > 0 ? linkedOutletNames.join(', ') : 'All Outlets'}
                </p>
              </div>
            </div>

            {service.serviceDescription && (
              <div className="pt-2 border-t border-[var(--ui-border)]">
                <p className="text-[11px] font-semibold text-[var(--ui-muted)]">Description</p>
                <p className="mt-1 text-xs leading-relaxed text-[var(--ui-text)]">{service.serviceDescription}</p>
              </div>
            )}
          </div>

          {Array.isArray(service.images) && service.images.length > 0 && (
            <div className="glass-card space-y-2.5">
              <div className="pb-2 border-b border-[var(--ui-border)] text-xs font-semibold text-[var(--ui-text)]">
                Service Images ({service.images.length})
              </div>
              <div className="flex flex-wrap gap-2.5">
                {service.images.map((src: string, idx: number) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => { setLightboxIndex(idx); setIsLightboxOpen(true); }}
                    className="relative w-20 h-20 rounded-lg overflow-hidden border border-[var(--ui-border)] hover:border-[var(--ui-accent)] transition-colors"
                  >
                    <img src={src} alt={`Service image ${idx + 1}`} className="w-full h-full object-cover" />
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Right (4 cols): Linked Products & Quick Actions */}
        <div className="lg:col-span-4 space-y-3.5">
          <div className="glass-card space-y-2.5">
            <div className="pb-2 border-b border-[var(--ui-border)] flex items-center justify-between">
              <span className="text-xs font-semibold text-[var(--ui-text)]">Product Consumption</span>
              <span className="text-[11px] text-[var(--ui-muted)] tabular-nums">
                {service.product_linkages?.length || 0} item(s)
              </span>
            </div>
            {service.product_linkages && service.product_linkages.length > 0 ? (
              <div className="space-y-2">
                {service.product_linkages.map((linkage: any, index: number) => (
                  <div
                    key={linkage.inventoryId || index}
                    className="flex items-center justify-between rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface-2)] p-2.5 text-xs"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Package className="h-4 w-4 text-[var(--ui-accent)] shrink-0" />
                      <div className="min-w-0">
                        <p className="font-semibold text-[var(--ui-text)] truncate">
                          {linkage.productName || `Product #${linkage.inventoryId}`}
                        </p>
                        <p className="text-[11px] text-[var(--ui-muted)] tabular-nums">
                          Qty: {linkage.quantityUsed} {linkage.consumptionUnit || ''}
                        </p>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="rounded-lg border border-dashed border-[var(--ui-border)] p-4 text-center text-xs text-[var(--ui-muted)]">
                No products linked
              </div>
            )}
          </div>

          <div className="glass-card space-y-2">
            <div className="pb-2 border-b border-[var(--ui-border)] text-xs font-semibold text-[var(--ui-text)]">
              Quick Actions
            </div>
            <Link
              to={`/services/edit/${id}`}
              className="flex w-full items-center justify-between rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface-2)] px-3 py-2 text-xs font-medium text-[var(--ui-text)] hover:opacity-85"
            >
              Edit Service Details
              <ChevronRight className="h-3.5 w-3.5" />
            </Link>
            <button
              type="button"
              onClick={() => navigate(`/services/add?duplicate=${id}`)}
              className="flex w-full items-center justify-between rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface-2)] px-3 py-2 text-xs font-medium text-[var(--ui-text)] hover:opacity-85"
            >
              Duplicate Service
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Delete Confirmation Modal */}
      <ConfirmModal
        isOpen={showDeleteConfirm}
        onClose={() => setShowDeleteConfirm(false)}
        onConfirm={confirmDelete}
        title="Delete Service"
        message={`Are you sure you want to delete "${service.serviceName}"?`}
        confirmText="Delete"
        cancelText="Cancel"
        variant="danger"
      />

      {/* Lightbox */}
      {isLightboxOpen && Array.isArray(service.images) && service.images.length > 0 && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80"
          onClick={() => setIsLightboxOpen(false)}
        >
          <div className="relative max-w-3xl w-full px-4" onClick={(e) => e.stopPropagation()}>
            <img
              src={service.images[lightboxIndex]}
              alt={`Service image ${lightboxIndex + 1}`}
              className="w-full max-h-[80vh] object-contain rounded-xl"
            />
            {service.images.length > 1 && (
              <div className="flex items-center justify-center gap-4 mt-4">
                <button
                  onClick={() => setLightboxIndex((lightboxIndex - 1 + service.images.length) % service.images.length)}
                  className="px-4 py-2 rounded-lg bg-white/20 text-white hover:bg-white/30"
                >
                  ‹
                </button>
                <span className="text-white text-sm">{lightboxIndex + 1} / {service.images.length}</span>
                <button
                  onClick={() => setLightboxIndex((lightboxIndex + 1) % service.images.length)}
                  className="px-4 py-2 rounded-lg bg-white/20 text-white hover:bg-white/30"
                >
                  ›
                </button>
              </div>
            )}
            <button
              onClick={() => setIsLightboxOpen(false)}
              className="absolute top-2 right-6 text-white text-2xl font-bold hover:text-slate-300"
            >
              ×
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default ServiceDetailPage;

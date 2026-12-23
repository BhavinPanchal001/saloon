import { useToastStore } from '../../../stores/toastStore';
import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Edit2, Power, Trash2 } from "lucide-react";
import { ListStatsBar } from "../../../components/ui/ListLayout";
import {
  fetchPackageProfileFromAPI,
  deletePackageAPI,
  togglePackageStatusAPI,
} from "../../../services/api";
import { formatCurrency } from "../../../utils/format";
import { formatPackageValue } from "../utils/packageFormUtils";

export function PackageProfilePage() {
  const [loadError, setLoadError] = useState('');
  const navigate = useNavigate();
  const { packageId } = useParams();
  const [servicePackage, setServicePackage] = useState(null);

  const loadPackage = async () => {
    const packageRecord = await fetchPackageProfileFromAPI(packageId);
    setServicePackage(packageRecord);
  };

  useEffect(() => {
    setLoadError('');
    loadPackage().catch(error => setLoadError(error.message || 'Unable to load packages.'));
  }, [packageId]);

  const handleDelete = async () => {
    const shouldDelete = window.confirm(
      "Delete this package? This will remove it from the package directory and POS catalog.",
    );
    if (!shouldDelete) return;
    try {
      await deletePackageAPI(packageId);
      navigate("/packages");
    } catch (error) { useToastStore.getState().error(error.message); }
  };

  const handleStatusToggle = async () => {
    try {
      await togglePackageStatusAPI(packageId);
      await loadPackage();
    } catch (error) { useToastStore.getState().error(error.message); }
  };

  if (loadError) return <p role="alert">{loadError}</p>;
  return (
    <div className="space-y-3.5">
      {/* Compact Header Card */}
      <div className="glass-card flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <Link to="/packages" className="btn-premium-outline !px-2.5 !py-1.5 text-xs shrink-0">
            <ArrowLeft size={14} /> Back
          </Link>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-base font-semibold text-[var(--ui-text)] truncate">
                {servicePackage?.packageName || "Loading package..."}
              </h1>
              {servicePackage && (
                <span
                  className={`status-badge ${
                    servicePackage.status === "active" ? "status-active" : "status-danger"
                  }`}
                >
                  {formatPackageValue(servicePackage.status)}
                </span>
              )}
            </div>
            <p className="text-xs text-[var(--ui-muted)]">
              Code: {servicePackage?.packageCode || "--"} · {formatPackageValue(servicePackage?.category)}
            </p>
          </div>
        </div>

        {servicePackage && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button type="button" className="btn-premium-outline" onClick={handleStatusToggle}>
              <Power size={14} />
              Mark {servicePackage.status === "active" ? "Inactive" : "Active"}
            </button>
            <button
              type="button"
              onClick={handleDelete}
              className="btn-premium border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300"
            >
              <Trash2 size={14} /> Delete
            </button>
            <Link to={`/packages/${packageId}/edit`} className="btn-premium-primary">
              <Edit2 size={14} /> Edit Package
            </Link>
          </div>
        )}
      </div>

      <ListStatsBar
        items={[
          { label: "Package Price", value: formatCurrency(servicePackage?.price), tone: "accent" },
          { label: "Regular Price", value: formatCurrency(servicePackage?.totalOriginalPrice) },
          { label: "Client Savings", value: formatCurrency(servicePackage?.savings), tone: "success" },
          { label: "Total Duration", value: `${servicePackage?.totalDuration || 0} min` },
        ]}
      />

      {/* 12-Column Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-start">
        {/* Left (8 cols): Included Services Table */}
        <div className="lg:col-span-8 space-y-3.5">
          <div className="table-container">
            <div className="px-3.5 py-2.5 border-b border-[var(--ui-border)] bg-[var(--ui-surface-2)] flex items-center justify-between">
              <span className="text-xs font-semibold text-[var(--ui-text)]">Included Services</span>
              <span className="text-[11px] text-[var(--ui-muted)] tabular-nums">
                {servicePackage?.serviceItems?.length || 0} service(s)
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="premium-table">
                <thead>
                  <tr>
                    <th>Service</th>
                    <th className="text-center">Sessions</th>
                    <th className="text-center">Duration</th>
                    <th className="text-right">Total Price</th>
                  </tr>
                </thead>
                <tbody>
                  {!servicePackage?.serviceItems?.length ? (
                    <tr>
                      <td colSpan={4} className="text-center py-8 text-xs text-[var(--ui-muted)]">
                        No services linked to this package.
                      </td>
                    </tr>
                  ) : (
                    servicePackage.serviceItems.map((serviceItem) => (
                      <tr key={serviceItem.serviceId}>
                        <td className="font-semibold text-[var(--ui-text)]">{serviceItem.serviceName}</td>
                        <td className="text-center tabular-nums">{serviceItem.sessions}</td>
                        <td className="text-center tabular-nums text-[var(--ui-muted)]">
                          {serviceItem.totalDuration} min
                        </td>
                        <td className="text-right font-semibold tabular-nums">
                          {formatCurrency(serviceItem.totalPrice)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {servicePackage?.termsAndConditions && (
            <div className="glass-card space-y-1.5">
              <div className="text-xs font-semibold text-[var(--ui-text)]">Terms & Conditions</div>
              <p className="text-xs leading-relaxed text-[var(--ui-muted)]">
                {servicePackage.termsAndConditions}
              </p>
            </div>
          )}
        </div>

        {/* Right (4 cols): Snapshot & Rules */}
        <div className="lg:col-span-4 space-y-3.5">
          <div className="glass-card space-y-2.5">
            <div className="pb-2 border-b border-[var(--ui-border)] text-xs font-semibold text-[var(--ui-text)]">
              Package Snapshot & Rules
            </div>
            <div className="space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-[var(--ui-muted)]">Validity</span>
                <span className="font-semibold tabular-nums">{servicePackage?.validityDays || 0} days</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--ui-muted)]">Featured</span>
                <span className="font-semibold">{servicePackage?.featured ? "Yes" : "No"}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--ui-muted)]">Online Booking</span>
                <span className="font-semibold">{servicePackage?.bookableOnline ? "Enabled" : "Disabled"}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--ui-muted)]">Prepaid Only</span>
                <span className="font-semibold">{servicePackage?.prepaidOnly ? "Required" : "Optional"}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--ui-muted)]">Max Redemptions / Visit</span>
                <span className="font-semibold tabular-nums">{servicePackage?.maxRedemptionsPerVisit || 1}</span>
              </div>
            </div>
          </div>

          <div className="glass-card space-y-2.5">
            <div className="pb-2 border-b border-[var(--ui-border)] text-xs font-semibold text-[var(--ui-text)]">
              Availability
            </div>
            <div className="space-y-2 text-xs">
              <div>
                <p className="text-[11px] text-[var(--ui-muted)] mb-1">Outlets</p>
                <div className="flex flex-wrap gap-1.5">
                  {servicePackage?.assignedOutletNames?.length ? (
                    servicePackage.assignedOutletNames.map((outletName) => (
                      <span
                        key={outletName}
                        className="px-2 py-0.5 rounded-md bg-[var(--ui-accent-soft)] text-[var(--ui-accent)] text-[11px] font-semibold"
                      >
                        {outletName}
                      </span>
                    ))
                  ) : (
                    <span className="text-[var(--ui-muted)]">All Outlets</span>
                  )}
                </div>
              </div>
              <div>
                <p className="text-[11px] text-[var(--ui-muted)] mb-1">Sales Channels</p>
                <div className="flex flex-wrap gap-1.5">
                  {servicePackage?.saleChannels?.map((channel) => (
                    <span
                      key={channel}
                      className="px-2 py-0.5 rounded-md bg-[var(--ui-surface-2)] border border-[var(--ui-border)] text-[11px] font-medium"
                    >
                      {formatPackageValue(channel)}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

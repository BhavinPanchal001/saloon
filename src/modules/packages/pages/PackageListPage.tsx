import { useToastStore } from "../../../stores/toastStore";
import { useConfirm } from "../../../components/ui/ConfirmProvider";
import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Eye, Edit2, Power } from 'lucide-react';
import {
  fetchPackagesFromAPI,
  deletePackageAPI,
  togglePackageStatusAPI,
  fetchOutletsFromAPI,
} from '../../../services/api';
import { formatCurrency } from '../../../utils/format';
import { formatPackageValue } from '../utils/packageFormUtils';
import { PageHeader } from '../../../components/ui/PageHeader';
import { ListStatsBar, ListFilterBar } from '../../../components/ui/ListLayout';
import '../styles/packages.css';

const PackageListPage: React.FC = () => {
  const confirmAction = useConfirm();
  const toast = useToastStore();
  const [packages, setPackages] = useState<any[]>([]);
  const [outlets, setOutlets] = useState<any[]>([]);
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [outletFilter, setOutletFilter] = useState("all");
  const navigate = useNavigate();

  const loadPackagesPage = async () => {
    const [packageList, outletList] = await Promise.all([fetchPackagesFromAPI(), fetchOutletsFromAPI()]);
    setPackages(packageList);
    setOutlets(outletList);
  };

  useEffect(() => {
    loadPackagesPage();
  }, []);

  const filteredPackages = useMemo(() => {
    const searchValue = searchTerm.trim().toLowerCase();

    return packages.filter((servicePackage) => {
      const matchesSearch =
        !searchValue ||
        [
          servicePackage.packageName,
          servicePackage.packageCode,
          servicePackage.offerLabel,
          servicePackage.description,
          servicePackage.category,
        ]
          .filter(Boolean)
          .some((value) => value.toLowerCase().includes(searchValue));

      const matchesStatus =
        statusFilter === "all" || servicePackage.status === statusFilter;

      const matchesOutlet =
        outletFilter === "all" ||
        !servicePackage.assignedOutletIds.length ||
        servicePackage.assignedOutletIds.includes(outletFilter);

      return matchesSearch && matchesStatus && matchesOutlet;
    });
  }, [outletFilter, packages, searchTerm, statusFilter]);

  const stats = useMemo(
    () => ({
      total: packages.length,
      active: packages.filter((p) => p.status === "active").length,
      featured: packages.filter((p) => p.featured).length,
      online: packages.filter((p) => p.bookableOnline).length,
    }),
    [packages]
  );

  const handleDelete = async (packageId: string) => {
    if (await confirmAction("Delete this package? It will be removed from the catalog.")) {
      try { await deletePackageAPI(packageId); await loadPackagesPage(); } catch (error: any) { toast.error(error.message || "Failed to delete package."); }
    }
  };

  const handleStatusToggle = async (packageId: string) => {
    await togglePackageStatusAPI(packageId);
    loadPackagesPage();
  };

  return (
    <div className="space-y-3">
      <PageHeader
        title="Package Management"
        description="Design, price, and deploy service bundles across your network."
        action={
          <button
            className="btn-premium-primary"
            onClick={() => navigate('/packages/new')}
          >
            + Add New Package
          </button>
        }
      />

      <ListStatsBar
        items={[
          { label: "Active Bundles", value: stats.active },
          { label: "Online Enabled", value: stats.online, tone: "success" },
          { label: "Featured", value: stats.featured, tone: "warning" },
          { label: "Total Directory", value: stats.total, tone: "accent" },
        ]}
      />

      <ListFilterBar
        searchValue={searchTerm}
        onSearchChange={setSearchTerm}
        searchPlaceholder="Search packages by name, code, or category..."
        statusOptions={[
          { value: "all", label: "All" },
          { value: "active", label: "Active" },
          { value: "inactive", label: "Inactive" },
        ]}
        statusValue={statusFilter}
        onStatusChange={setStatusFilter}
        rightSlot={
          <select
            className="rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface)] px-2.5 py-1.5 text-xs text-[var(--ui-text)]"
            value={outletFilter}
            onChange={(e) => setOutletFilter(e.target.value)}
          >
            <option value="all">All Outlets</option>
            {outlets.map((outlet) => (
              <option key={outlet.id} value={outlet.id}>
                {outlet.name}
              </option>
            ))}
          </select>
        }
      />

      <div className="glass-card" style={{ padding: '0', overflow: 'hidden' }}>
        <table className="premium-table">
          <thead>
            <tr>
              <th>Package Details</th>
              <th>Service Bundle</th>
              <th>Availability</th>
              <th>Pricing</th>
              <th style={{ textAlign: 'right' }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {filteredPackages.length === 0 ? (
              <tr>
                <td colSpan={5} className="text-center py-8 text-xs text-[var(--ui-muted)]">
                  No packages found. Create a new package to get started.
                </td>
              </tr>
            ) : filteredPackages.map((p) => (
              <tr key={p.id}>
                <td style={{ verticalAlign: 'top' }}>
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-lg font-bold text-navy-900">{p.packageName}</p>
                    <span className={p.status === 'active' ? 'package-badge-active' : 'package-badge-inactive'}>
                      {p.status}
                    </span>
                  </div>
                  <p className="mt-1 text-xs font-bold text-slate-400 uppercase tracking-wider">
                    {p.packageCode} • {p.category}
                  </p>
                  {p.offerLabel && (
                    <span className="mt-2 inline-block bg-teal-50 text-teal-700 text-[10px] font-bold px-2 py-0.5 rounded">
                      {p.offerLabel}
                    </span>
                  )}
                </td>
                <td style={{ verticalAlign: 'top' }}>
                  <div className="space-y-1">
                    {p.serviceItems?.map((item: any) => (
                      <div key={item.serviceId} className="text-sm text-slate-600 flex items-center gap-2">
                        <span className="w-1 h-1 bg-slate-400 rounded-full"></span>
                        {item.serviceName} <span className="text-xs text-slate-400">×{item.sessions}</span>
                      </div>
                    ))}
                  </div>
                </td>
                <td style={{ verticalAlign: 'top' }}>
                   <div className="flex flex-wrap gap-1">
                    {p.assignedOutletNames?.map((name: string) => (
                      <span key={name} className="text-[10px] bg-white border border-slate-200 px-2 py-0.5 rounded text-slate-600">
                        {name}
                      </span>
                    ))}
                  </div>
                </td>
                <td style={{ verticalAlign: 'top' }}>
                  <p className="text-xl font-bold text-navy-900">{formatCurrency(p.price)}</p>
                  <p className="text-[10px] text-slate-400 line-through">Reg. {formatCurrency(p.totalOriginalPrice)}</p>
                </td>
                <td className="text-right align-top">
                  <div className="flex items-center justify-end gap-1">
                    <button
                      type="button"
                      className="p-2 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg transition-colors"
                      onClick={() => navigate(`/packages/${p.id}`)}
                      title="View Package"
                    >
                      <Eye className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      className="p-2 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                      onClick={() => navigate(`/packages/${p.id}/edit`)}
                      title="Edit Package"
                    >
                      <Edit2 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      className={`p-2 rounded-lg transition-colors ${
                        p.status === 'active'
                          ? 'text-slate-400 hover:text-rose-600 hover:bg-rose-50'
                          : 'text-slate-400 hover:text-emerald-600 hover:bg-emerald-50'
                      }`}
                      onClick={() => handleStatusToggle(p.id)}
                      title={p.status === 'active' ? 'Disable Package' : 'Enable Package'}
                    >
                      <Power className="w-4 h-4" />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export default PackageListPage;

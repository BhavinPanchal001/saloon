import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { PageHeader } from "../../components/ui/PageHeader";
import { ListStatsBar, ListFilterBar } from "../../components/ui/ListLayout";
import { Plus, ArrowUpRight, Edit2 } from "lucide-react";
import { fetchOutletsFromAPI } from "../../services/api";
import { OutletFormModal } from "./OutletFormModal";
import { AuditHistoryButton, AuditHistoryModal } from "../../components/audit";

export function OutletsPage() {
  const [outlets, setOutlets] = useState([]);
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingOutletId, setEditingOutletId] = useState(null);
  const [loadError, setLoadError] = useState(null);

  const [auditModalOpen, setAuditModalOpen] = useState(false);
  const [auditEntity, setAuditEntity] = useState({ type: null, id: null, name: null });

  const loadOutlets = () => {
    setLoadError(null);
    fetchOutletsFromAPI()
      .then((data) => setOutlets(Array.isArray(data) ? data : []))
      .catch(() => setLoadError("Failed to load outlets. Please try again."));
  };

  useEffect(() => {
    loadOutlets();
  }, []);

  const handleAddClick = () => {
    setEditingOutletId(null);
    setIsModalOpen(true);
  };

  const handleEditClick = (id) => {
    setEditingOutletId(id);
    setIsModalOpen(true);
  };

  const openAuditHistory = (entityType, entityId, entityName) => {
    setAuditEntity({ type: entityType, id: entityId, name: entityName });
    setAuditModalOpen(true);
  };

  const activeCount = outlets.filter((o) => o.status === "active").length;
  const filteredOutlets = outlets.filter((o) => {
    const q = searchTerm.toLowerCase();
    const matchesSearch =
      !q ||
      o.name?.toLowerCase().includes(q) ||
      o.code?.toLowerCase().includes(q) ||
      o.city?.toLowerCase().includes(q);
    const matchesStatus = statusFilter === "all" || o.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  return (
    <div className="space-y-3">
      <PageHeader
        eyebrow="Network"
        title="Outlets"
        description="Manage salon branches, branch managers, and outlet-level transactions."
        action={
          <button onClick={handleAddClick} className="btn-premium-primary">
            <Plus size={16} />
            Add Outlet
          </button>
        }
      />

      <ListStatsBar
        items={[
          { label: "Total Outlets", value: outlets.length },
          { label: "Active", value: activeCount, tone: "success" },
          { label: "Inactive", value: outlets.length - activeCount, tone: "warning" },
        ]}
      />

      <ListFilterBar
        searchValue={searchTerm}
        onSearchChange={setSearchTerm}
        searchPlaceholder="Search outlets by name, code, or city..."
        statusOptions={[
          { value: "all", label: "All", count: outlets.length },
          { value: "active", label: "Active", count: activeCount },
          { value: "inactive", label: "Inactive", count: outlets.length - activeCount },
        ]}
        statusValue={statusFilter}
        onStatusChange={setStatusFilter}
      />

      {loadError && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-700">
          {loadError}
        </div>
      )}

      <div className="table-container">
        <div className="overflow-x-auto">
          <table className="premium-table">
            <thead>
              <tr>
                <th>Outlet Name</th>
                <th>Code</th>
                <th>City</th>
                <th>Branch Manager</th>
                <th>Status</th>
                <th>History</th>
                <th className="text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredOutlets.length === 0 ? (
                <tr>
                  <td colSpan={7} className="text-center py-8 text-xs text-[var(--ui-muted)]">
                    No outlets found.
                  </td>
                </tr>
              ) : (
                filteredOutlets.map((outlet) => (
                  <tr key={outlet.id}>
                    <td className="font-semibold text-[var(--ui-text)]">{outlet.name}</td>
                    <td>
                      <span className="status-badge bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                        {outlet.code || "N/A"}
                      </span>
                    </td>
                    <td className="text-[var(--ui-muted)]">{outlet.city || "—"}</td>
                    <td className="font-medium">{outlet.manager || "—"}</td>
                    <td>
                      <span
                        className={`status-badge ${
                          outlet.status === "active" ? "status-active" : "status-danger"
                        }`}
                      >
                        {outlet.status}
                      </span>
                    </td>
                    <td>
                      <AuditHistoryButton
                        onClick={() => openAuditHistory("outlet_inventory", outlet.id, outlet.name)}
                        size="sm"
                        variant="ghost"
                        showText={false}
                      />
                    </td>
                    <td className="text-right">
                      <div className="flex items-center justify-end gap-1">
                        <Link
                          to={`/outlets/transactions?outletId=${outlet.id}`}
                          className="p-2 text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 rounded-lg transition-colors"
                          title="View Outlet Transactions"
                        >
                          <ArrowUpRight className="w-4 h-4" />
                        </Link>
                        <button
                          onClick={() => handleEditClick(outlet.id)}
                          className="p-2 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                          title="Edit Outlet"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <OutletFormModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        outletId={editingOutletId}
        onSave={loadOutlets}
      />

      <AuditHistoryModal
        isOpen={auditModalOpen}
        onClose={() => setAuditModalOpen(false)}
        entityType={auditEntity.type}
        entityId={auditEntity.id}
        entityName={auditEntity.name}
      />
    </div>
  );
}

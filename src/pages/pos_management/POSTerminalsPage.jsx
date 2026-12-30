import { useConfirm } from "../../components/ui/ConfirmProvider";
import React, { useEffect, useState } from "react";
import { PageHeader } from "../../components/ui/PageHeader";
import { ListStatsBar } from "../../components/ui/ListLayout";
import { Monitor, Plus, Edit2, Trash2, CheckCircle2, Lock, RefreshCw } from "lucide-react";
import { useAuthStore } from "../../stores/authStore";
import { useToastStore } from "../../stores/toastStore";
import { fetchOutletsFromAPI } from "../../services/api";
import {
  fetchTerminalsAPI,
  createTerminalAPI,
  updateTerminalAPI,
  deleteTerminalAPI,
} from "../../services/posShiftApi";

export function POSTerminalsPage() {
  const confirmAction = useConfirm();
  const user = useAuthStore((state) => state.user);
  const toast = useToastStore();

  const isCashier = user?.role === "cashier" || user?.role === "pos";
  const canManageTerminals = !isCashier;

  const [outlets, setOutlets] = useState([]);
  const [selectedOutletId, setSelectedOutletId] = useState("");
  const [terminals, setTerminals] = useState([]);
  const [loading, setLoading] = useState(false);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingTerminal, setEditingTerminal] = useState(null);
  const [formName, setFormName] = useState("");
  const [formCode, setFormCode] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    loadOutlets();
  }, []);

  useEffect(() => {
    if (selectedOutletId) {
      loadTerminals(selectedOutletId);
    }
  }, [selectedOutletId]);

  const loadOutlets = async () => {
    try {
      const res = await fetchOutletsFromAPI();
      const list = res.data || res.outlets || res || [];
      setOutlets(list);
      if (list.length > 0) {
        const defaultId = user?.outlet_id || list[0].id;
        setSelectedOutletId(defaultId.toString());
      }
    } catch (err) {
      toast.addToast(err.message || "Failed to load outlets", "error");
    }
  };

  const loadTerminals = async (outletId) => {
    setLoading(true);
    try {
      const res = await fetchTerminalsAPI(outletId);
      if (res.success) {
        setTerminals(res.terminals);
      }
    } catch (err) {
      toast.addToast(err.message || "Failed to load terminals", "error");
    } finally {
      setLoading(false);
    }
  };

  const handleOpenCreate = () => {
    if (!canManageTerminals) return;
    setEditingTerminal(null);
    setFormName("");
    setFormCode("");
    setIsModalOpen(true);
  };

  const handleOpenEdit = (term) => {
    if (!canManageTerminals) return;
    setEditingTerminal(term);
    setFormName(term.name);
    setFormCode(term.code || "");
    setIsModalOpen(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!canManageTerminals) return;
    if (!formName.trim()) return;

    setSubmitting(true);
    try {
      if (editingTerminal) {
        await updateTerminalAPI(editingTerminal.id, {
          name: formName.trim(),
          code: formCode.trim(),
        });
        toast.addToast("Terminal updated successfully", "success");
      } else {
        await createTerminalAPI({
          outlet_id: parseInt(selectedOutletId, 10),
          name: formName.trim(),
          code: formCode.trim(),
        });
        toast.addToast("Terminal created successfully", "success");
      }
      setIsModalOpen(false);
      loadTerminals(selectedOutletId);
    } catch (err) {
      toast.addToast(err.message || "Failed to save terminal", "error");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeactivate = async (term) => {
    if (!canManageTerminals) return;
    if (!await confirmAction(`Are you sure you want to deactivate terminal "${term.name}"?`, { title: "Deactivate terminal", confirmText: "Deactivate" })) return;

    try {
      const res = await deleteTerminalAPI(term.id);
      if (res.success) {
        toast.addToast("Terminal deactivated successfully", "success");
        loadTerminals(selectedOutletId);
      }
    } catch (err) {
      toast.addToast(err.message || "Failed to deactivate terminal", "error");
    }
  };

  const activeShiftCount = terminals.filter((t) => t.shifts && t.shifts.length > 0).length;

  return (
    <div className="space-y-3">
      <PageHeader
        title="POS Terminals Management"
        description="Configure register terminals and till counters per outlet."
        action={
          canManageTerminals ? (
            <button
              onClick={handleOpenCreate}
              className="btn-premium-primary"
            >
              <Plus className="w-4 h-4" /> Add New Terminal
            </button>
          ) : null
        }
      />

      <ListStatsBar
        items={[
          { label: "Total Terminals", value: terminals.length },
          { label: "Shift Active", value: activeShiftCount, tone: "warning" },
          { label: "Available", value: terminals.length - activeShiftCount, tone: "success" },
        ]}
      />

      {/* Outlet Selector Bar */}
      <div className="glass-card !p-2.5 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5">
          <label className="text-xs font-semibold text-[var(--ui-muted)] whitespace-nowrap">Outlet:</label>
          <select
            value={selectedOutletId}
            onChange={(e) => setSelectedOutletId(e.target.value)}
            className="rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--ui-text)] min-w-[180px]"
          >
            {outlets.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>
        </div>

        <button
          onClick={() => loadTerminals(selectedOutletId)}
          className="btn-premium-outline !py-1.5 !px-3 text-xs"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} /> Refresh
        </button>
      </div>

      {/* Terminals Table */}
      {loading ? (
        <div className="glass-card p-10 text-center">
          <RefreshCw className="w-6 h-6 text-[var(--ui-accent)] animate-spin mx-auto mb-2" />
          <p className="text-xs text-[var(--ui-muted)]">Loading register terminals...</p>
        </div>
      ) : terminals.length === 0 ? (
        <div className="glass-card p-10 text-center">
          <Monitor className="w-10 h-10 text-[var(--ui-muted)] mx-auto mb-2 opacity-60" />
          <h4 className="font-semibold text-sm mb-1">No Terminals Found</h4>
          <p className="text-xs text-[var(--ui-muted)] mb-3">No POS terminals configured for this outlet yet.</p>
          {canManageTerminals && (
            <button
              onClick={handleOpenCreate}
              className="btn-premium-primary"
            >
              <Plus className="w-4 h-4" /> Add First Terminal
            </button>
          )}
        </div>
      ) : (
        <div className="table-container">
          <div className="overflow-x-auto">
            <table className="premium-table">
              <thead>
                <tr>
                  <th>Terminal</th>
                  <th>Code</th>
                  <th>Shift Status</th>
                  <th>Cashier</th>
                  <th>Opened At</th>
                  {canManageTerminals && <th className="text-right">Actions</th>}
                </tr>
              </thead>
              <tbody>
                {terminals.map((term) => {
                  const activeShift = term.shifts && term.shifts.length > 0 ? term.shifts[0] : null;
                  return (
                    <tr key={term.id}>
                      <td>
                        <div className="flex items-center gap-2 font-semibold text-[var(--ui-text)]">
                          <Monitor className="w-4 h-4 text-[var(--ui-accent)] shrink-0" />
                          <span>{term.name}</span>
                        </div>
                      </td>
                      <td>
                        <span className="px-2 py-0.5 rounded bg-[var(--ui-surface-2)] border border-[var(--ui-border)] font-mono text-[11px] font-semibold">
                          {term.code}
                        </span>
                      </td>
                      <td>
                        {activeShift ? (
                          <span className="status-badge status-warning gap-1">
                            <Lock className="w-3 h-3" /> Shift #{activeShift.id} Active
                          </span>
                        ) : (
                          <span className="status-badge status-success gap-1">
                            <CheckCircle2 className="w-3 h-3" /> Available
                          </span>
                        )}
                      </td>
                      <td className="font-medium">
                        {activeShift ? (activeShift.user?.name || "Staff") : "—"}
                      </td>
                      <td className="text-[var(--ui-muted)] tabular-nums">
                        {activeShift
                          ? new Date(activeShift.opened_at).toLocaleTimeString([], { timeZone: 'Asia/Kuala_Lumpur', hour: "2-digit", minute: "2-digit" })
                          : "—"}
                      </td>
                      {canManageTerminals && (
                        <td className="text-right">
                          <div className="flex items-center justify-end gap-1">
                            <button
                              onClick={() => handleOpenEdit(term)}
                              className="p-2 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                              title="Edit Terminal"
                            >
                              <Edit2 className="w-4 h-4" />
                            </button>
                            <button
                              onClick={() => handleDeactivate(term)}
                              className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
                              title="Deactivate Terminal"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Add / Edit Terminal Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/60 p-4 backdrop-blur-sm overflow-y-auto">
          <div className="relative w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl border border-navy-100 space-y-4 my-8 animate-in fade-in zoom-in-95 duration-200">
            <h3 className="font-black text-lg text-navy-900">
              {editingTerminal ? "Edit Terminal" : "Create New POS Terminal"}
            </h3>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-navy-700 mb-1">
                  Terminal Name *
                </label>
                <input
                  type="text"
                  placeholder="e.g. Main Counter, Register 1"
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-navy-200 bg-white text-navy-900 font-semibold focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-navy-700 mb-1">
                  Terminal Code (Optional)
                </label>
                <input
                  type="text"
                  placeholder="e.g. TERM-01"
                  value={formCode}
                  onChange={(e) => setFormCode(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-xs rounded-xl border border-navy-200 bg-white text-navy-900 font-semibold focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div className="pt-4 border-t border-navy-100 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-navy-200 text-navy-700 text-xs font-bold hover:bg-navy-50 transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-xl shadow-md transition"
                >
                  Save Terminal
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

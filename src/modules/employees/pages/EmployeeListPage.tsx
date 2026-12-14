import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Loader2, Users, Plus, Target, X } from 'lucide-react';
import { EmployeeTable } from '../components/EmployeeTable/EmployeeTable';
import { EmployeeBulkImport } from '../components/EmployeeBulkImport';
import { fetchStaff, deleteEmployee, saveStaffServiceBonus } from '../../../services/api';
import { useToastStore } from '../../../stores/toastStore';
import { ConfirmModal } from '../../../components/ui/Modal';
import { EmptyTable } from '../../../components/ui/EmptyState';

import { ListStatsBar, ListFilterBar } from '../../../components/ui/ListLayout';
import '../styles/employees.css';

interface StaffMember {
  id: string;
  name: string;
  phone: string;
  role: string;
  assignedOutletName: string;
  status?: string;
  hasActiveContract?: boolean;
  contractStatus?: string;
  serviceBonus?: { enabled: boolean; target: number; percent: number; basis: 'salary' | 'services' };
}

const EmployeeListPage: React.FC = () => {
  const navigate = useNavigate();
  const toast = useToastStore();

  const [allEmployees, setAllEmployees] = useState<StaffMember[]>([]);
  const [filteredEmployees, setFilteredEmployees] = useState<StaffMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [filters, setFilters] = useState({ status: '' });
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [employeeToDelete, setEmployeeToDelete] = useState<string | null>(null);
  const [bulkImportOpen, setBulkImportOpen] = useState(false);
  const [bonusEmployee, setBonusEmployee] = useState<StaffMember | null>(null);
  const [bonusForm, setBonusForm] = useState({ enabled: true, target: '50000', percent: '5', basis: 'services' as 'salary' | 'services' });
  const [savingBonus, setSavingBonus] = useState(false);

  // Fetch employees on mount
  useEffect(() => {
    const loadEmployees = async () => {
      try {
        setLoading(true);
        const data = await fetchStaff();
        setAllEmployees(data);
        setFilteredEmployees(data);
      } catch (err) {
        toast.error('Failed to load employees');
      } finally {
        setLoading(false);
      }
    };

    loadEmployees();
  }, []);

  // Apply search and filters
  useEffect(() => {
    let result = [...allEmployees];

    // Apply search
    if (searchQuery.trim()) {
      const query = searchQuery.toLowerCase();
      result = result.filter(
        emp =>
          emp.name.toLowerCase().includes(query) ||
          String(emp.id).toLowerCase().includes(query) ||
          (emp.role || "").toLowerCase().includes(query)
      );
    }

    if (filters.status) {
      result = result.filter(emp => {
        const isEmpActive = emp.hasActiveContract !== false && (emp.status === 'Active' || emp.hasActiveContract);
        if (filters.status === 'Active') {
          return isEmpActive;
        }
        if (filters.status === 'Inactive') {
          return !isEmpActive;
        }
        return emp.status === filters.status;
      });
    }

    setFilteredEmployees(result);
  }, [searchQuery, filters, allEmployees]);

  // Calculate stats from actual data
  const stats = useMemo(() => {
    const total = allEmployees.length;
    const active = allEmployees.filter(e => e.hasActiveContract !== false && (e.status === 'Active' || e.hasActiveContract)).length;
    const inactive = total - active;
    const onLeave = allEmployees.filter(e => e.status === 'On Leave').length;
    // Get unique roles as "departments"
    const uniqueRoles = new Set(allEmployees.map(e => e.role)).size;

    return { total, active, inactive, onLeave, uniqueRoles };
  }, [allEmployees]);

  const handleSearch = (query: string) => {
    setSearchQuery(query);
  };

  const handleFilterChange = (newFilters: { status?: string }) => {
    setFilters(prev => ({ ...prev, ...newFilters }));
  };

  const handleDeleteClick = (id: string) => {
    setEmployeeToDelete(id);
    setDeleteModalOpen(true);
  };

  const openBonus = (employee: StaffMember) => {
    const current = employee.serviceBonus;
    setBonusEmployee(employee);
    setBonusForm({ enabled: current?.enabled ?? true, target: String(current?.target ?? 50000), percent: String(current?.percent ?? 5), basis: current?.basis ?? 'services' });
  };
  const saveBonus = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!bonusEmployee) return;
    setSavingBonus(true);
    try {
      const payload = { enabled: bonusForm.enabled, target: Number(bonusForm.target), percent: Number(bonusForm.percent), basis: bonusForm.basis };
      const saved = await saveStaffServiceBonus(bonusEmployee.id, payload);
      setAllEmployees(rows => rows.map(emp => emp.id === bonusEmployee.id ? { ...emp, serviceBonus: saved } : emp));
      toast.success('Employee bonus target saved. Payroll will use it in salary calculations.');
      setBonusEmployee(null);
    } catch (error) { toast.error(error instanceof Error ? error.message : 'Unable to save bonus target.'); }
    finally { setSavingBonus(false); }
  };

  const handleBulkImport = (newEmployees: StaffMember[]) => {
    setAllEmployees(prev => [...prev, ...newEmployees]);
    setFilteredEmployees(prev => [...prev, ...newEmployees]);
  };

  const handleConfirmDelete = async () => {
    if (!employeeToDelete) return;

    try {
      await deleteEmployee(employeeToDelete);
      setAllEmployees(prev => prev.filter(e => e.id !== employeeToDelete));
      setFilteredEmployees(prev => prev.filter(e => e.id !== employeeToDelete));
      toast.success('Employee removed successfully');
    } catch (err) {
      toast.error('Failed to delete employee');
    } finally {
      setDeleteModalOpen(false);
      setEmployeeToDelete(null);
    }
  };

  if (loading) {
    return (
      <div className="employee-module">
        <header className="module-header">
          <div className="module-title">
            <h1>Employee Management</h1>
            <p>Organize, view, and manage your workforce with ease.</p>
          </div>
        </header>
        <div className="flex min-h-[40vh] flex-col items-center justify-center gap-4">
          <Loader2 className="h-10 w-10 animate-spin text-navy-500" />
          <p className="text-sm font-medium text-navy-500">Loading employees...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="glass-card flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-base font-semibold"><Users className="h-4 w-4 text-[var(--ui-accent)]" /> Employee Management</h1>
          <p className="text-xs text-[var(--ui-muted)]">Organize, view, and manage your workforce with ease.</p>
        </div>
        <button type="button" className="btn-premium-primary" onClick={() => navigate('/staff/add')}><Plus className="h-4 w-4" /> Add Employee</button>
      </div>
      <ListStatsBar
        items={[
          { label: "Total Employees", value: stats.total },
          { label: "Active (Contract)", value: stats.active, tone: "success" },
          { label: "Inactive (No Contract)", value: stats.inactive, tone: "warning" },
          { label: "Unique Roles", value: stats.uniqueRoles, tone: "accent" },
        ]}
      />

      <ListFilterBar
        searchValue={searchQuery}
        onSearchChange={setSearchQuery}
        searchPlaceholder="Search employee name, role or ID..."
        statusOptions={[
          { value: "", label: "All", count: stats.total },
          { value: "Active", label: "Active", count: stats.active },
          { value: "Inactive", label: "Inactive", count: stats.inactive },
          { value: "On Leave", label: "On Leave" },
        ]}
        statusValue={filters.status}
        onStatusChange={(status) => handleFilterChange({ status })}
      />

      {filteredEmployees.length === 0 ? (
        <EmptyTable
          title={searchQuery ? "No matching employees" : "No employees yet"}
          description={
            searchQuery
              ? "Try adjusting your search or filters"
              : "Get started by adding your first employee"
          }
          actionLabel="Add Employee"
          onAction={() => navigate('/staff/add')}
        />
      ) : (
        <EmployeeTable
          employees={filteredEmployees}
          onView={(id) => navigate(`/staff/${id}`)}
          onEdit={(id) => navigate(`/staff/edit/${id}`)}
          onDelete={handleDeleteClick}
          onBonus={openBonus}
        />
      )}

      {bonusEmployee && <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/50 p-4" role="presentation" onMouseDown={e => { if (e.target === e.currentTarget) setBonusEmployee(null); }}>
        <form onSubmit={saveBonus} className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl" role="dialog" aria-modal="true" aria-labelledby="staff-bonus-title">
          <div className="mb-5 flex items-start justify-between"><div><h2 id="staff-bonus-title" className="flex items-center gap-2 text-lg font-bold text-slate-900"><Target className="h-5 w-5 text-amber-500" /> Bonus target</h2><p className="mt-1 text-sm text-slate-500">Individual monthly service goal for {bonusEmployee.name}.</p></div><button type="button" onClick={() => setBonusEmployee(null)} aria-label="Close" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"><X className="h-4 w-4" /></button></div>
          <label className="mb-4 flex items-center gap-3 rounded-xl bg-amber-50 p-3 text-sm font-semibold text-slate-800"><input type="checkbox" checked={bonusForm.enabled} onChange={e => setBonusForm(f => ({ ...f, enabled: e.target.checked }))} /> Enable monthly service bonus</label>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="text-sm font-medium text-slate-700">Monthly service target (₹)<input required type="number" min="0" step="0.01" value={bonusForm.target} onChange={e => setBonusForm(f => ({ ...f, target: e.target.value }))} className="premium-input mt-1 !py-2.5" /></label>
            <label className="text-sm font-medium text-slate-700">Bonus percentage<input required type="number" min="0" max="100" step="0.01" value={bonusForm.percent} onChange={e => setBonusForm(f => ({ ...f, percent: e.target.value }))} className="premium-input mt-1 !py-2.5" /></label>
            <label className="text-sm font-medium text-slate-700 sm:col-span-2">Calculate percentage on<select value={bonusForm.basis} onChange={e => setBonusForm(f => ({ ...f, basis: e.target.value as 'salary' | 'services' }))} className="premium-input mt-1 !py-2.5"><option value="services">Credited service revenue</option><option value="salary">Monthly gross salary</option></select></label>
          </div>
          <p className="mt-4 rounded-lg bg-slate-50 p-3 text-xs leading-relaxed text-slate-600">Once this employee reaches the target, payroll adds {bonusForm.percent || 0}% of the selected basis. Example: ₹50,000 target at 5% of services pays ₹2,500 when credited service revenue reaches ₹50,000.</p>
          <div className="mt-6 flex justify-end gap-2"><button type="button" className="btn-premium-outline" onClick={() => setBonusEmployee(null)}>Cancel</button><button type="submit" disabled={savingBonus} className="btn-premium-primary">{savingBonus ? 'Saving…' : 'Save target'}</button></div>
        </form>
      </div>}

      <ConfirmModal
        isOpen={deleteModalOpen}
        onClose={() => {
          setDeleteModalOpen(false);
          setEmployeeToDelete(null);
        }}
        onConfirm={handleConfirmDelete}
        title="Remove Employee"
        message="Are you sure you want to remove this employee? This action cannot be undone."
        confirmText="Remove"
        cancelText="Cancel"
        variant="danger"
      />

      <EmployeeBulkImport
        isOpen={bulkImportOpen}
        onClose={() => setBulkImportOpen(false)}
        onImport={handleBulkImport}
      />
    </div>
  );
};

export default EmployeeListPage;

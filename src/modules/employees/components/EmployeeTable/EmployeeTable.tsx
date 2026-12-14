import React from 'react';
import { Eye, Edit2, Trash2, Phone, Target } from 'lucide-react';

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
interface EmployeeTableProps {
  employees: StaffMember[];
  onView: (id: string) => void;
  onEdit: (id: string) => void;
  onDelete: (id: string) => void;
  onBonus: (employee: StaffMember) => void;
}

export const EmployeeTable: React.FC<EmployeeTableProps> = ({ employees, onView, onEdit, onDelete, onBonus }) => (
  <div className="table-container">
    <div className="overflow-x-auto">
      <table className="premium-table">
        <thead><tr><th>Employee</th><th>Contact</th><th>Role</th><th>Outlet</th><th>Contract</th><th className="text-right">Actions</th></tr></thead>
        <tbody>
          {employees.map((emp) => {
            const isActive = emp.hasActiveContract !== false && (emp.status === 'Active' || emp.hasActiveContract);
            return (
              <tr key={emp.id} className="transition-colors hover:bg-slate-50/60">
                <td className="px-6 py-4"><div className="font-semibold text-slate-800">{emp.name}</div><div className="text-xs text-slate-400">{emp.id}</div></td>
                <td className="px-6 py-4"><span className="flex items-center gap-1.5 text-slate-700"><Phone className="h-3.5 w-3.5 text-indigo-500" />{emp.phone || '—'}</span></td>
                <td className="px-6 py-4 text-slate-700">{emp.role || '—'}</td>
                <td className="px-6 py-4 text-slate-700">{emp.assignedOutletName || '—'}</td>
                <td className="px-6 py-4"><span className={`inline-flex whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-semibold ${isActive ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-slate-200 bg-slate-100 text-slate-600'}`}>{isActive ? 'Active Contract' : 'No Active Contract'}</span></td>
                <td className="px-6 py-4 text-right"><div className="flex items-center justify-end gap-1">
                  <button type="button" onClick={() => onView(emp.id)} aria-label={`View ${emp.name}`} title="View" className="rounded-lg p-2 text-slate-400 transition-colors hover:bg-indigo-50 hover:text-indigo-600"><Eye className="h-4 w-4" /></button>
                  <button type="button" onClick={() => onEdit(emp.id)} aria-label={`Edit ${emp.name}`} title="Edit" className="rounded-lg p-2 text-slate-400 transition-colors hover:bg-blue-50 hover:text-blue-600"><Edit2 className="h-4 w-4" /></button>
                  <button type="button" onClick={() => onBonus(emp)} aria-label={`Set bonus target for ${emp.name}`} title="Bonus Target" className="rounded-lg p-2 text-slate-400 transition-colors hover:bg-amber-50 hover:text-amber-600"><Target className="h-4 w-4" /></button>
                  <button type="button" onClick={() => onDelete(emp.id)} aria-label={`Delete ${emp.name}`} title="Delete" className="rounded-lg p-2 text-slate-400 transition-colors hover:bg-rose-50 hover:text-rose-600"><Trash2 className="h-4 w-4" /></button>
                </div></td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  </div>
);

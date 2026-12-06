import React, { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { ArrowLeft, Mail, Phone, MapPin, Loader2, Eye } from 'lucide-react';
import { fetchStaffProfile } from '../../../services/api';
import { useToastStore } from '../../../stores/toastStore';
import { ErrorState } from '../../../components/ui/EmptyState';
import { ContractDetailsContent } from '../../contracts/components/ContractDetailsContent';
import { APP_ROLES } from '../../../../shared/appRoles.js';
import '../styles/employees.css';

interface StaffMember {
  id: string | number;
  contractDetails?: any;
  employeeCode?: string;
  name: string;
  firstName?: string;
  middleName?: string;
  lastName?: string;
  phone?: string;
  email?: string;
  personalEmail?: string;
  dob?: string;
  gender?: string;
  maritalStatus?: string;
  marital_status?: string;
  role?: string;
  assignedOutletName?: string;
  biometricCode?: string;
  joiningDate?: string;
  userId?: string | number | null;
  accountEnabled?: boolean;
  onboardingStatus?: string;
  address?: { street?: string; city?: string; state?: string; country?: string; pincode?: string };
  bankDetails?: { accountHolderName?: string; bankName?: string; accountNumber?: string; ifscCode?: string; branchName?: string; accountType?: string };
}

const display = (value?: string | number | null) => value === undefined || value === null || value === '' ? '?' : String(value);
const date = (value?: string) => {
  if (!value) return '?';
  const parsed = new Date(value.slice(0, 10) + 'T00:00:00');
  return Number.isNaN(parsed.getTime()) ? value : parsed.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
};
const countryName = (value?: string) => {
  if (!value) return '?';
  if (value.length !== 2) return value;
  try { return new Intl.DisplayNames(['en'], { type: 'region' }).of(value === 'UK' ? 'GB' : value) || value; }
  catch { return value; }
};

const DetailSection: React.FC<{ title: string; fields: [string, string | number | null | undefined][] }> = ({ title, fields }) => (
  <section className="glass-card space-y-3">
    <h2 className="text-xs font-semibold text-[var(--ui-text)] pb-2 border-b border-[var(--ui-border)]">{title}</h2>
    <dl className="grid gap-x-5 gap-y-3 sm:grid-cols-2">
      {fields.map(([label, value]) => (
        <div key={label} className="min-w-0">
          <dt className="text-[11px] text-[var(--ui-muted)] mb-0.5">{label}</dt>
          <dd className="text-xs font-semibold text-[var(--ui-text)] break-words whitespace-pre-line">{display(value)}</dd>
        </div>
      ))}
    </dl>
  </section>
);

const EmployeeDetailPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const showError = useToastStore(state => state.error);
  const [employee, setEmployee] = useState<StaffMember | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const loadEmployee = async () => {
      setLoading(true);
      setError(null);
      try {
        if (!id) throw new Error('No employee ID provided.');
        const data = await fetchStaffProfile(id);
        if (!cancelled) setEmployee(data);
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load employee.');
          showError('Failed to load employee details');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    loadEmployee();
    return () => { cancelled = true; };
  }, [id, showError]);

  if (loading) return (
    <div className="employee-module flex min-h-[60vh] flex-col items-center justify-center gap-4" role="status">
      <Loader2 className="h-10 w-10 animate-spin text-navy-500" />
      <p className="text-sm font-medium text-navy-500">Loading employee profile...</p>
    </div>
  );
  if (error || !employee) return (
    <div className="employee-module">
      <ErrorState title="Employee not found" description={error || 'The employee you are looking for does not exist.'} onRetry={() => window.location.reload()} />
    </div>
  );

  const name = [employee.firstName, employee.middleName, employee.lastName].filter(Boolean).join(' ') || employee.name;
  const initials = name.split(/\s+/).filter(Boolean).map(part => part[0]).join('').slice(0, 2).toUpperCase();
  const role = APP_ROLES.find(option => option.value === employee.role)?.label || employee.role;
  const address = employee.address || {};
  const bank = employee.bankDetails || {};
  const accountStatus = !employee.userId ? 'Not linked' : employee.accountEnabled === undefined ? 'Unavailable' : employee.accountEnabled ? 'Enabled' : 'Disabled';

  return (
    <div className="space-y-3.5">
      {/* Compact Header Card */}
      <div className="glass-card flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => navigate('/staff')}
            className="btn-premium-outline !px-2.5 !py-1.5 text-xs shrink-0"
          >
            <ArrowLeft size={14} /> Back
          </button>
          <div className="min-w-0">
            <h1 className="text-base font-semibold text-[var(--ui-text)] truncate">{name}</h1>
            <p className="text-xs text-[var(--ui-muted)] truncate">
              {display(role)} · {display(employee.employeeCode)}
            </p>
          </div>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--ui-border)] bg-[var(--ui-surface-2)] px-3 py-1 text-xs font-semibold text-[var(--ui-muted)]">
          <Eye size={13} /> Read only
        </span>
      </div>

      {/* 12-Column Split */}
      <div className="grid items-start gap-3.5 lg:grid-cols-12">
        <aside className="lg:col-span-4 glass-card text-center space-y-3 lg:sticky lg:top-16">
          <div className="w-16 h-16 rounded-full bg-[var(--ui-accent-soft)] text-[var(--ui-accent)] mx-auto flex items-center justify-center text-lg font-bold">
            {initials}
          </div>
          <div>
            <h2 className="text-sm font-semibold text-[var(--ui-text)] break-words">{name}</h2>
            <p className="text-xs text-[var(--ui-muted)] mt-0.5">{display(role)}</p>
            <p className="text-[11px] text-[var(--ui-muted)] font-mono mt-0.5">{display(employee.employeeCode)}</p>
          </div>
          <div className="text-left border-t border-[var(--ui-border)] pt-3 space-y-2 text-xs">
            <p className="flex items-start gap-2.5 text-[var(--ui-text)]"><Phone size={14} className="shrink-0 mt-0.5 text-[var(--ui-muted)]" /><span className="break-all tabular-nums">{display(employee.phone)}</span></p>
            <p className="flex items-start gap-2.5 text-[var(--ui-text)]"><Mail size={14} className="shrink-0 mt-0.5 text-[var(--ui-muted)]" /><span className="break-all">{display(employee.personalEmail)}</span></p>
            <p className="flex items-start gap-2.5 text-[var(--ui-text)]"><MapPin size={14} className="shrink-0 mt-0.5 text-[var(--ui-muted)]" /><span className="break-words">{display(employee.assignedOutletName)}</span></p>
          </div>
        </aside>

        <div className="lg:col-span-8 flex min-w-0 flex-col gap-3.5">
          <DetailSection title="Personal Information" fields={[
            ['First Name', employee.firstName], ['Middle Name', employee.middleName], ['Last Name', employee.lastName],
            ['Personal Email', employee.personalEmail], ['Phone Number', employee.phone], ['Date of Birth', date(employee.dob)],
            ['Gender', employee.gender], ['Marital Status', employee.maritalStatus || employee.marital_status],
          ]} />
          <DetailSection title="Employment Details" fields={[
            ['Employee Code', employee.employeeCode], ['App User Role', role], ['Assigned Outlet', employee.assignedOutletName],
            ['Joining Date', date(employee.joiningDate)], ['Biometric Code', employee.biometricCode],
          ]} />
          <DetailSection title="System Access" fields={[
            ['Login Email', employee.userId ? employee.email : undefined], ['Account Status', accountStatus],
          ]} />
          <DetailSection title="Address" fields={[
            ['Street', address.street], ['City', address.city], ['State / Province', address.state],
            ['Country', countryName(address.country)], ['Pincode / ZIP', address.pincode],
          ]} />
          <section className="glass-card space-y-1">
            <h2 className="text-xs font-semibold text-[var(--ui-text)]">Linked Contract</h2>
            <p className="text-xs text-[var(--ui-muted)]">
              {employee.contractDetails ? 'Saved settings from the active contract, or the latest contract when none is active.' : 'No contract linked to this employee.'}
            </p>
          </section>
          {employee.contractDetails && <ContractDetailsContent contract={employee.contractDetails} />}
          <DetailSection title="Bank Details" fields={[
            ['Account Holder Name', bank.accountHolderName], ['Bank Name', bank.bankName], ['Account Number', bank.accountNumber],
            ['IFSC / SWIFT Code', bank.ifscCode], ['Branch Name', bank.branchName], ['Account Type', bank.accountType],
          ]} />
        </div>
      </div>
    </div>
  );
};

export default EmployeeDetailPage;

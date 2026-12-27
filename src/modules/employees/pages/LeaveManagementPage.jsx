import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { CalendarRange, Plus, ShieldCheck, X } from 'lucide-react';
import { useAuthStore } from '../../../stores/authStore';
import { cancelLeaveRequest, createLeaveRequest, fetchLeaveContext, fetchLeaveRequests, reviewLeaveRequest } from '../../../services/api';
import { PageHeader } from '../../../components/ui/PageHeader';
import { ListStatsBar, ListFilterBar } from '../../../components/ui/ListLayout';

const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kuala_Lumpur' }).format(new Date());
const field = 'w-full rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface)] px-3 py-2 text-xs font-medium text-[var(--ui-text)] focus:border-[var(--ui-accent)] focus:outline-none';
const labelCls = 'mb-1 block text-xs font-semibold uppercase tracking-wider text-[var(--ui-muted)]';

const statusBadge = {
  pending: 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20',
  approved: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20',
  rejected: 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/20',
  cancelled: 'bg-[var(--ui-surface-2)] text-[var(--ui-muted)] border-[var(--ui-border)]',
};

export default function LeaveManagementPage() {
  const user = useAuthStore(state => state.user);
  const admin = ['admin', 'super_admin'].includes(user?.role);
  const location = useLocation();
  const [form, setForm] = useState({ staffId: location.state?.staffId || '', leaveTypeId: '', startDate: today(), endDate: today(), duration: 'full', reason: '' });
  const [mode, setMode] = useState('single');
  const [open, setOpen] = useState(Boolean(location.state?.apply));
  const [context, setContext] = useState(null);
  const [requests, setRequests] = useState([]);
  const [all, setAll] = useState(admin);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const loadContext = useCallback(() => fetchLeaveContext({ ...(form.staffId && admin ? { staffId: form.staffId } : {}), date: form.startDate }), [admin, form.staffId, form.startDate]);
  const refresh = useCallback(async () => {
    const [c, r] = await Promise.all([loadContext(), fetchLeaveRequests(all)]);
    setContext(c); setRequests(r);
  }, [loadContext, all]);

  useEffect(() => {
    let active = true;
    setContext(null);
    Promise.all([loadContext(), fetchLeaveRequests(all)]).then(([c, r]) => { if (active) { setContext(c); setRequests(r); } }).catch(e => { if (active) setError(e.message); });
    return () => { active = false; };
  }, [loadContext, all]);

  const update = (key, value) => setForm(f => ({ ...f, [key]: value, ...(key === 'startDate' && value > f.endDate ? { endDate: value } : {}), ...(['staffId', 'startDate'].includes(key) ? { leaveTypeId: '' } : {}) }));

  const submit = async event => {
    event.preventDefault(); setBusy(true); setError(''); setMessage('');
    try {
      await createLeaveRequest({ ...form, endDate: mode === 'single' ? form.startDate : form.endDate, ...(admin ? {} : { staffId: undefined }) });
      setMessage('Leave request submitted. It is pending admin approval.'); setForm(f => ({ ...f, reason: '' })); setOpen(false); await refresh();
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  };

  const review = async (id, decision) => {
    const note = decision === 'rejected' ? window.prompt('Optional reason for rejection:', '') : '';
    if (note === null) return;
    setBusy(true); setError(''); setMessage('');
    try { await reviewLeaveRequest(id, decision, note); setMessage(`Request ${decision}.`); await refresh(); }
    catch (e) { setError(e.message); } finally { setBusy(false); }
  };

  const cancel = async (id, status) => {
    let reason = '';
    if (status === 'approved') {
      reason = window.prompt('Enter a reason for cancelling this approved leave:', '');
      if (reason === null) return;
      if (!reason.trim()) { setError('A reason is required to cancel approved leave.'); return; }
    } else if (!window.confirm('Cancel this pending leave request?')) return;
    setBusy(true); setError(''); setMessage('');
    try { await cancelLeaveRequest(id, reason); setMessage('Request cancelled.'); await refresh(); }
    catch (e) { setError(e.message); } finally { setBusy(false); }
  };

  const counts = useMemo(() => ({
    total: requests.length,
    pending: requests.filter(r => r.status === 'pending').length,
    approved: requests.filter(r => r.status === 'approved').length,
    rejected: requests.filter(r => r.status === 'rejected').length,
    cancelled: requests.filter(r => r.status === 'cancelled').length,
  }), [requests]);

  const filteredRequests = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return requests.filter(r => {
      if (statusFilter && r.status !== statusFilter) return false;
      if (!q) return true;
      return (
        (r.staffName || '').toLowerCase().includes(q) ||
        (r.leaveTypeName || '').toLowerCase().includes(q) ||
        (r.reason || '').toLowerCase().includes(q)
      );
    });
  }, [requests, searchQuery, statusFilter]);

  return (
    <div className="space-y-3">
      <PageHeader
        eyebrow="Team & HR"
        title="Leave management"
        description="View requests, contract balances and approval status."
        action={
          <button
            type="button"
            className="btn-premium-primary"
            onClick={() => { setError(''); setOpen(true); }}
          >
            <Plus size={16} />
            Apply Leave
          </button>
        }
      />

      {!open && error && <div role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs font-semibold text-rose-600 dark:text-rose-400">{error}</div>}
      {message && <div role="status" className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs font-semibold text-emerald-600 dark:text-emerald-400">{message}</div>}

      <ListStatsBar
        items={[
          { label: 'Total Requests', value: counts.total },
          { label: 'Pending Approval', value: counts.pending, tone: 'warning' },
          { label: 'Approved', value: counts.approved, tone: 'success' },
          { label: 'Rejected / Cancelled', value: counts.rejected + counts.cancelled, tone: 'danger' },
        ]}
      />

      {/* Contract Balances Strip */}
      <section className="glass-card !p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
          <h2 className="text-sm font-bold text-[var(--ui-text)]">
            Contract balances {context?.contract && <span className="text-xs font-normal text-[var(--ui-muted)]">({context.contract.code})</span>}
          </h2>
          <span className="text-xs text-[var(--ui-muted)]">
            Earlier attendance records have no leave type and are not included in these balances.
          </span>
        </div>
        {context?.balances?.length > 0 ? (
          <div className="grid gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
            {context.balances.map(b => (
              <div key={b.id} className="rounded-xl border border-[var(--ui-border)] bg-[var(--ui-surface-2)] p-3">
                <div className="text-xs font-bold text-[var(--ui-text)]">{b.name}</div>
                <div className="mt-1 text-xs text-[var(--ui-muted)] tabular-nums">
                  <span className="font-semibold text-[var(--ui-accent)]">{b.remaining}</span> remaining · {b.used} approved · {b.entitlement} entitled
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-xs text-[var(--ui-muted)]">
            {!context?.contract ? 'No active contract for the selected employee and date.' : 'No leave allocations configured on this contract.'}
          </p>
        )}
      </section>

      <ListFilterBar
        searchValue={searchQuery}
        onSearchChange={setSearchQuery}
        searchPlaceholder="Search by employee, leave type or reason..."
        statusOptions={[
          { value: '', label: 'All', count: counts.total },
          { value: 'pending', label: 'Pending', count: counts.pending },
          { value: 'approved', label: 'Approved', count: counts.approved },
          { value: 'rejected', label: 'Rejected', count: counts.rejected },
          { value: 'cancelled', label: 'Cancelled', count: counts.cancelled },
        ]}
        statusValue={statusFilter}
        onStatusChange={setStatusFilter}
        rightSlot={
          admin && (
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-[var(--ui-text)] cursor-pointer select-none px-1">
              <input
                type="checkbox"
                checked={all}
                onChange={e => setAll(e.target.checked)}
                className="h-3.5 w-3.5 rounded accent-[var(--ui-accent)]"
              />
              Show all employees
            </label>
          )
        }
      />

      {/* Leave History Table */}
      <div className="glass-card !p-0 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[var(--ui-border)] bg-[var(--ui-surface-2)] text-[11px] font-bold uppercase tracking-wider text-[var(--ui-muted)]">
              <tr>
                <th className="px-4 py-3">Employee</th>
                <th className="px-4 py-3">Leave type</th>
                <th className="px-4 py-3">Dates</th>
                <th className="px-4 py-3">Days</th>
                <th className="px-4 py-3">Reason</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--ui-border)]">
              {filteredRequests.map(r => (
                <tr key={r.id} className="hover:bg-[var(--ui-surface-2)]/60 transition-colors">
                  <td className="px-4 py-3 font-semibold text-[var(--ui-text)]">{r.staffName}</td>
                  <td className="px-4 py-3 text-[var(--ui-text)]">{r.leaveTypeName}</td>
                  <td className="px-4 py-3 whitespace-nowrap tabular-nums text-[var(--ui-muted)]">{r.start_date} – {r.end_date}</td>
                  <td className="px-4 py-3 font-semibold tabular-nums text-[var(--ui-text)]">{r.days}</td>
                  <td className="px-4 py-3 text-[var(--ui-text)] max-w-xs">
                    <div>{r.reason}</div>
                    {r.review_note && (
                      <div className="mt-0.5 text-[11px] text-[var(--ui-muted)]">
                        {r.status === 'cancelled' ? 'Cancellation reason' : 'Review'}: {r.review_note}
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <span className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-semibold capitalize ${statusBadge[r.status] || statusBadge.cancelled}`}>
                      {r.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="flex justify-end gap-2.5">
                      {r.status === 'pending' && admin && Number(r.staff_id) !== Number(context?.ownStaffId) && (
                        <>
                          <button disabled={busy} className="font-semibold text-emerald-600 dark:text-emerald-400 hover:underline disabled:opacity-50" onClick={() => review(r.id, 'approved')}>Approve</button>
                          <button disabled={busy} className="font-semibold text-rose-600 dark:text-rose-400 hover:underline disabled:opacity-50" onClick={() => review(r.id, 'rejected')}>Reject</button>
                        </>
                      )}
                      {(r.status === 'pending' || (r.status === 'approved' && admin && Number(r.staff_id) !== Number(context?.ownStaffId))) && (
                        <button disabled={busy} className="font-semibold text-[var(--ui-muted)] hover:text-[var(--ui-text)] hover:underline disabled:opacity-50" onClick={() => cancel(r.id, r.status)}>Cancel</button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!filteredRequests.length && (
            <p className="py-10 text-center text-xs text-[var(--ui-muted)]">
              {requests.length ? 'No leave requests match the current filter.' : 'No leave requests yet.'}
            </p>
          )}
        </div>
      </div>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/50 p-4 backdrop-blur-sm" onClick={() => !busy && setOpen(false)}>
          <div role="dialog" aria-modal="true" aria-labelledby="leave-title" className="relative my-8 w-full max-w-lg overflow-hidden rounded-2xl border border-[var(--ui-border)] bg-[var(--ui-surface)] shadow-2xl" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-[var(--ui-border)] bg-[var(--ui-surface-2)] px-5 py-4">
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--ui-accent-soft)] text-[var(--ui-accent)]">
                  <CalendarRange className="h-5 w-5" />
                </div>
                <div>
                  <h2 id="leave-title" className="text-sm font-bold text-[var(--ui-text)]">Apply Employee Leave</h2>
                  <p className="text-xs text-[var(--ui-muted)]">Validated against the employee's contract and leave balance</p>
                </div>
              </div>
              <button type="button" aria-label="Close" disabled={busy} onClick={() => setOpen(false)} className="rounded-lg p-1 text-[var(--ui-muted)] hover:text-[var(--ui-text)]">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={submit} className="space-y-3.5 p-5">
              <div>
                <label className={labelCls}>Employee</label>
                {admin ? (
                  <select className={field} value={form.staffId} onChange={e => update('staffId', e.target.value)}>
                    <option value="">My employee record</option>
                    {context?.staffList?.map(s => <option key={s.id} value={s.id}>{s.first_name} {s.last_name}</option>)}
                  </select>
                ) : (
                  <div className={`${field} bg-[var(--ui-surface-2)]`}>{context?.staff ? `${context.staff.first_name} ${context.staff.last_name}` : 'Your linked employee record'}</div>
                )}
              </div>
              {context?.contract ? (
                <div className="rounded-xl border border-[var(--ui-border)] bg-[var(--ui-accent-soft)]/50 p-3 text-xs text-[var(--ui-text)]">
                  <div className="flex items-center gap-2 font-bold"><ShieldCheck className="h-4 w-4 text-[var(--ui-accent)]" /> Contract: {context.contract.code}</div>
                  <p className="mt-1 text-[var(--ui-muted)]">Validity: {context.contract.startDate} to {context.contract.endDate || 'Ongoing'}</p>
                </div>
              ) : (
                <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-700 dark:text-amber-300">No active contract found for this date. Your login must be linked to an employee record.</div>
              )}
              <div>
                <label className={labelCls} htmlFor="leave-type">Leave Type (Contract Allocation) *</label>
                <select id="leave-type" required className={field} value={form.leaveTypeId} onChange={e => update('leaveTypeId', e.target.value)}>
                  <option value="">Select leave type</option>
                  {context?.balances?.map(b => <option key={b.id} value={b.id}>{b.name} — {b.remaining} days remaining{b.documentRequired ? ' (document required)' : ''}</option>)}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <span className={labelCls}>Leave Mode</span>
                  <div className="grid grid-cols-2 rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface-2)] p-0.5">
                    {[['single', 'Single Day'], ['range', 'Date Range']].map(([v, text]) => (
                      <button type="button" key={v} onClick={() => setMode(v)} className={`rounded-md py-1 text-xs font-semibold ${mode === v ? 'bg-[var(--ui-surface)] text-[var(--ui-accent)] shadow-xs' : 'text-[var(--ui-muted)]'}`}>{text}</button>
                    ))}
                  </div>
                </div>
                <div>
                  <span className={labelCls}>Duration</span>
                  <div className="grid grid-cols-2 rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface-2)] p-0.5">
                    {[['full', 'Full Day'], ['half', 'Half Day (0.5)']].map(([v, text]) => (
                      <button type="button" key={v} onClick={() => update('duration', v)} className={`rounded-md py-1 text-xs font-semibold ${form.duration === v ? 'bg-[var(--ui-surface)] text-[var(--ui-accent)] shadow-xs' : 'text-[var(--ui-muted)]'}`}>{text}</button>
                    ))}
                  </div>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <label className={labelCls}>
                  {mode === 'single' ? 'Leave Date' : 'Start Date'} *
                  <input required type="date" className={`${field} mt-1`} value={form.startDate} onChange={e => update('startDate', e.target.value)} />
                </label>
                {mode === 'range' && (
                  <label className={labelCls}>
                    End Date *
                    <input required type="date" min={form.startDate} className={`${field} mt-1`} value={form.endDate} onChange={e => update('endDate', e.target.value)} />
                  </label>
                )}
              </div>
              <label className={labelCls}>
                Reason *
                <textarea required maxLength={2000} rows={2} className={`${field} mt-1`} value={form.reason} onChange={e => update('reason', e.target.value)} placeholder="e.g. Medical emergency, family function" />
              </label>
              <p className="rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface-2)] p-2.5 text-xs text-[var(--ui-muted)]">Your request will remain pending until an admin reviews it. The balance changes only after approval.</p>
              {error && <div role="alert" className="rounded-lg bg-rose-500/10 p-2.5 text-xs font-semibold text-rose-600 dark:text-rose-400">{error}</div>}
              <div className="flex justify-end gap-2 pt-1">
                <button type="button" disabled={busy} className="btn-premium-outline" onClick={() => setOpen(false)}>Cancel</button>
                <button className="btn-premium-primary" disabled={busy || !context?.contract}>Submit Request</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

import { useCallback, useEffect, useState } from 'react';
import { PayrollRecords } from './PayrollRecords';
import { useAuthStore } from '../../../stores/authStore';
import { Link } from 'react-router-dom';
import { Calculator, CalendarDays, CheckCircle2, ChevronLeft, ClipboardList, Download, FileCheck2, Info, Loader2, Plus, Save, Search, Settings2, ShieldCheck, Trash2, Users, Wallet, X } from 'lucide-react';
import { fetchPayroll, fetchSalaryCalculation, previewSalary, saveSalaryCalculation, fetchOutletsFromAPI } from '../../../services/api';
import { formatCurrency } from '../../../utils/format';

const control = 'rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-navy-900 outline-none focus:border-navy-500 focus:ring-2 focus:ring-navy-100 disabled:opacity-50';
const action = 'inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-50';
const primary = `${action} bg-navy-900 text-white hover:bg-navy-800`;
const secondary = `${action} border border-slate-200 bg-white text-navy-900 hover:bg-slate-50`;
const previousMonth = () => { const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kuala_Lumpur', year: 'numeric', month: '2-digit' }).formatToParts(new Date()); const d = new Date(Date.UTC(Number(parts.find(p => p.type === 'year').value), Number(parts.find(p => p.type === 'month').value) - 2, 1)); return d.toISOString().slice(0, 7); };
const monthLabel = month => new Date(`${month}-01T12:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'Asia/Kuala_Lumpur' });
const titles = { present: 'Present', half_day: 'Half day', absent: 'Absent', not_marked: 'Unmarked', paid_leave: 'Paid leave', unpaid_leave: 'Unpaid leave', holiday: 'Holiday', weekly_off: 'Weekly off', no_contract: 'No contract' };
const colors = { present: 'border-emerald-100 bg-emerald-50 text-emerald-800', half_day: 'border-amber-100 bg-amber-50 text-amber-800', absent: 'border-rose-100 bg-rose-50 text-rose-800', not_marked: 'border-orange-200 bg-orange-50 text-orange-800', paid_leave: 'border-blue-100 bg-blue-50 text-blue-800', unpaid_leave: 'border-rose-100 bg-rose-50 text-rose-800', holiday: 'border-violet-100 bg-violet-50 text-violet-800', weekly_off: 'border-slate-100 bg-slate-50 text-slate-500', no_contract: 'border-slate-100 bg-white text-slate-400' };
function Badge({ status }) { return <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${status === 'finalized' ? 'bg-emerald-50 text-emerald-800' : status === 'draft' ? 'bg-amber-50 text-amber-800' : 'bg-slate-100 text-slate-600'}`}>{status === 'not_calculated' ? 'Not calculated' : status === 'paid' ? 'Paid' : status === 'finalized' ? 'Approved' : status === 'preview' ? 'Preview' : 'Draft'}</span>; }
function Stat({ icon: Icon, label, value, color = 'text-navy-800', accent = 'bg-navy-50' }) { return <div className="rounded-2xl border border-slate-100 bg-white p-4 shadow-sm"><div className="flex items-center justify-between gap-2"><span className="text-sm text-slate-500">{label}</span><span className={`rounded-lg p-2 ${accent}`}><Icon className={`h-4 w-4 ${color}`} /></span></div><p className={`mt-2 text-xl font-bold tabular-nums ${color}`}>{value}</p></div>; }
function EmployeeCalculation({ entry, busy, onRecalculate, onSave }) {
  const c = entry.calculation;
  const [daily, setDaily] = useState(false), [adjusting, setAdjusting] = useState(false), [adjustments, setAdjustments] = useState(c.adjustments || []);
  const [adjustmentError, setAdjustmentError] = useState('');
  const adjustmentsDirty = JSON.stringify(adjustments) !== JSON.stringify(c.adjustments || []);
  const applyAdjustments = async () => {
    if (adjustments.length > 30) { setAdjustmentError('Use at most 30 adjustments.'); return; }
    for (const a of adjustments) {
      if (!a.name.trim() || !a.reason.trim()) { setAdjustmentError('Enter a name and reason for each adjustment.'); return; }
      if (!/^(?:\d+)(?:\.\d{1,2})?$/.test(String(a.amount)) || Number(a.amount) <= 0) { setAdjustmentError('Enter an amount greater than zero with at most two decimal places.'); return; }
    }
    setAdjustmentError('');
    if (await onRecalculate(adjustments)) setAdjusting(false);
  };
  const firstDay = new Date(`${c.month}-01T00:00:00Z`).getUTCDay();
  const summary = [['Calendar days', c.summary.calendarDays], ['Contract-covered days', c.summary.coveredDays], ['Present', c.summary.counts.present || 0], ['Half days', c.summary.counts.half_day || 0], ['Paid leave', c.summary.counts.paid_leave || 0], ['Unpaid leave', c.summary.counts.unpaid_leave || 0], ['Absent', c.summary.counts.absent || 0], ['Weekly offs', c.summary.counts.weekly_off || 0], ['Holidays', c.summary.counts.holiday || 0], ['Payable units', c.summary.payableUnits], ['Worked hours', c.summary.workedHours], ['Scheduled hours', c.summary.scheduledHours]];
  const locked = entry.status === 'finalized';
  return <article className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
    <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-slate-50/60 px-5 py-4"><div className="flex items-center gap-3"><div className="flex h-11 w-11 items-center justify-center rounded-xl bg-navy-100 font-bold text-navy-800">{c.employee.name.split(' ').map(n => n[0]).slice(0, 2).join('')}</div><div><h2 className="font-bold text-navy-900">{c.employee.name}</h2><p className="text-xs text-slate-500">{c.employee.code} · {monthLabel(c.month)}</p></div><Badge status={entry.payment ? 'paid' : entry.status || 'preview'} /></div><div className="flex flex-wrap gap-2">{!locked && <><button className={secondary} disabled={busy} onClick={() => setAdjusting(v => !v)}><Settings2 className="h-4 w-4" /> Adjust</button><button className={secondary} disabled={busy || adjustmentsDirty || !entry.sourceHash} title={!entry.sourceHash ? "Refresh the saved calculation first" : adjustmentsDirty ? "Recalculate adjustments before saving" : undefined} onClick={() => onSave(false)}><Save className="h-4 w-4" /> Save draft</button><button className={primary} disabled={busy || adjustmentsDirty || !entry.sourceHash || !!c.issues.length} title={!entry.sourceHash ? "Refresh the saved calculation first" : adjustmentsDirty ? "Recalculate adjustments before finalizing" : undefined} onClick={() => onSave(true)}><ShieldCheck className="h-4 w-4" /> Finalize</button></>}</div></header>
    <div className="space-y-5 p-5">
      <div className="grid gap-6 lg:grid-cols-3"><section><h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-navy-900"><CalendarDays className="h-4 w-4" /> Attendance summary</h3><dl className="space-y-2">{summary.map(([name, value]) => <div key={name} className="flex justify-between gap-3 text-sm"><dt className="text-slate-500">{name}</dt><dd className="font-semibold tabular-nums text-navy-900">{value}</dd></div>)}</dl></section>
      {[['Earnings breakdown', c.earnings, c.totals.earnings, false], ['Deductions breakdown', c.deductions, c.totals.deductions, true]].map(([title, lines, total, deduct]) => <section key={title} className="flex flex-col"><h3 className="mb-3 text-sm font-bold text-navy-900">{title}</h3><div className="flex-1 space-y-3">{lines.length ? lines.map((line, i) => <div key={i} className={`rounded-lg p-2 ${line.adjustment ? 'bg-blue-50/60' : deduct ? 'bg-rose-50/40' : 'bg-slate-50/60'}`}><div className="flex items-start justify-between gap-3 text-sm"><span className="font-medium text-navy-900">{line.name}<small className="block text-slate-500">{line.basis}</small></span><span className={`shrink-0 font-semibold tabular-nums ${deduct ? 'text-rose-600' : 'text-emerald-700'}`}>{deduct ? '−' : '+'}{formatCurrency(line.amount)}</span></div></div>) : <p className="text-sm text-slate-500">No components</p>}</div><div className={`mt-4 flex justify-between border-t pt-3 text-sm font-bold ${deduct ? 'text-rose-600' : 'text-emerald-700'}`}><span>Total {deduct ? 'deductions' : 'earnings'}</span><span>{formatCurrency(total)}</span></div></section>)}</div>
      {adjustmentsDirty && !locked && <p role="status" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">Recalculate your adjustments before saving or finalizing this salary.</p>}
      {adjusting && !locked && <section className="space-y-3 rounded-xl border border-blue-100 bg-blue-50/40 p-4"><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold text-navy-900">Bonus and extra deductions</h3><div className="flex flex-wrap gap-2"><button className={secondary} disabled={busy || adjustments.length >= 30} onClick={() => setAdjustments(a => [...a, { type: 'earning', name: 'Bonus', amount: '', reason: '' }])}><Plus className="h-4 w-4" /> Add bonus</button><button className={secondary} disabled={busy || adjustments.length >= 30} onClick={() => setAdjustments(a => [...a, { type: 'deduction', name: 'Extra deduction', amount: '', reason: '' }])}><Plus className="h-4 w-4" /> Add extra deduction</button></div></div><p className="text-sm text-slate-500">Enter verified amounts and a reason for each adjustment. Recalculate to apply them to the salary preview.</p>{adjustmentError && <p role="alert" className="text-sm text-rose-700">{adjustmentError}</p>}{adjustments.map((a, i) => <div key={i} className="grid gap-2 md:grid-cols-[150px_1fr_120px_1.5fr_36px]">{[['type', 'select'], ['name', 'Name'], ['amount', 'Amount'], ['reason', 'Reason / reference']].map(([key, hint]) => key === 'type' ? <select key={key} aria-label="Adjustment type" className={control} value={a.type} onChange={e => setAdjustments(rows => rows.map((r, k) => k === i ? { ...r, type: e.target.value, name: ['Bonus', 'Extra deduction'].includes(r.name) ? (e.target.value === 'earning' ? 'Bonus' : 'Extra deduction') : r.name } : r))}><option value="earning">Bonus / earning</option><option value="deduction">Extra deduction</option></select> : <input key={key} aria-label={hint} placeholder={hint} type={key === 'amount' ? 'number' : 'text'} min={key === 'amount' ? '0.01' : undefined} step={key === 'amount' ? '.01' : undefined} maxLength={key === 'name' ? 150 : key === 'reason' ? 1000 : undefined} className={control + ' min-w-0'} value={a[key]} onChange={e => setAdjustments(rows => rows.map((r, k) => k === i ? { ...r, [key]: e.target.value } : r))} />)}<button aria-label="Remove adjustment" className="text-rose-600" onClick={() => setAdjustments(rows => rows.filter((_, k) => k !== i))}><Trash2 className="h-4 w-4" /></button></div>)}<button className={primary} disabled={busy} onClick={applyAdjustments}>Recalculate with adjustments</button></section>}
      <section className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-4"><h3 className="mb-3 text-sm font-bold text-navy-900">Final calculation</h3><div className="space-y-2 text-sm"><div className="flex justify-between"><span className="text-slate-600">Total earnings</span><span className="font-semibold text-emerald-700">{formatCurrency(c.totals.earnings)}</span></div><div className="flex justify-between"><span className="text-slate-600">Total deductions</span><span className="font-semibold text-rose-600">−{formatCurrency(c.totals.deductions)}</span></div><div className="flex justify-between border-t border-emerald-200 pt-3 text-base font-bold text-navy-900"><span>Net salary {locked ? '' : '(preview)'}</span><span>{formatCurrency(c.totals.net)}</span></div></div></section>
      <section><h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-navy-900"><CalendarDays className="h-4 w-4" /> Daily attendance breakdown</h3><div className="overflow-x-auto"><div className="min-w-[580px]"><div className="mb-2 grid grid-cols-7 gap-1.5 text-center text-xs font-semibold text-slate-500">{['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map(d => <div key={d}>{d}</div>)}</div><div className="grid grid-cols-7 gap-1.5">{Array.from({ length: firstDay }, (_, i) => <div key={`empty${i}`} />)}{c.ledger.map(d => <div key={d.date} title={`${d.date} · ${d.contractCode || 'No contract'} · ${d.workedMinutes} / ${d.scheduledMinutes} minutes · unpaid deduction ${formatCurrency(d.loss)}`} className={`min-h-[80px] rounded-lg border p-2 text-center ${colors[d.status] || colors.not_marked}`}><div className="text-xs font-semibold">{Number(d.date.slice(-2))}</div><div className="mt-1 text-xs font-semibold">{titles[d.status] || d.status}</div>{d.scheduledMinutes > 0 && <div className="mt-1 text-[11px] opacity-80">{Math.floor(d.workedMinutes / 60)}h {Math.round(d.workedMinutes % 60)}m</div>}{d.leaveName && <div className="text-[11px]">{d.leaveName}</div>}</div>)}</div></div></div><div className="mt-3 flex flex-wrap gap-3 text-xs text-slate-500">{Object.keys(c.summary.counts).map(key => <span key={key} className="inline-flex items-center gap-1"><span className={`h-2.5 w-2.5 rounded border ${colors[key]}`} />{titles[key] || key}</span>)}</div><button className="mt-4 text-sm font-semibold text-navy-700 hover:underline" onClick={() => setDaily(v => !v)}>{daily ? 'Hide' : 'Show'} daily calculation details</button>{daily && <div className="mt-3 overflow-x-auto"><table className="w-full text-left text-sm"><thead className="bg-slate-50 text-xs text-slate-500"><tr>{['Date','Contract','Status','Paid fraction','Minutes worked / scheduled','Contract earnings','Unpaid deduction'].map(v => <th className="p-2" key={v}>{v}</th>)}</tr></thead><tbody>{c.ledger.map(d => <tr key={d.date} className="border-b border-slate-100"><td className="whitespace-nowrap p-2">{d.date}</td><td className="p-2 text-xs">{d.contractCode || '—'}</td><td className="p-2">{titles[d.status]}</td><td className="p-2">{d.factor}</td><td className="p-2">{Math.round(d.workedMinutes)} / {d.scheduledMinutes}</td><td className="p-2">{formatCurrency(d.earnings)}</td><td className="p-2 text-rose-600">{formatCurrency(d.loss)}</td></tr>)}</tbody></table></div>}</section>
      {c.commissions?.length > 0 && <details className="rounded-xl border p-3 text-sm"><summary>Service commission details</summary>
        {c.commissions.map(item => <p key={item.lineId}>Bill #{item.billId} · {item.service} · {item.share}% share · {formatCurrency(item.amount)}</p>)}</details>}
      <details className="rounded-xl border border-slate-100 p-3"><summary className="cursor-pointer text-sm font-semibold text-navy-900">Contract sources and calculation notes</summary><div className="mt-3 space-y-2 text-sm text-slate-500">{c.segments.map(s => <p key={s.contractId}>{s.code}, version {s.version}: {s.from} to {s.to}. Divisor: {s.divisor}; {s.days} covered calendar days.</p>)}<p>Salary divisor: {c.policy.divisor} · Attendance method: {c.policy.shortHours} · Percentage deductions: attendance-adjusted {c.policy.deductionBase} · Fixed deductions: {c.policy.prorateFixedDeductions ? c.policy.divisor : 'calendar'} divisor.</p>{c.warnings.map((w, i) => <p key={i}>{w}</p>)}</div></details>
    </div></article>;
}

import { PageHeader } from '../../../components/ui/PageHeader';
import { ListStatsBar, ListFilterBar } from '../../../components/ui/ListLayout';

export default function SalaryPage() {
  const owner = useAuthStore(state => state.user?.role === 'super_admin' && !state.user?.outlet_id);
  const [month, setMonth] = useState(previousMonth), [employees, setEmployees] = useState([]), [outlets, setOutlets] = useState([]), [outlet, setOutlet] = useState(''), [search, setSearch] = useState(''), [statusFilter, setStatusFilter] = useState(''), [selection, setSelection] = useState([]), [entries, setEntries] = useState([]), [details, setDetails] = useState(false), [busy, setBusy] = useState(false), [loading, setLoading] = useState(true), [error, setError] = useState(''), [message, setMessage] = useState('');
  const load = useCallback(async () => { const rows = await fetchPayroll(month); setEmployees(rows); return rows; }, [month]);
  useEffect(() => { let active = true; setLoading(true); setEmployees([]); setMessage(''); setDetails(false); setEntries([]); setSelection([]); setError(''); fetchPayroll(month).then(rows => { if (active) setEmployees(rows); }).catch(e => { if (active) { setEmployees([]); setError(e.message); } }).finally(() => { if (active) setLoading(false); }); return () => { active = false; }; }, [month]);
  useEffect(() => { fetchOutletsFromAPI().then(rows => setOutlets(Array.isArray(rows) ? rows : rows?.data || [])).catch(() => {}); }, []);

  const baseVisible = employees.filter(e => (!outlet || String(e.outletId) === outlet) && `${e.name} ${e.code}`.toLowerCase().includes(search.toLowerCase()));
  const visible = baseVisible.filter(e => !statusFilter || (e.payment ? 'paid' : e.status) === statusFilter);
  const totals = baseVisible.reduce((t, e) => ({
    gross: t.gross + Number(e.totals?.earnings || 0),
    deductions: t.deductions + Number(e.totals?.deductions || 0),
    net: t.net + Number(e.totals?.net || 0),
    paid: t.paid + (e.payment ? 1 : 0),
    finalized: t.finalized + (e.status === 'finalized' && !e.payment ? 1 : 0),
    draft: t.draft + (e.status === 'draft' ? 1 : 0),
    notCalculated: t.notCalculated + (e.status === 'not_calculated' ? 1 : 0),
  }), { gross: 0, deductions: 0, net: 0, paid: 0, finalized: 0, draft: 0, notCalculated: 0 });

  const run = async targetIds => {
    setBusy(true); setError(''); setMessage('');
    const ids = targetIds || selection;
    const targets = visible.filter(e => !ids.length || ids.includes(e.id));
    const results = await Promise.allSettled(targets.map(async e => {
      const saved = await fetchSalaryCalculation(e.id, month);
      if (saved?.status === 'finalized') return { ...saved, sourceHash: null };
      const preview = await previewSalary(e.id, { month, adjustments: saved?.calculation?.adjustments || [] });
      return { ...preview, status: 'preview', revision: saved?.revision || 0 };
    }));
    setEntries(results.filter(r => r.status === 'fulfilled').map(r => r.value));
    const errors = results.map((r, i) => r.status === 'rejected' ? `${targets[i].name}: ${r.reason.message}` : null).filter(Boolean);
    if (errors.length) setError(errors.join(' '));
    setDetails(true); setBusy(false);
  };
  const view = async e => { setBusy(true); setError(''); setSelection([e.id]); try { const saved = await fetchSalaryCalculation(e.id, month); if (!saved) { await run([e.id]); return; } setEntries([{ ...saved, sourceHash: null }]); setDetails(true); } catch (err) { setError(err.message); } finally { setBusy(false); } };
  const recalc = async (index, adjustments) => { setBusy(true); setError(''); try { const preview = await previewSalary(entries[index].calculation.employee.id, { month, adjustments }); setEntries(rows => rows.map((r, i) => i === index ? { ...preview, status: 'preview', revision: r.revision } : r)); return true; } catch (err) { setError(err.message); return false; } finally { setBusy(false); } };
  const save = async (index, finalize) => {
    const entry = entries[index];
    if (!entry.sourceHash) { setError('Recalculate this saved draft before saving or finalizing it.'); return; }
    if (finalize && !window.confirm(`Approve and finalize ${entry.calculation.employee.name}'s salary for ${monthLabel(month)} at ${formatCurrency(entry.calculation.totals.net)}? This locks the amount. Payment is recorded separately.`)) return;
    setBusy(true); setError(''); setMessage('');
    try { const saved = await saveSalaryCalculation(entry.calculation.employee.id, { month, adjustments: entry.calculation.adjustments, revision: entry.revision, sourceHash: entry.sourceHash, finalize }); setEntries(rows => rows.map((r, i) => i === index ? { ...saved, sourceHash: entry.sourceHash } : r)); setMessage(finalize ? 'Salary finalized. Payment has not been recorded.' : 'Calculation saved as a draft.'); await load(); } catch (err) { setError(err.message); } finally { setBusy(false); }
  };
  const exportCsv = () => { const safe = v => `"${String(v ?? '').replace(/^[=+@-]/, "'$&").replaceAll('"', '""')}"`; const rows = [['Employee','Code','Month','Status','Earnings','Deductions','Net','Paid on','Method','Reference','Recorded by'], ...visible.map(e => [e.name,e.code,month,e.payment?'paid':e.status,e.totals?.earnings || '',e.totals?.deductions || '',e.totals?.net || '',e.payment?.paid_on,e.payment?.method,e.payment?.reference,e.payment?.recorded_name])]; const url = URL.createObjectURL(new Blob([rows.map(r => r.map(safe).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8;' })); const a = document.createElement('a'); a.href = url; a.download = `payroll-${month}.csv`; a.click(); URL.revokeObjectURL(url); };

  return (
    <div className="space-y-3 pb-6">
      <PageHeader
        eyebrow="Team & HR"
        title={details ? 'Payroll Calculation' : 'Salary & Payroll'}
        description={details ? `Contract, attendance and leave breakdown · ${monthLabel(month)}` : 'Review monthly earnings, deductions and salary calculations.'}
        action={
          details ? (
            <button type="button" className="btn-premium-outline" disabled={busy} onClick={() => { setDetails(false); setMessage(''); }}>
              <ChevronLeft className="h-4 w-4" /> Payroll overview
            </button>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" className="btn-premium-outline" disabled={busy || loading || !visible.length} onClick={exportCsv}>
                <Download className="h-4 w-4" /> Export summary
              </button>
              <button type="button" disabled={busy || loading || !visible.length} className="btn-premium-primary" onClick={() => run()}>
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Calculator className="h-4 w-4" />}
                Run calculation{selection.length ? ` (${visible.filter(e => selection.includes(e.id)).length})` : ''}
              </button>
            </div>
          )
        }
      />

      {error && <div role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs font-semibold text-rose-600 dark:text-rose-400">{error}</div>}
      {message && <div role="status" className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs font-semibold text-emerald-600 dark:text-emerald-400">{message}</div>}

      {!details && (
        <>
          <ListStatsBar
            items={[
              { label: 'Employees', value: baseVisible.length },
              { label: 'Gross Earnings', value: formatCurrency(totals.gross), tone: 'success' },
              { label: 'Deductions', value: formatCurrency(totals.deductions), tone: 'danger' },
              { label: 'Net Salary', value: formatCurrency(totals.net), tone: 'accent' },
            ]}
          />

          <ListFilterBar
            searchValue={search}
            onSearchChange={setSearch}
            searchPlaceholder="Search employees by name or code..."
            statusOptions={[
              { value: '', label: 'All', count: baseVisible.length },
              { value: 'finalized', label: 'Approved', count: totals.finalized },
              { value: 'paid', label: 'Paid', count: totals.paid },
              { value: 'draft', label: 'Draft', count: totals.draft },
              { value: 'not_calculated', label: 'Not Calculated', count: totals.notCalculated },
            ]}
            statusValue={statusFilter}
            onStatusChange={setStatusFilter}
            rightSlot={
              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Outlet"
                  className="rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--ui-text)] focus:outline-none focus:border-[var(--ui-accent)]"
                  value={outlet}
                  onChange={e => setOutlet(e.target.value)}
                >
                  <option value="">All outlets</option>
                  {outlets.filter(o => owner || employees.some(e=>String(e.outletId)===String(o.id).replace('outlet_',''))).map(o => <option key={o.id} value={String(o.id).replace('outlet_', '')}>{o.name}</option>)}
                </select>
                <input
                  disabled={busy} aria-label="Payroll month"
                  type="month"
                  className="rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--ui-text)] focus:outline-none focus:border-[var(--ui-accent)]"
                  value={month}
                  min="2000-01"
                  max="2099-12"
                  onChange={e => { if (e.target.value) setMonth(e.target.value); }}
                />
              </div>
            }
          />

          <div className="glass-card !p-0 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[var(--ui-border)] bg-[var(--ui-surface-2)] text-[11px] font-bold uppercase tracking-wider text-[var(--ui-muted)]">
                  <tr>
                    <th className="px-4 py-3">
                      <input
                        aria-label="Select all employees"
                        type="checkbox"
                        checked={visible.length > 0 && visible.every(e => selection.includes(e.id))}
                        onChange={e => setSelection(e.target.checked ? visible.map(e => e.id) : [])}
                        className="accent-[var(--ui-accent)]"
                      />
                    </th>
                    <th className="px-4 py-3">Employee</th>
                    <th className="px-4 py-3">Earnings</th>
                    <th className="px-4 py-3">Deductions</th>
                    <th className="px-4 py-3">Net salary</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--ui-border)]">
                  {visible.map(e => (
                    <tr key={e.id} className="hover:bg-[var(--ui-surface-2)]/60 transition-colors">
                      <td className="px-4 py-3">
                        <input
                          type="checkbox"
                          aria-label={`Select ${e.name}`}
                          checked={selection.includes(e.id)}
                          onChange={ev => setSelection(ids => ev.target.checked ? [...ids, e.id] : ids.filter(id => id !== e.id))}
                          className="accent-[var(--ui-accent)]"
                        />
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--ui-accent-soft)] text-xs font-bold text-[var(--ui-accent)] shrink-0">
                            {e.name.split(' ').map(n => n[0]).slice(0, 2).join('')}
                          </div>
                          <div>
                            <p className="font-semibold text-[var(--ui-text)]">{e.name}</p>
                            <p className="text-[11px] text-[var(--ui-muted)]">{e.code}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 tabular-nums font-medium text-emerald-600 dark:text-emerald-400">{e.totals ? formatCurrency(e.totals.earnings) : '—'}</td>
                      <td className="px-4 py-3 tabular-nums font-medium text-rose-600 dark:text-rose-400">{e.totals ? formatCurrency(e.totals.deductions) : '—'}</td>
                      <td className="px-4 py-3 font-bold tabular-nums text-[var(--ui-text)]">{e.totals ? formatCurrency(e.totals.net) : '—'}</td>
                      <td className="px-4 py-3">
                        <Badge status={e.payment ? 'paid' : e.status} />
                        {e.payment && <p className="text-xs text-emerald-700">{e.payment.paid_on}</p>}
                        {e.issueCount > 0 && <p className="mt-1 text-[11px] text-amber-600 dark:text-amber-400">{e.issueCount} review items</p>}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button disabled={busy} className="font-semibold text-[var(--ui-accent)] hover:underline" onClick={() => view(e)}>
                          {e.status === 'not_calculated' ? 'Calculate' : 'View details'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {loading && (
                <div className="flex justify-center gap-2 p-10 text-xs text-[var(--ui-muted)]">
                  <Loader2 className="h-4 w-4 animate-spin" /> Loading payroll...
                </div>
              )}
              {!loading && !visible.length && (
                <div className="p-10 text-center text-xs text-[var(--ui-muted)]">
                  <CalendarDays className="mx-auto mb-2 h-7 w-7 opacity-40" />
                  <p>No employees with an effective contract for this period.</p>
                </div>
              )}
            </div>
            <div className="flex items-start gap-2 border-t border-[var(--ui-border)] bg-[var(--ui-surface-2)] px-4 py-2.5 text-xs text-[var(--ui-muted)]">
              <Info className="h-4 w-4 shrink-0" /> Overview totals reflect saved calculations. Preview results appear after running a calculation. Finalized salary does not record a payment.
            </div>
          </div>
        </>
      )}

      {details && (
        <div className="space-y-4">
          {entries.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--ui-border)] bg-[var(--ui-surface)] px-4 py-3">
              <p className="text-xs text-[var(--ui-text)]">Showing {entries.length} employee calculation{entries.length === 1 ? '' : 's'}. Every amount uses shared Salary Settings and the saved contract terms.</p>
              {owner && <Link className="btn-premium-outline" to="/settings?tab=salary"><Settings2 className="h-4 w-4" /> Salary Settings</Link>}
            </div>
          )}
          {entries.map((entry, i) => (
            <div key={`${entry.calculation.employee.id}-${entry.calculation.month}`}>
              {entry.status !== 'finalized' && !entry.sourceHash && (
                <button disabled={busy} className="btn-premium-outline mb-3" onClick={() => recalc(i, entry.calculation.adjustments || [])}>
                  <Calculator className="h-4 w-4" /> Refresh saved calculation
                </button>
              )}
              <PayrollRecords entry={entry} busy={busy} setBusy={setBusy}
                onPaid={payment => {
                  setEntries(old => old.map((row,j)=>j===i ? {...row,payment} : row));
                  setEmployees(old => old.map(e=>e.id===entry.calculation.employee.id ? {...e,payment} : e));
                  setMessage('Payment recorded. No money was transferred.');
                }}
                onAdvance={() => setEntries(old => old.map((row,j)=>j===i && row.status!=='finalized' ? {...row,sourceHash:null} : row))}
              />
              <EmployeeCalculation entry={entry} busy={busy} onRecalculate={a => recalc(i, a)} onSave={finalize => save(i, finalize)} />
            </div>
          ))}
          {!entries.length && <p className="glass-card p-5 text-xs text-[var(--ui-muted)]">No calculations available. Review the errors above and try again.</p>}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--ui-border)] bg-[var(--ui-surface)] px-4 py-3 text-xs text-[var(--ui-text)]">
        <span className="text-[var(--ui-muted)]">Salary calculations use the shared rules saved in Settings → Salary Settings.</span>
        {owner && <Link className="inline-flex items-center gap-1.5 font-semibold text-[var(--ui-accent)] hover:underline" to="/settings?tab=salary">
          <Settings2 className="h-3.5 w-3.5" /> Salary Settings
        </Link>}
      </div>
    </div>
  );
}

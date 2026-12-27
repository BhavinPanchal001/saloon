import { useCallback, useEffect, useState } from 'react';
import { Calculator, Loader2, RefreshCw, Save, Users } from 'lucide-react';
import { fetchSalarySettings, saveSalarySettings } from '../../services/api';

const empty = { divisor: 'working', shortHours: '', deductionBase: '', prorateFixedDeductions: true };
const select = 'mt-2 w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm text-navy-900 outline-none focus:border-navy-500 focus:ring-2 focus:ring-navy-100';
export function SalarySettingsTab() {
  const [policy, setPolicy] = useState(empty), [settings, setSettings] = useState(null), [loading, setLoading] = useState(true), [saving, setSaving] = useState(false), [error, setError] = useState(''), [message, setMessage] = useState('');
  const load = useCallback(async () => { setLoading(true); setError(''); try { const result = await fetchSalarySettings(); setSettings(result); setPolicy(result.policy || empty); } catch (e) { setError(e.message); } finally { setLoading(false); } }, []);
  useEffect(() => { load(); }, [load]);
  const update = (key, value) => { setPolicy(p => ({ ...p, [key]: value })); setMessage(''); };
  const save = async e => {
    e.preventDefault(); setSaving(true); setError(''); setMessage('');
    try { const result = await saveSalarySettings({ policy, revision: settings.revision }); setSettings(result); setPolicy(result.policy); setMessage('Salary Settings saved. These rules apply to calculations for all employees.'); }
    catch (e) { setError(e.message); } finally { setSaving(false); }
  };
  return <div className="space-y-6"><div><h3 className="flex items-center gap-2 text-xl font-semibold text-navy-900"><Calculator className="h-5 w-5" /> Salary Settings</h3><p className="mt-1 text-sm text-slate-500">Set your salary calculation rules once for all employees and outlets.</p></div>
    <div className="flex items-start gap-3 rounded-xl border border-blue-100 bg-blue-50 p-4 text-sm text-blue-900"><Users className="mt-0.5 h-5 w-5 shrink-0" /><div><p className="font-semibold">One shared policy for every employee</p><p className="mt-1">Earnings, salary rates, leave entitlements and schedules still come from each employee's individual contract. These settings control how those amounts are calculated.</p></div></div>
    {error && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{error}<button type="button" className="ml-3 inline-flex items-center gap-1 font-semibold underline" disabled={saving || loading} onClick={load}><RefreshCw className="h-3.5 w-3.5" /> Reload settings</button></div>}
    {message && <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{message}</div>}
    {loading ? <p className="flex items-center gap-2 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> Loading Salary Settings...</p> : <form onSubmit={save}><fieldset disabled={saving || !settings} className="space-y-6 disabled:opacity-60">
      <p className="text-sm">Monthly pay uses scheduled working days, excluding weekly days off and holidays. Approved unpaid half-days deduct half a working day.</p>
      <label className="block text-sm font-semibold">Overtime multiplier
        <input type="number" className={select} min="1" max="10" step="0.01" placeholder="Example 1.5" value={policy.overtimeMultiplier ?? ''}
          onChange={e=>update('overtimeMultiplier', e.target.value || undefined)} />
        <span className="mt-1 block text-xs font-normal text-slate-500">Required for overtime-enabled contracts. The rate uses hourly BASIC after the scheduled shift ends and required hours are worked, excluding recorded breaks.</span>
      </label>
      <label className="block"><span className="text-sm font-semibold text-navy-900">How should attendance deductions be calculated?</span><select required className={select} value={policy.shortHours} onChange={e => update('shortHours', e.target.value)}><option value="">Choose an attendance deduction method</option><option value="status">Attendance status — present = 1, half day = 0.5</option><option value="hours">Worked hours — deduct short scheduled time</option></select><span className="mt-1 block text-xs text-slate-500">Worked hours subtract recorded breaks and compare the result with the contract shift.</span></label>
      <label className="block"><span className="text-sm font-semibold text-navy-900">What should percentage deductions be based on?</span><select required className={select} value={policy.deductionBase} onChange={e => update('deductionBase', e.target.value)}><option value="">Choose a percentage deduction basis</option><option value="basic">Attendance-adjusted basic salary</option><option value="gross">Attendance-adjusted contract earnings</option></select></label>
      <label className="flex items-start gap-3 rounded-xl border border-slate-200 p-4"><input className="mt-1" type="checkbox" checked={policy.prorateFixedDeductions} onChange={e => update('prorateFixedDeductions', e.target.checked)} /><span><span className="block text-sm font-semibold text-navy-900">Use the selected salary divisor for fixed deductions?</span><span className="mt-1 block text-sm text-slate-500">When unchecked, fixed deductions use calendar-day proration.</span></span></label>
      <div className="rounded-xl bg-slate-50 p-4 text-sm leading-relaxed text-slate-600">Percentage earnings use the contract's fixed BASIC salary. Tax-labelled deductions use contract rates and the selected deduction basis. Changing these settings applies to new calculations and recalculated drafts; finalized payroll keeps its saved rules and amounts.</div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-5"><p className="text-xs text-slate-500">{settings?.configured ? `Saved policy version ${settings.revision}${settings.updatedAt ? ` · ${new Date(settings.updatedAt).toLocaleString('en-GB', { timeZone: 'Asia/Kuala_Lumpur' })}` : ''}` : 'Save these settings before running salary calculations.'}</p><button className="btn-premium-primary inline-flex items-center gap-2" disabled={!policy.divisor || !policy.shortHours || !policy.deductionBase || saving || !settings}>{saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} {saving ? 'Saving...' : 'Save Salary Settings'}</button></div>
    </fieldset></form>}
  </div>;
}

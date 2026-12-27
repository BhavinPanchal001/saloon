import { useAuthStore } from '../../../stores/authStore';
import { useState } from 'react';
import { fetchAdvances, fetchPaymentHistory, grantAdvance, recordSalaryPayment } from '../../../services/api';
import { formatCurrency } from '../../../utils/format';

const today = () => new Intl.DateTimeFormat('en-CA', {timeZone: 'Asia/Kuala_Lumpur'}).format(new Date());
const methods = { bank_transfer: 'Bank transfer', cash: 'Cash', cheque: 'Cheque', other: 'Other' };
const field = 'mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-navy-900';
const panel = 'my-3 rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-700 space-y-3';

function Payment({ row }) {
  return <div className="border-l-2 border-emerald-500 pl-3">
    <strong>{row.month_key} · {formatCurrency(row.amount)} paid on {row.paid_on}</strong>
    <p>{methods[row.method]}{row.reference && ' · ' + row.reference}</p>
    <p className="text-xs text-slate-500">Recorded by {row.recorded_name} · {new Date(row.recorded_at).toLocaleString('en-GB',{timeZone:'Asia/Kuala_Lumpur'})}</p>
  </div>;
}

function Payslip({entry}) {
  const c = entry.calculation;
  function print() {
    const win = window.open('', '_blank');
    if (!win) return window.alert('Allow pop-ups to print this payslip.');
    const doc = win.document;
    doc.title = 'Payslip ' + c.employee.code + ' ' + c.month;
    const add = (tag, value) => {
      const node = doc.createElement(tag);
      node.textContent = value;
      doc.body.appendChild(node);
    };
    add('style','body{font:15px/1.5 system-ui;max-width:720px;margin:40px auto;color:#163247}h2{border-bottom:1px solid #ccc;font-size:17px;padding-bottom:5px}p{white-space:pre-wrap}');
    add('h1','Payslip · ' + c.month);
    add('p',c.employee.name + ' · ' + c.employee.code + ' · Outlet ' + c.employee.outletId);
    for (const [heading, key] of [['Earnings','earnings'],['Deductions','deductions']]) {
      add('h2',heading + ' · ' + formatCurrency(c.totals[key]));
      for (const line of c[key]) add('p',line.name + '    ' + formatCurrency(line.amount));
    }
    add('h2','Net salary · ' + formatCurrency(c.totals.net));
    add('p',entry.payment ? 'Paid on ' + entry.payment.paid_on + ' · ' + methods[entry.payment.method] : 'Payment not recorded');
    win.print();
  }
  return <button type="button" className="btn-premium-outline" onClick={print}>Print / Save payslip</button>;
}

export function PayrollRecords({ entry, busy, setBusy, onPaid, onAdvance }) {
  const c = entry.calculation;
  const id = c.employee.id;
  const canIssue = useAuthStore(state => ['admin','super_admin'].includes(state.user?.role));
  const nextMonth = new Date(Date.parse(today().slice(0,7)+'-01T00:00:00Z') + 31*86400000).toISOString().slice(0,7);
  const approved = entry.status === 'finalized';
  const [error,setError] = useState('');
  const [mode,setMode] = useState('');
  const [rows,setRows] = useState([]);
  const [notice,setNotice] = useState('');
  const [date,setDate] = useState(today);
  async function show(tab) {
    setError(''); setNotice(''); setRows([]);
    if (mode === tab) { setMode(''); return; }
    setBusy(true);
    try {
      setRows(tab === 'history' ? await fetchPaymentHistory(id) : await fetchAdvances(id));
      setMode(tab);
    } catch (e) { setError(e.message); setMode(''); } finally { setBusy(false); }
  }
  async function submit(e) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = Object.fromEntries(new FormData(form));
    const payment = mode === 'payment';
    const confirmText = payment
      ? 'Confirm ' + c.employee.name + ' already received ' + formatCurrency(c.totals.net) + ' for ' + c.month + ' outside this app? This saves a permanent record.'
      : 'Record an advance of ' + formatCurrency(data.amount) + ' already issued to ' + c.employee.name + '? Deductions start in ' + data.firstMonth + '.';
    if (!window.confirm(confirmText)) return;
    setBusy(true); setError(''); setNotice('');
    try {
      if (payment) {
        const row = await recordSalaryPayment(id,{...data, month:c.month, revision:entry.revision});
        setMode(''); onPaid(row);
      } else {
        await grantAdvance(id,{ ...data, installments:Number(data.installments) });
        setNotice('Advance recorded. Refresh any open calculations before approval.');
        setMode(''); onAdvance();
      }
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  }
  return <section className={panel}>
    {approved && <p>Approved by user #{entry.approvedBy} · {new Date(entry.finalizedAt).toLocaleString('en-GB',{timeZone:'Asia/Kuala_Lumpur'})}</p>}
    {entry.payment && <Payment row={entry.payment}/>}
    {approved && !entry.payment && <p>{Number(c.totals.net) > 0 ? 'Payment not recorded. Pay outside this app first.' : 'No payment due.'}</p>}
    <div className="flex flex-wrap gap-2">
      {approved && !entry.payment && Number(c.totals.net)>0 && <button className="btn-premium-primary" disabled={busy}
        onClick={()=>{setMode(mode==='payment'?'':'payment');setError('');setNotice('');}}>Mark as Paid</button>}
      <button className="btn-premium-outline" disabled={busy} onClick={()=>show('history')}>Payment history</button>
      <button className="btn-premium-outline" disabled={busy} onClick={()=>show('advances')}>Salary advances</button>
      {approved && <Payslip entry={entry}/>}
    </div>
    {mode==='payment' && <form onSubmit={submit} className="space-y-3">
      <p>Record the full {formatCurrency(c.totals.net)} for {c.employee.name} · {c.month}. No money will be sent.</p>
      <div className="grid gap-3 sm:grid-cols-3">
        <label>Payment date<input className={field} required type="date" name="paidOn" value={date} onChange={e=>setDate(e.target.value)} min={c.month+'-01'} max={today()}/></label>
        <label>Payment method<select name="method" required className={field} defaultValue=""><option value="">Choose method</option>{Object.entries(methods).map(([key,label])=><option value={key} key={key}>{label}</option>)}</select></label>
        <label>Reference (optional)<input name="reference" className={field} maxLength={100}/></label>
      </div>
      <button className="btn-premium-primary" disabled={busy}>Confirm payment record</button>
    </form>}
    {mode==='history' && (rows.length ? rows.map(row=><Payment key={row.id} row={row}/>) : <p>No payments recorded.</p>)}
    {mode==='advances' && <>
      {rows.map(a=><details key={a.id}>
        <summary className="cursor-pointer">#{a.id} · {a.reference} · {formatCurrency(a.amount)} · {formatCurrency(a.outstanding)} outstanding</summary>
        {a.items.map(item=><p key={item.month}>{item.month} · {formatCurrency(item.amount)} · {item.recovered?'Recovered':'Pending payment'}</p>)}
      </details>)}
      {canIssue && <form onSubmit={submit} className="space-y-3">
        <p>Record money already issued. Use one installment to recover the full advance in a single salary.</p>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label>Advance amount (RM)<input className={field} name="amount" type="number" min="0.01" step="0.01" required/></label>
          <label>First deduction<input className={field} name="firstMonth" type="month" min="2000-01" max="2099-12" defaultValue={nextMonth} required/></label>
          <label>Monthly installments<input className={field} name="installments" type="number" defaultValue="1" min="1" max="120" required/></label>
          <label>Advance reference<input className={field} name="reference" maxLength={100} required/></label>
        </div>
        <button className="btn-premium-primary" disabled={busy}>Record advance</button>
      </form>}
    </>}
    {notice && <p role="status" className="text-emerald-700">{notice}</p>}
    {error && <p role="alert" className="text-rose-700">{error}</p>}
  </section>;
}

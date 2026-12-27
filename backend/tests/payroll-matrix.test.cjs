const test = require('node:test');
const assert = require('node:assert/strict');
const { calculateSalary } = require('../src/services/salaryCalculation');
const { creditedRevenue } = require('../src/services/serviceRevenue');
const days = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
const cents = n => (n / 100).toFixed(2);
const round = (n, d) => Math.floor((2*n+d)/(2*d));
const percent = { name: 'Rate', type: 'deduction', calculationType: 'percentage', amount: 5 };
function sample(month = '2025-04', length = 30, amount = 3000) {
  const terms = { shift: { start_time: '09:00', end_time: '18:00', break_duration: 60 },
    workWeek: { operational_days: days }, salaryComponents: [{ code: 'BASIC', name: 'Basic', type: 'earning', calculationType: 'fixed', amount }] };
  const attendance = Array.from({ length }, (_, i) => {
    const date = month + '-' + String(i + 1).padStart(2, '0');
    return { date, status: 'present', check_in: { timestamp: date + 'T09:00:00+05:30' },
      check_out: { timestamp: date + 'T18:00:00+05:30' }, breaks: [{ in: date + 'T12:00:00+05:30', out: date + 'T13:00:00+05:30' }] };
  });
  return { staff: { id: 1, first_name: 'Test', last_name: 'Staff' }, month, today: '2026-01-01', attendance,
    contracts: [{ id: 1, code: 'C', start_date: month + '-01', status: 'active', terms_snapshot: terms }],
    policy: { divisor: 'calendar', shortHours: 'status', deductionBase: 'basic', prorateFixedDeductions: true } };
}
const rows = [];
function check(title, input, expected, data, blocker) {
  test(title, () => {
    const result = calculateSalary(data);
    const actual = result.totals.net;
    if (blocker) assert.match(result.issues.join(' '), blocker);
    else assert.deepEqual(result.issues, []);
    assert.equal(actual, expected);
    rows.push([title, input, expected, actual, blocker ? 'Pass · blocked' : 'Pass']);
  });
}
for (const [month, length, basic] of [['2025-02',28,100050],['2024-02',29,100090],['2025-04',30,100010],['2025-01',31,100010]]) {
  const data = sample(month, length, cents(basic));
  data.contracts[0].terms_snapshot.salaryComponents.push(percent);
  check('Half-cent tie ' + month, cents(basic) + ' × 5% deduction', cents(basic-round(basic*5,100)), data);
  for (const minutes of [1,119,240,319,479,480,541]) {
    const x = sample(month, length, '31234.57');
    x.policy.shortHours = 'hours';
    const first = x.attendance[0];
    first.breaks = [];
    first.check_out.timestamp = new Date(Date.parse(first.check_in.timestamp) + minutes * 60000).toISOString();
    const loss = round(3123457 * Math.max(0,480-minutes), length*480);
    check(month + ' hours ' + minutes, '31234.57 · first shift ' + minutes + '/480 min', cents(3123457-loss), x);
  }
}
function scenario(title, inputs, expected, edit, blocker) {
  const data = sample();
  edit(data, data.contracts[0], data.attendance[0]);
  check(title, inputs, expected, data, blocker);
}
scenario('Join', 'Apr 16, earlier contract', '1500.00', x => { x.staff.joining_date = '2025-04-16'; x.attendance.splice(0,15); });
scenario('Exit', 'Contract ends Apr 10 inclusive', '1000.00', (x,c) => { c.end_date = '2025-04-10'; x.attendance.splice(10); });
scenario('Holiday on weekly off', 'Mon–Fri, Apr 5 holiday, worked', '3000.00', (x,c) => { x.policy.divisor = 'working'; c.terms_snapshot.workWeek.operational_days = days.slice(1,6); c.holiday_configuration = [{ name: 'Day', startDate: '2025-04-05' }]; });
for (const prorate of [false,true]) scenario('Fixed deduction ' + (prorate ? 'working' : 'calendar'), 'Apr 1–10, 8/22 workdays, fixed 330', prorate ? '970.91' : '980.91', (x,c) => {
  x.attendance.splice(10); c.end_date = '2025-04-10'; x.policy.divisor = 'working'; x.policy.prorateFixedDeductions = prorate;
  c.terms_snapshot.workWeek.operational_days = days.slice(1,6);
  c.terms_snapshot.salaryComponents.push({ ...percent, calculationType: 'fixed', amount: 330 });
});
scenario('Adjusted gross', '10% allowance, 5% gross, half day, +20 incentive', '3102.75', (x,c,r) => {
  c.terms_snapshot.salaryComponents.push({ ...percent, name: 'Housing', type: 'earning', amount: 10 }, percent);
  x.policy.deductionBase = 'gross'; r.status = 'half_day';
  x.adjustments = [{ name: 'Extra', type: 'earning', amount: 20, reason: 'Approved' }];
});
scenario('Overnight', '22–07, one hour break', '3000.00', (x,c,r) => {
  x.policy.shortHours = 'hours'; c.terms_snapshot.shift = {start_time: '22:00', end_time: '07:00', break_duration: 60};
  r.check_in.timestamp = '2025-04-01T22:00:00+05:30'; r.check_out.timestamp = '2025-04-02T07:00:00+05:30';
  r.breaks = [{in: '2025-04-02T01:00:00+05:30',out: '2025-04-02T02:00:00+05:30'}];
});
for (const [amount,expected] of [[99.99,'3000.00'],[100,'3300.00']]) scenario('Salary bonus ' + amount, 'Target 100, 10% of salary', expected, x => {
  x.serviceRevenue = amount; Object.assign(x.staff,{service_bonus_enabled:true,service_bonus_target:100,service_bonus_basis:'salary',service_bonus_percent:10});
});
scenario('Missing exit','Present, no out', '3000.00', (x,c,r) => {r.check_out = null;}, /invalid check/);
scenario('Duplicate day','Two Apr 1 rows', '3000.00', (x,c,r) => x.attendance.push(r), /Duplicate/);
scenario('Duplicate break','Repeated 12–13', '3000.00', (x,c,r) => r.breaks.push(r.breaks[0]), /invalid check/);
scenario('Wrong date','Punch dated Apr 2 on Apr 1', '3000.00', (x,c,r) => Object.assign(r,{...x.attendance[1],date:r.date}), /invalid check/);
scenario('Conflict','Absent with punches', '2900.00', (x,c,r) => {r.status='absent';}, /conflicts/);
scenario('Overtime','Enabled, no approved hours', '3000.00', (x,c) => {c.overtime_enabled=true;}, /overtime/);
scenario('Negative net','Advance 3100', '-100.00', x => {x.adjustments=[{type:'deduction',name:'Advance',reason:'Test',amount:3100}];}, /negative/);
scenario('Leave overlap','Two approvals, paid sick', '3000.00', (x,c,r) => {
  c.leave_configuration=[{id:1,name:'Sick',isPaid:true,count:3}]; x.attendance[0]={date:r.date,status:'paid_leave'};
  x.leaves=[1,2].map(id=>({id,status:'approved',dates:[r.date],contract_id:1,leave_type_id:1,duration:'full'}));
}, /Overlapping approved/);
scenario('Half unpaid','Half worked, half approved, status policy', '2950.00', (x,c,r) => {
  c.leave_configuration=[{id:2,name:'Unpaid',isPaid:false,count:2}];
  r.status='half_day'; r.breaks=[]; r.check_out.timestamp = r.date + 'T13:00:00+05:30';
  x.leaves=[{id:1,status:'approved',dates:[r.date],contract_id:1,leave_type_id:2,duration:'half',days:0.5}];
}, /Half-day leave/);
scenario('Pending request','Pending casual leave, present', '3000.00', (x,c,r) => {
  x.leaves=[{id:1,status:'pending',dates:[r.date],duration:'full'}];
}, /Pending leave/);
scenario('Duplicate leave dates','One approval lists Apr 1 twice', '3000.00', (x,c,r) => {
  x.leaves=[{id:1,status:'approved',dates:[r.date,r.date],duration:'full'}];
}, /invalid working dates/);
scenario('Bad shift','Negative break', '3000.00', (x,c) => {c.terms_snapshot.shift.break_duration=-1;}, /invalid shift/);
scenario('Future month','Today Apr 2', '3000.00', x=>{x.today='2025-04-02';}, /future/);
scenario('Overlapping shifts','Apr 1 ends 10am Apr 2', '3000.00', (x,c,r)=>{r.check_out.timestamp='2025-04-02T10:00:00+05:30';}, /Overlapping attendance/);
test('POS half-cent and ambiguous package', () => {
  const result = creditedRevenue([{ id:1, price:'2.01',qty:1,staff_ids:[1,2],Bill:{subtotal:'2.01'} },
    {id:2,included_services:[{staffIds:[1]}]}],1);
  assert.equal(result.serviceRevenue,'1.01'); assert.equal(result.creditIssues.length,1);
});
test('contract estimate matches exact payroll at gross rounding boundary', async () => {
  const { salaryEstimate } = await import('../../src/utils/salaryEstimate.js');
  const x = sample('2025-04',30,'1000.10');
  const lines = x.contracts[0].terms_snapshot.salaryComponents;
  lines.push({ ...percent, name:'Allowance', type:'earning' },{ ...percent, amount:50 });
  x.policy.deductionBase='gross';
  assert.deepEqual(salaryEstimate(lines,'gross'),{totalEarnings:1050.11,deductions:525.05});
  assert.equal(calculateSalary(x).totals.net,'525.06');
});
test.after(() => { if (process.env.PRINT_MATRIX) for (const row of rows) console.log('| '+row.join(' | ')+' |'); });

for (const basic of ['1000.10', '1000.07']) {
  test('unpaid earnings cancel exactly at the rounding boundary ' + basic, () => {
    const data = sample('2025-04', 30, basic);
    data.contracts[0].terms_snapshot.salaryComponents.push(...['A','B'].map(name => ({...percent,name,type:'earning'})));
    data.attendance = data.attendance.map(({date}) => ({date,status:'absent'}));
    const result = calculateSalary(data);
    assert.equal(result.totals.net, '0.00');
    assert.deepEqual(result.issues, []);
    data.adjustments = [{type:'earning', name:'Award', amount:'12.34', reason:'Verified'}];
    assert.equal(calculateSalary(data).totals.net,'12.34');
  });
}
test('a fully unpaid revision cannot change the pay of a separate segment', () => {
  const x = sample();
  const [first] = x.contracts;
  const second = structuredClone(first);
  first.end_date = '2025-04-15';
  second.id = 2;
  second.start_date = '2025-04-16';
  second.code = 'B';
  second.terms_snapshot.salaryComponents[0].amount = '2000.20';
  second.terms_snapshot.salaryComponents.push(...['A','B'].map(name => ({...percent,name,type:'earning'})));
  x.contracts.push(second);
  x.attendance = x.attendance.map(r => r.date > first.end_date ? {date:r.date,status:'absent'} : r);
  assert.equal(calculateSalary(x).totals.net,'1500.00');
});

for (const [name, staff_ids, staff_effort] of [
  ['omitted colleague', [1,2], [{staffId:1,percentage:100}]],
  ['unassigned recipient', [2], [{staffId:1,percentage:100}]],
  ['malformed allocation', [1,2], 'invalid JSON'],
  ['explicit empty assignment', [1,2], []],
  ['invalid identifier', [1,'x'], null]
]) {
  test('service allocation review required for ' + name, () => {
    const credit = creditedRevenue([{id:5, price:500, qty:1, Bill:{subtotal:500}, staff_ids,staff_effort}], 1);
    assert.equal(credit.serviceRevenue, '0.00');
    assert.equal(credit.creditIssues.length, 1);
    const data = sample();
    Object.assign(data.staff, {service_bonus_enabled:true, service_bonus_target:100, service_bonus_basis:'services', service_bonus_percent:10});
    const r = calculateSalary({...data,...credit});
    assert.equal(r.totals.net,'3000.00');
    assert.ok(r.issues.includes(credit.creditIssues[0]));
  });
}
test('valid legacy equal split and explicit zero effort are preserved', () => {
  const line = {id:3, price:500, qty:1, Bill:{subtotal:500}, staff_ids:[1,2]};
  assert.equal(creditedRevenue([line],1).serviceRevenue,'250.00');
  const result=creditedRevenue([{...line,staff_effort:[{staffId:1,percentage:0},{staffId:2,percentage:100}]}],1);
  assert.equal(result.serviceRevenue,'0.00');
  assert.deepEqual(result.creditIssues,[]);
});

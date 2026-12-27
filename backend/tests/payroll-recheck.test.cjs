const test = require('node:test');
const assert = require('node:assert/strict');
const { calculateSalary, datesInMonth } = require('../src/services/salaryCalculation');
const { creditedRevenue } = require('../src/services/serviceRevenue');
const punch = (date, start='09:00', end='17:00', endDate=date) => ({
  date, status: 'present', check_in: {timestamp: date+'T'+start+':00+08:00'},
  check_out: {timestamp: endDate+'T'+end+':00+08:00'}
});
function fixture(amount='2400.00', month='2025-04') {
  const contract = { id:1, code:'QA', status:'active', start_date:'2025-01-01',
    terms_snapshot:{ workWeek:{operational_days:['Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday']},
      shift:{start_time:'09:00', end_time:'17:00'}, salaryComponents:[{name:'Basic',code:'BASIC',type:'earning',calculationType:'fixed',amount}] },
    holiday_configuration:[{startDate:'2025-04-29',name:'Holiday'},{startDate:'2025-04-30',name:'Closed'}]};
  return {month, staff:{id:1}, contracts:[contract], attendance:datesInMonth(month).map(d=>punch(d)),
    policy:{divisor:'working', shortHours:'hours', deductionBase:'basic',prorateFixedDeductions:true},
    today:'2026-01-01'};
}
function unpaid(amount) {
  const x=fixture(amount);
  for(const name of ['A','B']) x.contracts[0].terms_snapshot.salaryComponents.push({name,type:'earning',calculationType:'percentage',amount:5});
  x.attendance=x.attendance.map(({date})=>({date,status:'absent'}));
  return x;
}
for(const amount of ['1000.10','1000.07']) test('Fully absent '+amount+' plus two 5% allowances',()=>{
  const r=calculateSalary(unpaid(amount));
  assert.equal(r.totals.net,'0.00'); assert.deepEqual(r.issues,[]);
});
test('Independent earnings remain payable',()=>{
  const x=unpaid('1000.10');
  x.adjustments=[{name:'Bonus',type:'earning',amount:'12.34',reason:'Approved'}];
  assert.equal(calculateSalary(x).totals.net,'12.34');
});
test('Unpaid first contract, second contract earns 11 of 24 days',()=>{
  const x=unpaid('2000.20');
  x.contracts[0].end_date='2025-04-15';
  x.contracts.push({...fixture().contracts[0],id:2,code:'QA2',start_date:'2025-04-16'});
  x.attendance.splice(15,15,...fixture().attendance.slice(15));
  assert.equal(calculateSalary(x).totals.net,'1100.00');
});
test('24 days, full absence plus approved unpaid half day',()=>{
  const x=fixture();
  x.attendance[0]={date:'2025-04-01',status:'absent'};
  x.attendance[1]={...punch('2025-04-02','09:00','13:00'),status:'half_day'};
  x.contracts[0].leave_configuration=[{id:1,isPaid:false}];
  x.leaves=[{contract_id:1,leave_type_id:1,dates:['2025-04-02'],duration:'half',status:'approved'}];
  const r=calculateSalary(x);
  assert.equal(r.totals.net,'2250.00'); assert.deepEqual(r.issues,[]);
});
for(const month of ['2025-04','2025-05']) test('Overlapping April/May shifts block '+month,()=>{
  const x=fixture('2400',month);
  x.attendance=[punch('2025-04-30','22:00','02:00','2025-05-01'),punch('2025-05-01','01:00','09:00')];
  const outside=x.attendance.find(a=>!a.date.startsWith(month));
  x.boundaryPunches=[{start:Date.parse(outside.check_in.timestamp),end:Date.parse(outside.check_out.timestamp)}];
  x.attendance=x.attendance.filter(a=>a.date.startsWith(month));
  const r=calculateSalary(x);
  assert.match(r.issues.join(' '),/Overlapping attendance/);
  assert.ok(r.summary.workedHours <= (month==='2025-04'?4:7));
});
const shares=(a,b)=>[{staffId:1,percentage:a},{staffId:2,percentage:b}];
const sale=(staff_effort,props={})=>({id:1,item_type:'service',price:200,qty:1,staff_ids:[1,2],staff_effort,
  commission_type:'percentage',commission_value:10,Bill:{subtotal:200},...props});
for(const [label,effort] of Object.entries({incomplete:[{staffId:1,percentage:100}],outsider:[{staffId:1,percentage:60},{staffId:3,percentage:40}],
  duplicate:[{staffId:1,percentage:20},{staffId:1,percentage:80}],empty:[],malformed:'{',low:shares(49,50),high:shares(51,50),invalid:shares(true,99)})){
  test('No partial credit for '+label,()=>{
    for(const id of [1,2]){
      const r=creditedRevenue([sale(effort)],id);
      assert.equal(r.serviceRevenue,'0.00');assert.ok(r.commissionIssues.length);assert.equal(r.commissions.length,0);
    }
  });
}
for(const [a,b] of [[60,40],[50,50],[70,30],[0,100]]) test('RM 20 split '+a+'/'+b,()=>{
  const amounts=[1,2].map(id=>creditedRevenue([sale(shares(a,b))],id).commissions[0].amount);
  assert.deepEqual(amounts,[(a/5).toFixed(2),(b/5).toFixed(2)]);
});
for(const [basis,amount] of [['daily','100'],['hourly','12.50']]) test(basis+' wage for 23 full days and four hours',()=>{
  const x=fixture(amount);
  x.contracts[0].terms_snapshot.payBasis=basis;
  x.attendance[0]=punch('2025-04-01','09:00','13:00');
  if (basis==='hourly') x.policy.shortHours='status';
  const r=calculateSalary(x);
  assert.equal(r.totals.net,'2350.00'); assert.deepEqual(r.issues,[]);
});
for(const [multiplier,expected] of [[0,'2400.00'],[1.5,'2418.75'],[2,'2425.00'],[3,'2437.50']])
  test('One extra hour, multiplier '+(multiplier||'ineligible'),()=>{
    const x=fixture();
    x.policy.overtimeMultiplier=multiplier||3;
    x.contracts[0].overtime_enabled=Boolean(multiplier);
    x.attendance[0]=punch('2025-04-01','09:00','18:30');
    x.attendance[0].breaks=[{in:'2025-04-01T17:00:00+08:00',out:'2025-04-01T17:30:00+08:00'}];
    const r=calculateSalary(x);
    assert.equal(r.totals.net,expected);assert.deepEqual(r.issues,[]);
  });
test('Voucher, points and regular discount reduce the percentage pool',()=>{
  const line=sale(shares(60,40),{Bill:{subtotal:200,discount_amount:20,voucher_discount_amount:15,points_discount_amount:5}});
  assert.deepEqual([1,2].map(id=>creditedRevenue([line],id).commissions[0].amount),['9.60','6.40']);
});
test('An indivisible fixed cent is paid once',()=>{
  const line=sale(shares(50,50),{commission_type:'fixed',commission_value:'10.01'});
  assert.deepEqual([1,2].map(id=>creditedRevenue([line],id).commissions[0].amount),['5.01','5.00']);
});
test('Malformed share IDs must not coerce to staff number 1',()=>{
  for(const staffId of [true,[1],'01','1.0',' 1']) {
    const effort=shares(50,50);effort[0].staffId=staffId;
    assert.equal(creditedRevenue([sale(effort)],1).commissions.length,0);
  }
});
test('Malaysia midnight and a non-overlapping overnight shift',()=>{
  const {businessDate}=require('../src/utils/reportDates');
  assert.equal(businessDate(new Date('2025-04-30T15:59:59Z')),'2025-04-30');
  assert.equal(businessDate(new Date('2025-04-30T16:00:00Z')),'2025-05-01');
  const x=fixture();
  x.attendance[0]=punch('2025-04-01','22:00','06:00','2025-04-02');
  x.attendance[1]=punch('2025-04-02','06:00','14:00');
  assert.deepEqual(calculateSalary(x).issues,[]);
});

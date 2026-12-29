// Called only by run-payroll-isolated.cjs, which owns the database lifecycle.
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const { sequelize, Admin, Outlet, Contract, Attendance, LeaveType, Staff, Bill, BillLineItem, SalaryCalculation, Payment, PosShift } = require('../src/models');
const { localToday } = require('../src/services/contractTimeline');
assert.equal(process.env.NODE_ENV, 'test');
assert.match(sequelize.config.database, /^glowy_audit_\d+_[a-f0-9]{8}$/);
assert.equal(sequelize.config.host, '127.0.0.1');
const app = require('express')();
if (process.env.PAYROLL_UI) {
  app.use(require('express').static(process.env.PAYROLL_UI));
  app.get(['/payroll','/attendance/summary','/payroll/commission-masters','/login','/dashboard','/pos','/pos/bills','/contracts/list','/staff','/staff/add','/staff/edit/:id','/staff/:id','/contracts','/contracts/new','/contracts/view/:id','/contracts/masters','/attendance','/pos-management/shift-history'], (_req, res) => res.sendFile('index.html', { root: process.env.PAYROLL_UI }));
}
app.use(require('../src/app'));
const actor = (role, userType) => jwt.sign({ id: 1, role, userType }, process.env.JWT_SECRET, { expiresIn: '10m' });
const admin = actor('super_admin', 'admin'), manager = actor('manager', 'staff');
const month = '2025-04';
const policy = { divisor: 'working', shortHours: 'status', deductionBase: 'basic', prorateFixedDeductions: true };
let server;
async function api(path, status, body, token = admin, method = body ? 'POST' : 'GET') {
  const res = await fetch('http://127.0.0.1:' + server.address().port + '/api/' + path, {
    method, headers: { 'Content-Type': 'application/json', ...(token && { Authorization: 'Bearer ' + token }) },
    body: body && JSON.stringify(body)
  });
  const data = await res.json();
  assert.equal(res.status, status, path + ' ' + JSON.stringify(data).slice(0, 200));
  return data;
}
async function run() {
  server = await new Promise(resolve => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  const terms = { shift: { start_time: '09:00', end_time: '18:00', break_duration: 60 },
    workWeek: { operational_days: ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'] },
    salaryComponents: [{ code: 'BASIC', name: 'Basic', type: 'earning', calculationType: 'fixed', amount: '3000.00' }] };
  const sick = await LeaveType.create({ name: 'Sick', code: 'S', allow_anytime: true });
  const unpaid = await LeaveType.create({ name: 'Unpaid', code: 'U', allow_anytime: true, is_paid: false });
  await Contract.update({ terms_snapshot: terms, holiday_configuration: [{ startDate: '2025-04-03', name: 'Closed' }],
    leave_configuration: [sick, unpaid].map(t => ({ id: t.id, name: t.name, count: 1, isPaid: t.is_paid })) }, { where: { id: 1 } });
  await api('payroll/settings', 200, { policy, revision: 0 }, admin, 'PUT');
  await api('payroll?month=' + month, 403, null, actor('admin', 'customer'));
  await api('contracts', 401, null, null);
  await api('contracts', 403, null, manager);
  await api('contracts', 200);
  await api('staff', 401, null, null);
  await api('staff', 403, null, manager); // stale role and staff mapping
  const rosterAccount = await Admin.create({name:'Roster QA',role:'manager',outlet_id:1,email:'roster@example.invalid',password:'disabled'});
  const rosterToken = jwt.sign({id:rosterAccount.id,role:'manager',userType:'admin',outlet_id:1,permissions:['*']},process.env.JWT_SECRET);
  const roster = await api('staff',200,null,rosterToken);
  assert.equal(roster[0].contractDetails,undefined);
  assert.equal(roster[0].bankDetails,undefined);
  await api('staff/1',403,null,rosterToken);
  await api('contracts',403,null,rosterToken);
  await api('staff?outletId=999',403,null,rosterToken);
  await api('contract-groups',401,null,null);
  await api('contract-groups',403,null,rosterToken);
  await api('work-weeks',401,null,null);
  await api('users',403,null,rosterToken);
  // Global hardware settings must reject unauthenticated, customer and non-admin requests;
  // no printer is contacted or valid setting mutated by these tests.
  await api('printer/status',401,null,null);
  await api('printer/status',403,null,actor('admin','customer'));
  await api('printer/status',403,null,rosterToken);
  await api('printer/toggle',403,{enabled:true},rosterToken);
  await api('printer/test-print',403,{},rosterToken);
  await api('printer/settings',403,{comPort:'/tmp/not-a-printer'},rosterToken,'PUT');
  const printerBefore = await api('printer/status',200);
  await api('printer/settings',400,{comPort:'/tmp/not-a-printer'},admin,'PUT');
  await api('printer/settings',400,{paperWidth:100000000},admin,'PUT');
  assert.deepEqual(await api('printer/status',200), printerBefore);
  console.log('Verified printer settings require a current administrator and reject unsafe configuration.');
  await rosterAccount.update({is_active:false});
  await api('staff',403,null,rosterToken);
  await api('staff/1/advances', 410, { totalAdvanceAmount: 100, duration: 3 });
  await api('staff/1/service-bonus', 400, { enabled: true, target: 90, percent: 1.005, basis: 'services' }, admin, 'PUT');
  const today = { date: localToday(), staffId: 1 };
  const punch = (event, status = 200, token = admin) => api('attendance/' + event, status, today, token);
  await punch('check-in', 401, null);
  await punch('check-in', 403, manager);
  await punch('check-out', 409);
  await punch('break-in', 409);
  const previous = new Date(Date.parse(today.date) - 86400000).toISOString().slice(0,10);
  const openShift = await Attendance.create({staff_id:1, date:previous, status:'present', breaks:[],
    check_in:{timestamp:previous + 'T23:00:00+08:00'}});
  await punch('check-in',409);
  await openShift.destroy();
  await punch('check-in');
  await punch('check-in', 409);
  await punch('break-in');
  await punch('break-in', 409);
  await punch('check-out', 409);
  await punch('break-out');
  await punch('break-out', 409);
  await punch('break-in');
  await punch('break-out');
  await punch('check-out');
  await punch('check-out', 409);
  const record = await Attendance.findOne({ where: { staff_id: 1, date: today.date } });
  assert.equal(record.breaks.length, 2);
  assert.ok(record.breaks.every(b => b.out && b.in < b.out));
  const leave = (date, type = sick, status = 201, duration = 'full') => api('leave-requests', status,
    { staffId: 1, leaveTypeId: type.id, startDate: date, endDate: date, duration, reason: 'Test' });
  const preview = (adjustments = []) => api('payroll/1/preview', 200, { month, adjustments });
  const review = (r, decision) => api('leave-requests/' + r.id + '/review', 200, { decision });
  await leave('2025-04-03', sick, 400);
  await leave('2025-04-01', sick, 400, 'half');
  await review(await leave('2025-04-01'), 'rejected');
  const cancelled = await leave('2025-04-01');
  await api('leave-requests/' + cancelled.id + '/cancel', 200, {});
  const pending = await leave('2025-04-01');
  assert.ok((await preview()).calculation.issues.some(i => i.includes('Pending leave')));
  await leave('2025-04-01', unpaid, 400);
  await review(pending, 'approved');
  await leave('2025-04-02', sick, 400);
  await review(await leave('2025-04-02', unpaid), 'approved');
  assert.deepEqual((await api('leave-requests/context?staffId=1&date=2025-04-02', 200)).balances.map(b => b.remaining), [0,0]);
  const mark = (date, status, code = 200) => api('attendance/mark', code, { staffId: 1, date, status });
  await mark('2025-04-01', 'absent', 409);
  for (let i = 4; i <= 30; i++) {
    const date = month + '-' + String(i).padStart(2, '0');
    await Attendance.create({ staff_id: 1, date, status: 'present', breaks: [],
      check_in: { timestamp: date + 'T09:00:00+08:00' }, check_out: { timestamp: date + 'T17:00:00+08:00' } });
  }
  const adjacent = await Attendance.create({staff_id:1, date:'2025-05-01',status:'present',breaks:[],
    check_in:{timestamp:'2025-05-01T01:00:00+08:00'},check_out:{timestamp:'2025-05-01T09:00:00+08:00'}});
  const last = await Attendance.findOne({where:{staff_id:1,date:'2025-04-30'}});
  const original = last.check_out;
  await last.update({check_out:{timestamp:'2025-05-01T02:00:00+08:00'}});
  const boundary = await preview();
  assert.ok(boundary.calculation.issues.some(i => i.includes('Overlapping attendance')), 'April should detect May overlap');
  const may = await api('payroll/1/preview',200,{month:'2025-05'});
  assert.ok(may.calculation.issues.some(i => i.includes('Overlapping attendance')), 'May should detect April overlap');
  await api('payroll/1/save',400,{month,revision:0,sourceHash:boundary.sourceHash,finalize:true});
  await api('payroll/1/save',400,{month:'2025-05',revision:0,sourceHash:may.sourceHash,finalize:true});
  assert.equal(may.calculation.summary.workedHours,0);
  await last.update({check_out:original});
  await adjacent.destroy();
  assert.equal((await preview()).calculation.totals.net, '2896.55');
  await mark('2025-04-04', 'half_day');
  assert.equal((await preview()).calculation.totals.net, '2844.83');
  await mark('2025-04-04', 'present');
  await api('staff/1/service-bonus', 200, { enabled: true, target: 90, percent: 10, basis: 'services' }, admin, 'PUT');
  for (const [i, timestamp] of ['2025-04-01T00:00:00','2025-04-30T23:59:59','2025-05-01T00:00:00','2025-04-15T10:00:00'].entries()) {
    const bill = await Bill.create({ bill_number: 'TEST' + i, outlet_id: 1, subtotal: 100, discount_amount: 10,
      createdAt: new Date(timestamp + '+08:00'), status: i === 3 ? 'unpaid' : 'paid' });
    await BillLineItem.create({ bill_id: bill.id, item_id: 1, item_type: 'service', item_name: 'Cut',
      price: 100, qty: 1, staff_ids: [1,2], staff_effort: i ? null : [{ staffId: 1, percentage: 50 }, { staffId: 2, percentage: 50 }] });
  }
  const mismatched = await BillLineItem.findOne({where:{staff_effort:{[require('sequelize').Op.ne]:null}}});
  const validEffort = mismatched.staff_effort;
  await mismatched.update({staff_effort:[{staffId:1,percentage:100}]});
  const conflict = await preview();
  assert.ok(conflict.calculation.issues.some(i => i.includes('Invalid staff allocation')));
  assert.equal(conflict.calculation.totals.net, '2896.55');
  await api('payroll/1/save',400,{month,revision:0,sourceHash:conflict.sourceHash,finalize:true});
  await mismatched.update({staff_effort:validEffort});
  const adjustments = [{ name: 'Advance', type: 'deduction', reason: 'Verified', amount: '20.01' }];
  const p = await preview(adjustments);
  assert.deepEqual(p.calculation.issues, []);
  assert.equal(p.calculation.serviceBonus.creditedServices, '90.00');
  assert.equal(p.calculation.totals.net, '2885.54');
  const save = { month, revision: 0, adjustments, sourceHash: p.sourceHash, finalize: true };
  await api('payroll/1/save', 409, { ...save, adjustments: [] });
  await api('payroll/1/save', 200, save);
  await api('payroll/1/save', 409, save);
  await mark('2025-04-04', 'half_day', 409);
  await api('leave-requests/' + pending.id + '/cancel', 409, { reason: 'Test' });
  await Staff.update({ service_bonus_percent: 99 }, { where: { id: 1 } });
  const rows = await SalaryCalculation.findAll();
  assert.equal(rows.length, 1);
  const snapshot = JSON.parse(rows[0].snapshot);
  assert.equal(snapshot.totals.net, '2885.54');
  assert.equal(snapshot.sources.credits.length, 2);
  assert.deepEqual((await api('payroll?month=' + month, 200))[0].totals, snapshot.totals);
  assert.deepEqual((await api('payroll/1?month=' + month, 200)).calculation, snapshot);
  const summary = await api('attendance/summary?year=2025&month=4', 200);
  assert.equal(summary['2025-04-03'].absent, 0);
  assert.equal(summary['2025-04-01'].paidLeave, 1);
  assert.equal(summary['2025-04-02'].absent, 1);
  await api('staff/1', 409, null, admin, 'DELETE');
  // A transfer must not move the finalized payroll or its payment.
  const other = await Outlet.create({ name: 'Other', code: 'SECOND', city: 'Test' });
  const outletAdmin = jwt.sign({ id: 1, role: 'admin', userType: 'admin', outlet_id: other.id }, process.env.JWT_SECRET);
  const history = 'payroll/1?month=' + month;
  await api(history, 403, null, manager);
  await api(history, 403, null, outletAdmin);
  const { SalaryPayment } = require('../src/models');
  async function account(role, outlet_id) {
    const a = await Admin.create({ role, outlet_id, name: role, email:role + outlet_id + '@example.invalid',password:'disabled' });
    return jwt.sign({ id:a.id, role, userType:'admin', outlet_id }, process.env.JWT_SECRET);
  }
  const mine = await account('manager',1), theirs = await account('admin',other.id);
  await api(history, 403, null, theirs);
  await api(history, 200, null, mine);
  assert.deepEqual(await api('staff',200,null,theirs),[]);
  await api('staff?outletId=1',403,null,theirs);
  await api('staff/1',403,null,theirs);
  const person = await Staff.findByPk(1);
  const lookup = 'search?type=staff&q='+encodeURIComponent(person.first_name);
  assert.ok((await api(lookup,200)).results.staff.some(s=>s.id===1));
  assert.deepEqual((await api(lookup,200,null,theirs)).results.staff,[]);
  assert.deepEqual((await api(lookup,200,null,mine)).results.staff,[]);
  await api('staff/1/service-bonus',403,{enabled:true,target:90,percent:10,basis:'services'},theirs,'PUT');
  await api('attendance?outletId=1',403,null,theirs);
  await api('attendance/summary?year=2025&month=4&outletId=1',403,null,theirs);
  await api('attendance/mark',403,{staffId:1,date:'2025-04-04',status:'absent'},theirs);
  assert.deepEqual(await api('contracts',200,null,theirs),[]);
  await api('contracts/1',404,null,theirs);
  await api('contracts/1/document',403,null,theirs);
  await api('contracts/1/document/download',403,null,theirs);
  await api('contracts/1',403,null,theirs,'DELETE');
  await api('leave-requests/context?staffId=1&date=2025-04-01',403,null,theirs);
  assert.deepEqual(await api('leave-requests?all=true',200,null,theirs),[]);
  await api('leave-requests/'+pending.id+'/cancel',403,{reason:'Cross outlet'},theirs);
  const context = await api('leave-requests/context?staffId=1&date=2025-04-01',200);
  assert.deepEqual(Object.keys(context.staff).sort(),['assigned_outlet_id','first_name','id','last_name']);
  await api('users',403,null,theirs);
  console.log('Verified HR current identity, outlet scope, document protection, leave data minimization and master authentication');

  assert.deepEqual(await api('payroll?month=' + month, 200, null, theirs), []);
  await api('payroll/settings',403,{ policy,revision:1 },mine,'PUT');
  await api('payroll/1/preview',403,{month:'2025-03'},theirs);
  const pay = {month, revision:1, method:'bank_transfer', paidOn:'2025-05-06',reference:'EXT-1'};
  await api('payroll/1/paid',403,pay,theirs);
  await api('payroll/1/paid',409,{...pay,month:'2025-03'},mine);
  await api('payroll/1/paid',400,{...pay,paidOn:'2099-05-06'},mine);
  await api('payroll/1/paid',409,{...pay,revision:2},mine);
  const markOnce = () => fetch('http://127.0.0.1:' + server.address().port + '/api/payroll/1/paid', {
    method:'POST', headers:{Authorization:'Bearer '+mine,'Content-Type':'application/json'}, body: JSON.stringify({...pay,amount:1})
  }).then(v=>v.status);
  assert.deepEqual((await Promise.all([markOnce(),markOnce()])).sort(),[201,409]);
  assert.equal(await SalaryPayment.count(),1);
  assert.equal(Number((await api(history,200,null,mine)).payment.amount),2885.54);
  await api('payroll/1/paid',409,pay,admin);
  assert.deepEqual(await api('payroll/1/history',200,null,theirs),[]);
  const advance = {firstMonth:'2025-05',amount:'100.01',installments:3,reference:'A1'};
  await api('payroll/1/advances',403,advance,theirs);
  await api('payroll/1/advances',403,advance,mine);
  await api('payroll/1/advances',409,{...advance,firstMonth:'2025-04'},admin);
  const oldPreview = await api('payroll/1/preview',200,{month:'2025-05'},mine);
  await api('payroll/1/advances',201,advance,admin);
  await api('payroll/1/advances',409,advance,admin);
  await api('payroll/1/save',409,{month:'2025-05',revision:0,sourceHash:oldPreview.sourceHash},mine);
  const plans = await api('payroll/1/advances',200,null,mine);
  assert.deepEqual(plans[0].items.map(i=>i.amount),['33.34','33.34','33.33']);
  for (const [m, expected] of [['05','33.34'],['06','33.34'],['07','33.33'],['08',undefined]]) {
    const result = await api('payroll/1/preview',200,{month:'2025-'+m},mine);
    assert.equal(result.calculation.deductions.find(l=>l.advanceId)?.amount,expected);
  }
  console.log('Verified outlet access, payment race, amount, history, installment rounding and invalidated preview');
  await Staff.update({ assigned_outlet_id: other.id }, { where: { id: 1 } });
  assert.equal((await api('payroll?month=' + month, 200))[0].outletId, 1);
  await api(history,403,null,theirs);
  await api(history,200,null,mine);
  assert.equal((await api('payroll?month=2025-03', 200))[0].outletId, other.id);
  await Staff.update({ assigned_outlet_id: 1 }, { where: { id: 1 } });
  const future = await api('payroll/1/preview', 200, { month: '2099-01' });
  await api('payroll/1/save', 400, { month: '2099-01', sourceHash: future.sourceHash, revision: 0, finalize: true });
  const incomplete = await api('payroll/1/preview', 200, { month: '2025-03' });
  await api('payroll/1/save', 400, { month: '2025-03', sourceHash: incomplete.sourceHash, revision: 0, finalize: true });
  assert.equal(await SalaryCalculation.count(), 1);
  console.log('Payroll SQL workflow passed');
  if (process.env.PAYROLL_UI) {
    await Attendance.bulkCreate(Array.from({ length: 28 }, (_, i) => {
      const date = '2025-02-' + String(i + 1).padStart(2, '0');
      return { date, staff_id: 1, status: 'present', check_in: { timestamp: date + 'T09:00:00+08:00' },
        check_out: { timestamp: date + 'T17:00:00+08:00' }, breaks: [] };
    }));
    const child = require('node:child_process').spawn('python', [require.resolve('./payroll-browser.py')], { stdio: ['pipe','inherit','inherit'] });
    child.stdin.end(JSON.stringify({ token: admin, browser: process.env.CHROMIUM_PATH || '/usr/bin/chromium',
      url: 'http://127.0.0.1:' + server.address().port }));
    assert.equal(await new Promise(resolve => child.on('exit', resolve)), 0);
    const finalized = await SalaryCalculation.findOne({where: {staff_id:1, month_key:'2025-02'}});
    assert.equal(finalized.status,'finalized');
    assert.equal(JSON.parse(finalized.snapshot).totals.net,'3012.34');
  }
  const later = '2025-08';
  const advanced = await Promise.all([
    api('payroll/1/advances',201,{firstMonth:later,amount:'100.00',installments:1,reference:'AUD-FULL'}),
    api('payroll/1/advances',201,{firstMonth:later,amount:'100.01',installments:3,reference:'AUD-SPLIT'})
  ]);
  await Attendance.bulkCreate(Array.from({length:31},(_,i)=>{
    const date=later+'-'+String(i+1).padStart(2,'0');
    return {staff_id:1,date,status:'present',check_in:{timestamp:date+'T09:00:00+08:00'},check_out:{timestamp:date+'T17:00:00+08:00'},breaks:[]};
  }));
  const latest = await api('payroll/1/preview',200,{month:later},mine);
  assert.deepEqual(latest.calculation.issues,[]);
  assert.equal(latest.calculation.totals.net,'2866.66');
  await api('payroll/1/save',200,{month:later,revision:0,sourceHash:latest.sourceHash,finalize:true},mine);
  await api('payroll/1/paid',201,{month:later,revision:1,method:'other',paidOn:'2025-09-01',reference:'SIMULATION-NO-TRANSFER'},mine);
  const balances = await api('payroll/1/advances',200,null,mine);
  assert.equal(balances.find(a=>a.id===advanced[0].id).outstanding,'0.00');
  assert.equal(balances.find(a=>a.id===advanced[1].id).outstanding,'66.67');
  const historical = (await api(history,200,null,mine)).calculation.employee.name;
  await Staff.update({first_name:'Renamed'}, {where:{id:1}});
  assert.equal((await api(history,200,null,mine)).calculation.employee.name,historical);
  console.log('Verified manager approval, concurrent advance creation, paid recovery balances and historical employee name');
  // New service/API workflow in isolated SQL only. No customer phone, messaging or external payment.
  const collaborator = await Staff.create({first_name:'QA',last_name:'Commission',phone:'9000000078',personal_email:'commission@example.invalid',joining_date:'2025-01-01',assigned_outlet_id:1});
  await api('services',400,{service_name:'Invalid QA',price:200},admin);
  await api('services',403,{service_name:'Global QA',price:200,commission_type:'percentage',commission_value:10},mine);
  const service = await api('services',201,{service_name:'QA Commission',price:200,commission_type:'percentage',commission_value:10,assigned_outlet_ids:[1]},admin);
  const line = {itemId:service.id,itemType:'service',itemName:service.service_name,qty:1,price:200,staffIds:['1',String(collaborator.id)],staffEffort:[{staffId:'1',percentage:60},{staffId:String(collaborator.id),percentage:40}]};
  const sale = {outletId:1,paymentMethod:'Cash',lineItems:[line],paymentDetails:[{paymentMode:'cash',amount:200}],tax:0,sendWhatsApp:false,checkoutKey:'QA-payroll-commission-1'};
  await api('pos/checkout',403,sale,theirs);
  await api('pos/checkout',400,{...sale,checkoutKey:'QA-payroll-invalid',lineItems:[{...line,staffEffort:[{staffId:'1',percentage:100}]}]},mine);
  const bill = await api('pos/checkout',201,sale,mine);
  assert.equal((await api('pos/checkout',200,sale,mine)).id,bill.id);
  assert.equal((await Payment.findOne({where:{bill_id:bill.id}})).payment_date,localToday());
  await api('pos/bills/'+bill.id,403,null,theirs);
  const billNumber = (await Bill.findByPk(bill.id)).bill_number;
  const billLookup = 'search?type=bills&q='+encodeURIComponent(billNumber);
  assert.ok((await api(billLookup,200,null,mine)).results.bills.some(b=>b.id===bill.id));
  assert.deepEqual((await api(billLookup,200,null,theirs)).results.bills,[]);
  await api('pos/bills/'+bill.id+'/payments',403,{amount:5},theirs);
  await api('pos/bills/'+bill.id,403,{lineItems:[line]},theirs,'PUT');
  await api('services/'+service.id,403,{commission_type:'percentage',commission_value:99},theirs,'PUT');
  await api('services/'+service.id,200,{commission_type:'fixed',commission_value:7},admin,'PUT');
  const persisted = await BillLineItem.findOne({where:{bill_id:bill.id}});
  assert.equal(persisted.commission_type,'percentage');
  assert.equal(Number(persisted.commission_value),10);
  const {creditedRevenue} = require('../src/services/serviceRevenue');
  let lines = await BillLineItem.findAll({where:{bill_id:bill.id},include:[{model:Bill}]});
  assert.deepEqual([1,collaborator.id].map(id=>creditedRevenue(lines,id).commissions[0].amount),['12.00','8.00']);
  await api('pos/bills/'+bill.id,200,{lineItems:[{...line,billLineId:persisted.id}],discountAmount:20},mine,'PUT');
  lines = await BillLineItem.findAll({where:{bill_id:bill.id},include:[{model:Bill}]});
  assert.deepEqual([1,collaborator.id].map(id=>creditedRevenue(lines,id).commissions[0].amount),['10.80','7.20']);
  // Date this synthetic paid sale into a closed calendar month before calculating payroll.
  await Bill.update({createdAt:new Date('2025-07-15T12:00:00+08:00')},{where:{id:bill.id},silent:true});
  await api('pos/bills/'+bill.id+'/returns/preview',400,{items:[{lineId:persisted.id,quantity:1}]},mine);
  await Staff.update({assigned_outlet_id:other.id},{where:{id:1}});
  await api('payroll/1/preview',409,{month:'2025-07'},admin);
  await Staff.update({assigned_outlet_id:1},{where:{id:1}});
  await Bill.update({status:'cancelled'},{where:{id:bill.id}});
  const cancelledSale = await api('payroll/1/preview',200,{month:'2025-07'},mine);
  assert.deepEqual(cancelledSale.calculation.commissions,[]);
  await Bill.update({status:'paid'},{where:{id:bill.id}});
  await Attendance.bulkCreate(Array.from({length:31},(_,i)=>{
    const date='2025-07-'+String(i+1).padStart(2,'0');
    return {staff_id:1,date,status:'present',check_in:{timestamp:date+'T09:00:00+08:00'},check_out:{timestamp:date+'T17:00:00+08:00'},breaks:[]};
  }));
  const commissionPayroll = await api('payroll/1/preview',200,{month:'2025-07'},mine);
  assert.equal(commissionPayroll.calculation.commissions[0].amount,'10.80');
  // Existing A1 installment 33.33 and 99% bonus on credited RM108 = 106.92.
  assert.equal(commissionPayroll.calculation.totals.net,'3084.39');
  await api('payroll/1/save',200,{month:'2025-07',revision:0,sourceHash:commissionPayroll.sourceHash,finalize:true},mine);
  await api('payroll/1/paid',201,{month:'2025-07',revision:1,method:'other',paidOn:'2025-08-01',reference:'QA-COMMISSION-NO-TRANSFER'},mine);
  console.log('Verified service API, POS idempotency, invalid commission shares, outlet guards, rate snapshot, discount and paid commission payroll');
  // Actual linked account, authenticated through login rather than a seeded bearer.
  const password = require('node:crypto').randomBytes(24).toString('base64url');
  const email = 'linked-manager@example.invalid';
  const linkedAccount = await Admin.create({name:'Linked Manager',email,password:await require('bcryptjs').hash(password,10),role:'manager',outlet_id:1});
  await collaborator.update({user_id:linkedAccount.id,access_role:'manager',status:'active',biometric_code:'QA-BIO-2'});
  const login = await api('auth/login',200,{email,password},null);
  assert.equal(login.user.userType,'staff');
  assert.equal(login.user.role,'manager');
  const linked = login.token;
  await api('pos/bills/'+bill.id,400,{outletId:other.id,lineItems:[line]},linked,'PUT');
  assert.equal((await Bill.findByPk(bill.id)).outlet_id,1);
  const otherService = await api('services',201,{service_name:'Other commissioned service',price:200,commission_type:'percentage',commission_value:10,assigned_outlet_ids:[other.id]},admin);
  const otherEmployee = await Staff.create({first_name:'Foreign',last_name:'Employee',phone:'9000000079',personal_email:'other-employee@example.invalid',joining_date:'2025-01-01',assigned_outlet_id:other.id,biometric_code:'QA-BIO-3'});
  const otherLine = {...line,itemId:otherService.id,itemName:otherService.service_name,staffIds:[String(otherEmployee.id)],staffEffort:[{staffId:String(otherEmployee.id),percentage:100}]};
  const t1 = (await api('pos-shifts/terminals',201,{outlet_id:1,name:'QA Home',code:'QA-HOME'},admin)).terminal;
  const t2 = (await api('pos-shifts/terminals',201,{outlet_id:other.id,name:'QA Foreign',code:'QA-FOREIGN'},admin)).terminal;
  const shift = (await api('pos-shifts/shifts/open',201,{pos_terminal_id:t2.id,outlet_id:other.id,opening_cash:0},admin)).shift;
  assert.deepEqual((await api('pos-shifts/terminals',200,null,linked)).terminals.map(t=>t.id),[t1.id]);
  await api('pos-shifts/terminals?outlet_id='+other.id,403,null,linked);
  await api('pos-shifts/shifts/active?terminal_id='+t2.id,403,null,linked);
  await api('pos-shifts/shifts/'+shift.id+'/x-report',403,null,linked);
  await api('pos-shifts/shifts/'+shift.id+'/cash-movement',403,{type:'CASH_IN',amount:1},linked);
  await api('pos-shifts/shifts/'+shift.id+'/close',403,{actual_closing_cash:0},linked);
  await api('pos-shifts/shifts/open',400,{pos_terminal_id:t1.id,outlet_id:other.id,opening_cash:0},admin);
  await api('pos/checkout',400,{...sale,checkoutKey:'QA-WRONG-SHIFT',posTerminalId:t2.id,posShiftId:shift.id},admin);
  const otherBill = await api('pos/checkout',201,{...sale,outletId:other.id,lineItems:[otherLine],discountAmount:5.60,paymentDetails:[{paymentMode:'cash',amount:194.40}],checkoutKey:'QA-OTHER-EDIT',posTerminalId:t2.id,posShiftId:shift.id},admin);
  const otherLedger = await api('pos/bills/'+otherBill.id,200);
  assert.equal(otherLedger.lineItems[0].commissionType,'percentage');
  await api('pos/bills/'+otherBill.id,403,null,linked);
  assert.deepEqual((await api('outlets',200,null,linked)).map(o=>o.id),[1]);
  await api('outlets/'+other.id,403,null,linked);
  await api('outlets/'+other.id+'/financial-summary',403,null,linked);
  await api('dashboard/summary?outletId='+other.id,403,null,linked);
  const scopedDash = await api('dashboard/summary',200,null,linked);
  assert.equal(scopedDash.metrics.activeOutlets,1);
  assert.ok(scopedDash.todayOrders.recentBills.every(b=>b.id!==otherBill.id));
  const ownDash = await api('dashboard/summary?outletId=1',200,null,linked);
  assert.deepEqual(scopedDash.summary,ownDash.summary);
  const foreignDash = await api('dashboard/summary?outletId='+other.id,200);
  assert.equal(foreignDash.summary.avgBillValue,194.40);
  assert.equal(foreignDash.summary.totalRevenue,194.40);
  await api('pos-shifts/terminals',401,null,null);
  await api('pos-shifts/terminals',403,null,actor('admin','customer'));
  const cashierToken = await account('cashier',other.id);
  assert.deepEqual((await api('pos-shifts/terminals',200,null,cashierToken)).terminals[0].shifts,[]);
  await api('pos-shifts/shifts/'+shift.id+'/x-report',403,null,cashierToken);
  await api('pos-shifts/shifts/'+shift.id+'/cash-movement',403,{type:'CASH_IN',amount:1},cashierToken);
  await api('dashboard/summary',403,null,cashierToken);
  await api('payroll?month=2025-01',403,null,cashierToken);
  // Simulated Malaysia midnight: UTC April 30 16:00 is Malaysia May 1 00:00.
  await PosShift.update({opened_at:new Date('2025-04-30T16:00:00Z')},{where:{id:shift.id}});
  assert.deepEqual((await api('pos-shifts/shifts/history?startDate=2025-05-01&endDate=2025-05-01',200)).shifts.map(s=>s.id),[shift.id]);
  assert.equal((await api('pos-shifts/shifts/history?startDate=2025-04-30&endDate=2025-04-30',200)).shifts.length,0);
  await api('pos-shifts/shifts/history?startDate=2025-05-02&endDate=2025-05-01',400);
  await Bill.update({createdAt:new Date('2025-04-30T16:00:00Z')},{where:{id:otherBill.id},silent:true});
  console.log('Verified Malaysia business-date payment record and shift-history midnight boundary');

  const shiftReportPath = id => 'pos-shifts/shifts/'+id+'/x-report';
  const openReport = (await api(shiftReportPath(shift.id),200)).report;
  assert.equal(openReport.shift.status,'OPEN');
  assert.equal(openReport.shift.outlet.id,other.id);
  assert.equal(Number(openReport.expectedCash),194.40);
  assert.equal(openReport.shift.actual_closing_cash,null);
  assert.equal(openReport.shift.variance,null);
  const { whatsappService } = require('../src/services/whatsappService');
  const { generateZReportPDFBuffer } = require('../src/services/pdfService');
  // Guard is exercised against the real API; no outbound WhatsApp call is permitted.
  const originalDispatch = whatsappService.sendZReportToOwner;
  let attempts = 0;
  whatsappService.sendZReportToOwner = async () => { attempts++; return {success:false,reason:'Test dispatch disabled'}; };
  let closedShift;
  try {
    await api('pos-shifts/shifts/'+shift.id+'/send-whatsapp',409,{});
    assert.equal(attempts,0);
    await api('pos-shifts/shifts/'+shift.id+'/send-whatsapp',403,{},linked);
    assert.equal(attempts,0);
    assert.throws(()=>generateZReportPDFBuffer(openReport),/closed shift/);
    assert.equal((await originalDispatch.call(whatsappService,openReport)).success,false);
    closedShift = (await api('pos-shifts/shifts/open',201,{pos_terminal_id:t1.id,outlet_id:1,opening_cash:12.34})).shift;
    const closedReport = (await api('pos-shifts/shifts/'+closedShift.id+'/close',200,{actual_closing_cash:0,closing_notes:'QA only; no funds moved'})).report;
    assert.equal(closedReport.shift.status,'CLOSED');
    assert.equal(Number(closedReport.shift.actual_closing_cash),0);
    assert.equal(Number(closedReport.shift.expected_closing_cash),12.34);
    assert.equal(Number(closedReport.shift.variance),-12.34);
    assert.equal(Number(closedReport.expectedCash),12.34);
    const reread = (await api(shiftReportPath(closedShift.id),200)).report;
    assert.equal(reread.shift.outlet.id,1);
    assert.equal(Number(reread.expectedCash),12.34);
    assert.ok(generateZReportPDFBuffer(reread).subarray(0,5).equals(Buffer.from('%PDF-')));
    assert.equal((await PosShift.findByPk(shift.id)).status,'OPEN');
  } finally {
    whatsappService.sendZReportToOwner = originalDispatch;
  }
  console.log('Verified open shift cannot dispatch a final report, outlet identity, and closed shift zero count / persisted variance; no external messages');



  assert.equal((await api('pos/catalog?outletId='+other.id,200)).find?.(item=>item.id===otherService.id && item.type==='service')?.commissionType,'percentage');
  await Staff.update({biometric_code:'QA-BIO-1'},{where:{id:1}});
  const {ContractGroup} = require('../src/models');
  const g1 = await ContractGroup.create({name:'Reference group',start_date:'2025-01-01',employee_id:1});
  await Contract.update({group_id:g1.id,end_date:'2025-12-31'},{where:{id:1}});
  await ContractGroup.create({name:'Second employee group',start_date:'2025-01-01',employee_id:collaborator.id});
  if (process.env.PAYROLL_UI) {
    const cameraStaff = await Staff.create({first_name:'Camera',last_name:'QA',phone:'9000000088',personal_email:'camera-qa@example.invalid',joining_date:localToday(),assigned_outlet_id:1});
    await Contract.create({employee_id:cameraStaff.id,type_id:1,start_date:localToday(),status:'active',code:'CAM-QA',title:'Camera QA',terms_snapshot:terms});
    await Attendance.bulkCreate(Array.from({length:31},(_,i)=>{
      const date='2025-01-'+String(i+1).padStart(2,'0');
      return {staff_id:1,date,status:'present',check_in:{timestamp:date+'T09:00:00+08:00'},check_out:{timestamp:date+'T17:00:00+08:00'},breaks:[]};
    }),{ignoreDuplicates:true});
    const preview = await api('payroll/1/preview',200,{month:'2025-01'},linked);
    assert.equal(preview.calculation.totals.net,'3000.00');
    await api('payroll/1/save',200,{month:'2025-01',revision:0,sourceHash:preview.sourceHash,finalize:false},linked);
    const child = require('node:child_process').spawn('python',[require.resolve('./payroll-connected-regression.py')],{stdio:['pipe','inherit','inherit']});
    child.stdin.end(JSON.stringify({token:admin,email,password,otherBillId:otherBill.id,otherBillNumber:(await Bill.findByPk(otherBill.id)).bill_number,otherOutletId:other.id,openShiftId:shift.id,closedShiftId:closedShift.id,collaboratorId:collaborator.id,browser:process.env.CHROMIUM_PATH,url:'http://127.0.0.1:'+server.address().port}));
    assert.equal(await new Promise(resolve=>child.on('exit',resolve)),0);
    const january = await api('payroll/1?month=2025-01',200,null,linked);
    assert.equal(january.calculation.totals.net,'3000.00');
    assert.equal(january.payment.reference,'QA-MANAGER-JAN');
    const camera = await Attendance.findOne({where:{staff_id:cameraStaff.id,date:localToday()}});
    assert.equal(camera.status,'present');
    assert.ok(camera.check_in.photo.startsWith('data:image/jpeg;base64,'));
    assert.ok(camera.check_out.photo.startsWith('data:image/jpeg;base64,'));
    assert.equal(camera.breaks.length,1);
    assert.ok(camera.breaks[0].out && camera.breaks[0].outPhoto.startsWith('data:image/jpeg;base64,'));
    assert.ok(Date.parse(camera.check_in.timestamp)<Date.parse(camera.breaks[0].in));
    assert.ok(Date.parse(camera.breaks[0].out)<Date.parse(camera.check_out.timestamp));
    console.log('Verified synthetic camera attendance check-in, break and checkout persisted');

  }
  await linkedAccount.update({is_active:false});
  await api('payroll?month=2025-01',403,null,linked);
  console.log('Verified linked manager login, POS original outlet, cross-outlet shift guards, and revoked account');

  // Completed daily/hourly payroll using independently chosen 8h + 4h fixtures.
  // Only this disposable database's salary setting changes; the local user's settings are untouched.
  const currentSetting = await api('payroll/settings',200);
  await api('payroll/settings',200,{policy:{...policy,shortHours:'hours'},revision:currentSetting.revision},admin,'PUT');
  for (const [basis, rate, suffix] of [['daily','100.00','91'],['hourly','12.50','92']]) {
    const employee = await Staff.create({first_name:'QA '+basis,last_name:'Completed',employee_code:'QA-COMPLETE-'+basis.toUpperCase(),phone:'90000000'+suffix,
      personal_email:basis+'-completed@example.invalid',joining_date:'2025-09-01',assigned_outlet_id:1});
    await Contract.create({employee_id:employee.id,type_id:1,start_date:'2025-09-01',end_date:'2025-09-02',status:'active',
      code:'QA-'+basis,title:'QA '+basis,terms_snapshot:{...terms,payBasis:basis,salaryComponents:[{...terms.salaryComponents[0],amount:rate}]}});
    await Attendance.bulkCreate([
      {staff_id:employee.id,date:'2025-09-01',status:'present',check_in:{timestamp:'2025-09-01T09:00:00+08:00'},check_out:{timestamp:'2025-09-01T18:00:00+08:00'},
        breaks:[{in:'2025-09-01T12:00:00+08:00',out:'2025-09-01T13:00:00+08:00'}]},
      {staff_id:employee.id,date:'2025-09-02',status:'half_day',check_in:{timestamp:'2025-09-02T09:00:00+08:00'},check_out:{timestamp:'2025-09-02T13:00:00+08:00'},breaks:[]}
    ]);
    const period = '2025-09', path = 'payroll/'+employee.id;
    const draft = await api(path+'/preview',200,{month:period});
    assert.deepEqual(draft.calculation.issues,[]);
    assert.deepEqual(draft.calculation.totals,{earnings:'200.00',deductions:'50.00',net:'150.00'});
    assert.equal(draft.calculation.summary.workedHours,12);
    assert.equal(draft.calculation.summary.scheduledHours,16);
    const finalized = await api(path+'/save',200,{month:period,revision:0,sourceHash:draft.sourceHash,finalize:true});
    assert.equal(finalized.status,'finalized');
    assert.equal(finalized.payment,null);
    const pay = {month:period,revision:1,method:'other',paidOn:'2025-10-01',reference:'QA-'+basis+'-NO-TRANSFER'};
    await api(path+'/paid',201,pay);
    await api(path+'/paid',409,pay);
    const reread = await api(path+'?month='+period,200);
    assert.deepEqual(reread.calculation.totals,draft.calculation.totals);
    assert.equal(reread.payment.reference,pay.reference);
    assert.equal(reread.payment.amount,'150.00');
    assert.equal(await SalaryPayment.count({where:{staff_id:employee.id,month_key:period}}),1);
  }
  console.log('Verified completed daily and hourly payroll via SQL/API: gross RM200, deduction RM50, net RM150, finalized and recorded once for each; no transfers');
  if (process.env.PAYROLL_UI) {
    const child = require('node:child_process').spawn('python',[require.resolve('./payroll-completed-payslips.py')],{stdio:['pipe','inherit','inherit']});
    child.stdin.end(JSON.stringify({token:admin,browser:process.env.CHROMIUM_PATH,url:'http://127.0.0.1:'+server.address().port}));
    assert.equal(await new Promise(resolve=>child.on('exit',resolve)),0);
  }




}
run().catch(e => { console.error(e); process.exitCode = 1; }).finally(async () => {
  if (server) server.close();
  await sequelize.close();
  process.exit(process.exitCode || 0);
});

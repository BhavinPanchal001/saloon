const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const configDir = fs.mkdtempSync(path.join(os.tmpdir(), 'glowy-badges-'));
process.env.BUSINESS_CONFIG_FILE = path.join(configDir, 'settings.json');
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const { sequelize, Admin, Payment, Appointment } = require('../src/models');
let server, base, token;
const sign = claims => jwt.sign(claims, process.env.JWT_SECRET, { expiresIn: '5m' });
before(async () => {
  assert.match(sequelize.config.database, /^glowy_audit_\d+_[0-9a-f]{8}$/, 'Use npm run test:inventory');
  const account = await Admin.create({ email: 'local-audit@example.invalid', name: 'Fixture', password: await bcrypt.hash('original-fixture', 10) });
  token = sign({ id: account.id, role: 'admin', userType: 'admin' });
  server = require('../src/app').listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  base = 'http://127.0.0.1:' + server.address().port + '/api';
});
after(async () => {
  if (server) await new Promise(resolve => server.close(resolve));
  await sequelize.close();
  fs.rmSync(configDir, { recursive: true, force: true });
});
async function request(path, authorization, body, method = body ? 'POST' : 'GET') {
  const result = await fetch(base + path, { method, headers: {
    'Content-Type': 'application/json', ...(authorization ? { Authorization: 'Bearer ' + authorization } : {}),
  }, body: JSON.stringify(body) });
  return { status: result.status, data: await result.json() };
}
test('management endpoints require staff login and separate customer sessions', async () => {
  for (const path of ['staff','contracts','roles','attendance','audit-logs','coupons','shifts','work-weeks','holidays','holiday-templates','contract-groups','contract-types','leave-types']) {
    assert.equal((await request('/'+path)).status, 401, path);
  }
  assert.equal((await request('/customers', sign({userType:'customer',customerId:1}))).status,403);
  assert.equal((await request('/roles', sign({role:'cashier',userType:'admin'}), {})).status,403);
  assert.equal((await request('/customers/portal/auth/phone-login', null, {phone:'+15555550000'})).status,401);
  assert.equal((await request('/staff/1/reset-password',null,{})).status,401);
});
test('password changes require current password and save a usable new hash', async () => {
  const change = currentPassword => request('/auth/password', token, {currentPassword, newPassword:'updated-fixture'}, 'PUT');
  assert.equal((await change('incorrect')).status,403);
  assert.equal((await change('original-fixture')).status,200);
  assert.equal((await change('original-fixture')).status,403);
  assert.equal((await request('/auth/login',null,{email:'local-audit@example.invalid',password:'updated-fixture'})).status,200);
});
test('invalid payments roll back and split amounts reconcile in cents', async () => {
  const count = await Payment.count();
  const pay = details => request('/payments',token,{posId:1,details});
  for (const amount of [-1,0,'',true,'12.345','NaN',1e10]) {
    assert.equal((await pay([{amount,paymentMode:'cash'}])).status,400);
  }
  assert.equal((await pay([{amount:2,paymentMode:'unknown'}])).status,400);
  assert.equal(await Payment.count(),count);
  const created = await pay([{amount:0.1,paymentMode:'cash'},{amount:'0.20',paymentMode:'card'}]);
  assert.equal(created.status,201);
  assert.equal(created.data.totalAmount,0.3);
  assert.equal(created.data.details.length,2);
});
test('guest booking validates dates, limits response and enforces cancellation ownership',async () => {
  const phone='+15555550111';
  const body={phone,name:'Fixture',date:'2099-02-29',time:'1:30 PM'};
  assert.equal((await request('/appointments/public',null,body)).status,400);
  const booking=await request('/appointments/public',null,{...body,date:'2099-02-28'});
  assert.equal(booking.status,201);
  assert.deepEqual(Object.keys(booking.data.appointment).sort(),['id','status']);
  const id=booking.data.appointment.id;
  const row=await Appointment.findByPk(id);
  assert.equal(row.end_time,'02:15 PM');
  const cancel=customerId=>request('/customers/portal/appointments/'+id+'/cancel',sign({userType:'customer',phoneVerified:true,customerId,phone}),{});
  assert.equal((await cancel(row.customer_id+1)).status,403);
  assert.equal((await cancel(row.customer_id)).status,200);
  assert.equal((await cancel(row.customer_id)).status,409);
});
test('authenticator sign-in requires both password challenge and code', async () => {
  const speakeasy = require('speakeasy');
  const secret = speakeasy.generateSecret().base32;
  const email = 'totp-audit@example.invalid';
  const password = 'local-totp-fixture';
  await Admin.create({ name: 'Authenticator', email, password: await bcrypt.hash(password, 10),
    totp_enabled: true, totp_secret: secret });
  const otp = speakeasy.totp({ secret, encoding: 'base32' });
  assert.equal((await request('/auth/verify-otp', null, { email, otp })).status, 401);
  const login = await request('/auth/login', null, { email, password });
  const challenge = login.data.challenge;
  assert.ok(challenge);
  assert.equal((await request('/staff', challenge)).status, 403);
  const verified = await request('/auth/verify-otp', null, { email, otp, challenge });
  assert.equal(verified.status, 200);
  assert.ok(verified.data.token);
});
test('retired HR actions cannot claim to send a password or record an advance', async () => {
  assert.equal((await request('/staff/1/reset-password', token, {})).status, 410);
  assert.equal((await request('/staff/1/advances', token, {})).status, 501);
});
test('sale retries do not double consume coupons and invalid voucher totals roll back', async () => {
  const { Coupon, Service, Outlet } = require('../src/models');
  const outlet = await Outlet.findOne();
  const service = await Service.create({ service_name: 'Fixture haircut', price: 40, product_linkages: [] });
  const coupon = await Coupon.create({code:'QA25',discount_type:'percent',discount_value:25,max_discount_amount:7,usage_limit:1});
  const sale = { checkoutKey:'local-test-sale', outletId:outlet.id, paymentMethod:'Cash', tax:0, sendWhatsApp:false,
    couponId:coupon.id,couponCode:coupon.code,discountAmount:7,discountType:'percent',discountValue:25,
    lineItems:[{ itemId:service.id,itemType:'service',itemName:'Fixture haircut',qty:1,price:40 }],
    paymentDetails:[{paymentMode:'cash',amount:33}] };
  const checkout = changes => request('/pos/checkout',token,{...sale,...changes});
  assert.equal((await checkout({discountAmount:8})).status,400);
  assert.equal((await checkout({voucherDiscountAmount:1})).status,400);
  assert.equal((await coupon.reload()).used_count,0);
  const result = await checkout({});
  assert.equal(result.status,201,JSON.stringify(result.data));
  assert.equal(Number(result.data.total),33);
  assert.equal((await checkout({})).data.id,result.data.id);
  assert.equal((await checkout({checkoutKey:'local-test-next'})).status,400);
  assert.equal((await coupon.reload()).used_count,1);
});
test('expense overpayment, partial payment, budget enforcement and deletion', async () => {
  const { MonthlyBudget, Expense, Outlet } = require('../src/models');
  const data = { outlet_id:(await Outlet.findOne()).id, month_key:'2098-03', qty:2, price:5, total_amount:10, item_name:'Audit supplies' };
  await MonthlyBudget.create({ outlet_id:data.outlet_id,month_key:data.month_key,amount:15 });
  const pay = amount => request('/expenses',token,{...data,payment:{status:'completed',details:[{amount,paymentMode:'cash'}]}});
  assert.equal((await pay(11)).status,400);
  assert.equal((await pay(-1)).status,400);
  assert.equal((await request('/expenses',token,{...data,total_amount:9})).status,400);
  const partial = await pay(4);
  assert.equal(partial.status,201,JSON.stringify(partial.data));
  assert.equal(partial.data.payments[0].status,'pending');
  assert.equal((await pay(10)).status,400);
  assert.equal((await request('/expenses/'+partial.data.id,token,undefined,'DELETE')).status,200);
  assert.equal(await Expense.findByPk(partial.data.id),null);
  assert.equal(await Payment.count({where:{expense_id:partial.data.id}}),0);
});
test('bank ledger serializes concurrent deposits and conserves transferred funds', async () => {
  const create = accountNumber => request('/banks',token,{bankName:'Audit bank',accountHolderName:'Fixture',branchName:'Test',ifscCode:'TEST0001111',accountNumber,isActive:true});
  const a = await create('100001'), b = await create('100002');
  assert.equal(a.status,201,JSON.stringify(a.data));
  assert.equal(b.status,201);
  const path = '/banks/'+a.data.id;
  const deposit = amount => request(path+'/deposit',token,{amount});
  assert.equal((await deposit('1.234')).status,400);
  const results = await Promise.all([deposit(12),deposit(8)]);
  assert.deepEqual(results.map(r=>r.status),[201,201]);
  assert.equal((await request(path,token)).data.balance,20);
  assert.equal((await request('/banks/transfer',token,{fromBankId:a.data.id,toBankId:b.data.id,amount:7})).status,201);
  assert.equal((await request(path+'/withdraw',token,{amount:14})).status,400);
  assert.equal((await request(path,token)).data.balance,13);
  assert.equal((await request('/banks/'+b.data.id,token)).data.balance,7);
});
test('customer duplicate, update, ledger and delete', async () => {
  const customer={name:'QA Guest',phone:'+15555559201'};
  const result=await request('/customers',token,customer);
  assert.equal(result.status,201);
  const path='/customers/'+result.data.id;
  assert.ok([400,409].includes((await request('/customers',token,customer)).status));
  assert.equal((await request(path,token,{...customer,name:'QA updated'},'PUT')).status,200);
  assert.equal((await request(path,token)).data.name,'QA updated');
  assert.equal((await request(path+'/ledger',token)).status,200);
  assert.equal((await request(path,token,undefined,'DELETE')).status,200);
});
test('report endpoints and CSV/PDF downloads respond with fixture data', async () => {
  const outlet = await require('../src/models').Outlet.findOne();
  for (const type of ['gst','top-selling','stock-summary','low-stock','purchase-orders','employee-attendance','gstr2','shift','pnl','credit']) {
    for (const format of ['csv','pdf']) {
      const response = await fetch(base+'/reports/export-'+format+'?outletId='+outlet.id+'&type='+type, {headers:{Authorization:'Bearer '+token}});
      const content=Buffer.from(await response.arrayBuffer());
      assert.equal(response.status,200,type+' '+format+' '+content.toString('utf8',0,120));
      assert.ok(content.length>0);
      if(format==='pdf') assert.equal(content.toString('ascii',0,4),'%PDF',type);
    }
  }
});
test('commission estimates validate contiguous tiers and persist separately from payroll', async () => {
  const config = {
    bronze: {minSales:100,maxSales:499,commissionPercent:1},
    silver: {minSales:500,maxSales:999,commissionPercent:2},
    gold: {minSales:1000,maxSales:null,commissionPercent:3},
  };
  const save = body => request('/business-settings/commission-badges',token,body,'PUT');
  assert.equal((await save(config)).status,200);
  assert.equal((await save({...config,gold:{...config.gold,minSales:999}})).status,400);
  const settings = await request('/business-settings',token);
  assert.deepEqual(settings.data.data.commissionBadges,config);
  assert.deepEqual(JSON.parse(fs.readFileSync(process.env.BUSINESS_CONFIG_FILE)).commissionBadges,config);
});

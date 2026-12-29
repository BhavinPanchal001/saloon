// Only run on the isolated disposable database created by run-payroll-isolated.cjs.
const assert=require('node:assert/strict');
const {randomBytes}=require('node:crypto');
const bcrypt=require('bcryptjs');
const speakeasy=require('speakeasy');
const jwt=require('jsonwebtoken');
const express=require('express');
const {sequelize,Admin,Staff}=require('../src/models');
const {requireAdmin,authenticate}=require('../src/middleware/auth');
const {matchedStep}=require('../src/services/loginChallenge');
let server;
async function main(){
  assert.equal(process.env.NODE_ENV,'test');
  assert.equal(sequelize.config.host,'127.0.0.1');
  assert.match(sequelize.config.database,/^glowy_audit_\d+_[a-f0-9]{8}$/);
  const password=randomBytes(16).toString('hex');
  const hash=await bcrypt.hash(password,4);
  let id=0;
  const fixture=async (values={})=>Admin.create({name:'Synthetic auth test',email:`auth-${++id}@example.invalid`,role:'cashier',password:hash,is_active:true,...values});
  const secret=()=>speakeasy.generateSecret({length:20}).base32;
  const code=(s,time=Math.floor(Date.now()/1000))=>speakeasy.totp({secret:s,encoding:'base32',time});
  const wrong=s=>{for(let i=0;i<100;i++){const c=String(i).padStart(6,'0');if(matchedStep(s,c)===null)return c;}throw Error('No invalid code');};
  const app=express();app.use(express.json());app.use(['/auth','/api/auth'],require('../src/routes/auth'));
  if(process.env.PAYROLL_UI){app.use(express.static(process.env.PAYROLL_UI));app.get(['/login','/verify-otp','/dashboard','/register','/forgot-password'],(_req,res)=>res.sendFile('index.html',{root:process.env.PAYROLL_UI}));}
  app.use('/users',require('../src/routes/users'));
  app.get('/admin-only',authenticate,requireAdmin,(_req,res)=>res.json({ok:true}));
  server=await new Promise(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s));});
  const request=async(path,body,bearer)=>{
    const res=await fetch(`http://127.0.0.1:${server.address().port}${path}`,{method:body===undefined?'GET':'POST',
      headers:{'Content-Type':'application/json',...(bearer?{Authorization:`Bearer ${bearer}`}:{})},...(body===undefined?{}:{body:JSON.stringify(body)})});
    return {status:res.status,data:await res.json()};
  };
  const login=a=>request('/auth/login',{email:a.email,password});
  const verify=(a,challenge,otp)=>request('/auth/verify-otp',{email:a.email,challenge,otp});
  const start=async a=>{const r=await login(a);assert.equal(r.status,200);assert.equal(r.data.requires2FA,true);assert.equal(r.data.token,undefined);assert.match(r.data.challenge,/^[A-Za-z0-9_-]{43}$/);return r.data.challenge;};
  const owner=await fixture({role:'super_admin'});
  const ownerSession=await login(owner);assert.equal(ownerSession.status,200);
  assert.equal((await request('/users',{name:'Too long',email:'never-created@example.invalid',password:'x'.repeat(73),role:'cashier'},ownerSession.data.token)).status,400);
  const manager=await fixture({role:'manager',outlet_id:1});
  const logged=await login(manager);
  assert.equal(logged.status,200);assert.equal(logged.data.user.role,'manager');assert.ok(!logged.data.user.permissions.includes('*'));
  assert.equal((await request('/admin-only',undefined,logged.data.token)).status,403);
  assert.equal((await request('/auth/login',{email:manager.email,password:'wrong'})).status,401);
  assert.equal((await request('/auth/resend-otp',{email:manager.email})).status,400);
  const a=await fixture({totp_enabled:true,totp_secret:secret(),outlet_id:1});
  await Staff.create({first_name:'Synthetic',last_name:'Cashier',phone:'9000012345',personal_email:a.email,joining_date:'2026-12-01',assigned_outlet_id:1,access_role:'cashier',user_id:a.id});
  const b=await fixture({totp_enabled:true,totp_secret:secret()});
  assert.equal((await verify(a,undefined,code(a.totp_secret))).status,401);
  const ch=await start(a);
  const stored=await Admin.findByPk(a.id);assert.notEqual(stored.login_challenge_hash,ch);assert.match(stored.login_challenge_hash,/^[a-f0-9]{64}$/);
  assert.equal((await request('/auth/me',undefined,ch)).status,401);
  assert.equal((await verify(b,ch,code(b.totp_secret))).status,401);
  const newer=await start(a);
  assert.equal((await verify(a,ch,code(a.totp_secret))).status,401);
  const simultaneous=await Promise.all([verify(a,newer,code(a.totp_secret)),verify(a,newer,code(a.totp_secret))]);
  assert.deepEqual(simultaneous.map(r=>r.status).sort(),[200,401]);
  const session=simultaneous.find(r=>r.status===200).data;
  assert.deepEqual(session.user.permissions,['pos:view','pos:create']);assert.equal(session.user.userType,'staff');
  assert.equal((await verify(a,newer,code(a.totp_secret))).status,401);
  const previousStep=(await Admin.findByPk(a.id)).totp_last_step;
  const replay=await start(a);
  assert.equal((await verify(a,replay,code(a.totp_secret,previousStep*30))).status,401);
  const c=await fixture({totp_enabled:true,totp_secret:secret()});
  const attempts=await start(c);
  for(let i=0;i<5;i++)assert.equal((await verify(c,attempts,wrong(c.totp_secret))).status,400);
  assert.equal((await verify(c,attempts,code(c.totp_secret))).status,429);
  const d=await fixture({totp_enabled:true,totp_secret:secret()});
  const expired=await start(d);await d.update({login_challenge_expires_at:new Date(Date.now()-1000)});
  assert.equal((await verify(d,expired,code(d.totp_secret))).status,401);
  const revoked=await start(d);await d.update({is_active:false});
  assert.equal((await verify(d,revoked,code(d.totp_secret))).status,401);
  const changed=await start(b);await b.update({password:await bcrypt.hash(randomBytes(16).toString('hex'),4)});
  assert.equal((await verify(b,changed,code(b.totp_secret))).status,401);
  const customer=jwt.sign({id:manager.id,customerId:manager.id,userType:'customer',role:'customer'},process.env.JWT_SECRET);
  assert.equal((await request('/auth/totp/setup',{},customer)).status,401);
  const settings=await request('/auth/totp/setup',{},logged.data.token);assert.equal(settings.status,200);assert.ok(settings.data.secret);
  assert.equal((await request('/auth/totp/confirm',{token:wrong(settings.data.secret)},logged.data.token)).status,400);
  assert.equal((await request('/auth/totp/confirm',{token:code(settings.data.secret)},logged.data.token)).status,200);
  const me=await request('/auth/me',undefined,logged.data.token);
  assert.equal(me.status,200);assert.equal(me.data.totp_enabled,true);assert.equal(me.data.totp_secret,undefined);assert.equal(me.data.login_challenge_hash,undefined);
  assert.equal((await request('/auth/totp/setup',{},logged.data.token)).status,400);
  assert.equal((await request('/auth/totp/disable',{password:'wrong'},logged.data.token)).status,401);
  assert.equal((await request('/auth/totp/disable',{password},logged.data.token)).status,200);
  await manager.update({is_active:false});
  assert.equal((await request('/auth/totp/setup',{},logged.data.token)).status,401);
  if(process.env.PAYROLL_UI){
    const browserAccount=await fixture({role:'manager',outlet_id:1,totp_enabled:true,totp_secret:secret()});
    const child=require('node:child_process').spawn('python',[require.resolve('./auth-browser.py')],{stdio:['pipe','inherit','inherit']});
    // Use a slightly forward code so a test crossing a 30-second boundary remains valid.
    child.stdin.end(JSON.stringify({url:`http://127.0.0.1:${server.address().port}`,browser:process.env.CHROMIUM_PATH||'/usr/bin/chromium',
      email:browserAccount.email,password,otp:code(browserAccount.totp_secret,Math.floor(Date.now()/1000)+30)}));
    assert.equal(await new Promise(resolve=>child.on('exit',resolve)),0);
  }
  console.log('Auth integration passed: password-first TOTP, replay, concurrent consumption, expiry, persistent attempt cap, scope, setup/disable, credential revocation.');
}
main().catch(e=>{console.error(e);process.exitCode=1;}).finally(async()=>{if(server)await new Promise(r=>server.close(r));await sequelize.close();});

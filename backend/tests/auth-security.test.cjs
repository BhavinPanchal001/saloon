const {test}=require('node:test');
const assert=require('node:assert/strict');
const {authRateLimit}=require('../src/middleware/authRateLimit');
const {matchedStep}=require('../src/services/loginChallenge');
const speakeasy=require('speakeasy');
test('authenticator checks accept only six digits within the allowed time window',()=>{
  const secret=speakeasy.generateSecret({length:20}).base32, time=1800000000;
  const generate=t=>speakeasy.totp({secret,encoding:'base32',time:t});
  assert.equal(matchedStep(secret,generate(time),time),time/30);
  assert.equal(matchedStep(secret,generate(time-30),time),time/30-1);
  assert.equal(matchedStep(secret,'abc',time),null);
});
test('sign-in rate limits apply across source IPs and reset after expiry',()=>{
  let time=1000;
  const limiter=authRateLimit({now:()=>time,windowMs:1000,perIdentity:2,perAccount:3,perIP:50});
  const call=(ip,email)=>{let status=200;limiter({ip,body:{email}},{set(){},status(n){status=n;return this;},json(){}},()=>{});return status;};
  assert.equal(call('A','test@example.invalid'),200);
  assert.equal(call('A','TEST@example.invalid'),200);
  assert.equal(call('A','test@example.invalid'),429);
  assert.equal(call('B','test@example.invalid'),200);
  assert.equal(call('C','test@example.invalid'),429);
  time=2001;assert.equal(call('A','test@example.invalid'),200);
});
test('rate limiter fails closed at its bounded storage limit',()=>{
  const limiter=authRateLimit({maxKeys:3});
  const call=email=>{let status=200;limiter({ip:'A',body:{email}},{set(){},status(n){status=n;return this;},json(){}},()=>{});return status;};
  assert.equal(call('a'),200);assert.equal(call('b'),429);
});

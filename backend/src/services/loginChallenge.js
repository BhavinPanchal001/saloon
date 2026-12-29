const crypto = require('node:crypto');
const speakeasy = require('speakeasy');
const { Op } = require('sequelize');

const TTL_MS = 5 * 60 * 1000;
const MAX_ATTEMPTS = 5;
const validChallenge = value => typeof value === 'string' && /^[A-Za-z0-9_-]{43}$/.test(value);
const validCode = value => typeof value === 'string' && /^\d{6}$/.test(value);
const clearChallenge = {login_challenge_hash:null, login_challenge_expires_at:null, login_challenge_attempts:0};
// A credential/role/outlet change invalidates any outstanding challenge, even before its expiry.
const identity = account => ({id:account.id,email:account.email,password:account.password,
  is_active:true,role:account.role,outlet_id:account.outlet_id ?? null,
  totp_enabled:account.totp_enabled,totp_secret:account.totp_secret ?? null});
const digest = (account, challenge) => crypto.createHmac('sha256', process.env.JWT_SECRET)
  .update(JSON.stringify(['glowy-totp-login-v1', challenge, identity(account)])).digest('hex');
function sameDigest(a,b) {
  return typeof a === 'string' && /^[a-f0-9]{64}$/.test(a) && crypto.timingSafeEqual(Buffer.from(a,'hex'),Buffer.from(b,'hex'));
}
function failure(status, message) { return Object.assign(new Error(message), {status}); }
const restart = () => failure(401,'Sign-in verification expired or invalid. Please sign in again.');
async function issueChallenge(Admin, account) {
  const challenge = crypto.randomBytes(32).toString('base64url');
  const [changed] = await Admin.update({login_challenge_hash:digest(account,challenge),
    login_challenge_expires_at:new Date(Date.now()+TTL_MS),login_challenge_attempts:0}, {where:identity(account)});
  if (changed !== 1) throw restart();
  return challenge;
}
// Claim an attempt with a compare-and-swap so multiple processes cannot exceed the persisted limit.
async function claimAttempt(Admin, email, challenge) {
  if (!validChallenge(challenge)) throw restart();
  for (let i=0;i<=MAX_ATTEMPTS;i++) {
    const account=await Admin.findOne({where:{email}});
    if (!account?.is_active || !account.totp_enabled || !account.totp_secret ||
      !sameDigest(account.login_challenge_hash,digest(account,challenge)) ||
      !account.login_challenge_expires_at || new Date(account.login_challenge_expires_at).getTime()<=Date.now()) throw restart();
    const attempts=Number(account.login_challenge_attempts);
    if (!Number.isInteger(attempts) || attempts<0 || attempts>=MAX_ATTEMPTS) throw failure(429,'Too many verification attempts. Please sign in again.');
    const [claimed]=await Admin.update({login_challenge_attempts:attempts+1},{where:{...identity(account),
      login_challenge_hash:account.login_challenge_hash,login_challenge_attempts:attempts,
      login_challenge_expires_at:{[Op.gt]:new Date()}}});
    if (claimed===1) return account;
  }
  throw restart();
}
function matchedStep(secret,code,seconds=Math.floor(Date.now()/1000)) {
  if (!validCode(code)) return null;
  const result=speakeasy.totp.verifyDelta({secret,encoding:'base32',token:code,time:seconds,step:30,window:1});
  return !result || !Number.isInteger(result.delta) ? null : Math.floor(seconds/30)+result.delta;
}
async function consumeChallenge(Admin, account, step) {
  const [changed]=await Admin.update({...clearChallenge,totp_last_step:step},{where:{...identity(account),
    login_challenge_hash:account.login_challenge_hash,login_challenge_expires_at:{[Op.gt]:new Date()},
    [Op.or]:[{totp_last_step:null},{totp_last_step:{[Op.lt]:step}}]}});
  if (changed!==1) throw failure(401,'Verification already used or expired. Please sign in again.');
}
module.exports={issueChallenge,claimAttempt,matchedStep,consumeChallenge,clearChallenge,identity,validCode,MAX_ATTEMPTS,TTL_MS};

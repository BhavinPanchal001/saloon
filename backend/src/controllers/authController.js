const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const speakeasy = require('speakeasy');
const QRCode = require('qrcode');
const { Admin, Staff, Role } = require('../models');
const {issueChallenge,claimAttempt,matchedStep,consumeChallenge,clearChallenge,identity,validCode} = require('../services/loginChallenge');

const cleanEmail = value => typeof value === 'string' && value.length <= 150 ? value.trim().toLowerCase() : '';
const validPassword = value => typeof value === 'string' && value.length > 0 && Buffer.byteLength(value,'utf8') <= 72;
const invalid = message => Object.assign(new Error(message),{status:401});
// Public errors never contain database queries, verification secrets, or credentials.
function reportError(res,err,context){
  if(err.status) return res.status(err.status).json({message:err.message});
  console.error(`[Auth] ${context} failed.`);
  return res.status(500).json({message:'Server error.'});
}

const getAccountAccess = async (admin) => {
  const employee = await Staff.findOne({ where: { user_id: admin.id }, include: [{ model: Role, as: 'role' }] });
  const {getAppRole}=await import('../../../shared/appRoles.js');
  if (!employee) {
    const role=getAppRole(admin.role);
    return role ? {userType:'admin',role:role.value,permissions:role.permissions} : null;
  }
  // Contract status is not the account-enabled flag. Preserve access for provisioned accounts.
  if ((employee.assigned_outlet_id??null)!==(admin.outlet_id??null)) return null;
  if (employee.access_role) {
    const role = getAppRole(employee.access_role);
    return role && role.value===admin.role ? { userType: 'staff', role: role.value, permissions: role.permissions } : null;
  }
  if (!employee.role?.is_active || employee.role.name!==admin.role) return null;
  return {userType:'staff',role:employee.role.name,permissions:Array.isArray(employee.role.permissions)?employee.role.permissions:[]};
};
function sessionResponse(res,admin,access){
  const payload={id:admin.id,email:admin.email,...access,outlet_id:admin.outlet_id??null};
  const token=jwt.sign(payload,process.env.JWT_SECRET,{expiresIn:process.env.JWT_EXPIRES_IN||'7d'});
  const user={...payload,name:admin.name,totp_enabled:admin.totp_enabled};
  return res.json({token,user,admin:user});
}

const login = async (req, res) => {
  try {
    const email=cleanEmail(req.body?.email),password=req.body?.password;
    if(!email || !validPassword(password)) return res.status(400).json({message:'Valid email and password are required.'});
    const admin=await Admin.findOne({where:{email}});
    if(!admin?.is_active || !await bcrypt.compare(password,admin.password)) return res.status(401).json({message:'Invalid email or password.'});
    const access=await getAccountAccess(admin);
    if(!access) return res.status(403).json({message:'Your assigned account access is inactive. Contact your administrator.'});
    if(admin.totp_enabled){
      if(!admin.totp_secret) return res.status(403).json({message:'Authenticator settings are incomplete. Contact your administrator.'});
      const challenge=await issueChallenge(Admin,admin);
      return res.json({requires2FA:true,twoFaMethod:'totp',email:admin.email,challenge,
        message:'Enter the 6-digit code from your authenticator app.'});
    }
    return sessionResponse(res,admin,access);
  } catch(err){return reportError(res,err,'Login');}
};

const verifyOTP = async (req, res) => {
  try {
    const email=cleanEmail(req.body?.email),otp=req.body?.otp,challenge=req.body?.challenge;
    if(!email || !validCode(otp)) return res.status(400).json({message:'Email and a six-digit authenticator code are required.'});
    const admin=await claimAttempt(Admin,email,challenge);
    const step=matchedStep(admin.totp_secret,otp);
    if(step===null) return res.status(400).json({message:'Invalid authenticator code.'});
    const access=await getAccountAccess(admin);
    if(!access) return res.status(403).json({message:'Your assigned account access is inactive. Contact your administrator.'});
    await consumeChallenge(Admin,admin,step);
    return sessionResponse(res,admin,access);
  } catch(err){return reportError(res,err,'Verification');}
};

// The old unauthenticated email-resend endpoint had no password-verified login step.
// Staff login is provisioned by administrators; passwordless email login is not an enabled flow.
const resendOTP = async (_req,res) => res.status(400).json({message:'Sign in with your password first. Use your authenticator app if two-factor authentication is enabled.'});

async function liveAccount(req){
  const user=req.user||req.admin;
  if(!user || !['admin','staff'].includes(user.userType) || user.customerId || !Number.isSafeInteger(Number(user.id)) || Number(user.id)<=0) throw invalid('Valid staff or administrator session required.');
  const admin=await Admin.findByPk(user.id);
  if(!admin?.is_active || (admin.outlet_id??null)!==(user.outlet_id??null) || (user.email && cleanEmail(user.email)!==cleanEmail(admin.email))) throw invalid('Session is no longer valid. Sign in again.');
  const access=await getAccountAccess(admin);
  if(!access || access.role!==user.role || access.userType!==user.userType) throw invalid('Session is no longer valid. Sign in again.');
  return {admin,access};
}
async function updateFactor(admin,values){
  const [changed]=await Admin.update({...values,...clearChallenge,otp_code:null,otp_expires_at:null},{where:identity(admin)});
  if(changed!==1) throw invalid('Account changed. Please sign in again.');
}
const setupTOTP=async(req,res)=>{
  try{
    const {admin}=await liveAccount(req);
    if(admin.totp_enabled) return res.status(400).json({message:'Authenticator app is already enabled. Disable it first to re-setup.'});
    const secret=speakeasy.generateSecret({name:`Glowy Saloon (${admin.email})`,issuer:'Glowy Saloon',length:20});
    const qrCode=await QRCode.toDataURL(secret.otpauth_url);
    await updateFactor(admin,{totp_secret:secret.base32,totp_enabled:false,totp_last_step:null});
    return res.json({secret:secret.base32,qrCode,message:'Scan the QR code with your authenticator app, then confirm with a code.'});
  }catch(err){return reportError(res,err,'Authenticator setup');}
};
const confirmTOTP=async(req,res)=>{
  try{
    const {admin}=await liveAccount(req);
    if(admin.totp_enabled) return res.status(400).json({message:'Authenticator app is already enabled.'});
    if(!admin.totp_secret) return res.status(400).json({message:'No authenticator setup in progress. Start setup first.'});
    const step=matchedStep(admin.totp_secret,req.body?.token);
    if(step===null) return res.status(400).json({message:'Invalid code. Please try again.'});
    await updateFactor(admin,{totp_enabled:true,totp_last_step:step});
    return res.json({message:'Authenticator app enabled successfully.'});
  }catch(err){return reportError(res,err,'Authenticator confirmation');}
};
const disableTOTP=async(req,res)=>{
  try{
    const {admin}=await liveAccount(req);
    const password=req.body?.password;
    if(!validPassword(password)) return res.status(400).json({message:'Password is required to disable authenticator.'});
    if(!await bcrypt.compare(password,admin.password)) return res.status(401).json({message:'Incorrect password.'});
    await updateFactor(admin,{totp_secret:null,totp_enabled:false,totp_last_step:null});
    return res.json({message:'Authenticator app disabled successfully.'});
  }catch(err){return reportError(res,err,'Authenticator disable');}
};
const getMe=async(req,res)=>{
  try{
    const {admin,access}=await liveAccount(req);
    return res.json({id:admin.id,name:admin.name,email:admin.email,role:access.role,permissions:access.permissions,userType:access.userType,
      outlet_id:admin.outlet_id??null,is_active:admin.is_active,totp_enabled:admin.totp_enabled});
  }catch(err){return reportError(res,err,'Current account');}
};
module.exports={login,verifyOTP,resendOTP,getMe,setupTOTP,confirmTOTP,disableTOTP};

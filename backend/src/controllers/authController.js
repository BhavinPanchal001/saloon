const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const speakeasy = require('speakeasy');
const QRCode = require('qrcode');
const { Admin, Staff, Role } = require('../models');
const { Op } = require('sequelize');
const { sendOTPEmail } = require('../services/emailService');

const OTP_EXPIRY_MINUTES = 10;

const generateOTP = () => crypto.randomInt(100000, 999999).toString();

const getAccountAccess = async (admin) => {
  const employee = await Staff.findOne({ where: { user_id: admin.id }, include: [{ model: Role, as: 'role' }] });
  if (!employee) return { userType: 'admin', role: admin.role, permissions: ['*'] };
  if (employee.access_role) {
    const { getAppRole } = await import('../../../shared/appRoles.js');
    const role = getAppRole(employee.access_role);
    return role ? { userType: 'staff', role: role.value, permissions: role.permissions } : null;
  }
  if (!employee.role?.is_active) return null;
  return {
    userType: 'staff',
    role: employee.role.name,
    permissions: Array.isArray(employee.role.permissions) ? employee.role.permissions : [],
  };
};

const login = async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ message: 'Email and password are required.' });
    }

    const searchStr = email.toLowerCase().trim();

    // 1. Try Admin login
    const admin = await Admin.findOne({ where: { email: searchStr } });

    if (admin && admin.is_active) {
      const isMatch = await bcrypt.compare(password, admin.password);
      if (isMatch) {
        const access = await getAccountAccess(admin);
        if (!access) return res.status(403).json({ message: 'Your assigned role is inactive. Contact your administrator.' });
        if (admin.totp_enabled && admin.totp_secret) {
          return res.json({
            requires2FA: true,
            challenge: jwt.sign({ id: admin.id, purpose: 'totp' }, process.env.JWT_SECRET, { expiresIn: '5m' }),
            twoFaMethod: 'totp',
            email: admin.email,
            message: 'Enter the 6-digit code from your authenticator app.',
          });
        }

        const { permissions } = access;
        const payload = {
          id: admin.id,
          email: admin.email,
          role: access.role,
          outlet_id: admin.outlet_id || null,
          userType: access.userType,
          permissions,
        };

        const token = jwt.sign(payload, process.env.JWT_SECRET, {
          expiresIn: process.env.JWT_EXPIRES_IN || '7d',
        });

        const userData = {
          id: admin.id,
          name: admin.name,
          email: admin.email,
          role: access.role,
          outlet_id: admin.outlet_id || null,
          userType: access.userType,
          totp_enabled: admin.totp_enabled,
          permissions,
        };

        return res.json({
          token,
          user: userData,
          admin: userData,
        });
      }
    }

    return res.status(401).json({ message: 'Invalid email or password.' });
  } catch (err) {
    console.error('Login error:', err);
    return res.status(500).json({ message: 'Server error.' });
  }
};

const verifyOTP = async (req, res) => {
  try {
    const { email, otp } = req.body;

    if (!email || !otp) {
      return res.status(400).json({ message: 'Email and OTP are required.' });
    }

    const admin = await Admin.findOne({ where: { email: email.toLowerCase().trim() } });

    if (!admin || !admin.is_active) {
      return res.status(401).json({ message: 'Invalid request.' });
    }

    if (admin.totp_enabled && admin.totp_secret) {
      let challenge;
      try { challenge = jwt.verify(req.body.challenge, process.env.JWT_SECRET); } catch { challenge = null; }
      if (challenge?.purpose !== 'totp' || challenge.id !== admin.id) {
        return res.status(401).json({ message: 'Sign in again before entering your authenticator code.' });
      }
      const valid = speakeasy.totp.verify({
        secret: admin.totp_secret,
        encoding: 'base32',
        token: otp.trim(),
        window: 1,
      });

      if (!valid) {
        return res.status(400).json({ message: 'Invalid authenticator code.' });
      }
    } else {
      if (!admin.otp_code || !admin.otp_expires_at) {
        return res.status(400).json({ message: 'No pending verification. Please sign in again.' });
      }

      if (new Date() > new Date(admin.otp_expires_at)) {
        await admin.update({ otp_code: null, otp_expires_at: null });
        return res.status(400).json({ message: 'Verification code has expired. Please sign in again.' });
      }

      if (admin.otp_code !== otp.trim()) {
        return res.status(400).json({ message: 'Invalid verification code.' });
      }

      await admin.update({ otp_code: null, otp_expires_at: null });
    }

    const access = await getAccountAccess(admin);
    if (!access) return res.status(403).json({ message: 'Your assigned role is inactive. Contact your administrator.' });
    const token = jwt.sign(
      { id: admin.id, email: admin.email, ...access, outlet_id: admin.outlet_id || null },
      process.env.JWT_SECRET,
      { expiresIn: process.env.JWT_EXPIRES_IN || '7d' }
    );

    return res.json({
      token,
      admin: {
        ...access,
        id: admin.id,
        name: admin.name,
        email: admin.email,
        role: access.role,
        outlet_id: admin.outlet_id || null,
        totp_enabled: admin.totp_enabled,
      },
    });
  } catch (err) {
    console.error('Verify OTP error:', err);
    return res.status(500).json({ message: 'Server error.' });
  }
};

const setupTOTP = async (req, res) => {
  try {
    const admin = await Admin.findByPk(req.admin.id);
    if (!admin) return res.status(404).json({ message: 'Admin not found.' });

    if (admin.totp_enabled) {
      return res.status(400).json({ message: 'Authenticator app is already enabled. Disable it first to re-setup.' });
    }

    const secret = speakeasy.generateSecret({
      name: `Glowy Saloon (${admin.email})`,
      issuer: 'Glowy Saloon',
      length: 20,
    });

    await admin.update({ totp_secret: secret.base32, totp_enabled: false });

    const qrCodeDataUrl = await QRCode.toDataURL(secret.otpauth_url);

    return res.json({
      secret: secret.base32,
      qrCode: qrCodeDataUrl,
      message: 'Scan the QR code with your authenticator app, then confirm with a code.',
    });
  } catch (err) {
    console.error('Setup TOTP error:', err);
    return res.status(500).json({ message: 'Server error.' });
  }
};

const confirmTOTP = async (req, res) => {
  try {
    const { token } = req.body;

    if (!token) {
      return res.status(400).json({ message: 'Authenticator code is required.' });
    }

    const admin = await Admin.findByPk(req.admin.id);
    if (!admin) return res.status(404).json({ message: 'Admin not found.' });

    if (admin.totp_enabled) {
      return res.status(400).json({ message: 'Authenticator app is already enabled.' });
    }

    if (!admin.totp_secret) {
      return res.status(400).json({ message: 'No TOTP setup in progress. Start setup first.' });
    }

    const valid = speakeasy.totp.verify({
      secret: admin.totp_secret,
      encoding: 'base32',
      token: token.trim(),
      window: 1,
    });

    if (!valid) {
      return res.status(400).json({ message: 'Invalid code. Please try again.' });
    }

    await admin.update({ totp_enabled: true });

    return res.json({ message: 'Authenticator app enabled successfully.' });
  } catch (err) {
    console.error('Confirm TOTP error:', err);
    return res.status(500).json({ message: 'Server error.' });
  }
};

const disableTOTP = async (req, res) => {
  try {
    const { password } = req.body;

    if (!password) {
      return res.status(400).json({ message: 'Password is required to disable authenticator.' });
    }

    const admin = await Admin.findByPk(req.admin.id);
    if (!admin) return res.status(404).json({ message: 'Admin not found.' });

    const isMatch = await bcrypt.compare(password, admin.password);
    if (!isMatch) {
      return res.status(401).json({ message: 'Incorrect password.' });
    }

    await admin.update({ totp_secret: null, totp_enabled: false });

    return res.json({ message: 'Authenticator app disabled successfully.' });
  } catch (err) {
    console.error('Disable TOTP error:', err);
    return res.status(500).json({ message: 'Server error.' });
  }
};

const resendOTP = async (req, res) => {
  try {
    const { email } = req.body;

    if (!email) {
      return res.status(400).json({ message: 'Email is required.' });
    }

    const admin = await Admin.findOne({ where: { email: email.toLowerCase().trim() } });

    if (!admin || !admin.is_active) {
      return res.status(200).json({ message: 'If that email exists, a new code has been sent.' });
    }

    if (admin.totp_enabled || !admin.otp_code || !(new Date(admin.otp_expires_at) > new Date())) {
      return res.status(400).json({ message: 'Sign in again to start verification.' });
    }
    const otp = generateOTP();
    const expiresAt = new Date(Date.now() + OTP_EXPIRY_MINUTES * 60 * 1000);

    await admin.update({ otp_code: otp, otp_expires_at: expiresAt });

    try {
      await sendOTPEmail(admin.email, admin.name, otp);
    } catch (emailErr) {
      console.error('Failed to resend OTP email:', emailErr);
      return res.status(500).json({ message: 'Could not send verification email. Please try again.' });
    }

    return res.json({ message: `A new verification code has been sent to ${admin.email}.` });
  } catch (err) {
    console.error('Resend OTP error:', err);
    return res.status(500).json({ message: 'Server error.' });
  }
};

const getMe = async (req, res) => {
  try {
    const admin = await Admin.findByPk(req.admin.id, {
      attributes: ['id', 'name', 'email', 'role', 'is_active', 'totp_enabled'],
    });

    if (!admin) return res.status(404).json({ message: 'Admin not found.' });

    return res.json(admin);
  } catch (err) {
    return res.status(500).json({ message: 'Server error.' });
  }
};

async function changePassword(req, res, next) {
  try {
    const { currentPassword, newPassword } = req.body;
    if (typeof currentPassword !== 'string' || typeof newPassword !== 'string'
      || newPassword.trim().length < 12 || Buffer.byteLength(newPassword) > 72 || newPassword === currentPassword) {
      return res.status(400).json({ message: 'Use a different password with at least 12 characters and at most 72 bytes.' });
    }
    const account = await Admin.findByPk(req.admin.id);
    if (!account?.is_active || !(await bcrypt.compare(currentPassword, account.password))) {
      return res.status(403).json({ message: 'Unable to verify the current password.' });
    }
    const [changed] = await Admin.update({
      password: await bcrypt.hash(newPassword, 12), otp_code: null, otp_expires_at: null,
    }, { where: { id: account.id, password: account.password, is_active: true } });
    if (!changed) return res.status(409).json({ message: 'Account changed. Sign in again.' });
    res.json({ message: 'Password changed.' });
  } catch (error) { next(error); }
}

module.exports = { changePassword, login, verifyOTP, resendOTP, getMe, setupTOTP, confirmTOTP, disableTOTP };

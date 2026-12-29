const express = require('express');
const router = express.Router();
const { login, verifyOTP, resendOTP, getMe, setupTOTP, confirmTOTP, disableTOTP } = require('../controllers/authController');
const { authenticate } = require('../middleware/auth');
const {authRateLimit}=require('../middleware/authRateLimit');
const signInLimit=authRateLimit();
const settingsLimit=authRateLimit({perIdentity:40});

router.post('/login', signInLimit, login);
router.post('/verify-otp', signInLimit, verifyOTP);
router.post('/resend-otp', signInLimit, resendOTP);
router.get('/me', authenticate, getMe);

router.post('/totp/setup', authenticate, settingsLimit, setupTOTP);
router.post('/totp/confirm', authenticate, settingsLimit, confirmTOTP);
router.post('/totp/disable', authenticate, settingsLimit, disableTOTP);

module.exports = router;

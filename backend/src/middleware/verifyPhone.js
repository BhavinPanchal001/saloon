const { initializeApp } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');

let auth;
async function verifyPhone(req, res, next) {
  const token = req.headers.authorization?.match(/^Bearer (\S+)$/)?.[1];
  if (!token) return res.status(401).json({ message: 'Verify your phone number first.' });
  const projectId = process.env.FIREBASE_PROJECT_ID;
  if (!projectId) return res.status(503).json({ message: 'Phone sign-in is unavailable. Contact the salon.' });
  try {
    auth ??= getAuth(initializeApp({ projectId }, 'customer-phone'));
    const claims = await auth.verifyIdToken(token);
    if (claims.firebase?.sign_in_provider !== 'phone' || !claims.phone_number
      || claims.phone_number !== req.body.phone || !(claims.auth_time >= Date.now() / 1000 - 600)) {
      return res.status(403).json({ message: 'Verify this phone number again.' });
    }
  } catch {
    return res.status(401).json({ message: 'Phone verification failed. Request a new code.' });
  }
  next();
}

module.exports = { verifyPhone };

// Never log or return the secret itself.
function jwtSecretError(secret, environment) {
  if (typeof secret !== 'string' || !secret.trim()) {
    return 'Missing JWT_SECRET. Set it in the backend environment before starting the server.';
  }
  if (environment === 'production') {
    const value = secret.trim();
    if (Buffer.byteLength(value, 'utf8') < 32 || /^(?:your[-_ ]|change[-_ ]?me|replace[-_ ]?me|example[-_ ]|placeholder[-_ ])/i.test(value) ||
        new Set(value).size < 8) {
      return 'Production JWT_SECRET must be a strong, non-placeholder secret of at least 32 bytes. Generate a new random secret before deploying.';
    }
  }
  return null;
}
module.exports = { jwtSecretError };

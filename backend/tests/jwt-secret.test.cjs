const test = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { jwtSecretError } = require('../src/config/jwtSecret');
test('server rejects absent and blank JWT signing secrets in all environments', () => {
  for (const environment of ['development','test','production']) {
    assert.match(jwtSecretError(undefined,environment),/Missing JWT_SECRET/);
    assert.match(jwtSecretError('   ',environment),/Missing JWT_SECRET/);
  }
});
test('production rejects short or placeholder JWT secrets; random 32-byte material passes', () => {
  for (const secret of ['short','your-secret-key-change-this-in-production','a'.repeat(64)]) {
    assert.match(jwtSecretError(secret,'production'),/strong, non-placeholder/);
    assert.equal(jwtSecretError(secret,'development'),null);
  }
  assert.equal(jwtSecretError(randomBytes(32).toString('hex'),'production'),null);
});

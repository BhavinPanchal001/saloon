const { createHash } = require('node:crypto');
const { UniqueConstraintError } = require('sequelize');
const { AppointmentRequest, sequelize } = require('../models');
const { check } = require('../utils/appointmentValues');

// Reserve the key before any CRM side effect. A competing insert waits for commit or rollback.
async function createOnce(body, scope, create) {
  const { requestId, ...fields } = body;
  if (requestId == null) return sequelize.transaction(create);
  check(typeof requestId === 'string' && /^[a-f\d-]{32,36}$/i.test(requestId), 'Invalid booking request ID.');
  const request_key = scope + ':' + requestId.toLowerCase();
  const payload = Object.keys(fields).sort().map(key => [key, fields[key]]);
  const fingerprint = createHash('sha256').update(JSON.stringify(payload)).digest('hex');
  try {
    return await sequelize.transaction(async transaction => {
      const receipt = await AppointmentRequest.create({ request_key, fingerprint }, { transaction });
      const id = await create(transaction);
      await receipt.update({ appointment_id: id }, { transaction });
      return id;
    });
  } catch (err) {
    if (!(err instanceof UniqueConstraintError)) throw err;
    const saved = await AppointmentRequest.findByPk(request_key);
    if (!saved) throw err;
    check(saved.fingerprint === fingerprint, 'This submission was already used for different details.', 409);
    return saved.appointment_id;
  }
}

module.exports = createOnce;

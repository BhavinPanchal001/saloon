const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { UniqueConstraintError } = require('sequelize');

// Exercise the retry contract without a database. The integration run also uses real concurrent inserts.
const records = new Map();
const modelsPath = require.resolve('../src/models');
require.cache[modelsPath] = { exports: {
  sequelize: { transaction: fn => fn({}) },
  AppointmentRequest: {
    async create(values) {
      if (records.has(values.request_key)) throw new UniqueConstraintError({});
      const record = { ...values, async update(changes) { Object.assign(record, changes); } };
      records.set(values.request_key, record);
      return record;
    },
    findByPk: key => records.get(key),
  },
} };
const createOnce = require('../src/services/appointmentRequests');
delete require.cache[modelsPath];

test('same key and reordered payload returns the existing id once', async () => {
  const requestId = randomUUID();
  let calls = 0;
  const create = () => ++calls;
  assert.equal(await createOnce({ requestId, name: 'Test', time: '12:00' }, 'website', create), 1);
  assert.equal(await createOnce({ time: '12:00', requestId, name: 'Test' }, 'website', create), 1);
  assert.equal(calls, 1);
  await assert.rejects(createOnce({ requestId, name: 'Test', time: '13:00' }, 'website', create),
    { appointmentStatus: 409 });
  assert.equal(calls, 1);
  assert.equal(await createOnce({ requestId, name: 'Test' }, 'staff-1', create), 2);
});

test('two intentional bookings use distinct ids and old clients can still save', async () => {
  let calls = 0;
  const create = () => ++calls;
  for (let i = 0; i < 2; i++) await createOnce({ requestId: randomUUID() }, 'website', create);
  await createOnce({}, 'website', create);
  await assert.rejects(createOnce({ requestId: 'invalid' }, 'website', create), { appointmentStatus: 400 });
  assert.equal(calls, 3);
});

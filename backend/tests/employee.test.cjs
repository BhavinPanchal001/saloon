const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const modelsPath = require.resolve('../src/models');
let state;
let failStaffSave;
const role = { id: 2, name: 'Stylist', is_active: true, permissions: ['pos:view'] };
const instance = data => ({ ...data, async update(fields) { Object.assign(this, fields); return this; } });
const models = {
  SalaryCalculation: { findOne: async () => null },
  Role: { findByPk: async id => Number(id) === 2 ? role : null },
  Outlet: { findByPk: async id => Number(id) === 1 ? { id: 1, code: 'SAL', employee_code_prefix: 'SAL' } : null },
  Admin: {
    update: async (fields, { where }) => { const user = state.users.find(u => u.id === where.id); if (user) Object.assign(user, fields); },
    findByPk: async id => state.users.find(u => u.id === id),
    findOne: async ({ where }) => state.users.find(u => u.email === where.email),
    create: async data => { const user = instance({ ...data, id: 10 }); state.users.push(user); return user; },
  },
  Staff: {
    findByPk: async id => state.staff.find(s => s.id === Number(id)),
    findAll: async () => state.staff,
    findOne: async ({ where }) => {
      if (where.user_id) return state.staff.find(s => s.user_id === where.user_id);
      return state.staff.find(s => (!where.id || s.id !== where.id[Reflect.ownKeys(where.id)[0]]) && (
        where.phone ? where.phone[Reflect.ownKeys(where.phone)[0]]?.includes(s.phone) :
        where.personal_email ? s.personal_email === where.personal_email : s.email === where.email));
    },
    create: async data => {
      if (failStaffSave) throw new Error('Simulated staff insert failure');
      const staff = instance({ ...data, id: 1, role, contracts: [] });
      staff.destroy = async () => { state.staff = state.staff.filter(s => s.id !== staff.id); };
      state.staff.push(staff); return staff;
    },
  },
  sequelize: {
    transaction: async callback => {
      const snapshot = { users: state.users.map(u => instance(u)), staff: state.staff.map(s => instance(s)) };
      try { return await callback({ LOCK: { UPDATE: 'UPDATE' } }); }
      catch (err) { state = snapshot; throw err; }
    },
  },
};
require.cache[modelsPath] = { id: modelsPath, filename: modelsPath, loaded: true, exports: models };
const emailPath = require.resolve('../src/services/emailService');
require.cache[emailPath] = { id: emailPath, filename: emailPath, loaded: true, exports: {} };
const controller = require('../src/controllers/staffController');
const auth = require('../src/controllers/authController');
// Use only library-provided example telephone numbers, reserved test emails and
// deliberately fictitious bank fields. Never use employee or payment records.
const { getExampleNumber } = require('libphonenumber-js/max');
const exampleNumbers = require('libphonenumber-js/examples.mobile.json');
const example = country => getExampleNumber(country, exampleNumbers);
const IN = example('IN'), US = example('US'), GG = example('GG');
const dummyAccount = '0'.repeat(11);
const dummyBankCode = 'TEST' + '0'.repeat(7);
const fixturePassword = 'TestOnlyPassword' + '9';
const fixtureEmail = 'fixture@example.invalid';
const valid = () => ({ firstName: ' Test ', lastName: "Example", personalEmail: ' FIXTURE@example.invalid ', phone: IN.formatInternational(), joiningDate: '2026-10-01', role: 'cashier', roleId: '2', assignedOutletId: '1', password: fixturePassword, accountEnabled: true, address: { country: 'IN', pincode: '400001' }, bankDetails: { accountHolderName: 'Fixture Account Holder', bankName: 'Fictional Test Bank', accountNumber: dummyAccount, confirmAccountNumber: dummyAccount, ifscCode: dummyBankCode.toLowerCase(), accountType: 'Savings' } });
const response = () => ({ statusCode: 200, status(code) { this.statusCode = code; return this; }, json(data) { this.body = data; return this; } });
beforeEach(() => { state = { users: [], staff: [] }; failStaffSave = false; role.is_active = true; process.env.JWT_SECRET = 'test-only-signing-secret'; });

test('shared validation accepts optional marital status, Unicode names and normalized inputs', async () => {
  const { validateEmployee, normalizeEmployee } = await import('../../shared/employeeValidation.js');
  assert.deepEqual(validateEmployee(valid()), {});
  assert.deepEqual(validateEmployee({ ...valid(), firstName: 'परीक्षण', maritalStatus: '' }), {});
  const data = normalizeEmployee(valid());
  assert.equal(data.phone, IN.number);
  assert.equal(data.personalEmail, fixtureEmail);
  assert.equal(data.bankDetails.ifscCode, dummyBankCode);
});

test('shared validation rejects invalid profile, employment, bank and password fields', async () => {
  const { validateEmployee } = await import('../../shared/employeeValidation.js');
  for (const [field, value] of [['firstName', '   '], ['lastName', 'Name123'], ['personalEmail', 'bad@'], ['phone', '0'.repeat(10)], ['dob', '2025-02-30'], ['joiningDate', '2026-02-30'], ['role', 'stylist'], ['password', 'weak'], ['password', 'Aa1' + 'é'.repeat(40)]]) {
    assert.ok(validateEmployee({ ...valid(), [field]: value })[field], field);
  }
  const errors = validateEmployee({ ...valid(), address: { country: 'IN', pincode: '123' }, bankDetails: { ...valid().bankDetails, accountNumber: 'abc', confirmAccountNumber: 'different', ifscCode: 'BAD' } });
  for (const key of ['address.pincode', 'bankDetails.accountNumber', 'bankDetails.confirmAccountNumber', 'bankDetails.ifscCode']) assert.ok(errors[key], key);
  assert.equal(validateEmployee({ ...valid(), password: '' }, { isEditing: true }).password, undefined);
});

test('creates employee and hashed user account together using the static app role', async () => {
  const res = response();
  await controller.createOrUpdate({ hrActor:{owner:true}, body: { ...valid(), employeeCode: 'FORGED' } }, res);
  assert.equal(res.statusCode, 201);
  assert.equal(state.users.length, 1);
  assert.equal(state.staff[0].user_id, state.users[0].id);
  assert.equal(state.users[0].role, 'cashier');
  assert.equal(state.users[0].email, fixtureEmail);
  assert.equal(state.staff[0].employee_code, 'SAL-101');
  assert.equal(state.staff[0].marital_status, null);
  assert.ok(await bcrypt.compare(fixturePassword, state.users[0].password));
  assert.equal(res.body.password, undefined);
});

test('rejects duplicate user emails and unknown roles without creating an employee', async () => {
  state.users.push(instance({ id: 20, email: fixtureEmail }));
  const res = response(); await controller.createOrUpdate({ hrActor:{owner:true}, body: valid() }, res);
  assert.equal(res.statusCode, 409); assert.ok(res.body.errors.email); assert.equal(state.staff.length, 0);
  state.users = []; role.is_active = false;
  const inactive = response(); await controller.createOrUpdate({ hrActor:{owner:true}, body: { ...valid(), role: 'unknown' } }, inactive);
  assert.equal(inactive.statusCode, 400); assert.ok(inactive.body.errors.role); assert.equal(state.users.length, 0);
});

test('rolls back user creation if saving the employee fails', async () => {
  failStaffSave = true;
  const res = response();
  const original = console.error; console.error = () => {};
  try { await controller.createOrUpdate({ hrActor:{owner:true}, body: valid() }, res); } finally { console.error = original; }
  assert.equal(res.statusCode, 500); assert.equal(state.users.length, 0); assert.equal(state.staff.length, 0);
});

test('editing preserves the password and updates account details and marital status', async () => {
  await controller.createOrUpdate({ hrActor:{owner:true}, body: valid() }, response());
  const hash = state.users[0].password;
  const res = response();
  await controller.createOrUpdate({ hrActor:{owner:true}, body: { ...valid(), id: 1, email: 'new@example.invalid', password: '', accountEnabled: false, maritalStatus: 'Married' } }, res);
  assert.equal(res.statusCode, 200);
  assert.equal(state.users[0].password, hash);
  assert.equal(state.users[0].email, 'new@example.invalid');
  assert.equal(state.users[0].is_active, false);
  assert.equal(state.staff[0].marital_status, 'Married');
  assert.equal(state.users.length, 1);
});

test('employee login uses static role permissions and disabled accounts cannot log in', async () => {
  await controller.createOrUpdate({ hrActor:{owner:true}, body: valid() }, response());
  const res = response(); await auth.login({ body: { email: fixtureEmail, password: fixturePassword } }, res);
  assert.equal(res.statusCode, 200);
  const payload = jwt.verify(res.body.token, process.env.JWT_SECRET);
  assert.equal(payload.userType, 'staff'); assert.deepEqual(payload.permissions, ['pos:view', 'pos:create']);
  state.users[0].is_active = false;
  const disabled = response(); await auth.login({ body: { email: fixtureEmail, password: fixturePassword } }, disabled);
  assert.equal(disabled.statusCode, 401);
});

test('duplicate employee mobile numbers are rejected, including normalized +91 input', async () => {
  await controller.createOrUpdate({ hrActor:{owner:true}, body: valid() }, response());
  const res = response();
  await controller.createOrUpdate({ hrActor:{owner:true}, body: { ...valid(), personalEmail: 'another@example.invalid' } }, res);
  assert.equal(res.statusCode, 409); assert.ok(res.body.errors.phone);
  assert.equal(state.users.length, 1); assert.equal(state.staff.length, 1);
});

test('deleting an employee disables the linked login', async () => {
  await controller.createOrUpdate({ hrActor:{owner:true}, body: valid() }, response());
  const res = response(); await controller.remove({ hrActor:{owner:true}, params: { id: '1' } }, res);
  assert.equal(res.statusCode, 200); assert.equal(state.staff.length, 0); assert.equal(state.users[0].is_active, false);
});

test('legacy email OTP cannot sign in without password and a challenge', async () => {
  await controller.createOrUpdate({ hrActor:{owner:true}, body: valid() }, response());
  Object.assign(state.users[0], { otp_code: '123456', otp_expires_at: new Date(Date.now() + 60000) });
  const res = response();
  await auth.verifyOTP({ body: { email: fixtureEmail, otp: '123456' } }, res);
  assert.equal(res.statusCode, 401);
  assert.equal(res.body.token, undefined);
  state.staff[0].access_role = 'unknown';
  const inactive = response();
  await auth.login({ body: { email: fixtureEmail, password: fixturePassword } }, inactive);
  assert.equal(inactive.statusCode, 403);
});

test('schema migration is safe to run again when columns already exist', async () => {
  const migration = require('../src/migrations/20261029000000-link-staff-users');
  let writes = 0;
  await migration.up({
    showAllTables: async () => ['admins', 'roles', 'staff_members'],
    describeTable: async table => table === 'admins' ? { role: { type: 'VARCHAR(50)' } } : table === 'roles' ? { permissions: {} } : { user_id: {} },
    addColumn: async () => { writes++; },
    changeColumn: async () => { writes++; },
  }, require('sequelize').DataTypes);
  assert.equal(writes, 0);
});

test('phone rules depend on the selected dial code, independently of the address', async () => {
  const { validateEmployee, normalizeEmployee } = await import('../../shared/employeeValidation.js');
  for (const [code, phone, stored] of [['+91', IN.nationalNumber, IN.number], ['+1', US.nationalNumber, US.number], ['+44', GG.nationalNumber, GG.number]]) {
    const input = { ...valid(), phoneCountryCode: code, phone };
    assert.equal(validateEmployee(input).phone, undefined, code);
    const normalized = normalizeEmployee(input);
    assert.equal(normalized.phone, stored);
    assert.equal(normalizeEmployee(normalized).phone, stored, 'normalizing twice must not double the dial code');
    assert.equal(validateEmployee(normalized).phone, undefined);
  }
});

test('phone validation rejects letters, missing or unsupported codes and incorrect lengths', async () => {
  const { validateEmployeePhone, digitsOnly, splitEmployeePhone } = await import('../../shared/employeePhone.js');
  for (const [phone, code] of [[IN.nationalNumber.slice(0,5) + 'abc', '+91'], ['0'.repeat(10), '+91'], [IN.nationalNumber.slice(0,-1), '+91'], [IN.nationalNumber + '0', '+91'], ['1' + US.nationalNumber.slice(1), '+1'], [US.nationalNumber.slice(0,3) + '1' + US.nationalNumber.slice(4), '+1'], ['0' + GG.nationalNumber, '+44'], [GG.nationalNumber.slice(0,-1), '+44'], [GG.number, '+91']]) {
    assert.ok(validateEmployeePhone(phone, code).phone, phone + ' ' + code);
  }
  assert.ok(validateEmployeePhone(IN.nationalNumber, '').phoneCountryCode);
  assert.ok(validateEmployeePhone(IN.nationalNumber, '+999').phoneCountryCode);
  assert.equal(digitsOnly('abc98-76xyz'), '9876');
  assert.deepEqual(splitEmployeePhone(GG.formatInternational()), { phoneCountryCode: '+44', phoneCountry: 'GG', phone: GG.nationalNumber });
  assert.deepEqual(splitEmployeePhone(IN.nationalNumber), { phoneCountryCode: '+91', phoneCountry: 'IN', phone: IN.nationalNumber });
});

test('existing local Indian numbers remain protected against duplicates after saving with a dial code', async () => {
  state.staff.push(instance({ id: 9, phone: IN.nationalNumber, personal_email: 'older@example.invalid' }));
  const res = response();
  await controller.createOrUpdate({ hrActor:{owner:true}, body: { ...valid(), phoneCountryCode: '+91', phone: IN.nationalNumber } }, res);
  assert.equal(res.statusCode, 409); assert.ok(res.body.errors.phone);
});

test('static app roles match the original App User options and employee creation needs no role master lookup', async () => {
  const { APP_ROLES } = await import('../../shared/appRoles.js');
  assert.deepEqual(APP_ROLES.map(role => role.value), ['manager', 'cashier', 'admin', 'super_admin']);
  assert.deepEqual(APP_ROLES.map(role => role.label), ['Outlet Manager', 'Cashier / POS Operator', 'Admin', 'Super Admin']);
  const originalLookup = models.Role.findByPk;
  models.Role.findByPk = async () => { throw new Error('Role master must not be queried for a static role'); };
  try {
    const res = response();
    await controller.createOrUpdate({ hrActor:{owner:true}, body: { ...valid(), role: 'manager', roleId: '' } }, res);
    assert.equal(res.statusCode, 201);
    assert.equal(state.users[0].role, 'manager');
    assert.equal(state.staff[0].access_role, 'manager');
    assert.equal(state.staff[0].role_id, null);
    assert.equal(res.body.role, 'manager');
  } finally { models.Role.findByPk = originalLookup; }
});

test('worldwide country list has unique country entries and validates mobile examples for every region', async () => {
  const { phoneCountryOptions, validateEmployeePhone } = await import('../../shared/employeePhone.js');
  const { getExampleNumber } = require('libphonenumber-js/max');
  const examples = require('libphonenumber-js/examples.mobile.json');
  assert.ok(phoneCountryOptions.length >= 240);
  assert.equal(new Set(phoneCountryOptions.map(country => country.country)).size, phoneCountryOptions.length);
  let verified = 0;
  for (const country of phoneCountryOptions) {
    assert.match(country.code, /^\+\d+$/);
    const number = getExampleNumber(country.country, examples);
    if (number?.isValid()) {
      assert.deepEqual(validateEmployeePhone(number.nationalNumber, country.code, country.country), {}, country.name);
      verified++;
    }
  }
  assert.ok(verified >= 240);
  const us = phoneCountryOptions.find(country => country.country === 'US');
  const ca = phoneCountryOptions.find(country => country.country === 'CA');
  assert.equal(us.code, ca.code);
  assert.notEqual(us.name, ca.name);
});

test('updating an employee without an admin account creates and links exactly one user', async () => {
  await controller.createOrUpdate({ hrActor:{owner:true}, body: valid() }, response());
  state.staff[0].user_id = null;
  state.users = [];
  const res = response();
  await controller.createOrUpdate({ hrActor:{owner:true}, body: { ...valid(), id: 1 } }, res);
  assert.equal(res.statusCode, 200);
  assert.equal(state.users.length, 1);
  assert.equal(state.staff[0].user_id, state.users[0].id);
  assert.ok(await bcrypt.compare(valid().password, state.users[0].password));
  await controller.createOrUpdate({ hrActor:{owner:true}, body: { ...valid(), id: 1, password: '' } }, response());
  assert.equal(state.users.length, 1, 'repeated updates must not create another account');
});

test('updating an unlinked employee reuses an existing email account and preserves its password', async () => {
  await controller.createOrUpdate({ hrActor:{owner:true}, body: valid() }, response());
  state.staff[0].user_id = null;
  const hash = state.users[0].password;
  const userId = state.users[0].id;
  const res = response();
  await controller.createOrUpdate({ hrActor:{owner:true}, body: { ...valid(), id: 1, password: '' } }, res);
  assert.equal(res.statusCode, 200);
  assert.equal(state.users.length, 1);
  assert.equal(state.staff[0].user_id, userId);
  assert.equal(state.users[0].password, hash);
});

test('a missing account requires an initial password and returns an actionable field error', async () => {
  await controller.createOrUpdate({ hrActor:{owner:true}, body: valid() }, response());
  state.staff[0].user_id = null;
  state.users = [];
  const res = response();
  await controller.createOrUpdate({ hrActor:{owner:true}, body: { ...valid(), id: 1, password: '' } }, res);
  assert.equal(res.statusCode, 400);
  assert.match(res.body.errors.password, /System Access/);
  assert.equal(state.users.length, 0);
  assert.equal(state.staff[0].user_id, null);
});

test('an existing account already linked to another employee cannot be reused', async () => {
  await controller.createOrUpdate({ hrActor:{owner:true}, body: valid() }, response());
  state.staff[0].user_id = null;
  state.staff.push(instance({ id: 2, user_id: state.users[0].id, phone: example("BD").number, personal_email: 'other@example.invalid', email: 'other@example.invalid' }));
  const res = response();
  await controller.createOrUpdate({ hrActor:{owner:true}, body: { ...valid(), id: 1, password: '' } }, res);
  assert.equal(res.statusCode, 409);
  assert.match(res.body.errors.email, /another employee/);
  assert.equal(state.staff[0].user_id, null);
  assert.equal(state.users.length, 1);
});

test('Malaysia accepts a five-digit postcode and optional SWIFT for local payment', async () => {
  const {validateEmployee} = await import('../../shared/employeeValidation.js');
  const data = {...valid(), address:{country:'MY',pincode:'50450'},bankDetails:{...valid().bankDetails,ifscCode:''}};
  assert.deepEqual(validateEmployee(data),{});
  assert.ok(validateEmployee({...data,address:{country:'MY',pincode:'123456'}})['address.pincode']);
  assert.ok(validateEmployee({...data,bankDetails:{...data.bankDetails,ifscCode:'invalid'}})['bankDetails.ifscCode']);
});

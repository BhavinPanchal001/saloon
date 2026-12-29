// Use only a disposable local MySQL-compatible test server. Never load application credentials.
const mysql = require('mysql2/promise');
const { randomBytes } = require('node:crypto');
const { spawnSync } = require('node:child_process');
const assert = require('node:assert/strict');
const name = 'glowy_audit_' + Date.now() + '_' + randomBytes(4).toString('hex');
async function run() {
  const port = Number(process.env.PAYROLL_TEST_PORT);
  assert(Number.isInteger(port) && port > 0 && port <= 65535, 'Set PAYROLL_TEST_PORT explicitly');
  Object.assign(process.env, { DB_DIALECT: 'mysql', DB_HOST: '127.0.0.1', DB_PORT: String(port),
    DB_USER: process.env.PAYROLL_TEST_USER || 'root', DB_PASSWORD: process.env.PAYROLL_TEST_PASSWORD || '',
    NODE_ENV: 'test', DB_TEST_NAME: name, DB_NAME: name, JWT_SECRET: randomBytes(32).toString('hex') });
  const db = await mysql.createConnection({ host: '127.0.0.1', port, user: process.env.DB_USER, password: process.env.DB_PASSWORD });
  let created = false, models;
  try {
    await db.query('CREATE DATABASE ' + name);
    created = true;
    models = require('../src/models');
    const { sequelize, Outlet, Admin, Staff, ContractType, Contract, Service, Product } = models;
    assert.equal(sequelize.config.database, name);
    const migrate = () => require('../src/migrations/20261227000000-payroll-records').up(sequelize.getQueryInterface(), require('sequelize').DataTypes);
    await migrate();
    await sequelize.sync();
    await migrate();
    const authMigration = require('../src/migrations/20261230000000-auth-login-challenges');
    const qi=sequelize.getQueryInterface();
    for (const field of ['login_challenge_hash','login_challenge_expires_at','login_challenge_attempts','totp_last_step']) await qi.removeColumn('admins',field);
    await authMigration.up(qi,require('sequelize').DataTypes);
    await authMigration.up(qi,require('sequelize').DataTypes);
    for (const migration of ['20261119000000-create-salary-calculations', '20261119000001-create-salary-settings']) {
      await require('../src/migrations/' + migration).up(sequelize.getQueryInterface(), require('sequelize').DataTypes);
    }
    await Outlet.create({ name: 'Test', city: 'Test', code: 'QA' });
    await Admin.create({ name: 'Payroll', role: 'super_admin', email: 'qa@example.invalid', password: 'disabled' });
    await Service.create({service_name:'Audit service',commission_type:'fixed',commission_value:2,price:20});
    await Product.create({ item_name: 'Audit', barcode: 'AUDIT-LOCK-FIXTURE', unit_price: 1 });
    await Staff.create({ first_name: 'Test', last_name: 'Reference', phone: '9000000001',
      personal_email: 'reference@example.invalid', joining_date: '2025-01-01', assigned_outlet_id: 1 });
    await ContractType.create({ name: 'QA', code: 'TEST' });
    await Contract.create({ employee_id: 1, type_id: 1, start_date: '2025-01-01', code: 'REF', title: 'Reference', status: 'active' });
    for (const script of ['salary-api.integration.cjs', 'payroll-workflow.integration.cjs', 'auth-security.integration.cjs']) {
      const result = spawnSync(process.execPath, [require.resolve('./' + script)], { stdio: 'inherit' });
      assert.equal(result.status, 0, script);
    }
    if (process.env.PAYROLL_REGRESSION) {
      const files = require('node:fs').readdirSync(__dirname).filter(f => /\.test\.c?js$/.test(f));
      const result = spawnSync(process.execPath, ['--test', '--test-concurrency=1', ...files.map(f => require.resolve('./' + f))], { stdio: 'inherit' });
      assert.equal(result.status, 0, 'regression suite');
    }
  } finally {
    if (models) await models.sequelize.close();
    if (created) await db.query('DROP DATABASE ' + name);
    await db.end();
  }
}
run().catch(e => { console.error(e); process.exitCode = 1; });

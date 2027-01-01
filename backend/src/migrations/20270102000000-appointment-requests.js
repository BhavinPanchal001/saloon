'use strict';

module.exports = {
  async up(qi, S) {
    const tables = await qi.showAllTables();
    if (tables.some(t => (t.tableName || t) === 'appointment_requests')) return;
    await qi.createTable('appointment_requests', {
      request_key: { type: S.STRING(80), primaryKey: true, allowNull: false },
      fingerprint: { type: S.STRING(64), allowNull: false },
      appointment_id: { type: S.INTEGER.UNSIGNED, allowNull: true },
    });
  },
  async down(qi) {
    await qi.dropTable('appointment_requests');
  },
};

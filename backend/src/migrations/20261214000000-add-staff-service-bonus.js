'use strict';
module.exports = {
  async up(qi, S) {
    const tables = (await qi.showAllTables()).map(t => typeof t === 'string' ? t : t.tableName);
    if (!tables.includes('staff_members')) return;
    const columns = await qi.describeTable('staff_members');
    if (!columns.service_bonus_enabled) await qi.addColumn('staff_members', 'service_bonus_enabled', { type: S.BOOLEAN, allowNull: false, defaultValue: false });
    if (!columns.service_bonus_target) await qi.addColumn('staff_members', 'service_bonus_target', { type: S.DECIMAL(12, 2), allowNull: false, defaultValue: 0 });
    if (!columns.service_bonus_percent) await qi.addColumn('staff_members', 'service_bonus_percent', { type: S.DECIMAL(5, 2), allowNull: false, defaultValue: 0 });
    if (!columns.service_bonus_basis) await qi.addColumn('staff_members', 'service_bonus_basis', { type: S.STRING(16), allowNull: false, defaultValue: 'services' });
  },
  async down(qi) {
    const columns = await qi.describeTable('staff_members');
    for (const name of ['service_bonus_basis', 'service_bonus_percent', 'service_bonus_target', 'service_bonus_enabled']) if (columns[name]) await qi.removeColumn('staff_members', name);
  },
};

'use strict';
module.exports = {
  async up(qi, S) {
    const tables = new Set((await qi.showAllTables()).map(t => typeof t === 'string' ? t : t.tableName));
    for (const table of ['services', 'bill_line_items']) {
      if (!tables.has(table)) continue;
      const columns = await qi.describeTable(table);
      if (!columns.commission_type) await qi.addColumn(table, 'commission_type', { type: S.STRING(12), allowNull: true });
      if (!columns.commission_value) await qi.addColumn(table, 'commission_value', { type: S.DECIMAL(12, 2), allowNull: true });
    }
    const required = type => ({ type, allowNull: false });
    for (const table of ['salary_payments', 'salary_advances']) {
      if (!tables.has(table)) await qi.createTable(table, {
        id: { type: S.INTEGER, primaryKey: true, autoIncrement: true },
        staff_id: required(S.INTEGER), outlet_id: required(S.INTEGER), amount: required(S.DECIMAL(18, 2)),
        recorded_by: required(S.INTEGER), recorded_name: required(S.STRING(100)), recorded_at: required(S.DATE),
        ...(table === 'salary_payments' ? {
          calculation_id: required(S.INTEGER), month_key: required(S.STRING(7)),
          paid_on: required(S.DATEONLY), method: required(S.STRING(20)), reference: { type: S.STRING(100), allowNull: true },
        } : { first_month: required(S.STRING(7)), installments: required(S.INTEGER), reference: required(S.STRING(100)) }),
      });
    }
    for (const [table, name, fields] of [
      ['salary_payments','salary_payment_staff_month',['staff_id','month_key']],
      ['salary_payments','salary_payment_calculation',['calculation_id']],
      ['salary_advances','salary_advance_staff_reference',['staff_id','reference']],
    ]) {
      if (!(await qi.showIndex(table)).some(index => index.name === name)) await qi.addIndex(table, fields, { name, unique: true });
    }
  },
  async down() { throw new Error('Payroll records must be preserved. Roll back application code without dropping financial history.'); },
};

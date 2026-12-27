const { DataTypes: T } = require('sequelize');
const { sequelize } = require('./db');
const field = type => ({ type, allowNull: false });
function fields() {
  return {
    id: { type: T.INTEGER, primaryKey: true, autoIncrement: true },
    staff_id: field(T.INTEGER), outlet_id: field(T.INTEGER),
    amount: field(T.DECIMAL(18, 2)), recorded_by: field(T.INTEGER),
    recorded_name: field(T.STRING(100)), recorded_at: field(T.DATE),
  };
}
const SalaryPayment = sequelize.define('SalaryPayment', {
  ...fields(), calculation_id: field(T.INTEGER), month_key: field(T.STRING(7)),
  paid_on: field(T.DATEONLY), method: field(T.STRING(20)), reference: T.STRING(100),
}, { tableName: 'salary_payments', timestamps: false, indexes: [
  { unique: true, fields: ['staff_id', 'month_key'], name: 'salary_payment_staff_month' },
  { unique: true, fields: ['calculation_id'], name: 'salary_payment_calculation' },
] });
const SalaryAdvance = sequelize.define('SalaryAdvance', {
  ...fields(), first_month: field(T.STRING(7)), installments: field(T.INTEGER),
  reference: field(T.STRING(100)),
}, { tableName: 'salary_advances', timestamps: false, indexes: [
  { unique: true, fields: ['staff_id','reference'], name: 'salary_advance_staff_reference' },
] });
module.exports = { SalaryPayment, SalaryAdvance };

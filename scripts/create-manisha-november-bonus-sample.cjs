// Reversible, clearly labelled test data for Manisha sa's November 2026 bonus preview.
// Run with --apply to make changes. Default mode reports existing state only.
const { sequelize, Staff, Bill, BillLineItem, Service, SalaryCalculation } = require('../backend/src/models');
const { Transaction } = require('../backend/node_modules/sequelize');
const bonusMigration = require('../backend/src/migrations/20261214000000-add-staff-service-bonus');

const staffId = 2;
const month = '2026-11';
const billNumber = 'TEST-BONUS-MANISHA-202611';
const apply = process.argv.includes('--apply');

async function main() {
  await sequelize.authenticate();
  if (apply) await bonusMigration.up(sequelize.getQueryInterface(), require('../backend/node_modules/sequelize').DataTypes);
  await sequelize.transaction({ isolationLevel: Transaction.ISOLATION_LEVELS.SERIALIZABLE }, async transaction => {
    const staff = await Staff.findByPk(staffId, { transaction, lock: transaction.LOCK.UPDATE });
    if (!staff || staff.first_name !== 'Manisha' || staff.last_name !== 'sa') throw new Error('Employee identity does not match Manisha sa. No changes made.');
    if (!staff.assigned_outlet_id) throw new Error('Manisha has no assigned outlet. No changes made.');
    const finalized = await SalaryCalculation.findOne({ where: { staff_id: staff.id, month_key: month, status: 'finalized' }, transaction });
    if (finalized) throw new Error('November payroll is finalized. No changes made.');
    const existingBill = await Bill.findOne({ where: { bill_number: billNumber }, include: [{ model: BillLineItem, as: 'lineItems' }], transaction });
    if (existingBill && (Number(existingBill.outlet_id) !== Number(staff.assigned_outlet_id) || existingBill.lineItems.length !== 1 || !existingBill.lineItems[0].item_name.startsWith('[SAMPLE DATA]'))) {
      throw new Error('The test bill number is already used by different data. No changes made.');
    }
    const service = await Service.findOne({ where: { status: 'active' }, order: [['id', 'ASC']], transaction });
    if (!service && !existingBill) throw new Error('No active service exists to link to the sample sale. No changes made.');
    const previous = { enabled: Boolean(staff.service_bonus_enabled), target: Number(staff.service_bonus_target || 0), percent: Number(staff.service_bonus_percent || 0), basis: staff.service_bonus_basis || 'services' };
    if (!apply) {
      console.log(JSON.stringify({ mode: 'dry-run', employee: `${staff.first_name} ${staff.last_name}`, month, sampleSaleExists: Boolean(existingBill), saleAmount: 6000, proposedBonus: { enabled: true, target: 5000, percent: 5, basis: 'salary' }, previousBonusSettings: previous, finalizedPayroll: false, instruction: 'Run with --apply to save these test records.' }, null, 2));
      return;
    }
    if (!existingBill) {
      const createdAt = new Date('2026-11-20T12:00:00+05:30');
      const bill = await Bill.create({
        bill_number: billNumber, outlet_id: staff.assigned_outlet_id, customer_name: '[SAMPLE DATA] Bonus target test',
        payment_method: 'Cash', subtotal: 6000, discount_amount: 0, tax: 0, total: 6000,
        status: 'paid', created_by: null, createdAt, updatedAt: createdAt,
      }, { transaction });
      await BillLineItem.create({
        bill_id: bill.id, item_id: service.id, item_type: 'service', item_name: `[SAMPLE DATA] ${service.service_name} · bonus target test`,
        qty: 1, price: 6000, staff_ids: [staff.id], staff_effort: [{ staffId: staff.id, percentage: 100 }],
      }, { transaction });
    }
    await staff.update({ service_bonus_enabled: true, service_bonus_target: 5000, service_bonus_percent: 5, service_bonus_basis: 'salary' }, { transaction });
    console.log(JSON.stringify({ mode: 'applied', employee: `${staff.first_name} ${staff.last_name}`, month, sampleBillNumber: billNumber, creditedServiceRevenue: 6000, bonusRule: '₹5,000 target; 5% of monthly gross salary', previousBonusSettings: previous, note: 'All inserted sale data is marked [SAMPLE DATA]. Remove this test bill and line item, and restore the printed prior bonus settings when finished.' }, null, 2));
  });
}

main().catch(error => { console.error(error.message); process.exitCode = 1; }).finally(() => sequelize.close());

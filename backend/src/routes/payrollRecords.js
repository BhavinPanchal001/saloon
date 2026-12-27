const { Op, Transaction } = require('sequelize');
const { sequelize, SalaryCalculation, SalaryPayment, SalaryAdvance } = require('../models');
const { error, validDate, localToday } = require('../services/contractTimeline');
const { datesInMonth } = require('../services/salaryCalculation');
const { schedule, advanceInput } = require('../services/payrollAdvances');
const { currentEmployee, checkOutlet, payrollActor } = require('../services/payrollAccess');
const serial = fn => sequelize.transaction({ isolationLevel: Transaction.ISOLATION_LEVELS.SERIALIZABLE }, fn);

function registerRecords(router, wrap) {
  router.post('/:staffId/paid', wrap(async (req, res) => {
    const { month, revision, paidOn, method, reference = '' } = req.body;
    datesInMonth(month);
    if (!validDate(paidOn) || paidOn > localToday() || paidOn.slice(0, 7) < month ||
        !['bank_transfer','cash','cheque','other'].includes(method) ||
        typeof reference !== 'string' || reference.trim().length > 100) error('Check the payment date, method and reference.', 400);
    const payment = await serial(async transaction => {
      const actor = await payrollActor(req.user, transaction);
      const where = { staff_id: req.params.staffId, month_key: month };
      const row = await SalaryCalculation.findOne({ where, transaction, lock: transaction.LOCK.UPDATE });
      if (!row || row.status !== 'finalized' || !row.finalized_at || row.revision !== revision)
        error('Refresh and approve the salary before recording payment.');
      const snapshot = JSON.parse(row.snapshot);
      checkOutlet(actor, snapshot.employee.outletId);
      if (snapshot.employee.id !== row.staff_id || snapshot.month !== month || snapshot.issues?.length ||
          !/^\d+\.\d{2}$/.test(snapshot.totals.net) || Number(snapshot.totals.net) <= 0)
        error('Only an approved positive net salary can be marked paid.');
      if (await SalaryPayment.findOne({ where, transaction })) error('Payment already recorded. Refresh payroll.');
      return SalaryPayment.create({ ...where, calculation_id: row.id, outlet_id: snapshot.employee.outletId,
        amount: snapshot.totals.net, method, paid_on: paidOn, reference: reference.trim() || null,
        recorded_by: actor.id, recorded_name: actor.name, recorded_at: new Date() }, { transaction });
    });
    res.status(201).json(payment);
  }));
  router.get('/:staffId/history', wrap(async (req, res) => {
    const where = { staff_id: req.params.staffId };
    if (!req.actor.owner) where.outlet_id = req.actor.outlet;
    res.json(await SalaryPayment.findAll({ where, order: [['month_key','DESC']] }));
  }));
  router.post('/:staffId/advances', wrap(async (req, res) => {
    if (!['admin','super_admin'].includes(req.user.role)) error('Only administrators may record advances.',403);
    const data = advanceInput(req.body);
    const record = await serial(async transaction => {
      const actor = await payrollActor(req.user, transaction);
      const employee = await currentEmployee(actor, req.params.staffId, transaction);
      if (employee.joining_date.slice(0,7) > data.first_month) error('Repayments cannot start before employment.',400);
      const months = schedule(data).map(x => x.month);
      const locked = await SalaryCalculation.findOne({ where: { staff_id: employee.id, status:'finalized',
        month_key: { [Op.in]: months } }, transaction });
      if (locked) error('Repayment schedule overlaps finalized payroll.');
      if (await SalaryAdvance.findOne({where: {staff_id: employee.id, reference: data.reference}, transaction}))
        error('This advance reference already exists.');
      return SalaryAdvance.create({ ...data, staff_id: employee.id, outlet_id: employee.assigned_outlet_id,
        recorded_by: actor.id, recorded_name: actor.name, recorded_at: new Date() }, {transaction});
    });
    res.status(201).json(record);
  }));
  router.get('/:staffId/advances', wrap(async (req, res) => {
    const employee = await currentEmployee(req.actor, req.params.staffId);
    const where = { staff_id: employee.id };
    if (!req.actor.owner) where.outlet_id = req.actor.outlet;
    const advances = await SalaryAdvance.findAll({ where, order: [['id','DESC']] });
    // Match the recovery to the actual paid snapshot, even after an outlet transfer.
    const payments = await SalaryPayment.findAll({where:{staff_id:employee.id}, attributes:['calculation_id']});
    const snapshots = await SalaryCalculation.findAll({where:{staff_id:employee.id, status:'finalized',
      id:{[Op.in]:payments.map(p=>p.calculation_id)}},attributes:['month_key','snapshot']});
    const paid = new Set(snapshots.flatMap(row => JSON.parse(row.snapshot).deductions
      .filter(line=>line.advanceId).map(line=>[line.advanceId,row.month_key,line.amount].join('/'))));
    res.json(advances.map(a => {
      const items = schedule(a).map(i => ({...i, recovered: paid.has([a.id,i.month,i.amount].join('/'))}));
      const outstanding = items.reduce((sum,i) => sum + (i.recovered ? 0 : Math.round(Number(i.amount)*100)), 0);
      return { ...a.toJSON(), items, outstanding: (outstanding / 100).toFixed(2) };
    }));
  }));
}
module.exports = registerRecords;

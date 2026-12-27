const { creditedRevenue } = require('../services/serviceRevenue');
const { payrollActor, allowed, checkOutlet, currentEmployee, denied } = require('../services/payrollAccess');
const { schedule } = require('../services/payrollAdvances');
const express = require('express');
const crypto = require('crypto');
const { Op, Transaction } = require('sequelize');
const { authenticate } = require('../middleware/auth');
const { sequelize, Staff, SalaryPayment, SalaryAdvance, Contract, Shift, WorkWeek, Attendance, LeaveRequest, SalaryCalculation, Bill, BillLineItem } = require('../models');
const { calculateSalary, datesInMonth, VERSION } = require('../services/salaryCalculation');
const { localToday } = require('../services/contractTimeline');
const { salarySettings } = require('../services/salarySettings');
function createPayrollRouter(settingsStore = salarySettings) {
const router = express.Router();
router.use(authenticate);
const fail = (message, status = 400) => { const e = new Error(message); e.status = status; throw e; };
const wrap = fn => async (req, res) => { try { req.actor = await payrollActor(req.user); await fn(req, res); } catch (e) {
  const conflict = e.name === 'SequelizeUniqueConstraintError' || [1205, 1213].includes(e.original?.number) || ['ER_CHECKREAD', 'ER_LOCK_DEADLOCK', 'ER_LOCK_WAIT_TIMEOUT', '40001'].includes(e.original?.code);
  if (!e.status && !conflict) console.error('Payroll:', e);
  res.status(e.status || (conflict ? 409 : 500)).json({ message: e.status ? e.message : conflict ? 'Another calculation changed this period. Reload and try again.' : 'Unable to process salary calculation.' });
} };
require('./payrollRecords')(router, wrap);
const plain = value => JSON.parse(JSON.stringify(value));
function saved(row, payment = null) { return { payment, approvedBy: row.finalized_at ? row.updated_by : null, id: row.id, staffId: row.staff_id, month: row.month_key, status: row.status, revision: row.revision, updatedAt: row.updatedAt, finalizedAt: row.finalized_at, calculation: JSON.parse(row.snapshot) }; }
async function source(actor, staffId, month, adjustments = [], transaction) {
  if (!Number.isSafeInteger(Number(staffId)) || Number(staffId) <= 0) fail('Select a valid employee.');
  const days = datesInMonth(month), start = days[0], end = days.at(-1);
  const employee = await Staff.findByPk(staffId, { attributes: ['id', 'first_name', 'last_name', 'employee_code', 'assigned_outlet_id', 'joining_date', 'service_bonus_enabled', 'service_bonus_target', 'service_bonus_percent', 'service_bonus_basis'], transaction });
  if (!employee) fail('Employee not found.', 404);
  checkOutlet(actor, employee.assigned_outlet_id);
  const advances = await SalaryAdvance.findAll({ where: {staff_id: staffId, first_month: {[Op.lte]: month}}, order: [['id','ASC']], transaction });
  const recoveries = advances.flatMap(a => {
    const due = schedule(a).filter(i => i.month === month);
    if (due.length && !allowed(actor, a.outlet_id)) fail('An administrator must reconcile the transfer before calculating this period.',403);
    return due;
  });
  const contracts = await Contract.findAll({ where: { employee_id: staffId, start_date: { [Op.lte]: end }, [Op.or]: [{ end_date: null }, { end_date: { [Op.gte]: start } }] }, include: [{ model: Shift, as: 'shift' }, { model: WorkWeek, as: 'workWeek' }], order: [['id', 'ASC']], transaction });
  const attendance = await Attendance.findAll({ where: { staff_id: staffId, date: { [Op.between]: [start, end] } }, order: [['date', 'ASC'], ['id', 'ASC']], transaction });
  // Shifts can span up to 48 hours. Check adjacent punches without importing
  // another month's earnings, breaks or photographs into this month's ledger.
  const offsetDate = (date, days) => new Date(Date.parse(date) + days * 86400000).toISOString().slice(0, 10);
  const adjacent = await Attendance.findAll({
    attributes: ['id', 'check_in', 'check_out'],
    where: { staff_id: staffId, date: { [Op.in]: [offsetDate(start,-2), offsetDate(start,-1), offsetDate(end,1), offsetDate(end,2)] } },
    order: [['id','ASC']], transaction
  });
  const boundaryPunches = adjacent.flatMap(row => {
    const start = Date.parse(row.check_in?.timestamp);
    const end = row.check_out ? Date.parse(row.check_out.timestamp) : start + 48 * 3600000;
    return end > start ? [{ id: row.id, start, end }] : [];
  });
  const leaves = await LeaveRequest.findAll({ where: { staff_id: staffId, start_date: { [Op.lte]: end }, end_date: { [Op.gte]: start } }, order: [['id', 'ASC']], transaction });
  const nextMonth = new Date(Date.parse(end) + 86400000).toISOString().slice(0, 10);
  const billLines = await BillLineItem.findAll({ where: { item_type: { [Op.in]: ['service', 'package'] } }, include: [{ model: Bill, required: true, attributes: ['id', 'outlet_id', 'subtotal', 'discount_amount', 'voucher_discount_amount', 'points_discount_amount', 'status', 'createdAt', 'original_bill_id'], where: { createdAt: { [Op.gte]: new Date(`${start}T00:00:00+08:00`), [Op.lt]: new Date(`${nextMonth}T00:00:00+08:00`) }, status: { [Op.in]: ['paid', 'completed'] }, original_bill_id: null } }], order: [['id', 'ASC']], transaction });
  // Historical credited services from another outlet need an explicit allocation policy.
  // Do not silently lose that credit or disclose the other outlet's bill details.
  const ownLines = billLines.filter(line => Number(line.Bill.outlet_id) === Number(employee.assigned_outlet_id));
  const foreign = creditedRevenue(billLines.filter(line => Number(line.Bill.outlet_id) !== Number(employee.assigned_outlet_id)), staffId);
  if (foreign.credits.length || foreign.commissionIssues.length || foreign.creditIssues.length)
    fail('Service credits cross outlets in this period. Reconcile the employee transfer before calculating payroll.', 409);
  const input = plain({ staff: employee, recoveries, contracts, attendance, boundaryPunches, leaves, ...creditedRevenue(ownLines, staffId) });
  for (const [i, row] of attendance.entries()) {
    const raw = row.getDataValue('breaks');
    if (raw != null) {
      try { input.attendance[i].invalidBreaks = !Array.isArray(JSON.parse(raw)); }
      catch { input.attendance[i].invalidBreaks = true; }
    }
  }
  const settings = await settingsStore.get(transaction);
  if (!settings.configured) fail('Configure Salary Settings in Settings before calculating salary.');
  return { input, settings, hash: crypto.createHash('sha256').update(JSON.stringify({ version: VERSION, month, adjustments, input, settingsRevision: settings.revision, policy: settings.policy })).digest('hex') };
}
router.get('/settings', wrap(async (_req, res) => { res.json(await settingsStore.get()); }));
router.put('/settings', wrap(async (req, res) => { if (!req.actor.owner) denied(); res.json(await settingsStore.save(req.body, req.user.id)); }));
router.get('/', wrap(async (req, res) => {
  const days = datesInMonth(req.query.month);
  const contracts = await Contract.findAll({ attributes: ['employee_id'], where: { status: 'active', start_date: { [Op.lte]: days.at(-1) }, [Op.or]: [{ end_date: null }, { end_date: { [Op.gte]: days[0] } }] } });
  const results = await SalaryCalculation.findAll({ where: { month_key: req.query.month } });
  const ids = [...new Set([...contracts.map(c => c.employee_id), ...results.map(r => r.staff_id)])];
  const staff = ids.length ? await Staff.findAll({ attributes: ['id', 'employee_code', 'first_name', 'last_name', 'assigned_outlet_id'], where: { id: ids }, order: [['first_name', 'ASC']] }) : [];
  const payments = await SalaryPayment.findAll({where: {month_key: req.query.month}});
  res.json(staff.map(s => { const row = results.find(r => r.staff_id === s.id); const calculation = row ? JSON.parse(row.snapshot) : null; const identity = row?.status === 'finalized' ? calculation.employee : null;
    if (calculation && !allowed(req.actor, calculation.employee.outletId)) return null;
    const payment = payments.find(p => p.staff_id === s.id);
    return { payment, id: s.id, name: identity?.name ?? `${s.first_name} ${s.last_name}`, code: identity?.code ?? (s.employee_code || String(s.id)), outletId: identity ? identity.outletId : s.assigned_outlet_id, status: row?.status || 'not_calculated', revision: row?.revision || 0, totals: calculation?.totals || null, issueCount: calculation?.issues?.length || 0 }; }).filter(r => r && allowed(req.actor, r.outletId)));
}));
router.get('/:staffId', wrap(async (req, res) => {
  datesInMonth(req.query.month);
  const row = await SalaryCalculation.findOne({ where: { staff_id: req.params.staffId, month_key: req.query.month } });
  if (!row || row.status !== 'finalized') await currentEmployee(req.actor, req.params.staffId);
  if (!row) return res.json(null);
  checkOutlet(req.actor, JSON.parse(row.snapshot).employee.outletId);
  res.json(saved(row, await SalaryPayment.findOne({where: {calculation_id:row.id}})));
}));
router.post('/:staffId/preview', wrap(async (req, res) => {
  const prior = await SalaryCalculation.findOne({where:{staff_id:req.params.staffId, month_key:req.body.month}});
  if (prior) checkOutlet(req.actor, JSON.parse(prior.snapshot).employee.outletId);
  if (prior?.status === 'finalized') fail('Finalized payroll is locked.', 409);
  const data = await source(req.actor, req.params.staffId, req.body.month, req.body.adjustments);
  const calculation = { ...calculateSalary({ ...data.input, month: req.body.month, policy: data.settings.policy, adjustments: req.body.adjustments || [] }), salarySettings: { revision: data.settings.revision, updatedAt: data.settings.updatedAt, updatedBy: data.settings.updatedBy } };
  res.json({ calculation, sourceHash: data.hash });
}));
router.post('/:staffId/save', wrap(async (req, res) => {
  const { month, adjustments = [], revision, sourceHash, finalize = false } = req.body;
  if (typeof finalize !== 'boolean' || !Number.isSafeInteger(revision) || revision < 0 || typeof sourceHash !== 'string' || !/^[a-f0-9]{64}$/.test(sourceHash)) fail('Reload the calculation before saving.');
  datesInMonth(month);
  const result = await sequelize.transaction({ isolationLevel: Transaction.ISOLATION_LEVELS.SERIALIZABLE }, async transaction => {
    const actor = await payrollActor(req.user, transaction);
    await currentEmployee(actor, req.params.staffId, transaction);
    const existing = await SalaryCalculation.findOne({ where: { staff_id: req.params.staffId, month_key: month }, transaction, lock: transaction.LOCK.UPDATE });
    if (existing) checkOutlet(actor, JSON.parse(existing.snapshot).employee.outletId);
    if (existing?.status === 'finalized') fail('Finalized payroll is locked.', 409);
    if ((existing?.revision || 0) !== revision) fail('Another user changed this calculation. Reload before saving.', 409);
    const data = await source(actor, req.params.staffId, month, adjustments, transaction);
    if (data.hash !== sourceHash) fail('Payroll inputs or adjustments changed. Recalculate before saving.', 409);
    const calculation = { ...calculateSalary({ ...data.input, month, policy: data.settings.policy, adjustments }), salarySettings: { revision: data.settings.revision, updatedAt: data.settings.updatedAt, updatedBy: data.settings.updatedBy } };
    if (finalize && datesInMonth(month).at(-1) >= localToday()) fail('Only completed months can be finalized.');
    if (finalize && calculation.issues.length) fail('Resolve all calculation issues before finalizing.');
    const payload = { staff_id: Number(req.params.staffId), month_key: month, status: finalize ? 'finalized' : 'draft', revision: revision + 1, snapshot: JSON.stringify({ ...calculation, sources: data.input }), source_hash: data.hash, updated_by: req.user.id, finalized_at: finalize ? new Date() : null };
    let row;
    if (existing) {
      const [affected] = await SalaryCalculation.update(payload, { where: { id: existing.id, revision, status: 'draft' }, returning: sequelize.getDialect() === 'mssql', transaction });
      if (affected !== 1) fail('Another user changed this calculation. Reload before saving.', 409);
      row = await SalaryCalculation.findByPk(existing.id, { transaction });
    } else row = await SalaryCalculation.create({ ...payload, created_by: req.user.id }, { transaction });
    return saved(row);
  });
  res.json(result);
}));
return router;
}
module.exports = createPayrollRouter();
module.exports.createPayrollRouter = createPayrollRouter;

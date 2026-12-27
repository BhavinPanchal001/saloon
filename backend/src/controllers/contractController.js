const { sequelize } = require('../models/db');
const { Op } = require('sequelize');
const { staffScope, checkStaff, checkOutlet } = require('../services/hrAccess');
const {
  Contract,
  Staff,
  Role,
  ContractGroup,
  ContractType,
  ContractTypeTemplate,
  Shift,
  WorkWeek,
  LeaveType,
  HolidayOccasion,
} = require('../models');

// Helper to keep Staff status strictly synced with active contract presence
const syncStaffContractStatus = async (staffId, transaction = null) => {
  if (!staffId) return;
  try {
    const todayStr = localToday();
    const activeContract = await Contract.findOne({
      where: {
        employee_id: staffId,
        status: 'active',
        start_date: { [Op.lte]: todayStr },
        [Op.or]: [
          { end_date: null },
          { end_date: { [Op.gte]: todayStr } }
        ]
      },
      transaction
    });

    const staff = await Staff.findByPk(staffId, { transaction });
    if (staff) {
      const isNowActive = Boolean(activeContract);
      await staff.update({
        status: isNowActive ? 'active' : 'inactive',
        onboarding_status: isNowActive ? 'approved' : staff.onboarding_status,
      }, { transaction });
    }
  } catch (err) {
    console.error('Failed to sync staff status from contract:', err.message);
  }
};

const { toContractResponse } = require('../services/contractResponse');
const { planContractChange, overlaps, localToday, error: contractError } = require('../services/contractTimeline');
const { snapshotTerms, termsFor } = require('../services/contractTerms');
const { buildContractPolicies } = require('../services/contractPolicies');

const getSalaryComponents = async (req, res) => {
  try {
    const [rows] = await sequelize.query('SELECT id, name, code, type, calculation_type, default_amount FROM salary_component_masters WHERE is_active = 1 ORDER BY name');
    return res.json(rows.map(row => ({ id: row.id, name: row.name, code: row.code, type: row.type, calculationType: row.calculation_type, amount: row.default_amount })));
  } catch (err) {
    console.error('Unable to load salary components:', err.message);
    return res.status(500).json({ message: 'Unable to load salary components. Check that the salary component master table is available.' });
  }
};

const getAll = async (req, res) => {
  try {
    const contracts = await Contract.findAll({
      include: [
        {
          model: Staff,
          as: 'employee',
          required: true, where: staffScope(req.hrActor),
          include: [{ model: Role, as: 'role' }],
        },
        { model: ContractGroup, as: 'group' },
        { model: ContractType, as: 'contractType' },
        { model: ContractTypeTemplate, as: 'documentTemplate' },
        { model: Shift, as: 'shift' },
        { model: WorkWeek, as: 'workWeek' },
      ],
      order: [['id', 'DESC']],
    });

    return res.json(contracts.map(toContractResponse));
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: 'Server error retrieving contracts.' });
  }
};

const getOne = async (req, res) => {
  try {
    const contract = await Contract.findByPk(req.params.id, {
      include: [
        {
          model: Staff,
          as: 'employee',
          required: true, where: staffScope(req.hrActor),
          include: [{ model: Role, as: 'role' }],
        },
        { model: ContractGroup, as: 'group' },
        { model: ContractType, as: 'contractType' },
        { model: ContractTypeTemplate, as: 'documentTemplate' },
        { model: Shift, as: 'shift' },
        { model: WorkWeek, as: 'workWeek' },
      ],
    });

    if (!contract) {
      return res.status(404).json({ message: 'Contract not found.' });
    }

    return res.json(toContractResponse(contract));
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: 'Server error retrieving contract.' });
  }
};

const createOrUpdate = async (req, res) => {
  const t = await sequelize.transaction();
  try {
    const payload = req.body;
    const isEditing = !!payload.id;

    // Validation
    if (!payload.title) { await t.rollback(); return res.status(400).json({ message: 'Title is required.' }); }
    if (!payload.employeeId) { await t.rollback(); return res.status(400).json({ message: 'Employee is required.' }); }
    if (!payload.typeId) { await t.rollback(); return res.status(400).json({ message: 'Contract type is required.' }); }
    if (!payload.startDate) { await t.rollback(); return res.status(400).json({ message: 'Start date is required.' }); }

    if (payload.payBasis !== undefined && !['monthly','daily','hourly'].includes(payload.payBasis))
      contractError('Select monthly, daily or hourly pay.', 400);
    if (payload.salaryComponents !== undefined) {
      const rows = payload.salaryComponents;
      const valid = Array.isArray(rows) && rows.length > 0 && rows.length <= 30 && rows.every(c => c && typeof c.name === 'string' && c.name.trim() && c.name.length <= 150 && ['earning', 'deduction'].includes(c.type) && ['fixed', 'percentage'].includes(c.calculationType) && /^(?:\d+)(?:\.\d{1,2})?$/.test(String(c.amount)) && ['string','number'].includes(typeof c.amount) && Number(c.amount) > 0 && Number(c.amount) <= 1000000000);
      const basic = valid && rows.filter(c => c.type === 'earning' && c.calculationType === 'fixed' && String(c.code).toUpperCase() === 'BASIC');
      const keys = valid && rows.map(c => String(c.id || c.code || c.name).toLowerCase());
      if (!valid || basic.length !== 1 || new Set(keys).size !== keys.length) contractError('Enter one fixed basic salary and valid, uniquely named salary components with positive amounts and at most two decimal places.', 400);
    }

    // Generate contract code sequentially if new
    let contractCode = payload.code;
    if (!isEditing && !contractCode) {
      const year = new Date(payload.startDate).getFullYear();
      contractCode = 'CON-' + year + '-' + require('crypto').randomBytes(8).toString('hex').toUpperCase();
    }

    // Never substitute another master or coerce invalid IDs.
    const parseNumericId = (value, optional = false) => {
      if (optional && (value === null || value === undefined || value === '')) return null;
      if (!/^[1-9]\d*$/.test(String(value)) || !Number.isSafeInteger(Number(value)))
        contractError('Select a saved master record.', 400);
      return Number(value);
    };
    const resolvedTypeId = parseNumericId(payload.typeId);
    const resolvedTemplateId = parseNumericId(payload.templateId);
    const shiftId = parseNumericId(payload.shiftId);
    const workWeekId = parseNumericId(payload.workWeekId);
    const type = await ContractType.findByPk(resolvedTypeId, { transaction: t });
    const template = await ContractTypeTemplate.findByPk(resolvedTemplateId, { transaction: t });
    const shift = await Shift.findByPk(shiftId, { transaction: t });
    const week = await WorkWeek.findByPk(workWeekId, { transaction: t });
    if (!type?.is_active || !template || Number(template.contract_type_id) !== resolvedTypeId ||
        !shift?.is_active || !week?.is_active || !Array.isArray(week.operational_days) || !week.operational_days.length)
      contractError('Select an active contract type, its saved template, active shift and working week.', 400);

    const policyPayload = isEditing ? payload : {
      ...payload,
      selectedLeaves: payload.selectedLeaves ?? [],
      selectedHolidays: payload.selectedHolidays ?? [],
    };
    const policies = buildContractPolicies(policyPayload,
      payload.selectedLeaves !== undefined ? await LeaveType.findAll({ transaction: t }) : [],
      payload.selectedHolidays !== undefined ? await HolidayOccasion.findAll({ transaction: t }) : []);
    const flatFields = {
      ...policies,
      title: payload.title,
      employee_id: parseNumericId(payload.employeeId),
      group_id: parseNumericId(payload.groupId, true),
      type_id: resolvedTypeId,
      template_id: resolvedTemplateId,
      start_date: payload.startDate,
      end_date: payload.endDate || null,
      status: payload.status || 'active',
      notes: payload.notes || '',
      shift_id: shiftId,
      work_week_id: workWeekId,
      overtime_enabled: payload.allowOvertime !== undefined ? !!payload.allowOvertime : !!payload.overtime?.enabled,
      overtime_type: payload.overtime?.type || '1.5x',
      overtime_calculation: payload.overtime?.rateCalculation || 'fixed_hourly',
      overtime_rate: payload.overtime?.rateValue ? Number(payload.overtime.rateValue) : 0.00,
      current_version: payload.currentVersion ? Number(payload.currentVersion) : 1,
    };

    // Serialize all changes for this employee, for contract updates.
    const employee = await checkStaff(req.hrActor, flatFields.employee_id, t);
    const allContracts = await Contract.findAll({ where: { employee_id: flatFields.employee_id }, transaction: t, lock: t.LOCK.UPDATE });
    let contract = isEditing ? allContracts.find(c => Number(c.id) === Number(payload.id)) : null;
    if (isEditing && !contract) contractError('Contract not found for this employee.', 404);
    const predecessor = !isEditing && payload.previousContractId ? allContracts.find(c => Number(c.id) === Number(payload.previousContractId)) : null;
    if (payload.previousContractId && !predecessor && !isEditing) contractError('Previous contract not found for this employee.', 400);
    if (predecessor && !flatFields.group_id) contractError('Select a contract group covering the revision period.', 400);
    const group = flatFields.group_id ? await ContractGroup.findByPk(flatFields.group_id, { transaction: t, lock: t.LOCK.UPDATE }) : null;
    if (flatFields.group_id && !group) contractError('Contract group not found.', 400);
    if (group && !req.hrActor.owner) await checkStaff(req.hrActor, group.employee_id, t);
    const candidate = { ...flatFields, id: contract?.id };
    const plan = planContractChange({ candidate, previous: contract || predecessor, others: allContracts, group, isEditing });
    if (predecessor) {
      flatFields.previous_contract_id = predecessor.id;
      flatFields.current_version = Number(predecessor.current_version || 1) + 1;
      if (plan.predecessorEnd) await predecessor.update({ original_end_date: predecessor.original_end_date || predecessor.end_date, end_date: plan.predecessorEnd }, { transaction: t });
    }
    const payBasis = payload.payBasis ?? (contract || predecessor ? termsFor(contract || predecessor).payBasis : null) ?? 'monthly';
    const existingSalary = contract ? termsFor(contract).salaryComponents : predecessor ? termsFor(predecessor).salaryComponents : undefined;
    if (contract) await contract.update(flatFields, { transaction: t });
    else {
      flatFields.code = contractCode;
      contract = await Contract.create(flatFields, { transaction: t });
    }


    // Reload contract with full associations
    const reloadedContract = await Contract.findByPk(contract.id, {
      transaction: t,
      include: [
        {
          model: Staff,
          as: 'employee',
          include: [{ model: Role, as: 'role' }],
        },
        { model: ContractGroup, as: 'group' },
        { model: ContractType, as: 'contractType' },
        { model: ContractTypeTemplate, as: 'documentTemplate' },
        { model: Shift, as: 'shift' },
        { model: WorkWeek, as: 'workWeek' },
      ],
    });

    await reloadedContract.update({ terms_snapshot: { ...snapshotTerms(reloadedContract), payBasis, ...(payload.salaryComponents !== undefined ? { salaryComponents: payload.salaryComponents } : existingSalary !== undefined ? { salaryComponents: existingSalary } : {}) } }, { transaction: t });
    await t.commit();
    await syncStaffContractStatus(flatFields.employee_id);
    return res.json(toContractResponse(reloadedContract));
  } catch (err) {
    if (!t.finished) await t.rollback();
    if (err.status) return res.status(err.status).json({ message: err.message });
    console.error(err);
    return res.status(500).json({ message: 'Server error saving contract.' });
  }
};

const remove = async (req, res) => {
  try {
    await sequelize.transaction(async transaction => {
      const existing = await Contract.findByPk(req.params.id, { transaction });
      if (!existing) contractError('Contract not found.', 404);
      await checkStaff(req.hrActor, existing.employee_id, transaction);
      const contract = await Contract.findByPk(existing.id, { transaction, lock: transaction.LOCK.UPDATE });
      if (contract.document_metadata) contractError('A contract with an uploaded document must be preserved and cannot be deleted.');
      if (contract.status === 'active' && contract.start_date <= localToday()) contractError('Started contracts are history and cannot be deleted. Create a revision instead.');
      if (await Contract.findOne({ where: { previous_contract_id: contract.id }, transaction })) contractError('A contract with revisions cannot be deleted.');
      await contract.destroy({ transaction });
    });
    return res.json({ success: true });
  } catch (err) { return res.status(err.status || 500).json({ message: err.status ? err.message : 'Unable to delete contract.' }); }
};

module.exports = {
  getSalaryComponents,
  getAll,
  getOne,
  createOrUpdate,
  remove,
};

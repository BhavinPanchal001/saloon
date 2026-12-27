const Decimal = require('decimal.js');
const { contractForDate, localToday, validDate } = require('./contractTimeline');
const { termsFor } = require('./contractTerms');
const { Fraction, money } = require('./payrollMoney');
const VERSION = 'salary-v6';
const names = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const fail = message => { const error = new Error(message); error.status = 400; throw error; };
const finite = value => { try { if (!['string','number'].includes(typeof value) || !/^\d+(?:\.\d{1,2})?$/.test(String(value))) return false; const n = new Decimal(value); return n.isFinite() && n.gt(0) && n.lte('1000000000'); } catch { return false; } };
const datesInMonth = month => {
  if (typeof month !== 'string' || !/^20\d{2}-(0[1-9]|1[0-2])$/.test(month)) fail('Select a valid month between 2000 and 2099.');
  const [year, m] = month.split('-').map(Number);
  return Array.from({ length: new Date(Date.UTC(year, m, 0)).getUTCDate() }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`);
};
function validatePolicy(policy) {
  if (!policy || !['calendar', 'working'].includes(policy.divisor) || !['status', 'hours'].includes(policy.shortHours) || !['basic', 'gross'].includes(policy.deductionBase) || typeof policy.prorateFixedDeductions !== 'boolean') fail('Choose the salary divisor, attendance method, percentage deduction basis and fixed deduction policy.');
  const multiplier = policy.overtimeMultiplier;
  if (multiplier != null && (!finite(multiplier) || Number(multiplier) < 1 || Number(multiplier) > 10))
    fail('Select an overtime multiplier from 1 to 10 with at most two decimals.');
  return { ...(multiplier != null && { overtimeMultiplier: Number(multiplier) }), divisor: policy.divisor, shortHours: policy.shortHours, deductionBase: policy.deductionBase, prorateFixedDeductions: policy.prorateFixedDeductions };
}
function workday(contract, date) {
  const days = termsFor(contract).workWeek?.operational_days;
  if (!Array.isArray(days) || !days.length || days.some(d => !names.includes(d))) return null;
  const holiday = (contract.holiday_configuration || []).find(h => h.startDate <= date && (h.endDate || h.startDate) >= date);
  return { working: days.includes(names[new Date(`${date}T00:00:00Z`).getUTCDay()]) && !holiday, holiday: holiday?.name || null, weeklyOff: !days.includes(names[new Date(`${date}T00:00:00Z`).getUTCDay()]) };
}
const malaysiaDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kuala_Lumpur' });
function workedMillis(record) {
  if (!record?.check_in?.timestamp || !record?.check_out?.timestamp) return null;
  const start = Date.parse(record.check_in.timestamp), end = Date.parse(record.check_out.timestamp);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start || end - start > 48 * 3600000) return null;
  if (record.date && malaysiaDate.format(start) !== record.date) return null;
  let previousEnd = start, breaks = 0;
  if (record.breaks != null && !Array.isArray(record.breaks)) return null;
  for (const item of [...(record.breaks || [])].sort((a, b) => Date.parse(a?.in) - Date.parse(b?.in))) {
    const a = Date.parse(item?.in), b = Date.parse(item?.out);
    if (!Number.isFinite(a) || !Number.isFinite(b) || a < start || b > end || a < previousEnd || b <= a) return null;
    breaks += b - a; previousEnd = b;
  }
  return end - start - breaks || null;
}
function workedMinutes(record) {
  const ms = workedMillis(record);
  return ms === null ? null : ms / 60000;
}
function hoursFactor(ms, scheduled) {
  if (ms === null || !scheduled) return 0;
  const duration = scheduled * 60000;
  return new Fraction(Math.min(ms, duration), duration);
}
function shiftMinutes(shift) {
  const parse = value => typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(value) ? Number(value.slice(0, 2)) * 60 + Number(value.slice(3, 5)) : NaN;
  let span = parse(shift?.end_time) - parse(shift?.start_time);
  if (span < 0) span += 1440;
  const rest = Number(shift?.break_duration ?? 0);
  return Number.isSafeInteger(rest) && rest >= 0 && rest < span ? span - rest : 0;
}
// Only time beyond both the end of the shift and the required worked hours qualifies.
function overtimeMillis(record, shift, worked, scheduled) {
  const anchor = Date.parse(record.date + 'T00:00:00+08:00');
  const minutes = value => Number(value.slice(0,2)) * 60 + Number(value.slice(3,5));
  const start = minutes(shift.start_time), end = minutes(shift.end_time);
  const cutoff = anchor + (end + (end < start ? 1440 : 0)) * 60000;
  let extra = Date.parse(record.check_out.timestamp) - Math.max(cutoff, Date.parse(record.check_in.timestamp));
  for (const rest of record.breaks || []) extra -= Math.max(0, Date.parse(rest.out) - Math.max(cutoff, Date.parse(rest.in)));
  return Math.max(0, Math.min(extra, worked - scheduled * 60000));
}
function calculateSalary({ month, recoveries = [], commissions = [], commissionIssues = [], staff, contracts, attendance = [], boundaryPunches = [], leaves = [], serviceRevenue = 0, creditIssues = [], policy: rawPolicy, adjustments = [], today = localToday() }) {
  const dates = datesInMonth(month), policy = validatePolicy(rawPolicy), issues = [], warnings = [];
  const addIssue = value => { if (!issues.includes(value)) issues.push(value); };
  const addWarning = value => { if (!warnings.includes(value)) warnings.push(value); };
  const ledger = [], segments = new Map(), earnings = new Map(), deductions = new Map();
  if (!Array.isArray(adjustments) || adjustments.length > 30) fail('Use at most 30 adjustment lines.');
  for (const item of adjustments) if (!item || !['earning', 'deduction'].includes(item.type) || typeof item.name !== 'string' || !item.name.trim() || item.name.length > 150 || typeof item.reason !== 'string' || !item.reason.trim() || item.reason.length > 1000 || !finite(item.amount) || new Decimal(item.amount).decimalPlaces() > 2) fail('Each adjustment needs a type, name, positive amount with at most two decimals and a reason.');
  const paidContracts = new Set();
  let overtime = new Fraction(), extraMillis = 0;
  let loss = new Fraction(), payableUnits = new Fraction(), totalWorked = 0, previousExit = 0;
  for (const date of dates) {
    let contract;
    try { contract = contractForDate(contracts, date); } catch { addIssue(`Overlapping contracts on ${date}.`); }
    if (staff.joining_date && date < staff.joining_date) contract = null;
    if (!contract && (attendance.some(r => r.date === date && (r.check_in || r.check_out || ['present','half_day','paid_leave'].includes(r.status))) ||
        leaves.some(l => ['approved','pending'].includes(l.status) && l.start_date <= date && l.end_date >= date))) {
      addIssue(`Activity outside employment or contract coverage on ${date}.`);
    }
    if (!contract) { ledger.push({ date, status: 'no_contract', factor: 0, contractId: null, workedMinutes: 0, scheduledMinutes: 0, earnings: '0.00', loss: '0.00' }); continue; }
    const terms = termsFor(contract), schedule = workday(contract, date), scheduled = shiftMinutes(terms.shift);
    if (!schedule || !Number.isFinite(scheduled) || scheduled <= 0) addIssue(`Contract ${contract.code}: missing or invalid shift/work week.`);
    if (!segments.has(contract.id)) segments.set(contract.id, { contractId: contract.id, code: contract.code, version: contract.current_version || 1, from: date, to: date, days: 0, scheduledMinutes: scheduled || 0, snapshot: terms, divisor: policy.divisor === 'calendar' ? dates.length : dates.filter(d => workday(contract, d)?.working).length });
    const segment = segments.get(contract.id); segment.to = date; segment.days++;
    if (!segment.divisor) addIssue(`Contract ${contract.code}: the salary divisor is zero.`);
    const records = attendance.filter(r => r.date === date);
    if (records.length > 1) addIssue(`Duplicate attendance on ${date}.`);
    const payBasis = terms.payBasis || 'monthly';
    if (!['monthly','daily','hourly'].includes(payBasis)) addIssue('Invalid contract pay basis.');
    const record = records[0], matches = [];
    let ms = workedMillis(record);
    if (ms !== null) {
      const startMs = Date.parse(record.check_in.timestamp);
      const endMs = Date.parse(record.check_out.timestamp);
      // Keep the earlier shift once. Exclude a conflicting later shift until corrected.
      const earlier = startMs < previousExit || boundaryPunches.some(p => p.start <= startMs && startMs < p.end);
      if (earlier || boundaryPunches.some(p => p.start < endMs && startMs < p.end)) {
        addIssue(`Overlapping attendance on ${date}.`);
        if (earlier) ms = null;
      }
      previousExit = Math.max(previousExit, Date.parse(record.check_out.timestamp));
    }
    const minutes = ms === null ? null : ms / 60000;
    if (record?.invalidBreaks) addIssue(`Corrupt break data on ${date}.`);
    for (const leave of leaves) {
      if (!['approved', 'pending'].includes(leave.status)) continue;
      let workingDates; try { workingDates = typeof leave.dates === 'string' ? JSON.parse(leave.dates) : leave.dates; } catch { workingDates = null; }
      if (!Array.isArray(workingDates) || !workingDates.length || new Set(workingDates).size !== workingDates.length ||
          workingDates.some(d => !validDate(d) || d < leave.start_date || d > leave.end_date) ||
          (leave.days != null && Number(leave.days) !== workingDates.length * (leave.duration === 'half' ? 0.5 : 1))) { addIssue(`Leave request ${leave.id}: invalid working dates.`); continue; }
      if (workingDates.includes(date) && ['approved', 'pending'].includes(leave.status)) matches.push(leave);
    }
    if (matches.some(l => l.status === 'pending')) addIssue(`Pending leave on ${date}; resolve before finalizing.`);
    const approved = matches.filter(l => l.status === 'approved');
    if (approved.length > 1) addIssue(`Overlapping approved leave on ${date}.`);
    let status = record?.status || 'not_marked', factor = 0, leaveName = null;
    const off = schedule && !schedule.working;
    if (off && approved.length) addIssue(`Approved leave includes a non-working date on ${date}.`);
    if (off && (record?.check_in || record?.check_out) && ms === null) addIssue(`Invalid off-day punches on ${date}.`);
    if (off) { status = schedule.holiday ? 'holiday' : 'weekly_off'; factor = 1; if (record?.check_in) addWarning(`Work on an off day (${date}) is shown in hours but has no automatic premium.`); }
    else if (approved.length) {
      const leave = approved[0], allocation = (contract.leave_configuration || []).find(a => Number(a.id) === Number(leave.leave_type_id));
      leaveName = allocation?.name || 'Leave';
      if (Number(leave.contract_id) !== Number(contract.id) || !allocation || typeof allocation.isPaid !== 'boolean') addIssue(`Leave on ${date} does not match its contract allocation.`);
      if (leave.duration !== 'full' && (leave.duration !== 'half' || allocation?.isPaid)) addIssue(`Review unsupported leave on ${date}.`);
      status = allocation?.isPaid ? 'paid_leave' : 'unpaid_leave'; factor = allocation?.isPaid ? 1 : 0;
      if (leave.duration === 'half' && allocation?.isPaid === false) {
        status = 'half_day';
        factor = 0.5;
        if (record?.status !== 'half_day') addIssue(`Half-day leave conflicts with attendance on ${date}.`);
        if (ms === null) addIssue(`Missing or invalid punches for the worked portion on ${date}.`);
      } else {
        const expected = allocation?.isPaid ? 'paid_leave' : 'absent';
        if (record?.status !== expected || record?.check_in || record?.check_out) addIssue(`Approved leave and attendance conflict on ${date}.`);
      }
    } else if (status === 'present' || status === 'half_day') {
      factor = policy.shortHours === 'status' && payBasis !== 'hourly' ? (status === 'half_day' ? 0.5 : 1) : hoursFactor(ms, scheduled);
      if (minutes === null) addIssue(`Missing or invalid check-in, check-out or breaks on ${date}.`);
    } else if (status === 'paid_leave') { factor = 0; addIssue(`Paid-leave attendance on ${date} has no approved request.`); }
    else if (status === 'absent') {
      if (record.check_in || record.check_out) addIssue(`Absence conflicts with punches on ${date}.`);
      factor = 0;
    }
    else { addIssue(`Unmarked or inconsistent working-day attendance on ${date}.`); factor = 0; }
    if (record?.check_in?.sample_data || record?.check_out?.sample_data || matches.some(l => String(l.reason).startsWith('[SAMPLE DATA]'))) addIssue('Sample attendance/leave is present; calculations are for testing and cannot be finalized.');
    if (date > today && schedule?.working) addIssue('The period contains future working days.');
    if (minutes !== null) totalWorked += minutes;
    const monthlyUnit = policy.divisor === 'calendar' || !off ? new Fraction(1).div(segment.divisor || 1) : new Fraction(0);
    const unit = payBasis === 'monthly' ? monthlyUnit : off ? new Fraction(0)
      : payBasis === 'daily' ? new Fraction(1) : new Fraction(scheduled || 0).div(60);
    if (!off || policy.divisor === 'calendar') payableUnits = payableUnits.add(factor);
    if (unit.mul(factor).compare(0) > 0) paidContracts.add(contract.id);
    const components = terms.salaryComponents;
    if (!Array.isArray(components) || !components.length) addIssue(`Contract ${contract.code}: no historical salary components saved.`);
    const valid = Array.isArray(components) ? components.filter(c => {
      if (!c || !['earning', 'deduction'].includes(c.type) || !['fixed', 'percentage'].includes(c.calculationType) || !finite(c.amount)) { addIssue(`Contract ${contract.code}: invalid salary component.`); return false; }
      return true;
    }) : [];
    const basicComponents = valid.filter(c => c.type === 'earning' && String(c.code).toUpperCase() === 'BASIC' && c.calculationType === 'fixed');
    if (basicComponents.length !== 1) addIssue(`Contract ${contract.code}: exactly one fixed BASIC earning is required.`);
    if (new Set(valid.map(c => String(c.id || c.code || c.name).toLowerCase())).size !== valid.length) addIssue(`Contract ${contract.code}: duplicate salary components.`);
    const basic = new Fraction(String(basicComponents[0]?.amount || 0));
    let dayGross = new Fraction(0);
    for (const c of valid.filter(c => c.type === 'earning')) {
      const rate = c.calculationType === 'fixed' ? new Fraction(String(c.amount)) : basic.mul(String(c.amount)).div(100);
      const value = rate.mul(unit); dayGross = dayGross.add(value);
      const key = `${contract.id}:${c.id || c.code || c.name}`;
      if (!earnings.has(key)) earnings.set(key, { contractId: contract.id, name: c.name, contractCode: contract.code, basis: c.calculationType === 'fixed' ? `${payBasis} RM ${money(c.amount)} on scheduled days` : `${c.amount}% of ${payBasis} BASIC ${money(basic)}; ${policy.divisor}-day proration`, amount: new Fraction(0) });
      earnings.get(key).amount = earnings.get(key).amount.add(value);
    }
    const dayLoss = dayGross.mul(new Fraction(1).sub(factor));
    loss = loss.add(dayLoss);
    for (const c of valid.filter(c => c.type === 'deduction')) {
      let value;
      if (c.calculationType === 'percentage') value = (policy.deductionBase === 'basic' ? basic.mul(unit).mul(factor) : dayGross.sub(dayLoss)).mul(String(c.amount)).div(100);
      else if (policy.prorateFixedDeductions) value = new Fraction(String(c.amount)).mul(monthlyUnit);
      else value = new Fraction(String(c.amount)).div(dates.length); // allocate monthly fixed deduction once across active calendar dates
      const key = `${contract.id}:${c.id || c.code || c.name}`;
      if (!deductions.has(key)) deductions.set(key, { name: c.name, contractCode: contract.code, basis: c.calculationType === 'percentage' ? `${c.amount}% of attendance-adjusted ${policy.deductionBase.toUpperCase()}` : `Monthly ${money(c.amount)}; ${policy.prorateFixedDeductions ? policy.divisor + '-day' : 'calendar-day'} proration`, amount: new Fraction(0) });
      deductions.get(key).amount = deductions.get(key).amount.add(value);
    }
    let extra = 0;
    if (contract.overtime_enabled) {
      if (!policy.overtimeMultiplier) addIssue('Set the overtime multiplier in Salary Settings.');
      else if (!off && ms && scheduled && status === 'present' && !approved.length) {
        extra = overtimeMillis(record, terms.shift, ms, scheduled);
        overtime = overtime.add(basic.mul(unit).mul(extra).div(scheduled * 60000).mul(String(policy.overtimeMultiplier)));
        extraMillis += extra;
      }
    }
    ledger.push({ overtimeMinutes: extra / 60000, date, status, attendanceId: record?.id || null, contractId: contract.id, contractCode: contract.code, leaveName, leaveRequestIds: matches.map(l => l.id), factor: Number(new Fraction(factor).round(4)), workedMinutes: minutes || 0, scheduledMinutes: off ? 0 : scheduled || 0, earnings: money(dayGross), loss: money(dayLoss) });
  }
  if (!segments.size) addIssue('No effective contract found for this period.');
  const covered = ledger.filter(day => day.contractId);
  if (covered.length && ledger.some(day => !day.contractId && day.date > covered[0].date && day.date < covered.at(-1).date)) addIssue('There is a contract gap inside the covered period.');
  addWarning('Tax and other deductions use contract amounts and the selected percentage basis; no statutory tax engine is applied.');
  if (recoveries.length || commissions.length) addWarning('Check manual adjustments for duplicate commissions or advance repayments.');
  const earningLines = [...earnings.values()].map(({ contractId, ...line }) => {
    const amount = money(line.amount);
    // Entirely unpaid segments must reverse their posted earnings exactly.
    // Keep aggregated rounding for partially paid attendance loss.
    if (!paidContracts.has(contractId)) loss = loss.sub(line.amount).add(amount);
    return { ...line, amount };
  });
  const deductionLines = [...deductions.values()].map(l => ({ ...l, amount: money(l.amount) }));
  if (loss.compare(0) > 0) deductionLines.push({ name: 'Attendance / unpaid-time deduction', basis: policy.shortHours === 'hours' ? 'Daily contract earnings × unpaid scheduled-time fraction' : 'Daily contract earnings × unpaid day fraction', amount: money(loss) });
  for (const a of adjustments) (a.type === 'earning' ? earningLines : deductionLines).push({ name: a.name.trim(), basis: a.reason.trim(), amount: money(a.amount), adjustment: true });
  const bonusEnabled = Boolean(staff.service_bonus_enabled);
  if (bonusEnabled) creditIssues.forEach(addIssue);
  if (bonusEnabled && (!['salary','services'].includes(staff.service_bonus_basis) || Number(staff.service_bonus_percent) > 100 ||
      Number(staff.service_bonus_percent) < 0 || Number(staff.service_bonus_target) < 0)) addIssue('Review invalid service bonus settings.');
  const bonusTarget = new Decimal(staff.service_bonus_target || 0);
  const bonusPercent = new Decimal(staff.service_bonus_percent || 0);
  const creditedServices = new Decimal(serviceRevenue || 0);
  const qualified = bonusEnabled && creditedServices.gte(bonusTarget);
  const bonusBasis = staff.service_bonus_basis === 'salary' ? earningLines.filter(line => !line.adjustment).reduce((n, line) => n.plus(line.amount), new Decimal(0)) : creditedServices;
  const bonusAmount = qualified ? bonusBasis.mul(bonusPercent).div(100) : new Decimal(0);
  if (bonusEnabled && bonusAmount.gt(0)) earningLines.push({ name: 'Service target bonus', basis: `${money(creditedServices)} credited services reached ${money(bonusTarget)} target; ${bonusPercent}% of ${staff.service_bonus_basis === 'salary' ? 'monthly gross salary' : 'credited service revenue'}`, amount: money(bonusAmount), bonus: true });
  if (extraMillis) earningLines.push({ name: 'Overtime', basis: (extraMillis / 3600000).toFixed(2) + ' h × hourly BASIC × ' + policy.overtimeMultiplier, amount: money(overtime) });
  commissionIssues.forEach(addIssue);
  if (commissions.length) {
    const commission = commissions.reduce((sum, i) => sum.plus(i.amount), new Decimal(0));
    earningLines.push({name:'Service commission', basis: commissions.length + ' assigned service lines', amount: money(commission)});
    if (bonusEnabled) addWarning('Service commissions and the existing service target bonus are separate. Review both before approval.');
  }
  for (const item of recoveries) deductionLines.push({ name: 'Advance #' + item.advanceId,
    advanceId: item.advanceId, basis: 'Installment ' + item.installment + ' of ' + item.installments, amount: money(item.amount) });
  const sum = lines => lines.reduce((n, line) => n.plus(line.amount), new Decimal(0));
  const totalEarnings = sum(earningLines), totalDeductions = sum(deductionLines), net = totalEarnings.minus(totalDeductions);
  if (net.lt(0)) addIssue('Deductions exceed earnings; resolve the negative net amount.');
  const counts = ledger.reduce((out, day) => { out[day.status] = (out[day.status] || 0) + 1; return out; }, {});
  return { version: VERSION, currency: 'MYR', commissions, month, employee: { id: staff.id, name: `${staff.first_name} ${staff.last_name}`.trim(), code: staff.employee_code || String(staff.id), outletId: staff.assigned_outlet_id }, policy, adjustments, serviceBonus: { enabled: bonusEnabled, target: money(bonusTarget), percent: money(bonusPercent), basis: staff.service_bonus_basis || 'services', creditedServices: money(creditedServices), qualified, amount: money(bonusAmount) }, segments: [...segments.values()], ledger, earnings: earningLines, deductions: deductionLines, totals: { earnings: money(totalEarnings), deductions: money(totalDeductions), net: money(net) }, summary: { overtimeHours: Number((extraMillis / 3600000).toFixed(2)), calendarDays: dates.length, coveredDays: ledger.filter(d => d.contractId).length, counts, payableUnits: Number(payableUnits.round(4)), workedHours: Number(new Decimal(totalWorked).div(60).toDecimalPlaces(2)), scheduledHours: Number(new Decimal(ledger.reduce((n, d) => n + d.scheduledMinutes, 0)).div(60).toDecimalPlaces(2)) }, issues, warnings };
}
module.exports = { calculateSalary, validatePolicy, datesInMonth, workedMinutes, VERSION };

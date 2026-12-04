// Clearly labelled test records; refuse to overwrite existing payroll inputs.
const { sequelize, Staff, Admin, Contract, Shift, WorkWeek, Attendance, LeaveRequest, LeaveType, SalaryCalculation } = require('../backend/src/models');
const { Op, Transaction } = require('../backend/node_modules/sequelize');
const { contractForDate } = require('../backend/src/services/contractTimeline');
const { termsFor } = require('../backend/src/services/contractTerms');
const { calculateLeave } = require('../backend/src/services/leaveValidation');
const days = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
(async () => {
 await sequelize.authenticate();
 await sequelize.transaction({ isolationLevel: Transaction.ISOLATION_LEVELS.SERIALIZABLE }, async transaction => {
  const staff = await Staff.findByPk(2, { transaction, lock: transaction.LOCK.UPDATE });
  if (!staff || staff.first_name !== 'Manisha' || staff.last_name !== 'sa' || staff.employee_code !== 'W-102') throw Error('Employee identity does not match.');
  const admin = await Admin.findOne({ where: { email: 'admin@glowy.com', is_active: true }, transaction });
  if (!admin) throw Error('Administrator account not found.');
  const between = { [Op.between]: ['2026-11-01','2026-11-30'] };
  if (await Attendance.count({ where: { staff_id: staff.id, date: between }, transaction }) || await LeaveRequest.count({ where: { staff_id: staff.id, start_date: { [Op.lte]: '2026-11-30' }, end_date: { [Op.gte]: '2026-11-01' } }, transaction }) || await SalaryCalculation.count({ where: { staff_id: staff.id, month_key: '2026-11', status: 'finalized' }, transaction })) throw Error('November has existing attendance, leave or finalized payroll. Nothing was changed.');
  const contracts = await Contract.findAll({ where: { employee_id: staff.id }, include: [{ model: Shift, as: 'shift' }, { model: WorkWeek, as: 'workWeek' }], transaction });
  const type = await LeaveType.findByPk(1, { transaction });
  const leaveDate = '2026-11-10';
  const leave = calculateLeave({ contracts, leaveType: type, startDate: leaveDate, endDate: leaveDate, duration: 'full', checkNotice: false });
  if (!leave.allocation.isPaid || type.needed_document) throw Error('Paid leave allocation is unsuitable.');
  const counts = {present:0, half_day:0, absent:0, paid_leave:0, weekly_off:0};
  for (let day = 1; day <= 30; day++) {
   const date = '2026-11-' + String(day).padStart(2,'0');
   const contract = contractForDate(contracts,date), terms = contract && termsFor(contract);
   if (!contract || contract.id !== 1018 || terms.shift?.start_time !== '09:00' || terms.shift?.end_time !== '21:00' || Number(terms.shift?.break_duration) !== 90 || !terms.workWeek?.operational_days?.length || (contract.holiday_configuration || []).some(h => h.startDate <= date && (h.endDate || h.startDate) >= date)) throw Error('Unexpected contract schedule or holiday on ' + date);
   const working = terms.workWeek.operational_days.includes(days[new Date(date + 'T00:00:00Z').getUTCDay()]);
   const status = !working ? 'weekly_off' : date === leaveDate ? 'paid_leave' : date === '2026-11-17' ? 'absent' : ['2026-11-12','2026-11-24'].includes(date) ? 'half_day' : 'present';
   const overtime = date === '2026-11-19';
   const checkout = status === 'half_day' ? '15:45:00' : overtime ? '23:00:00' : '21:00:00';
   const data = {staff_id:staff.id,date,status,breaks:[]};
   if (['present','half_day'].includes(status)) {
    data.check_in = { sample_data:true, timestamp:date+'T09:00:00+05:30', shiftName:terms.shift.name, shiftStartTime:'09:00', isLate:false, lateMinutes:0 };
    data.check_out = { sample_data:true, timestamp:date+'T'+checkout+'+05:30', shiftEndTime:'21:00', isEarlyCheckout:status === 'half_day', earlyMinutes:status === 'half_day' ? 315 : 0 };
    data.breaks = [{in:date+'T13:00:00+05:30',out:date+'T14:30:00+05:30',sample_data:true}];
   }
   await Attendance.create(data,{transaction}); counts[status]++;
  }
  await LeaveRequest.create({staff_id:staff.id,contract_id:leave.contract.id,leave_type_id:type.id,start_date:leaveDate,end_date:leaveDate,duration:'full',days:1,dates:JSON.stringify([leaveDate]),reason:'[SAMPLE DATA] Simulated annual leave for payroll testing.',status:'approved',created_by:admin.id,reviewed_by:admin.id,reviewed_at:new Date(),review_note:'[SAMPLE DATA] Simulated approval for testing.'},{transaction});
  console.log(JSON.stringify({employee:'Manisha sa',month:'2026-11',counts,paidLeave:leaveDate,absence:'2026-11-17',halfDays:['2026-11-12','2026-11-24'],sampleExtraHours:'2026-11-19: 21:00 to 23:00'},null,2));
 });
})().catch(e=>{console.error(e.message);process.exitCode=1}).finally(()=>sequelize.close());

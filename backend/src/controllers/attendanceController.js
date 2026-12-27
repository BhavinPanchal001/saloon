const { sequelize, LeaveRequest, Staff, Attendance, Role, Contract, Outlet, Shift, WorkWeek } = require('../models');
const { Op, Transaction } = require('sequelize');
const { staffScope, checkOutlet } = require('../services/hrAccess');

const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

// Helper to format timestamp to HH:MM format
const formatTime = (isoString) => {
  if (!isoString) return '';
  const d = new Date(isoString);
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: true });
};

// Helper to find the active contract for a staff member on a specific date
const { contractForDate, localToday, validDate, error } = require('../services/contractTimeline');
const { termsFor } = require('../services/contractTerms');
const getActiveContractForDate = (staff, dateStr) => contractForDate(staff?.contracts || [], dateStr || localToday());

// Helper to extract full contract details, shift, work week and working day status
const getStaffContractDetails = (staff, dateStr) => {
  const activeContract = staff.joining_date > dateStr ? null : getActiveContractForDate(staff, dateStr);
  if (!activeContract) {
    return {
      hasActiveContract: false,
      activeContract: null,
      shift: null,
      workWeek: null,
      isWorkingDay: false,
      isWeeklyOff: false,
      contractStatus: staff && staff.contracts && staff.contracts.length > 0 ? staff.contracts[0].status : 'no_contract',
    };
  }

  const shift = termsFor(activeContract).shift;
  const workWeek = termsFor(activeContract).workWeek;

  // Determine if dateStr is scheduled working day or weekly off
  let isWorkingDay = true;
  if (dateStr) {
    const dayOfWeek = dayNames[new Date(dateStr).getUTCDay()];
    if (workWeek && Array.isArray(workWeek.operational_days) && workWeek.operational_days.length > 0) {
      isWorkingDay = workWeek.operational_days.includes(dayOfWeek);
    } else {
      isWorkingDay = ![0, 6].includes(new Date(dateStr).getUTCDay());
    }
  }

  const isHoliday = !!activeContract.holiday_configuration?.some(h => h.startDate <= dateStr && (h.endDate || h.startDate) >= dateStr);
  return {
    hasActiveContract: true,
    activeContract,
    shift,
    workWeek,
    isWorkingDay: isWorkingDay && !isHoliday,
    isHoliday,
    isWeeklyOff: !isWorkingDay && !isHoliday,
    contractStatus: 'active',
  };
};

// Helper to check active contract in database for staff
const checkStaffContract = async (staffId, dateStr, transaction) => {
  const staff = await Staff.findByPk(staffId, { transaction,
    include: [
      {
        model: Contract,
        as: 'contracts',
        include: [
          { model: Shift, as: 'shift' },
          { model: WorkWeek, as: 'workWeek' }
        ]
      }
    ]
  });
  if (!staff) return { hasActiveContract: false, activeContract: null };
  return getStaffContractDetails(staff, dateStr);
};

const { assertSalaryPeriodOpen } = require('../services/salaryPeriodLock');
function shiftDelta(date, timestamp, shift, checkout) {
  const time = checkout ? shift?.end_time : shift?.start_time;
  if (!time) return 0;
  const overnight = checkout && shift.end_time < shift.start_time;
  const target = Date.parse(`${date}T${time.slice(0, 5)}:00+08:00`) + (overnight ? 86400000 : 0);
  return Math.floor((Date.parse(timestamp) - target) / 60000);
}

module.exports = {
  async fetchAttendance(req, res) {
    try {
      const dateStr = req.query.date || localToday();
      const outletId = req.query.outletId;
      const activeOnly = req.query.activeContractOnly === 'true';

      const staffQuery = staffScope(req.hrActor, outletId);

      const staffList = await Staff.findAll({
        where: staffQuery,
        include: [
          { model: Role, as: 'role' },
          {
            model: Contract,
            as: 'contracts',
            include: [
              { model: Shift, as: 'shift' },
              { model: WorkWeek, as: 'workWeek' }
            ]
          },
          { model: Outlet, as: 'outlet' }
        ],
        order: [['first_name', 'ASC']]
      });

      const staffIds = staffList.map(s => s.id);

      const attendanceRecords = await Attendance.findAll({
        where: {
          date: dateStr,
          staff_id: { [Op.in]: staffIds }
        }
      });

      let response = staffList.map(staff => {
        const record = attendanceRecords.find(r => r.staff_id === staff.id);
        const name = staff.name || `${staff.first_name} ${staff.last_name}`;
        const contractDetails = getStaffContractDetails(staff, dateStr);
        const { hasActiveContract, activeContract, shift, workWeek, isWorkingDay, isWeeklyOff } = contractDetails;

        // Default status: if not marked in DB, and has active contract on weekly off, default is weekly_off
        const attendanceStatus = record ? record.status : (hasActiveContract && isWeeklyOff ? 'weekly_off' : 'not_marked');

        return {
          id: staff.id.toString(),
          name,
          first_name: staff.first_name,
          last_name: staff.last_name,
          role: staff.role?.name || 'Staff',
          assignedOutletId: staff.assigned_outlet_id ? `outlet_${staff.assigned_outlet_id}` : null,
          assignedOutletName: staff.outlet ? staff.outlet.name : undefined,
          attendanceStatus,
          checkIn: record?.check_in || null,
          checkOut: record?.check_out || null,
          breaks: record?.breaks || [],
          hasActiveContract,
          contractStatus: contractDetails.contractStatus,
          contractCode: activeContract?.code || null,
          contractTitle: activeContract?.title || null,
          shiftName: shift ? shift.name : null,
          shiftStartTime: shift ? shift.start_time : null,
          shiftEndTime: shift ? shift.end_time : null,
          gracePeriod: shift ? shift.grace_period : 15,
          breakDuration: shift ? shift.break_duration : 60,
          workWeekName: workWeek ? workWeek.name : null,
          operationalDays: workWeek ? workWeek.operational_days : [],
          isWorkingDay,
          isHoliday: !!contractDetails.isHoliday,
          isWeeklyOff,
        };
      });

      if (activeOnly) {
        response = response.filter(s => s.hasActiveContract);
      }

      return res.json(response);
    } catch (err) {
      if (err.status) return res.status(err.status).json({ message: err.message });
      console.error('Error fetching attendance:', err);
      return res.status(500).json({ message: 'Internal Server Error' });
    }
  },

  async fetchAttendanceSummary(req, res) {
    try {
      const year = parseInt(req.query.year) || new Date().getFullYear();
      const month = parseInt(req.query.month) || (new Date().getMonth() + 1); // 1-12
      const outletId = req.query.outletId;

      const startDate = `${year}-${String(month).padStart(2, '0')}-01`;
      const lastDay = new Date(year, month, 0).getDate();
      const endDate = `${year}-${String(month).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
      const todayDateStr = localToday();

      // Fetch staff with contracts, shifts, and work weeks
      const staffQuery = staffScope(req.hrActor, outletId);

      const staffList = await Staff.findAll({
        where: staffQuery,
        include: [
          { model: Role, as: 'role' },
          {
            model: Contract,
            as: 'contracts',
            include: [
              { model: Shift, as: 'shift' },
              { model: WorkWeek, as: 'workWeek' }
            ]
          }
        ],
      });

      const staffIds = staffList.map(s => s.id);

      // Fetch all attendance records for the month
      const records = await Attendance.findAll({
        where: {
          date: {
            [Op.between]: [startDate, endDate]
          },
          staff_id: {
            [Op.in]: staffIds
          }
        }
      });

      // Prepare day-by-day counts dictionary
      const monthlyData = {};

      const stripBreaks = (b) => {
        if (!b) return null;
        const { photo, outPhoto, ...rest } = b;
        return rest;
      };
      const stripPhoto = (obj) => {
        if (!obj) return null;
        const { photo, ...rest } = obj;
        return rest;
      };

      for (let day = 1; day <= lastDay; day++) {
        const dateStr = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
        const isWeekend = [0, 6].includes(new Date(year, month - 1, day).getDay());
        const isPastOrToday = dateStr <= todayDateStr;

        const dayRecords = records.filter(r => r.date === dateStr);

        const presentEmployees = [];
        const absentEmployees = [];
        const halfDayEmployees = [];
        const paidLeaveEmployees = [];
        const weeklyOffEmployees = [];

        staffList.forEach(staff => {
          const contractDetails = getStaffContractDetails(staff, dateStr);

          // If staff does NOT have an active contract on this date, skip from attendance tracking
          if (!contractDetails.hasActiveContract) {
            return;
          }

          const rec = dayRecords.find(r => r.staff_id === staff.id);
          const name = staff.name || `${staff.first_name} ${staff.last_name}`;

          const checkIn = rec?.check_in ? stripPhoto(rec.check_in) : null;
          const checkOut = rec?.check_out ? stripPhoto(rec.check_out) : null;
          const breaks = rec?.breaks ? rec.breaks.map(stripBreaks) : [];

          const staffObj = {
            id: staff.id.toString(),
            name,
            role: staff.role?.name || 'Staff',
            shiftName: contractDetails.shift?.name || '',
            shiftStartTime: contractDetails.shift?.start_time || null,
            shiftEndTime: contractDetails.shift?.end_time || null,
            isWeeklyOff: contractDetails.isWeeklyOff,
            checkIn,
            checkOut,
            breaks,
          };

          if (rec) {
            if (rec.status === 'present') presentEmployees.push(staffObj);
            else if (rec.status === 'half_day') halfDayEmployees.push(staffObj);
            else if (rec.status === 'paid_leave') paidLeaveEmployees.push(staffObj);
            else if (rec.status === 'weekly_off') weeklyOffEmployees.push(staffObj);
            else if (rec.status === 'absent') absentEmployees.push(staffObj);
          } else {
            // According to contract:
            if (contractDetails.isWeeklyOff) {
              weeklyOffEmployees.push(staffObj);
            } else if (isPastOrToday && !contractDetails.isHoliday) {
              // Working day on contract and past date without record -> absent
              absentEmployees.push(staffObj);
            }
          }
        });

        monthlyData[dateStr] = {
          present: presentEmployees.length,
          absent: absentEmployees.length,
          halfDay: halfDayEmployees.length,
          paidLeave: paidLeaveEmployees.length,
          weeklyOff: weeklyOffEmployees.length,
          presentEmployees,
          absentEmployees,
          halfDayEmployees,
          paidLeaveEmployees,
          weeklyOffEmployees,
          isWeekend,
          isHoliday: false,
        };
      }

      return res.json(monthlyData);
    } catch (err) {
      if (err.status) return res.status(err.status).json({ message: err.message });
      console.error('Error fetching attendance summary:', err);
      return res.status(500).json({ message: 'Internal Server Error' });
    }
  },

  writeAttendance(action) {
    return async (req, res) => {
      try {
        const { staffId, date, status, photoData } = req.body || {};
        if (!validDate(date) || !Number.isSafeInteger(Number(staffId)) || Number(staffId) <= 0) error('Invalid employee or date.', 400);
        const result = await sequelize.transaction({ isolationLevel: Transaction.ISOLATION_LEVELS.SERIALIZABLE }, async transaction => {
          const employee = await Staff.findByPk(staffId, { transaction, lock: transaction.LOCK.UPDATE });
          if (employee) checkOutlet(req.hrActor, employee.assigned_outlet_id);
          if (!employee || date < employee.joining_date) error('Employee has not joined on this date.', 400);
          await assertSalaryPeriodOpen(staffId, [date], transaction);
          const { hasActiveContract, shift } = await checkStaffContract(staffId, date, transaction);
          if (!hasActiveContract) error('Attendance requires an active contract.', 400);
          const approved = await LeaveRequest.findAll({ where: { staff_id: staffId, start_date: { [Op.lte]: date },
            end_date: { [Op.gte]: date }, status: 'approved', duration: 'full' }, transaction });
          if (approved.some(r => JSON.parse(r.dates).includes(date))) error('Reconcile approved leave before changing attendance.');
          const where = { staff_id: staffId, date };
          const record = await Attendance.findOne({ where, transaction, lock: transaction.LOCK.UPDATE }) ||
            Attendance.build({ ...where, breaks: [] });
          const response = { success: true, record };
          if (action === 'mark') {
            if (!Attendance.rawAttributes.status.values.includes(status)) error('Invalid attendance status.', 400);
            if ((record.check_in || record.check_out) && !['present','half_day'].includes(status)) error('Status conflicts with existing punches.');
            record.status = status;
          } else {
            const timestamp = new Date().toISOString();
            response.timestamp = timestamp;
            const photo = photoData || null;
            const breaks = record.breaks || [];
            const onBreak = breaks.length && !breaks.at(-1).out;
            if (record.check_out) error('Attendance already closed.');
            if (action === 'check-in') {
              if (record.check_in) error('Already checked in.');
              if (date !== localToday()) error('Check in on the current business date.', 400);
              const prior = await Attendance.findAll({
                attributes: ['date', 'check_in', 'check_out'],
                where: { staff_id: staffId, date: { [Op.gte]: new Date(Date.parse(date) - 2 * 86400000).toISOString().slice(0,10), [Op.lt]: date } },
                transaction
              });
              if (prior.some(r => r.check_in && (!r.check_out || Date.parse(r.check_out.timestamp) > Date.parse(timestamp)) &&
                  Date.parse(timestamp) - Date.parse(r.check_in.timestamp) < 48 * 3600000)) error('Close the previous shift before checking in.');
              const late = shiftDelta(date, timestamp, shift, false);
              const isLate = late > Number(shift?.grace_period || 0);
              const lateMinutes = isLate ? late : 0;
              record.check_in = { timestamp, photo, shiftName: shift?.name || null, shiftStartTime: shift?.start_time || null, isLate, lateMinutes };
              if (record.status !== 'half_day') record.status = 'present';
              Object.assign(response, { isLate, lateMinutes });
            } else {
              if (!record.check_in) error('Check in first.');
              const last = breaks.at(-1);
              const previous = last?.out || last?.in || record.check_in.timestamp;
              if (!(Date.parse(timestamp) > Date.parse(previous)) ||
                  Date.parse(timestamp) - Date.parse(record.check_in.timestamp) > 48 * 3600000) error('Invalid punch interval.');
              if (action === 'break-out') {
                if (!onBreak) error('No open break.');
                record.breaks = [...breaks.slice(0, -1), { ...last, out: timestamp, outPhoto: photo }];
              } else if (onBreak) error('End the open break first.');
              else if (action === 'break-in') record.breaks = [...breaks, { in: timestamp, out: null, photo }];
              else {
                const earlyMinutes = Math.max(0, -shiftDelta(date, timestamp, shift, true));
                const isEarlyCheckout = earlyMinutes > 0;
                record.check_out = { timestamp, photo, shiftName: shift?.name || null, shiftEndTime: shift?.end_time || null, isEarlyCheckout, earlyMinutes };
                Object.assign(response, { isEarlyCheckout, earlyMinutes });
              }
            }
          }
          await record.save({ transaction });
          return response;
        });
        return res.json(result);
      } catch (err) {
        if (err.status) return res.status(err.status).json({ message: err.message });
        if (err.name === 'SequelizeUniqueConstraintError' || [1020,1205,1213].includes(err.original?.errno) || err.original?.number === 1205)
          return res.status(409).json({ message: 'Attendance changed. Reload before retrying.' });
        console.error('Attendance update failed:', err.message);
        return res.status(500).json({ message: 'Unable to update attendance.' });
      }
    };
  }
};

const { Admin, Staff } = require('../models');
const { error } = require('./contractTimeline');
const denied = () => error('Payroll access denied for this outlet.', 403);
async function payrollActor(user, transaction) {
  if (!user || user.customerId || user.userType === 'customer' ||
      !['admin','super_admin','manager'].includes(user.role)) denied();
  const account = await Admin.findByPk(user.id, {
    attributes: ['id','name','role','outlet_id','is_active'], transaction,
  });
  if (!account?.is_active || account.role !== user.role ||
      (account.outlet_id ?? null) !== (user.outlet_id ?? null)) denied();
  const linked = await Staff.findOne({ where: { user_id: user.id },
    attributes: ['access_role','assigned_outlet_id','status'], transaction });
  if (linked && (linked.status !== 'active' || linked.access_role !== user.role ||
      linked.assigned_outlet_id !== account.outlet_id)) denied();
  if (!linked && user.userType === 'staff') denied();
  const owner = account.role === 'super_admin' && account.outlet_id == null && !linked;
  if (!owner && !account.outlet_id) denied();
  return { owner, outlet: account.outlet_id, id: account.id, name: account.name };
}
function allowed(actor, outlet) { return actor.owner || (actor.outlet != null && actor.outlet === outlet); }
function checkOutlet(actor, outlet) { if (!allowed(actor, outlet)) denied(); }
async function currentEmployee(actor, staffId, transaction) {
  if (!/^[1-9]\d*$/.test(String(staffId)) || !Number.isSafeInteger(Number(staffId))) error('Invalid employee.', 400);
  const staff = await Staff.findByPk(staffId, { attributes: ['id','assigned_outlet_id','joining_date'],
    transaction, ...(transaction && { lock: transaction.LOCK.UPDATE }) });
  if (!staff) error('Employee not found.', 404);
  checkOutlet(actor, staff.assigned_outlet_id);
  return staff;
}
module.exports = { payrollActor, allowed, checkOutlet, currentEmployee, denied };

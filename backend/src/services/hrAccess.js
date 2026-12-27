// Use current database identity, not bearer-token permissions, for HR endpoints.
const { Admin, Staff, Role } = require('../models');
const { error } = require('./contractTimeline');
const denied = () => error('HR access denied.', 403);
const administrator = actor => ['admin', 'super_admin'].includes(actor?.role);
async function resolveActor(user) {
  if (!user || user.customerId || user.userType === 'customer') denied();
  const account = await Admin.findByPk(user.id, { attributes: ['id','role','outlet_id','is_active'] });
  if (!account?.is_active || account.role !== user.role || (account.outlet_id ?? null) !== (user.outlet_id ?? null)) denied();
  const staff = await Staff.findOne({ where: { user_id: account.id }, include: [{ model: Role, as: 'role' }] });
  if (staff && (user.userType !== 'staff' || staff.status !== 'active' || staff.assigned_outlet_id !== account.outlet_id)) denied();
  if (!staff && user.userType === 'staff') denied();
  const { getAppRole } = await import('../../../shared/appRoles.js');
  const role = staff?.access_role || (staff ? staff.role?.name : account.role);
  if (role !== account.role || (staff && !staff.access_role && !staff.role?.is_active)) denied();
  const permissions = getAppRole(role)?.permissions || (staff?.role?.permissions || []);
  const owner = role === 'super_admin' && account.outlet_id == null && !staff;
  if (!owner && account.outlet_id == null) denied();
  return { id: account.id, role, outlet: account.outlet_id, owner, staffId: staff?.id ?? null, permissions };
}
async function authenticateHR(req, res, next) {
  try {
    req.hrActor = await resolveActor(req.user);
    // Existing permission guards now see current permissions, never token-supplied wildcard.
    req.user = { ...req.user, permissions: req.hrActor.permissions };
    next();
  } catch (err) {
    res.status(err.status || 500).json({ message: err.status ? err.message : 'Unable to verify HR access.' });
  }
}
function checkOutlet(actor, outlet) {
  if (!actor?.owner && (actor?.outlet == null || Number(outlet) !== Number(actor.outlet))) denied();
}
function staffScope(actor, requested) {
  if (!actor) denied();
  const supplied = ![undefined, null, '', 'undefined', 'null', 'all'].includes(requested);
  if (supplied && (!/^[1-9]\d*$/.test(String(requested)) || !Number.isSafeInteger(Number(requested)))) error('Invalid outlet.', 400);
  if (supplied) checkOutlet(actor, requested);
  return supplied ? { assigned_outlet_id: Number(requested) } : actor.owner ? {} : { assigned_outlet_id: actor.outlet };
}
async function checkStaff(actor, id, transaction) {
  if (!/^[1-9]\d*$/.test(String(id)) || !Number.isSafeInteger(Number(id))) error('Invalid employee.', 400);
  const employee = await Staff.findByPk(id, { transaction, ...(transaction && { lock: transaction.LOCK.UPDATE }) });
  if (!employee) error('Employee not found.', 404);
  checkOutlet(actor, employee.assigned_outlet_id);
  return employee;
}
function ownerOnly(req, res, next) {
  return req.hrActor?.owner ? next() : res.status(403).json({message:'Business owner access required.'});
}
module.exports = { resolveActor, authenticateHR, administrator, checkOutlet, staffScope, checkStaff, ownerOnly, denied };

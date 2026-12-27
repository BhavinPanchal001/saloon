const express = require('express');
const router = express.Router();
const posShiftController = require('../controllers/posShiftController');
const { authenticate, requirePermission } = require('../middleware/auth');
const { authenticateHR, checkOutlet } = require('../services/hrAccess');
const { PosTerminal, PosShift } = require('../models');

router.use(authenticate, authenticateHR);
const cashier = req => ['cashier', 'pos'].includes(req.hrActor.role);
const scoped = fn => async (req, res, next) => {
  try { await fn(req); next(); }
  catch (err) { res.status(err.status || 500).json({success:false,message:err.status ? err.message : 'Unable to verify POS shift access.'}); }
};
const missing = message => Object.assign(new Error(message), {status:404});
const outletQuery = scoped(req => {
  if (req.query.outlet_id) checkOutlet(req.hrActor, req.query.outlet_id);
  else if (!req.hrActor.owner) req.query.outlet_id = req.hrActor.outlet;
});
const terminalScope = source => scoped(async req => {
  const id = source(req);
  if (!id) return;
  const terminal = await PosTerminal.findByPk(id);
  if (!terminal) throw missing('Terminal not found.');
  checkOutlet(req.hrActor, terminal.outlet_id);
  if (req.body?.outlet_id != null && String(req.body.outlet_id) !== String(terminal.outlet_id))
    throw Object.assign(new Error('Terminal does not belong to the requested outlet.'), {status:400});
});
const shiftScope = scoped(async req => {
  const shift = await PosShift.findByPk(req.params.id);
  if (!shift) throw missing('Shift not found.');
  checkOutlet(req.hrActor, shift.outlet_id);
  if (cashier(req) && Number(shift.user_id) !== Number(req.hrActor.id))
    throw Object.assign(new Error('You cannot access another cashier’s shift.'), {status:403});
});
const terminalBody = scoped(req => { if (req.body.outlet_id) checkOutlet(req.hrActor, req.body.outlet_id); });
const view = requirePermission('pos:view'), write = requirePermission('pos:create');
router.get('/terminals', view, outletQuery, posShiftController.getTerminals);
router.post('/terminals', write, terminalBody, posShiftController.createTerminal);
router.put('/terminals/:id', write, terminalScope(req => req.params.id), posShiftController.updateTerminal);
router.delete('/terminals/:id', write, terminalScope(req => req.params.id), posShiftController.deleteTerminal);
router.get('/shifts/active', view, terminalScope(req => req.query.terminal_id), posShiftController.getActiveShift);
router.post('/shifts/open', write, terminalScope(req => req.body.pos_terminal_id), posShiftController.openShift);
router.put('/shifts/:id', write, shiftScope, posShiftController.updateActiveShift);
router.post('/shifts/:id/cash-movement', write, shiftScope, posShiftController.addCashMovement);
router.get('/shifts/:id/x-report', view, shiftScope, posShiftController.getXReport);
router.post('/shifts/:id/close', write, shiftScope, posShiftController.closeShift);
router.post('/shifts/:id/send-whatsapp', write, shiftScope, posShiftController.sendZReportWhatsApp);
router.get('/shifts/history', view, outletQuery, scoped(req => {
  if (cashier(req)) req.query.user_id = req.hrActor.id;
}), posShiftController.getShiftHistory);
module.exports = router;

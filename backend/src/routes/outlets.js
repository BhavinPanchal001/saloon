const express = require('express');
const router = express.Router();
const { authenticate, requireAdmin, requirePermission } = require('../middleware/auth');
const { getAll, getOne, create, update, toggleStatus, remove, getOutletFinancialSummary } = require('../controllers/outletController');

const { authenticateHR, checkOutlet, ownerOnly } = require('../services/hrAccess');
router.use(authenticate, authenticateHR);
const inOutlet = (req,res,next) => {
  try { checkOutlet(req.hrActor,req.params.id); next(); }
  catch (error) { res.status(error.status || 500).json({message:error.status ? error.message : 'Unable to verify outlet access.'}); }
};
router.get('/', getAll);
router.get('/:id/financial-summary', inOutlet, requirePermission('expenses:view'), getOutletFinancialSummary);
router.get('/:id', inOutlet, getOne);
router.post('/', requireAdmin, ownerOnly, create);
router.put('/:id', requireAdmin, inOutlet, update);
router.patch('/:id/toggle-status', requireAdmin, inOutlet, toggleStatus);
router.delete('/:id', requireAdmin, ownerOnly, remove);

module.exports = router;

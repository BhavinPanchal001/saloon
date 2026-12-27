const express = require('express');
const router = express.Router();
const staffController = require('../controllers/staffController');
const { authenticate, requireBusinessAdmin, requirePermission } = require('../middleware/auth');

router.use(authenticate, (req, res, next) => req.user.userType === 'customer' || req.user.customerId
  ? res.status(403).json({ message: 'Staff access required.' }) : next());
router.get('/', staffController.getAll);
router.get('/:id', requirePermission('staff:view'), staffController.getOne);
router.use(requireBusinessAdmin);
router.post('/', staffController.createOrUpdate);
router.put('/:id/status', staffController.updateStatus);
router.put('/:id/service-bonus', staffController.updateServiceBonus);
router.post('/:id/reset-password', staffController.resetPassword);
router.post('/:id/advances', (_req, res) => res.status(410).json({ message: 'Record advances under Salary & Payroll with a repayment schedule.' }));
router.delete('/:id', staffController.remove);

module.exports = router;

const express = require('express');
const router = express.Router();
const staffController = require('../controllers/staffController');
const { authenticate, requireAdmin } = require('../middleware/auth');

router.get('/', authenticate, staffController.getAll);
router.get('/:id', authenticate, (req, res, next) => {
  if (['admin', 'super_admin', 'manager'].includes(req.user.role)) return next();
  return res.status(403).json({ message: 'Management access required.' });
}, staffController.getOne);
router.post('/', authenticate, requireAdmin, staffController.createOrUpdate);
router.put('/:id/status', authenticate, requireAdmin, staffController.updateStatus);
router.put('/:id/service-bonus', authenticate, requireAdmin, staffController.updateServiceBonus);
router.post('/:id/reset-password', authenticate, requireAdmin, staffController.resetPassword);
router.post('/:id/advances', authenticate, requireAdmin, staffController.grantAdvance);
router.delete('/:id', authenticate, requireAdmin, staffController.remove);

module.exports = router;

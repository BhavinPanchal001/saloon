const express = require('express');
const router = express.Router();
const couponController = require('../controllers/couponController');

const { authenticate, requirePermission } = require('../middleware/auth');
const { authenticateHR } = require('../services/hrAccess');

router.use(authenticate, authenticateHR, requirePermission('pos:view'));

router.get('/', couponController.getCoupons);
router.post('/', couponController.createCoupon);
router.put('/:id', couponController.updateCoupon);
router.delete('/:id', couponController.deleteCoupon);
router.post('/validate', couponController.validateCoupon);

module.exports = router;

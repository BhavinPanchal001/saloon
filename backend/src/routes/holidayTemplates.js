const express = require('express');
const router = express.Router();
const { authenticate, requirePermission } = require('../middleware/auth');
const { authenticateHR, ownerOnly } = require('../services/hrAccess');
router.use(authenticate, authenticateHR);
router.use((req,res,next) => req.method === 'GET' ? requirePermission('contracts:view')(req,res,next) : ownerOnly(req,res,next));
const hrMastersController = require('../controllers/hrMastersController');

router.get('/', hrMastersController.getHolidayTemplates);
router.post('/', hrMastersController.saveHolidayTemplate);
router.delete('/:id', hrMastersController.deleteHolidayTemplate);

module.exports = router;

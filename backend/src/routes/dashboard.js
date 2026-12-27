const express = require('express');
const router = express.Router();
const dashboardController = require('../controllers/dashboardController');
const { authenticate: authenticateToken, requirePermission } = require('../middleware/auth');

// GET /api/dashboard/summary?outletId=
const { authenticateHR } = require('../services/hrAccess');
router.get('/summary', authenticateToken, authenticateHR, requirePermission('payroll:view'), dashboardController.getDashboardSummary);

module.exports = router;

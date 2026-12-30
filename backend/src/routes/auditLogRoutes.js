const express = require('express');
const router = express.Router();
const {authenticate,requirePermission} = require('../middleware/auth');
router.use(authenticate, requirePermission('inventory:view'), (req,res,next) => {
  if (req.user.customerId || req.user.userType === 'customer') return res.status(403).json({message:'Inventory access denied.'});
  if (!['admin','super_admin'].includes(req.user.role)) {
    if (!req.user.outlet_id) return res.status(403).json({message:'Inventory access denied.'});
    req.inventoryOutlet = req.user.outlet_id;
  }
  next();
});
const auditLogController = require('../controllers/auditLogController');

// Get audit logs with filtering and pagination
// GET /api/audit-logs?entityType=outlet_inventory&operation=STOCK_ISSUE&limit=50&offset=0
router.get('/', auditLogController.getAuditLogs);

// Get audit trail for specific entity
// GET /api/audit-logs/entity/:entityType/:entityId
router.get('/entity/:entityType/:entityId', auditLogController.getEntityAuditTrail);

// Get inventory audit summary for a time period
// GET /api/audit-logs/summary?startDate=2024-01-01&endDate=2024-12-31&outletId=1
router.get('/summary', auditLogController.getInventoryAuditSummary);

// Get stock movement history for analysis
// GET /api/audit-logs/stock-movements?startDate=2024-01-01&endDate=2024-12-31&outletId=1
router.get('/stock-movements', auditLogController.getStockMovementHistory);

module.exports = router;

const express = require('express');
const router = express.Router();
const {
  getInventory,
  issueProduct,
  getStockIssues,
  getOutletProductPrices,
  saveOutletProductPrice,
  deleteOutletProductPrice,
} = require('../controllers/outletInventoryController');
const { authenticate, requireBusinessAdmin, requirePermission } = require('../middleware/auth');

router.use(authenticate, (req,res,next) => {
  if (req.user.customerId || req.user.userType === 'customer' ||
      (!['admin','super_admin'].includes(req.user.role) && !req.user.outlet_id))
    return res.status(403).json({message:'Inventory access denied.'});
  next();
}, requirePermission('inventory:view'));

// Inventory routes
router.get('/', getInventory);
router.post('/issue', requireBusinessAdmin, issueProduct);

// Stock issue history
router.get('/issues', getStockIssues);

// Outlet product prices
router.get('/prices', getOutletProductPrices);
router.post('/prices', requireBusinessAdmin, saveOutletProductPrice);
router.delete('/prices/:outletId/:productId', requireBusinessAdmin, deleteOutletProductPrice);

module.exports = router;

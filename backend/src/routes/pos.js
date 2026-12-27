const express = require('express');
const router = express.Router();
const posController = require('../controllers/posController');
const printController = require('../controllers/printController');
const { authenticate: authenticateToken, requirePermission } = require('../middleware/auth');
const { authenticateHR, checkOutlet } = require('../services/hrAccess');
const { Bill } = require('../models');
// Billing affects payroll. Authorize the persisted bill/outlet, not just the client-supplied ID.
router.use(authenticateToken, authenticateHR);
const billScope = async (req,res,next,id) => {
  try {
    const bill = await Bill.findByPk(id,{attributes:['id','outlet_id','created_by']});
    if (!bill) return res.status(404).json({message:'Bill not found.'});
    checkOutlet(req.hrActor,bill.outlet_id);
    if (['cashier','pos'].includes(req.hrActor.role) && Number(bill.created_by)!==Number(req.hrActor.id))
      return res.status(403).json({message:'You cannot access another cashier’s invoice.'});
    next();
  } catch(err) { return res.status(err.status || 500).json({message:err.status ? err.message : 'Unable to verify invoice access.'}); }
};
router.param('id',billScope);
router.param('billId',billScope);

// GET /api/pos/catalog?outletId=
router.get('/catalog', requirePermission('pos:view'), posController.getCatalog);

// POST /api/pos/checkout
router.post('/checkout', requirePermission('pos:create'), posController.checkout);

// GET /api/pos/customers/:customerId/last-order?outletId=
router.get('/customers/:customerId/last-order', requirePermission('pos:view'), posController.getCustomerLastOrder);

// GET /api/pos/bills?outletId=&search=&paymentMethod=
router.get('/bills', requirePermission('pos:view'), posController.getBills);

// GET /api/pos/bills/:id
router.get('/bills/:id', requirePermission('pos:view'), posController.getBillById);

// PUT /api/pos/bills/:id
router.put('/bills/:id', requirePermission('pos:create'), posController.updateBill);

// POST /api/pos/bills/:id/payments
router.post('/bills/:id/payments', requirePermission('pos:create'), posController.addBillPayment);

router.post('/bills/:id/returns/preview', requirePermission('pos:create'), posController.previewSaleReturn);
router.post('/bills/:id/returns', requirePermission('pos:create'), posController.recordSaleReturn);

// POST /api/pos/print-receipt/:billId
router.post('/print-receipt/:billId', requirePermission('pos:view'), printController.printBillReceipt);

// POST /api/pos/bills/:id/send-whatsapp
router.post('/bills/:id/send-whatsapp', requirePermission('pos:view'), posController.sendWhatsAppBill);

module.exports = router;


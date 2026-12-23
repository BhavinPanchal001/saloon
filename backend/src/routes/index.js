const express = require('express');
const router = express.Router();
const { authenticate, requireBusinessAdmin } = require('../middleware/auth');
function management(req, res, next) {
  if (['admin', 'super_admin', 'manager'].includes(req.user.role)) return next();
  return res.status(403).json({ message: 'Management access required.' });
}

const authRoutes = require('./auth');
const productRoutes = require('./products');
const serviceRoutes = require('./services');
const expenseRoutes = require('./expenses');
const serviceCategoryRoutes = require('./serviceCategories');
const unitMasterRoutes = require('./unitMasters');
const packageRoutes = require('./packages');
const outletRoutes = require('./outlets');
const purchaseOrderRoutes = require('./purchaseOrders');
const outletInventoryRoutes = require('./outletInventory');
const paymentRoutes = require('./payments');
const posRoutes = require('./pos');
const posShiftRoutes = require('./posShiftRoutes');
const bankRoutes = require('./banks');
const budgetRoutes = require('./budgets');
const auditLogRoutes = require('./auditLogRoutes');
const notificationRoutes = require('./notifications');
const printerRoutes = require('./printer');
const dashboardRoutes = require('./dashboard');
const attendanceRoutes = require('./attendance');
const userRoutes = require('./users');

// HR and Contract routes
const staffRoutes = require('./staff');
const contractRoutes = require('./contracts');
const roleRoutes = require('./roles');
const shiftRoutes = require('./shifts');
const leaveTypeRoutes = require('./leaveTypes');
const workWeekRoutes = require('./workWeeks');
const contractTypeRoutes = require('./contractTypes');
const holidayTemplateRoutes = require('./holidayTemplates');
const holidayRoutes = require('./holidays');
const contractGroupRoutes = require('./contractGroups');
const couponRoutes = require('./couponRoutes');
const voucherRoutes = require('./voucherRoutes');
const customerRoutes = require('./customers');
const appointmentRoutes = require('./appointmentRoutes');
const reportRoutes = require('./reports');
const rewardRoutes = require('./rewardRoutes');
const businessSettingsRoutes = require('./businessSettingsRoutes');
const whatsappRoutes = require('./whatsappRoutes');
const searchRoutes = require('./search');

router.get('/', (req, res) => {
  res.json({ message: 'Glowy Saloon API v1' });
});

router.use('/auth', authRoutes);
router.use('/users', userRoutes);
router.use('/products', productRoutes);
router.use('/services', serviceRoutes);
router.use('/expenses', expenseRoutes);
router.use('/service-categories', serviceCategoryRoutes);
router.use('/unit-masters', unitMasterRoutes);
router.use('/packages', packageRoutes);
router.use('/outlets', outletRoutes);
router.use('/purchase-orders', purchaseOrderRoutes);
router.use('/outlet-inventory', outletInventoryRoutes);
router.use('/payments', paymentRoutes);
router.use('/pos', posRoutes);
router.use('/pos-shifts', posShiftRoutes);
router.use('/coupons', authenticate, (req, res, next) => req.method === 'GET' || req.path === '/validate' ? next() : management(req, res, next), couponRoutes);
router.use('/vouchers', voucherRoutes);
router.use('/customers', customerRoutes);
router.use('/appointments', appointmentRoutes);
router.use('/reports', reportRoutes);
router.use('/banks', bankRoutes);
router.use('/budgets', budgetRoutes);
router.use('/audit-logs', authenticate, management, auditLogRoutes);
router.use('/notifications', notificationRoutes);
router.use('/printer', printerRoutes);
router.use('/dashboard', dashboardRoutes);
router.use('/attendance', authenticate, management, attendanceRoutes);
router.use('/leave-requests', require('./leaveRequests'));
router.use('/payroll', require('./payroll'));

// Register HR and Contract routes
router.use('/staff', staffRoutes);
router.use('/contracts', authenticate, management, contractRoutes);
router.use('/roles', authenticate, (req, res, next) => req.method === 'GET' ? management(req, res, next) : requireBusinessAdmin(req, res, next), roleRoutes);
router.use('/shifts', authenticate, management, shiftRoutes);
router.use('/leave-types', authenticate, management, leaveTypeRoutes);
router.use('/work-weeks', authenticate, management, workWeekRoutes);
router.use('/contract-types', authenticate, management, contractTypeRoutes);
router.use('/holiday-templates', authenticate, management, holidayTemplateRoutes);
router.use('/holidays', authenticate, management, holidayRoutes);
router.use('/contract-groups', authenticate, management, contractGroupRoutes);
router.use('/rewards', rewardRoutes);
router.use('/business-settings', businessSettingsRoutes);
router.use('/whatsapp', whatsappRoutes);
router.use('/search', searchRoutes);

module.exports = router;

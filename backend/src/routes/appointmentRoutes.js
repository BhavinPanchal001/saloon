const { authenticateHR } = require("../services/hrAccess");
const express = require('express');
const router = express.Router();
const appointmentController = require('../controllers/appointmentController');
const { authenticate } = require('../middleware/auth');

router.post('/public', appointmentController.createPublicAppointment);
router.get('/public/services', appointmentController.getPublicServicesAndOutlets);

// Mirror AppRouter's calendar roles. Enforce the signed-in outlet for both reads and writes.
router.use(authenticate, authenticateHR, (req, res, next) => {
  const { role, outlet_id } = req.user;
  if (!['admin', 'super_admin', 'manager'].includes(role)) {
    return res.status(403).json({ message: 'Appointment access denied.' });
  }
  req.appointmentScope = outlet_id ? { outlet_id: Number(outlet_id) } : {};
  const outlet = req.method === 'GET' ? req.query.outletId : req.body?.outletId;
  if (outlet_id && outlet && Number(outlet) !== Number(outlet_id)) {
    return res.status(403).json({ message: 'This outlet is outside your appointment access.' });
  }
  next();
});

router.get('/', appointmentController.getAppointments);
router.get('/:id', appointmentController.getAppointmentById);
router.post('/', appointmentController.createAppointment);
router.patch('/:id/status', appointmentController.updateAppointmentStatus);
router.put('/:id', appointmentController.updateAppointment);
router.delete('/:id', appointmentController.deleteAppointment);

module.exports = router;

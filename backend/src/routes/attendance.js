const express = require('express');
const router = express.Router();
const attendance = require('../controllers/attendanceController');
const { authenticate, requirePermission } = require('../middleware/auth');

router.use(authenticate, (req, res, next) => req.user.userType === 'customer' || req.user.customerId
  ? res.status(403).json({ message: 'Staff access required.' }) : next());
router.get('/', requirePermission('attendance:view'), attendance.fetchAttendance);
router.get('/summary', requirePermission('attendance:view'), attendance.fetchAttendanceSummary);
for (const action of ['mark', 'check-in', 'check-out', 'break-in', 'break-out']) {
  router.post('/' + action, requirePermission('attendance:manage'), attendance.writeAttendance(action));
}
module.exports = router;

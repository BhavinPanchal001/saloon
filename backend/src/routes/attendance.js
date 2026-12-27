const express = require('express');
const router = express.Router();
const { authenticateHR } = require('../services/hrAccess');
const attendance = require('../controllers/attendanceController');
const { authenticate, requirePermission } = require('../middleware/auth');

router.use(authenticate, authenticateHR);
router.get('/', requirePermission('attendance:view'), attendance.fetchAttendance);
router.get('/summary', requirePermission('attendance:view'), attendance.fetchAttendanceSummary);
for (const action of ['mark', 'check-in', 'check-out', 'break-in', 'break-out']) {
  router.post('/' + action, requirePermission('attendance:manage'), attendance.writeAttendance(action));
}
module.exports = router;

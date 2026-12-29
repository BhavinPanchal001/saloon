const express = require('express');
const router = express.Router();
const printerSettingsController = require('../controllers/printerSettingsController');
const { authenticate: authenticateToken, requireBusinessAdmin } = require('../middleware/auth');
const { authenticateHR } = require('../services/hrAccess');

// Hardware settings affect the entire server: require a current administrator account.
router.use(authenticateToken, authenticateHR, requireBusinessAdmin);

// GET /api/printer/status
router.get('/status', printerSettingsController.getStatus);

// POST /api/printer/toggle
router.post('/toggle', printerSettingsController.toggle);

// POST /api/printer/connection-type
router.post('/connection-type', printerSettingsController.switchConnectionType);

// PUT & POST /api/printer/settings - Save printer form fields
router.put('/settings', printerSettingsController.saveSettings);
router.post('/settings', printerSettingsController.saveSettings);

// POST /api/printer/test-print
router.post('/test-print', printerSettingsController.testPrint);

module.exports = router;

const express = require('express');
const router = express.Router();
const searchController = require('../controllers/searchController');
const { authenticate } = require('../middleware/auth');
const { authenticateHR } = require('../services/hrAccess');

// GET /api/search?q=...&type=...&limit=...
router.get('/', authenticate, authenticateHR, searchController.globalSearch);

module.exports = router;

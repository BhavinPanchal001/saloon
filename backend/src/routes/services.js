const express = require('express');
const router = express.Router();
const { getAll, getById, create, update, remove } = require('../controllers/serviceController');
const { authenticate, requirePermission } = require('../middleware/auth');

const { authenticateHR } = require('../services/hrAccess');
router.use(authenticate, authenticateHR);
router.get('/', getAll);
router.get('/:id', getById);
router.post('/', requirePermission('services:manage'), create);
router.put('/:id', requirePermission('services:manage'), update);
router.delete('/:id', requirePermission('services:manage'), remove);

module.exports = router;

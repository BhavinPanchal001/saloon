const express = require('express');
const router = express.Router();
const { authenticate, requirePermission, requireBusinessAdmin } = require('../middleware/auth');
const { authenticateHR } = require('../services/hrAccess');
router.use(authenticate, authenticateHR);
router.use((req,res,next) => req.method === 'GET' ? requirePermission('contracts:view')(req,res,next) : requireBusinessAdmin(req,res,next));
const hrMastersController = require('../controllers/hrMastersController');

router.get('/', hrMastersController.getContractGroups);
router.post('/', hrMastersController.saveContractGroup);
router.delete('/:id', hrMastersController.deleteContractGroup);

module.exports = router;

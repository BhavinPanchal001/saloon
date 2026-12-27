const express = require('express');
const router = express.Router();
const { authenticateHR } = require('../services/hrAccess');
const contractController = require('../controllers/contractController');
const documents = require('../controllers/contractDocumentController');
const { authenticate, requireBusinessAdmin, requirePermission } = require('../middleware/auth');

router.use(authenticate, authenticateHR);
router.get('/:id/document', requireBusinessAdmin, documents.getDocument);
router.get('/:id/document/download', requireBusinessAdmin, documents.downloadDocument);
router.post('/:id/document', requireBusinessAdmin, documents.uploadMiddleware, documents.uploadDocument);

router.get('/', requirePermission('contracts:view'), contractController.getAll);
router.get('/salary-components/active', requirePermission('contracts:view'), contractController.getSalaryComponents);
router.get('/:id', requirePermission('contracts:view'), contractController.getOne);
router.post('/', requireBusinessAdmin, contractController.createOrUpdate);
router.delete('/:id', requireBusinessAdmin, contractController.remove);

module.exports = router;

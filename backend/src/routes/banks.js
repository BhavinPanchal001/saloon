const express = require('express');
const router = express.Router();
const { authenticate } = require('../middleware/auth');
const bankController = require('../controllers/bankController');

// POS needs the active account picker. Restrict ledger operations to management.
router.use(authenticate, (req, res, next) => {
  if (['admin', 'super_admin', 'manager'].includes(req.user.role)) return next();
  if (req.method === 'GET' && ['/', '/active'].includes(req.path)) {
    return bankController.getActiveBanks(req, res);
  }
  return res.status(403).json({ message: 'Management access required.' });
});

// Bank CRUD
router.get('/', bankController.getBanks);
router.get('/active', bankController.getActiveBanks);
router.post('/transfer', bankController.transfer);
router.get('/:id', bankController.getBankById);
router.post('/', bankController.createBank);
router.put('/:id', bankController.updateBank);
router.delete('/:id', bankController.deleteBank);
router.patch('/:id/set-default', bankController.setDefaultBank);

// Transactions
router.get('/:id/transactions', bankController.getTransactions);
router.post('/:id/deposit', bankController.deposit);
router.post('/:id/withdraw', bankController.withdraw);

module.exports = router;

/**
 * Transaction Router — permission-gated (billing.view).
 */
const express = require('express');
const transactionController = require('../controllers/transactionController');
const { getTransactionsQueryValidator } = require('../middleware/transactionValidator');
const { validate } = require('../middleware/validation');
const { authenticateUser, requireHotelStaff, authorizePermission } = require('../middleware/auth');

const router = express.Router();

router.use(authenticateUser);
router.use(requireHotelStaff());

router.get(
  '/',
  authorizePermission('billing.view'),
  getTransactionsQueryValidator,
  validate,
  transactionController.getTransactions
);

module.exports = router;

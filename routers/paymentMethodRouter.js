/**
 * Hotel payment methods — permission-gated (billing.view / settings.update).
 */
const express = require('express');
const paymentMethodController = require('../controllers/paymentMethodController');
const {
  getPaymentMethodsQueryValidator,
  getPaymentMethodByIdValidator,
  createPaymentMethodValidator,
  updatePaymentMethodValidator,
  deletePaymentMethodValidator,
} = require('../middleware/paymentMethodValidator');
const { validate } = require('../middleware/validation');
const { authenticateUser, requireHotelStaff, authorizePermission } = require('../middleware/auth');

const router = express.Router();

router.use(authenticateUser);
router.use(requireHotelStaff());

router.get(
  '/',
  authorizePermission('billing.view', 'bookings.view', 'bookings.create'),
  getPaymentMethodsQueryValidator,
  validate,
  paymentMethodController.getPaymentMethods
);

router.get(
  '/:id',
  authorizePermission('billing.view', 'bookings.view', 'bookings.create'),
  getPaymentMethodByIdValidator,
  validate,
  paymentMethodController.getPaymentMethodById
);

router.post(
  '/',
  authorizePermission('settings.update'),
  createPaymentMethodValidator,
  validate,
  paymentMethodController.createPaymentMethod
);

router.put(
  '/:id',
  authorizePermission('settings.update'),
  updatePaymentMethodValidator,
  validate,
  paymentMethodController.updatePaymentMethod
);

router.delete(
  '/:id',
  authorizePermission('settings.update'),
  deletePaymentMethodValidator,
  validate,
  paymentMethodController.deletePaymentMethod
);

module.exports = router;

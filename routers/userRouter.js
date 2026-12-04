/**
 * User Management Router — permission-gated (staff.*).
 */
const express = require('express');
const userController = require('../controllers/userController');
const {
  createUserValidator,
  updateUserValidator,
  getUserByIdValidator,
  deleteUserValidator,
  getUsersQueryValidator,
  updateAccountStatusValidator,
} = require('../middleware/userValidator');
const { validate } = require('../middleware/validation');
const { authenticateUser, requireHotelStaff, authorizePermission } = require('../middleware/auth');

const router = express.Router();

router.use(authenticateUser);
router.use(requireHotelStaff());

router.post(
  '/',
  authorizePermission('staff.create'),
  createUserValidator,
  validate,
  userController.createUser
);

router.get(
  '/',
  authorizePermission('staff.view'),
  getUsersQueryValidator,
  validate,
  userController.getUsers
);

router.get(
  '/:id',
  authorizePermission('staff.view'),
  getUserByIdValidator,
  validate,
  userController.getUserById
);

router.put(
  '/:id',
  authorizePermission('staff.update'),
  updateUserValidator,
  validate,
  userController.updateUser
);

router.patch(
  '/:id/account-status',
  authorizePermission('staff.update'),
  updateAccountStatusValidator,
  validate,
  userController.updateAccountStatus
);

router.delete(
  '/:id',
  authorizePermission('staff.delete'),
  deleteUserValidator,
  validate,
  userController.deleteUser
);

module.exports = router;

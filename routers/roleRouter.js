/**
 * Roles & permissions — gated by roles.* permissions (not hardcoded HOTEL_ADMIN).
 */
const express = require('express');
const roleController = require('../controllers/roleController');
const {
  createRoleValidator,
  updateRoleValidator,
  toggleModuleValidator,
  getRoleByIdValidator,
  deleteRoleValidator,
} = require('../middleware/roleValidator');
const { validate } = require('../middleware/validation');
const { authenticateUser, requireHotelStaff, authorizePermission } = require('../middleware/auth');

const router = express.Router();

router.use(authenticateUser);
router.use(requireHotelStaff());

router.get('/', authorizePermission('roles.view'), roleController.getRoles);
router.get('/permissions', authorizePermission('roles.view'), roleController.getPermissions);
router.get(
  '/assignable',
  authorizePermission('staff.view', 'staff.create', 'roles.view'),
  roleController.getAssignableRoles
);

router.get(
  '/:id',
  authorizePermission('roles.view'),
  getRoleByIdValidator,
  validate,
  roleController.getRoleById
);

router.post(
  '/',
  authorizePermission('roles.create'),
  createRoleValidator,
  validate,
  roleController.createRole
);

router.put(
  '/:id',
  authorizePermission('roles.update'),
  updateRoleValidator,
  validate,
  roleController.updateRole
);

router.patch(
  '/:id/modules/:module',
  authorizePermission('roles.update'),
  toggleModuleValidator,
  validate,
  roleController.toggleModule
);

router.delete(
  '/:id',
  authorizePermission('roles.delete'),
  deleteRoleValidator,
  validate,
  roleController.deleteRole
);

module.exports = router;

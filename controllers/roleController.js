/**
 * HTTP interface for roles & permissions.
 */
const roleService = require('../services/roleService');
const { success } = require('../utils/response');
const { HTTP_STATUS, MESSAGES } = require('../constants');

const getRoles = async (req, res, next) => {
  try {
    const data = await roleService.getRoles(req.query, req.user);
    return success(res, MESSAGES.ROLES_RETRIEVED_SUCCESS, data);
  } catch (err) {
    return next(err);
  }
};

const getAssignableRoles = async (req, res, next) => {
  try {
    const data = await roleService.getAssignableRoles(req.user);
    return success(res, MESSAGES.ROLES_RETRIEVED_SUCCESS, data);
  } catch (err) {
    return next(err);
  }
};

const getRoleById = async (req, res, next) => {
  try {
    const data = await roleService.getRoleById(req.params.id, req.user);
    return success(res, MESSAGES.ROLE_RETRIEVED_SUCCESS, data);
  } catch (err) {
    return next(err);
  }
};

const getPermissions = async (req, res, next) => {
  try {
    const data = await roleService.getPermissionsCatalog(req.user);
    return success(res, MESSAGES.PERMISSIONS_RETRIEVED_SUCCESS, data);
  } catch (err) {
    return next(err);
  }
};

const createRole = async (req, res, next) => {
  try {
    const data = await roleService.createRole(req.body, req.user);
    return success(res, MESSAGES.ROLE_CREATED_SUCCESS, data, HTTP_STATUS.CREATED);
  } catch (err) {
    return next(err);
  }
};

const updateRole = async (req, res, next) => {
  try {
    const data = await roleService.updateRole(req.params.id, req.body, req.user);
    return success(res, MESSAGES.ROLE_UPDATED_SUCCESS, data);
  } catch (err) {
    return next(err);
  }
};

const deleteRole = async (req, res, next) => {
  try {
    const data = await roleService.deleteRole(req.params.id, req.user);
    return success(res, MESSAGES.ROLE_DELETED_SUCCESS, data);
  } catch (err) {
    return next(err);
  }
};

const toggleModule = async (req, res, next) => {
  try {
    const data = await roleService.toggleModuleAccess(
      req.params.id,
      req.params.module,
      req.body?.enabled,
      req.user
    );
    return success(res, MESSAGES.ROLE_UPDATED_SUCCESS, data);
  } catch (err) {
    return next(err);
  }
};

module.exports = {
  getRoles,
  getAssignableRoles,
  getRoleById,
  getPermissions,
  createRole,
  updateRole,
  deleteRole,
  toggleModule,
};

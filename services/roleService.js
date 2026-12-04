/**
 * Role & permission business logic for hotel Help Center / admin RBAC.
 */
const db = require('../database/knex');
const roleModel = require('../models/roleModel');
const permissionModel = require('../models/permissionModel');
const rolePermissionModel = require('../models/rolePermissionModel');
const { AppError } = require('../utils/response');
const { resolveHotelId } = require('../utils/hotelScope');
const { HTTP_STATUS, ROLE_CODES } = require('../constants');
const { publishHotelEvent, SOCKET_EVENTS } = require('../sockets/publisher');

const MODULE_LABELS = {
  dashboard: 'Dashboard',
  rooms: 'Rooms & Tariffs',
  bookings: 'Bookings',
  calendar: 'Calendar',
  guests: 'Guest Directory',
  staff: 'Staff',
  restaurant: 'Restaurant',
  housekeeping: 'Housekeeping',
  inventory: 'Inventory',
  gst_reports: 'GST Report',
  channel_manager: 'Channel Manager',
  billing: 'Pending Payments',
  subscriptions: 'Subscription Plan',
  profile: 'Profile',
  hotel_revenue: 'Hotel Revenue',
  hotel_info: 'Hotel Information',
  roles: 'Role & Permission',
  help_center: 'Demo Videos / Help Center',
  guest_communication: 'Communication Center',
  reports: 'Reports',
};

const toBoolean = (value) => value === true || value === 'true' || value === 1 || value === '1';

const slugifyCode = (name) =>
  String(name || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60) || 'CUSTOM_ROLE';

/**
 * Resolve permission codes for a user role (used by auth + JWT).
 * @param {string} roleCode
 * @param {number|null} hotelId
 * @returns {Promise<{ role: Object|null, permissions: string[] }>}
 */
const resolveUserAccess = async (roleCode, hotelId = null) => {
  if (!roleCode) return { role: null, permissions: [] };
  if (roleCode === ROLE_CODES.SUPER_ADMIN) {
    const role = await roleModel.findSystemByCode(ROLE_CODES.SUPER_ADMIN);
    const permissions = await permissionModel.listAll();
    return {
      role: role || { id: null, code: ROLE_CODES.SUPER_ADMIN, name: 'Super Admin', permission_version: 1 },
      permissions: permissions.map((p) => p.code),
    };
  }
  const role = await roleModel.findByCodeForHotel(roleCode, hotelId);
  if (!role) return { role: null, permissions: [] };
  const permissions = await rolePermissionModel.listPermissionCodesForRole(role.id);
  return { role, permissions };
};

const assertHasPermission = (reqUser, ...codes) => {
  if (!reqUser) {
    throw new AppError('Authentication required.', HTTP_STATUS.UNAUTHORIZED);
  }
  if (reqUser.role === ROLE_CODES.SUPER_ADMIN) return;
  const granted = Array.isArray(reqUser.permissions) ? reqUser.permissions : [];
  if (!codes.some((c) => granted.includes(c))) {
    throw new AppError(
      `Access denied. Missing permission: ${codes.join(' or ')}.`,
      HTTP_STATUS.FORBIDDEN
    );
  }
};

const assertRoleHotelAccess = (role, hotelId) => {
  if (!role) throw new AppError('Role not found.', HTTP_STATUS.NOT_FOUND);
  if (role.code === ROLE_CODES.SUPER_ADMIN) {
    throw new AppError('Role not found.', HTTP_STATUS.NOT_FOUND);
  }
  if (role.hotel_id && Number(role.hotel_id) !== Number(hotelId)) {
    throw new AppError('Role not found.', HTTP_STATUS.NOT_FOUND);
  }
  if (!role.hotel_id && !role.is_system) {
    throw new AppError('Role not found.', HTTP_STATUS.NOT_FOUND);
  }
};

const decorateRole = async (role, hotelId, countsMap = null) => {
  const permissions = await rolePermissionModel.listPermissionsForRole(role.id);
  const permission_codes = permissions.map((p) => p.code);
  const modules = [...new Set(permissions.map((p) => p.module))];
  const user_count =
    countsMap && countsMap[role.code] !== undefined
      ? countsMap[role.code]
      : await roleModel.countUsersByRoleCode(role.code, hotelId);

  return {
    id: role.id,
    code: role.code,
    name: role.name,
    description: role.description || '',
    hotel_id: role.hotel_id,
    is_system: Boolean(role.is_system),
    is_active: Boolean(role.is_active),
    display_order: role.display_order,
    permission_version: role.permission_version,
    user_count,
    permission_codes,
    permissions,
    modules,
    module_access: Object.fromEntries(
      Object.keys(MODULE_LABELS).map((mod) => [mod, permission_codes.some((c) => c.startsWith(`${mod}.`))])
    ),
  };
};

const getRoles = async (_query, reqUser) => {
  assertHasPermission(reqUser, 'roles.view');
  const hotelId = resolveHotelId(reqUser);
  const roles = await roleModel.listForHotel(hotelId, { includeSystem: true });
  const counts = await roleModel.countUsersByRoleCodes(
    roles.map((r) => r.code),
    hotelId
  );
  const decorated = [];
  for (const role of roles) {
    decorated.push(await decorateRole(role, hotelId, counts));
  }
  return { roles: decorated, summary: decorated.map((r) => ({ id: r.id, code: r.code, name: r.name, user_count: r.user_count })) };
};

/**
 * Lightweight role list for Staff filters / assign dropdowns.
 * Excludes SUPER_ADMIN and HOTEL_ADMIN. Requires staff or roles view.
 */
const getAssignableRoles = async (reqUser) => {
  assertHasPermission(reqUser, 'staff.view', 'staff.create', 'roles.view');
  const hotelId = resolveHotelId(reqUser);
  const roles = await roleModel.listForHotel(hotelId, { includeSystem: true });
  const assignable = roles.filter((role) => {
    const code = String(role.code || '').toUpperCase();
    if (!code || code === ROLE_CODES.SUPER_ADMIN || code === ROLE_CODES.HOTEL_ADMIN) return false;
    if (role.is_active === false || role.is_active === 0) return false;
    return true;
  });

  return {
    roles: assignable.map((role) => ({
      id: role.id,
      code: String(role.code || '').toUpperCase(),
      name: role.name,
      description: role.description || '',
      is_system: Boolean(role.is_system),
      display_order: role.display_order,
    })),
  };
};

const getRoleById = async (id, reqUser) => {
  assertHasPermission(reqUser, 'roles.view');
  const hotelId = resolveHotelId(reqUser);
  const role = await roleModel.findById(id);
  assertRoleHotelAccess(role, hotelId);
  return decorateRole(role, hotelId);
};

const getPermissionsCatalog = async (reqUser) => {
  assertHasPermission(reqUser, 'roles.view');
  const permissions = await permissionModel.listAll();
  const modules = Object.entries(MODULE_LABELS).map(([module, name]) => ({
    module,
    name,
    permissions: permissions.filter((p) => p.module === module),
  }));
  return { permissions, modules };
};

const parsePermissionIds = async (payload) => {
  if (Array.isArray(payload.permission_ids) && payload.permission_ids.length) {
    return payload.permission_ids.map(Number).filter((n) => Number.isFinite(n) && n > 0);
  }
  if (Array.isArray(payload.permission_codes) && payload.permission_codes.length) {
    const rows = await permissionModel.findByCodes(payload.permission_codes.map(String));
    return rows.map((r) => r.id);
  }
  if (payload.module_access && typeof payload.module_access === 'object') {
    const all = await permissionModel.listAll();
    const ids = [];
    for (const [module, enabled] of Object.entries(payload.module_access)) {
      if (!toBoolean(enabled)) continue;
      for (const p of all) {
        if (p.module === module) ids.push(p.id);
      }
    }
    return ids;
  }
  return [];
};

const createRole = async (payload, reqUser) => {
  assertHasPermission(reqUser, 'roles.create');
  const hotelId = resolveHotelId(reqUser);
  const name = String(payload.name || '').trim();
  if (!name) {
    throw new AppError('Role name is required.', HTTP_STATUS.BAD_REQUEST, [
      { field: 'name', message: 'Role name is required.' },
    ]);
  }

  let code = String(payload.code || '').trim().toUpperCase() || slugifyCode(name);
  code = slugifyCode(code);

  const reserved = new Set(Object.values(ROLE_CODES).concat(['RESTAURANT', 'SUPER_ADMIN']));
  if (reserved.has(code)) {
    code = `CUSTOM_${code}`.slice(0, 64);
  }

  const existing = await roleModel.findByCodeForHotel(code, hotelId);
  if (existing && (existing.hotel_id === hotelId || (!existing.hotel_id && existing.is_system))) {
    if (existing.hotel_id === hotelId) {
      throw new AppError('A role with this code already exists for your hotel.', HTTP_STATUS.CONFLICT);
    }
  }
  const dupName = (await roleModel.listForHotel(hotelId)).find(
    (r) => String(r.name).toLowerCase() === name.toLowerCase() && Number(r.hotel_id) === Number(hotelId)
  );
  if (dupName) {
    throw new AppError('A role with this name already exists for your hotel.', HTTP_STATUS.CONFLICT);
  }

  const permissionIds = await parsePermissionIds(payload);

  const created = await db.transaction(async (trx) => {
    const [id] = await trx('roles').insert({
      code,
      name,
      description: String(payload.description || '').trim() || null,
      hotel_id: hotelId,
      is_system: false,
      is_active: payload.is_active === undefined ? true : toBoolean(payload.is_active),
      display_order: Number(payload.display_order) || 100,
      permission_version: 1,
      created_at: trx.fn.now(),
      updated_at: trx.fn.now(),
    });
    await rolePermissionModel.replaceRolePermissions(id, permissionIds, trx);
    const row = await trx('roles').where({ id }).first();
    return decorateRole(row, hotelId);
  });

  publishHotelEvent(hotelId, SOCKET_EVENTS.ROLE_CREATED, {
    id: created.id,
    code: created.code,
    name: created.name,
    module_access: created.module_access,
  });
  return created;
};

const updateRole = async (id, payload, reqUser) => {
  assertHasPermission(reqUser, 'roles.update');
  const hotelId = resolveHotelId(reqUser);
  const role = await roleModel.findById(id);
  assertRoleHotelAccess(role, hotelId);

  const updates = {};
  if (payload.name !== undefined) {
    const name = String(payload.name || '').trim();
    if (!name) {
      throw new AppError('Role name cannot be empty.', HTTP_STATUS.BAD_REQUEST);
    }
    if (role.is_system) {
      throw new AppError('System role names cannot be changed.', HTTP_STATUS.FORBIDDEN);
    }
    const dupName = (await roleModel.listForHotel(hotelId)).find(
      (r) =>
        Number(r.id) !== Number(id) &&
        String(r.name).toLowerCase() === name.toLowerCase() &&
        (Number(r.hotel_id) === Number(hotelId) || (!r.hotel_id && r.is_system))
    );
    if (dupName) {
      throw new AppError('A role with this name already exists for your hotel.', HTTP_STATUS.CONFLICT);
    }
    updates.name = name;
  }
  if (payload.description !== undefined) {
    updates.description = String(payload.description || '').trim() || null;
  }
  if (payload.is_active !== undefined && !role.is_system) {
    updates.is_active = toBoolean(payload.is_active);
  }
  if (payload.display_order !== undefined && payload.display_order !== '') {
    updates.display_order = Number(payload.display_order) || 0;
  }

  const hasPermissionPayload =
    payload.permission_ids !== undefined ||
    payload.permission_codes !== undefined ||
    payload.module_access !== undefined;

  if (!Object.keys(updates).length && !hasPermissionPayload) {
    throw new AppError('Send at least one field to update.', HTTP_STATUS.BAD_REQUEST);
  }

  const updated = await db.transaction(async (trx) => {
    if (Object.keys(updates).length) {
      await trx('roles').where({ id }).update({ ...updates, updated_at: trx.fn.now() });
    }
    if (hasPermissionPayload) {
      const permissionIds = await parsePermissionIds(payload);
      await rolePermissionModel.replaceRolePermissions(id, permissionIds, trx);
      await roleModel.bumpPermissionVersion(id, trx);
    }
    const row = await trx('roles').where({ id }).first();
    return decorateRole(row, hotelId);
  });

  publishHotelEvent(hotelId, SOCKET_EVENTS.ROLE_UPDATED, {
    id: updated.id,
    code: updated.code,
    name: updated.name,
    module_access: updated.module_access,
  });
  if (hasPermissionPayload) {
    publishHotelEvent(hotelId, SOCKET_EVENTS.PERMISSION_UPDATED, {
      role_id: updated.id,
      role_code: updated.code,
      module_access: updated.module_access,
      permission_version: updated.permission_version,
    });
  }
  return updated;
};

const deleteRole = async (id, reqUser) => {
  assertHasPermission(reqUser, 'roles.delete');
  const hotelId = resolveHotelId(reqUser);
  const role = await roleModel.findById(id);
  assertRoleHotelAccess(role, hotelId);

  if (role.is_system || !role.hotel_id) {
    throw new AppError('System roles cannot be deleted.', HTTP_STATUS.FORBIDDEN);
  }

  const users = await roleModel.countUsersByRoleCode(role.code, hotelId);
  if (users > 0) {
    throw new AppError(
      `Cannot delete "${role.name}" while ${users} staff member(s) are assigned. Reassign them first.`,
      HTTP_STATUS.CONFLICT
    );
  }

  await rolePermissionModel.replaceRolePermissions(role.id, []);
  const ok = await roleModel.softDeleteById(id);
  if (!ok) throw new AppError('Role not found.', HTTP_STATUS.NOT_FOUND);
  const result = {
    id: Number(id),
    code: role.code,
    name: role.name,
    deleted: true,
  };
  publishHotelEvent(hotelId, SOCKET_EVENTS.ROLE_DELETED, result);
  return result;
};

const toggleModuleAccess = async (id, moduleKey, enabled, reqUser) => {
  assertHasPermission(reqUser, 'roles.update');
  const hotelId = resolveHotelId(reqUser);
  const role = await roleModel.findById(id);
  assertRoleHotelAccess(role, hotelId);

  if (!MODULE_LABELS[moduleKey]) {
    throw new AppError('Unknown permission module.', HTTP_STATUS.BAD_REQUEST);
  }

  const all = await permissionModel.listAll();
  const modulePermIds = all.filter((p) => p.module === moduleKey).map((p) => p.id);
  const currentIds = await rolePermissionModel.listPermissionIdsForRole(role.id);
  const without = currentIds.filter((pid) => !modulePermIds.includes(pid));
  const nextIds = toBoolean(enabled) ? [...without, ...modulePermIds] : without;

  const updated = await db.transaction(async (trx) => {
    await rolePermissionModel.replaceRolePermissions(role.id, nextIds, trx);
    await roleModel.bumpPermissionVersion(role.id, trx);
    const row = await trx('roles').where({ id: role.id }).first();
    return decorateRole(row, hotelId);
  });

  publishHotelEvent(hotelId, SOCKET_EVENTS.PERMISSION_UPDATED, {
    role_id: updated.id,
    role_code: updated.code,
    module: moduleKey,
    enabled: toBoolean(enabled),
    module_access: updated.module_access,
    permission_version: updated.permission_version,
  });
  publishHotelEvent(hotelId, SOCKET_EVENTS.ROLE_UPDATED, {
    id: updated.id,
    code: updated.code,
    name: updated.name,
    module_access: updated.module_access,
  });
  return updated;
};

module.exports = {
  MODULE_LABELS,
  resolveUserAccess,
  getRoles,
  getAssignableRoles,
  getRoleById,
  getPermissionsCatalog,
  createRole,
  updateRole,
  deleteRole,
  toggleModuleAccess,
};

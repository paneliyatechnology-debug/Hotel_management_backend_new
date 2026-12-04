/**
 * Role ↔ permission junction access.
 */
const db = require('../database/knex');

const table = (trx = db) => trx('role_permissions');

const listPermissionIdsForRole = async (roleId) => {
  const rows = await table().where({ role_id: roleId }).select('permission_id');
  return rows.map((r) => r.permission_id);
};

const listPermissionsForRole = async (roleId) => {
  return db('role_permissions as rp')
    .join('permissions as p', 'p.id', 'rp.permission_id')
    .where('rp.role_id', roleId)
    .where('p.is_active', true)
    .select('p.id', 'p.code', 'p.module', 'p.action', 'p.name', 'p.description', 'p.display_order')
    .orderBy([
      { column: 'p.display_order', order: 'asc' },
      { column: 'p.module', order: 'asc' },
    ]);
};

const listPermissionCodesForRole = async (roleId) => {
  const rows = await listPermissionsForRole(roleId);
  return rows.map((r) => r.code);
};

/**
 * Replace all permissions for a role inside a transaction.
 * @param {number} roleId
 * @param {number[]} permissionIds
 * @param {import('knex').Knex.Transaction} [trx]
 */
const replaceRolePermissions = async (roleId, permissionIds, trx = db) => {
  await table(trx).where({ role_id: roleId }).del();
  const unique = [...new Set((permissionIds || []).map(Number).filter((n) => Number.isFinite(n) && n > 0))];
  if (!unique.length) return [];
  const rows = unique.map((permission_id) => ({
    role_id: roleId,
    permission_id,
    created_at: trx.fn.now(),
    updated_at: trx.fn.now(),
  }));
  await table(trx).insert(rows);
  return unique;
};

module.exports = {
  listPermissionIdsForRole,
  listPermissionsForRole,
  listPermissionCodesForRole,
  replaceRolePermissions,
};

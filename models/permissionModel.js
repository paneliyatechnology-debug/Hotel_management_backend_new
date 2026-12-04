/**
 * Permissions catalog access.
 */
const db = require('../database/knex');

const table = () => db('permissions');

const listAll = async ({ activeOnly = true } = {}) => {
  const q = table().orderBy([
    { column: 'display_order', order: 'asc' },
    { column: 'module', order: 'asc' },
    { column: 'action', order: 'asc' },
  ]);
  if (activeOnly) q.where({ is_active: true });
  return q;
};

const findByIds = async (ids = []) => {
  if (!ids.length) return [];
  return table().whereIn('id', ids).where({ is_active: true });
};

const findByCodes = async (codes = []) => {
  if (!codes.length) return [];
  return table().whereIn('code', codes).where({ is_active: true });
};

const groupByModule = (permissions = []) => {
  const map = new Map();
  for (const p of permissions) {
    if (!map.has(p.module)) {
      map.set(p.module, {
        module: p.module,
        name: p.name?.includes(' ') ? p.module.replace(/_/g, ' ') : p.module,
        permissions: [],
      });
    }
    map.get(p.module).permissions.push(p);
  }
  return Array.from(map.values());
};

module.exports = {
  listAll,
  findByIds,
  findByCodes,
  groupByModule,
};

/**
 * Roles table access.
 */
const db = require('../database/knex');

const table = () => db('roles');

const baseQuery = () => table().whereNull('deleted_at');

const findById = async (id) => baseQuery().where({ id }).first();

const findSystemByCode = async (code) =>
  baseQuery().where({ code, is_system: true }).whereNull('hotel_id').first();

/**
 * Resolve role for a user: hotel-specific custom role first, then system role by code.
 * @param {string} code
 * @param {number|null} hotelId
 */
const findByCodeForHotel = async (code, hotelId = null) => {
  if (hotelId) {
    const custom = await baseQuery().where({ code, hotel_id: hotelId }).first();
    if (custom) return custom;
  }
  return findSystemByCode(code);
};

const listForHotel = async (hotelId, { includeSystem = true } = {}) => {
  const q = baseQuery().orderBy([
    { column: 'display_order', order: 'asc' },
    { column: 'name', order: 'asc' },
  ]);

  if (includeSystem) {
    q.andWhere(function whereScope() {
      this.whereNull('hotel_id').orWhere('hotel_id', hotelId);
    });
  } else {
    q.andWhere({ hotel_id: hotelId });
  }

  if (hotelId) {
    // Hide SUPER_ADMIN from hotel-admin UI
    q.andWhereNot({ code: 'SUPER_ADMIN' });
  }

  return q;
};

const create = async (payload) => {
  const [id] = await table().insert(payload);
  return findById(id);
};

const updateById = async (id, updates) => {
  await table().where({ id }).update({ ...updates, updated_at: db.fn.now() });
  return findById(id);
};

const softDeleteById = async (id) => {
  const n = await table()
    .where({ id })
    .whereNull('deleted_at')
    .update({ deleted_at: db.fn.now(), updated_at: db.fn.now(), is_active: false });
  return n > 0;
};

const bumpPermissionVersion = async (id, trx = db) => {
  await trx('roles')
    .where({ id })
    .update({
      permission_version: trx.raw('permission_version + 1'),
      updated_at: trx.fn.now(),
    });
};

const countUsersByRoleCode = async (code, hotelId = null) => {
  const q = db('users')
    .where({ role: code })
    .where(function activeUsers() {
      this.where('is_active', true).orWhere('is_active', 1);
    })
    .where(function notDisabled() {
      this.where('is_disabled', false).orWhereNull('is_disabled').orWhere('is_disabled', 0);
    })
    .whereNull('deleted_at');

  if (hotelId) q.andWhere({ hotel_id: hotelId });
  const row = await q.count({ total: '*' }).first();
  return Number(row?.total || 0);
};

const countUsersByRoleCodes = async (codes, hotelId = null) => {
  if (!codes.length) return {};
  const q = db('users')
    .whereIn('role', codes)
    .where(function activeUsers() {
      this.where('is_active', true).orWhere('is_active', 1);
    })
    .where(function notDisabled() {
      this.where('is_disabled', false).orWhereNull('is_disabled').orWhere('is_disabled', 0);
    })
    .whereNull('deleted_at')
    .groupBy('role')
    .select('role')
    .count({ total: '*' });

  if (hotelId) q.andWhere({ hotel_id: hotelId });
  const rows = await q;
  return Object.fromEntries(rows.map((r) => [r.role, Number(r.total || 0)]));
};

module.exports = {
  findById,
  findSystemByCode,
  findByCodeForHotel,
  listForHotel,
  create,
  updateById,
  softDeleteById,
  bumpPermissionVersion,
  countUsersByRoleCode,
  countUsersByRoleCodes,
};

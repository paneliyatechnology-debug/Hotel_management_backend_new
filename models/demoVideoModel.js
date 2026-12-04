/**
 * Hotel-scoped demo videos for the Help Center.
 */
const db = require('../database/knex');
const { getAccessibleUrl } = require('../services/uploadService');

/**
 * @param {Object|null} row
 * @returns {Promise<Object|null>}
 */
const formatDemoVideo = async (row) => {
  if (!row) return null;
  return {
    id: row.id,
    hotel_id: row.hotel_id,
    title: row.title,
    duration_minutes: Number(row.duration_minutes) || 0,
    youtube_url: row.youtube_url || '',
    video_url: row.video_url || '',
    thumbnail_url: await getAccessibleUrl(row.thumbnail_url || ''),
    display_order: Number(row.display_order) || 0,
    is_active: Boolean(row.is_active),
    created_at: row.created_at,
    updated_at: row.updated_at,
    deleted_at: row.deleted_at || null,
  };
};

/**
 * @param {number|string} hotelId
 * @param {{ includeInactive?: boolean }} [options]
 * @param {import('knex').Knex} [client=db]
 * @returns {Promise<Object[]>}
 */
const findByHotelId = async (hotelId, { includeInactive = false } = {}, client = db) => {
  let query = client('demo_videos').where({ hotel_id: hotelId }).whereNull('deleted_at');
  if (!includeInactive) query = query.andWhere({ is_active: true });
  const rows = await query.orderBy('display_order', 'asc').orderBy('id', 'asc');
  return Promise.all(rows.map(formatDemoVideo));
};

/**
 * @param {number|string} id
 * @param {import('knex').Knex} [client=db]
 * @returns {Promise<Object|null>}
 */
const findById = async (id, client = db) => {
  const row = await client('demo_videos').where({ id }).whereNull('deleted_at').first();
  return formatDemoVideo(row);
};

/**
 * @param {Object} data
 * @param {import('knex').Knex} [client=db]
 * @returns {Promise<Object>}
 */
const create = async (data, client = db) => {
  const now = new Date();
  const [id] = await client('demo_videos').insert({
    hotel_id: data.hotel_id,
    title: data.title,
    duration_minutes: data.duration_minutes,
    youtube_url: data.youtube_url || null,
    video_url: data.video_url || null,
    thumbnail_url: data.thumbnail_url || null,
    display_order: data.display_order ?? 0,
    is_active: data.is_active !== undefined ? Boolean(data.is_active) : true,
    deleted_at: null,
    created_at: now,
    updated_at: now,
  });
  return findById(id, client);
};

/**
 * @param {number|string} id
 * @param {Object} updates
 * @param {import('knex').Knex} [client=db]
 * @returns {Promise<Object|null>}
 */
const updateById = async (id, updates, client = db) => {
  await client('demo_videos')
    .where({ id })
    .whereNull('deleted_at')
    .update({ ...updates, updated_at: new Date() });
  return findById(id, client);
};

/**
 * Soft-delete a demo video.
 * @param {number|string} id
 * @param {import('knex').Knex} [client=db]
 * @returns {Promise<boolean>}
 */
const softDeleteById = async (id, client = db) => {
  const updated = await client('demo_videos')
    .where({ id })
    .whereNull('deleted_at')
    .update({ deleted_at: new Date(), updated_at: new Date(), is_active: false });
  return updated > 0;
};

/**
 * Next display_order for a hotel.
 * @param {number|string} hotelId
 * @param {import('knex').Knex} [client=db]
 * @returns {Promise<number>}
 */
const nextDisplayOrder = async (hotelId, client = db) => {
  const row = await client('demo_videos')
    .where({ hotel_id: hotelId })
    .whereNull('deleted_at')
    .max('display_order as max_order')
    .first();
  return (Number(row?.max_order) || 0) + 1;
};

module.exports = {
  formatDemoVideo,
  findByHotelId,
  findById,
  create,
  updateById,
  softDeleteById,
  nextDisplayOrder,
};

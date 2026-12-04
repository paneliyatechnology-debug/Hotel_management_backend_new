/**
 * Restaurant menu + order persistence.
 */
const db = require('../database/knex');
const { getAccessibleUrl } = require('../services/uploadService');

const DEFAULT_CATEGORIES = [
  { name: 'Starter', display_order: 1 },
  { name: 'Main Course', display_order: 2 },
  { name: 'Beverages', display_order: 3 },
  { name: 'Desserts', display_order: 4 },
  { name: 'Others', display_order: 5 },
];

const money = (value) => Math.round((Number(value) || 0) * 100) / 100;

/**
 * @param {Object} row
 * @returns {Object|null}
 */
const formatCategory = (row) => {
  if (!row) return null;
  return {
    id: Number(row.id),
    hotel_id: Number(row.hotel_id),
    name: row.name,
    display_order: Number(row.display_order) || 0,
    is_active: Boolean(row.is_active),
    item_count: Number(row.item_count || 0),
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
};

/**
 * @param {Object} row
 * @returns {Promise<Object|null>}
 */
const formatItem = async (row) => {
  if (!row) return null;
  return {
    id: Number(row.id),
    hotel_id: Number(row.hotel_id),
    category_id: Number(row.category_id),
    category_name: row.category_name || null,
    name: row.name,
    description: row.description || '',
    price: money(row.price),
    image_url: row.image_url ? await getAccessibleUrl(row.image_url) : null,
    is_active: Boolean(row.is_active),
    display_order: Number(row.display_order) || 0,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
};

/**
 * Ensure each hotel has the default menu categories.
 * @param {number} hotelId
 * @param {import('knex').Knex} [client=db]
 */
const ensureDefaultCategories = async (hotelId, client = db) => {
  const existing = await client('restaurant_categories')
    .where({ hotel_id: hotelId })
    .whereNull('deleted_at')
    .count('id as total')
    .first();

  if (Number(existing?.total || 0) > 0) return;

  await client('restaurant_categories').insert(
    DEFAULT_CATEGORIES.map((category) => ({
      hotel_id: hotelId,
      name: category.name,
      display_order: category.display_order,
      is_active: true,
    }))
  );
};

/**
 * @param {number} hotelId
 * @param {import('knex').Knex} [client=db]
 */
const listCategories = async (hotelId, client = db) => {
  await ensureDefaultCategories(hotelId, client);

  const rows = await client('restaurant_categories as c')
    .leftJoin('restaurant_menu_items as i', function joinItems() {
      this.on('i.category_id', '=', 'c.id').andOnNull('i.deleted_at');
    })
    .where('c.hotel_id', hotelId)
    .whereNull('c.deleted_at')
    .groupBy('c.id')
    .orderBy([
      { column: 'c.display_order', order: 'asc' },
      { column: 'c.id', order: 'asc' },
    ])
    .select(
      'c.id',
      'c.hotel_id',
      'c.name',
      'c.display_order',
      'c.is_active',
      'c.created_at',
      'c.updated_at',
      client.raw('COUNT(i.id) as item_count')
    );

  return rows.map(formatCategory);
};

/**
 * @param {number} hotelId
 * @param {number} categoryId
 * @param {import('knex').Knex} [client=db]
 */
const findCategoryById = async (hotelId, categoryId, client = db) => {
  const row = await client('restaurant_categories')
    .where({ id: categoryId, hotel_id: hotelId })
    .whereNull('deleted_at')
    .first();
  return formatCategory(row);
};

/**
 * @param {number} hotelId
 * @param {{ category_id?: number|string, search?: string }} [filters]
 * @param {import('knex').Knex} [client=db]
 */
const listMenuItems = async (hotelId, filters = {}, client = db) => {
  let query = client('restaurant_menu_items as i')
    .leftJoin('restaurant_categories as c', 'c.id', 'i.category_id')
    .where('i.hotel_id', hotelId)
    .whereNull('i.deleted_at')
    .select(
      'i.*',
      'c.name as category_name'
    )
    .orderBy([
      { column: 'i.display_order', order: 'asc' },
      { column: 'i.id', order: 'desc' },
    ]);

  if (filters.category_id) {
    query = query.andWhere('i.category_id', Number(filters.category_id));
  }
  if (filters.search) {
    const term = `%${String(filters.search).trim()}%`;
    query = query.andWhere(function searchQ() {
      this.where('i.name', 'like', term).orWhere('i.description', 'like', term);
    });
  }

  const rows = await query;
  return Promise.all(rows.map(formatItem));
};

/**
 * @param {number} hotelId
 * @param {number} itemId
 * @param {import('knex').Knex} [client=db]
 */
const findMenuItemById = async (hotelId, itemId, client = db) => {
  const row = await client('restaurant_menu_items as i')
    .leftJoin('restaurant_categories as c', 'c.id', 'i.category_id')
    .where('i.id', itemId)
    .andWhere('i.hotel_id', hotelId)
    .whereNull('i.deleted_at')
    .select('i.*', 'c.name as category_name')
    .first();
  return formatItem(row);
};

/**
 * @param {Object} payload
 * @param {import('knex').Knex} [client=db]
 */
const createMenuItem = async (payload, client = db) => {
  const [id] = await client('restaurant_menu_items').insert({
    hotel_id: payload.hotel_id,
    category_id: payload.category_id,
    name: payload.name,
    description: payload.description || null,
    price: money(payload.price),
    image_url: payload.image_url || null,
    is_active: payload.is_active !== false,
    display_order: Number(payload.display_order) || 0,
  });
  return findMenuItemById(payload.hotel_id, id, client);
};

/**
 * @param {number} hotelId
 * @param {number} itemId
 * @param {Object} updates
 * @param {import('knex').Knex} [client=db]
 */
const updateMenuItem = async (hotelId, itemId, updates, client = db) => {
  const patch = { updated_at: client.fn.now() };
  if (updates.category_id !== undefined) patch.category_id = updates.category_id;
  if (updates.name !== undefined) patch.name = updates.name;
  if (updates.description !== undefined) patch.description = updates.description;
  if (updates.price !== undefined) patch.price = money(updates.price);
  if (updates.image_url !== undefined) patch.image_url = updates.image_url;
  if (updates.is_active !== undefined) patch.is_active = Boolean(updates.is_active);
  if (updates.display_order !== undefined) patch.display_order = Number(updates.display_order) || 0;

  await client('restaurant_menu_items')
    .where({ id: itemId, hotel_id: hotelId })
    .whereNull('deleted_at')
    .update(patch);

  return findMenuItemById(hotelId, itemId, client);
};

/**
 * @param {number} hotelId
 * @param {number} itemId
 * @param {import('knex').Knex} [client=db]
 */
const softDeleteMenuItem = async (hotelId, itemId, client = db) => {
  await client('restaurant_menu_items')
    .where({ id: itemId, hotel_id: hotelId })
    .whereNull('deleted_at')
    .update({ deleted_at: client.fn.now(), updated_at: client.fn.now() });
  return { id: Number(itemId) };
};

/**
 * @param {number} hotelId
 * @param {Date} from
 * @param {Date} to
 * @param {import('knex').Knex} [client=db]
 */
const summarizeOrdersInRange = async (hotelId, from, to, client = db) => {
  const row = await client('restaurant_orders')
    .where({ hotel_id: hotelId })
    .where('created_at', '>=', from)
    .where('created_at', '<', to)
    .select(
      client.raw('COUNT(id) as total_orders'),
      client.raw('COALESCE(SUM(total_amount), 0) as total_revenue'),
      client.raw('COALESCE(AVG(total_amount), 0) as average_order')
    )
    .first();

  const totalOrders = Number(row?.total_orders || 0);
  const totalRevenue = money(row?.total_revenue);
  const averageOrder = money(row?.average_order);

  return {
    total_orders: totalOrders,
    total_revenue: totalRevenue,
    average_order: averageOrder,
  };
};

module.exports = {
  DEFAULT_CATEGORIES,
  ensureDefaultCategories,
  listCategories,
  findCategoryById,
  listMenuItems,
  findMenuItemById,
  createMenuItem,
  updateMenuItem,
  softDeleteMenuItem,
  summarizeOrdersInRange,
};

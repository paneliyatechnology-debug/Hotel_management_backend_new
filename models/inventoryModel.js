/**
 * Stock inventory persistence (items, vendors, purchase orders).
 */
const db = require('../database/knex');

const money = (value) => Math.round((Number(value) || 0) * 100) / 100;

const DEFAULT_CATEGORIES = ['Beverages', 'Toiletries', 'Housekeeping', 'Kitchen', 'Others'];
const DEFAULT_LOCATIONS = ['Store', 'Kitchen', 'Housekeeping', 'Bar', 'Front Desk'];

/**
 * @param {Object} row
 */
const formatItem = (row) => {
  if (!row) return null;
  const quantity = Number(row.quantity) || 0;
  const reorderLevel = Number(row.reorder_level) || 0;
  const low = quantity <= reorderLevel;
  return {
    id: Number(row.id),
    hotel_id: Number(row.hotel_id),
    name: row.name,
    category: row.category,
    location: row.location,
    quantity,
    unit: row.unit,
    reorder_level: reorderLevel,
    icon_key: row.icon_key || null,
    status: low ? 'Low Stock' : 'In Stock',
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
};

/**
 * @param {Object} row
 */
const formatVendor = (row) => {
  if (!row) return null;
  return {
    id: Number(row.id),
    hotel_id: Number(row.hotel_id),
    name: row.name,
    contact: row.contact || '',
    status: row.status || 'Active',
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
};

/**
 * @param {Object} row
 */
const formatPurchaseOrder = (row) => {
  if (!row) return null;
  return {
    id: Number(row.id),
    hotel_id: Number(row.hotel_id),
    vendor_id: row.vendor_id != null ? Number(row.vendor_id) : null,
    vendor_name: row.vendor_name || null,
    po_number: row.po_number,
    order_date: row.order_date,
    amount: money(row.amount),
    status: row.status || 'Received',
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
};

/**
 * @param {number} hotelId
 * @param {import('knex').Knex} [client=db]
 */
const getFilterOptions = async (hotelId, client = db) => {
  const [categories, locations] = await Promise.all([
    client('inventory_items')
      .where({ hotel_id: hotelId })
      .whereNull('deleted_at')
      .distinct('category')
      .orderBy('category', 'asc')
      .pluck('category'),
    client('inventory_items')
      .where({ hotel_id: hotelId })
      .whereNull('deleted_at')
      .distinct('location')
      .orderBy('location', 'asc')
      .pluck('location'),
  ]);

  const merge = (defaults, values) => {
    const set = new Set([...defaults, ...(values || []).filter(Boolean)]);
    return Array.from(set);
  };

  return {
    categories: merge(DEFAULT_CATEGORIES, categories),
    locations: merge(DEFAULT_LOCATIONS, locations),
  };
};

/**
 * @param {number} hotelId
 * @param {{ search?: string, category?: string, location?: string, page?: number, limit?: number }} [filters]
 * @param {import('knex').Knex} [client=db]
 */
const listItems = async (hotelId, filters = {}, client = db) => {
  const page = Math.max(1, Number(filters.page) || 1);
  const limit = Math.min(50, Math.max(1, Number(filters.limit) || 10));
  const offset = (page - 1) * limit;

  let base = client('inventory_items')
    .where({ hotel_id: hotelId })
    .whereNull('deleted_at');

  if (filters.category) {
    base = base.andWhere('category', String(filters.category).trim());
  }
  if (filters.location) {
    base = base.andWhere('location', String(filters.location).trim());
  }
  if (filters.search) {
    const term = `%${String(filters.search).trim()}%`;
    base = base.andWhere(function searchQ() {
      this.where('name', 'like', term)
        .orWhere('category', 'like', term)
        .orWhere('location', 'like', term);
    });
  }

  const countRow = await base.clone().count({ total: 'id' }).first();
  const total = Number(countRow?.total || 0);

  const rows = await base
    .clone()
    .orderBy([{ column: 'id', order: 'desc' }])
    .limit(limit)
    .offset(offset)
    .select('*');

  return {
    items: rows.map(formatItem),
    meta: {
      page,
      limit,
      total,
      total_pages: Math.max(1, Math.ceil(total / limit)),
    },
  };
};

/**
 * @param {number} hotelId
 * @param {number} itemId
 * @param {import('knex').Knex} [client=db]
 */
const findItemById = async (hotelId, itemId, client = db) => {
  const row = await client('inventory_items')
    .where({ id: itemId, hotel_id: hotelId })
    .whereNull('deleted_at')
    .first();
  return formatItem(row);
};

/**
 * @param {Object} payload
 * @param {import('knex').Knex} [client=db]
 */
const createItem = async (payload, client = db) => {
  const [id] = await client('inventory_items').insert({
    hotel_id: payload.hotel_id,
    name: payload.name,
    category: payload.category || 'Others',
    location: payload.location || 'Store',
    quantity: Math.max(0, Number(payload.quantity) || 0),
    unit: payload.unit || 'Unit',
    reorder_level: Math.max(0, Number(payload.reorder_level) || 10),
    icon_key: payload.icon_key || null,
  });
  return findItemById(payload.hotel_id, id, client);
};

/**
 * @param {number} hotelId
 * @param {number} itemId
 * @param {Object} updates
 * @param {import('knex').Knex} [client=db]
 */
const updateItem = async (hotelId, itemId, updates, client = db) => {
  const patch = { updated_at: client.fn.now() };
  if (updates.name !== undefined) patch.name = updates.name;
  if (updates.category !== undefined) patch.category = updates.category;
  if (updates.location !== undefined) patch.location = updates.location;
  if (updates.quantity !== undefined) patch.quantity = Math.max(0, Number(updates.quantity) || 0);
  if (updates.unit !== undefined) patch.unit = updates.unit;
  if (updates.reorder_level !== undefined) {
    patch.reorder_level = Math.max(0, Number(updates.reorder_level) || 0);
  }
  if (updates.icon_key !== undefined) patch.icon_key = updates.icon_key;

  await client('inventory_items')
    .where({ id: itemId, hotel_id: hotelId })
    .whereNull('deleted_at')
    .update(patch);

  return findItemById(hotelId, itemId, client);
};

/**
 * @param {number} hotelId
 * @param {number} itemId
 * @param {import('knex').Knex} [client=db]
 */
const softDeleteItem = async (hotelId, itemId, client = db) => {
  await client('inventory_items')
    .where({ id: itemId, hotel_id: hotelId })
    .whereNull('deleted_at')
    .update({ deleted_at: client.fn.now(), updated_at: client.fn.now() });
  return { id: Number(itemId) };
};

/**
 * @param {number} hotelId
 * @param {import('knex').Knex} [client=db]
 */
const listVendors = async (hotelId, client = db) => {
  const rows = await client('inventory_vendors')
    .where({ hotel_id: hotelId })
    .whereNull('deleted_at')
    .orderBy('id', 'desc')
    .select('*');
  return rows.map(formatVendor);
};

/**
 * @param {number} hotelId
 * @param {number} vendorId
 * @param {import('knex').Knex} [client=db]
 */
const findVendorById = async (hotelId, vendorId, client = db) => {
  const row = await client('inventory_vendors')
    .where({ id: vendorId, hotel_id: hotelId })
    .whereNull('deleted_at')
    .first();
  return formatVendor(row);
};

/**
 * @param {Object} payload
 * @param {import('knex').Knex} [client=db]
 */
const createVendor = async (payload, client = db) => {
  const [id] = await client('inventory_vendors').insert({
    hotel_id: payload.hotel_id,
    name: payload.name,
    contact: payload.contact || null,
    status: payload.status || 'Active',
  });
  return findVendorById(payload.hotel_id, id, client);
};

/**
 * @param {number} hotelId
 * @param {number} vendorId
 * @param {Object} updates
 * @param {import('knex').Knex} [client=db]
 */
const updateVendor = async (hotelId, vendorId, updates, client = db) => {
  const patch = { updated_at: client.fn.now() };
  if (updates.name !== undefined) patch.name = updates.name;
  if (updates.contact !== undefined) patch.contact = updates.contact;
  if (updates.status !== undefined) patch.status = updates.status;

  await client('inventory_vendors')
    .where({ id: vendorId, hotel_id: hotelId })
    .whereNull('deleted_at')
    .update(patch);

  return findVendorById(hotelId, vendorId, client);
};

/**
 * @param {number} hotelId
 * @param {number} vendorId
 * @param {import('knex').Knex} [client=db]
 */
const softDeleteVendor = async (hotelId, vendorId, client = db) => {
  await client('inventory_vendors')
    .where({ id: vendorId, hotel_id: hotelId })
    .whereNull('deleted_at')
    .update({ deleted_at: client.fn.now(), updated_at: client.fn.now() });
  return { id: Number(vendorId) };
};

/**
 * @param {number} hotelId
 * @param {import('knex').Knex} [client=db]
 */
const nextPoNumber = async (hotelId, client = db) => {
  const row = await client('inventory_purchase_orders')
    .where({ hotel_id: hotelId })
    .count({ total: 'id' })
    .first();
  const next = Number(row?.total || 0) + 1;
  return `PO-${String(next).padStart(3, '0')}`;
};

/**
 * @param {number} hotelId
 * @param {{ limit?: number }} [filters]
 * @param {import('knex').Knex} [client=db]
 */
const listPurchaseOrders = async (hotelId, filters = {}, client = db) => {
  const limit = Math.min(50, Math.max(1, Number(filters.limit) || 10));
  const rows = await client('inventory_purchase_orders as po')
    .leftJoin('inventory_vendors as v', 'v.id', 'po.vendor_id')
    .where('po.hotel_id', hotelId)
    .whereNull('po.deleted_at')
    .orderBy('po.id', 'desc')
    .limit(limit)
    .select('po.*', 'v.name as vendor_name');
  return rows.map(formatPurchaseOrder);
};

/**
 * @param {number} hotelId
 * @param {number} orderId
 * @param {import('knex').Knex} [client=db]
 */
const findPurchaseOrderById = async (hotelId, orderId, client = db) => {
  const row = await client('inventory_purchase_orders as po')
    .leftJoin('inventory_vendors as v', 'v.id', 'po.vendor_id')
    .where('po.id', orderId)
    .andWhere('po.hotel_id', hotelId)
    .whereNull('po.deleted_at')
    .select('po.*', 'v.name as vendor_name')
    .first();
  return formatPurchaseOrder(row);
};

/**
 * @param {Object} payload
 * @param {import('knex').Knex} [client=db]
 */
const createPurchaseOrder = async (payload, client = db) => {
  const poNumber = payload.po_number || (await nextPoNumber(payload.hotel_id, client));
  const [id] = await client('inventory_purchase_orders').insert({
    hotel_id: payload.hotel_id,
    vendor_id: payload.vendor_id || null,
    po_number: poNumber,
    order_date: payload.order_date,
    amount: money(payload.amount),
    status: payload.status || 'Received',
  });
  return findPurchaseOrderById(payload.hotel_id, id, client);
};

/**
 * @param {number} hotelId
 * @param {number} orderId
 * @param {Object} updates
 * @param {import('knex').Knex} [client=db]
 */
const updatePurchaseOrder = async (hotelId, orderId, updates, client = db) => {
  const patch = { updated_at: client.fn.now() };
  if (updates.vendor_id !== undefined) patch.vendor_id = updates.vendor_id;
  if (updates.order_date !== undefined) patch.order_date = updates.order_date;
  if (updates.amount !== undefined) patch.amount = money(updates.amount);
  if (updates.status !== undefined) patch.status = updates.status;

  await client('inventory_purchase_orders')
    .where({ id: orderId, hotel_id: hotelId })
    .whereNull('deleted_at')
    .update(patch);

  return findPurchaseOrderById(hotelId, orderId, client);
};

/**
 * @param {number} hotelId
 * @param {Date} from
 * @param {Date} toExclusive
 * @param {import('knex').Knex} [client=db]
 */
const summarizeSpendInRange = async (hotelId, from, toExclusive, client = db) => {
  const row = await client('inventory_purchase_orders')
    .where({ hotel_id: hotelId })
    .whereNull('deleted_at')
    .where('order_date', '>=', from)
    .where('order_date', '<', toExclusive)
    .select(
      client.raw('COUNT(id) as purchase_order_count'),
      client.raw('COALESCE(SUM(amount), 0) as total_spend')
    )
    .first();

  return {
    purchase_order_count: Number(row?.purchase_order_count || 0),
    total_spend: money(row?.total_spend),
  };
};

/**
 * @param {number} hotelId
 * @param {import('knex').Knex} [client=db]
 */
const summarizeItems = async (hotelId, client = db) => {
  const row = await client('inventory_items')
    .where({ hotel_id: hotelId })
    .whereNull('deleted_at')
    .select(
      client.raw('COUNT(id) as total_items'),
      client.raw('SUM(CASE WHEN quantity <= reorder_level THEN 1 ELSE 0 END) as low_stock')
    )
    .first();

  return {
    total_items: Number(row?.total_items || 0),
    low_stock: Number(row?.low_stock || 0),
  };
};

/**
 * Count items created in a date range (for trend %).
 * @param {number} hotelId
 * @param {Date} from
 * @param {Date} toExclusive
 * @param {import('knex').Knex} [client=db]
 */
const countItemsCreatedInRange = async (hotelId, from, toExclusive, client = db) => {
  const row = await client('inventory_items')
    .where({ hotel_id: hotelId })
    .whereNull('deleted_at')
    .where('created_at', '>=', from)
    .where('created_at', '<', toExclusive)
    .count({ total: 'id' })
    .first();
  return Number(row?.total || 0);
};

module.exports = {
  DEFAULT_CATEGORIES,
  DEFAULT_LOCATIONS,
  getFilterOptions,
  listItems,
  findItemById,
  createItem,
  updateItem,
  softDeleteItem,
  listVendors,
  findVendorById,
  createVendor,
  updateVendor,
  softDeleteVendor,
  listPurchaseOrders,
  findPurchaseOrderById,
  createPurchaseOrder,
  updatePurchaseOrder,
  nextPoNumber,
  summarizeSpendInRange,
  summarizeItems,
  countItemsCreatedInRange,
};

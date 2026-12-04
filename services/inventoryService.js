/**
 * Stock inventory business logic.
 */
const inventoryModel = require('../models/inventoryModel');
const { resolveHotelId } = require('../utils/hotelScope');
const { AppError } = require('../utils/response');
const { HTTP_STATUS } = require('../constants');
const { publishHotelEvent, SOCKET_EVENTS } = require('../sockets/roomSocket');

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * @param {*} value
 * @returns {string|null}
 */
const parseDateOnly = (value) => {
  const text = String(value || '').trim();
  if (!DATE_ONLY.test(text)) return null;
  const [year, month, day] = text.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  const ok = date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
  return ok ? text : null;
};

/**
 * @param {number} current
 * @param {number} previous
 * @returns {number}
 */
const percentChange = (current, previous) => {
  if (!previous) return current > 0 ? 100 : 0;
  return Math.round(((current - previous) / previous) * 1000) / 10;
};

/**
 * Current calendar month + previous calendar month for PO spend KPIs.
 */
const monthWindows = () => {
  const now = new Date();
  const thisStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const nextStart = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  const prevStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const pad = (n) => String(n).padStart(2, '0');
  const toKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  return {
    thisStart: toKey(thisStart),
    nextStart: toKey(nextStart),
    prevStart: toKey(prevStart),
    weekStart: (() => {
      const day = now.getDay();
      const monday = new Date(now);
      monday.setDate(now.getDate() - (day === 0 ? 6 : day - 1));
      return toKey(monday);
    })(),
    prevWeekStart: (() => {
      const day = now.getDay();
      const monday = new Date(now);
      monday.setDate(now.getDate() - (day === 0 ? 6 : day - 1) - 7);
      return toKey(monday);
    })(),
  };
};

/**
 * @param {Object} reqUser
 */
const getOverview = async (reqUser) => {
  const hotelId = resolveHotelId(reqUser);
  const windows = monthWindows();

  const todayExclusive = (() => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  })();

  const [itemsSummary, thisMonth, thisWeekSpend, lastWeekSpend, thisWeekItems, lastWeekItems, filters] =
    await Promise.all([
      inventoryModel.summarizeItems(hotelId),
      inventoryModel.summarizeSpendInRange(hotelId, windows.thisStart, windows.nextStart),
      inventoryModel.summarizeSpendInRange(hotelId, windows.weekStart, todayExclusive),
      inventoryModel.summarizeSpendInRange(hotelId, windows.prevWeekStart, windows.weekStart),
      inventoryModel.countItemsCreatedInRange(hotelId, windows.weekStart, todayExclusive),
      inventoryModel.countItemsCreatedInRange(hotelId, windows.prevWeekStart, windows.weekStart),
      inventoryModel.getFilterOptions(hotelId),
    ]);

  return {
    kpis: {
      total_items: itemsSummary.total_items,
      total_items_change_pct: percentChange(thisWeekItems, lastWeekItems),
      low_stock: itemsSummary.low_stock,
      purchase_order_count: thisMonth.purchase_order_count,
      total_spend: thisMonth.total_spend,
      total_spend_change_pct: percentChange(thisWeekSpend.total_spend, lastWeekSpend.total_spend),
    },
    filters,
  };
};

/**
 * @param {Object} query
 * @param {Object} reqUser
 */
const getItems = async (query = {}, reqUser) => {
  const hotelId = resolveHotelId(reqUser);
  return inventoryModel.listItems(hotelId, query);
};

/**
 * @param {string|number} id
 * @param {Object} reqUser
 */
const getItemById = async (id, reqUser) => {
  const hotelId = resolveHotelId(reqUser);
  const item = await inventoryModel.findItemById(hotelId, Number(id));
  if (!item) throw new AppError('Inventory item not found.', HTTP_STATUS.NOT_FOUND);
  return item;
};

/**
 * @param {Object} body
 * @param {Object} reqUser
 */
const createItem = async (body = {}, reqUser) => {
  const hotelId = resolveHotelId(reqUser);
  const created = await inventoryModel.createItem({
    hotel_id: hotelId,
    name: String(body.name || '').trim(),
    category: String(body.category || 'Others').trim() || 'Others',
    location: String(body.location || 'Store').trim() || 'Store',
    quantity: body.quantity,
    unit: String(body.unit || 'Unit').trim() || 'Unit',
    reorder_level: body.reorder_level,
    icon_key: body.icon_key || null,
  });
  publishHotelEvent(hotelId, SOCKET_EVENTS.INVENTORY_CREATED, {
    id: created?.id,
    name: created?.name,
    quantity: created?.quantity,
    reorder_level: created?.reorder_level,
  });
  publishHotelEvent(hotelId, SOCKET_EVENTS.INVENTORY_UPDATED, {
    id: created?.id,
    action: 'created',
  });
  return created;
};

/**
 * @param {string|number} id
 * @param {Object} body
 * @param {Object} reqUser
 */
const updateItem = async (id, body = {}, reqUser) => {
  const hotelId = resolveHotelId(reqUser);
  const existing = await inventoryModel.findItemById(hotelId, Number(id));
  if (!existing) throw new AppError('Inventory item not found.', HTTP_STATUS.NOT_FOUND);

  const patch = {};
  if (body.name !== undefined) patch.name = String(body.name).trim();
  if (body.category !== undefined) patch.category = String(body.category).trim();
  if (body.location !== undefined) patch.location = String(body.location).trim();
  if (body.quantity !== undefined) patch.quantity = body.quantity;
  if (body.unit !== undefined) patch.unit = String(body.unit).trim();
  if (body.reorder_level !== undefined) patch.reorder_level = body.reorder_level;
  if (body.icon_key !== undefined) patch.icon_key = body.icon_key;

  const updated = await inventoryModel.updateItem(hotelId, Number(id), patch);
  publishHotelEvent(hotelId, SOCKET_EVENTS.INVENTORY_UPDATED, {
    id: Number(id),
    action: 'updated',
    ...patch,
  });
  return updated;
};

/**
 * @param {string|number} id
 * @param {Object} reqUser
 */
const deleteItem = async (id, reqUser) => {
  const hotelId = resolveHotelId(reqUser);
  const existing = await inventoryModel.findItemById(hotelId, Number(id));
  if (!existing) throw new AppError('Inventory item not found.', HTTP_STATUS.NOT_FOUND);
  const deleted = await inventoryModel.softDeleteItem(hotelId, Number(id));
  publishHotelEvent(hotelId, SOCKET_EVENTS.INVENTORY_DELETED, {
    id: Number(id),
    name: existing.name,
  });
  publishHotelEvent(hotelId, SOCKET_EVENTS.INVENTORY_UPDATED, {
    id: Number(id),
    action: 'deleted',
  });
  return deleted;
};

/**
 * @param {Object} reqUser
 */
const getVendors = async (reqUser) => {
  const hotelId = resolveHotelId(reqUser);
  return { vendors: await inventoryModel.listVendors(hotelId) };
};

/**
 * @param {Object} body
 * @param {Object} reqUser
 */
const createVendor = async (body = {}, reqUser) => {
  const hotelId = resolveHotelId(reqUser);
  const created = await inventoryModel.createVendor({
    hotel_id: hotelId,
    name: String(body.name || '').trim(),
    contact: String(body.contact || '').trim(),
    status: body.status === 'Inactive' ? 'Inactive' : 'Active',
  });
  publishHotelEvent(hotelId, SOCKET_EVENTS.INVENTORY_UPDATED, {
    action: 'vendor_created',
    vendor_id: created?.id,
  });
  return created;
};

/**
 * @param {string|number} id
 * @param {Object} body
 * @param {Object} reqUser
 */
const updateVendor = async (id, body = {}, reqUser) => {
  const hotelId = resolveHotelId(reqUser);
  const existing = await inventoryModel.findVendorById(hotelId, Number(id));
  if (!existing) throw new AppError('Vendor not found.', HTTP_STATUS.NOT_FOUND);

  const patch = {};
  if (body.name !== undefined) patch.name = String(body.name).trim();
  if (body.contact !== undefined) patch.contact = String(body.contact).trim();
  if (body.status !== undefined) {
    patch.status = body.status === 'Inactive' ? 'Inactive' : 'Active';
  }
  const updated = await inventoryModel.updateVendor(hotelId, Number(id), patch);
  publishHotelEvent(hotelId, SOCKET_EVENTS.INVENTORY_UPDATED, {
    action: 'vendor_updated',
    vendor_id: Number(id),
  });
  return updated;
};

/**
 * @param {string|number} id
 * @param {Object} reqUser
 */
const deleteVendor = async (id, reqUser) => {
  const hotelId = resolveHotelId(reqUser);
  const existing = await inventoryModel.findVendorById(hotelId, Number(id));
  if (!existing) throw new AppError('Vendor not found.', HTTP_STATUS.NOT_FOUND);
  const deleted = await inventoryModel.softDeleteVendor(hotelId, Number(id));
  publishHotelEvent(hotelId, SOCKET_EVENTS.INVENTORY_UPDATED, {
    action: 'vendor_deleted',
    vendor_id: Number(id),
  });
  return deleted;
};

/**
 * @param {Object} query
 * @param {Object} reqUser
 */
const getPurchaseOrders = async (query = {}, reqUser) => {
  const hotelId = resolveHotelId(reqUser);
  return { purchase_orders: await inventoryModel.listPurchaseOrders(hotelId, query) };
};

/**
 * @param {Object} body
 * @param {Object} reqUser
 */
const createPurchaseOrder = async (body = {}, reqUser) => {
  const hotelId = resolveHotelId(reqUser);
  const orderDate = parseDateOnly(body.order_date);
  if (!orderDate) {
    throw new AppError('order_date must be YYYY-MM-DD.', HTTP_STATUS.BAD_REQUEST);
  }

  let vendorId = body.vendor_id ? Number(body.vendor_id) : null;
  if (vendorId) {
    const vendor = await inventoryModel.findVendorById(hotelId, vendorId);
    if (!vendor) throw new AppError('Vendor not found.', HTTP_STATUS.BAD_REQUEST);
  }

  const created = await inventoryModel.createPurchaseOrder({
    hotel_id: hotelId,
    vendor_id: vendorId,
    order_date: orderDate,
    amount: body.amount,
    status: body.status || 'Received',
    po_number: body.po_number ? String(body.po_number).trim() : undefined,
  });
  publishHotelEvent(hotelId, SOCKET_EVENTS.INVENTORY_UPDATED, {
    action: 'purchase_order_created',
    purchase_order_id: created?.id,
  });
  return created;
};

/**
 * @param {string|number} id
 * @param {Object} body
 * @param {Object} reqUser
 */
const updatePurchaseOrder = async (id, body = {}, reqUser) => {
  const hotelId = resolveHotelId(reqUser);
  const existing = await inventoryModel.findPurchaseOrderById(hotelId, Number(id));
  if (!existing) throw new AppError('Purchase order not found.', HTTP_STATUS.NOT_FOUND);

  const patch = {};
  if (body.vendor_id !== undefined) {
    const vendorId = body.vendor_id ? Number(body.vendor_id) : null;
    if (vendorId) {
      const vendor = await inventoryModel.findVendorById(hotelId, vendorId);
      if (!vendor) throw new AppError('Vendor not found.', HTTP_STATUS.BAD_REQUEST);
    }
    patch.vendor_id = vendorId;
  }
  if (body.order_date !== undefined) {
    const orderDate = parseDateOnly(body.order_date);
    if (!orderDate) {
      throw new AppError('order_date must be YYYY-MM-DD.', HTTP_STATUS.BAD_REQUEST);
    }
    patch.order_date = orderDate;
  }
  if (body.amount !== undefined) patch.amount = body.amount;
  if (body.status !== undefined) patch.status = String(body.status).trim();

  const updated = await inventoryModel.updatePurchaseOrder(hotelId, Number(id), patch);
  publishHotelEvent(hotelId, SOCKET_EVENTS.INVENTORY_UPDATED, {
    action: 'purchase_order_updated',
    purchase_order_id: Number(id),
    ...patch,
  });
  return updated;
};

module.exports = {
  getOverview,
  getItems,
  getItemById,
  createItem,
  updateItem,
  deleteItem,
  getVendors,
  createVendor,
  updateVendor,
  deleteVendor,
  getPurchaseOrders,
  createPurchaseOrder,
  updatePurchaseOrder,
};

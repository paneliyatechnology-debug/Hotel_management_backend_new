/**
 * Restaurant menu + KPI business logic.
 */
const restaurantModel = require('../models/restaurantModel');
const uploadService = require('../services/uploadService');
const { resolveHotelId } = require('../utils/hotelScope');
const { AppError } = require('../utils/response');
const { HTTP_STATUS } = require('../constants');
const { publishHotelEvent, SOCKET_EVENTS } = require('../sockets/roomSocket');

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * @param {*} value
 * @returns {Date|null}
 */
const parseDateOnly = (value) => {
  const text = String(value || '').trim();
  if (!DATE_ONLY.test(text)) return null;
  const [year, month, day] = text.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  const ok = date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
  return ok ? date : null;
};

/**
 * @param {Object} query
 * @returns {{ start: Date, end: Date, startDate: string, endDate: string }}
 */
const resolvePeriod = (query = {}) => {
  const now = new Date();
  let start = parseDateOnly(query.start_date);
  let end = parseDateOnly(query.end_date);

  if (!start || !end) {
    start = new Date(now.getFullYear(), now.getMonth(), 1);
    end = new Date(now.getFullYear(), now.getMonth() + 1, 0);
  }
  if (start > end) {
    throw new AppError('start_date must not be after end_date.', HTTP_STATUS.BAD_REQUEST);
  }

  const endExclusive = new Date(end.getFullYear(), end.getMonth(), end.getDate() + 1);
  const pad = (n) => String(n).padStart(2, '0');
  const toKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

  return {
    start,
    end: endExclusive,
    startDate: toKey(start),
    endDate: toKey(end),
  };
};

/**
 * Previous period of equal length for % change.
 * @param {Date} start
 * @param {Date} endExclusive
 */
const previousPeriod = (start, endExclusive) => {
  const ms = endExclusive.getTime() - start.getTime();
  const prevEnd = start;
  const prevStart = new Date(start.getTime() - ms);
  return { start: prevStart, end: prevEnd };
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
 * @param {Array|Object} files
 * @returns {Object|null}
 */
const findImageFile = (files) => {
  if (!files) return null;
  if (Array.isArray(files)) {
    return files.find((f) => ['image', 'file', 'photo'].includes(String(f.fieldname || '').toLowerCase())) || files[0] || null;
  }
  return files.image?.[0] || files.file?.[0] || files.photo?.[0] || null;
};

/**
 * @param {Array|Object} files
 * @returns {Promise<string|null>}
 */
const uploadMenuImage = async (files) => {
  const file = findImageFile(files);
  if (!file?.buffer) return null;
  try {
    const result = await uploadService.uploadFile(file, 'restaurant-menu/');
    return result?.imageUrl || null;
  } catch (err) {
    throw new AppError(`Failed to upload image: ${err.message}`, HTTP_STATUS.INTERNAL_SERVER_ERROR);
  }
};

/**
 * @param {Object} query
 * @param {Object} reqUser
 */
const getOverview = async (query = {}, reqUser) => {
  const hotelId = resolveHotelId(reqUser);
  const period = resolvePeriod(query);
  const prev = previousPeriod(period.start, period.end);

  const [current, previous, categories] = await Promise.all([
    restaurantModel.summarizeOrdersInRange(hotelId, period.start, period.end),
    restaurantModel.summarizeOrdersInRange(hotelId, prev.start, prev.end),
    restaurantModel.listCategories(hotelId),
  ]);

  return {
    period: {
      start_date: period.startDate,
      end_date: period.endDate,
    },
    kpis: {
      total_orders: current.total_orders,
      total_revenue: current.total_revenue,
      average_order: current.average_order,
      total_orders_change_pct: percentChange(current.total_orders, previous.total_orders),
      total_revenue_change_pct: percentChange(current.total_revenue, previous.total_revenue),
      average_order_change_pct: percentChange(current.average_order, previous.average_order),
    },
    categories,
  };
};

/**
 * @param {Object} reqUser
 */
const getCategories = async (reqUser) => {
  const hotelId = resolveHotelId(reqUser);
  const categories = await restaurantModel.listCategories(hotelId);
  return { categories };
};

/**
 * @param {Object} query
 * @param {Object} reqUser
 */
const getMenuItems = async (query = {}, reqUser) => {
  const hotelId = resolveHotelId(reqUser);
  await restaurantModel.ensureDefaultCategories(hotelId);
  const items = await restaurantModel.listMenuItems(hotelId, {
    category_id: query.category_id,
    search: query.search,
  });
  return { items };
};

/**
 * @param {string|number} id
 * @param {Object} reqUser
 */
const getMenuItemById = async (id, reqUser) => {
  const hotelId = resolveHotelId(reqUser);
  const item = await restaurantModel.findMenuItemById(hotelId, Number(id));
  if (!item) throw new AppError('Menu item not found.', HTTP_STATUS.NOT_FOUND);
  return item;
};

/**
 * @param {Object} body
 * @param {Array|Object} files
 * @param {Object} reqUser
 */
const createMenuItem = async (body = {}, files, reqUser) => {
  const hotelId = resolveHotelId(reqUser);
  const name = String(body.name || '').trim();
  const categoryId = Number(body.category_id);
  const price = Number(body.price);

  if (!name) throw new AppError('Item name is required.', HTTP_STATUS.BAD_REQUEST);
  if (!categoryId || Number.isNaN(categoryId)) {
    throw new AppError('category_id is required.', HTTP_STATUS.BAD_REQUEST);
  }
  if (!Number.isFinite(price) || price < 0) {
    throw new AppError('price must be a non-negative number.', HTTP_STATUS.BAD_REQUEST);
  }

  const category = await restaurantModel.findCategoryById(hotelId, categoryId);
  if (!category) throw new AppError('Category not found.', HTTP_STATUS.NOT_FOUND);

  const uploaded = await uploadMenuImage(files);
  const imageUrl = uploaded || (body.image_url ? String(body.image_url).trim() : null);

  const created = await restaurantModel.createMenuItem({
    hotel_id: hotelId,
    category_id: categoryId,
    name,
    description: String(body.description || '').trim() || null,
    price,
    image_url: imageUrl,
    display_order: body.display_order,
  });
  publishHotelEvent(hotelId, SOCKET_EVENTS.MENU_UPDATED, {
    id: created?.id,
    action: 'created',
    name,
    category_id: categoryId,
    price,
  });
  publishHotelEvent(hotelId, SOCKET_EVENTS.RESTAURANT_UPDATED, {
    action: 'menu_created',
    menu_item_id: created?.id,
  });
  return created;
};

/**
 * @param {string|number} id
 * @param {Object} body
 * @param {Array|Object} files
 * @param {Object} reqUser
 */
const updateMenuItem = async (id, body = {}, files, reqUser) => {
  const hotelId = resolveHotelId(reqUser);
  const existing = await restaurantModel.findMenuItemById(hotelId, Number(id));
  if (!existing) throw new AppError('Menu item not found.', HTTP_STATUS.NOT_FOUND);

  const updates = {};
  if (body.name !== undefined) {
    const name = String(body.name || '').trim();
    if (!name) throw new AppError('Item name is required.', HTTP_STATUS.BAD_REQUEST);
    updates.name = name;
  }
  if (body.category_id !== undefined) {
    const categoryId = Number(body.category_id);
    const category = await restaurantModel.findCategoryById(hotelId, categoryId);
    if (!category) throw new AppError('Category not found.', HTTP_STATUS.NOT_FOUND);
    updates.category_id = categoryId;
  }
  if (body.price !== undefined) {
    const price = Number(body.price);
    if (!Number.isFinite(price) || price < 0) {
      throw new AppError('price must be a non-negative number.', HTTP_STATUS.BAD_REQUEST);
    }
    updates.price = price;
  }
  if (body.description !== undefined) updates.description = String(body.description || '').trim();
  if (body.display_order !== undefined) updates.display_order = body.display_order;
  if (body.is_active !== undefined) {
    updates.is_active = body.is_active === true || body.is_active === 'true' || body.is_active === 1 || body.is_active === '1';
  }

  const uploaded = await uploadMenuImage(files);
  if (uploaded) updates.image_url = uploaded;
  else if (body.image_url !== undefined) updates.image_url = String(body.image_url || '').trim() || null;

  const updated = await restaurantModel.updateMenuItem(hotelId, Number(id), updates);
  publishHotelEvent(hotelId, SOCKET_EVENTS.MENU_UPDATED, {
    id: Number(id),
    action: 'updated',
    ...updates,
  });
  publishHotelEvent(hotelId, SOCKET_EVENTS.RESTAURANT_UPDATED, {
    action: 'menu_updated',
    menu_item_id: Number(id),
  });
  return updated;
};

/**
 * @param {string|number} id
 * @param {Object} reqUser
 */
const deleteMenuItem = async (id, reqUser) => {
  const hotelId = resolveHotelId(reqUser);
  const existing = await restaurantModel.findMenuItemById(hotelId, Number(id));
  if (!existing) throw new AppError('Menu item not found.', HTTP_STATUS.NOT_FOUND);
  const deleted = await restaurantModel.softDeleteMenuItem(hotelId, Number(id));
  publishHotelEvent(hotelId, SOCKET_EVENTS.MENU_UPDATED, {
    id: Number(id),
    action: 'deleted',
    name: existing.name,
  });
  publishHotelEvent(hotelId, SOCKET_EVENTS.RESTAURANT_UPDATED, {
    action: 'menu_deleted',
    menu_item_id: Number(id),
  });
  return deleted;
};

module.exports = {
  getOverview,
  getCategories,
  getMenuItems,
  getMenuItemById,
  createMenuItem,
  updateMenuItem,
  deleteMenuItem,
};

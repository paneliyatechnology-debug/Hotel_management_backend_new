/**
 * HTTP interface for stock Inventory module.
 */
const inventoryService = require('../services/inventoryService');
const { success } = require('../utils/response');
const { HTTP_STATUS, MESSAGES } = require('../constants');

const getOverview = async (req, res, next) => {
  try {
    const data = await inventoryService.getOverview(req.user);
    return success(res, MESSAGES.INVENTORY_OVERVIEW_RETRIEVED_SUCCESS, data);
  } catch (err) {
    next(err);
  }
};

const getItems = async (req, res, next) => {
  try {
    const data = await inventoryService.getItems(req.query, req.user);
    return success(res, MESSAGES.INVENTORY_ITEMS_RETRIEVED_SUCCESS, data);
  } catch (err) {
    next(err);
  }
};

const getItemById = async (req, res, next) => {
  try {
    const data = await inventoryService.getItemById(req.params.id, req.user);
    return success(res, MESSAGES.INVENTORY_ITEM_RETRIEVED_SUCCESS, data);
  } catch (err) {
    next(err);
  }
};

const createItem = async (req, res, next) => {
  try {
    const data = await inventoryService.createItem(req.body, req.user);
    return success(res, MESSAGES.INVENTORY_ITEM_CREATED_SUCCESS, data, HTTP_STATUS.CREATED);
  } catch (err) {
    next(err);
  }
};

const updateItem = async (req, res, next) => {
  try {
    const data = await inventoryService.updateItem(req.params.id, req.body, req.user);
    return success(res, MESSAGES.INVENTORY_ITEM_UPDATED_SUCCESS, data);
  } catch (err) {
    next(err);
  }
};

const deleteItem = async (req, res, next) => {
  try {
    const data = await inventoryService.deleteItem(req.params.id, req.user);
    return success(res, MESSAGES.INVENTORY_ITEM_DELETED_SUCCESS, data);
  } catch (err) {
    next(err);
  }
};

const getVendors = async (req, res, next) => {
  try {
    const data = await inventoryService.getVendors(req.user);
    return success(res, MESSAGES.INVENTORY_VENDORS_RETRIEVED_SUCCESS, data);
  } catch (err) {
    next(err);
  }
};

const createVendor = async (req, res, next) => {
  try {
    const data = await inventoryService.createVendor(req.body, req.user);
    return success(res, MESSAGES.INVENTORY_VENDOR_CREATED_SUCCESS, data, HTTP_STATUS.CREATED);
  } catch (err) {
    next(err);
  }
};

const updateVendor = async (req, res, next) => {
  try {
    const data = await inventoryService.updateVendor(req.params.id, req.body, req.user);
    return success(res, MESSAGES.INVENTORY_VENDOR_UPDATED_SUCCESS, data);
  } catch (err) {
    next(err);
  }
};

const deleteVendor = async (req, res, next) => {
  try {
    const data = await inventoryService.deleteVendor(req.params.id, req.user);
    return success(res, MESSAGES.INVENTORY_VENDOR_DELETED_SUCCESS, data);
  } catch (err) {
    next(err);
  }
};

const getPurchaseOrders = async (req, res, next) => {
  try {
    const data = await inventoryService.getPurchaseOrders(req.query, req.user);
    return success(res, MESSAGES.INVENTORY_PURCHASE_ORDERS_RETRIEVED_SUCCESS, data);
  } catch (err) {
    next(err);
  }
};

const createPurchaseOrder = async (req, res, next) => {
  try {
    const data = await inventoryService.createPurchaseOrder(req.body, req.user);
    return success(res, MESSAGES.INVENTORY_PURCHASE_ORDER_CREATED_SUCCESS, data, HTTP_STATUS.CREATED);
  } catch (err) {
    next(err);
  }
};

const updatePurchaseOrder = async (req, res, next) => {
  try {
    const data = await inventoryService.updatePurchaseOrder(req.params.id, req.body, req.user);
    return success(res, MESSAGES.INVENTORY_PURCHASE_ORDER_UPDATED_SUCCESS, data);
  } catch (err) {
    next(err);
  }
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

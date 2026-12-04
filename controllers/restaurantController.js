/**
 * HTTP interface for Restaurant menu module.
 */
const restaurantService = require('../services/restaurantService');
const { success } = require('../utils/response');
const { HTTP_STATUS, MESSAGES } = require('../constants');

const getOverview = async (req, res, next) => {
  try {
    const data = await restaurantService.getOverview(req.query, req.user);
    return success(res, MESSAGES.RESTAURANT_OVERVIEW_RETRIEVED_SUCCESS, data);
  } catch (err) {
    next(err);
  }
};

const getCategories = async (req, res, next) => {
  try {
    const data = await restaurantService.getCategories(req.user);
    return success(res, MESSAGES.RESTAURANT_CATEGORIES_RETRIEVED_SUCCESS, data);
  } catch (err) {
    next(err);
  }
};

const getMenuItems = async (req, res, next) => {
  try {
    const data = await restaurantService.getMenuItems(req.query, req.user);
    return success(res, MESSAGES.RESTAURANT_MENU_ITEMS_RETRIEVED_SUCCESS, data);
  } catch (err) {
    next(err);
  }
};

const getMenuItemById = async (req, res, next) => {
  try {
    const data = await restaurantService.getMenuItemById(req.params.id, req.user);
    return success(res, MESSAGES.RESTAURANT_MENU_ITEM_RETRIEVED_SUCCESS, data);
  } catch (err) {
    next(err);
  }
};

const createMenuItem = async (req, res, next) => {
  try {
    const data = await restaurantService.createMenuItem(req.body, req.files, req.user);
    return success(res, MESSAGES.RESTAURANT_MENU_ITEM_CREATED_SUCCESS, data, HTTP_STATUS.CREATED);
  } catch (err) {
    next(err);
  }
};

const updateMenuItem = async (req, res, next) => {
  try {
    const data = await restaurantService.updateMenuItem(req.params.id, req.body, req.files, req.user);
    return success(res, MESSAGES.RESTAURANT_MENU_ITEM_UPDATED_SUCCESS, data);
  } catch (err) {
    next(err);
  }
};

const deleteMenuItem = async (req, res, next) => {
  try {
    const data = await restaurantService.deleteMenuItem(req.params.id, req.user);
    return success(res, MESSAGES.RESTAURANT_MENU_ITEM_DELETED_SUCCESS, data);
  } catch (err) {
    next(err);
  }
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

/**
 * HTTP interface for Channel Manager.
 */
const channelManagerService = require('../services/channelManagerService');
const { success } = require('../utils/response');
const { HTTP_STATUS, MESSAGES } = require('../constants');

const getOverview = async (req, res, next) => {
  try {
    const data = await channelManagerService.getOverview(req.user);
    return success(res, MESSAGES.CHANNEL_MANAGER_OVERVIEW_RETRIEVED_SUCCESS, data);
  } catch (err) {
    next(err);
  }
};

const addChannel = async (req, res, next) => {
  try {
    const data = await channelManagerService.addChannel(req.body, req.user);
    return success(res, MESSAGES.CHANNEL_MANAGER_CHANNEL_CREATED_SUCCESS, data, HTTP_STATUS.CREATED);
  } catch (err) {
    next(err);
  }
};

const manageChannel = async (req, res, next) => {
  try {
    const data = await channelManagerService.manageChannel(req.params.id, req.body, req.user);
    return success(res, MESSAGES.CHANNEL_MANAGER_CHANNEL_UPDATED_SUCCESS, data);
  } catch (err) {
    next(err);
  }
};

const saveRoomMappings = async (req, res, next) => {
  try {
    const data = await channelManagerService.saveRoomMappings(req.body, req.user);
    return success(res, MESSAGES.CHANNEL_MANAGER_MAPPINGS_UPDATED_SUCCESS, data);
  } catch (err) {
    next(err);
  }
};

const adjustRate = async (req, res, next) => {
  try {
    const data = await channelManagerService.adjustRate(req.body, req.user);
    return success(res, MESSAGES.CHANNEL_MANAGER_RATE_UPDATED_SUCCESS, data);
  } catch (err) {
    next(err);
  }
};

const closeHotel = async (req, res, next) => {
  try {
    const data = await channelManagerService.closeHotel(req.body, req.user);
    return success(res, MESSAGES.CHANNEL_MANAGER_CLOSE_HOTEL_SUCCESS, data);
  } catch (err) {
    next(err);
  }
};

module.exports = {
  getOverview,
  addChannel,
  manageChannel,
  saveRoomMappings,
  adjustRate,
  closeHotel,
};

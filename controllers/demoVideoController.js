/**
 * HTTP interface for Help Center demo videos.
 */
const demoVideoService = require('../services/demoVideoService');
const { success } = require('../utils/response');
const { HTTP_STATUS, MESSAGES } = require('../constants');

const getDemoVideos = async (req, res, next) => {
  try {
    const data = await demoVideoService.getDemoVideos(req.query, req.user);
    return success(res, MESSAGES.DEMO_VIDEOS_RETRIEVED_SUCCESS, data);
  } catch (err) {
    next(err);
  }
};

const getDemoVideoById = async (req, res, next) => {
  try {
    const data = await demoVideoService.getDemoVideoById(req.params.id, req.user);
    return success(res, MESSAGES.DEMO_VIDEO_RETRIEVED_SUCCESS, data);
  } catch (err) {
    next(err);
  }
};

const createDemoVideo = async (req, res, next) => {
  try {
    const data = await demoVideoService.createDemoVideo(req.body, req.files, req.user);
    return success(res, MESSAGES.DEMO_VIDEO_CREATED_SUCCESS, data, HTTP_STATUS.CREATED);
  } catch (err) {
    next(err);
  }
};

const updateDemoVideo = async (req, res, next) => {
  try {
    const data = await demoVideoService.updateDemoVideo(req.params.id, req.body, req.files, req.user);
    return success(res, MESSAGES.DEMO_VIDEO_UPDATED_SUCCESS, data);
  } catch (err) {
    next(err);
  }
};

const deleteDemoVideo = async (req, res, next) => {
  try {
    const data = await demoVideoService.deleteDemoVideo(req.params.id, req.user);
    return success(res, MESSAGES.DEMO_VIDEO_DELETED_SUCCESS, data);
  } catch (err) {
    next(err);
  }
};

module.exports = {
  getDemoVideos,
  getDemoVideoById,
  createDemoVideo,
  updateDemoVideo,
  deleteDemoVideo,
};

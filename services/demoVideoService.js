/**
 * Demo video business logic for the hotel Help Center.
 */
const demoVideoModel = require('../models/demoVideoModel');
const uploadService = require('./uploadService');
const { AppError } = require('../utils/response');
const { resolveHotelId } = require('../utils/hotelScope');
const { HTTP_STATUS, ROLE_CODES } = require('../constants');

const toBoolean = (value) => value === true || value === 'true' || value === 1 || value === '1';

const THUMB_FIELDS = ['thumbnail', 'thumbnail_image', 'image'];
const VIDEO_FIELDS = ['video', 'video_file'];

/**
 * @param {Array|Object} files
 * @param {string[]} fieldNames
 * @returns {Object|null}
 */
const findFileByFields = (files, fieldNames) => {
  if (!files) return null;
  if (Array.isArray(files)) {
    return (
      files.find((f) => fieldNames.includes(String(f.fieldname || '').toLowerCase())) || null
    );
  }
  for (const name of fieldNames) {
    if (files[name]?.[0]) return files[name][0];
  }
  return null;
};

/**
 * Prefer explicit thumbnail fields; fall back to a generic `file` only when it is an image.
 * @param {Array|Object} files
 * @returns {Object|null}
 */
const findThumbnailFile = (files) => {
  const explicit = findFileByFields(files, THUMB_FIELDS);
  if (explicit) return explicit;
  const generic = findFileByFields(files, ['file']);
  if (generic && String(generic.mimetype || '').startsWith('image/')) return generic;
  return null;
};

/**
 * Prefer explicit video fields; fall back to a generic `file` only when it is a video.
 * @param {Array|Object} files
 * @returns {Object|null}
 */
const findVideoFile = (files) => {
  const explicit = findFileByFields(files, VIDEO_FIELDS);
  if (explicit) return explicit;
  const generic = findFileByFields(files, ['file']);
  if (generic && String(generic.mimetype || '').startsWith('video/')) return generic;
  return null;
};

/**
 * @param {Array|Object} files
 * @returns {Promise<string|null>}
 */
const uploadThumbnail = async (files) => {
  const file = findThumbnailFile(files);
  if (!file?.buffer) return null;
  try {
    const result = await uploadService.uploadFile(file, 'demo-videos/');
    return result?.imageUrl || null;
  } catch (err) {
    throw new AppError(`Failed to upload thumbnail: ${err.message}`, HTTP_STATUS.INTERNAL_SERVER_ERROR);
  }
};

/**
 * @param {Array|Object} files
 * @returns {Promise<string|null>}
 */
const uploadVideoFile = async (files) => {
  const file = findVideoFile(files);
  if (!file?.buffer) return null;
  try {
    const result = await uploadService.uploadFile(file, 'demo-videos/');
    return result?.imageUrl || null;
  } catch (err) {
    throw new AppError(`Failed to upload video: ${err.message}`, HTTP_STATUS.INTERNAL_SERVER_ERROR);
  }
};

/**
 * @param {Object} video
 * @param {Object} reqUser
 */
const assertHotelAccess = (video, reqUser) => {
  if (!video) {
    throw new AppError('Demo video not found.', HTTP_STATUS.NOT_FOUND);
  }
  if (reqUser.role === ROLE_CODES.SUPER_ADMIN) return;
  const hotelId = Number(reqUser.hotel_id);
  if (!hotelId || Number(video.hotel_id) !== hotelId) {
    throw new AppError('Demo video not found.', HTTP_STATUS.NOT_FOUND);
  }
};

/**
 * @param {Object} query
 * @param {Object} reqUser
 * @returns {Promise<{ videos: Object[] }>}
 */
const getDemoVideos = async (_query = {}, reqUser) => {
  const hotelId = resolveHotelId(reqUser);
  const includeInactive =
    reqUser.role === ROLE_CODES.HOTEL_ADMIN || reqUser.role === ROLE_CODES.SUPER_ADMIN;
  const videos = await demoVideoModel.findByHotelId(hotelId, { includeInactive });
  return { videos };
};

/**
 * @param {number|string} id
 * @param {Object} reqUser
 * @returns {Promise<Object>}
 */
const getDemoVideoById = async (id, reqUser) => {
  const video = await demoVideoModel.findById(id);
  assertHotelAccess(video, reqUser);
  return video;
};

/**
 * @param {Object} payload
 * @param {Array|Object} files
 * @param {Object} reqUser
 * @returns {Promise<Object>}
 */
const createDemoVideo = async (payload, files, reqUser) => {
  if (!reqUser) {
    throw new AppError('Authentication required.', HTTP_STATUS.UNAUTHORIZED);
  }
  // Write access is enforced by authorizePermission('settings.update') on the route.

  const hotelId = resolveHotelId(reqUser);
  const title = String(payload.title || '').trim();
  if (!title) {
    throw new AppError('Title is required.', HTTP_STATUS.BAD_REQUEST, [
      { field: 'title', message: 'Title is required.' },
    ]);
  }

  const duration = Number(payload.duration_minutes);
  if (!Number.isFinite(duration) || duration < 1 || duration > 300) {
    throw new AppError('duration_minutes must be between 1 and 300.', HTTP_STATUS.BAD_REQUEST, [
      { field: 'duration_minutes', message: 'duration_minutes must be between 1 and 300.' },
    ]);
  }

  const youtubeUrl = String(payload.youtube_url || '').trim();
  const uploadedVideoUrl = await uploadVideoFile(files);
  const videoUrl = uploadedVideoUrl || String(payload.video_url || '').trim();
  if (!youtubeUrl && !videoUrl) {
    throw new AppError(
      'Provide a youtube_url, video_url, or upload a video file.',
      HTTP_STATUS.BAD_REQUEST,
      [{ field: 'youtube_url', message: 'Provide a youtube_url, video_url, or upload a video file.' }]
    );
  }

  const thumbnailUrl =
    (await uploadThumbnail(files)) || String(payload.thumbnail_url || '').trim() || null;
  const displayOrder =
    payload.display_order !== undefined && payload.display_order !== ''
      ? Number(payload.display_order)
      : await demoVideoModel.nextDisplayOrder(hotelId);

  return demoVideoModel.create({
    hotel_id: hotelId,
    title,
    duration_minutes: Math.floor(duration),
    youtube_url: youtubeUrl || null,
    video_url: videoUrl || null,
    thumbnail_url: thumbnailUrl,
    display_order: Number.isFinite(displayOrder) ? displayOrder : 0,
    is_active: payload.is_active === undefined ? true : toBoolean(payload.is_active),
  });
};

/**
 * @param {number|string} id
 * @param {Object} payload
 * @param {Array|Object} files
 * @param {Object} reqUser
 * @returns {Promise<Object>}
 */
const updateDemoVideo = async (id, payload, files, reqUser) => {
  if (!reqUser) {
    throw new AppError('Authentication required.', HTTP_STATUS.UNAUTHORIZED);
  }

  const existing = await demoVideoModel.findById(id);
  assertHotelAccess(existing, reqUser);

  const updates = {};
  if (payload.title !== undefined) {
    const title = String(payload.title || '').trim();
    if (!title) {
      throw new AppError('Title cannot be empty.', HTTP_STATUS.BAD_REQUEST, [
        { field: 'title', message: 'Title cannot be empty.' },
      ]);
    }
    updates.title = title;
  }

  if (payload.duration_minutes !== undefined && payload.duration_minutes !== '') {
    const duration = Number(payload.duration_minutes);
    if (!Number.isFinite(duration) || duration < 1 || duration > 300) {
      throw new AppError('duration_minutes must be between 1 and 300.', HTTP_STATUS.BAD_REQUEST, [
        { field: 'duration_minutes', message: 'duration_minutes must be between 1 and 300.' },
      ]);
    }
    updates.duration_minutes = Math.floor(duration);
  }

  if (payload.youtube_url !== undefined) {
    updates.youtube_url = String(payload.youtube_url || '').trim() || null;
  }

  const uploadedVideoUrl = await uploadVideoFile(files);
  if (uploadedVideoUrl) {
    updates.video_url = uploadedVideoUrl;
  } else if (payload.video_url !== undefined) {
    updates.video_url = String(payload.video_url || '').trim() || null;
  }

  const nextYoutube = updates.youtube_url !== undefined ? updates.youtube_url : existing.youtube_url;
  const nextVideo = updates.video_url !== undefined ? updates.video_url : existing.video_url;
  if (!nextYoutube && !nextVideo) {
    throw new AppError(
      'Provide a youtube_url, video_url, or upload a video file.',
      HTTP_STATUS.BAD_REQUEST
    );
  }

  if (payload.display_order !== undefined && payload.display_order !== '') {
    updates.display_order = Number(payload.display_order) || 0;
  }
  if (payload.is_active !== undefined) {
    updates.is_active = toBoolean(payload.is_active);
  }

  const uploaded = await uploadThumbnail(files);
  if (uploaded) updates.thumbnail_url = uploaded;
  else if (payload.thumbnail_url !== undefined) {
    updates.thumbnail_url = String(payload.thumbnail_url || '').trim() || null;
  }

  if (Object.keys(updates).length === 0) {
    throw new AppError('Send at least one field to update.', HTTP_STATUS.BAD_REQUEST);
  }

  return demoVideoModel.updateById(id, updates);
};

/**
 * @param {number|string} id
 * @param {Object} reqUser
 * @returns {Promise<{ id: number }>}
 */
const deleteDemoVideo = async (id, reqUser) => {
  if (!reqUser) {
    throw new AppError('Authentication required.', HTTP_STATUS.UNAUTHORIZED);
  }
  const existing = await demoVideoModel.findById(id);
  assertHotelAccess(existing, reqUser);
  const ok = await demoVideoModel.softDeleteById(id);
  if (!ok) throw new AppError('Demo video not found.', HTTP_STATUS.NOT_FOUND);
  return { id: Number(id) };
};

module.exports = {
  getDemoVideos,
  getDemoVideoById,
  createDemoVideo,
  updateDemoVideo,
  deleteDemoVideo,
};

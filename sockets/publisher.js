/**
 * Lightweight hotel/user emit helpers.
 * Separated from roomSocket so services can emit without importing
 * authenticateUser → roleService → roomSocket (circular).
 */
const { SOCKET_EVENTS, buildSocketPayload } = require('../constants/socketEvents');

let io = null;
let scheduleHotelDashboardFn = null;

const hotelChannel = (hotelId) => `hotel:${Number(hotelId)}`;
const userChannel = (userId) => `user:${Number(userId)}`;

/**
 * Called once from attachRoomSocket after the Server is created.
 * @param {import('socket.io').Server} server
 * @param {{ scheduleHotelDashboard?: Function }} [hooks]
 */
const bindSocketServer = (server, hooks = {}) => {
  io = server;
  if (typeof hooks.scheduleHotelDashboard === 'function') {
    scheduleHotelDashboardFn = hooks.scheduleHotelDashboard;
  }
};

const clearSocketServer = () => {
  io = null;
  scheduleHotelDashboardFn = null;
};

/**
 * @param {number|string} hotelId
 * @param {string} event
 * @param {Object} data
 * @param {{ refreshDashboard?: boolean }} [options]
 */
const publishHotelEvent = (hotelId, event, data = {}, options = {}) => {
  if (!io || !hotelId || !event) return;
  const hotel_id = Number(hotelId);
  const timestamp = new Date().toISOString();
  const flat = data && typeof data === 'object' && !Array.isArray(data) ? data : { value: data };
  const { refreshDashboard = false, ...extra } = options || {};
  io.to(hotelChannel(hotel_id)).emit(event, {
    ...flat,
    hotel_id: flat.hotel_id != null ? flat.hotel_id : hotel_id,
    event,
    timestamp,
    data: flat,
    ...extra,
  });
  if (refreshDashboard && scheduleHotelDashboardFn) {
    scheduleHotelDashboardFn(hotel_id);
  }
};

/**
 * @param {number|string} userId
 * @param {string} event
 * @param {Object} data
 */
const publishUserEvent = (userId, event, data = {}) => {
  if (!io || !userId || !event) return;
  const flat = data && typeof data === 'object' && !Array.isArray(data) ? data : { value: data };
  io.to(userChannel(userId)).emit(event, {
    ...buildSocketPayload(event, flat.hotel_id || null, flat),
    ...flat,
  });
};

const getIo = () => io;

module.exports = {
  bindSocketServer,
  clearSocketServer,
  publishHotelEvent,
  publishUserEvent,
  hotelChannel,
  userChannel,
  getIo,
  SOCKET_EVENTS,
};

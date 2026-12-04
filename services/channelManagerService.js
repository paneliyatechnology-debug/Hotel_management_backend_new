/**
 * Channel Manager business logic.
 */
const channelManagerModel = require('../models/channelManagerModel');
const { resolveHotelId } = require('../utils/hotelScope');
const { AppError } = require('../utils/response');
const { HTTP_STATUS } = require('../constants');
const { publishHotelEvent, SOCKET_EVENTS } = require('../sockets/roomSocket');

/**
 * Relative "10 mins ago" style label.
 * @param {string|Date|null} value
 */
const formatRelativeSync = (value) => {
  if (!value) return 'Never';
  const ts = new Date(value).getTime();
  if (Number.isNaN(ts)) return 'Never';
  const mins = Math.max(0, Math.round((Date.now() - ts) / 60000));
  if (mins < 1) return 'Just now';
  if (mins === 1) return '1 min ago';
  if (mins < 60) return `${mins} mins ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} hr${hours === 1 ? '' : 's'} ago`;
  const days = Math.round(hours / 24);
  return `${days} day${days === 1 ? '' : 's'} ago`;
};

/**
 * @param {Object} channel
 */
const decorateChannel = (channel) => ({
  ...channel,
  last_sync_label: formatRelativeSync(channel.last_synced_at),
  sync_status: channel.status === 'Connected' ? 'Synced' : channel.status,
});

/**
 * @param {Object} reqUser
 */
const getOverview = async (reqUser) => {
  const hotelId = resolveHotelId(reqUser);
  const [channels, mapping, settings, bookingsClosed] = await Promise.all([
    channelManagerModel.listChannels(hotelId),
    channelManagerModel.getRoomMappingMatrix(hotelId),
    channelManagerModel.getSettings(hotelId),
    channelManagerModel.getBookingsClosed(hotelId),
  ]);

  const decorated = channels.map(decorateChannel);

  return {
    channels: decorated,
    room_mapping: mapping,
    sync_rows: decorated.map((ch) => ({
      id: ch.id,
      ota_platform: ch.name,
      provider_key: ch.provider_key,
      status: ch.sync_status,
      last_sync: ch.last_sync_label,
      rate_plan: ch.rate_plan,
      inventory: ch.inventory_status,
    })),
    settings,
    bookings_closed: bookingsClosed,
  };
};

/**
 * @param {Object} body
 * @param {Object} reqUser
 */
const addChannel = async (body = {}, reqUser) => {
  const hotelId = resolveHotelId(reqUser);
  const name = String(body.name || '').trim();
  if (!name) throw new AppError('Channel name is required.', HTTP_STATUS.BAD_REQUEST);

  const channel = await channelManagerModel.createChannel({
    hotel_id: hotelId,
    name,
    provider_key: body.provider_key || name,
    rate_plan: body.rate_plan || 'BAR',
  });

  // Refresh mappings for new channel
  await channelManagerModel.getRoomMappingMatrix(hotelId);
  const decorated = decorateChannel(channel);
  publishHotelEvent(hotelId, SOCKET_EVENTS.CHANNEL_UPDATED, {
    action: 'channel_created',
    id: decorated.id,
    name: decorated.name,
    status: decorated.status,
  });
  return decorated;
};

/**
 * @param {string|number} id
 * @param {Object} body
 * @param {Object} reqUser
 */
const manageChannel = async (id, body = {}, reqUser) => {
  const hotelId = resolveHotelId(reqUser);
  const existing = await channelManagerModel.findChannelById(hotelId, Number(id));
  if (!existing) throw new AppError('Channel not found.', HTTP_STATUS.NOT_FOUND);

  const channel = await channelManagerModel.updateChannel(hotelId, Number(id), {
    status: body.status,
    rate_plan: body.rate_plan,
    inventory_status: body.inventory_status,
    is_active: body.is_active,
    name: body.name,
    touch_sync: body.resync !== false,
  });
  const decorated = decorateChannel(channel);
  publishHotelEvent(hotelId, SOCKET_EVENTS.CHANNEL_UPDATED, {
    action: 'channel_updated',
    id: decorated.id,
    name: decorated.name,
    status: decorated.status,
    inventory_status: decorated.inventory_status,
  });
  return decorated;
};

/**
 * @param {Object} body
 * @param {Object} reqUser
 */
const saveRoomMappings = async (body = {}, reqUser) => {
  const hotelId = resolveHotelId(reqUser);
  const entries = Array.isArray(body.mappings) ? body.mappings : [];
  if (!entries.length) {
    throw new AppError('mappings array is required.', HTTP_STATUS.BAD_REQUEST);
  }
  const mappings = await channelManagerModel.upsertRoomMappings(hotelId, entries);
  publishHotelEvent(hotelId, SOCKET_EVENTS.CHANNEL_UPDATED, {
    action: 'mappings_updated',
    count: Array.isArray(entries) ? entries.length : 0,
  });
  return mappings;
};

/**
 * @param {Object} body
 * @param {Object} reqUser
 */
const adjustRate = async (body = {}, reqUser) => {
  const hotelId = resolveHotelId(reqUser);
  const rate = Number(body.adjusted_rate);
  if (!Number.isFinite(rate) || rate < 0) {
    throw new AppError('adjusted_rate must be a non-negative number.', HTTP_STATUS.BAD_REQUEST);
  }

  const roomTypeId =
    body.room_type_id === '' || body.room_type_id == null || body.room_type_id === 'all'
      ? null
      : Number(body.room_type_id);

  const [settings, channels] = await Promise.all([
    channelManagerModel.updateSettings(hotelId, {
      adjusted_rate: rate,
      room_type_id: roomTypeId,
      rate_updated: true,
    }),
    channelManagerModel.touchAllChannelSyncs(hotelId),
  ]);

  const result = {
    settings,
    channels: channels.map(decorateChannel),
    message: 'Updated for all connected OTAs',
  };
  publishHotelEvent(hotelId, SOCKET_EVENTS.CHANNEL_UPDATED, {
    action: 'rate_adjusted',
    adjusted_rate: rate,
    room_type_id: roomTypeId,
  });
  return result;
};

/**
 * @param {Object} body
 * @param {Object} reqUser
 */
const closeHotel = async (body = {}, reqUser) => {
  const hotelId = resolveHotelId(reqUser);
  const closed = body.closed === undefined ? true : Boolean(body.closed);
  const result = await channelManagerModel.setBookingsClosed(hotelId, closed);

  if (closed) {
    const channels = await channelManagerModel.listChannels(hotelId);
    await Promise.all(
      channels.map((ch) =>
        channelManagerModel.updateChannel(hotelId, ch.id, {
          inventory_status: 'Closed',
          touch_sync: true,
        })
      )
    );
  } else {
    await channelManagerModel.touchAllChannelSyncs(hotelId);
  }

  const payload = {
    ...result,
    message: closed
      ? 'Hotel closed on all connected OTAs.'
      : 'Hotel reopened for OTA bookings.',
  };
  publishHotelEvent(hotelId, SOCKET_EVENTS.CHANNEL_UPDATED, {
    action: closed ? 'bookings_closed' : 'bookings_opened',
    bookings_closed: closed,
  });
  return payload;
};

module.exports = {
  getOverview,
  addChannel,
  manageChannel,
  saveRoomMappings,
  adjustRate,
  closeHotel,
};

/**
 * Channel Manager persistence.
 */
const db = require('../database/knex');

const DEFAULT_CHANNELS = [
  { provider_key: 'makemytrip', name: 'MakeMyTrip' },
  { provider_key: 'goibibo', name: 'Goibibo' },
  { provider_key: 'booking_com', name: 'Booking.com' },
  { provider_key: 'others', name: 'Others' },
];

const money = (value) => Math.round((Number(value) || 0) * 100) / 100;

/**
 * @param {Object} row
 */
const formatChannel = (row) => {
  if (!row) return null;
  return {
    id: Number(row.id),
    hotel_id: Number(row.hotel_id),
    provider_key: row.provider_key,
    name: row.name,
    status: row.status || 'Connected',
    rate_plan: row.rate_plan || 'BAR',
    inventory_status: row.inventory_status || 'Available',
    last_synced_at: row.last_synced_at || null,
    is_active: Boolean(row.is_active),
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
};

/**
 * @param {number} hotelId
 * @param {import('knex').Knex} [client=db]
 */
const ensureDefaultChannels = async (hotelId, client = db) => {
  const existing = await client('channel_manager_channels')
    .where({ hotel_id: hotelId })
    .whereNull('deleted_at')
    .select('provider_key');
  const have = new Set(existing.map((row) => row.provider_key));
  const missing = DEFAULT_CHANNELS.filter((channel) => !have.has(channel.provider_key));
  if (!missing.length) return;

  const now = client.fn.now();
  for (const channel of missing) {
    try {
      await client('channel_manager_channels').insert({
        hotel_id: hotelId,
        provider_key: channel.provider_key,
        name: channel.name,
        status: 'Connected',
        rate_plan: 'BAR',
        inventory_status: 'Available',
        last_synced_at: now,
        is_active: true,
      });
    } catch (err) {
      // Concurrent seed / unique race — ignore duplicate.
      if (err?.code !== 'ER_DUP_ENTRY') throw err;
    }
  }
};

/**
 * @param {number} hotelId
 * @param {import('knex').Knex} [client=db]
 */
const ensureSettings = async (hotelId, client = db) => {
  const row = await client('channel_manager_settings').where({ hotel_id: hotelId }).first();
  if (row) return row;
  const [id] = await client('channel_manager_settings').insert({
    hotel_id: hotelId,
    adjusted_rate: 10000,
    room_type_id: null,
    rate_updated: false,
  });
  return client('channel_manager_settings').where({ id }).first();
};

/**
 * @param {number} hotelId
 * @param {import('knex').Knex} [client=db]
 */
const listChannels = async (hotelId, client = db) => {
  await ensureDefaultChannels(hotelId, client);
  const rows = await client('channel_manager_channels')
    .where({ hotel_id: hotelId })
    .whereNull('deleted_at')
    .orderBy('id', 'asc')
    .select('*');
  return rows.map(formatChannel);
};

/**
 * @param {number} hotelId
 * @param {number} channelId
 * @param {import('knex').Knex} [client=db]
 */
const findChannelById = async (hotelId, channelId, client = db) => {
  const row = await client('channel_manager_channels')
    .where({ id: channelId, hotel_id: hotelId })
    .whereNull('deleted_at')
    .first();
  return formatChannel(row);
};

/**
 * @param {Object} payload
 * @param {import('knex').Knex} [client=db]
 */
const createChannel = async (payload, client = db) => {
  const providerKey = String(payload.provider_key || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '') || `custom_${Date.now()}`;

  const existing = await client('channel_manager_channels')
    .where({ hotel_id: payload.hotel_id, provider_key: providerKey })
    .whereNull('deleted_at')
    .first();

  if (existing) {
    await client('channel_manager_channels')
      .where({ id: existing.id })
      .update({
        name: payload.name || existing.name,
        status: 'Connected',
        is_active: true,
        last_synced_at: client.fn.now(),
        updated_at: client.fn.now(),
        deleted_at: null,
      });
    return findChannelById(payload.hotel_id, existing.id, client);
  }

  const [id] = await client('channel_manager_channels').insert({
    hotel_id: payload.hotel_id,
    provider_key: providerKey,
    name: payload.name,
    status: 'Connected',
    rate_plan: payload.rate_plan || 'BAR',
    inventory_status: 'Available',
    last_synced_at: client.fn.now(),
    is_active: true,
  });
  return findChannelById(payload.hotel_id, id, client);
};

/**
 * @param {number} hotelId
 * @param {number} channelId
 * @param {Object} updates
 * @param {import('knex').Knex} [client=db]
 */
const updateChannel = async (hotelId, channelId, updates, client = db) => {
  const patch = { updated_at: client.fn.now() };
  if (updates.name !== undefined) patch.name = updates.name;
  if (updates.status !== undefined) patch.status = updates.status;
  if (updates.rate_plan !== undefined) patch.rate_plan = updates.rate_plan;
  if (updates.inventory_status !== undefined) patch.inventory_status = updates.inventory_status;
  if (updates.is_active !== undefined) patch.is_active = Boolean(updates.is_active);
  if (updates.touch_sync) patch.last_synced_at = client.fn.now();

  await client('channel_manager_channels')
    .where({ id: channelId, hotel_id: hotelId })
    .whereNull('deleted_at')
    .update(patch);

  return findChannelById(hotelId, channelId, client);
};

/**
 * @param {number} hotelId
 * @param {import('knex').Knex} [client=db]
 */
const listRoomTypes = async (hotelId, client = db) => {
  const rows = await client('room_types')
    .where({ hotel_id: hotelId })
    .whereNull('deleted_at')
    .orderBy('id', 'asc')
    .select('id', 'name');
  return rows.map((row) => ({
    id: Number(row.id),
    name: row.name,
  }));
};

/**
 * Auto-fill missing mappings with the PMS room type name.
 * @param {number} hotelId
 * @param {import('knex').Knex} [client=db]
 */
const ensureDefaultMappings = async (hotelId, client = db) => {
  const [channels, roomTypes] = await Promise.all([
    listChannels(hotelId, client),
    listRoomTypes(hotelId, client),
  ]);
  if (!channels.length || !roomTypes.length) return;

  const existing = await client('channel_manager_room_mappings')
    .where({ hotel_id: hotelId })
    .select('room_type_id', 'channel_id');

  const have = new Set(existing.map((r) => `${r.room_type_id}:${r.channel_id}`));
  const inserts = [];
  for (const room of roomTypes) {
    for (const channel of channels) {
      const key = `${room.id}:${channel.id}`;
      if (have.has(key)) continue;
      inserts.push({
        hotel_id: hotelId,
        room_type_id: room.id,
        channel_id: channel.id,
        mapped_name: room.name,
      });
    }
  }
  if (inserts.length) {
    await client('channel_manager_room_mappings').insert(inserts);
  }
};

/**
 * @param {number} hotelId
 * @param {import('knex').Knex} [client=db]
 */
const getRoomMappingMatrix = async (hotelId, client = db) => {
  await ensureDefaultMappings(hotelId, client);
  const [channels, roomTypes, rows] = await Promise.all([
    listChannels(hotelId, client),
    listRoomTypes(hotelId, client),
    client('channel_manager_room_mappings').where({ hotel_id: hotelId }).select('*'),
  ]);

  const map = {};
  for (const room of roomTypes) {
    map[room.id] = {};
    for (const channel of channels) {
      map[room.id][channel.id] = room.name;
    }
  }
  for (const row of rows) {
    if (!map[row.room_type_id]) map[row.room_type_id] = {};
    map[row.room_type_id][row.channel_id] = row.mapped_name;
  }

  return { channels, room_types: roomTypes, mappings: map };
};

/**
 * @param {number} hotelId
 * @param {Array<{ room_type_id: number, channel_id: number, mapped_name: string }>} entries
 * @param {import('knex').Knex} [client=db]
 */
const upsertRoomMappings = async (hotelId, entries, client = db) => {
  for (const entry of entries) {
    const roomTypeId = Number(entry.room_type_id);
    const channelId = Number(entry.channel_id);
    const mappedName = String(entry.mapped_name || '').trim();
    if (!roomTypeId || !channelId || !mappedName) continue;

    const existing = await client('channel_manager_room_mappings')
      .where({
        hotel_id: hotelId,
        room_type_id: roomTypeId,
        channel_id: channelId,
      })
      .first();

    if (existing) {
      await client('channel_manager_room_mappings')
        .where({ id: existing.id })
        .update({ mapped_name: mappedName, updated_at: client.fn.now() });
    } else {
      await client('channel_manager_room_mappings').insert({
        hotel_id: hotelId,
        room_type_id: roomTypeId,
        channel_id: channelId,
        mapped_name: mappedName,
      });
    }
  }
  return getRoomMappingMatrix(hotelId, client);
};

/**
 * @param {number} hotelId
 * @param {import('knex').Knex} [client=db]
 */
const getSettings = async (hotelId, client = db) => {
  const row = await ensureSettings(hotelId, client);
  return {
    hotel_id: hotelId,
    adjusted_rate: money(row.adjusted_rate),
    room_type_id: row.room_type_id != null ? Number(row.room_type_id) : null,
    rate_updated: Boolean(row.rate_updated),
  };
};

/**
 * @param {number} hotelId
 * @param {{ adjusted_rate?: number, room_type_id?: number|null, rate_updated?: boolean }} updates
 * @param {import('knex').Knex} [client=db]
 */
const updateSettings = async (hotelId, updates, client = db) => {
  await ensureSettings(hotelId, client);
  const patch = { updated_at: client.fn.now() };
  if (updates.adjusted_rate !== undefined) patch.adjusted_rate = money(updates.adjusted_rate);
  if (updates.room_type_id !== undefined) {
    patch.room_type_id = updates.room_type_id == null ? null : Number(updates.room_type_id);
  }
  if (updates.rate_updated !== undefined) patch.rate_updated = Boolean(updates.rate_updated);

  await client('channel_manager_settings').where({ hotel_id: hotelId }).update(patch);
  return getSettings(hotelId, client);
};

/**
 * @param {number} hotelId
 * @param {import('knex').Knex} [client=db]
 */
const getBookingsClosed = async (hotelId, client = db) => {
  const row = await client('hotels').where({ id: hotelId }).whereNull('deleted_at').first('bookings_closed');
  return Boolean(row?.bookings_closed);
};

/**
 * @param {number} hotelId
 * @param {boolean} closed
 * @param {import('knex').Knex} [client=db]
 */
const setBookingsClosed = async (hotelId, closed, client = db) => {
  await client('hotels')
    .where({ id: hotelId })
    .whereNull('deleted_at')
    .update({ bookings_closed: Boolean(closed), updated_at: client.fn.now() });
  return { bookings_closed: Boolean(closed) };
};

/**
 * Touch sync timestamps for all connected channels (rate push).
 * @param {number} hotelId
 * @param {import('knex').Knex} [client=db]
 */
const touchAllChannelSyncs = async (hotelId, client = db) => {
  await client('channel_manager_channels')
    .where({ hotel_id: hotelId })
    .whereNull('deleted_at')
    .update({
      last_synced_at: client.fn.now(),
      status: 'Connected',
      inventory_status: 'Available',
      updated_at: client.fn.now(),
    });
  return listChannels(hotelId, client);
};

module.exports = {
  DEFAULT_CHANNELS,
  ensureDefaultChannels,
  listChannels,
  findChannelById,
  createChannel,
  updateChannel,
  listRoomTypes,
  getRoomMappingMatrix,
  upsertRoomMappings,
  getSettings,
  updateSettings,
  getBookingsClosed,
  setBookingsClosed,
  touchAllChannelSyncs,
};

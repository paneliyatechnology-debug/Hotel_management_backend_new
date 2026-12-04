/**
 * Central Socket.IO event names for the hotel portal.
 * Keep wire format: resource:action (past tense).
 */
const SOCKET_EVENTS = {
  // Rooms
  ROOM_STATUS: 'room:status',
  ROOM_STATUS_BREAKDOWN: 'room:status_breakdown',
  ROOM_CATEGORY_COUNTS: 'room:category_counts',
  ROOM_CREATED: 'room:created',
  ROOM_UPDATED: 'room:updated',
  ROOM_DELETED: 'room:deleted',

  // Room types / categories
  ROOM_TYPE_CREATED: 'room_type:created',
  ROOM_TYPE_UPDATED: 'room_type:updated',
  ROOM_TYPE_DELETED: 'room_type:deleted',

  // Bookings
  BOOKING_CREATED: 'booking:created',
  BOOKING_UPDATED: 'booking:updated',
  BOOKING_DELETED: 'booking:deleted',
  BOOKING_CHECKED_OUT: 'booking:checked_out',
  BOOKING_STATUS_CHANGED: 'booking:status_changed',

  // Payments
  PAYMENT_RECORDED: 'payment:recorded',
  PAYMENT_UPDATED: 'payment:updated',

  // Guests
  GUEST_UPDATED: 'guest:updated',

  // Staff / users
  STAFF_CREATED: 'staff:created',
  STAFF_UPDATED: 'staff:updated',
  STAFF_DELETED: 'staff:deleted',
  STAFF_STATUS_UPDATED: 'staff:status_updated',

  // Hotel / subscription / settings
  HOTEL_UPDATED: 'hotel:updated',
  HOTEL_STATUS_UPDATED: 'hotel:status_updated',
  SUBSCRIPTION_UPDATED: 'subscription:updated',
  SETTINGS_UPDATED: 'settings:updated',

  // Dashboard
  DASHBOARD_UPDATED: 'dashboard:updated',
  DASHBOARD_SUBSCRIBE: 'dashboard:subscribe',

  // Calendar / pricing
  CALENDAR_UPDATED: 'calendar:updated',
  ROOM_PRICE_UPDATED: 'room_price:updated',

  // Restaurant
  RESTAURANT_UPDATED: 'restaurant:updated',
  MENU_UPDATED: 'menu:updated',

  // Inventory
  INVENTORY_UPDATED: 'inventory:updated',
  INVENTORY_CREATED: 'inventory:created',
  INVENTORY_DELETED: 'inventory:deleted',

  // Channel manager
  CHANNEL_UPDATED: 'channel:updated',

  // Housekeeping
  HOUSEKEEPING_UPDATED: 'housekeeping:updated',

  // Roles / permissions
  ROLE_CREATED: 'role:created',
  ROLE_UPDATED: 'role:updated',
  ROLE_DELETED: 'role:deleted',
  PERMISSION_UPDATED: 'permission:updated',

  // Guest communication / help
  COMMUNICATION_UPDATED: 'communication:updated',
};

/**
 * Build a standard hotel-scoped socket payload.
 * @param {string} event
 * @param {number|string} hotelId
 * @param {Object} data
 * @param {Object} [extra]
 */
const buildSocketPayload = (event, hotelId, data = {}, extra = {}) => ({
  event: String(event || ''),
  hotel_id: hotelId != null ? Number(hotelId) : null,
  data,
  timestamp: new Date().toISOString(),
  ...extra,
});

module.exports = {
  SOCKET_EVENTS,
  buildSocketPayload,
};

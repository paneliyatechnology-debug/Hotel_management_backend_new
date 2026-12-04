/**
 * Application-wide constants.
 *
 * HTTP status codes, response messages, and role codes.
 */

// ==========================================
// HTTP status codes
// ==========================================

const HTTP_STATUS = {
  OK: 200,
  CREATED: 201,
  BAD_REQUEST: 400,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  INTERNAL_SERVER_ERROR: 500,
};

// ==========================================
// Response messages
// ==========================================

const MESSAGES = {
  LOGIN_SUCCESS: 'Login successful.',
  LOGOUT_SUCCESS: 'Logged out successfully.',
  TOKEN_REFRESHED: 'Access token refreshed successfully.',
  PASSWORD_RESET_SUCCESS: 'Password reset successfully! You can now log in with your new password.',
  PASSWORD_CHANGED_SUCCESS: 'Password changed successfully.',
  PROFILE_RETRIEVED: 'User profile retrieved successfully.',
  HOTEL_REGISTERED_SUCCESS: 'Hotel registered successfully. Your hotel account is pending activation by Super Admin.',
  HOTEL_CREATED_SUCCESS: 'Hotel created successfully. Login details were emailed to the owner.',
  HOTEL_UPDATED_SUCCESS: 'Hotel updated successfully.',
  HOTEL_ACTIVE_STATUS_UPDATED_SUCCESS: 'Hotel active status updated successfully.',
  HOTEL_DELETED_SUCCESS: 'Hotel deleted successfully.',
  HOTEL_RETRIEVED_SUCCESS: 'Hotel retrieved successfully.',
  HOTELS_RETRIEVED_SUCCESS: 'Hotels retrieved successfully.',
  PAYMENT_METHODS_RETRIEVED_SUCCESS: 'Payment methods retrieved successfully.',
  PAYMENT_METHOD_RETRIEVED_SUCCESS: 'Payment method retrieved successfully.',
  PAYMENT_METHOD_CREATED_SUCCESS: 'Payment method created successfully.',
  PAYMENT_METHOD_UPDATED_SUCCESS: 'Payment method updated successfully.',
  PAYMENT_METHOD_DELETED_SUCCESS: 'Payment method deleted successfully.',
  DEMO_VIDEOS_RETRIEVED_SUCCESS: 'Demo videos retrieved successfully.',
  DEMO_VIDEO_RETRIEVED_SUCCESS: 'Demo video retrieved successfully.',
  DEMO_VIDEO_CREATED_SUCCESS: 'Demo video created successfully.',
  DEMO_VIDEO_UPDATED_SUCCESS: 'Demo video updated successfully.',
  DEMO_VIDEO_DELETED_SUCCESS: 'Demo video deleted successfully.',
  GUEST_COMMUNICATIONS_RETRIEVED_SUCCESS: 'Guest communications retrieved successfully.',
  GUEST_COMMUNICATION_RECIPIENTS_RETRIEVED_SUCCESS: 'Guest communication recipients retrieved successfully.',
  GUEST_COMMUNICATION_SENT_SUCCESS: 'Guest message sent successfully.',
  GUEST_COMMUNICATION_FAILED: 'Guest message could not be delivered.',
  RESTAURANT_OVERVIEW_RETRIEVED_SUCCESS: 'Restaurant overview retrieved successfully.',
  RESTAURANT_CATEGORIES_RETRIEVED_SUCCESS: 'Restaurant categories retrieved successfully.',
  RESTAURANT_MENU_ITEMS_RETRIEVED_SUCCESS: 'Restaurant menu items retrieved successfully.',
  RESTAURANT_MENU_ITEM_RETRIEVED_SUCCESS: 'Restaurant menu item retrieved successfully.',
  RESTAURANT_MENU_ITEM_CREATED_SUCCESS: 'Restaurant menu item created successfully.',
  RESTAURANT_MENU_ITEM_UPDATED_SUCCESS: 'Restaurant menu item updated successfully.',
  RESTAURANT_MENU_ITEM_DELETED_SUCCESS: 'Restaurant menu item deleted successfully.',
  INVENTORY_OVERVIEW_RETRIEVED_SUCCESS: 'Inventory overview retrieved successfully.',
  INVENTORY_ITEMS_RETRIEVED_SUCCESS: 'Inventory items retrieved successfully.',
  INVENTORY_ITEM_RETRIEVED_SUCCESS: 'Inventory item retrieved successfully.',
  INVENTORY_ITEM_CREATED_SUCCESS: 'Inventory item created successfully.',
  INVENTORY_ITEM_UPDATED_SUCCESS: 'Inventory item updated successfully.',
  INVENTORY_ITEM_DELETED_SUCCESS: 'Inventory item deleted successfully.',
  INVENTORY_VENDORS_RETRIEVED_SUCCESS: 'Inventory vendors retrieved successfully.',
  INVENTORY_VENDOR_CREATED_SUCCESS: 'Vendor created successfully.',
  INVENTORY_VENDOR_UPDATED_SUCCESS: 'Vendor updated successfully.',
  INVENTORY_VENDOR_DELETED_SUCCESS: 'Vendor deleted successfully.',
  INVENTORY_PURCHASE_ORDERS_RETRIEVED_SUCCESS: 'Purchase orders retrieved successfully.',
  INVENTORY_PURCHASE_ORDER_CREATED_SUCCESS: 'Purchase order created successfully.',
  INVENTORY_PURCHASE_ORDER_UPDATED_SUCCESS: 'Purchase order updated successfully.',
  CHANNEL_MANAGER_OVERVIEW_RETRIEVED_SUCCESS: 'Channel manager overview retrieved successfully.',
  CHANNEL_MANAGER_CHANNEL_CREATED_SUCCESS: 'Channel connected successfully.',
  CHANNEL_MANAGER_CHANNEL_UPDATED_SUCCESS: 'Channel updated successfully.',
  CHANNEL_MANAGER_MAPPINGS_UPDATED_SUCCESS: 'Room mappings updated successfully.',
  CHANNEL_MANAGER_RATE_UPDATED_SUCCESS: 'OTA rates updated successfully.',
  CHANNEL_MANAGER_CLOSE_HOTEL_SUCCESS: 'Hotel OTA booking status updated successfully.',
  PLAN_CREATED_SUCCESS: 'Subscription plan created successfully.',
  PLAN_PURCHASED_SUCCESS: 'Subscription plan purchased successfully.',
  PLAN_UPDATED_SUCCESS: 'Subscription plan updated successfully.',
  PLAN_DELETED_SUCCESS: 'Subscription plan archived successfully.',
  PLAN_RETRIEVED_SUCCESS: 'Subscription plan retrieved successfully.',
  PLANS_RETRIEVED_SUCCESS: 'Subscription plans retrieved successfully.',
  ROOM_TYPE_CREATED_SUCCESS: 'Room category created successfully.',
  ROOM_TYPE_UPDATED_SUCCESS: 'Room category updated successfully.',
  ROOM_TYPE_DELETED_SUCCESS: 'Room category deleted successfully.',
  ROOM_TYPE_RETRIEVED_SUCCESS: 'Room category retrieved successfully.',
  ROOM_TYPES_RETRIEVED_SUCCESS: 'Room categories retrieved successfully.',
  ROOM_CREATED_SUCCESS: 'Physical room created successfully.',
  ROOM_UPDATED_SUCCESS: 'Physical room updated successfully.',
  ROOM_STATUS_UPDATED_SUCCESS: 'Room status updated successfully.',
  ROOM_DELETED_SUCCESS: 'Physical room deleted successfully.',
  ROOM_RETRIEVED_SUCCESS: 'Physical room retrieved successfully.',
  ROOMS_RETRIEVED_SUCCESS: 'Physical rooms retrieved successfully.',
  BOOKING_CREATED_SUCCESS: 'Booking created successfully.',
  BOOKING_UPDATED_SUCCESS: 'Booking updated successfully.',
  BOOKING_DELETED_SUCCESS: 'Booking deleted successfully.',
  BOOKING_CHECKED_OUT_SUCCESS: 'Checkout completed successfully. Room is now marked for cleaning.',
  BOOKING_STATUS_UPDATED_SUCCESS: 'Booking status updated successfully.',
  BOOKING_PDF_GENERATED_SUCCESS: 'Booking folio generated successfully.',
  BOOKING_BILL_GENERATED_SUCCESS: 'Booking bill generated successfully.',
  BOOKING_PAYMENT_REMINDER_SENT_SUCCESS: 'Payment reminder queued successfully.',
  BOOKING_RETRIEVED_SUCCESS: 'Booking retrieved successfully.',
  BOOKINGS_RETRIEVED_SUCCESS: 'Bookings retrieved successfully.',
  BOOKING_CALENDAR_RETRIEVED_SUCCESS: 'Booking calendar retrieved successfully.',
  USER_CREATED_SUCCESS: 'User created successfully.',
  USER_ACCOUNT_STATUS_UPDATED_SUCCESS: 'User account status updated successfully.',
  USER_UPDATED_SUCCESS: 'User updated successfully.',
  USER_DELETED_SUCCESS: 'User deleted successfully.',
  USER_RETRIEVED_SUCCESS: 'User retrieved successfully.',
  USERS_RETRIEVED_SUCCESS: 'Users retrieved successfully.',
  AUDIT_LOG_RETRIEVED_SUCCESS: 'Audit log retrieved successfully.',
  AUDIT_LOGS_RETRIEVED_SUCCESS: 'Audit logs retrieved successfully.',
  DASHBOARD_RETRIEVED_SUCCESS: 'Dashboard retrieved successfully.',
  GST_REPORT_RETRIEVED_SUCCESS: 'GST report retrieved successfully.',
  GST_REPORT_EXPORT_SUCCESS: 'GST report exported successfully.',
  TRANSACTIONS_RETRIEVED_SUCCESS: 'Transactions retrieved successfully.',
  ROLES_RETRIEVED_SUCCESS: 'Roles retrieved successfully.',
  ROLE_RETRIEVED_SUCCESS: 'Role retrieved successfully.',
  ROLE_CREATED_SUCCESS: 'Role created successfully.',
  ROLE_UPDATED_SUCCESS: 'Role updated successfully.',
  ROLE_DELETED_SUCCESS: 'Role deleted successfully.',
  PERMISSIONS_RETRIEVED_SUCCESS: 'Permissions retrieved successfully.',
};

// ==========================================
// Role codes
// ==========================================

const ROLE_CODES = {
  SUPER_ADMIN: 'SUPER_ADMIN',
  HOTEL_ADMIN: 'HOTEL_ADMIN',
  RECEPTIONIST: 'RECEPTIONIST',
  MANAGER: 'MANAGER',
  HOUSEKEEPING: 'HOUSEKEEPING',
  ACCOUNTANT: 'ACCOUNTANT',
  RESTAURANT: 'RESTAURANT',
};

// ==========================================
// Physical room statuses
// Used by room create, update, list filters, and PATCH /rooms/:id/status.
// ==========================================

const ROOM_STATUSES = [
  'AVAILABLE',
  'RESERVED',
  'OCCUPIED',
  'CLEANING',
  'MAINTENANCE',
  'BLOCKED',
];

// ==========================================
// Booking stay statuses
// This is the guest's stay, not the bill.
// payment_status stays PENDING | PARTIALLY_PAID | PAID.
// Create defaults to CHECKED_IN unless the client sends another value.
// ==========================================

const BOOKING_STATUSES = [
  'PENDING',
  'CONFIRMED',
  'CHECKED_IN',
  'CHECKED_OUT',
  'CANCELLED',
  'NO_SHOW',
];

// These stays no longer block the room, so the same dates can be booked again.
const NON_BLOCKING_BOOKING_STATUSES = ['CHECKED_OUT', 'CANCELLED', 'NO_SHOW'];

// ==========================================
// Payment history
// payment_method is how the money was paid. Default CASH.
// PAYMENT_STATUSES is the status of one payment row, not the booking's payment_status:
// PAID = the bill is fully paid after this payment, PARTIALLY_PAID = a balance is left,
// REFUNDED = money was taken back, FAILED = the payment did not go through.
// ==========================================

const PAYMENT_METHODS = ['CASH', 'ONLINE', 'CARD', 'UPI', 'BANK_TRANSFER'];
const PAYMENT_STATUSES = ['PAID', 'PARTIALLY_PAID', 'FAILED', 'REFUNDED'];
const PAYMENT_SOURCES = ['BOOKING', 'UPDATE', 'CHECKOUT'];

// A room stays CLEANING this long after checkout, then becomes AVAILABLE again.
const CLEANING_DURATION_MINUTES = 20;

// ==========================================
// Audit trail
// AUDIT_ACTIONS says what happened. AUDIT_ENTITIES says what it happened to.
// ==========================================

const AUDIT_ACTIONS = {
  CREATE: 'CREATE',
  UPDATE: 'UPDATE',
  DELETE: 'DELETE',
  STATUS_CHANGE: 'STATUS_CHANGE',
  CHECK_OUT: 'CHECK_OUT',
  LOGIN: 'LOGIN',
  LOGIN_FAILED: 'LOGIN_FAILED',
  PASSWORD_RESET: 'PASSWORD_RESET',
};

const AUDIT_ENTITIES = {
  HOTEL: 'HOTEL',
  USER: 'USER',
  SUBSCRIPTION_PLAN: 'SUBSCRIPTION_PLAN',
  PLAN_PURCHASE: 'PLAN_PURCHASE',
  ROOM_TYPE: 'ROOM_TYPE',
  ROOM: 'ROOM',
  BOOKING: 'BOOKING',
  PAYMENT_METHOD: 'PAYMENT_METHOD',
};

// ==========================================
// GST report
// There is no separate invoice table. One booking is one invoice. The invoice date is the check-out date.
// Room rent, extra charges and the late check-out charge are inside the taxable amount and GST stored on the
// booking, so every invoice is one ROOM_BOOKING line. OTHER_CHARGES remains an accepted filter and matches nothing.
// A report may cover at most one year from start_date. There is no row cap.
// ==========================================

const GST_SERVICE_TYPES = {
  ROOM_BOOKING: { label: 'Room booking' },
  OTHER_CHARGES: { label: 'Other charges' },
};

// FINAL = checked out. PROVISIONAL = not checked out yet. CANCELLED = cancelled or no-show (reversed by a credit note).
const GST_INVOICE_STATUSES = ['FINAL', 'PROVISIONAL', 'CANCELLED'];

// SUCCESS: the action was done. FAILED: it was rejected or hit an error, and nothing was saved.
const AUDIT_STATUSES = {
  SUCCESS: 'SUCCESS',
  FAILED: 'FAILED',
};

module.exports = {
  HTTP_STATUS,
  MESSAGES,
  ROLE_CODES,
  ROOM_STATUSES,
  BOOKING_STATUSES,
  NON_BLOCKING_BOOKING_STATUSES,
  PAYMENT_METHODS,
  PAYMENT_STATUSES,
  PAYMENT_SOURCES,
  CLEANING_DURATION_MINUTES,
  AUDIT_ACTIONS,
  AUDIT_ENTITIES,
  AUDIT_STATUSES,
  GST_SERVICE_TYPES,
  GST_INVOICE_STATUSES,
};

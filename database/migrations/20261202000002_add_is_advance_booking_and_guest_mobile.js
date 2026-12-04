/**
 * Advance booking flag on bookings + optional mobile on accompanying guests.
 *
 * @param { import("knex").Knex } knex
 * @returns { Promise<void> }
 */
exports.up = async function (knex) {
  const hasBookings = await knex.schema.hasTable('bookings');
  if (hasBookings) {
    const hasAdvance = await knex.schema.hasColumn('bookings', 'is_advance_booking');
    if (!hasAdvance) {
      await knex.schema.alterTable('bookings', (table) => {
        table.boolean('is_advance_booking').notNullable().defaultTo(false);
      });
    }
  }

  const hasGuests = await knex.schema.hasTable('booking_guests');
  if (hasGuests) {
    const hasMobile = await knex.schema.hasColumn('booking_guests', 'mobile');
    if (!hasMobile) {
      await knex.schema.alterTable('booking_guests', (table) => {
        table.string('mobile', 20).nullable();
      });
    }
  }
};

/**
 * @param { import("knex").Knex } knex
 * @returns { Promise<void> }
 */
exports.down = async function (knex) {
  const hasBookings = await knex.schema.hasTable('bookings');
  if (hasBookings) {
    const hasAdvance = await knex.schema.hasColumn('bookings', 'is_advance_booking');
    if (hasAdvance) {
      await knex.schema.alterTable('bookings', (table) => {
        table.dropColumn('is_advance_booking');
      });
    }
  }

  const hasGuests = await knex.schema.hasTable('booking_guests');
  if (hasGuests) {
    const hasMobile = await knex.schema.hasColumn('booking_guests', 'mobile');
    if (hasMobile) {
      await knex.schema.alterTable('booking_guests', (table) => {
        table.dropColumn('mobile');
      });
    }
  }
};

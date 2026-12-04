/**
 * Persist snapshotted nightly rate per booking room.
 * Needed when booking_rooms was recreated without room_price.
 *
 * @param { import("knex").Knex } knex
 * @returns { Promise<void> }
 */
exports.up = async function up(knex) {
  const hasTable = await knex.schema.hasTable('booking_rooms');
  if (!hasTable) return;

  const hasColumn = await knex.schema.hasColumn('booking_rooms', 'room_price');
  if (hasColumn) return;

  await knex.schema.alterTable('booking_rooms', (table) => {
    table.decimal('room_price', 12, 2).notNullable().defaultTo(0.0).after('room_id');
  });
};

/**
 * @param { import("knex").Knex } knex
 * @returns { Promise<void> }
 */
exports.down = async function down(knex) {
  const hasTable = await knex.schema.hasTable('booking_rooms');
  if (!hasTable) return;

  const hasColumn = await knex.schema.hasColumn('booking_rooms', 'room_price');
  if (!hasColumn) return;

  await knex.schema.alterTable('booking_rooms', (table) => {
    table.dropColumn('room_price');
  });
};

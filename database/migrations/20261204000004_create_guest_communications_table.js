/**
 * Guest communications log for the Communication Center.
 *
 * @param {import('knex').Knex} knex
 */
exports.up = async function up(knex) {
  const exists = await knex.schema.hasTable('guest_communications');
  if (exists) return;

  await knex.schema.createTable('guest_communications', (table) => {
    table.increments('id').primary();
    table
      .integer('hotel_id')
      .unsigned()
      .notNullable()
      .references('id')
      .inTable('hotels')
      .onDelete('CASCADE')
      .index();
    table
      .integer('booking_id')
      .unsigned()
      .nullable()
      .references('id')
      .inTable('bookings')
      .onDelete('SET NULL')
      .index();
    table.string('booking_number', 64).nullable();
    table.string('guest_name', 191).notNullable();
    table.string('recipient', 191).nullable();
    table.enu('channel', ['WHATSAPP', 'EMAIL', 'SMS']).notNullable().index();
    table
      .enu('template_type', ['WIFI', 'HOTEL_INFO', 'CHECKIN', 'CUSTOM'])
      .notNullable()
      .defaultTo('CUSTOM');
    table.text('message').notNullable();
    table
      .enu('status', ['QUEUED', 'SENT', 'FAILED'])
      .notNullable()
      .defaultTo('QUEUED')
      .index();
    table.string('error_message', 500).nullable();
    table.timestamp('sent_at').nullable();
    table
      .integer('created_by')
      .unsigned()
      .nullable()
      .references('id')
      .inTable('users')
      .onDelete('SET NULL');
    table.timestamps(true, true);
  });
};

/**
 * @param {import('knex').Knex} knex
 */
exports.down = async function down(knex) {
  await knex.schema.dropTableIfExists('guest_communications');
};

/**
 * Date-wise physical room pricing.
 * One price row per room per calendar date. Does not change rooms.custom_price_per_night.
 *
 * @param { import("knex").Knex } knex
 * @returns { Promise<void> }
 */
exports.up = async function up(knex) {
  const hasTable = await knex.schema.hasTable('room_daily_prices');
  if (hasTable) return;

  await knex.schema.createTable('room_daily_prices', (table) => {
    table.increments('id').primary();
    table.integer('hotel_id').unsigned().notNullable().index();
    table.integer('room_id').unsigned().notNullable().index();
    table.date('date').notNullable();
    table.decimal('price', 10, 2).notNullable();
    table.timestamp('created_at').defaultTo(knex.fn.now());
    table.timestamp('updated_at').defaultTo(knex.fn.now());

    table
      .foreign('hotel_id')
      .references('id')
      .inTable('hotels')
      .onDelete('CASCADE');
    table
      .foreign('room_id')
      .references('id')
      .inTable('rooms')
      .onDelete('CASCADE');
    table.unique(['room_id', 'date'], 'room_daily_prices_room_id_date_unique');
  });
};

/**
 * @param { import("knex").Knex } knex
 * @returns { Promise<void> }
 */
exports.down = async function down(knex) {
  const hasTable = await knex.schema.hasTable('room_daily_prices');
  if (hasTable) {
    await knex.schema.dropTable('room_daily_prices');
  }
};

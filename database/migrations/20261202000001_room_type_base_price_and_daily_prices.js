/**
 * Room Price Calendar support:
 * - room_types.base_price: default nightly rate for the category
 * - room_type_daily_prices: per-date overrides for the price calendar
 */
exports.up = async function up(knex) {
  const hasBasePrice = await knex.schema.hasColumn('room_types', 'base_price');
  if (!hasBasePrice) {
    await knex.schema.alterTable('room_types', (table) => {
      table.decimal('base_price', 10, 2).notNullable().defaultTo(0).after('description');
    });
  }

  const hasDaily = await knex.schema.hasTable('room_type_daily_prices');
  if (!hasDaily) {
    await knex.schema.createTable('room_type_daily_prices', (table) => {
      table.increments('id').primary();
      table.integer('hotel_id').unsigned().notNullable().index();
      table.integer('room_type_id').unsigned().notNullable().index();
      table.date('price_date').notNullable();
      table.decimal('price', 10, 2).notNullable();
      table.timestamp('created_at').defaultTo(knex.fn.now());
      table.timestamp('updated_at').defaultTo(knex.fn.now());

      table
        .foreign('hotel_id')
        .references('id')
        .inTable('hotels')
        .onDelete('CASCADE');
      table
        .foreign('room_type_id')
        .references('id')
        .inTable('room_types')
        .onDelete('CASCADE');
      table.unique(['room_type_id', 'price_date']);
    });
  }
};

exports.down = async function down(knex) {
  const hasDaily = await knex.schema.hasTable('room_type_daily_prices');
  if (hasDaily) {
    await knex.schema.dropTable('room_type_daily_prices');
  }

  const hasBasePrice = await knex.schema.hasColumn('room_types', 'base_price');
  if (hasBasePrice) {
    await knex.schema.alterTable('room_types', (table) => {
      table.dropColumn('base_price');
    });
  }
};

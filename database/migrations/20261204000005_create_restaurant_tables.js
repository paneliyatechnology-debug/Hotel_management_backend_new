/**
 * Restaurant menu categories, items, and order totals for KPIs.
 *
 * @param {import('knex').Knex} knex
 */
exports.up = async function up(knex) {
  const hasCategories = await knex.schema.hasTable('restaurant_categories');
  if (!hasCategories) {
    await knex.schema.createTable('restaurant_categories', (table) => {
      table.increments('id').primary();
      table
        .integer('hotel_id')
        .unsigned()
        .notNullable()
        .references('id')
        .inTable('hotels')
        .onDelete('CASCADE')
        .index();
      table.string('name', 120).notNullable();
      table.integer('display_order').notNullable().defaultTo(0);
      table.boolean('is_active').notNullable().defaultTo(true);
      table.timestamp('deleted_at').nullable().index();
      table.timestamps(true, true);
      table.unique(['hotel_id', 'name']);
    });
  }

  const hasItems = await knex.schema.hasTable('restaurant_menu_items');
  if (!hasItems) {
    await knex.schema.createTable('restaurant_menu_items', (table) => {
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
        .integer('category_id')
        .unsigned()
        .notNullable()
        .references('id')
        .inTable('restaurant_categories')
        .onDelete('CASCADE')
        .index();
      table.string('name', 191).notNullable();
      table.text('description').nullable();
      table.decimal('price', 12, 2).notNullable().defaultTo(0);
      table.string('image_url', 500).nullable();
      table.boolean('is_active').notNullable().defaultTo(true);
      table.integer('display_order').notNullable().defaultTo(0);
      table.timestamp('deleted_at').nullable().index();
      table.timestamps(true, true);
    });
  }

  const hasOrders = await knex.schema.hasTable('restaurant_orders');
  if (!hasOrders) {
    await knex.schema.createTable('restaurant_orders', (table) => {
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
      table.decimal('total_amount', 12, 2).notNullable().defaultTo(0);
      table.integer('item_count').unsigned().notNullable().defaultTo(1);
      table.string('status', 32).notNullable().defaultTo('COMPLETED').index();
      table.timestamps(true, true);
    });
  }
};

/**
 * @param {import('knex').Knex} knex
 */
exports.down = async function down(knex) {
  await knex.schema.dropTableIfExists('restaurant_orders');
  await knex.schema.dropTableIfExists('restaurant_menu_items');
  await knex.schema.dropTableIfExists('restaurant_categories');
};

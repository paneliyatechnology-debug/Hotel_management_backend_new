/**
 * Stock inventory — items, vendors, purchase orders.
 *
 * @param {import('knex').Knex} knex
 */
exports.up = async function up(knex) {
  const hasItems = await knex.schema.hasTable('inventory_items');
  if (!hasItems) {
    await knex.schema.createTable('inventory_items', (table) => {
      table.increments('id').primary();
      table
        .integer('hotel_id')
        .unsigned()
        .notNullable()
        .references('id')
        .inTable('hotels')
        .onDelete('CASCADE')
        .index();
      table.string('name', 191).notNullable();
      table.string('category', 120).notNullable().defaultTo('Others');
      table.string('location', 120).notNullable().defaultTo('Store');
      table.integer('quantity').unsigned().notNullable().defaultTo(0);
      table.string('unit', 64).notNullable().defaultTo('Unit');
      table.integer('reorder_level').unsigned().notNullable().defaultTo(10);
      table.string('icon_key', 64).nullable();
      table.timestamp('deleted_at').nullable().index();
      table.timestamps(true, true);
      table.index(['hotel_id', 'category']);
      table.index(['hotel_id', 'location']);
    });
  }

  const hasVendors = await knex.schema.hasTable('inventory_vendors');
  if (!hasVendors) {
    await knex.schema.createTable('inventory_vendors', (table) => {
      table.increments('id').primary();
      table
        .integer('hotel_id')
        .unsigned()
        .notNullable()
        .references('id')
        .inTable('hotels')
        .onDelete('CASCADE')
        .index();
      table.string('name', 191).notNullable();
      table.string('contact', 64).nullable();
      table.string('status', 32).notNullable().defaultTo('Active').index();
      table.timestamp('deleted_at').nullable().index();
      table.timestamps(true, true);
    });
  }

  const hasOrders = await knex.schema.hasTable('inventory_purchase_orders');
  if (!hasOrders) {
    await knex.schema.createTable('inventory_purchase_orders', (table) => {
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
        .integer('vendor_id')
        .unsigned()
        .nullable()
        .references('id')
        .inTable('inventory_vendors')
        .onDelete('SET NULL')
        .index();
      table.string('po_number', 64).notNullable();
      table.date('order_date').notNullable();
      table.decimal('amount', 12, 2).notNullable().defaultTo(0);
      table.string('status', 32).notNullable().defaultTo('Received').index();
      table.timestamp('deleted_at').nullable().index();
      table.timestamps(true, true);
      table.unique(['hotel_id', 'po_number']);
    });
  }
};

/**
 * @param {import('knex').Knex} knex
 */
exports.down = async function down(knex) {
  await knex.schema.dropTableIfExists('inventory_purchase_orders');
  await knex.schema.dropTableIfExists('inventory_vendors');
  await knex.schema.dropTableIfExists('inventory_items');
};

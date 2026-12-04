/**
 * Channel Manager — OTA connections, room mappings, rate settings.
 *
 * @param {import('knex').Knex} knex
 */
exports.up = async function up(knex) {
  const hasChannels = await knex.schema.hasTable('channel_manager_channels');
  if (!hasChannels) {
    await knex.schema.createTable('channel_manager_channels', (table) => {
      table.increments('id').primary();
      table
        .integer('hotel_id')
        .unsigned()
        .notNullable()
        .references('id')
        .inTable('hotels')
        .onDelete('CASCADE')
        .index();
      table.string('provider_key', 64).notNullable();
      table.string('name', 120).notNullable();
      table.string('status', 32).notNullable().defaultTo('Connected').index();
      table.string('rate_plan', 64).notNullable().defaultTo('BAR');
      table.string('inventory_status', 32).notNullable().defaultTo('Available');
      table.timestamp('last_synced_at').nullable();
      table.boolean('is_active').notNullable().defaultTo(true);
      table.timestamp('deleted_at').nullable().index();
      table.timestamps(true, true);
      table.unique(['hotel_id', 'provider_key'], 'cm_channels_hotel_provider_uq');
    });
  }

  const hasMappings = await knex.schema.hasTable('channel_manager_room_mappings');
  if (!hasMappings) {
    await knex.schema.createTable('channel_manager_room_mappings', (table) => {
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
        .integer('room_type_id')
        .unsigned()
        .notNullable()
        .references('id')
        .inTable('room_types')
        .onDelete('CASCADE')
        .index();
      table
        .integer('channel_id')
        .unsigned()
        .notNullable()
        .references('id')
        .inTable('channel_manager_channels')
        .onDelete('CASCADE')
        .index();
      table.string('mapped_name', 191).notNullable();
      table.timestamps(true, true);
      table.unique(['hotel_id', 'room_type_id', 'channel_id'], 'cm_map_hotel_room_ch_uq');
    });
  } else {
    const indexes = await knex.raw('SHOW INDEX FROM channel_manager_room_mappings');
    const names = new Set((indexes[0] || []).map((r) => r.Key_name));
    if (!names.has('cm_map_hotel_room_ch_uq')) {
      await knex.schema.alterTable('channel_manager_room_mappings', (table) => {
        table.unique(['hotel_id', 'room_type_id', 'channel_id'], 'cm_map_hotel_room_ch_uq');
      });
    }
  }

  const hasSettings = await knex.schema.hasTable('channel_manager_settings');
  if (!hasSettings) {
    await knex.schema.createTable('channel_manager_settings', (table) => {
      table.increments('id').primary();
      table
        .integer('hotel_id')
        .unsigned()
        .notNullable()
        .references('id')
        .inTable('hotels')
        .onDelete('CASCADE')
        .unique('cm_settings_hotel_uq');
      table.decimal('adjusted_rate', 12, 2).notNullable().defaultTo(10000);
      table.integer('room_type_id').unsigned().nullable();
      table.boolean('rate_updated').notNullable().defaultTo(false);
      table.timestamps(true, true);
    });
  }
};

/**
 * @param {import('knex').Knex} knex
 */
exports.down = async function down(knex) {
  await knex.schema.dropTableIfExists('channel_manager_room_mappings');
  await knex.schema.dropTableIfExists('channel_manager_settings');
  await knex.schema.dropTableIfExists('channel_manager_channels');
};

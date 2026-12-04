/**
 * Demo videos for the hotel-admin Help Center.
 *
 * @param {import('knex').Knex} knex
 */
exports.up = async function up(knex) {
  const exists = await knex.schema.hasTable('demo_videos');
  if (exists) return;

  await knex.schema.createTable('demo_videos', (table) => {
    table.increments('id').primary();
    table
      .integer('hotel_id')
      .unsigned()
      .notNullable()
      .references('id')
      .inTable('hotels')
      .onDelete('CASCADE')
      .index();
    table.string('title', 191).notNullable();
    table.integer('duration_minutes').unsigned().notNullable().defaultTo(5);
    table.string('youtube_url', 500).nullable();
    table.string('video_url', 500).nullable();
    table.string('thumbnail_url', 500).nullable();
    table.integer('display_order').notNullable().defaultTo(0);
    table.boolean('is_active').notNullable().defaultTo(true);
    table.timestamp('deleted_at').nullable().index();
    table.timestamps(true, true);
  });
};

/**
 * @param {import('knex').Knex} knex
 */
exports.down = async function down(knex) {
  await knex.schema.dropTableIfExists('demo_videos');
};

/**
 * Extra Hotel Information settings used by the hotel-admin settings page.
 *
 * @param {import('knex').Knex} knex
 */
exports.up = async function up(knex) {
  const addIfMissing = async (column, builder) => {
    const exists = await knex.schema.hasColumn('hotels', column);
    if (exists) return;
    await knex.schema.alterTable('hotels', builder);
  };

  await addIfMissing('tax_inclusive', (table) => {
    table.boolean('tax_inclusive').notNullable().defaultTo(false);
  });
  await addIfMissing('advance_payment_options', (table) => {
    table.json('advance_payment_options').nullable();
  });
  await addIfMissing('razorpay_fee_percent', (table) => {
    table.decimal('razorpay_fee_percent', 5, 2).notNullable().defaultTo(2);
  });
  await addIfMissing('platform_fee_percent', (table) => {
    table.decimal('platform_fee_percent', 5, 2).notNullable().defaultTo(2);
  });
  await addIfMissing('bookings_closed', (table) => {
    table.boolean('bookings_closed').notNullable().defaultTo(false);
  });
  await addIfMissing('gst_certificate_url', (table) => {
    table.string('gst_certificate_url', 500).nullable();
  });
  await addIfMissing('pan_card_document_url', (table) => {
    table.string('pan_card_document_url', 500).nullable();
  });
  await addIfMissing('business_license_url', (table) => {
    table.string('business_license_url', 500).nullable();
  });
};

/**
 * @param {import('knex').Knex} knex
 */
exports.down = async function down(knex) {
  const cols = [
    'tax_inclusive',
    'advance_payment_options',
    'razorpay_fee_percent',
    'platform_fee_percent',
    'bookings_closed',
    'gst_certificate_url',
    'pan_card_document_url',
    'business_license_url',
  ];

  for (const column of cols) {
    // eslint-disable-next-line no-await-in-loop
    const exists = await knex.schema.hasColumn('hotels', column);
    if (!exists) continue;
    // eslint-disable-next-line no-await-in-loop
    await knex.schema.alterTable('hotels', (table) => {
      table.dropColumn(column);
    });
  }
};

/**
 * Bring Jasmin Hotel Chain (hotel_id 461) up to 50 physical rooms.
 * Keeps existing rooms (including occupied) and adds AVAILABLE rooms
 * across Delux / Family / Super Deluxe with sensible floors, prices, and beds.
 *
 * Usage: node scripts/generate_50_rooms_hotel_461.js
 */
const knex = require('knex')(require('../knexfile').development);

const HOTEL_ID = 461;
const TARGET = 50;

const CATEGORIES = {
  deluxe: {
    id: 205,
    basePrice: 4000,
    price: 4000,
    beds: [{ bed_type: 'King', bed_count: 1 }],
  },
  family: {
    id: 206,
    basePrice: 3500,
    price: 3500,
    beds: [
      { bed_type: 'Double', bed_count: 1 },
      { bed_type: 'Single', bed_count: 1 },
    ],
  },
  super: {
    id: 207,
    basePrice: 8000,
    price: 8000,
    beds: [{ bed_type: 'King', bed_count: 1 }],
  },
};

/** Planned additions → totals ~20 Delux / 16 Family / 14 Super Deluxe */
const TO_CREATE = [
  // Delux +16 → 20
  ...[106, 107, 108, 109, 110, 111, 112, 113, 114, 115, 116, 117, 118, 119, 120].map((n) => ({
    room_number: String(n),
    floor: 1,
    cat: 'deluxe',
  })),
  { room_number: '203', floor: 2, cat: 'deluxe' },
  // Family +12 → 16
  ...[204, 205, 206, 207, 208, 209, 210].map((n) => ({
    room_number: String(n),
    floor: 2,
    cat: 'family',
  })),
  ...[304, 305, 306, 307, 308].map((n) => ({
    room_number: String(n),
    floor: 3,
    cat: 'family',
  })),
  // Super Deluxe +10 → 14
  ...[403, 404, 405, 406, 407, 408, 409, 410, 411, 412].map((n) => ({
    room_number: String(n),
    floor: 4,
    cat: 'super',
  })),
];

async function main() {
  const existing = await knex('rooms')
    .where({ hotel_id: HOTEL_ID })
    .whereNull('deleted_at')
    .select('id', 'room_number', 'floor', 'room_type_id', 'status');

  console.log(`Hotel ${HOTEL_ID}: ${existing.length} rooms currently`);
  if (existing.length >= TARGET) {
    console.log(`Already at or above ${TARGET}. Nothing to do.`);
    return;
  }

  const used = new Set(
    existing.map((r) => `${r.floor}#${String(r.room_number).trim().toLowerCase()}`)
  );
  const needed = TARGET - existing.length;
  const batch = TO_CREATE.filter(
    (r) => !used.has(`${r.floor}#${r.room_number.toLowerCase()}`)
  ).slice(0, needed);

  console.log(`Creating ${batch.length} rooms to reach ${TARGET}...`);

  await knex.transaction(async (trx) => {
    for (const cat of Object.values(CATEGORIES)) {
      await trx('room_types').where({ id: cat.id, hotel_id: HOTEL_ID }).update({
        base_price: cat.basePrice,
        updated_at: trx.fn.now(),
      });
    }

    const now = new Date();
    for (const row of batch) {
      const cat = CATEGORIES[row.cat];
      const [roomId] = await trx('rooms').insert({
        hotel_id: HOTEL_ID,
        room_number: row.room_number,
        room_type_id: cat.id,
        floor: row.floor,
        status: 'AVAILABLE',
        custom_price_per_night: cat.price,
        notes: '',
        key_code: null,
        amenities: JSON.stringify([]),
        cleaning_started_at: null,
        cleaning_duration_minutes: 15,
        is_active: 1,
        deleted_at: null,
        created_at: now,
        updated_at: now,
      });

      if (cat.beds.length) {
        await trx('room_beds').insert(
          cat.beds.map((bed, index) => ({
            room_id: roomId,
            bed_type: bed.bed_type,
            bed_count: bed.bed_count,
            display_order: index + 1,
            created_at: now,
            updated_at: now,
          }))
        );
      }
    }
  });

  const totalRow = await knex('rooms')
    .where({ hotel_id: HOTEL_ID })
    .whereNull('deleted_at')
    .count({ c: '*' })
    .first();

  const byType = await knex('rooms as r')
    .leftJoin('room_types as rt', 'rt.id', 'r.room_type_id')
    .where('r.hotel_id', HOTEL_ID)
    .whereNull('r.deleted_at')
    .groupBy('r.room_type_id', 'rt.name')
    .select('r.room_type_id', 'rt.name')
    .count({ c: '*' });

  console.log(`Done. Total rooms: ${totalRow.c}`);
  console.log('By category:');
  byType.forEach((row) => console.log(`  - ${row.name}: ${row.c}`));
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await knex.destroy();
  });

/**
 * Seed 15 role-based staff users for Jasmin Hotel Chain (hotel_id 461).
 * Roles: RECEPTIONIST, MANAGER, HOUSEKEEPING, ACCOUNTANT
 *
 * Usage: node scripts/generate_15_staff_hotel_461.js
 */
const bcrypt = require('bcryptjs');
const knex = require('knex')(require('../knexfile').development);

const HOTEL_ID = 461;
const TEMP_PASSWORD = 'StaffTemp@123';

/** 15 staff — balanced across hotel staff roles */
const STAFF = [
  // RECEPTIONIST × 5
  { name: 'Aarav Sharma', email: 'aarav.sharma.staff461@myownpms.test', phone: '9876500001', role: 'RECEPTIONIST' },
  { name: 'Priya Mehta', email: 'priya.mehta.staff461@myownpms.test', phone: '9876500002', role: 'RECEPTIONIST' },
  { name: 'Rohan Desai', email: 'rohan.desai.staff461@myownpms.test', phone: '9876500003', role: 'RECEPTIONIST' },
  { name: 'Sneha Iyer', email: 'sneha.iyer.staff461@myownpms.test', phone: '9876500004', role: 'RECEPTIONIST' },
  { name: 'Vikram Nair', email: 'vikram.nair.staff461@myownpms.test', phone: '9876500005', role: 'RECEPTIONIST' },

  // MANAGER × 3
  { name: 'Neha Kapoor', email: 'neha.kapoor.staff461@myownpms.test', phone: '9876500006', role: 'MANAGER' },
  { name: 'Amit Joshi', email: 'amit.joshi.staff461@myownpms.test', phone: '9876500007', role: 'MANAGER' },
  { name: 'Kavya Reddy', email: 'kavya.reddy.staff461@myownpms.test', phone: '9876500008', role: 'MANAGER' },

  // HOUSEKEEPING × 4
  { name: 'Sunita Devi', email: 'sunita.devi.staff461@myownpms.test', phone: '9876500009', role: 'HOUSEKEEPING' },
  { name: 'Ramesh Yadav', email: 'ramesh.yadav.staff461@myownpms.test', phone: '9876500010', role: 'HOUSEKEEPING' },
  { name: 'Pooja Chauhan', email: 'pooja.chauhan.staff461@myownpms.test', phone: '9876500011', role: 'HOUSEKEEPING' },
  { name: 'Imran Khan', email: 'imran.khan.staff461@myownpms.test', phone: '9876500012', role: 'HOUSEKEEPING' },

  // ACCOUNTANT × 3
  { name: 'Ananya Gupta', email: 'ananya.gupta.staff461@myownpms.test', phone: '9876500013', role: 'ACCOUNTANT' },
  { name: 'Suresh Pillai', email: 'suresh.pillai.staff461@myownpms.test', phone: '9876500014', role: 'ACCOUNTANT' },
  { name: 'Meera Banerjee', email: 'meera.banerjee.staff461@myownpms.test', phone: '9876500015', role: 'ACCOUNTANT' },
];

async function main() {
  const hotel = await knex('hotels').where({ id: HOTEL_ID }).whereNull('deleted_at').first();
  if (!hotel) {
    throw new Error(`Hotel ${HOTEL_ID} not found`);
  }

  const existingStaff = await knex('users')
    .where({ hotel_id: HOTEL_ID })
    .whereNull('deleted_at')
    .whereIn('role', ['RECEPTIONIST', 'MANAGER', 'HOUSEKEEPING', 'ACCOUNTANT'])
    .select('id', 'email', 'role', 'name');

  console.log(`Hotel ${HOTEL_ID} (${hotel.name}): ${existingStaff.length} staff currently`);

  const existingEmails = new Set(
    (
      await knex('users').whereNull('deleted_at').select('email')
    ).map((u) => String(u.email || '').toLowerCase())
  );

  const passwordHash = await bcrypt.hash(TEMP_PASSWORD, 10);
  const now = new Date();
  let created = 0;
  let skipped = 0;

  for (const member of STAFF) {
    const email = member.email.toLowerCase();
    if (existingEmails.has(email)) {
      console.log(`  skip  ${member.role.padEnd(14)} ${member.name} <${email}> (exists)`);
      skipped += 1;
      continue;
    }

    const [id] = await knex('users').insert({
      name: member.name,
      email,
      phone: member.phone,
      password: passwordHash,
      role: member.role,
      hotel_id: HOTEL_ID,
      is_active: true,
      is_disabled: false,
      must_change_password: true,
      failed_login_attempts: 0,
      created_at: now,
      updated_at: now,
    });

    existingEmails.add(email);
    created += 1;
    console.log(`  create #${id}  ${member.role.padEnd(14)} ${member.name} <${email}>`);
  }

  const byRole = await knex('users')
    .where({ hotel_id: HOTEL_ID })
    .whereNull('deleted_at')
    .whereIn('role', ['RECEPTIONIST', 'MANAGER', 'HOUSEKEEPING', 'ACCOUNTANT'])
    .groupBy('role')
    .select('role')
    .count({ total: '*' });

  console.log(`\nDone. Created ${created}, skipped ${skipped}.`);
  console.log('Staff by role:');
  byRole.forEach((row) => console.log(`  ${row.role}: ${row.total}`));
  console.log(`Temp password for new accounts: ${TEMP_PASSWORD} (must change on login)`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await knex.destroy();
  });

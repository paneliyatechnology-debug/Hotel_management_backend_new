/**
 * Add Profile module permission (profile.view) for Settings → Profile.
 * Copies grants from settings.view so existing roles keep access.
 *
 * @param { import('knex').Knex } knex
 */
exports.up = async function up(knex) {
  const code = 'profile.view';
  const existing = await knex('permissions').where({ code }).first();
  const now = knex.fn.now();

  if (!existing) {
    await knex('permissions').insert({
      code,
      module: 'profile',
      action: 'view',
      name: 'Profile',
      description: 'Access personal profile and hotel summary',
      display_order: 91,
      is_active: true,
      created_at: now,
      updated_at: now,
    });
  }

  const allPerms = await knex('permissions').select('id', 'code');
  const byCode = Object.fromEntries(allPerms.map((p) => [p.code, p.id]));
  const profileId = byCode[code];
  const settingsId = byCode['settings.view'];
  if (!profileId) return;

  // Copy from settings.view holders
  if (settingsId) {
    const holders = await knex('role_permissions').where({ permission_id: settingsId }).select('role_id');
    const existingLinks = await knex('role_permissions').where({ permission_id: profileId }).select('role_id');
    const have = new Set(existingLinks.map((r) => r.role_id));
    const insertRows = holders
      .filter((r) => !have.has(r.role_id))
      .map((r) => ({
        role_id: r.role_id,
        permission_id: profileId,
        created_at: now,
        updated_at: now,
      }));
    if (insertRows.length) await knex('role_permissions').insert(insertRows);
  }

  // Ensure system HOTEL_ADMIN / SUPER_ADMIN have profile.view
  for (const roleCode of ['SUPER_ADMIN', 'HOTEL_ADMIN']) {
    const role = await knex('roles')
      .where({ code: roleCode, is_system: true })
      .whereNull('hotel_id')
      .whereNull('deleted_at')
      .first();
    if (!role) continue;
    const link = await knex('role_permissions')
      .where({ role_id: role.id, permission_id: profileId })
      .first();
    if (!link) {
      await knex('role_permissions').insert({
        role_id: role.id,
        permission_id: profileId,
        created_at: now,
        updated_at: now,
      });
    }
  }
};

/**
 * @param { import('knex').Knex } knex
 */
exports.down = async function down(knex) {
  const row = await knex('permissions').where({ code: 'profile.view' }).first();
  if (!row) return;
  await knex('role_permissions').where({ permission_id: row.id }).del();
  await knex('permissions').where({ id: row.id }).del();
};

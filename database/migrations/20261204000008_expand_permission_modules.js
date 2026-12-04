/**
 * Expand RBAC modules so every hotel-portal sidebar item can be toggled independently.
 * Copies grants from related legacy modules where helpful.
 *
 * @param { import('knex').Knex } knex
 */
exports.up = async function up(knex) {
  const permissionDefs = [
    ['calendar', 'view', 'Calendar', 'Access room price calendar', 35],
    ['subscriptions', 'view', 'Subscription Plan', 'Access subscription plans and billing plans', 105],
    ['hotel_revenue', 'view', 'Hotel Revenue', 'Access hotel revenue reports', 85],
    ['hotel_info', 'view', 'Hotel Information', 'Access hotel information settings', 92],
    ['help_center', 'view', 'Help Center', 'Access demo videos and help center', 155],
  ];

  const existingPerms = await knex('permissions').select('id', 'code');
  const existingCodes = new Set(existingPerms.map((p) => p.code));
  const now = knex.fn.now();

  const rows = permissionDefs
    .filter(([module, action]) => !existingCodes.has(`${module}.${action}`))
    .map(([module, action, name, description, display_order]) => ({
      code: `${module}.${action}`,
      module,
      action,
      name,
      description,
      display_order,
      is_active: true,
      created_at: now,
      updated_at: now,
    }));

  if (rows.length) await knex('permissions').insert(rows);

  const allPerms = await knex('permissions').select('id', 'code');
  const byCode = Object.fromEntries(allPerms.map((p) => [p.code, p.id]));

  // Copy grants from related modules onto the new module permissions
  const copyMap = [
    ['rooms.view', 'calendar.view'],
    ['billing.view', 'subscriptions.view'],
    ['reports.view', 'hotel_revenue.view'],
    ['settings.view', 'hotel_info.view'],
    ['others.view', 'help_center.view'],
  ];

  for (const [fromCode, toCode] of copyMap) {
    const fromId = byCode[fromCode];
    const toId = byCode[toCode];
    if (!fromId || !toId) continue;

    const holders = await knex('role_permissions').where({ permission_id: fromId }).select('role_id');
    if (!holders.length) continue;

    const existing = await knex('role_permissions').where({ permission_id: toId }).select('role_id');
    const have = new Set(existing.map((r) => r.role_id));
    const insertRows = holders
      .filter((r) => !have.has(r.role_id))
      .map((r) => ({
        role_id: r.role_id,
        permission_id: toId,
        created_at: now,
        updated_at: now,
      }));
    if (insertRows.length) await knex('role_permissions').insert(insertRows);
  }

  // Ensure HOTEL_ADMIN / SUPER_ADMIN still have every permission
  const allIds = allPerms.map((p) => p.id);
  for (const code of ['SUPER_ADMIN', 'HOTEL_ADMIN']) {
    const role = await knex('roles')
      .where({ code, is_system: true })
      .whereNull('hotel_id')
      .whereNull('deleted_at')
      .first();
    if (!role) continue;
    const existing = await knex('role_permissions').where({ role_id: role.id }).select('permission_id');
    const have = new Set(existing.map((r) => r.permission_id));
    const insertRows = allIds
      .filter((pid) => !have.has(pid))
      .map((permission_id) => ({
        role_id: role.id,
        permission_id,
        created_at: now,
        updated_at: now,
      }));
    if (insertRows.length) await knex('role_permissions').insert(insertRows);
  }
};

/**
 * @param { import('knex').Knex } knex
 */
exports.down = async function down(knex) {
  const codes = [
    'calendar.view',
    'subscriptions.view',
    'hotel_revenue.view',
    'hotel_info.view',
    'help_center.view',
  ];
  const rows = await knex('permissions').whereIn('code', codes).select('id');
  const ids = rows.map((r) => r.id);
  if (ids.length) {
    await knex('role_permissions').whereIn('permission_id', ids).del();
    await knex('permissions').whereIn('id', ids).del();
  }
};

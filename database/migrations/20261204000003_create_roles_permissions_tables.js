/**
 * Roles & permissions (RBAC) tables + system seed.
 * users.role continues to store the role code string for backward compatibility.
 *
 * @param { import('knex').Knex } knex
 */
exports.up = async function up(knex) {
  const hasRoles = await knex.schema.hasTable('roles');
  if (!hasRoles) {
    await knex.schema.createTable('roles', (table) => {
      table.increments('id').primary();
      table.string('code', 64).notNullable();
      table.string('name', 120).notNullable();
      table.string('description', 500).nullable();
      table
        .integer('hotel_id')
        .unsigned()
        .nullable()
        .references('id')
        .inTable('hotels')
        .onDelete('CASCADE')
        .index();
      table.boolean('is_system').notNullable().defaultTo(false).index();
      table.boolean('is_active').notNullable().defaultTo(true);
      table.integer('display_order').notNullable().defaultTo(0);
      table.integer('permission_version').unsigned().notNullable().defaultTo(1);
      table.timestamp('deleted_at').nullable().index();
      table.timestamps(true, true);
      table.unique(['hotel_id', 'code']);
    });
  }

  const hasPermissions = await knex.schema.hasTable('permissions');
  if (!hasPermissions) {
    await knex.schema.createTable('permissions', (table) => {
      table.increments('id').primary();
      table.string('code', 80).notNullable().unique();
      table.string('module', 64).notNullable().index();
      table.string('action', 32).notNullable();
      table.string('name', 120).notNullable();
      table.string('description', 255).nullable();
      table.integer('display_order').notNullable().defaultTo(0);
      table.boolean('is_active').notNullable().defaultTo(true);
      table.timestamps(true, true);
      table.unique(['module', 'action']);
    });
  }

  const hasRolePermissions = await knex.schema.hasTable('role_permissions');
  if (!hasRolePermissions) {
    await knex.schema.createTable('role_permissions', (table) => {
      table.increments('id').primary();
      table
        .integer('role_id')
        .unsigned()
        .notNullable()
        .references('id')
        .inTable('roles')
        .onDelete('CASCADE')
        .index();
      table
        .integer('permission_id')
        .unsigned()
        .notNullable()
        .references('id')
        .inTable('permissions')
        .onDelete('CASCADE')
        .index();
      table.timestamps(true, true);
      table.unique(['role_id', 'permission_id']);
    });
  }

  // ----- Seed permissions -----
  const permissionDefs = [
    ['dashboard', 'view', 'Dashboard', 'Access dashboard overview', 10],
    ['bookings', 'view', 'View Bookings', 'View bookings list and details', 20],
    ['bookings', 'create', 'Create Bookings', 'Create new bookings', 21],
    ['bookings', 'update', 'Update Bookings', 'Update bookings', 22],
    ['bookings', 'delete', 'Delete Bookings', 'Delete bookings', 23],
    ['rooms', 'view', 'View Rooms', 'View rooms and tariffs', 30],
    ['rooms', 'create', 'Create Rooms', 'Create rooms and categories', 31],
    ['rooms', 'update', 'Update Rooms', 'Update rooms and tariffs', 32],
    ['rooms', 'delete', 'Delete Rooms', 'Delete rooms and categories', 33],
    ['calendar', 'view', 'Calendar', 'Access room price calendar', 35],
    ['channel_manager', 'view', 'Channel Manager', 'Access channel manager', 40],
    ['restaurant', 'view', 'Restaurant', 'Access restaurant module', 50],
    ['housekeeping', 'view', 'Housekeeping', 'View housekeeping board', 60],
    ['housekeeping', 'update', 'Update Housekeeping', 'Update room cleaning status', 61],
    ['inventory', 'view', 'Inventory', 'Access inventory module', 70],
    ['reports', 'view', 'Reports', 'View operational reports', 80],
    ['reports', 'export', 'Export Reports', 'Export report data', 81],
    ['hotel_revenue', 'view', 'Hotel Revenue', 'Access hotel revenue reports', 85],
    ['settings', 'view', 'Settings', 'View hotel settings', 90],
    ['settings', 'update', 'Update Settings', 'Update hotel settings', 91],
    ['hotel_info', 'view', 'Hotel Information', 'Access hotel information settings', 92],
    ['billing', 'view', 'Pending Payments', 'View billing and pending payments', 100],
    ['subscriptions', 'view', 'Subscription Plan', 'Access subscription plans', 105],
    ['guest_communication', 'view', 'Communication Center', 'Access communication center', 110],
    ['gst_reports', 'view', 'GST Report', 'View GST reports', 120],
    ['gst_reports', 'export', 'Export GST', 'Export GST reports', 121],
    ['staff', 'view', 'View Staff', 'View staff directory', 130],
    ['staff', 'create', 'Create Staff', 'Create staff accounts', 131],
    ['staff', 'update', 'Update Staff', 'Update staff accounts', 132],
    ['staff', 'delete', 'Delete Staff', 'Delete staff accounts', 133],
    ['guests', 'view', 'Guest Directory', 'View guest directory', 140],
    ['roles', 'view', 'View Roles', 'View roles and permissions', 150],
    ['roles', 'create', 'Create Roles', 'Create custom roles', 151],
    ['roles', 'update', 'Update Roles', 'Update roles and permissions', 152],
    ['roles', 'delete', 'Delete Roles', 'Delete custom roles', 153],
    ['help_center', 'view', 'Help Center', 'Access demo videos and help center', 155],
    ['others', 'view', 'Others', 'Access other modules', 160],
  ];

  const existingPerms = await knex('permissions').select('code');
  const existingCodes = new Set(existingPerms.map((p) => p.code));
  const permRows = permissionDefs
    .filter(([module, action]) => !existingCodes.has(`${module}.${action}`))
    .map(([module, action, name, description, display_order]) => ({
      code: `${module}.${action}`,
      module,
      action,
      name,
      description,
      display_order,
      is_active: true,
      created_at: knex.fn.now(),
      updated_at: knex.fn.now(),
    }));
  if (permRows.length) await knex('permissions').insert(permRows);

  // ----- Seed system roles -----
  const systemRoles = [
    {
      code: 'SUPER_ADMIN',
      name: 'Super Admin',
      description: 'Full access to all features across all hotels.',
      display_order: 1,
    },
    {
      code: 'HOTEL_ADMIN',
      name: 'Hotel Admin',
      description: 'Full access to rooms, tariffs, staff, GST reports, billing, and hotel settings.',
      display_order: 2,
    },
    {
      code: 'MANAGER',
      name: 'Front Desk Admin',
      description: 'Oversee bookings, staff operations, room readiness, and daily collections.',
      display_order: 3,
    },
    {
      code: 'RECEPTIONIST',
      name: 'Receptionist',
      description: 'Manage guest check-ins, check-outs, payments, KYC upload, and folio PDFs.',
      display_order: 4,
    },
    {
      code: 'HOUSEKEEPING',
      name: 'Housekeeping Staff',
      description: 'Update room cleaning and maintenance readiness status.',
      display_order: 5,
    },
    {
      code: 'RESTAURANT',
      name: 'Restaurant Staff',
      description: 'Access restaurant operations and related guest dining workflows.',
      display_order: 6,
    },
    {
      code: 'ACCOUNTANT',
      name: 'Accountant',
      description: 'Review GST reports, pending balances, and revenue settlements.',
      display_order: 7,
    },
  ];

  for (const role of systemRoles) {
    const found = await knex('roles')
      .where({ code: role.code, is_system: true })
      .whereNull('hotel_id')
      .whereNull('deleted_at')
      .first();
    if (!found) {
      await knex('roles').insert({
        ...role,
        hotel_id: null,
        is_system: true,
        is_active: true,
        permission_version: 1,
        created_at: knex.fn.now(),
        updated_at: knex.fn.now(),
      });
    }
  }

  const allPerms = await knex('permissions').select('id', 'code', 'module');
  const byCode = Object.fromEntries(allPerms.map((p) => [p.code, p.id]));
  const allIds = allPerms.map((p) => p.id);

  const rolePermissionMap = {
    SUPER_ADMIN: allIds,
    HOTEL_ADMIN: allIds.filter((id) => {
      const code = allPerms.find((p) => p.id === id)?.code || '';
      return !code.startsWith('roles.') || ['roles.view', 'roles.create', 'roles.update', 'roles.delete'].includes(code);
    }),
    MANAGER: [
      'dashboard.view',
      'bookings.view',
      'bookings.create',
      'bookings.update',
      'rooms.view',
      'rooms.update',
      'calendar.view',
      'housekeeping.view',
      'housekeeping.update',
      'guests.view',
      'staff.view',
      'billing.view',
      'subscriptions.view',
      'reports.view',
      'hotel_revenue.view',
      'settings.view',
      'hotel_info.view',
      'help_center.view',
      'others.view',
    ]
      .map((c) => byCode[c])
      .filter(Boolean),
    RECEPTIONIST: [
      'dashboard.view',
      'bookings.view',
      'bookings.create',
      'bookings.update',
      'rooms.view',
      'calendar.view',
      'guests.view',
      'billing.view',
      'guest_communication.view',
      'help_center.view',
      'others.view',
    ]
      .map((c) => byCode[c])
      .filter(Boolean),
    HOUSEKEEPING: [
      'dashboard.view',
      'housekeeping.view',
      'housekeeping.update',
      'rooms.view',
      'help_center.view',
      'others.view',
    ]
      .map((c) => byCode[c])
      .filter(Boolean),
    RESTAURANT: ['dashboard.view', 'restaurant.view', 'help_center.view', 'others.view']
      .map((c) => byCode[c])
      .filter(Boolean),
    ACCOUNTANT: [
      'dashboard.view',
      'reports.view',
      'reports.export',
      'hotel_revenue.view',
      'gst_reports.view',
      'gst_reports.export',
      'billing.view',
      'subscriptions.view',
      'help_center.view',
      'others.view',
    ]
      .map((c) => byCode[c])
      .filter(Boolean),
  };

  for (const [code, permissionIds] of Object.entries(rolePermissionMap)) {
    const role = await knex('roles')
      .where({ code, is_system: true })
      .whereNull('hotel_id')
      .whereNull('deleted_at')
      .first();
    if (!role) continue;
    const existing = await knex('role_permissions').where({ role_id: role.id }).select('permission_id');
    const have = new Set(existing.map((r) => r.permission_id));
    const rows = permissionIds
      .filter((pid) => pid && !have.has(pid))
      .map((permission_id) => ({
        role_id: role.id,
        permission_id,
        created_at: knex.fn.now(),
        updated_at: knex.fn.now(),
      }));
    if (rows.length) await knex('role_permissions').insert(rows);
  }
};

/**
 * @param { import('knex').Knex } knex
 */
exports.down = async function down(knex) {
  await knex.schema.dropTableIfExists('role_permissions');
  await knex.schema.dropTableIfExists('permissions');
  await knex.schema.dropTableIfExists('roles');
};

// @ts-check
/**
 * Global setup para E2E: prepara base de test y datos semilla.
 * Se ejecuta UNA VEZ antes de todas las specs.
 */
const { ensureTestDatabase, dropAllTables, createTables, seedTestData, TEST_DB_URL } = require('../integration/setup');

async function globalSetup() {
  process.env.DATABASE_URL = TEST_DB_URL;
  process.env.NODE_ENV = 'e2e';
  process.env.JWT_SECRET = 'e2e-only-secret-with-at-least-32-characters';
  process.env.SMTP_USER = 'test@velsoie.com';
  process.env.FRONTEND_URL = 'http://localhost:3000';

  console.log('\n=== E2E Global Setup ===');

  await ensureTestDatabase();
  await dropAllTables();
  await createTables();

  // Import pool con TEST_DB_URL y seedear
  const { Pool } = require('pg');
  const bcrypt = require('bcryptjs');
  const pool = new Pool({ connectionString: TEST_DB_URL });

  try {
    await pool.query(`
      ALTER TABLE staff ADD COLUMN IF NOT EXISTS reset_token TEXT;
      ALTER TABLE staff ADD COLUMN IF NOT EXISTS reset_token_expires TIMESTAMP;
    `);

    const hash = await bcrypt.hash('test123', 10);

    // Super admin
    await pool.query(
      `INSERT INTO super_admins (name, email, password) VALUES ($1, $2, $3) ON CONFLICT (email) DO NOTHING`,
      ['Admin Test', 'admin@test.com', hash]
    );

    // Tenant
    const tenant = await pool.query(
      `INSERT INTO tenants (slug, business_name, notification_email, status, plan)
       VALUES ($1, $2, $3, $4, $5) ON CONFLICT (slug) DO UPDATE SET status = EXCLUDED.status RETURNING id`,
      ['test-pelu', 'Peluquería Test', 'test@pelu.com', 'active', 'pro']
    );
    const tenantId = tenant.rows[0].id;

    await pool.query(
      `INSERT INTO tenant_permissions (tenant_id, feature_code, enabled, limit_value)
       SELECT $1, feature_code, enabled, limit_value
       FROM plan_feature_permissions
       WHERE plan_name = 'estandar'
       ON CONFLICT (tenant_id, feature_code) DO NOTHING`,
      [tenantId]
    );

    const otherTenant = await pool.query(
      `INSERT INTO tenants (slug, business_name, notification_email, status, plan)
       VALUES ($1, $2, $3, $4, $5) ON CONFLICT (slug) DO UPDATE SET status = EXCLUDED.status RETURNING id`,
      ['other-pelu', 'Otra Peluquería', 'other@pelu.com', 'active', 'premium']
    );
    const otherTenantId = otherTenant.rows[0].id;

    await pool.query(
      `INSERT INTO tenant_permissions (tenant_id, feature_code, enabled, limit_value)
       SELECT $1, feature_code, enabled, limit_value
       FROM plan_feature_permissions
       WHERE plan_name = 'premium'
       ON CONFLICT (tenant_id, feature_code) DO NOTHING`,
      [otherTenantId]
    );

    // Admin staff (dueño)
    await pool.query(
      `INSERT INTO staff (tenant_id, name, email, password, role)
       VALUES ($1, $2, $3, $4, $5) ON CONFLICT (email) DO NOTHING`,
      [tenantId, 'Dueño Test', 'admin@test-pelu.com', hash, 'admin']
    );

    // Regular staff
    await pool.query(
      `INSERT INTO staff (tenant_id, name, email, password, role)
       VALUES ($1, $2, $3, $4, $5) ON CONFLICT (email) DO NOTHING`,
      [tenantId, 'Peluquero Uno', 'staff@test-pelu.com', hash, 'staff']
    );

    const resetHash = await bcrypt.hash('oldpass789', 10);
    await pool.query(
      `INSERT INTO staff (tenant_id, name, email, password, role)
       VALUES ($1, $2, $3, $4, $5) ON CONFLICT (email) DO NOTHING`,
      [tenantId, 'Reset Test', 'reset-e2e@test-pelu.com', resetHash, 'staff']
    );
    await pool.query(
      `UPDATE staff
       SET reset_token = 'e2e-reset-token-known', reset_token_expires = '2099-12-31T23:59:59Z'
       WHERE email = 'reset-e2e@test-pelu.com'`
    );

    // Services
    await pool.query(
      `INSERT INTO services (tenant_id, name, duration, price, active)
       VALUES ($1, $2, $3, $4, $5)`,
      [tenantId, 'Corte de pelo', 30, 500, true]
    );
    await pool.query(
      `INSERT INTO services (tenant_id, name, duration, price, active)
       VALUES ($1, $2, $3, $4, $5)`,
      [tenantId, 'Corte + Barba', 60, 800, true]
    );

    await pool.query(
      `INSERT INTO staff (tenant_id, name, email, password, role)
       VALUES ($1, $2, $3, $4, $5) ON CONFLICT (email) DO NOTHING`,
      [otherTenantId, 'Dueño Otra Peluquería', 'admin@other-pelu.com', hash, 'admin']
    );
    await pool.query(
      `INSERT INTO services (tenant_id, name, duration, price, active)
       VALUES ($1, $2, $3, $4, $5)`,
      [otherTenantId, 'Servicio Exclusivo Otro Negocio', 30, 600, true]
    );
    await pool.query(
      `INSERT INTO products (tenant_id, name, price, stock)
       VALUES ($1, $2, $3, $4), ($5, $6, $7, $8)`,
      [tenantId, 'Producto Test Pelu', 100, 5, otherTenantId, 'Producto Otra Pelu', 200, 8]
    );
    await pool.query(
      `INSERT INTO appointments (tenant_id, client_name, client_phone, client_email, service, service_duration, appointment_date)
       VALUES
         ($1, $2, $3, $4, $5, $6, CURRENT_DATE + INTERVAL '12 hours'),
         ($7, $8, $9, $10, $11, $12, CURRENT_DATE + INTERVAL '13 hours')`,
      [
        tenantId, 'Cliente Test Pelu', '+59899111001', 'cliente-test@pelu.com', 'Corte de pelo', 30,
        otherTenantId, 'Cliente Otra Pelu', '+59899111002', 'cliente-test@otra.com', 'Servicio Exclusivo Otro Negocio', 30,
      ]
    );

    // User (client for login)
    await pool.query(
      `INSERT INTO users (username, password, role) VALUES ($1, $2, $3) ON CONFLICT (username) DO NOTHING`,
      ['cliente-e2e', hash, 'client']
    );

    // Plan prices
    await pool.query(
      `INSERT INTO plan_prices (plan_name, price, currency) VALUES
       ('pro', 990, 'UYU'), ('enterprise', 2490, 'UYU')
       ON CONFLICT (plan_name) DO NOTHING`
    );

    console.log('✅ Datos de prueba insertados');
  } finally {
    await pool.end();
  }

  console.log('=== E2E Global Setup Complete ===\n');
}

module.exports = globalSetup;

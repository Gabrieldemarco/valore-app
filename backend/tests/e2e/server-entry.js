// @ts-check
/**
 * Punto de entrada único para E2E: prepara DB, imprime debug, e inicia servidor.
 */
const TEST_DB_URL = process.env.TEST_DATABASE_URL ||
  'postgresql://postgres:orion1@localhost:5432/agenda_app_test';

let testDbUrl;
try {
  testDbUrl = new URL(TEST_DB_URL);
} catch {
  throw new Error('E2E tests require TEST_DATABASE_URL to be a valid local PostgreSQL URL ending in a "_test" database.');
}
const testDbName = decodeURIComponent(testDbUrl.pathname.replace(/^\/+/, ''));
const testDbHost = testDbUrl.hostname.replace(/^\[|\]$/g, '');
if (!['postgres:', 'postgresql:'].includes(testDbUrl.protocol)
  || !['localhost', '127.0.0.1', '::1'].includes(testDbHost)
  || !/^[A-Za-z0-9_]+_test$/.test(testDbName)) {
  throw new Error('E2E tests require TEST_DATABASE_URL to point to a local PostgreSQL database whose name ends in "_test".');
}

process.env.DATABASE_URL = TEST_DB_URL;
process.env.NODE_ENV = 'e2e';
process.env.JWT_SECRET = 'e2e-only-secret-with-at-least-32-characters';
process.env.SMTP_USER = 'test@velsoie.com';
process.env.FRONTEND_URL = 'http://localhost:3000';
process.env.PORT = '3099'; // Puerto distinto para evitar conflicto con dev server
process.env.MP_ACCESS_TOKEN = 'test-mp-token-e2e';
process.env.MP_WEBHOOK_SECRET = '';
process.env.LOGIN_RATE_LIMIT_MAX = '200';
process.env.APPOINTMENT_RATE_LIMIT_MAX = '200';
process.env.PASSWORD_RESET_RATE_LIMIT_MAX = '200';
process.env.API_RATE_LIMIT_MAX = '10000';

console.log('=== Iniciando servidor E2E ===');
console.log('Test database:', testDbName);

require('tsx/cjs');
require('../../server.ts');

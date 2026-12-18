jest.mock('../database', () => ({
  initDB: jest.fn().mockResolvedValue(),
  query: jest.fn(),
  queryOne: jest.fn(),
  pool: { end: jest.fn().mockResolvedValue() },
}));
jest.mock('../cron-billing', () => ({
  generateMonthlyInvoices: jest.fn(),
  sendPaymentReminders: jest.fn(),
  suspendOverdueTenants: jest.fn(),
  suspendExpiredFreeTrials: jest.fn(),
  backupDatabase: jest.fn(),
  sendAppointmentReminders: jest.fn(),
}));
jest.mock('../workers/notificationWorker', () => ({ default: null }));

describe('Sentry v10 server initialization', () => {
  const prevDsn = process.env.SENTRY_DSN;

  afterAll(() => {
    if (prevDsn === undefined) delete process.env.SENTRY_DSN;
    else process.env.SENTRY_DSN = prevDsn;
  });

  it('boots express app without throwing when SENTRY_DSN is set', () => {
    process.env.JWT_SECRET = 'test-secret-key-for-testing-32-chars';
    process.env.NODE_ENV = 'test';
    process.env.DATABASE_URL = 'postgresql://test:test@localhost:5432/test_db';
    process.env.SENTRY_DSN = 'https://public@example.ingest.sentry.io/123456';

    jest.resetModules();
    const app = require('../server');
    const Sentry = require('@sentry/node');

    expect(app).toBeDefined();
    expect(typeof app.use).toBe('function');
    expect(Sentry.isInitialized()).toBe(true);
  });
});


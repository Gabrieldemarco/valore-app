jest.mock('../database', () => ({
  queryOne: jest.fn().mockResolvedValue(null),
  query: jest.fn().mockResolvedValue({ rows: [] }),
  initDB: jest.fn().mockResolvedValue(),
  pool: { end: jest.fn().mockResolvedValue() },
}));

jest.mock('nodemailer', () => ({
  createTransport: jest.fn(() => ({
    sendMail: jest.fn().mockResolvedValue({ messageId: 'mock-id-123' }),
  })),
}));

process.env.SMTP_USER = 'test@velsoie.com';
process.env.SMTP_PASS = 'secret';

const { sendClientConfirmation, notifyStaff } = require('../services/notifications');
const { enqueueNotification } = require('../services/notificationQueue');

const mockTenant = {
  id: 1,
  slug: 'test-pelu',
  business_name: 'Peluquería Test',
  brand_primary_color: '#2563eb',
  business_address: 'Calle Falsa 123',
  business_phone: '+59899123456',
  notification_email: 'owner@test.com',
  notification_whatsapp: '+59899123456',
};

const mockAppointment = {
  client_name: 'María López',
  client_email: 'maria@test.com',
  client_phone: '+59899123456',
  appointment_date: new Date('2026-06-01T14:00:00').toISOString(),
  service: 'Corte de pelo',
  service_duration: 30,
  staff_name: 'Peluquero Uno',
  notes: 'Sin sal',
};

describe('sendClientConfirmation', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    jest.clearAllMocks();
    process.env.SMTP_USER = 'test@velsoie.com';
    process.env.SMTP_PASS = 'secret';
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  test('envía email cuando hay client_email', async () => {
    const result = await sendClientConfirmation(mockAppointment, mockTenant);
    expect(result.success).toBe(true);
    expect(result.simulated).toBeUndefined();
    expect(enqueueNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'email',
        to: mockAppointment.client_email,
        tenantId: mockTenant.id,
      })
    );
  });

  test('salta cuando no hay client_email', async () => {
    const result = await sendClientConfirmation({ ...mockAppointment, client_email: null }, mockTenant);
    expect(result.success).toBe(true);
    expect(result.enqueued).toBe(true);
    expect(enqueueNotification).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'whatsapp', to: mockAppointment.client_phone })
    );
  });

  test('encola la notificación para el worker aunque falte SMTP_USER global', async () => {
    delete process.env.SMTP_USER;
    const result = await sendClientConfirmation(mockAppointment, mockTenant);
    expect(result.success).toBe(true);
    expect(result.enqueued).toBe(true);
  });

  test('encola la notificación para el worker aunque falte SMTP_PASS global', async () => {
    delete process.env.SMTP_PASS;
    const result = await sendClientConfirmation(mockAppointment, mockTenant);
    expect(result.success).toBe(true);
    expect(result.enqueued).toBe(true);
  });

  test('incluye bienvenida y la hora local del cliente en el correo inicial', async () => {
    await sendClientConfirmation({
      ...mockAppointment,
      appointment_date: '2026-06-01T14:00:00.000Z',
      client_timezone: 'America/Montevideo',
    }, mockTenant, { isNewClient: true, awaitingDeposit: true });

    const email = enqueueNotification.mock.calls[0][0];
    expect(email.html).toContain('¡Te damos la bienvenida');
    expect(email.html).toContain('11:00');
    expect(email.html).toContain('America/Montevideo');
    expect(enqueueNotification).toHaveBeenCalledTimes(1);
  });
});

describe('notifyStaff', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    jest.clearAllMocks();
    process.env.SMTP_USER = 'test@velsoie.com';
    process.env.SMTP_PASS = 'secret';
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  test('notifica al staff cuando hay notification_email', async () => {
    const result = await notifyStaff(mockAppointment, mockTenant);
    expect(result.success).toBe(true);
    expect(result.simulated).toBeUndefined();
  });

  test('formatea el aviso del staff en la zona horaria del salón', async () => {
    await notifyStaff(
      { ...mockAppointment, appointment_date: '2026-06-01T14:00:00.000Z' },
      { ...mockTenant, timezone: 'America/Montevideo' }
    );
    expect(enqueueNotification.mock.calls[0][0].html).toContain('11:00');
  });

  test('salta cuando no hay notification_email', async () => {
    const result = await notifyStaff(mockAppointment, { ...mockTenant, notification_email: null });
    expect(result.success).toBe(true);
    expect(result.skipped).toBe('No recipients configured');
  });

  test('encola el aviso del staff aunque falte SMTP_USER global', async () => {
    delete process.env.SMTP_USER;
    const result = await notifyStaff(mockAppointment, mockTenant);
    expect(result.success).toBe(true);
    expect(result.enqueued).toBe(true);
  });
});

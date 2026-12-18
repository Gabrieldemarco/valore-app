import { Worker, Job } from 'bullmq';
import { connection, NotificationData } from '../services/notificationQueue';
import createEmailTransporter, { createEmailTransporterWithGoogle, createPlatformEmailSender } from '../services/email';
import { getStaffSmtpCredentials } from '../services/staff-smtp';
import { sendWhatsApp } from '../services/twilio';
import { sendPushToTenant, sendPushNotification } from '../services/web-push';
import logger from '../services/logger';

function isSmtpAuthenticationOrQuotaError(err: any): boolean {
  const responseCode = Number(err?.responseCode || err?.statusCode || 0);
  const message = String(err?.message || err?.response || '');
  return err?.code === 'EAUTH'
    || responseCode === 535
    || (responseCode === 550 && /limit|quota|daily user sending/i.test(message));
}

async function processEmail(data: NotificationData) {
  const { to, subject, html, text, tenantId, smtpStaffId, smtpEmail, smtpPass, data: extra } = data;

  let fromEmail = smtpEmail;
  let senderFrom: string | undefined;

  let transporter: import('nodemailer').Transporter | null = null;
  if (smtpStaffId && tenantId) {
    const staffCredentials = await getStaffSmtpCredentials(smtpStaffId, tenantId);
    if (staffCredentials) {
      fromEmail = staffCredentials.smtpEmail;
      transporter = createEmailTransporter(staffCredentials.smtpEmail, staffCredentials.smtpPassword);
    }
  }
  if (!transporter) transporter = await createEmailTransporterWithGoogle(smtpEmail, smtpPass, tenantId, false);
  if (!transporter && !smtpEmail && !smtpPass) {
    try {
      const platformSender = await createPlatformEmailSender();
      transporter = platformSender.transporter;
      fromEmail = platformSender.email;
      senderFrom = extra?.business_name
        ? `"${String(extra.business_name).replace(/[\r\n"\\]/g, '')}" <${platformSender.email}>`
        : platformSender.from;
    } catch { /* Se registra como simulado si tampoco hay SMTP de plataforma. */ }
  }
  if (!transporter) {
    logger.info('📧 [SIMULADO] Email a:', to);
    logger.info('⚠️ Configurar SMTP_USER y SMTP_PASS en .env para enviar emails reales');
    return { simulated: true };
  }

  const message = {
    from: senderFrom || (extra?.business_name ? `"${String(extra.business_name)}" <${fromEmail}>` : fromEmail),
    to,
    subject,
    html,
    text,
  };

  try {
    await transporter.sendMail(message);
  } catch (err: any) {
    if (senderFrom || !isSmtpAuthenticationOrQuotaError(err)) throw err;

    let platformSender;
    try {
      platformSender = await createPlatformEmailSender();
    } catch {
      throw err;
    }

    logger.warn('SMTP de negocio/profesional rechazó el envío; usando correo general de Velsoie', {
      errorCode: err.code || err.responseCode || 'SMTP_ERROR',
    });
    const fallbackFrom = extra?.business_name
      ? `"${String(extra.business_name).replace(/[\r\n"\\]/g, '')}" <${platformSender.email}>`
      : platformSender.from;
    await platformSender.transporter.sendMail({ ...message, from: fallbackFrom });
    logger.info('Email enviado con el remitente general de Velsoie');
    return { sent: true, to, usedPlatformFallback: true };
  }

  logger.info('✅ Email enviado a:', to);
  return { sent: true, to };
}

async function processWhatsApp(data: NotificationData) {
  const { to, body } = data;
  if (!to || !body) return { skipped: 'No phone or body' };

  const result = await sendWhatsApp(to, body);
  if (result.simulated) {
    return { simulated: true };
  }
  if (!result.success && !result.simulated) {
    throw new Error(`WhatsApp falló: ${result.error || 'unknown'}`);
  }
  return { sent: true, to };
}

async function processPush(data: NotificationData) {
  const { tenantId, data: extra } = data;
  if (!tenantId) return { skipped: 'No tenantId' };

  const payload = {
    title: String(extra?.title || 'Notificación'),
    body: String(extra?.body || ''),
    url: extra?.url as string | undefined,
  };

  await sendPushToTenant(tenantId, payload);
  return { sent: true, tenantId };
}

async function processSMS(data: NotificationData) {
  logger.info('📱 [SIMULADO] SMS a:', data.to);
  logger.info('⚠️ Configurar Twilio para enviar SMS reales');
  return { simulated: true };
}

const worker = connection ? new Worker(
  'notifications',
  async (job: Job) => {
    const data: NotificationData = job.data;
    logger.info('🔔 Procesando notificación', {
      type: data.type,
      to: data.to,
      jobId: job.id,
    });

    switch (data.type) {
      case 'email':
        return processEmail(data);
      case 'whatsapp':
        return processWhatsApp(data);
      case 'push':
        return processPush(data);
      case 'sms':
        return processSMS(data);
      default:
        throw new Error(`Unknown notification type: ${data.type}`);
    }
  },
  {
    connection,
    concurrency: 5,
  }
) : null;

worker?.on('failed', (job, err) => {
  logger.error('❌ Notificación fallida', {
    jobId: job?.id,
    type: job?.data?.type,
    to: job?.data?.to,
    error: err.message,
    attempts: job?.attemptsMade,
  });
});

worker?.on('completed', (job) => {
  logger.info('✅ Notificación completada', {
    jobId: job.id,
    type: job.data.type,
  });
});

worker?.on('error', (err) => {
  logger.error('Worker error:', err);
});

if (worker) logger.info('🔔 Worker de notificaciones iniciado (concurrency: 5)');

export default worker;

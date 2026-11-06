import { Router } from 'express';
import jwt from 'jsonwebtoken';
import { query, queryOne } from '../database';
import config from '../config';
import logger from '../services/logger';
import { authenticateStaff, requireFeature } from '../middleware';
import { buildAuthUrl, exchangeCodeForTokens, syncStaffCalendar, getCalendarStatus } from '../services/google-calendar';
import { buildSmtpAuthUrl, exchangeCodeForSmtpTokens, getSmtpAccessToken, getSmtpStatus, deleteSmtpTokens, storeSmtpTokens } from '../services/google-smtp';
import { createEmailTransporterWithGoogle } from '../services/email';

const FRONTEND_URL = config.FRONTEND_URL;

export default function calendarRoutes() {
  const router = Router();

  router.get('/auth/google/calendar', (req, res) => {
    const staffToken = req.query.staff_token as string;
    let staffId: number | null = null;
    if (staffToken) {
      try {
        const decoded: any = jwt.verify(staffToken, config.JWT_SECRET, { algorithms: [config.JWT_ALGORITHM] });
        staffId = decoded.id;
      } catch { /* token inválido: continuar sin staffId */ }
    }
    if (!staffId) return res.redirect(`${FRONTEND_URL}/staff/dashboard?calendar=error&reason=auth_required`);
    const state = Buffer.from(JSON.stringify({ staff_id: staffId, redirect: '/staff/dashboard' })).toString('base64');
    res.redirect(buildAuthUrl(state));
  });

  router.get('/auth/google/calendar/callback', async (req, res) => {
    try {
      const { code, state, error } = req.query;
      if (error) {
        logger.error('Google Calendar auth error:', error);
        return res.redirect(`${FRONTEND_URL}/staff/dashboard?calendar=error&reason=${error}`);
      }
      if (!code) {
        return res.redirect(`${FRONTEND_URL}/staff/dashboard?calendar=error&reason=no_code`);
      }

      const tokenData = await exchangeCodeForTokens(code as string);
      if (!tokenData.access_token) {
        logger.error('Calendar token exchange error:', tokenData);
        return res.redirect(`${FRONTEND_URL}/staff/dashboard?calendar=error&reason=token_exchange`);
      }

      const userInfoResp = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
        headers: { Authorization: `Bearer ${tokenData.access_token}` },
      });
      const userInfo: any = await userInfoResp.json();

      const staffToken = (req as any).staffToken || (req as any).query?.staff_token;
      let staffId: number | null = null;

      if (staffToken) {
        try {
          const decoded: any = jwt.verify(staffToken, config.JWT_SECRET, { algorithms: [config.JWT_ALGORITHM] });
          staffId = decoded.id;
        } catch { /* token inválido: continuar sin staffId */ }
      }

      if (!staffId) {
        try {
          const stateData = JSON.parse(Buffer.from((state as string) || '{}', 'base64').toString('utf-8'));
          if (stateData.staff_id) staffId = stateData.staff_id;
        } catch { /* state inválido: continuar sin staffId */ }
      }

      if (!staffId) {
        return res.redirect(`${FRONTEND_URL}/staff/dashboard?calendar=error&reason=staff_required`);
      }

      const staff = await queryOne('SELECT id, tenant_id FROM staff WHERE id = $1', [staffId]);
      if (!staff) {
        return res.redirect(`${FRONTEND_URL}/staff/dashboard?calendar=error&reason=staff_not_found`);
      }

      const expiry = tokenData.expires_in ? new Date(Date.now() + tokenData.expires_in * 1000) : null;

      await query(
        `INSERT INTO google_calendar_tokens (staff_id, tenant_id, access_token, refresh_token, token_expiry, calendar_id, google_email, sync_enabled)
         VALUES ($1, $2, $3, $4, $5, 'primary', $6, true)
         ON CONFLICT (staff_id)
         DO UPDATE SET access_token = EXCLUDED.access_token, refresh_token = COALESCE(EXCLUDED.refresh_token, google_calendar_tokens.refresh_token),
           token_expiry = EXCLUDED.token_expiry, google_email = EXCLUDED.google_email, sync_enabled = true`,
        [staffId, staff.tenant_id, tokenData.access_token, tokenData.refresh_token || null, expiry, userInfo.email || '']
      );

      await syncStaffCalendar(staffId, staff.tenant_id);

      res.redirect(`${FRONTEND_URL}/staff/dashboard?calendar=connected`);
    } catch (err: any) {
      logger.error('Calendar callback error:', err);
      res.redirect(`${FRONTEND_URL}/staff/dashboard?calendar=error&reason=callback_error`);
    }
  });

  router.get('/api/calendar/status', authenticateStaff, requireFeature('calendar_sync'), async (req, res) => {
    try {
      const staffId = (req as any).user?.id;
      if (!staffId) return res.status(401).json({ error: 'Staff required' });
      const status = await getCalendarStatus(staffId);
      res.json(status);
    } catch (err: any) {
      logger.error('Calendar status error:', err);
      res.status(500).json({ error: 'Error getting calendar status' });
    }
  });

  router.post('/api/calendar/sync', authenticateStaff, requireFeature('calendar_sync'), async (req, res) => {
    try {
      const staffId = (req as any).user?.id;
      const tenantId = (req as any).user?.tenant_id;
      if (!staffId) return res.status(401).json({ error: 'Staff required' });
      const result = await syncStaffCalendar(staffId, tenantId);
      res.json(result);
    } catch (err: any) {
      logger.error('Calendar sync error:', err);
      res.status(500).json({ error: 'Error syncing calendar' });
    }
  });

  router.delete('/api/calendar/disconnect', authenticateStaff, requireFeature('calendar_sync'), async (req, res) => {
    try {
      const staffId = (req as any).user?.id;
      if (!staffId) return res.status(401).json({ error: 'Staff required' });
      await query('DELETE FROM google_calendar_tokens WHERE staff_id = $1', [staffId]);
      await query('UPDATE appointments SET google_event_id = NULL WHERE tenant_id IN (SELECT tenant_id FROM staff WHERE id = $1)', [staffId]);
      res.json({ success: true });
    } catch (err: any) {
      logger.error('Calendar disconnect error:', err);
      res.status(500).json({ error: 'Error disconnecting calendar' });
    }
  });

  router.get('/auth/google/smtp', (req, res) => {
    const staffToken = req.query.staff_token as string;
    let staffId: number | null = null;
    if (staffToken) {
      try {
        const decoded: any = jwt.verify(staffToken, config.JWT_SECRET, { algorithms: [config.JWT_ALGORITHM] });
        staffId = decoded.id;
      } catch { /* token inválido */ }
    }
    if (!staffId) return res.redirect(`${FRONTEND_URL}/staff/dashboard?smtp=error&reason=auth_required`);

    queryOne('SELECT tenant_id FROM staff WHERE id = $1', [staffId]).then(staff => {
      if (!staff) {
        return res.redirect(`${FRONTEND_URL}/staff/dashboard?smtp=error&reason=staff_not_found`);
      }
      const state = Buffer.from(JSON.stringify({ staff_id: staffId, tenant_id: staff.tenant_id, redirect: '/staff/dashboard' })).toString('base64');
      res.redirect(buildSmtpAuthUrl(state));
    }).catch((err: any) => {
      logger.error('SMTP auth redirect error:', err);
      res.redirect(`${FRONTEND_URL}/staff/dashboard?smtp=error&reason=db_error`);
    });
  });

  router.get('/auth/google/smtp/callback', async (req, res) => {
    try {
      const { code, state, error } = req.query;
      if (error) {
        return res.redirect(`${FRONTEND_URL}/staff/dashboard?smtp=error&reason=${encodeURIComponent(String(error))}`);
      }
      if (!code) {
        return res.redirect(`${FRONTEND_URL}/staff/dashboard?smtp=error&reason=no_code`);
      }

      let stateData: any = {};
      try {
        stateData = JSON.parse(Buffer.from((state as string) || '{}', 'base64').toString('utf-8'));
      } catch { /* state inválido */ }

      const tokenData = await exchangeCodeForSmtpTokens(code as string);
      if (!tokenData.access_token) {
        logger.error('SMTP token exchange error:', tokenData);
        return res.redirect(`${FRONTEND_URL}/staff/dashboard?smtp=error&reason=token_exchange`);
      }

      const userInfoResp = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
        headers: { Authorization: `Bearer ${tokenData.access_token}` },
      });
      const userInfo: any = await userInfoResp.json();
      if (!userInfo.email) {
        return res.redirect(`${FRONTEND_URL}/staff/dashboard?smtp=error&reason=email_required`);
      }

      const tenantId = stateData.tenant_id;
      if (!tenantId) {
        return res.redirect(`${FRONTEND_URL}/staff/dashboard?smtp=error&reason=tenant_required`);
      }

      await storeSmtpTokens(tenantId, tokenData, userInfo.email);
      await query('UPDATE tenants SET smtp_email = $1 WHERE id = $2', [userInfo.email, tenantId]);

      res.redirect(`${FRONTEND_URL}/staff/dashboard?smtp=connected`);
    } catch (err: any) {
      logger.error('SMTP callback error:', err);
      res.redirect(`${FRONTEND_URL}/staff/dashboard?smtp=error&reason=callback_error`);
    }
  });

  router.get('/api/smtp/status', authenticateStaff, async (req, res) => {
    try {
      const tenantId = (req as any).user?.tenant_id;
      if (!tenantId) return res.status(401).json({ error: 'Staff required' });
      const status = await getSmtpStatus(tenantId);
      res.json(status);
    } catch (err: any) {
      logger.error('SMTP status error:', err);
      res.status(500).json({ error: 'Error getting SMTP status' });
    }
  });

  router.delete('/api/smtp/disconnect', authenticateStaff, async (req, res) => {
    try {
      const tenantId = (req as any).user?.tenant_id;
      if (!tenantId) return res.status(401).json({ error: 'Staff required' });
      await deleteSmtpTokens(tenantId);
      res.json({ success: true });
    } catch (err: any) {
      logger.error('SMTP disconnect error:', err);
      res.status(500).json({ error: 'Error disconnecting SMTP' });
    }
  });

  router.post('/api/smtp/test', authenticateStaff, async (req, res) => {
    try {
      const tenantId = (req as any).user?.tenant_id;
      if (!tenantId) return res.status(401).json({ error: 'Staff required' });

      const tenant = await queryOne(
        'SELECT id, business_name, notification_email, smtp_email, smtp_password FROM tenants WHERE id = $1',
        [tenantId]
      );
      if (!tenant) return res.status(404).json({ error: 'Tenant not found' });

      const targetEmail = req.body?.to || tenant.notification_email || (req as any).user?.email || tenant.smtp_email;
      if (!targetEmail) {
        return res.status(400).json({ error: 'No se encontró una dirección de correo de destino para la prueba.' });
      }

      const smtpEmail = req.body?.smtp_email || tenant.smtp_email;
      const smtpPass = req.body?.smtp_password || tenant.smtp_password;

      const transporter = await createEmailTransporterWithGoogle(smtpEmail, smtpPass, tenantId);
      if (!transporter) {
        return res.status(400).json({
          error: 'No hay configuración de correo activa. Conecta tu cuenta de Google o guarda tu usuario y contraseña de aplicación SMTP.',
        });
      }

      const senderFrom = smtpEmail || process.env.SMTP_USER || 'no-reply@velsoie.com';
      const senderName = tenant.business_name || 'Velsoie';

      await transporter.sendMail({
        from: `"${senderName}" <${senderFrom}>`,
        to: targetEmail,
        subject: `[Prueba de Correo] Configuración exitosa de ${senderName}`,
        html: `
          <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; max-width: 560px; margin: 0 auto; padding: 28px 24px; border: 1px solid #e2e8f0; border-radius: 12px; background: #ffffff; color: #1e293b;">
            <div style="margin-bottom: 20px;">
              <span style="background: #ecfdf5; color: #059669; font-weight: 600; font-size: 12px; padding: 4px 10px; border-radius: 9999px; text-transform: uppercase; letter-spacing: 0.5px;">Prueba Exitosa</span>
            </div>
            <h2 style="color: #0f172a; margin: 0 0 12px 0; font-size: 20px; font-weight: 700;">¡Tu correo está listo para enviar notificaciones! 🎉</h2>
            <p style="color: #475569; font-size: 14px; line-height: 1.6; margin: 0 0 16px 0;">
              Hola, este es un mensaje de prueba para verificar que la cuenta de correo de <strong>${senderName}</strong> está conectada correctamente.
            </p>
            <div style="margin: 20px 0; padding: 16px; background: #f8fafc; border-radius: 8px; border: 1px solid #e2e8f0; font-size: 13px; line-height: 1.6;">
              <p style="margin: 0 0 6px 0; color: #64748b;"><strong>Remitente que verán tus clientes:</strong> <span style="color: #0f172a;">${senderFrom}</span></p>
              <p style="margin: 0; color: #64748b;"><strong>Destinatario de la prueba:</strong> <span style="color: #0f172a;">${targetEmail}</span></p>
            </div>
            <p style="color: #475569; font-size: 13px; line-height: 1.6; margin: 0 0 20px 0;">
              A partir de ahora, cuando tus clientes agenden, reprogramen o reciban recordatorios, los correos saldrán directamente desde tu dirección con el nombre de tu negocio.
            </p>
            <div style="border-top: 1px solid #f1f5f9; padding-top: 16px; font-size: 12px; color: #94a3b8;">
              Enviado desde el sistema de gestión de turnos Velsoie.
            </div>
          </div>
        `,
      });

      res.json({ success: true, message: `Correo de prueba enviado con éxito a ${targetEmail}` });
    } catch (err: any) {
      logger.error('SMTP test error:', err);
      res.status(400).json({ error: err.message || 'Error al enviar correo de prueba' });
    }
  });

  return router;
}

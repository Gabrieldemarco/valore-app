
import { Router } from 'express';
import { body } from 'express-validator';
import crypto from 'crypto';
import NodeCache from 'memory-cache';
import { query, queryOne, getClient } from '../database';
import logger from '../services/logger';
import { sendClientConfirmation, notifyStaff } from '../services/notifications';
import { createPreference as mpCreatePreference, isConfigured as mpConfigured } from '../services/mercadopago-client';
import { MP_CURRENCY } from '../services/payment-config';
import { formatTimeInTimeZone, getZonedDateString, getZonedDayBounds, zonedDateTimeToUtc } from '../utils/timezone';
import config from '../config';
import { validate,
  authenticateStaff,
  identifyTenant,
  checkTenantActive,
  checkTrialExpiration,
  checkPlanLimits, } from '../middleware';

/**
 * @param {(date: string, duration: number, appointments: Array<{appointment_date: string, service_duration: number}>, tenantConfig?: {startHour?: number, endHour?: number, workDays?: number[]}, blockedDates?: Array<{date: string}>, timeZone?: string) => string[]} generateAvailableSlots
 * @param {import('express').RequestHandler} appointmentLimiter
 * @returns {import('express').Router}
 */
export default function(generateAvailableSlots, appointmentLimiter, publicLimiter) {
  const router = Router();
  router.use('/', publicLimiter);

  // --- Helper functions for booking ---
  async function validateBookingRequest(req, res, tenant) {
    if (new Date(req.body.appointmentDate) <= new Date()) {
      res.status(400).json({ error: 'La fecha del turno debe ser futura' });
      return null;
    }
    if (tenant.plan === 'free' && tenant.trial_end_date && new Date() > new Date(tenant.trial_end_date)) {
      res.status(403).json({ error: 'El período de prueba ha finalizado. No se pueden reservar nuevos turnos.' });
      return null;
    }
    if (!(await checkPlanLimits(tenant.id, 'appointments'))) {
      res.status(403).json({ error: 'Límite de plan alcanzado. Contactá al administrador.' });
      return null;
    }
    const { clientName, clientPhone, clientEmail, clientTimezone, serviceId, serviceIds, staffId, appointmentDate, notes, recurring, couponCode } = req.body;
    const resolvedClientTimezone = clientTimezone || tenant.timezone || 'UTC';
    if (!clientEmail?.trim()) {
      res.status(400).json({ error: 'El correo electrónico es obligatorio' });
      return null;
    }
    if (!clientName || !clientPhone || (!serviceId && !serviceIds) || !appointmentDate) {
      res.status(400).json({ error: 'Datos obligatorios faltantes' });
      return null;
    }
    return { clientName, clientPhone, clientEmail, clientTimezone: resolvedClientTimezone, serviceId, serviceIds, staffId, appointmentDate, notes, recurring, couponCode };
  }

  async function resolveServiceAndStaff(serviceId, staffId, tenantId, res, appointmentDate?) {
    const service = await queryOne(
      'SELECT * FROM services WHERE id = $1 AND tenant_id = $2 AND active = true',
      [serviceId, tenantId]
    );
    if (!service) {
      res.status(404).json({ error: 'Servicio no disponible' });
      return null;
    }
    const validStaffId = await resolveStaff(staffId, tenantId, res, service.duration, appointmentDate);
    if (validStaffId === null && staffId) return null;
    return { service, validStaffId };
  }

  async function resolveStaff(staffId, tenantId, res, duration, appointmentDate?) {
    if (staffId) {
      const staffMember = await queryOne(
        'SELECT id, name, email FROM staff WHERE id = $1 AND tenant_id = $2 AND active = true',
        [staffId, tenantId]
      );
      if (!staffMember) {
        res.status(400).json({ error: 'Peluquero no válido para esta peluquería' });
        return null;
      }
      return staffMember.id;
    }
    if (appointmentDate) {
      const slotDate = new Date(appointmentDate);
      const slotEnd = new Date(slotDate.getTime() + duration * 60000);
      const autoAssign = await query(
        `SELECT s.id, COUNT(a.id) AS appointment_count
         FROM staff s
         LEFT JOIN appointments a ON a.staff_id = s.id
           AND a.appointment_date < $3
           AND a.appointment_date + (a.service_duration * interval '1 minute') > $2
           AND a.status NOT IN ('cancelled', 'no-show')
         WHERE s.tenant_id = $1 AND s.active = true
         GROUP BY s.id
         HAVING COUNT(a.id) = 0
         ORDER BY (SELECT COUNT(*) FROM appointments WHERE staff_id = s.id AND appointment_date > NOW() AND status != 'cancelled') ASC
         LIMIT 1`,
        [tenantId, slotDate.toISOString(), slotEnd.toISOString()]
      );
      if (autoAssign.rows.length > 0) return autoAssign.rows[0].id;
    }
    return null;
  }

  function buildAppointmentDates(appointmentDate, recurring, service, timeZone) {
    const clientToken = crypto.randomUUID();
    const appointmentStatus = service.deposit_amount > 0 ? 'pending' : 'confirmed';
    const recurringGroup = crypto.randomUUID();
    const appointmentDates: { date: string; token: string }[] = [{ date: appointmentDate, token: clientToken }];
    if (recurring && recurring.frequency && recurring.count > 1) {
      const frequencies: Record<string, number> = { weekly: 7, biweekly: 14, monthly: 30 };
      const interval = frequencies[recurring.frequency] || 7;
      for (let i = 1; i < Math.min(recurring.count, 12); i++) {
        const currentDate = new Date(appointmentDate);
        const localDate = getZonedDateString(currentDate, timeZone);
        const [year, month, day] = localDate.split('-').map(Number);
        const nextLocalDate = new Date(Date.UTC(year, month - 1, day + interval * i));
        const nextDateString = `${nextLocalDate.getUTCFullYear()}-${String(nextLocalDate.getUTCMonth() + 1).padStart(2, '0')}-${String(nextLocalDate.getUTCDate()).padStart(2, '0')}`;
        const nextDate = zonedDateTimeToUtc(nextDateString, formatTimeInTimeZone(currentDate, timeZone), timeZone);
        if (!nextDate || nextDate <= new Date()) continue;
        appointmentDates.push({ date: nextDate.toISOString(), token: crypto.randomUUID() });
      }
    }
    return { clientToken, appointmentStatus, recurringGroup, appointmentDates };
  }

  function buildRecurringInfo(recurring, count) {
    return recurring && recurring.count > 1
      ? { recurring: true, recurring_frequency: recurring.frequency, recurring_count: count }
      : {};
  }

  async function handleDepositCheckout(service, appointment, req, tenant) {
    if (!(service.deposit_amount > 0 && mpConfigured())) return null;
    try {
      const origin = (process.env.BASE_URL || `${req.protocol}://${req.get('host')}`).replace(/\/$/, '');
      const successUrl = `${origin}/p/${tenant.slug}/manage/${appointment.client_token}?deposit=ok`;
      const failureUrl = `${origin}/p/${tenant.slug}/manage/${appointment.client_token}?deposit=fail`;
      const preference = await mpCreatePreference({
        items: [{
          title: `Seña ${service.name} - ${tenant.business_name}`,
          quantity: 1,
          currency_id: MP_CURRENCY,
          unit_price: parseFloat(service.deposit_amount),
        }],
        external_reference: `appointment:${appointment.id}`,
        back_urls: { success: successUrl, failure: failureUrl, pending: successUrl },
        notification_url: `${origin}/api/payments/mercadopago/webhook`,
        auto_return: 'approved',
      });
      const checkoutUrl = preference.init_point || preference.sandbox_init_point;
      await query('UPDATE appointments SET deposit_preference_id = $1 WHERE id = $2', [preference.id, appointment.id]);
      await query(
        `INSERT INTO payments (tenant_id, amount, currency, method, status, raw_payload)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [tenant.id, service.deposit_amount, MP_CURRENCY, 'mercadopago', 'pending', JSON.stringify(preference)]
      );
      return checkoutUrl;
    } catch (mpErr: any) {
      logger.error('Error creando preferencia de seña', { error: mpErr.message });
      return null;
    }
  }

  function sendNotifications(appointment, tenant, status, isNewClient = false) {
    if (status === 'confirmed' || isNewClient) {
      sendClientConfirmation(appointment, tenant, {
        isNewClient,
        awaitingDeposit: status !== 'confirmed',
      }).catch(e => logger.error('Error notificacion cliente', { error: e.message }));
    }
    if (status === 'confirmed') {
      notifyStaff(appointment, tenant).catch(e => logger.error('Error notificacion staff', { error: e.message }));
    }
  }

  const requireActivePublicTenant = (req, res, next) => {
    if (!req.tenant) return res.status(404).json({ error: 'Peluquería no encontrada' });
    if (req.tenant.status !== 'active') return res.status(403).json({ error: 'Peluquería no disponible' });
    if (!req.tenant.landing_enabled) return res.status(404).json({ error: 'Peluquería no encontrada' });
    next();
  };

  router.get('/:slug/config', identifyTenant, requireActivePublicTenant, (req, res) => {
    const cacheKey = `config:${req.params.slug}`;
    const cached = NodeCache.get(cacheKey);
    if (cached) return res.json(cached);
    const body = {
      tenant: {
        slug: req.tenant.slug,
        business_name: req.tenant.business_name,
        brand_primary_color: req.tenant.brand_primary_color,
        brand_secondary_color: req.tenant.brand_secondary_color,
        brand_logo_url: req.tenant.brand_logo_url,
        business_phone: req.tenant.business_phone,
        captcha_enabled: req.tenant.captcha_enabled || false,
      },
      captcha_site_key: config.TURNSTILE_SITE_KEY || null,
    };
    NodeCache.put(cacheKey, body, 120000);
    res.json(body);
  });

  router.get('/:slug/services', identifyTenant, requireActivePublicTenant, async (req, res) => {
    const cacheKey = `services:${req.params.slug}`;
    const cached = NodeCache.get(cacheKey);
    if (cached) return res.json(cached);
    try {
      const services = await query(
        `SELECT s.id, s.name, s.duration, s.price, s.category, s.category_id, s.description, s.image,
                sc.name AS category_name, sc.parent_id AS category_parent_id
         FROM services s
         LEFT JOIN service_categories sc ON sc.id = s.category_id
         WHERE s.tenant_id = $1 AND s.active = true
         ORDER BY sc.sort_order, sc.name, s.name`,
        [req.tenant.id]
      );

      const serviceIds = services.rows.map(s => s.id);
      const images = serviceIds.length > 0
        ? (await query(
            `SELECT si.id, si.service_id, si.url, si.sort_order FROM service_images si WHERE si.service_id = ANY($1) ORDER BY si.sort_order, si.id`,
            [serviceIds]
          )).rows
        : [];

      const imagesByService: Record<number, any[]> = {};
      for (const img of images) {
        if (!imagesByService[img.service_id]) imagesByService[img.service_id] = [];
        imagesByService[img.service_id].push({ id: img.id, url: img.url, sort_order: img.sort_order });
      }

      const servicesWithImages = services.rows.map(s => ({
        ...s,
        images: imagesByService[s.id] || [],
      }));

      const body = {
        tenant: {
          slug: req.tenant.slug,
          business_name: req.tenant.business_name,
          brand_primary_color: req.tenant.brand_primary_color,
          brand_secondary_color: req.tenant.brand_secondary_color,
          brand_logo_url: req.tenant.brand_logo_url,
          business_phone: req.tenant.business_phone,
          captcha_enabled: req.tenant.captcha_enabled || false,
        },
        services: servicesWithImages,
      };
      NodeCache.put(cacheKey, body, 60000);
      res.json(body);
    } catch (err: any) {
      logger.error(err);
      res.status(500).json({ error: 'Error al cargar servicios' });
    }
  });

  router.get('/:slug/availability', identifyTenant, requireActivePublicTenant, async (req, res) => {
    try {
      const { date, serviceId, serviceIds } = req.query as { date?: string; serviceId?: string; serviceIds?: string };
      if (!date) return res.status(400).json({ error: 'Fecha y serviceId requeridos' });
      let totalDuration = 0;
      if (serviceIds) {
        const ids = String(serviceIds).split(',').map(Number);
        const servicesResult = await query('SELECT duration FROM services WHERE id = ANY($1) AND tenant_id = $2 AND active = true', [ids, req.tenant.id]);
        if (servicesResult.rows.length === 0) return res.status(404).json({ error: 'Servicio no encontrado' });
        totalDuration = servicesResult.rows.reduce((sum, s) => sum + s.duration, 0);
      } else if (serviceId) {
        const service = await queryOne('SELECT * FROM services WHERE id = $1 AND tenant_id = $2 AND active = true', [serviceId, req.tenant.id]);
        if (!service) return res.status(404).json({ error: 'Servicio no encontrado' });
        totalDuration = service.duration;
      } else {
        return res.status(400).json({ error: 'Fecha y serviceId requeridos' });
      }
      const timeZone = req.tenant.timezone || 'America/Montevideo';
      const [dayStart, dayEnd] = getZonedDayBounds(date, timeZone);
      const existing = await query(
        `SELECT appointment_date, service_duration FROM appointments
         WHERE tenant_id = $1 AND appointment_date >= $2 AND appointment_date < $3 AND status != 'cancelled'`,
        [req.tenant.id, dayStart, dayEnd]
      );

      let hoursConfig = null;
      if (req.tenant.opening_hours) {
        try {
          hoursConfig = typeof req.tenant.opening_hours === 'string'
            ? JSON.parse(req.tenant.opening_hours)
            : req.tenant.opening_hours;
        } catch (e: any) {
          logger.error('Error parsing hours', { error: e.message });
        }
      }

      const blockedDates = await query('SELECT date FROM blocked_dates WHERE tenant_id = $1', [req.tenant.id]);

      const rawSlots = generateAvailableSlots(date, totalDuration, existing.rows, hoursConfig, blockedDates.rows, timeZone);
      const slots = rawSlots.map((iso: string) => {
        const d = new Date(iso);
        const time = formatTimeInTimeZone(d, timeZone);
        return { time, datetime: d.toISOString(), available: true };
      });
      res.set('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.json({ slots });
    } catch (err: any) {
      logger.error(err);
      res.status(500).json({ error: 'Error al verificar disponibilidad' });
    }
  });

  /**
   * Crea uno o más turnos (booking público):
   * - Si el servicio tiene deposit_amount > 0, el turno nace como "pending"
   * - Si se envía recurring.frequency, genera hasta 12 turnos recurrentes
   * - Retorna management_link para autogestión y checkout_url si requiere seña
   */
  router.post('/:slug/appointments', appointmentLimiter, identifyTenant, requireActivePublicTenant, [
    body('clientName').trim().isLength({ min: 2, max: 100 }).matches(/^\S+\s+\S+/).withMessage('Ingresá nombre y apellido').escape(),
    body('clientPhone').trim().customSanitizer(value => value.replace(/[\s().-]/g, '')).matches(/^\+[1-9]\d{7,14}$/).withMessage('El teléfono debe incluir el código de país'),
    body('clientEmail').trim().notEmpty().withMessage('El correo electrónico es obligatorio').isEmail().withMessage('Email inválido').normalizeEmail(),
    body('clientTimezone').optional({ values: 'falsy' }).trim().isLength({ min: 1, max: 100 }).custom(value => {
      try {
        new Intl.DateTimeFormat('en-US', { timeZone: value });
        return true;
      } catch {
        return false;
      }
    }).withMessage('Zona horaria inválida'),
    body('serviceId').optional({ values: 'null', nullable: true }).isInt({ min: 1 }).withMessage('serviceId inválido'),
    body('serviceIds').optional({ values: 'null', nullable: true }).isArray().withMessage('serviceIds debe ser un array'),
    body('appointmentDate').isISO8601().withMessage('Fecha inválida'),
    body('captchaToken').optional().isString().withMessage('captchaToken inválido'),
  ], validate, async (req, res) => {
    try {
      const validated = await validateBookingRequest(req, res, req.tenant);
      if (!validated) return;
      const { clientName, clientPhone, clientEmail, clientTimezone, serviceId, serviceIds, staffId, appointmentDate, notes, recurring, couponCode } = validated;

      let resolved;
      if (serviceIds) {
        const ids = serviceIds;
        const servicesResult = await query('SELECT * FROM services WHERE id = ANY($1) AND tenant_id = $2 AND active = true', [ids, req.tenant.id]);
        if (servicesResult.rows.length === 0) return res.status(404).json({ error: 'Servicio no disponible' });
        const combinedService = {
          id: servicesResult.rows[0].id,
          name: servicesResult.rows.map(s => s.name).join(' + '),
          duration: servicesResult.rows.reduce((sum, s) => sum + s.duration, 0),
          price: servicesResult.rows.reduce((sum, s) => sum + parseFloat(s.price || 0), 0),
          deposit_amount: servicesResult.rows.reduce((sum, s) => sum + parseFloat(s.deposit_amount || 0), 0),
        };
        const resolvedStaffId = await resolveStaff(staffId, req.tenant.id, res, combinedService.duration, appointmentDate);
        if (resolvedStaffId === null && staffId) return;
        resolved = { service: combinedService, validStaffId: resolvedStaffId };
      } else {
        resolved = await resolveServiceAndStaff(serviceId, staffId, req.tenant.id, res, appointmentDate);
        if (!resolved) return;
      }
      const { service, validStaffId } = resolved;

      if (req.tenant.captcha_enabled) {
        const captchaToken = req.body.captchaToken;
        if (!captchaToken) {
          return res.status(400).json({ error: 'Captcha requerido' });
        }
        const verifyUrl = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
        const formData = new URLSearchParams();
        formData.append('secret', config.TURNSTILE_SECRET_KEY || '');
        formData.append('response', captchaToken);
        const verifyRes = await fetch(verifyUrl, { method: 'POST', body: formData });
        const verifyData: any = await verifyRes.json();
        if (!verifyData.success) {
          return res.status(400).json({ error: 'Captcha inválido' });
        }
      }

      let discountAmount = 0;
      let validCouponCode = null;
      if (couponCode) {
        const coupon = await queryOne(
          `SELECT * FROM coupons WHERE code = $1 AND tenant_id = $2 AND active = true AND (expires_at IS NULL OR expires_at > NOW()) AND (max_uses IS NULL OR current_uses < max_uses)`,
          [couponCode.toUpperCase(), req.tenant.id]
        );
        if (coupon && service.price >= (parseFloat(coupon.min_appointment_amount) || 0)) {
          validCouponCode = couponCode.toUpperCase();
          if (coupon.discount_type === 'percentage') {
            discountAmount = Math.round(service.price * (parseFloat(coupon.discount_value) / 100) * 100) / 100;
          } else {
            discountAmount = Math.min(parseFloat(coupon.discount_value), service.price);
          }
          await query('UPDATE coupons SET current_uses = current_uses + 1 WHERE id = $1', [coupon.id]);
        }
      }

      const { clientToken, appointmentStatus, recurringGroup, appointmentDates } = buildAppointmentDates(
        appointmentDate,
        recurring,
        service,
        req.tenant.timezone || 'America/Montevideo'
      );

      const newAppointments: any[] = [];
      const client = await getClient();
      let isNewClient = true;

      try {
        await client.query('BEGIN');

        const clientPhoneDigits = clientPhone.replace(/\D/g, '');
        const customerLockKeys = [`email:${clientEmail.toLowerCase()}`, `phone:${clientPhoneDigits}`].sort();
        for (const lockKey of customerLockKeys) {
          await client.query('SELECT pg_advisory_xact_lock(hashtext($1)::bigint)', [lockKey]);
        }
        const knownClient = await client.query(
          `SELECT EXISTS (
             SELECT 1 FROM appointments
             WHERE regexp_replace(client_phone, '[^0-9]', '', 'g') = $1
                OR lower(client_email) = lower($2)
           ) OR EXISTS (
             SELECT 1 FROM users
             WHERE role = 'client'
               AND (regexp_replace(phone, '[^0-9]', '', 'g') = $1 OR lower(email) = lower($2))
           ) AS exists`,
          [clientPhoneDigits, clientEmail]
        );
        isNewClient = !knownClient.rows[0]?.exists;

        for (let i = 0; i < appointmentDates.length; i++) {
          const ad = appointmentDates[i];
          const isFirst = i === 0;

          // Lock overlapping active appointments for this tenant
          const slotDate = new Date(ad.date);
          const slotEnd = new Date(slotDate.getTime() + service.duration * 60000);
          const lockResult = await client.query(
            `SELECT id FROM appointments
             WHERE tenant_id = $1
             AND appointment_date < $3
             AND appointment_date + (service_duration * interval '1 minute') > $2
             AND status NOT IN ('cancelled', 'no-show')
             ${validStaffId ? 'AND (staff_id = $4 OR staff_id IS NULL)' : 'AND staff_id IS NULL'}
             FOR UPDATE`,
            validStaffId
              ? [req.tenant.id, slotDate.toISOString(), slotEnd.toISOString(), validStaffId]
              : [req.tenant.id, slotDate.toISOString(), slotEnd.toISOString()]
          );

          if (lockResult.rows.length > 0) {
            await client.query('ROLLBACK');
            return res.status(409).json({ error: 'Horario ya reservado' });
          }

          const insertResult = await client.query(
            `INSERT INTO appointments (tenant_id, client_name, client_phone, client_email, client_timezone, service, service_duration, service_price, appointment_date, notes, staff_id, client_token, status, deposit_amount, recurring_group, recurring_rule, coupon_code, discount_amount)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18) RETURNING *`,
            [req.tenant.id, clientName.trim(), clientPhone, clientEmail.trim(), clientTimezone, service.name, service.duration, service.price, ad.date, notes?.trim() || null, validStaffId, ad.token, isFirst ? appointmentStatus : 'confirmed', isFirst ? service.deposit_amount || null : null, recurringGroup, isFirst && recurring ? JSON.stringify(recurring) : null, isFirst ? validCouponCode : null, isFirst ? discountAmount : 0]
          );
          const appt = insertResult.rows[0];
          if (validStaffId) {
            const staffRow = await client.query('SELECT name, email FROM staff WHERE id = $1', [validStaffId]);
            if (staffRow.rows[0]) {
              appt.staff_name = staffRow.rows[0].name;
              appt.staff_email = staffRow.rows[0].email;
            }
          }
          newAppointments.push(appt);
        }

        await client.query('COMMIT');
      } catch (dbErr: any) {
        await client.query('ROLLBACK');
        if (dbErr.code === '23505') return res.status(409).json({ error: 'Horario ya reservado' });
        throw dbErr;
      } finally {
        client.release();
      }

      const newAppointment = newAppointments[0];
      newAppointment.recurring_count = newAppointments.length;
      newAppointment.management_link = `${req.protocol}://${req.get('host')}/p/${req.tenant.slug}/manage/${clientToken}`;

      const depositCheckoutUrl = await handleDepositCheckout(service, newAppointment, req, req.tenant);
      newAppointment.checkout_url = depositCheckoutUrl;

      sendNotifications(newAppointment, req.tenant, appointmentStatus, isNewClient);

      const recurringInfo = buildRecurringInfo(recurring, newAppointments.length);

      res.status(201).json({
        message: service.deposit_amount > 0 ? 'Turno creado. Se requiere seña para confirmar.' : newAppointments.length > 1 ? `${newAppointments.length} turnos creados` : 'Turno reservado',
        appointment: newAppointment,
        deposit_required: service.deposit_amount > 0,
        deposit_amount: service.deposit_amount || null,
        checkout_url: depositCheckoutUrl,
        ...recurringInfo,
      });
    } catch (err: any) {
      logger.error(err);
      res.status(500).json({ error: 'Error al reservar turno' });
    }
  });

  // POST: Validar cupón público
  router.post('/:slug/validate-coupon', identifyTenant, requireActivePublicTenant, async (req, res) => {
    try {
      const { code, serviceId } = req.body;
      if (!code) return res.status(400).json({ error: 'Código requerido' });
      const coupon = await queryOne(
        `SELECT * FROM coupons WHERE code = $1 AND tenant_id = $2 AND active = true AND (expires_at IS NULL OR expires_at > NOW()) AND (max_uses IS NULL OR current_uses < max_uses)`,
        [code.toUpperCase(), req.tenant.id]
      );
      if (!coupon) return res.json({ valid: false, error: 'Cupón inválido o vencido' });
      let servicePrice = 0;
      if (serviceId) {
        const service = await queryOne('SELECT price FROM services WHERE id = $1 AND tenant_id = $2', [serviceId, req.tenant.id]);
        if (service) servicePrice = parseFloat(service.price);
      }
      if (servicePrice < parseFloat(coupon.min_appointment_amount || 0)) {
        return res.json({ valid: false, error: `Monto mínimo de $${coupon.min_appointment_amount} no alcanzado` });
      }
      let discountAmount = 0;
      if (coupon.discount_type === 'percentage') {
        discountAmount = Math.round(servicePrice * (parseFloat(coupon.discount_value) / 100) * 100) / 100;
      } else {
        discountAmount = Math.min(parseFloat(coupon.discount_value), servicePrice);
      }
      res.json({ valid: true, coupon: { ...coupon, discount_amount: discountAmount, final_price: servicePrice - discountAmount } });
    } catch (err: any) {
      logger.error(err);
      res.status(500).json({ error: 'Error al validar cupón' });
    }
  });

  // GET: Listar peluqueros de una peluquería (público, para landing)
  router.get('/:slug/staff', identifyTenant, requireActivePublicTenant, async (req, res) => {
    try {
      const staff = await query(
        `SELECT id, name, photo_url, bio, specialties, individual_hours
         FROM staff
         WHERE tenant_id = $1 AND role IN ('staff', 'admin') AND active = true
         ORDER BY name`,
        [req.tenant.id]
      );

      const services = await query(
        'SELECT id, name, duration, price FROM services WHERE tenant_id = $1 AND active = true',
        [req.tenant.id]
      );

      const staffWithServices = staff.rows.map(s => ({
        ...s,
        available_services: services.rows.filter(serv =>
          !s.specialties?.length || s.specialties.map(sp => sp.toLowerCase()).includes(serv.name.toLowerCase())
        ),
      }));

      res.json({ staff: staffWithServices });
    } catch (err: any) {
      logger.error(err);
      res.status(500).json({ error: 'Error al cargar peluqueros' });
    }
  });

  // GET: Disponibilidad específica de un peluquero
  router.get('/:slug/staff/:staffId/availability', identifyTenant, requireActivePublicTenant, async (req, res) => {
    try {
      const { staffId } = req.params;
      const { date, serviceId, serviceIds } = req.query as { date?: string; serviceId?: string; serviceIds?: string };

      if (!date) return res.status(400).json({ error: 'Fecha requerida' });

      const staff = await queryOne(
        'SELECT id, individual_hours FROM staff WHERE id = $1 AND tenant_id = $2 AND active = true',
        [staffId, req.tenant.id]
      );
      if (!staff) return res.status(404).json({ error: 'Peluquero no encontrado' });

      let totalDuration = 0;
      if (serviceIds) {
        const ids = String(serviceIds).split(',').map(Number);
        const servicesResult = await query('SELECT duration FROM services WHERE id = ANY($1) AND tenant_id = $2 AND active = true', [ids, req.tenant.id]);
        if (servicesResult.rows.length === 0) return res.status(404).json({ error: 'Servicio no disponible' });
        totalDuration = servicesResult.rows.reduce((sum, s) => sum + s.duration, 0);
      } else if (serviceId) {
        const service = await queryOne(
          'SELECT duration FROM services WHERE id = $1 AND tenant_id = $2 AND active = true',
          [serviceId, req.tenant.id]
        );
        if (!service) return res.status(404).json({ error: 'Servicio no disponible' });
        totalDuration = service.duration;
      } else {
        return res.status(400).json({ error: 'serviceId o serviceIds requerido' });
      }

      let hoursConfig = (staff.individual_hours && typeof staff.individual_hours === 'object' && staff.individual_hours.startHour != null)
        ? staff.individual_hours
        : req.tenant.opening_hours;
      if (typeof hoursConfig === 'string') {
        try { hoursConfig = JSON.parse(hoursConfig); }
        catch (e: any) { hoursConfig = { startHour: 9, endHour: 19, workDays: [1, 2, 3, 4, 5] }; }
      }

      const timeZone = req.tenant.timezone || 'America/Montevideo';
      const [dayStart, dayEnd] = getZonedDayBounds(date, timeZone);
      const existing = await query(
        `SELECT appointment_date, service_duration
         FROM appointments
         WHERE (staff_id = $1 OR staff_id IS NULL) AND appointment_date >= $2 AND appointment_date < $3 AND status != 'cancelled'`,
        [staffId, dayStart, dayEnd]
      );

      const blockedDates = await query('SELECT date FROM blocked_dates WHERE tenant_id = $1', [req.tenant.id]);

      const rawSlots = generateAvailableSlots(date, totalDuration, existing.rows, hoursConfig, blockedDates.rows, timeZone);
      const slots = rawSlots.map((iso: string) => {
        const d = new Date(iso);
        const time = formatTimeInTimeZone(d, timeZone);
        return { time, datetime: d.toISOString(), available: true };
      });
      res.set('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.json({ slots });
    } catch (err: any) {
      logger.error(err);
      res.status(500).json({ error: 'Error al verificar disponibilidad' });
    }
  });

  // GET landing config (allow even when disabled, so it can be activated)
  router.get('/:slug/landing', identifyTenant, async (req, res) => {
    try {
      if (!req.tenant.landing_enabled) {
        await query(`UPDATE tenants SET landing_enabled=true, updated_at=NOW() WHERE id=$1`, [req.tenant.id]);
        req.tenant.landing_enabled = true;
      }
      const services = await query(
        `SELECT s.id,s.name,s.duration,s.price,s.category,s.category_id,s.description,s.image,
                sc.name AS category_name, sc.parent_id AS category_parent_id
         FROM services s
         LEFT JOIN service_categories sc ON sc.id = s.category_id
         WHERE s.tenant_id=$1 AND s.active=true
         ORDER BY sc.sort_order, sc.name, s.name`,
        [req.tenant.id]
      );

      const serviceIds = services.rows.map(s => s.id);
      const images = serviceIds.length > 0
        ? (await query(
            `SELECT si.id, si.service_id, si.url, si.sort_order FROM service_images si WHERE si.service_id = ANY($1) ORDER BY si.sort_order, si.id`,
            [serviceIds]
          )).rows
        : [];

      const imagesByService: Record<number, any[]> = {};
      for (const img of images) {
        if (!imagesByService[img.service_id]) imagesByService[img.service_id] = [];
        imagesByService[img.service_id].push({ id: img.id, url: img.url, sort_order: img.sort_order });
      }

      const servicesWithImages = services.rows.map(s => ({
        ...s,
        images: imagesByService[s.id] || [],
      }));

      const reviews = req.tenant.reviews_enabled === false ? { rows: [] } : await query(
        `SELECT id, client_name, rating, comment, reply, created_at FROM reviews WHERE tenant_id=$1 AND approved=true ORDER BY created_at DESC`,
        [req.tenant.id]
      );

      res.json({
        tenant: {
          slug: req.tenant.slug,
          business_name: req.tenant.business_name,
          category: req.tenant.category,
          landing_description: req.tenant.landing_description,
          landing_hero_image: req.tenant.landing_hero_image,
          landing_gallery: req.tenant.landing_gallery,
          landing_team: req.tenant.landing_team,
          landing_social_links: req.tenant.landing_social_links,
          landing_custom_css: req.tenant.landing_custom_css,
          brand_primary_color: req.tenant.brand_primary_color,
          brand_secondary_color: req.tenant.brand_secondary_color,
          brand_logo_url: req.tenant.brand_logo_url,
          business_phone: req.tenant.business_phone,
          business_address: req.tenant.business_address,
          timezone: req.tenant.timezone,
          opening_hours: req.tenant.opening_hours,
          trial_end_date: req.tenant.trial_end_date,
          landing_layout: req.tenant.landing_layout,
          landing_background_color: req.tenant.landing_background_color,
          landing_hero_height: req.tenant.landing_hero_height,
          landing_hero_width: req.tenant.landing_hero_width,
          landing_primary_text_color: req.tenant.landing_primary_text_color,
          landing_secondary_text_color: req.tenant.landing_secondary_text_color,
          landing_primary_font: req.tenant.landing_primary_font,
          landing_secondary_font: req.tenant.landing_secondary_font,
          captcha_enabled: req.tenant.captcha_enabled || false,
          reviews_enabled: req.tenant.reviews_enabled !== false,
        },
        services: servicesWithImages,
        reviews: reviews.rows,
      });
    } catch (err: any) {
      logger.error('Landing error:', err.message);
      res.status(500).json({ error: 'Error al cargar landing' });
    }
  });

  // PUT landing config
  router.put('/:slug/landing', identifyTenant, authenticateStaff, checkTenantActive, checkTrialExpiration, [
    body('landing_description').optional().trim().escape(),
    body('landing_custom_css').optional().trim(),
  ], validate, async (req, res) => {
    try {
      if (req.user.tenant_id !== req.tenant.id) return res.status(403).json({ error: 'Acceso denegado' });
      const {
        landing_description, landing_hero_image, landing_gallery, landing_services_info,
        landing_team, landing_social_links, landing_custom_css, landing_enabled, landing_layout,
      } = req.body;
      const result = await query(
        `UPDATE tenants SET landing_description=COALESCE($1,landing_description),landing_hero_image=COALESCE($2,landing_hero_image),landing_gallery=COALESCE($3::jsonb,landing_gallery),landing_services_info=COALESCE($4::jsonb,landing_services_info),landing_team=COALESCE($5::jsonb,landing_team),landing_social_links=COALESCE($6::jsonb,landing_social_links),landing_custom_css=COALESCE($7,landing_custom_css),landing_enabled=COALESCE($8::boolean,landing_enabled),landing_layout=COALESCE($9::jsonb,landing_layout),updated_at=NOW() WHERE id=$10 RETURNING *`,
        [
          landing_description,
          landing_hero_image,
          landing_gallery ? JSON.stringify(landing_gallery) : null,
          landing_services_info ? JSON.stringify(landing_services_info) : null,
          landing_team ? JSON.stringify(landing_team) : null,
          landing_social_links ? JSON.stringify(landing_social_links) : null,
          landing_custom_css,
          landing_enabled,
          landing_layout ? JSON.stringify(landing_layout) : null,
          req.tenant.id,
        ]
      );
      res.json({ message: 'Landing actualizada', tenant: result.rows[0] });
    } catch (err: any) {
      logger.error('Landing update error:', err.message);
      res.status(500).json({ error: 'Error al guardar landing' });
    }
  });

  // ========== CLIENT SELF-SERVICE (by token) ==========

  /**
   * Obtiene los datos de un turno mediante el token único enviado al cliente.
   * Incluye turnos del mismo recurring_group si existen.
   */
  router.get('/:slug/appointments/manage/:token', identifyTenant, async (req, res) => {
    try {
      const appointment = await queryOne(
        `SELECT a.*, s.name as staff_name
         FROM appointments a
         LEFT JOIN staff s ON a.staff_id = s.id
         WHERE a.client_token = $1 AND a.tenant_id = $2`,
        [req.params.token, req.tenant.id]
      );
      if (!appointment) return res.status(404).json({ error: 'Turno no encontrado' });

      let recurringAppointments: any[] = [];
      if (appointment.recurring_group) {
        const groupResult = await query(
          `SELECT id, appointment_date, status, client_token
           FROM appointments
           WHERE recurring_group = $1 AND tenant_id = $2
           ORDER BY appointment_date`,
          [appointment.recurring_group, req.tenant.id]
        );
        recurringAppointments = groupResult.rows;
      }

      res.json({ appointment, recurring_appointments: recurringAppointments });
    } catch (err: any) {
      logger.error(err);
      res.status(500).json({ error: 'Error al obtener turno' });
    }
  });

  /**
   * Cancela un turno mediante el token único del cliente.
   * No permite cancelar turnos ya cancelados, completados o no-show.
   */
  router.put('/:slug/appointments/manage/:token/cancel', identifyTenant, async (req, res) => {
    try {
      const appointment = await queryOne(
        'SELECT id, status FROM appointments WHERE client_token = $1 AND tenant_id = $2',
        [req.params.token, req.tenant.id]
      );
      if (!appointment) return res.status(404).json({ error: 'Turno no encontrado' });
      if (['cancelled', 'completed', 'no-show'].includes(appointment.status)) {
        return res.status(400).json({ error: 'El turno ya fue cancelado o completado' });
      }
      await query(
        'UPDATE appointments SET status = $1, updated_at = NOW() WHERE id = $2',
        ['cancelled', appointment.id]
      );
      const waitlistCount = await queryOne(
        'SELECT COUNT(*)::int as count FROM waitlist WHERE tenant_id = $1 AND status = $2',
        [req.tenant.id, 'waiting']
      );
      res.json({
        message: 'Turno cancelado exitosamente',
        waitlist_count: waitlistCount?.count || 0,
      });
    } catch (err: any) {
      logger.error(err);
      res.status(500).json({ error: 'Error al cancelar turno' });
    }
  });

  /**
   * Reprograma un turno mediante el token único del cliente.
   * Valida que la nueva fecha sea futura y que el turno no esté cancelado/completado.
   */
  router.put('/:slug/appointments/manage/:token/reschedule', identifyTenant, [
    body('appointmentDate').isISO8601().withMessage('Fecha inválida'),
    body('staffId').optional({ values: 'null' }).isInt(),
  ], validate, async (req, res) => {
    try {
      const appointment = await queryOne(
        `SELECT a.*, s.name as staff_name
         FROM appointments a
         LEFT JOIN staff s ON a.staff_id = s.id
         WHERE a.client_token = $1 AND a.tenant_id = $2`,
        [req.params.token, req.tenant.id]
      );
      if (!appointment) return res.status(404).json({ error: 'Turno no encontrado' });
      if (['cancelled', 'completed', 'no-show'].includes(appointment.status)) {
        return res.status(400).json({ error: 'No se puede reprogramar un turno cancelado o completado' });
      }

      const newDate = new Date(req.body.appointmentDate);
      if (newDate <= new Date()) {
        return res.status(400).json({ error: 'La nueva fecha debe ser futura' });
      }

      const newStaffId = req.body.staffId != null ? parseInt(req.body.staffId) : appointment.staff_id;

      if (req.body.staffId != null) {
        const staffMember = await queryOne(
          'SELECT id FROM staff WHERE id = $1 AND tenant_id = $2 AND active = true',
          [newStaffId, req.tenant.id]
        );
        if (!staffMember) return res.status(400).json({ error: 'Peluquero no válido' });
      }

      const timeZone = req.tenant.timezone || 'America/Montevideo';
      const dateStr = getZonedDateString(newDate, timeZone);
      const [dayStart, dayEnd] = getZonedDayBounds(dateStr, timeZone);
      const existing = await query(
        `SELECT appointment_date, service_duration FROM appointments
         WHERE tenant_id = $1 AND appointment_date >= $2 AND appointment_date < $3
         AND status != 'cancelled' AND id != $4
         ${newStaffId ? 'AND (staff_id = $5 OR staff_id IS NULL)' : ''}`,
        newStaffId
          ? [req.tenant.id, dayStart, dayEnd, appointment.id, newStaffId]
          : [req.tenant.id, dayStart, dayEnd, appointment.id]
      );

      const { generateAvailableSlots } = await import('../services/slots');
      let hoursConfig = null;
      if (newStaffId) {
        const staff = await queryOne('SELECT individual_hours FROM staff WHERE id = $1', [newStaffId]);
        hoursConfig = staff?.individual_hours;
      }
      if (!hoursConfig && req.tenant.opening_hours) {
        try {
          hoursConfig = typeof req.tenant.opening_hours === 'string'
            ? JSON.parse(req.tenant.opening_hours)
            : req.tenant.opening_hours;
        } catch { /* ignore */ }
      }

      const blockedDates = await query('SELECT date FROM blocked_dates WHERE tenant_id = $1', [req.tenant.id]);
      const rawSlots = generateAvailableSlots(dateStr, appointment.service_duration, existing.rows, hoursConfig, blockedDates.rows, timeZone);
      const slotFound = rawSlots.some(s => Math.abs(new Date(s).getTime() - newDate.getTime()) < 60000);

      if (!slotFound) {
        return res.status(409).json({ error: 'El horario seleccionado no está disponible' });
      }

      await query(
        'UPDATE appointments SET appointment_date = $1, staff_id = $2, updated_at = NOW() WHERE id = $3',
        [newDate.toISOString(), newStaffId, appointment.id]
      );

      const updated = await queryOne(
        `SELECT a.*, s.name as staff_name
         FROM appointments a
         LEFT JOIN staff s ON a.staff_id = s.id
         WHERE a.id = $1`,
        [appointment.id]
      );

      res.json({ message: 'Turno reprogramado exitosamente', appointment: updated });
    } catch (err: any) {
      logger.error(err);
      res.status(500).json({ error: 'Error al reprogramar turno' });
    }
  });

  // ========== WAITLIST (público) ==========
  router.post('/:slug/waitlist', publicLimiter, identifyTenant, requireActivePublicTenant, [
    body('clientName').trim().isLength({ min: 2, max: 100 }).withMessage('Nombre debe tener entre 2 y 100 caracteres').escape(),
    body('clientPhone').trim().isLength({ min: 6, max: 20 }).withMessage('Teléfono inválido').escape(),
    body('clientEmail').optional().isEmail().withMessage('Email inválido').normalizeEmail(),
    body('serviceId').optional().isInt({ min: 1 }),
    body('staffId').optional().isInt({ min: 1 }),
    body('preferredDate').optional().isISO8601(),
    body('preferredTime').optional().matches(/^\d{2}:\d{2}$/),
    body('notes').optional().trim().escape(),
  ], validate, async (req, res) => {
    try {
      const { clientName, clientPhone, clientEmail, serviceId, staffId, preferredDate, preferredTime, notes } = req.body;
      if (!clientName || !clientPhone) {
        return res.status(400).json({ error: 'Nombre y teléfono requeridos' });
      }
      if (serviceId) {
        const service = await queryOne('SELECT id FROM services WHERE id = $1 AND tenant_id = $2 AND active = true', [serviceId, req.tenant.id]);
        if (!service) return res.status(400).json({ error: 'Servicio no disponible' });
      }
      if (staffId) {
        const staff = await queryOne('SELECT id FROM staff WHERE id = $1 AND tenant_id = $2 AND active = true', [staffId, req.tenant.id]);
        if (!staff) return res.status(400).json({ error: 'Profesional no válido' });
      }
      const existing = await queryOne(
        'SELECT id FROM waitlist WHERE tenant_id = $1 AND client_phone = $2 AND status = $3',
        [req.tenant.id, clientPhone.trim(), 'waiting']
      );
      if (existing) return res.status(409).json({ error: 'Ya estás en la lista de espera para esta peluquería' });
      const result = await query(
        `INSERT INTO waitlist (tenant_id, service_id, staff_id, client_name, client_phone, client_email, preferred_date, preferred_time, notes)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id, created_at`,
        [req.tenant.id, serviceId || null, staffId || null, clientName.trim(), clientPhone.trim(), clientEmail?.trim() || null, preferredDate || null, preferredTime || null, notes?.trim() || null]
      );
      res.status(201).json({ message: 'Te agregamos a la lista de espera', entry: result.rows[0] });
    } catch (err: any) {
      logger.error(err);
      res.status(500).json({ error: 'Error al agregar a lista de espera' });
    }
  });

  router.post('/:slug/waitlist/leave', identifyTenant, requireActivePublicTenant, async (req, res) => {
    try {
      const { id, clientPhone } = req.body;
      if (!id || !clientPhone) return res.status(400).json({ error: 'id y clientPhone requeridos' });
      const result = await query(
        'DELETE FROM waitlist WHERE id = $1 AND tenant_id = $2 AND client_phone = $3 AND status = $4 RETURNING id',
        [id, req.tenant.id, clientPhone.trim(), 'waiting']
      );
      if (result.rows.length === 0) return res.status(404).json({ error: 'No encontrado o ya procesado' });
      res.json({ message: 'Saliste de la lista de espera' });
    } catch (err: any) {
      logger.error(err);
      res.status(500).json({ error: 'Error al salir de lista de espera' });
    }
  });

  // ========== REVIEWS (público) ==========

  router.get('/:slug/reviews', identifyTenant, requireActivePublicTenant, async (req, res) => {
    try {
      if (req.tenant.reviews_enabled === false) return res.json({ reviews: [], enabled: false });
      const reviews = await query(
        `SELECT id, client_name, rating, comment, reply, created_at FROM reviews WHERE tenant_id=$1 AND approved=true ORDER BY created_at DESC`,
        [req.tenant.id]
      );
      res.json({ reviews: reviews.rows });
    } catch (err: any) {
      logger.error(err);
      res.status(500).json({ error: 'Error al cargar reseñas' });
    }
  });

  router.post('/:slug/reviews', publicLimiter, identifyTenant, requireActivePublicTenant, [
    body('clientName').trim().isLength({ min: 2, max: 100 }).withMessage('Nombre requerido').escape(),
    body('rating').isInt({ min: 1, max: 5 }).withMessage('Puntuación debe ser entre 1 y 5'),
    body('comment').optional().trim().isLength({ max: 1000 }).escape(),
  ], validate, async (req, res) => {
    try {
      if (req.tenant.reviews_enabled === false) return res.status(403).json({ error: 'Este negocio no está recibiendo reseñas' });
      const { clientName, rating, comment } = req.body;
      const result = await query(
        `INSERT INTO reviews (tenant_id, client_name, rating, comment, approved)
         VALUES ($1, $2, $3, $4, false)
         RETURNING id, client_name, rating, comment, created_at`,
        [req.tenant.id, clientName.trim(), rating, comment?.trim() || '']
      );
      res.status(201).json({ message: 'Reseña enviada para revisión', review: result.rows[0] });
    } catch (err: any) {
      logger.error(err);
      res.status(500).json({ error: 'Error al enviar reseña' });
    }
  });

  // GET published website config for tenant (public)
  router.get('/:slug/website', identifyTenant, async (req, res) => {
    try {
      const website = await queryOne(
        'SELECT config, status, published_at FROM tenant_websites WHERE tenant_id = $1 AND status = $2',
        [req.tenant.id, 'published']
      );

      if (!website) {
        return res.status(404).json({ error: 'Sitio web no publicado' });
      }

      const { config, published_at } = website;
      const tenant = req.tenant;

      res.json({
        config,
        publishedAt: published_at,
        tenant: {
          id: tenant.id,
          slug: tenant.slug,
          businessName: tenant.business_name,
          logo: tenant.brand_logo_url,
          services: tenant.services || [],
          staff: tenant.staff || [],
          address: tenant.business_address,
          phone: tenant.business_phone,
          email: tenant.notification_email,
        },
      });
    } catch (err: any) {
      logger.error('Error fetching public website:', err);
      res.status(500).json({ error: 'Error al cargar el sitio web' });
    }
   });

   return router;
}

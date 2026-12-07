
import { Router } from 'express';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { body } from 'express-validator';
import { query, queryOne } from '../database';
import { authenticate, authenticateStaff, checkTenantActive, checkTrialExpiration, validate } from '../middleware';
import logger from '../services/logger';
import { PLANS } from '../services/payment-config';

/**
 * Rutas misceláneas: agenda personal, health check, listado público de tenants, upload
 * @param {import('express').RequestHandler} apiLimiter
 * @returns {import('express').Router}
 */
export default function(apiLimiter) {
  const router = Router();
  router.use('/', apiLimiter);

  // ========== PUBLIC METRICS ==========
  router.get('/appointments/today-count', async (req, res) => {
    try {
      const today = new Date().toISOString().split('T')[0];
      const result = await queryOne(
        'SELECT COUNT(*)::int as count FROM appointments WHERE appointment_date::date = $1 AND status NOT IN (\'cancelled\', \'no-show\')',
        [today]
      );
      res.json({ count: result?.count || 0 });
    } catch (err: any) {
      logger.error('Error al cargar contador de citas', { error: err.message });
      res.status(500).json({ error: 'Error al cargar contador' });
    }
  });

  router.get('/services/all', async (req, res) => {
    try {
      const result = await query(
        'SELECT DISTINCT name FROM services WHERE active = true ORDER BY name'
      );
      const services = result.rows.map((r: any) => r.name);
      res.json({ services });
    } catch (err: any) {
      logger.error('Error al cargar servicios', { error: err.message });
      res.status(500).json({ error: 'Error al cargar servicios' });
    }
  });

  // ========== AGENDA PERSONAL (CLIENTES) ==========
  router.get('/agenda', authenticate(['client']), async (req, res) => {
    try {
      const result = await query('SELECT * FROM personal_agenda WHERE user_id = $1 ORDER BY fecha ASC', [req.user.id]);
      res.json(result.rows);
    } catch (err: any) { logger.error('Error al cargar agenda', { error: err.message }); res.status(500).json({ error: 'Error al cargar agenda' }); }
  });

  router.post('/agenda', authenticate(['client']), [
    body('titulo').trim().isLength({ min: 1, max: 200 }).withMessage('Título requerido').escape(),
    body('fecha').isISO8601().withMessage('Fecha inválida'),
  ], validate, async (req, res) => {
    try {
      const { titulo, fecha, descripcion } = req.body;
      const result = await query(
        'INSERT INTO personal_agenda (user_id, titulo, fecha, descripcion) VALUES ($1, $2, $3, $4) RETURNING *',
        [req.user.id, titulo, fecha, descripcion || null]
      );
      res.status(201).json(result.rows[0]);
    } catch (err: any) { logger.error(err); res.status(500).json({ error: 'Error al crear evento' }); }
  });

  router.put('/agenda/:id', authenticate(['client']), [
    body('titulo').optional().trim().isLength({ min: 1, max: 200 }).escape(),
    body('fecha').optional().isISO8601().withMessage('Fecha inválida'),
  ], validate, async (req, res) => {
    try {
      const { titulo, fecha, descripcion } = req.body;
      const result = await query(
        'UPDATE personal_agenda SET titulo = $1, fecha = $2, descripcion = $3 WHERE id = $4 AND user_id = $5 RETURNING *',
        [titulo, fecha, descripcion || null, req.params.id, req.user.id]
      );
      if (result.rows.length === 0) return res.status(404).json({ error: 'No encontrado' });
      res.json(result.rows[0]);
    } catch (err: any) { logger.error(err); res.status(500).json({ error: 'Error al actualizar' }); }
  });

  router.delete('/agenda/:id', authenticate(['client']), async (req, res) => {
    try {
      const result = await query('DELETE FROM personal_agenda WHERE id = $1 AND user_id = $2 RETURNING id', [req.params.id, req.user.id]);
      if (result.rows.length === 0) return res.status(404).json({ error: 'No encontrado' });
      res.json({ message: 'Eliminado' });
    } catch (err: any) { logger.error(err); res.status(500).json({ error: 'Error al eliminar' }); }
  });

  // ========== CLIENT PROFILE ==========
  router.get('/client/me', authenticate(['client']), async (req, res) => {
    try {
      const user = await queryOne('SELECT id, username, name, phone, email, created_at FROM users WHERE id = $1', [req.user.id]);
      if (!user) return res.status(404).json({ error: 'Usuario no encontrado' });
      res.json({ user });
    } catch (err: any) { logger.error(err); res.status(500).json({ error: 'Error al cargar perfil' }); }
  });

  router.get('/client/reviews', authenticate(['client']), async (req, res) => {
    try {
      const user = await queryOne('SELECT phone FROM users WHERE id = $1', [req.user.id]);
      const reviews = await query(
        `SELECT r.id, r.rating, r.comment, r.reply, r.approved, r.created_at,
                t.business_name, t.slug, a.service, a.appointment_date, r.appointment_id
         FROM reviews r
         JOIN tenants t ON t.id = r.tenant_id
         LEFT JOIN appointments a ON a.id = r.appointment_id
         WHERE r.client_user_id = $1
         ORDER BY r.created_at DESC`,
        [req.user.id]
      );
      const eligibleAppointments = user?.phone ? await query(
        `SELECT a.id AS appointment_id, a.tenant_id, t.business_name, t.slug, a.service, a.appointment_date
         FROM appointments a
         JOIN tenants t ON t.id = a.tenant_id
         WHERE regexp_replace(a.client_phone, '[^0-9]', '', 'g') = regexp_replace($1, '[^0-9]', '', 'g')
           AND a.status = 'completed' AND t.status = 'active' AND t.reviews_enabled = true
           AND NOT EXISTS (SELECT 1 FROM reviews r WHERE r.appointment_id = a.id)
         ORDER BY a.appointment_date DESC`,
        [user.phone]
      ) : { rows: [] };
      res.json({ reviews: reviews.rows, eligibleAppointments: eligibleAppointments.rows });
    } catch (err: any) {
      logger.error('Error al cargar reseñas del cliente', { error: err.message });
      res.status(500).json({ error: 'Error al cargar reseñas' });
    }
  });

  router.post('/client/reviews', authenticate(['client']), [
    body('appointmentId').isInt({ min: 1 }).withMessage('Turno inválido'),
    body('rating').isInt({ min: 1, max: 5 }).withMessage('Puntuación debe ser entre 1 y 5'),
    body('comment').optional().trim().isLength({ max: 1000 }).escape(),
  ], validate, async (req, res) => {
    try {
      const { appointmentId, rating, comment } = req.body;
      const user = await queryOne('SELECT id, name, phone FROM users WHERE id = $1', [req.user.id]);
      if (!user?.phone) return res.status(400).json({ error: 'Agregá un teléfono a tu perfil para validar el turno' });
      const appointment = await queryOne(
        `SELECT a.id, a.tenant_id FROM appointments a
         JOIN tenants t ON t.id = a.tenant_id
         WHERE a.id = $1
           AND regexp_replace(a.client_phone, '[^0-9]', '', 'g') = regexp_replace($2, '[^0-9]', '', 'g')
           AND a.status = 'completed' AND t.status = 'active' AND t.reviews_enabled = true`,
        [appointmentId, user.phone]
      );
      if (!appointment) return res.status(404).json({ error: 'No se encontró un turno completado y habilitado para reseñar' });
      const result = await query(
        `INSERT INTO reviews (tenant_id, client_name, rating, comment, approved, client_user_id, appointment_id)
         VALUES ($1, $2, $3, $4, false, $5, $6)
         RETURNING id, rating, comment, approved, created_at`,
        [appointment.tenant_id, user.name || 'Cliente', rating, comment || '', user.id, appointment.id]
      );
      res.status(201).json({ review: result.rows[0] });
    } catch (err: any) {
      if (err.code === '23505') return res.status(409).json({ error: 'Este turno ya tiene una reseña' });
      logger.error('Error al crear reseña del cliente', { error: err.message });
      res.status(500).json({ error: 'Error al enviar reseña' });
    }
  });

  router.put('/client/me', authenticate(['client']), [
    body('name').optional().trim().isLength({ max: 100 }).escape(),
    body('phone').optional().trim().isLength({ min: 6, max: 20 }).escape(),
  ], validate, async (req, res) => {
    try {
      const { name, phone } = req.body;
      const result = await query(
        `UPDATE users SET name = COALESCE(NULLIF($1, ''), name), phone = COALESCE(NULLIF($2, ''), phone) WHERE id = $3 RETURNING id, username, name, phone`,
        [name, phone, req.user.id]
      );
      res.json({ user: result.rows[0] });
    } catch (err: any) { logger.error(err); res.status(500).json({ error: 'Error al actualizar perfil' }); }
  });

  // ========== CLIENT APPOINTMENTS ==========
  router.get('/tenant/client-appointments', authenticate(['client']), async (req, res) => {
    try {
      const user = await queryOne('SELECT phone FROM users WHERE id = $1', [req.user.id]);
      if (!user || !user.phone) return res.json({ appointments: [] });
      const result = await query(
        `SELECT a.*, t.slug as tenant_slug
         FROM appointments a
         JOIN tenants t ON t.id = a.tenant_id
         WHERE a.client_phone = $1
         ORDER BY a.appointment_date DESC`,
        [user.phone]
      );
      res.json({ appointments: result.rows });
    } catch (err: any) {
      logger.error(err);
      res.status(500).json({ error: 'Error al cargar turnos' });
    }
  });

  // ========== HEALTH CHECK ==========
  router.get('/health', async (req, res) => {
    try {
      await query('SELECT 1');
      
      // Check Redis connection
      let redisStatus = 'disconnected';
      try {
        const { pingRedis } = await import('../services/redis');
        const redisOk = await pingRedis();
        redisStatus = redisOk ? 'connected' : 'disconnected';
      } catch {
        redisStatus = 'disconnected';
      }

      res.json({
        status: 'ok',
        environment: process.env.NODE_ENV || 'development',
        sentry: Boolean(process.env.SENTRY_DSN),
        uptime_seconds: Math.round(process.uptime()),
        database: 'PostgreSQL',
        redis: redisStatus
      });
    } catch (err: any) {
      logger.error('Health check error', { error: err?.message || err });
      res.status(500).json({ status: 'error', error: err?.message || 'Health check failed' });
    }
  });

  // ========== LISTADO PÚBLICO DE TENANTS ==========
  router.get('/tenants', async (req, res) => {
    try {
      const { lat, lng, category } = req.query;
      let sql;
      let params: any[] = [];

      if (lat && lng) {
        const latNum = parseFloat(lat as string);
        const lngNum = parseFloat(lng as string);
        if (!isNaN(latNum) && !isNaN(lngNum)) {
          sql = `SELECT t.id, t.slug, t.business_name, t.brand_logo_url, t.business_address,
                        t.landing_hero_image, t.landing_description, t.lat, t.lng, t.category,
                        (SELECT json_agg(s.name) FROM services s WHERE s.tenant_id = t.id AND s.active = true) as services,
                        (SELECT json_agg(st.name) FROM staff st WHERE st.tenant_id = t.id AND st.active = true) as staff_names,
                        (SELECT MIN(s.price) FROM services s WHERE s.tenant_id = t.id AND s.active = true AND s.price > 0) AS min_price,
                        (6371 * acos(cos(radians($1)) * cos(radians(t.lat)) * cos(radians(t.lng) - radians($2)) + sin(radians($1)) * sin(radians(t.lat)))) AS distance
                 FROM tenants t
                 WHERE t.status = 'active' AND t.landing_enabled = true AND t.lat IS NOT NULL AND t.lng IS NOT NULL
                 ORDER BY distance ASC`;
          params = [latNum, lngNum];
        }
      }

      if (!sql) {
        let whereClause = "t.status = 'active' AND t.landing_enabled = true";
        if (category) {
          whereClause += ` AND t.category = $1`;
          params = [category];
        }
        sql = `SELECT t.id, t.slug, t.business_name, t.brand_logo_url, t.business_address,
                      t.landing_hero_image, t.landing_description, t.lat, t.lng, t.category,
                      (SELECT json_agg(s.name) FROM services s WHERE s.tenant_id = t.id AND s.active = true) as services,
                      (SELECT json_agg(st.name) FROM staff st WHERE st.tenant_id = t.id AND st.active = true) as staff_names,
                      (SELECT MIN(s.price) FROM services s WHERE s.tenant_id = t.id AND s.active = true AND s.price > 0) AS min_price
               FROM tenants t WHERE ${whereClause} ORDER BY t.created_at DESC`;
      }

      const tenants = await query(sql, params);
      res.json({ tenants: tenants.rows });
    } catch (err: any) { logger.error(err); res.status(500).json({ error: 'Error al cargar peluquerías' }); }
  });

    // ========== NUEVOS PROFESIONALES / SALONES DESTACADOS ==========
  router.get('/tenants/new-professionals', async (req, res) => {
    try {
      const limit = parseInt(req.query.limit as string) || 15;
      const result = await query(
        `SELECT t.id, t.slug, t.business_name, t.brand_logo_url, t.business_address,
                t.landing_hero_image, t.landing_description, t.landing_gallery, t.lat, t.lng, t.category,
                (SELECT json_agg(s.name) FROM services s WHERE s.tenant_id = t.id AND s.active = true) as services,
                (SELECT json_agg(st.name) FROM staff st WHERE st.tenant_id = t.id AND st.active = true) as staff_names,
                (SELECT MIN(s.price) FROM services s WHERE s.tenant_id = t.id AND s.active = true AND s.price > 0) AS min_price,
                st.name as new_staff_name, st.photo_url as new_staff_photo, st.specialties,
                st.created_at as new_staff_created_at
         FROM tenants t
         JOIN (
           SELECT DISTINCT ON (tenant_id) tenant_id, id, name, photo_url, specialties, created_at
           FROM staff
           WHERE active = true
           ORDER BY tenant_id, created_at DESC
         ) st ON st.tenant_id = t.id
         WHERE t.status = 'active' AND t.landing_enabled = true AND t.is_featured = true
           AND (t.featured_from IS NULL OR t.featured_from <= NOW())
           AND (t.featured_to IS NULL OR t.featured_to >= NOW())
         ORDER BY t.display_order ASC, t.created_at DESC
         LIMIT $1`,
        [limit]
      );
      res.json({ tenants: result.rows });
    } catch (err: any) { logger.error(err); res.status(500).json({ error: 'Error al cargar salones destacados' }); }
  });

   // ========== SERVICIOS DESTACADOS / OFERTAS ==========
  router.get('/services/featured', async (req, res) => {
    try {
      const result = await query(
        `SELECT s.id, s.name, s.price, s.duration, t.business_name as salon_name, t.slug,
                s.image as service_image, t.brand_logo_url as salon_logo
         FROM services s
         JOIN tenants t ON s.tenant_id = t.id
         WHERE s.active = true AND s.is_featured = true
           AND (s.featured_from IS NULL OR s.featured_from <= NOW())
           AND (s.featured_to IS NULL OR s.featured_to >= NOW())
           AND t.status = 'active' AND t.landing_enabled = true
           AND s.price > 0
         ORDER BY s.display_order ASC, s.price ASC
         LIMIT 12`
      );
      res.json({ services: result.rows });
    } catch (err: any) { logger.error(err); res.status(500).json({ error: 'Error al cargar servicios destacados' }); }
  });

   // ========== TENANTS CERCA DE UNA UBICACIÓN ==========
  router.get('/tenants/nearby', async (req, res) => {
    try {
      const lat = parseFloat(req.query.lat as string);
      const lng = parseFloat(req.query.lng as string);
      const radius = parseFloat(req.query.radius as string) || 50; // km

      if (isNaN(lat) || isNaN(lng)) {
        return res.status(400).json({ error: 'Parámetros lat y lng requeridos' });
      }

      const result = await query(
        `SELECT t.id, t.slug, t.business_name, t.brand_logo_url, t.business_address,
                t.landing_hero_image, t.landing_description, t.lat, t.lng, t.category,
                (SELECT json_agg(s.name) FROM services s WHERE s.tenant_id = t.id AND s.active = true) as services,
                (SELECT MIN(s.price) FROM services s WHERE s.tenant_id = t.id AND s.active = true AND s.price > 0) AS min_price,
                (6371 * acos(cos(radians($1)) * cos(radians(t.lat)) * cos(radians(t.lng) - radians($2)) + sin(radians($1)) * sin(radians(t.lat)))) AS distance
         FROM tenants t
         WHERE t.status = 'active' AND t.landing_enabled = true
           AND t.lat IS NOT NULL AND t.lng IS NOT NULL
           AND (6371 * acos(cos(radians($1)) * cos(radians(t.lat)) * cos(radians(t.lng) - radians($2)) + sin(radians($1)) * sin(radians(t.lat)))) <= $3
         ORDER BY distance ASC`,
        [lat, lng, radius]
      );

      res.json({ tenants: result.rows });
    } catch (err: any) { logger.error(err); res.status(500).json({ error: 'Error al buscar cercanos' }); }
  });

  // ========== UPLOAD DE IMÁGENES ==========
  router.post('/upload-image', authenticateStaff, checkTenantActive, checkTrialExpiration, apiLimiter, [
    body('image').notEmpty().withMessage('Imagen requerida'),
    body('filename').notEmpty().withMessage('Nombre de archivo requerido'),
  ], validate, async (req, res) => {
    try {
      const { image } = req.body;

      const allowedTypes: Record<string, string> = {
        jpeg: 'jpg',
        jpg: 'jpg',
        png: 'png',
        gif: 'gif',
        webp: 'webp'
      };

      const matches = image.match(/^data:image\/([a-zA-Z0-9+]+);base64,(.+)$/);
      if (!matches) return res.status(400).json({ error: 'Formato de imagen inválido' });

      const mimeType = matches[1].toLowerCase();
      const ext = allowedTypes[mimeType];
      if (!ext) return res.status(400).json({ error: 'Tipo de imagen no soportado' });

      const base64Data = matches[2];
      const buffer = Buffer.from(base64Data, 'base64');

      if (buffer.length > 5 * 1024 * 1024) return res.status(400).json({ error: 'Imagen muy grande (max 5MB)' });

      const uploadsDir = path.join(__dirname, '..', 'uploads');
      if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });

      const uniqueName = `${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${ext}`;
      const filepath = path.join(uploadsDir, uniqueName);

      await fs.promises.writeFile(filepath, buffer);

      const imageUrl = `/uploads/${uniqueName}`;
      logger.info('Imagen subida: ' + imageUrl);

      res.json({ success: true, url: imageUrl, message: 'Imagen subida' });
    } catch (err: any) {
      logger.error('Upload error:', err);
      res.status(500).json({ error: 'Error al subir imagen' });
    }
  });

  // GET public pricing info with billing provider mapping
  router.get('/pricing', (req, res) => {
    try {
      const prices = ['basico', 'estandar', 'premium'].map(plan => {
        const p = PLANS[plan];
        return {
          plan_name: plan,
          price: p.price,
          price_usd: p.price_usd,
          currency: p.currency,
          currency_usd: p.currency_usd,
          promo_price: p.promo_price || null,
          promo_price_usd: p.promo_price_usd || null,
          promo_months: p.promo_months || 0,
          name: p.name,
          limits: p.limits,
          stripe_price_id: p.stripe_price_id || null,
          mp_item_id: p.mp_item_id || null,
        };
      });

      res.json({ prices });
    } catch (err: any) {
      logger.error('Error fetching pricing:', err);
      res.status(500).json({ error: 'Error al cargar precios' });
    }
  });

  return router;
}

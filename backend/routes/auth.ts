
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import { v4 as uuidv4 } from 'uuid';
import { body } from 'express-validator';
import { query, queryOne } from '../database';
import { validate } from '../middleware';
const config = require('../config');
import logger from '../services/logger';
import { createPlatformEmailSender } from '../services/email';

/**
 * @param {import('express').RequestHandler} loginLimiter
 * @param {import('express').RequestHandler} passwordResetLimiter
 * @returns {import('express').Router}
 */
export default function(loginLimiter, passwordResetLimiter) {
  const router = Router();

  router.post('/register', loginLimiter, [
    body('username').trim().isLength({ min: 3, max: 50 }).withMessage('Usuario debe tener entre 3 y 50 caracteres').escape(),
    body('password').isLength({ min: 6 }).withMessage('Contraseña debe tener al menos 6 caracteres'),
    body('name').optional().trim().isLength({ max: 100 }).escape(),
    body('phone').optional().trim().isLength({ min: 6, max: 20 }).withMessage('Teléfono inválido').escape(),
    body('email').optional().isEmail().withMessage('Email inválido').normalizeEmail(),
  ], validate, async (req, res) => {
    try {
      const { username, password, name, phone, email } = req.body;
      if (!username || !password) return res.status(400).json({ error: 'Faltan datos' });
      if (password.length < 6) return res.status(400).json({ error: 'Contraseña muy corta' });
      const exists = await queryOne('SELECT id FROM users WHERE username = $1', [username]);
      if (exists) return res.status(400).json({ error: 'Usuario ya existe' });
      if (email) {
        const emailExists = await queryOne('SELECT id FROM users WHERE email = $1', [email]);
        if (emailExists) return res.status(400).json({ error: 'Email ya registrado' });
      }
      const hashedPassword = await bcrypt.hash(password, config.BCRYPT_ROUNDS);
      const verificationToken = email ? crypto.randomBytes(32).toString('hex') : null;
      const expiresAt = email ? new Date(Date.now() + 86400000) : null;
      const result = await query(
        `INSERT INTO users (username, password, role, name, phone, email, verification_token, verification_token_expires) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id, username, name, role`,
        [username, hashedPassword, 'client', name || username, phone || null, email || null, verificationToken, expiresAt]
      );

      if (email && verificationToken) {
        try {
          const baseUrl = config.FRONTEND_URL;
          const verifyLink = `${baseUrl}/verify-email?token=${verificationToken}`;
          const { transporter, from } = await createPlatformEmailSender();
          await transporter.sendMail({
            from,
            to: email,
            subject: 'Verificá tu email',
            html: `
              <h2>¡Bienvenido, ${name || username}!</h2>
              <p>Gracias por registrarte. Hacé clic en el siguiente enlace para verificar tu email (válido por 24 horas):</p>
              <a href="${verifyLink}" style="background:#667eea; color:white; padding:10px 20px; text-decoration:none; border-radius:5px;">Verificar email</a>
              <p>Si no te registraste, podés ignorar este mensaje.</p>
              <br>
              <p>Saludos,<br>Equipo Velsoie</p>
            `,
          });
          logger.info('Correo de verificación enviado', { email });
        } catch (err: any) {
          logger.error('Error enviando correo de verificación', { error: err.message });
        }
      }

      res.status(201).json({ message: 'Usuario creado' + (email ? ' Revisá tu email para verificar la cuenta.' : ''), user: result.rows[0] });
    } catch (err: any) {
      logger.error(err);
      res.status(500).json({ error: 'Error al registrar' });
    }
  });

  router.post('/login', loginLimiter, [
    body('username').trim().notEmpty().withMessage('Usuario requerido').escape(),
    body('password').notEmpty().withMessage('Contraseña requerida')
  ], validate, async (req, res) => {
    try {
      const { username, password } = req.body;
      if (!username || !password) return res.status(400).json({ error: 'Faltan credenciales' });
      const user = await queryOne('SELECT * FROM users WHERE username = $1', [username]);
      if (!user) return res.status(400).json({ error: 'Credenciales inválidas' });
      const valid = await bcrypt.compare(password, user.password);
      if (!valid) return res.status(400).json({ error: 'Credenciales inválidas' });
      const token = jwt.sign(
        { id: user.id, username: user.username, role: user.role },
        config.JWT_SECRET,
        { expiresIn: '24h', algorithm: config.JWT_ALGORITHM }
      );
      res.json({ token, username: user.username, name: user.name || user.username, role: user.role, phone: user.phone });
    } catch (err: any) {
      logger.error(err);
      res.status(500).json({ error: 'Error de autenticación' });
    }
  });

  router.post('/staff/login', loginLimiter, [
    body('email').isEmail().withMessage('Email inválido').normalizeEmail(),
    body('password').notEmpty().withMessage('Contraseña requerida')
  ], validate, async (req, res) => {
    try {
      const { email, password } = req.body;
      if (!email || !password) return res.status(400).json({ error: 'Faltan credenciales' });
      const staff = await queryOne('SELECT * FROM staff WHERE email = $1', [email]);
      if (!staff) return res.status(400).json({ error: 'Credenciales inválidas' });
      const valid = await bcrypt.compare(password, staff.password);
      if (!valid) return res.status(400).json({ error: 'Credenciales inválidas' });
      const token = jwt.sign(
        { id: staff.id, name: staff.name, email: staff.email, role: staff.role, tenant_id: staff.tenant_id },
        config.JWT_SECRET,
        { expiresIn: '24h', algorithm: config.JWT_ALGORITHM }
      );
      res.json({ token, name: staff.name, email: staff.email, role: staff.role });
    } catch (err: any) {
      logger.error(err);
      res.status(500).json({ error: 'Error de autenticación' });
    }
  });

  router.post('/staff/register', loginLimiter, [
    body('businessName').trim().isLength({ min: 2, max: 100 }).withMessage('Nombre del negocio debe tener entre 2 y 100 caracteres').escape(),
    body('email').isEmail().withMessage('Email inválido').normalizeEmail(),
    body('password').isLength({ min: 6 }).withMessage('Contraseña debe tener al menos 6 caracteres'),
    body('category').optional().isIn(['peluqueria', 'cejas', 'uñas', 'maquillaje', 'facial', 'depilacion', 'masajes']).withMessage('Categoría inválida'),
    body('plan').optional().isIn(['free', 'basico', 'estandar', 'premium']).withMessage('Plan inválido'),
    body('promoCode').optional().trim().isLength({ max: 40 }).withMessage('Cupón inválido').escape()
  ], validate, async (req, res) => {
    try {
      const { businessName, email, password, phone, address, category, plan } = req.body;
      const submittedPromoCode = String(req.body.promoCode || '').trim().toUpperCase();
      const configuredPromoCode = String(process.env.TRIAL_PROMO_CODE || '').trim().toUpperCase();
      if (submittedPromoCode && (!configuredPromoCode || submittedPromoCode !== configuredPromoCode)) {
        return res.status(400).json({ error: 'El cupón no es válido o ya no está disponible' });
      }
      const trialDays = submittedPromoCode ? 30 : 15;
      const tenantPlan = plan && ['basico', 'estandar', 'premium'].includes(plan) ? plan : 'free';
      if (!businessName || !email || !password) return res.status(400).json({ error: 'Faltan datos obligatorios' });
      if (password.length < 6) return res.status(400).json({ error: 'Contraseña muy corta' });
      const existingStaff = await queryOne('SELECT id FROM staff WHERE email = $1', [email]);
      if (existingStaff) return res.status(400).json({ error: 'Email ya registrado' });

      let slug = businessName.toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');
      slug = `${slug}-${uuidv4().slice(0, 6)}`;

      const hashedPassword = await bcrypt.hash(password, config.BCRYPT_ROUNDS);

      const tenantResult = await query(
        `INSERT INTO tenants (slug, business_name, business_address, business_phone, notification_email, smtp_email, landing_enabled, status, opening_hours, plan, category, trial_start_date, trial_end_date, trial_promo_code)
         VALUES ($1, $2, $3, $4, $5, $6, true, 'active', $7, $8, $9, NOW(), NOW() + ($10 * INTERVAL '1 day'), $11) RETURNING id`,
         [slug, businessName, address || '', phone || '', email, email, JSON.stringify({ startHour: 9, endHour: 19, workDays: [1, 2, 3, 4, 5] }), tenantPlan, category || 'peluqueria', trialDays, submittedPromoCode || null]
      );

      const newTenantId = tenantResult.rows[0].id;
      await query(
        `INSERT INTO staff (tenant_id, email, password, name, role) VALUES ($1, $2, $3, $4, 'admin')`,
        [newTenantId, email, hashedPassword, businessName]
      );

      const permissionsResult = await query(
        `INSERT INTO tenant_permissions (tenant_id, feature_code, enabled, limit_value)
         SELECT $1, feature_code, enabled, limit_value
         FROM plan_feature_permissions
         WHERE plan_name = $2
         RETURNING feature_code`,
        [newTenantId, tenantPlan]
      );
      if (permissionsResult.rows.length === 0) {
        throw new Error(`No permissions configured for plan "${tenantPlan}"`);
      }

      const defaultServicesByCategory: Record<string, { name: string; duration: number; price: number }[]> = {
        peluqueria: [
          { name: 'Corte de Cabello', duration: 30, price: 0 },
          { name: 'Lavado y Secado', duration: 20, price: 0 },
          { name: 'Tinte / Color', duration: 120, price: 0 },
        ],
        cejas: [
          { name: 'Diseño de Cejas', duration: 30, price: 0 },
          { name: 'Henna', duration: 20, price: 0 },
          { name: 'Lifting de Pestañas', duration: 45, price: 0 },
        ],
        uñas: [
          { name: 'Manicura Clásica', duration: 40, price: 0 },
          { name: 'Pedicura Clásica', duration: 40, price: 0 },
          { name: 'Esmaltado Semipermanente', duration: 50, price: 0 },
        ],
        maquillaje: [
          { name: 'Maquillaje Social', duration: 60, price: 0 },
          { name: 'Maquillaje Novia', duration: 120, price: 0 },
          { name: 'Peinado', duration: 45, price: 0 },
        ],
        facial: [
          { name: 'Limpieza Facial Profunda', duration: 50, price: 0 },
          { name: 'Hidratación Facial', duration: 40, price: 0 },
          { name: 'Dermaplaning', duration: 30, price: 0 },
        ],
        depilacion: [
          { name: 'Depilación Cejas', duration: 15, price: 0 },
          { name: 'Depilación Axilas', duration: 15, price: 0 },
          { name: 'Depilación Piernas', duration: 30, price: 0 },
        ],
        masajes: [
          { name: 'Masaje Relajante', duration: 60, price: 0 },
          { name: 'Masaje Descontracturante', duration: 60, price: 0 },
          { name: 'Masaje Aromaterapia', duration: 60, price: 0 },
        ],
      };
      const defaultServices = defaultServicesByCategory[category || 'peluqueria'] || defaultServicesByCategory['peluqueria'];
      for (const service of defaultServices) {
        await query(
          `INSERT INTO services (tenant_id, name, duration, price, active) VALUES ($1, $2, $3, $4, true)`,
          [newTenantId, service.name, service.duration, service.price]
        );
      }
      res.status(201).json({ message: 'Registro exitoso', slug, trialDays });
    } catch (err: any) {
      logger.error('Error en registro', { error: err.message });
      res.status(500).json({ error: 'Error al registrar' });
    }
  });

  router.post('/staff/forgot-password', passwordResetLimiter, [
    body('email').isEmail().withMessage('Email inválido').normalizeEmail(),
  ], validate, async (req, res) => {
    try {
      const { email } = req.body;

      const staff = await queryOne('SELECT id, email, name FROM staff WHERE email = $1', [email]);

      if (!staff) {
        return res.json({ message: 'Si el email está registrado, recibirás un enlace de recuperación.' });
      }

      const resetToken = crypto.randomBytes(32).toString('hex');
      const expiresAt = new Date(Date.now() + 3600000);

      await query(
        'UPDATE staff SET reset_token = $1, reset_token_expires = $2 WHERE id = $3',
        [resetToken, expiresAt, staff.id]
      );

      const baseUrl = config.FRONTEND_URL;
      const resetLink = `${baseUrl}/staff/reset-password?token=${resetToken}`;

      const { transporter, from } = await createPlatformEmailSender();

      await transporter.sendMail({
        from,
        to: staff.email,
        subject: 'Recuperá tu contraseña',
        html: `
          <h2>Hola, ${staff.name}</h2>
          <p>Recibimos una solicitud para restablecer tu contraseña.</p>
          <p>Hacé clic en el siguiente enlace para crear una nueva contraseña (válido por 1 hora):</p>
          <a href="${resetLink}" style="background:#667eea; color:white; padding:10px 20px; text-decoration:none; border-radius:5px;">Restablecer contraseña</a>
          <p>Si no solicitaste esto, podés ignorar este mensaje.</p>
          <br>
          <p>Saludos,<br>Equipo Velsoie</p>
        `,
      });

      logger.info('Correo de recuperacion enviado', { email: staff.email });
      res.json({ message: 'Si el email está registrado, recibirás un enlace de recuperación.' });
    } catch (err: any) {
      logger.error('Error en forgot-password', { error: err.message });
      res.status(500).json({ error: 'Error interno. Intentá más tarde.' });
    }
  });

  router.post('/staff/reset-password', passwordResetLimiter, [
    body('token').notEmpty().withMessage('Token requerido'),
    body('newPassword').isLength({ min: 6 }).withMessage('La contraseña debe tener al menos 6 caracteres'),
  ], validate, async (req, res) => {
    try {
      const { token, newPassword } = req.body;

      const staff = await queryOne(
        `SELECT id, email, name FROM staff WHERE reset_token = $1 AND reset_token_expires > NOW()`,
        [token]
      );

      if (!staff) {
        return res.status(400).json({ error: 'Enlace inválido o expirado. Solicita un nuevo restablecimiento.' });
      }

      const hashedPassword = await bcrypt.hash(newPassword, config.BCRYPT_ROUNDS);
      await query(
        `UPDATE staff SET password = $1, reset_token = NULL, reset_token_expires = NULL WHERE id = $2`,
        [hashedPassword, staff.id]
      );

      try {
        const { transporter, from } = await createPlatformEmailSender();
        await transporter.sendMail({
          from,
          to: staff.email,
          subject: 'Contraseña restablecida',
          html: `<p>Hola ${staff.name}, tu contraseña ha sido cambiada exitosamente.</p><p>Si no fuiste tú, contactanos inmediatamente.</p>`,
        });
        logger.info('Correo de confirmacion enviado', { email: staff.email });
      } catch (err: any) {
        logger.error('Error enviando correo de confirmacion', { error: err.message });
      }

      res.json({ message: 'Contraseña actualizada correctamente. Ya puedes iniciar sesión.' });
    } catch (err: any) {
      logger.error('Error en reset-password', { error: err.message });
      res.status(500).json({ error: 'Error interno' });
    }
  });

  router.post('/verify-email', [
    body('token').notEmpty().withMessage('Token requerido'),
  ], validate, async (req, res) => {
    try {
      const { token } = req.body;

      const user = await queryOne(
        `SELECT id FROM users WHERE verification_token = $1 AND verification_token_expires > NOW() AND email_verified = false`,
        [token]
      );

      if (!user) {
        return res.status(400).json({ error: 'Enlace inválido o expirado.' });
      }

      await query(
        `UPDATE users SET email_verified = true, verification_token = NULL, verification_token_expires = NULL WHERE id = $1`,
        [user.id]
      );

      res.json({ message: 'Email verificado exitosamente. Ya puedes iniciar sesión.' });
    } catch (err: any) {
      logger.error('Error en verify-email', { error: err.message });
      res.status(500).json({ error: 'Error interno' });
    }
  });

  router.post('/forgot-password', passwordResetLimiter, [
    body('email').isEmail().withMessage('Email inválido').normalizeEmail(),
  ], validate, async (req, res) => {
    try {
      const { email } = req.body;

      const user = await queryOne('SELECT id, username, email FROM users WHERE email = $1', [email]);

      if (!user) {
        return res.json({ message: 'Si el email está registrado, recibirás un enlace de recuperación.' });
      }

      const resetToken = crypto.randomBytes(32).toString('hex');
      const expiresAt = new Date(Date.now() + 3600000);

      await query(
        'UPDATE users SET reset_token = $1, reset_token_expires = $2 WHERE id = $3',
        [resetToken, expiresAt, user.id]
      );

      const baseUrl = config.FRONTEND_URL;
      const resetLink = `${baseUrl}/client/reset-password?token=${resetToken}`;

      const { transporter, from } = await createPlatformEmailSender();

      await transporter.sendMail({
        from,
        to: user.email,
        subject: 'Recuperá tu contraseña',
        html: `
          <h2>Hola, ${user.username}</h2>
          <p>Recibimos una solicitud para restablecer tu contraseña.</p>
          <p>Hacé clic en el siguiente enlace para crear una nueva contraseña (válido por 1 hora):</p>
          <a href="${resetLink}" style="background:#667eea; color:white; padding:10px 20px; text-decoration:none; border-radius:5px;">Restablecer contraseña</a>
          <p>Si no solicitaste esto, podés ignorar este mensaje.</p>
          <br>
          <p>Saludos,<br>Equipo Velsoie</p>
        `,
      });

      logger.info('Correo de recuperacion enviado', { email: user.email });
      res.json({ message: 'Si el email está registrado, recibirás un enlace de recuperación.' });
    } catch (err: any) {
      logger.error('Error en forgot-password', { error: err.message });
      res.status(500).json({ error: 'Error interno. Intentá más tarde.' });
    }
  });

  router.post('/reset-password', passwordResetLimiter, [
    body('token').notEmpty().withMessage('Token requerido'),
    body('newPassword').isLength({ min: 6 }).withMessage('La contraseña debe tener al menos 6 caracteres'),
  ], validate, async (req, res) => {
    try {
      const { token, newPassword } = req.body;

      const user = await queryOne(
        `SELECT id, email, username FROM users WHERE reset_token = $1 AND reset_token_expires > NOW()`,
        [token]
      );

      if (!user) {
        return res.status(400).json({ error: 'Enlace inválido o expirado. Solicita un nuevo restablecimiento.' });
      }

      const hashedPassword = await bcrypt.hash(newPassword, config.BCRYPT_ROUNDS);
      await query(
        `UPDATE users SET password = $1, reset_token = NULL, reset_token_expires = NULL WHERE id = $2`,
        [hashedPassword, user.id]
      );

      try {
        const { transporter, from } = await createPlatformEmailSender();
        await transporter.sendMail({
          from,
          to: user.email,
          subject: 'Contraseña restablecida',
          html: `<p>Hola ${user.username}, tu contraseña ha sido cambiada exitosamente.</p><p>Si no fuiste tú, contactanos inmediatamente.</p>`,
        });
        logger.info('Correo de confirmacion enviado', { email: user.email });
      } catch (err: any) {
        logger.error('Error enviando correo de confirmacion', { error: err.message });
      }

      res.json({ message: 'Contraseña actualizada correctamente. Ya puedes iniciar sesión.' });
    } catch (err: any) {
      logger.error('Error en reset-password', { error: err.message });
      res.status(500).json({ error: 'Error interno' });
    }
  });

  return router;
}

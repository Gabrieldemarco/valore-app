import crypto from 'crypto';
import { query, queryOne } from '../database';

function encryptionKey(): Buffer {
  const secret = process.env.STAFF_SMTP_ENCRYPTION_KEY || process.env.JWT_SECRET;
  if (!secret) throw new Error('SMTP credential encryption is not configured');
  return crypto.createHash('sha256').update(`velsoie-staff-smtp:${secret}`).digest();
}

export function encryptStaffSmtpPassword(password: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', encryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(password, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1$${iv.toString('base64url')}$${tag.toString('base64url')}$${encrypted.toString('base64url')}`;
}

function decryptStaffSmtpPassword(payload: string): string {
  const [version, ivValue, tagValue, encryptedValue] = payload.split('$');
  if (version !== 'v1' || !ivValue || !tagValue || !encryptedValue) {
    throw new Error('Unsupported stored SMTP credential format');
  }
  const decipher = crypto.createDecipheriv('aes-256-gcm', encryptionKey(), Buffer.from(ivValue, 'base64url'));
  decipher.setAuthTag(Buffer.from(tagValue, 'base64url'));
  return Buffer.concat([
    decipher.update(Buffer.from(encryptedValue, 'base64url')),
    decipher.final(),
  ]).toString('utf8');
}

export async function getStaffSmtpSettings(staffId: number, tenantId: number) {
  return queryOne(
    `SELECT email, COALESCE(smtp_email, email) AS smtp_email,
            (smtp_password_encrypted IS NOT NULL AND smtp_password_encrypted <> '') AS smtp_password_set
     FROM staff WHERE id = $1 AND tenant_id = $2 AND active = true`,
    [staffId, tenantId]
  );
}

export async function saveStaffSmtpSettings(
  staffId: number,
  tenantId: number,
  smtpEmail: string | undefined,
  smtpPassword: string | undefined,
  clear = false
) {
  const current = await queryOne(
    `SELECT email, smtp_email, smtp_password_encrypted FROM staff
     WHERE id = $1 AND tenant_id = $2 AND active = true`,
    [staffId, tenantId]
  );
  if (!current) return null;

  if (clear) {
    await query(
      'UPDATE staff SET smtp_email = NULL, smtp_password_encrypted = NULL WHERE id = $1 AND tenant_id = $2',
      [staffId, tenantId]
    );
    return { smtp_email: current.email, smtp_password_set: false };
  }

  const nextEmail = smtpEmail?.trim() || current.smtp_email || current.email;
  const normalizedPassword = smtpPassword?.replace(/\s+/g, '') || '';
  if (!normalizedPassword && !current.smtp_password_encrypted) {
    throw new Error('Ingresá la contraseña de aplicación para guardar la cuenta de envío');
  }
  if (!normalizedPassword && current.smtp_password_encrypted && smtpEmail && smtpEmail !== current.smtp_email) {
    throw new Error('Ingresá la contraseña de aplicación de la nueva cuenta de correo');
  }

  const encryptedPassword = normalizedPassword
    ? encryptStaffSmtpPassword(normalizedPassword)
    : current.smtp_password_encrypted;
  await query(
    `UPDATE staff SET smtp_email = $1, smtp_password_encrypted = $2
     WHERE id = $3 AND tenant_id = $4`,
    [nextEmail, encryptedPassword, staffId, tenantId]
  );
  return { smtp_email: nextEmail, smtp_password_set: true };
}

export async function getStaffSmtpCredentials(staffId: number, tenantId: number) {
  const row = await queryOne(
    `SELECT smtp_email, smtp_password_encrypted FROM staff
     WHERE id = $1 AND tenant_id = $2 AND active = true`,
    [staffId, tenantId]
  );
  if (!row?.smtp_email || !row.smtp_password_encrypted) return null;
  return {
    smtpEmail: row.smtp_email as string,
    smtpPassword: decryptStaffSmtpPassword(row.smtp_password_encrypted as string),
  };
}

import crypto from 'crypto';
import { query, queryOne } from '../database';

export type PlatformSmtpProvider = 'hostinger' | 'titan' | 'gmail' | 'custom';
export interface PlatformSmtpSettings {
  provider: PlatformSmtpProvider;
  email: string;
  fromName: string;
  host: string;
  port: number;
  secure: boolean;
  password: string;
  passwordConfigured: boolean;
  source: 'database' | 'environment' | 'unconfigured';
}

type StoredSettings = Omit<PlatformSmtpSettings, 'password' | 'passwordConfigured' | 'source'> & {
  encryptedPassword: string;
};

function encryptionKey(): Buffer {
  const secret = process.env.PLATFORM_SMTP_ENCRYPTION_KEY || process.env.JWT_SECRET;
  if (!secret) throw new Error('Configure JWT_SECRET o PLATFORM_SMTP_ENCRYPTION_KEY para proteger las credenciales SMTP');
  return crypto.createHash('sha256').update(secret).digest();
}

function encrypt(value: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', encryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  return `${iv.toString('base64')}.${cipher.getAuthTag().toString('base64')}.${encrypted.toString('base64')}`;
}

function decrypt(value: string): string {
  const [iv, tag, data] = value.split('.').map(part => Buffer.from(part, 'base64'));
  const decipher = crypto.createDecipheriv('aes-256-gcm', encryptionKey(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
}

function fromEnvironment(): PlatformSmtpSettings {
  const email = process.env.SMTP_USER || '';
  const password = process.env.SMTP_PASS || '';
  const service = (process.env.SMTP_SERVICE || '').toLowerCase();
  return {
    provider: service === 'gmail' ? 'gmail' : 'custom', email,
    fromName: 'Velsoie', host: service === 'gmail' ? 'smtp.gmail.com' : process.env.SMTP_HOST || '',
    port: Number(process.env.SMTP_PORT || (process.env.SMTP_SECURE === 'true' ? 465 : 587)),
    secure: process.env.SMTP_SECURE === 'true', password,
    passwordConfigured: Boolean(password), source: email && password ? 'environment' : 'unconfigured',
  };
}

export async function getPlatformSmtpSettings(): Promise<PlatformSmtpSettings> {
  const row = await queryOne("SELECT value FROM app_config WHERE key = 'platform_smtp'");
  if (!row) return fromEnvironment();
  const stored = row.value as StoredSettings;
  return {
    provider: stored.provider, email: stored.email, fromName: stored.fromName,
    host: stored.host, port: stored.port, secure: stored.secure,
    password: decrypt(stored.encryptedPassword), passwordConfigured: true, source: 'database',
  };
}

export async function savePlatformSmtpSettings(input: {
  provider: PlatformSmtpProvider; email: string; fromName?: string;
  host?: string; port?: number; secure?: boolean; password?: string;
}): Promise<PlatformSmtpSettings> {
  const existing = await queryOne("SELECT value FROM app_config WHERE key = 'platform_smtp'");
  const old = existing?.value as StoredSettings | undefined;
  const password = input.password || (old?.email === input.email ? decrypt(old.encryptedPassword) : '');
  if (!password) throw new Error('Ingresá la contraseña SMTP para guardar esta cuenta');
  if (!input.email || !/^\S+@\S+\.\S+$/.test(input.email)) throw new Error('Ingresá un email válido');
  const host = input.provider === 'gmail' ? 'smtp.gmail.com'
    : input.provider === 'hostinger' ? 'smtp.hostinger.com'
      : input.provider === 'titan' ? (input.host || 'smtp.titan.email').trim()
        : (input.host || '').trim();
  if (!host) throw new Error('Ingresá el servidor SMTP');
  const secure = input.secure ?? (input.provider !== 'custom' || Number(input.port) === 465);
  const settings: StoredSettings = {
    provider: input.provider, email: input.email.trim(), fromName: (input.fromName || 'Velsoie').trim(),
    host, port: Number(input.port || (secure ? 465 : 587)), secure, encryptedPassword: encrypt(password),
  };
  await query(
    `INSERT INTO app_config (key, value, updated_at) VALUES ('platform_smtp', $1::jsonb, CURRENT_TIMESTAMP)
     ON CONFLICT (key) DO UPDATE SET value = $1::jsonb, updated_at = CURRENT_TIMESTAMP`,
    [JSON.stringify(settings)]
  );
  return { ...settings, password, passwordConfigured: true, source: 'database' };
}

export async function clearPlatformSmtpSettings(): Promise<void> {
  await query("DELETE FROM app_config WHERE key = 'platform_smtp'");
}

export function publicPlatformSmtpSettings(settings: PlatformSmtpSettings) {
  const { password: _password, ...safe } = settings;
  return safe;
}

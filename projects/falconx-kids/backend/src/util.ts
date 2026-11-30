import { Env } from './env';

export const SCHEMA_VERSION = 1;

export const TURNSTILE_DEMO_SECRET = '1x0000000000000000000000000000000AA'; // always passes (test key)

export const SETTING_DEFAULTS: Record<string, string> = {
  schemaVersion: String(SCHEMA_VERSION),
  storeName: 'FalconX Kids Malaysia',
  whatsapp: '60123456789',
  supportEmail: '',
  tngName: 'FalconX Kids Demo',
  tngLink: '',
  tngQr: '',
  orderExpiryHours: '24',
  downloadDays: '30',
  downloadLimit: '10',
  banners: JSON.stringify(['Persediaan awal untuk sekolah baru!', 'Kupon: FALCON10']),
  maintenance: 'false',
  policyPrivacy: '',
  policyPayment: '',
};

export function int(v: unknown, fallback: number): number {
  const n = parseInt(String(v ?? ''), 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

function safeJsonArray(v: string): string[] {
  try {
    const arr = JSON.parse(v);
    return Array.isArray(arr) ? arr.map(String).slice(0, 5) : [];
  } catch {
    return [];
  }
}

export async function getSettings(db: D1Database) {
  const { results } = await db.prepare('SELECT key, value FROM store_settings').all<{ key: string; value: string }>();
  const map: Record<string, string> = { ...SETTING_DEFAULTS };
  for (const row of results) map[row.key] = row.value;
  const banners = safeJsonArray(map.banners);
  return {
    raw: map,
    storeName: map.storeName,
    whatsapp: map.whatsapp,
    supportEmail: map.supportEmail,
    tngName: map.tngName,
    tngLink: map.tngLink,
    tngQr: map.tngQr,
    banners,
    maintenance: map.maintenance === 'true',
    policyPrivacy: map.policyPrivacy,
    policyPayment: map.policyPayment,
    orderExpiryHours: int(map.orderExpiryHours, 24),
    downloadDays: int(map.downloadDays, 30),
    downloadLimit: int(map.downloadLimit, 10),
  };
}

export type Settings = Awaited<ReturnType<typeof getSettings>>;

export async function setSetting(db: D1Database, key: string, value: string) {
  const now = Date.now();
  await db
    .prepare(
      'INSERT INTO store_settings (key, value, updated_at) VALUES (?1, ?2, ?3) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at'
    )
    .bind(key, value, now)
    .run();
}

/** Start of the current MYT day, in UTC epoch millis. */
export function mytDayStartUtc(now = Date.now()): number {
  const shifted = new Date(now + 8 * 3600_000);
  return Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate()) - 8 * 3600_000;
}

/** MYT yyyy-mm-dd of an epoch-millis timestamp. */
export function mytDate(ts: number): string {
  return new Date(ts + 8 * 3600_000).toISOString().slice(0, 10);
}

/* ------------------------------ ids & tokens ------------------------------ */

const ORDER_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no I/O/0/1 (no customer confusion)

export function generateOrderId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  let out = '';
  for (const b of bytes) out += ORDER_ALPHABET[b % ORDER_ALPHABET.length];
  return `FXK-${out}`;
}

/** 256-bit hex token for private order access links. */
export function randomToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function sha256Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Constant-time-ish string comparison (equal-length hashes). */
export function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export function slugify(input: string): string {
  const base = input
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .slice(0, 48);
  return base || `buku-${Date.now().toString(36)}`;
}

/* ------------------------------ validation ------------------------------ */

export function isValidMalaysianPhone(input: string): boolean {
  return /^(?:\+?6?01)\d{8,9}$/.test(input.replace(/[\s\-()]/g, ''));
}

export function isValidEmail(input: string): boolean {
  return input.length <= 120 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input);
}

/* ------------------------------ Turnstile ------------------------------ */

export async function verifyTurnstile(env: Env, token: string | undefined, ip?: string): Promise<boolean> {
  const secret = env.TURNSTILE_SECRET_KEY;
  if (!secret) return true; // not configured yet (dev/demo) — do not block checkout
  if (!token) return false;
  const body = new FormData();
  body.append('secret', secret);
  body.append('response', token);
  if (ip) body.append('remoteip', ip);
  try {
    const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body });
    const data = (await res.json()) as { success: boolean };
    return !!data.success;
  } catch {
    return false;
  }
}

/* ------------------------------ rate limiting ------------------------------ */

export async function rateLimit(db: D1Database, key: string, max: number, windowSec: number): Promise<void> {
  const now = Date.now();
  const windowStart = now - windowSec * 1000;
  const row = await db.prepare('SELECT count, window_start FROM rate_limits WHERE key = ?1').bind(key).first<{ count: number; window_start: number }>();
  let count: number;
  if (!row || row.window_start < windowStart) {
    count = 1;
    await db
      .prepare(
        'INSERT INTO rate_limits (key, count, window_start) VALUES (?1, 1, ?2) ON CONFLICT(key) DO UPDATE SET count = excluded.count, window_start = excluded.window_start'
      )
      .bind(key, now)
      .run();
  } else {
    count = row.count + 1;
    await db.prepare('UPDATE rate_limits SET count = count + 1 WHERE key = ?1').bind(key).run();
  }
  if (count > max) {
    const err = new Error('Terlalu banyak permintaan. Sila cuba lagi selepas beberapa minit.') as Error & { status?: number };
    err.status = 429;
    throw err;
  }
}

export async function cleanupRateLimits(db: D1Database): Promise<void> {
  await db.prepare('DELETE FROM rate_limits WHERE window_start < ?1').bind(Date.now() - 24 * 3600_000).run();
}

/* ------------------------------ audit log ------------------------------ */

export async function audit(
  db: D1Database,
  actor: 'admin' | 'system' | 'customer',
  action: string,
  target?: string,
  detail?: string,
  ip?: string
): Promise<void> {
  await db
    .prepare('INSERT INTO audit_logs (actor, action, target, detail, ip, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)')
    .bind(actor, action, target ?? null, detail ?? null, ip ?? null, Date.now())
    .run();
}

export async function orderEvent(db: D1Database, orderId: string, kind: string, detail?: string): Promise<void> {
  await db
    .prepare('INSERT INTO order_events (order_id, kind, detail, created_at) VALUES (?1, ?2, ?3, ?4)')
    .bind(orderId, kind, detail ?? null, Date.now())
    .run();
}

/* ------------------------------ money ------------------------------ */

export function rm(sen: number): string {
  return `RM ${(sen / 100).toFixed(2)}`;
}

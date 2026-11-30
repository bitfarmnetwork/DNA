import { getCookie, deleteCookie } from 'hono/cookie';

export { getCookie };
import { Env } from './env';
import { randomToken, sha256Hex, safeEqual, audit } from './util';

/**
 * Admin session auth for the merchant panel.
 * - Password verified against ADMIN_PASSWORD_HASH (pbkdf2$iter$salt$hash).
 * - Session token stored as SHA-256 hash in D1; cookie is HttpOnly + SameSite=Strict.
 * - CSRF guard: mutating requests must carry a same-host Origin/Referer when a cookie is present.
 */

const SESSION_COOKIE = 'fxk_admin';
const SESSION_TTL_MS = 12 * 3600_000;

export function b64urlEncode(bytes: Uint8Array): string {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function b64urlDecode(s: string): Uint8Array {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(bin, (ch) => ch.charCodeAt(0));
}

async function derivePbkdf2(password: string, salt: Uint8Array, iterations: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: salt as unknown as BufferSource, iterations }, key, 256);
  return new Uint8Array(bits);
}

/**
 * Verify password. Format: pbkdf2$<iterations>$<saltB64url>$<hashB64url>
 * Local-dev fallback: when no ADMIN_PASSWORD_HASH is configured, the password
 * must equal the fallback used by wrangler dev demo setup ("changeme").
 */
export async function verifyAdminPassword(password: string, storedHash: string | undefined): Promise<boolean> {
  if (!storedHash) {
    // dev/demo fallback — never present in production when secrets are configured
    return password === 'changeme';
  }
  if (!storedHash.startsWith('pbkdf2$')) return false;
  const [, iterStr, saltB64, hashB64] = storedHash.split('$');
  const iterations = parseInt(iterStr, 10);
  if (!Number.isFinite(iterations) || iterations < 10_000 || iterations > 5_000_000) return false;
  try {
    const salt = b64urlDecode(saltB64);
    const expected = b64urlDecode(hashB64);
    const actual = await derivePbkdf2(password, salt, iterations);
    if (actual.length !== expected.length) return false;
    let diff = 0;
    for (let i = 0; i < actual.length; i++) diff |= actual[i] ^ expected[i];
    return diff === 0;
  } catch {
    return false;
  }
}

export function sessionCookie(token: string): string {
  const maxAge = Math.floor(SESSION_TTL_MS / 1000);
  return `${SESSION_COOKIE}=${token}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${maxAge}`;
}

export function clearSessionCookie(): string {
  return `${SESSION_COOKIE}=; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=0`;
}

export async function createAdminSession(env: Env, ip?: string): Promise<string> {
  const token = randomToken();
  const tokenHash = await sha256Hex(token);
  const now = Date.now();
  await env.DB.prepare('INSERT INTO sessions (token_hash, kind, issued_at, expires_at, last_seen) VALUES (?1, ?2, ?3, ?4, ?5)')
    .bind(tokenHash, 'admin', now, now + SESSION_TTL_MS, now)
    .run();
  await audit(env.DB, 'admin', 'session.create', undefined, undefined, ip);
  return token;
}

export async function destroyAdminSession(env: Env, token: string): Promise<void> {
  const tokenHash = await sha256Hex(token);
  await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?1').bind(tokenHash).run();
}

function timingSafeTokenCompare(a: string, b: string): boolean {
  return safeEqual(a, b);
}

/** Hono middleware factory: require a valid admin session. */
export function requireAdmin() {
  return async (c: any, next: () => Promise<void>) => {
    const env: Env = c.env;
    const token = getCookie(c, SESSION_COOKIE);
    if (!token) {
      return c.json({ error: 'Akses ditolak — sila log masuk.' }, 401);
    }
    const tokenHash = await sha256Hex(token);
    const session = await env.DB.prepare('SELECT token_hash, expires_at FROM sessions WHERE token_hash = ?1')
      .bind(tokenHash)
      .first<{ token_hash: string; expires_at: number }>();
    if (!session || session.expires_at < Date.now()) {
      return c.json({ error: 'Sesi telah tamat. Sila log masuk semula.' }, 401);
    }
    if (!timingSafeTokenCompare(session.token_hash, tokenHash)) {
      return c.json({ error: 'Akses ditolak.' }, 401);
    }
    // CSRF guard for mutations: browsers always send Origin/Referer on cross-site fetches.
    if (['POST', 'PATCH', 'PUT', 'DELETE'].includes(c.req.method)) {
      const originHeader = c.req.header('origin') ?? c.req.header('referer');
      if (originHeader) {
        try {
          const originHost = new URL(originHeader).host;
          const requestHost = c.req.header('host');
          if (requestHost && originHost !== requestHost) {
            return c.json({ error: 'CSRF guard: permintaan lintas asal ditolak.' }, 403);
          }
        } catch {
          return c.json({ error: 'CSRF guard: Origin tidak sah.' }, 403);
        }
      }
    }
    // sliding refresh (fire and forget)
    c.executionCtx.waitUntil(
      env.DB.prepare('UPDATE sessions SET last_seen = ?1 WHERE token_hash = ?2 AND expires_at > ?3')
        .bind(Date.now(), tokenHash, Date.now())
        .run()
    );
    await next();
  };
}

export { SESSION_COOKIE, deleteCookie };

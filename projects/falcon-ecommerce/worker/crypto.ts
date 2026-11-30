const encoder = new TextEncoder();
const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

export function bytesToHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

export function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function base64UrlToBytes(input: string): Uint8Array {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((input.length + 3) % 4);
  const binary = atob(padded);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

export async function sha256Hex(data: string | Uint8Array): Promise<string> {
  const bytes = typeof data === 'string' ? encoder.encode(data) : data;
  const digest = await crypto.subtle.digest('SHA-256', bytes as BufferSource);
  return bytesToHex(new Uint8Array(digest));
}

export async function hmacSha256Bytes(secret: string, message: string): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, encoder.encode(message));
  return new Uint8Array(sig);
}

export async function hmacSha256Hex(secret: string, message: string): Promise<string> {
  return bytesToHex(await hmacSha256Bytes(secret, message));
}

export async function hmacSha256Base64Url(secret: string, message: string): Promise<string> {
  return bytesToBase64Url(await hmacSha256Bytes(secret, message));
}

export function randomTokenBase64Url(byteLength = 32): string {
  const buf = new Uint8Array(byteLength);
  crypto.getRandomValues(buf);
  return bytesToBase64Url(buf);
}

export function randomId(prefix: string, byteLength = 12): string {
  return `${prefix}_${randomTokenBase64Url(byteLength)}`;
}

export function generateOrderId(now: Date = new Date()): string {
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, '0');
  const d = String(now.getUTCDate()).padStart(2, '0');
  const rand = new Uint8Array(10);
  crypto.getRandomValues(rand);
  let suffix = '';
  for (let i = 0; i < 10; i++) {
    suffix += CROCKFORD[rand[i] & 31];
  }
  return `FX-${y}${m}${d}-${suffix}`;
}

export function constantTimeEqual(a: string, b: string): boolean {
  const aBytes = encoder.encode(a);
  const bBytes = encoder.encode(b);
  const maxLen = Math.max(aBytes.length, bBytes.length);
  let diff = aBytes.length ^ bBytes.length;
  for (let i = 0; i < maxLen; i++) {
    const av = i < aBytes.length ? aBytes[i] : 0;
    const bv = i < bBytes.length ? bBytes[i] : 0;
    diff |= av ^ bv;
  }
  return diff === 0;
}

/**
 * Derives the initial customer status token (`token_generation === 1`) deterministically
 * from a server-only secret pepper + `orderId` + client `requestKey`.
 *
 * Security property:
 * - Only `SHA-256(statusToken)` is ever stored in D1 (`orders.status_token_hash`).
 * - Ordinary authentication hashes the presented token and compares against `status_token_hash`.
 * - If the initial HTTP checkout response is dropped over mobile data, a legitimate idempotent
 *   retry with the exact same `(request_key, checkout_payload_hash)` while `token_generation === 1`
 *   recomputes the token without storing plaintext credentials in D1.
 * - Regenerating a lost link increments `token_generation` (>= 2) and issues a fresh CSPRNG token,
 *   permanently revoking the initial token and any existing cookies.
 */
export async function deriveInitialStatusToken(
  pepper: string,
  orderId: string,
  requestKey: string
): Promise<string> {
  return hmacSha256Base64Url(pepper, `falconx-order-v1:${orderId}:${requestKey}`);
}

export async function signCookiePayload(
  secret: string,
  payload: Record<string, unknown>
): Promise<string> {
  const body = bytesToBase64Url(encoder.encode(JSON.stringify(payload)));
  const sig = await hmacSha256Base64Url(secret, body);
  return `${body}.${sig}`;
}

export async function verifyCookiePayload<T = Record<string, unknown>>(
  secret: string,
  signedValue: string
): Promise<T | null> {
  const dotIdx = signedValue.indexOf('.');
  if (dotIdx <= 0) return null;
  const body = signedValue.slice(0, dotIdx);
  const sig = signedValue.slice(dotIdx + 1);
  const expected = await hmacSha256Base64Url(secret, body);
  if (!constantTimeEqual(sig, expected)) return null;
  try {
    const decoded = new TextDecoder().decode(base64UrlToBytes(body));
    return JSON.parse(decoded) as T;
  } catch {
    return null;
  }
}

interface CloudflareJwk extends JsonWebKey {
  kid?: string;
  alg?: string;
}

export async function verifyCloudflareAccessJwt(
  jwt: string,
  teamDomain: string,
  expectedAud: string,
  fetchImpl: typeof fetch = fetch
): Promise<{ email: string; sub: string } | null> {
  try {
    const parts = jwt.split('.');
    if (parts.length !== 3) return null;
    const [rawHeader, rawPayload, rawSig] = parts;
    const header = JSON.parse(new TextDecoder().decode(base64UrlToBytes(rawHeader))) as {
      alg?: string;
      kid?: string;
    };
    if (header.alg !== 'RS256' || !header.kid) return null;

    const cleanDomain = teamDomain.replace(/^https?:\/\//, '').replace(/\/+$/, '');
    const certsUrl = `https://${cleanDomain}/cdn-cgi/access/certs`;
    const res = await fetchImpl(certsUrl);
    if (!res.ok) return null;
    const certsJson = (await res.json()) as { keys?: CloudflareJwk[] };
    const jwk = (certsJson.keys || []).find((k) => k.kid === header.kid);
    if (!jwk) return null;

    const cryptoKey = await crypto.subtle.importKey(
      'jwk',
      jwk,
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      false,
      ['verify']
    );

    const verified = await crypto.subtle.verify(
      'RSASSA-PKCS1-v1_5',
      cryptoKey,
      base64UrlToBytes(rawSig) as BufferSource,
      encoder.encode(`${rawHeader}.${rawPayload}`)
    );
    if (!verified) return null;

    const payload = JSON.parse(new TextDecoder().decode(base64UrlToBytes(rawPayload))) as {
      aud?: string | string[];
      email?: string;
      sub?: string;
      exp?: number;
      nbf?: number;
      iss?: string;
    };

    const nowSec = Math.floor(Date.now() / 1000);
    if (typeof payload.exp === 'number' && payload.exp < nowSec) return null;
    if (typeof payload.nbf === 'number' && payload.nbf > nowSec + 60) return null;

    const audList = Array.isArray(payload.aud) ? payload.aud : payload.aud ? [payload.aud] : [];
    if (expectedAud && !audList.includes(expectedAud)) return null;

    if (!payload.email) return null;
    return { email: payload.email.toLowerCase(), sub: payload.sub || payload.email };
  } catch {
    return null;
  }
}

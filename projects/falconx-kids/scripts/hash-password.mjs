/**
 * Generates a PBKDF2 password hash for ADMIN_PASSWORD_HASH.
 * Usage: node scripts/hash-password.mjs [password]
 */
import { webcrypto as crypto } from 'node:crypto';
import { randomBytes } from 'node:crypto';

const password = process.argv[2];
if (!password) {
  console.error('Usage: node scripts/hash-password.mjs <password>');
  process.exit(1);
}

const iterations = 100_000;
const salt = new Uint8Array(randomBytes(16));
const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256);

const b64url = (bytes) => Buffer.from(bytes).toString('base64url');
console.log(`pbkdf2$${iterations}$${b64url(salt)}$${b64url(new Uint8Array(bits))}`);

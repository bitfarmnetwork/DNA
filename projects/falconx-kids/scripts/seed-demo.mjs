/**
 * Runs seed-demo.sql against the LOCAL D1 database.
 * Usage: npm run seed:demo
 */
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, '..');
execSync('npx wrangler d1 execute DB --local --file=scripts/seed-demo.sql', { cwd: root, stdio: 'inherit' });
console.log('✓ Demo data seeded (local D1)');

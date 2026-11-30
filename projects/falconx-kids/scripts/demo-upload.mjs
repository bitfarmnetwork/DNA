/**
 * End-to-end demo setup against a RUNNING server (default http://127.0.0.1:8787):
 *  1. admin login (default dev credentials: falconx-admin / changeme)
 *  2. upload generated demo PDFs (color + ink) for every demo product
 *  3. publish all products
 * Also verifies the publish guard and admin endpoints work.
 * Usage: node scripts/demo-upload.mjs [baseUrl]
 */
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const OUT = join(__dirname, '..', 'demo-files');
const BASE = process.argv[2] ?? 'http://127.0.0.1:8787';

let cookie = '';
async function req(path, opts = {}) {
  const res = await fetch(`${BASE}${path}`, {
    ...opts,
    headers: { ...(opts.headers ?? {}), ...(cookie ? { cookie } : {}) },
    redirect: 'manual',
  });
  const setCookie = res.headers.get('set-cookie');
  if (setCookie) cookie = setCookie.split(';')[0];
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* ignore */ }
  return { status: res.status, json, text };
}

const SLUGS = [
  'nombor-saya-prasekolah', 'tambah-ceria-tahun1', 'geometri-bentuk-tahun1',
  'wang-kedai-runcit-tahun2', 'latih-tubi-darab-tahun3', 'pecahan-madu-tahun3',
  'bahagi-angkasa-tahun4', 'masalah-harian-tahun4', 'perpuluhan-rimba-tahun5',
  'volum-ekspedisi-tahun5', 'graf-nombor-tahun6', 'persediaan-menengah-tahun6',
];

async function uploadPdf(slug, edition) {
  const file = join(OUT, `${slug}-${edition}.pdf`);
  if (!existsSync(file)) throw new Error(`Missing ${file} — run npm run gen:pdfs first`);
  const fd = new FormData();
  fd.append('kind', edition === 'warna' ? 'pdf-color' : 'pdf-ink');
  fd.append('slug', slug);
  fd.append('file', new Blob([readFileSync(file)], { type: 'application/pdf' }), `${slug}-${edition}.pdf`);
  const res = await fetch(`${BASE}/api/admin/upload`, { method: 'POST', headers: { cookie }, body: fd });
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new Error(`upload ${slug} ${edition}: ${res.status} ${JSON.stringify(json)}`);
  return json;
}

// 1. login
const login = await req('/api/admin/login', {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ username: 'falconx-admin', password: 'changeme' }),
});
if (login.status !== 200) throw new Error(`login failed: ${login.status} ${login.text}`);
console.log('✓ admin login');

// 2. upload PDFs
for (const slug of SLUGS) {
  await uploadPdf(slug, 'warna');
  await uploadPdf(slug, 'jimat');
  console.log(`✓ PDFs uploaded: ${slug}`);
}

// 3. publish all demo products (guard should now allow it)
for (const slug of SLUGS) {
  const res = await req(`/api/admin/products/${slug}`, {
    method: 'PATCH',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ published: true }),
  });
  if (res.status !== 200) throw new Error(`publish ${slug}: ${res.status} ${res.text}`);
  console.log(`✓ published: ${slug}`);
}

console.log('✓ Demo setup complete — store is ready for end-to-end testing');

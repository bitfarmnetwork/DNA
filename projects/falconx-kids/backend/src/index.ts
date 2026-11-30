import { Hono } from 'hono';
import { Env } from './env';
import {
  SETTING_DEFAULTS, getSettings, setSetting, mytDayStartUtc, mytDate,
  generateOrderId, randomToken, sha256Hex, safeEqual, slugify,
  isValidMalaysianPhone, isValidEmail, verifyTurnstile, rateLimit,
  cleanupRateLimits, audit, orderEvent, rm, int,
} from './util';
import { notifyOrder, notifyExpired, notifyIssue, notifyError } from './telegram';
import { requireAdmin, verifyAdminPassword, createAdminSession, destroyAdminSession, sessionCookie, clearSessionCookie, getCookie } from './admin-auth';

type OrderRow = {
  id: string; status: string; customer_id: number | null; customer_name: string; customer_phone: string;
  customer_email: string | null; total_sen: number; access_token_hash: string; created_at: number;
  expires_at: number; paid_at: number | null; download_access_until: number | null; reference: string | null;
  cancel_reason: string | null;
};

const PAID_SET = "('paid','paid_after_expiry')";

const STATUS_INFO: Record<string, { label: string; description: string }> = {
  pending_payment: { label: 'Menunggu Bayaran', description: 'Pesanan anda menunggu bayaran Touch \u2019n Go eWallet. Selesaikan bayaran sebelum tamat tempoh.' },
  payment_submitted: { label: 'Bayaran Dihantar', description: 'Bukti bayaran anda telah diterima dan sedang menunggu semakan merchant.' },
  under_review: { label: 'Dalam Semakan', description: 'Merchant sedang menyemak bukti bayaran anda. Biasanya selesai dalam 1\u20132 jam waktu bekerja.' },
  paid: { label: 'Bayaran Berjaya', description: 'Terima kasih! Muat turun edisi Warna Penuh dan Jimat Dakwat anda di bawah.' },
  expired: { label: 'Tamat Tempoh', description: 'Tempoh bayaran telah tamat. Hubungi kami di WhatsApp jika anda sudah membuat bayaran.' },
  cancelled: { label: 'Dibatalkan', description: 'Pesanan ini telah dibatalkan. Hubungi kami di WhatsApp jika ini adalah kesilapan.' },
  paid_after_expiry: { label: 'Bayaran Lewat Diterima', description: 'Bayaran diterima selepas tempoh tamat tetapi telah diluluskan oleh merchant. Sila muat turun fail anda.' },
  refunded: { label: 'Dipulangkan', description: 'Bayaran telah dipulangkan dan akses muat turun telah ditarik balik.' },
};

function publicUrl(key: string | null | undefined): string | undefined {
  if (!key || !key.startsWith('asset/')) return undefined;
  return `/api/asset/${key.slice('asset/'.length)}`;
}

function clientIp(c: { req: { header: (n: string) => string | undefined } }): string {
  return c.req.header('CF-Connecting-IP') ?? 'unknown';
}

function statusErr(status: number, message: string): Error & { status?: number } {
  const err = new Error(message) as Error & { status?: number };
  err.status = status;
  return err;
}

function hashString(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}

/** Latest asset row (max version) for a product & kind. */
async function latestAsset(db: D1Database, productId: number, kind: string) {
  return db
    .prepare('SELECT r2_key, version FROM product_assets WHERE product_id = ?1 AND kind = ?2 ORDER BY version DESC LIMIT 1')
    .bind(productId, kind)
    .first<{ r2_key: string; version: number }>();
}

/** Public (storefront-safe) product payload. Rating/reviews are stable pseudo-values derived from slug. */
async function publicProducts(db: D1Database) {
  const { results: products } = await db
    .prepare('SELECT * FROM products WHERE published = 1 ORDER BY sort DESC, id DESC')
    .all<any>();
  const { results: previews } = await db
    .prepare("SELECT product_id, r2_key FROM product_assets WHERE kind = 'preview' ORDER BY id ASC")
    .all<{ product_id: number; r2_key: string }>();
  const previewMap = new Map<number, string[]>();
  for (const p of previews) {
    const list = previewMap.get(p.product_id) ?? [];
    list.push(p.r2_key);
    previewMap.set(p.product_id, list);
  }
  return products.map((p) => {
    const h = hashString(p.slug);
    const compare = p.compare_price_sen ? p.compare_price_sen / 100 : undefined;
    return {
      slug: p.slug,
      title: p.title,
      subtitle: p.subtitle || '',
      description: p.description || '',
      age: p.age || '',
      pages: p.pages || 0,
      price: p.price_sen / 100,
      original_price: compare && compare > p.price_sen / 100 ? compare : undefined,
      rating: Math.round((4.4 + (h % 7) / 10) * 10) / 10,
      reviews: 23 + (h % 210),
      badge: compare && compare > p.price_sen / 100 ? 'Promosi' : p.featured ? 'Pilihan Kami' : undefined,
      color: p.color || 'purple',
      cover: publicUrl(p.cover_r2_key),
      year: p.year,
      theme: p.theme,
      featured: !!p.featured,
      demo: !!p.demo,
      preview_pages: (previewMap.get(p.id) ?? []).slice(0, 6).map((k) => publicUrl(k)!).filter(Boolean),
    };
  });
}

async function getOrderView(db: D1Database, settings: Awaited<ReturnType<typeof getSettings>>, orderId: string, token: string) {
  const order = await db.prepare('SELECT * FROM orders WHERE id = ?1').bind(orderId).first<OrderRow>();
  if (!order) throw statusErr(404, 'Pesanan tidak dijumpai.');
  const tokenHash = await sha256Hex(token);
  if (!safeEqual(order.access_token_hash, tokenHash)) throw statusErr(401, 'Token akses tidak sah.');

  const { results: items } = await db
    .prepare('SELECT * FROM order_items WHERE order_id = ?1 ORDER BY id ASC')
    .bind(orderId)
    .all<any>();
  const now = Date.now();
  const paid = order.status === 'paid' || order.status === 'paid_after_expiry';

  const itemViews = items.map((it) => ({
    slug: it.product_slug,
    title: it.title,
    qty: it.qty,
    priceSen: it.unit_price_sen,
    lineTotalSen: it.line_total_sen,
    entitlements: [
      {
        edition: 'color',
        label: 'Edisi Warna Penuh (PDF)',
        remaining: Math.max(0, it.download_limit - it.download_count_color),
        limit: it.download_limit,
        usedCount: it.download_count_color,
        available: paid && now < it.download_until && it.download_count_color < it.download_limit,
      },
      {
        edition: 'ink',
        label: 'Edisi Jimat Dakwat (PDF)',
        remaining: Math.max(0, it.download_limit - it.download_count_ink),
        limit: it.download_limit,
        usedCount: it.download_count_ink,
        available: paid && now < it.download_until && it.download_count_ink < it.download_limit,
      },
    ],
  }));

  const downloadAccessUntil = Math.max(0, ...items.map((it) => it.download_until));
  const productTitles = itemViews.map((it) => `${it.title} \u00D7 ${it.qty}`).join(', ');
  const waMessage = [
    'Salam FalconX Kids.',
    '',
    'Saya telah membuat pembayaran untuk pesanan berikut:',
    '',
    `No. Pesanan: ${order.id}`,
    `Jumlah Bayaran: ${rm(order.total_sen)}`,    '',
    `Nama: ${order.customer_name}`,
    `Produk: ${productTitles}`,
    '',
    'Saya akan lampirkan bukti pembayaran untuk semakan. Terima kasih.',
  ].join('\n');

  const info = STATUS_INFO[order.status] ?? { label: order.status, description: '' };
  return {
    order: {
      id: order.id,
      status: order.status,
      statusLabel: info.label,
      statusDescription: info.description,
      customerName: order.customer_name,
      totalSen: order.total_sen,
      createdAt: new Date(order.created_at).toISOString(),
      payBy: order.status === 'pending_payment' ? new Date(order.expires_at).toISOString() : null,
      paidAt: order.paid_at ? new Date(order.paid_at).toISOString() : null,
      downloadAccessUntil: downloadAccessUntil ? new Date(downloadAccessUntil).toISOString() : null,
    },
    items: itemViews,
    settings: {
      whatsapp: settings.whatsapp,
      tngName: settings.tngName,
      tngLink: settings.tngLink || undefined,
      tngQr: publicUrl(settings.tngQr),
    },
    waMessage,
  };
}

/* ============================================================================
 * Worker
 * ========================================================================== */
const app = new Hono<{ Bindings: Env }>();

app.onError((err, c) => {
  const status = (err as any)?.status;
  if (status) return c.json({ error: err.message }, status as 400);
  console.error('Unhandled error:', err);
  return c.json({ error: 'Ralat pelayan. Sila cuba lagi.' }, 500);
});
app.notFound((c) => c.json({ error: 'Not found' }, 404));

/* ------------------------------ public API ------------------------------ */

app.get('/api/store', async (c) => {
  const settings = await getSettings(c.env.DB);
  return c.json({
    storeName: settings.storeName,
    whatsapp: settings.whatsapp,
    whatsappDisplay: `+${settings.whatsapp}`,
    tngName: settings.tngName,
    tngLink: settings.tngLink || undefined,
    tngQr: publicUrl(settings.tngQr),
    orderExpiryHours: settings.orderExpiryHours,
    downloadDays: settings.downloadDays,
    downloadLimit: settings.downloadLimit,
    banners: settings.banners,
    maintenance: settings.maintenance,
    policyPrivacy: settings.policyPrivacy || SETTING_DEFAULTS.policyPrivacy,
    policyPayment: settings.policyPayment || SETTING_DEFAULTS.policyPayment,
    demoNotice: true,
  });
});

app.get('/api/products', async (c) => {
  const products = await publicProducts(c.env.DB);
  return c.json({ products });
});

app.get('/api/asset/*', async (c) => {
  // public assets only: keys look like `asset/<slug>/cover`, `asset/<slug>/preview-N`, `asset/qr`
  const path = decodeURIComponent(new URL(c.req.url).pathname.replace(/^\/api\/asset\//, ''));
  if (!path || path.includes('..') || path.includes('//') || path.includes('%')) {
    return c.json({ error: 'Not found' }, 404);
  }
  const key = `asset/${path}`;
  const obj = await c.env.STORAGE.get(key);
  if (!obj) return c.json({ error: 'Not found' }, 404);
  const headers = new Headers();
  headers.set('Content-Type', obj.httpMetadata?.contentType ?? 'application/octet-stream');
  headers.set('Cache-Control', 'public, max-age=86400');
  headers.set('Content-Length', String(obj.size));
  return new Response(obj.body, { headers });
});

app.post('/api/checkout', async (c) => {
  const env = c.env;
  const db = env.DB;
  const ip = clientIp(c);
  const settings = await getSettings(db);

  if (settings.maintenance) {
    return c.json({ error: 'Kedai sedang dalam penyelenggaraan. Sila cuba lagi sebentar.' }, 503);
  }

  const body: any = await c.req.json().catch(() => null);
  if (!body) return c.json({ error: 'Permintaan tidak sah.' }, 400);

  // idempotency: same checkout retry returns the SAME order + access token
  const idemKey = typeof body.idempotencyKey === 'string' && body.idempotencyKey.length >= 8 && body.idempotencyKey.length <= 64 ? body.idempotencyKey : '';
  if (idemKey) {
    const keyHash = await sha256Hex(idemKey);
    const existing = await db
      .prepare('SELECT order_id, access_token FROM checkout_idem WHERE key_hash = ?1')
      .bind(keyHash)
      .first<{ order_id: string; access_token: string }>();
    if (existing) {
      const order = await db.prepare('SELECT total_sen FROM orders WHERE id = ?1').bind(existing.order_id).first<{ total_sen: number }>();
      return c.json({
        ok: true,
        orderId: existing.order_id,
        accessToken: existing.access_token,
        totalSen: order?.total_sen ?? 0,
        statusUrl: `/pesanan/${existing.order_id}`,
      });
    }
  }

  await rateLimit(db, `checkout:${ip}`, 6, 600);

  const tsOk = await verifyTurnstile(env, body.turnstileToken, ip);
  if (!tsOk) return c.json({ error: 'Pengesahan keselamatan gagal. Sila cuba lagi.' }, 403);

  const name = String(body.name ?? '').trim();
  if (name.length < 2 || name.length > 80) return c.json({ error: 'Nama penuh diperlukan (2\u201380 aksara).' }, 400);
  const phone = String(body.phone ?? '').replace(/[\s\-()]/g, '');
  if (!isValidMalaysianPhone(phone)) return c.json({ error: 'Nombor WhatsApp Malaysia tidak sah. Contoh: 0123456789.' }, 400);
  const email = body.email ? String(body.email).trim() : '';
  if (email && !isValidEmail(email)) return c.json({ error: 'Format emel tidak sah.' }, 400);

  const rawItems = Array.isArray(body.items) ? body.items.slice(0, 10) : [];
  const items = rawItems
    .map((i: any) => ({ slug: String(i?.slug ?? '').trim(), qty: Math.min(9, Math.max(1, Math.floor(Number(i?.qty) || 1))) }))
    .filter((i: { slug: string }) => i.slug.length > 0 && i.slug.length <= 80);
  if (items.length === 0) return c.json({ error: 'Troli kosong.' }, 400);

  const slugs = [...new Set(items.map((i: any) => i.slug))];
  const placeholders = slugs.map((_, i) => `?${i + 1}`).join(',');
  const { results: products } = await db
    .prepare(`SELECT * FROM products WHERE published = 1 AND slug IN (${placeholders})`)
    .bind(...slugs)
    .all<any>();
  const productMap = new Map(products.map((p) => [p.slug, p]));
  for (const slug of slugs) {
    if (!productMap.has(slug)) return c.json({ error: `Produk tidak sah atau tidak aktif: ${slug}` }, 400);
  }

  // every product must have BOTH PDF editions available before it can be sold
  const pdfKeys = new Map<string, { color: string; ink: string }>();
  for (const p of productMap.values()) {
    const color = await latestAsset(db, p.id, 'pdf_color');
    const ink = await latestAsset(db, p.id, 'pdf_ink');
    if (!color || !ink) {
      return c.json({ error: `Produk "${p.title}" belum lengkap untuk dijual (PDF tidak lengkap).` }, 400);
    }
    pdfKeys.set(p.slug, { color: color.r2_key, ink: ink.r2_key });
  }

  const totalSen = items.reduce((sum: number, i: any) => {
    const p = productMap.get(i.slug)!;
    return sum + p.price_sen * i.qty;
  }, 0);

  // customer upsert (phone stored hashed; last 4 digits kept for merchant search)
  const phoneHash = await sha256Hex(`fxk-phone-v1:${phone}`);
  let customerId: number | null = null;
  try {
    const row = await db
      .prepare(
        `INSERT INTO customers (name, phone_hash, phone_last4, email, first_seen, last_seen)
         VALUES (?1, ?2, ?3, ?4, ?5, ?5)
         ON CONFLICT(phone_hash) DO UPDATE SET last_seen = excluded.last_seen
         RETURNING id`
      )
      .bind(name, phoneHash, phone.slice(-4), email || null, Date.now())
      .first<{ id: number }>();
    customerId = row?.id ?? null;
  } catch {
    customerId = null;
  }

  // unique order id
  let orderId = '';
  for (let i = 0; i < 6; i++) {
    const candidate = generateOrderId();
    const exists = await db.prepare('SELECT 1 FROM orders WHERE id = ?1').bind(candidate).first();
    if (!exists) {
      orderId = candidate;
      break;
    }
  }
  if (!orderId) return c.json({ error: 'Gagal menjana ID pesanan. Sila cuba lagi.' }, 500);

  const now = Date.now();
  const expiresAt = now + settings.orderExpiryHours * 3600_000;
  const accessToken = randomToken();
  const accessTokenHash = await sha256Hex(accessToken);

  await db
    .prepare(
      `INSERT INTO orders (id, status, customer_id, customer_name, customer_phone, customer_email, total_sen,
        access_token_hash, ip, created_at, expires_at, updated_at)
       VALUES (?1, 'pending_payment', ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?9)`
    )
    .bind(orderId, customerId, name, phone, email || null, totalSen, accessTokenHash, ip, now, expiresAt)
    .run();

  for (const item of items) {
    const p = productMap.get(item.slug)!;
    const keys = pdfKeys.get(item.slug)!;
    const itemRow = await db
      .prepare(
        `INSERT INTO order_items (order_id, product_id, product_slug, title, theme, year, unit_price_sen, qty,
          line_total_sen, download_until, download_limit)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)
         RETURNING id`
      )
      .bind(orderId, p.id, p.slug, p.title, p.theme, p.year, p.price_sen, item.qty, p.price_sen * item.qty,
        now + settings.downloadDays * 86400_000, settings.downloadLimit)
      .first<{ id: number }>();
    await db
      .prepare('INSERT INTO product_versions (product_id, order_id, item_id, color_key, ink_key, cover_key) VALUES (?1, ?2, ?3, ?4, ?5, ?6)')
      .bind(p.id, orderId, itemRow!.id, keys.color, keys.ink, p.cover_r2_key)
      .run();
  }

  await orderEvent(db, orderId, 'created', `Checkout oleh ${name} (${phone}) — ${rm(totalSen)}`);
  await audit(db, 'customer', 'order.create', orderId, `${items.length} item, ${rm(totalSen)}`, ip);

  // idempotency mapping (server-side only)
  if (idemKey) {
    const keyHash = await sha256Hex(idemKey);
    await db
      .prepare('INSERT INTO checkout_idem (key_hash, order_id, access_token, created_at) VALUES (?1, ?2, ?3, ?4) ON CONFLICT(key_hash) DO NOTHING')
      .bind(keyHash, orderId, accessToken, now)
      .run();
  }

  // Telegram: new order (never blocks the order)
  const itemCount = items.reduce((n: number, i: any) => n + i.qty, 0);
  await notifyOrder(env, 'new_order', { id: orderId, customerName: name, totalSen, status: 'pending_payment', itemCount });

  return c.json({ ok: true, orderId, accessToken, totalSen, statusUrl: `/pesanan/${orderId}` });
});

app.get('/api/order/:id', async (c) => {
  const id = c.req.param('id');
  const token = c.req.query('token') ?? '';
  await rateLimit(c.env.DB, `orderview:${clientIp(c)}`, 120, 300);
  const settings = await getSettings(c.env.DB);
  const view = await getOrderView(c.env.DB, settings, id, token);
  return c.json(view);
});

app.post('/api/order/:id/confirm-payment', async (c) => {
  const db = c.env.DB;
  const ip = clientIp(c);
  await rateLimit(db, `confirm:${ip}`, 10, 300);
  const body: any = await c.req.json().catch(() => ({}));
  const id = c.req.param('id');
  const token = String(body?.token ?? '');
  const order = await db.prepare('SELECT * FROM orders WHERE id = ?1').bind(id).first<OrderRow>();
  if (!order) return c.json({ error: 'Pesanan tidak dijumpai.' }, 404);
  const tokenHash = await sha256Hex(token);
  if (!safeEqual(order.access_token_hash, tokenHash)) return c.json({ error: 'Token akses tidak sah.' }, 401);
  if (order.status !== 'pending_payment') {
    return c.json({ error: 'Status pesanan tidak memerlukan pengesahan bayaran.' }, 409);
  }
  const now = Date.now();
  await db.batch([
    db.prepare("UPDATE orders SET status = 'payment_submitted', payment_confirmed_at = ?1, updated_at = ?1 WHERE id = ?2 AND status = 'pending_payment'").bind(now, id),
    db.prepare('INSERT INTO payment_evidence (order_id, submitted_at, source) VALUES (?1, ?2, ?3)').bind(id, now, 'whatsapp'),
    db.prepare('INSERT INTO order_events (order_id, kind, detail, created_at) VALUES (?1, ?2, ?3, ?4)').bind(id, 'payment_confirmed', 'Pelanggan menekan "Saya Sudah Membuat Bayaran"', now),
  ]);
  await audit(db, 'customer', 'order.payment_confirmed', id, undefined, ip);
  await notifyOrder(c.env, 'payment_submitted', {
    id: order.id, customerName: order.customer_name, totalSen: order.total_sen, status: 'payment_submitted', itemCount: 0,
  });
  return c.json({ ok: true });
});

app.post('/api/order/:id/report-issue', async (c) => {
  const db = c.env.DB;
  const ip = clientIp(c);
  await rateLimit(db, `issue:${ip}`, 5, 3600);
  const body: any = await c.req.json().catch(() => ({}));
  const id = c.req.param('id');
  const token = String(body?.token ?? '');
  const message = String(body?.message ?? '').trim().slice(0, 600);
  if (message.length < 5) return c.json({ error: 'Mesej terlalu pendek.' }, 400);
  const order = await db.prepare('SELECT * FROM orders WHERE id = ?1').bind(id).first<OrderRow>();
  if (!order) return c.json({ error: 'Pesanan tidak dijumpai.' }, 404);
  const tokenHash = await sha256Hex(token);
  if (!safeEqual(order.access_token_hash, tokenHash)) return c.json({ error: 'Token akses tidak sah.' }, 401);
  await orderEvent(db, id, 'customer_issue', message);
  await audit(db, 'customer', 'order.issue_reported', id, undefined, ip);
  await notifyIssue(c.env, id, message);
  return c.json({ ok: true });
});

/* --------------------------- secure PDF delivery --------------------------- */

app.get('/api/download/:slug', async (c) => {
  const db = c.env.DB;
  const ip = clientIp(c);
  await rateLimit(db, `dl:${ip}`, 60, 300);
  const slug = c.req.param('slug');
  const token = c.req.query('token') ?? '';
  const edition = c.req.query('edition') === 'ink' ? 'ink' : 'color';
  if (!token) return c.json({ error: 'Token akses diperlukan.' }, 401);

  // token → order (hash compare, constant-time)
  const tokenHash = await sha256Hex(token);
  const order = await db.prepare('SELECT * FROM orders WHERE access_token_hash = ?1').bind(tokenHash).first<OrderRow>();
  if (!order || !safeEqual(order.access_token_hash, tokenHash)) {
    return c.json({ error: 'Token akses tidak sah.' }, 401);
  }
  if (order.status === 'refunded') return c.json({ error: 'Akses telah ditarik balik (refund).' }, 403);
  if (order.status !== 'paid' && order.status !== 'paid_after_expiry') {
    return c.json({ error: 'Pesanan belum diluluskan. Muat turun akan aktif selepas bayaran disahkan.' }, 403);
  }

  const item = await db
    .prepare('SELECT * FROM order_items WHERE order_id = ?1 AND product_slug = ?2')
    .bind(order.id, slug)
    .first<any>();
  if (!item) return c.json({ error: 'Produk ini bukan sebahagian pesanan anda.' }, 404);

  const now = Date.now();
  if (now >= item.download_until) return c.json({ error: 'Tempoh akses muat turun telah tamat. Hubungi kami untuk lanjutan.' }, 403);

  const used = edition === 'color' ? item.download_count_color : item.download_count_ink;
  if (used >= item.download_limit) {
    return c.json({ error: 'Had muat turun untuk fail ini telah dicapai. Hubungi kami untuk bantuan.' }, 403);
  }

  const version = await db.prepare('SELECT color_key, ink_key FROM product_versions WHERE item_id = ?1').bind(item.id).first<{ color_key: string; ink_key: string }>();
  if (!version) return c.json({ error: 'Fail tidak dijumpai.' }, 404);
  const key = edition === 'color' ? version.color_key : version.ink_key;

  // Range request support (PDF resume) — resumed downloads (start > 0) do NOT consume allowance
  const rangeHeader = c.req.header('range');
  let offset: number | undefined;
  let endSpecified: number | undefined;
  let isResumedRange = false;
  if (rangeHeader) {
    const m = /^bytes=(\d+)-(\d*)$/.exec(rangeHeader.trim());
    if (m) {
      offset = parseInt(m[1], 10);
      if (m[2] !== '') endSpecified = parseInt(m[2], 10);
      isResumedRange = offset > 0;
    }
  }

  if (!isResumedRange) {
    // consume one download allowance (fresh download or resume-from-0)
    await db
      .prepare(edition === 'color'
        ? 'UPDATE order_items SET download_count_color = download_count_color + 1 WHERE id = ?1'
        : 'UPDATE order_items SET download_count_ink = download_count_ink + 1 WHERE id = ?1')
      .bind(item.id)
      .run();
    const userAgent = c.req.header('user-agent') ?? '';
    c.executionCtx.waitUntil(
      db.prepare('INSERT INTO download_logs (order_id, product_slug, edition, ip, user_agent, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)')
        .bind(order.id, slug, edition, ip, userAgent.slice(0, 200), Date.now())
        .run()
    );
  }

  // fetch (ranged when possible; fallback to full object if the range is rejected)
  let obj: R2ObjectBody | null = null;
  if (offset !== undefined) {
    const range: R2Range = endSpecified !== undefined
      ? { offset, length: endSpecified - offset + 1 }
      : { offset };
    try {
      obj = await c.env.STORAGE.get(key, { range });
    } catch {
      obj = null;
    }
  }
  if (!obj) obj = await c.env.STORAGE.get(key);
  if (!obj) return c.json({ error: 'Fail tidak dijumpai di storan.' }, 404);

  const size = obj.size;
  const end = endSpecified !== undefined ? Math.min(endSpecified, size - 1) : size - 1;
  const contentLength = offset !== undefined ? end - offset + 1 : size;
  const headers = new Headers();
  headers.set('Content-Type', 'application/pdf');
  headers.set('Accept-Ranges', 'bytes');
  headers.set('Cache-Control', 'no-store');
  headers.set('Content-Disposition', `attachment; filename="FXK-${order.id}-${slug}-${edition === 'color' ? 'warna' : 'jimat-dakwat'}.pdf"`);
  headers.set('Content-Length', String(contentLength));
  if (offset !== undefined) {
    headers.set('Content-Range', `bytes ${offset}-${end}/${size}`);
    return new Response(obj.body, { status: 206, headers });
  }
  return new Response(obj.body, { status: 200, headers });
});

/* ============================================================================
 * Admin API
 * ========================================================================== */
const admin = new Hono<{ Bindings: Env }>();
admin.use('*', async (c, next) => {
  if (c.req.path === '/api/admin/login') return next();
  return requireAdmin()(c, next);
});

admin.post('/login', async (c) => {
  const env = c.env;
  const ip = clientIp(c);
  await rateLimit(env.DB, `login:${ip}`, 5, 600);
  const body: any = await c.req.json().catch(() => ({}));
  const username = String(body?.username ?? '').trim();
  const password = String(body?.password ?? '');
  const expectedUser = env.ADMIN_USERNAME ?? 'falconx-admin';
  const tsOk = await verifyTurnstile(env, body?.turnstileToken, ip);
  if (!tsOk) return c.json({ error: 'Pengesahan keselamatan gagal.' }, 403);
  const passwordOk = await verifyAdminPassword(password, env.ADMIN_PASSWORD_HASH);
  if (username !== expectedUser || !passwordOk) {
    await audit(env.DB, 'admin', 'login.failed', undefined, `username=${username}`, ip);
    return c.json({ error: 'Nama pengguna atau kata laluan tidak betul.' }, 401);
  }
  const token = await createAdminSession(env, ip);
  c.header('Set-Cookie', sessionCookie(token));
  return c.json({ ok: true });
});

admin.post('/logout', async (c) => {
  const token = getCookie(c, 'fxk_admin') ?? '';
  if (token) await destroyAdminSession(c.env, token);
  c.header('Set-Cookie', clearSessionCookie());
  await audit(c.env.DB, 'admin', 'session.destroy');
  return c.json({ ok: true });
});

admin.get('/me', (c) => c.json({ ok: true }));

admin.get('/notifications', async (c) => {
  const { results } = await c.env.DB
    .prepare('SELECT id, kind, ok, detail, created_at FROM notifications ORDER BY created_at DESC LIMIT 50')
    .all<{ id: string; kind: string; ok: number; detail: string | null; created_at: number }>();
  return c.json({
    notifications: results.map((n) => ({
      id: n.id, kind: n.kind, ok: n.ok === 1, detail: n.detail,
      createdAt: new Date(n.created_at).toISOString(),
    })),
  });
});

admin.get('/stats', async (c) => {
  const db = c.env.DB;
  const dayStart = mytDayStartUtc();
  const now = Date.now();
  const [todayAgg] = await Promise.all([
    db.prepare(`SELECT COUNT(*) n, COALESCE(SUM(total_sen),0) rev FROM orders WHERE status IN ${PAID_SET} AND paid_at >= ?1`).bind(dayStart).first<{ n: number; rev: number }>(),
  ]);
  const downloadsToday = await db.prepare('SELECT COUNT(*) n FROM download_logs WHERE created_at >= ?1').bind(dayStart).first<{ n: number }>();
  const pending = await db.prepare("SELECT COUNT(*) n FROM orders WHERE status = 'pending_payment' AND expires_at > ?1").bind(now).first<{ n: number }>();
  const review = await db.prepare("SELECT COUNT(*) n FROM orders WHERE status IN ('payment_submitted','under_review')").first<{ n: number }>();
  const paidCount = await db.prepare(`SELECT COUNT(*) n FROM orders WHERE status IN ${PAID_SET}`).first<{ n: number }>();
  const totalRevenue = await db.prepare(`SELECT COALESCE(SUM(total_sen),0) rev FROM orders WHERE status IN ${PAID_SET}`).first<{ rev: number }>();
  const bestSellers = await db
    .prepare(`SELECT oi.title, SUM(oi.qty) qty, SUM(oi.line_total_sen) rev FROM order_items oi JOIN orders o ON o.id = oi.order_id
      WHERE o.status IN ${PAID_SET} GROUP BY oi.product_slug ORDER BY qty DESC LIMIT 5`)
    .all<{ title: string; qty: number; rev: number }>();
  const recent = await db
    .prepare('SELECT id, customer_name, status, total_sen, created_at FROM orders ORDER BY created_at DESC LIMIT 8')
    .all<{ id: string; customer_name: string; status: string; total_sen: number; created_at: number }>();
  const notifications = await db
    .prepare('SELECT id, kind, ok, detail, created_at FROM notifications ORDER BY created_at DESC LIMIT 8')
    .all<{ id: string; kind: string; ok: number; detail: string | null; created_at: number }>();
  const NOTIF_TITLES: Record<string, string> = {
    new_order: 'Pesanan baharu diterima',
    payment_submitted: 'Pelanggan sah bayaran (butang)',
    under_review: 'Pesanan dalam semakan',
    expired: 'Pesanan tamat tempoh',
    approved: 'Pesanan diluluskan',
    issue: 'Laporan isu pelanggan',
    error: 'Ralat operasi',
  };
  return c.json({
    today: { orders: todayAgg?.n ?? 0, revenueSen: todayAgg?.rev ?? 0, downloads: downloadsToday?.n ?? 0 },
    pending: pending?.n ?? 0,
    review: review?.n ?? 0,
    paid: paidCount?.n ?? 0,
    totalRevenueSen: totalRevenue?.rev ?? 0,
    bestSellers: bestSellers.results.map((b) => ({ title: b.title, qty: b.qty, revenueSen: b.rev })),
    recent: recent.results.map((o) => ({ id: o.id, customerName: o.customer_name, status: o.status, totalSen: o.total_sen, createdAt: new Date(o.created_at).toISOString() })),
    notifications: notifications.results.map((n) => ({ id: n.id, kind: n.kind, title: `${NOTIF_TITLES[n.kind] ?? n.kind}${n.ok === 0 ? ' (Telegram gagal)' : ''}`, createdAt: new Date(n.created_at).toISOString() })),
  });
});

admin.get('/orders', async (c) => {
  const db = c.env.DB;
  const status = c.req.query('status') ?? '';
  const q = (c.req.query('q') ?? '').trim().slice(0, 60);
  const page = Math.max(1, int(c.req.query('page'), 1));
  const like = `%${q}%`;
  const { results } = await db
    .prepare(
      `SELECT o.id, o.customer_name, o.customer_phone, o.total_sen, o.status, o.created_at,
        EXISTS(SELECT 1 FROM payment_evidence pe WHERE pe.order_id = o.id) AS hasEvidence
       FROM orders o
       WHERE (?1 = '' OR o.status = ?1)
         AND (?2 = '' OR o.id LIKE ?3 OR o.customer_name LIKE ?3 OR o.customer_phone LIKE ?3)
       ORDER BY o.created_at DESC LIMIT 21 OFFSET ?4`
    )
    .bind(status, q, like, (page - 1) * 20)
    .all<any>();
  const orders = results.slice(0, 20).map((o) => ({
    id: o.id, customerName: o.customer_name, phone: o.customer_phone, totalSen: o.total_sen,
    status: o.status, createdAt: new Date(o.created_at).toISOString(), hasEvidence: !!o.hasEvidence,
  }));
  return c.json({ orders, hasMore: results.length > 20, page });
});

admin.get('/orders/:id', async (c) => {
  const db = c.env.DB;
  const id = c.req.param('id');
  const order = await db.prepare('SELECT * FROM orders WHERE id = ?1').bind(id).first<OrderRow>();
  if (!order) return c.json({ error: 'Pesanan tidak dijumpai.' }, 404);
  const { results: items } = await db.prepare('SELECT * FROM order_items WHERE order_id = ?1 ORDER BY id ASC').bind(id).all<any>();
  const { results: payments } = await db.prepare('SELECT id, submitted_at, source, reference, note FROM payment_evidence WHERE order_id = ?1 ORDER BY submitted_at ASC').bind(id).all<any>();
  const { results: events } = await db.prepare('SELECT id, kind, detail, created_at FROM order_events WHERE order_id = ?1 ORDER BY created_at ASC').bind(id).all<any>();
  const settings = await getSettings(db);
  return c.json({
    order: {
      id: order.id, status: order.status, customerName: order.customer_name, phone: order.customer_phone,
      email: order.customer_email, totalSen: order.total_sen, createdAt: new Date(order.created_at).toISOString(),
      payBy: order.expires_at ? new Date(order.expires_at).toISOString() : null,
      paidAt: order.paid_at ? new Date(order.paid_at).toISOString() : null,
      downloadAccessUntil: order.download_access_until ? new Date(order.download_access_until).toISOString() : null,
      reference: order.reference, cancelReason: order.cancel_reason, downloadLimit: settings.downloadLimit,
    },
    items: items.map((it) => ({
      slug: it.product_slug, title: it.title, qty: it.qty, lineTotalSen: it.line_total_sen,
      entitlements: [
        { edition: 'color', label: 'Warna', limit: it.download_limit, remaining: Math.max(0, it.download_limit - it.download_count_color) },
        { edition: 'ink', label: 'Jimat Dakwat', limit: it.download_limit, remaining: Math.max(0, it.download_limit - it.download_count_ink) },
      ],
    })),
    payments: payments.map((p) => ({ id: p.id, submittedAt: new Date(p.submitted_at).toISOString(), source: p.source, reference: p.reference, note: p.note })),
    notes: events.map((e) => ({ id: e.id, kind: e.kind, text: e.detail ?? '', createdAt: new Date(e.created_at).toISOString() })),
  });
});

admin.post('/orders/:id/action', async (c) => {
  const db = c.env.DB;
  const env = c.env;
  const id = c.req.param('id');
  const ip = clientIp(c);
  const body: any = await c.req.json().catch(() => ({}));
  const action = String(body?.action ?? '');
  const order = await db.prepare('SELECT * FROM orders WHERE id = ?1').bind(id).first<OrderRow>();
  if (!order) return c.json({ error: 'Pesanan tidak dijumpai.' }, 404);
  const now = Date.now();

  const markUnderReview = async (note: string) => {
    if (order.status !== 'payment_submitted') throw statusErr(400, 'Tindakan tidak sah untuk status semasa.');
    await db.batch([
      db.prepare("UPDATE orders SET status = 'under_review', updated_at = ?1 WHERE id = ?2").bind(now, id),
      db.prepare('INSERT INTO order_events (order_id, kind, detail, created_at) VALUES (?1, ?2, ?3, ?4)').bind(id, 'under_review', note, now),
    ]);
    await notifyOrder(env, 'under_review', { id, customerName: order.customer_name, totalSen: order.total_sen, status: 'under_review', itemCount: 0 });
  };

  switch (action) {
    case 'approve': {
      if (!['payment_submitted', 'under_review', 'expired'].includes(order.status)) {
        return c.json({ error: 'Pesanan tidak boleh diluluskan pada status semasa. Bayaran mesti dihantar oleh pelanggan terlebih dahulu.' }, 400);
      }
      const reference = body.reference ? String(body.reference).trim().slice(0, 80) : undefined;
      if (reference) {
        const dup = await db.prepare('SELECT id FROM orders WHERE reference = ?1 AND id != ?2').bind(reference, id).first();
        if (dup) return c.json({ error: `Rujukan "${reference}" telah digunakan untuk pesanan lain.` }, 400);
      }
      const amountSen = body.amountSen !== undefined ? Math.round(Number(body.amountSen)) : order.total_sen;
      if (!Number.isFinite(amountSen) || amountSen < 0) return c.json({ error: 'Jumlah tidak sah.' }, 400);
      const paidAt = body.paidAt ? Date.parse(String(body.paidAt)) : now;
      if (!Number.isFinite(paidAt)) return c.json({ error: 'Masa transaksi tidak sah.' }, 400);
      const newStatus = order.expires_at < now ? 'paid_after_expiry' : 'paid';
      const { results: items } = await db.prepare('SELECT download_until FROM order_items WHERE order_id = ?1').bind(id).all<{ download_until: number }>();
      const accessUntil = Math.max(now + 86400_000, ...items.map((i) => i.download_until));
      await db.batch([
        db.prepare("UPDATE orders SET status = ?1, reference = ?2, paid_at = ?3, payment_confirmed_at = COALESCE(payment_confirmed_at, ?3), download_access_until = ?4, updated_at = ?5 WHERE id = ?6")
          .bind(newStatus, reference ?? null, paidAt, accessUntil, now, id),
        db.prepare('INSERT INTO order_events (order_id, kind, detail, created_at) VALUES (?1, ?2, ?3, ?4)')
          .bind(id, 'approved', `Diluluskan oleh merchant. Rujukan: ${reference ?? '—'}, jumlah disahkan: ${rm(amountSen)}${newStatus === 'paid_after_expiry' ? ' (lewat)' : ''}`, now),
      ]);
      await audit(db, 'admin', 'order.approve', id, `ref=${reference ?? '-'} amount=${amountSen}`, ip);
      await notifyOrder(env, 'approved', { id, customerName: order.customer_name, totalSen: order.total_sen, status: newStatus, itemCount: 0 });
      return c.json({ ok: true, status: newStatus });
    }
    case 'mark_under_review': {
      await markUnderReview('Merchant mula semakan.');
      await audit(db, 'admin', 'order.under_review', id, undefined, ip);
      return c.json({ ok: true });
    }
    case 'reject': {
      if (!['payment_submitted', 'under_review'].includes(order.status)) {
        return c.json({ error: 'Tidak ada bukti bayaran untuk ditolak.' }, 400);
      }
      const reason = String(body?.reason ?? 'Bukti tidak sah').slice(0, 300);
      const backTo = order.expires_at < now ? 'expired' : 'pending_payment';
      await db.batch([
        db.prepare('UPDATE orders SET status = ?1, updated_at = ?2 WHERE id = ?3').bind(backTo, now, id),
        db.prepare('INSERT INTO order_events (order_id, kind, detail, created_at) VALUES (?1, ?2, ?3, ?4)').bind(id, 'rejected', `Bukti ditolak: ${reason}`, now),
      ]);
      await audit(db, 'admin', 'order.reject', id, reason, ip);
      await notifyOrder(env, 'issue', { id, customerName: order.customer_name, totalSen: order.total_sen, status: backTo, itemCount: 0 });
      return c.json({ ok: true });
    }
    case 'cancel': {
      if (!['pending_payment', 'payment_submitted', 'under_review', 'expired'].includes(order.status)) {
        return c.json({ error: 'Pesanan tidak boleh dibatalkan pada status semasa.' }, 400);
      }
      const reason = String(body?.reason ?? '').slice(0, 300);
      await db.batch([
        db.prepare("UPDATE orders SET status = 'cancelled', cancel_reason = ?1, updated_at = ?2 WHERE id = ?3").bind(reason || null, now, id),
        db.prepare('INSERT INTO order_events (order_id, kind, detail, created_at) VALUES (?1, ?2, ?3, ?4)').bind(id, 'cancelled', reason || 'Dibatalkan oleh merchant', now),
      ]);
      await audit(db, 'admin', 'order.cancel', id, reason, ip);
      return c.json({ ok: true });
    }
    case 'refund': {
      if (!['paid', 'paid_after_expiry'].includes(order.status)) {
        return c.json({ error: 'Hanya pesanan berbayar boleh direkod refund.' }, 400);
      }
      const reason = String(body?.reason ?? '').slice(0, 300);
      await db.batch([
        db.prepare("UPDATE orders SET status = 'refunded', cancel_reason = ?1, updated_at = ?2 WHERE id = ?3").bind(reason || null, now, id),
        db.prepare('INSERT INTO refunds (order_id, amount_sen, reason, created_at) VALUES (?1, ?2, ?3, ?4)').bind(id, order.total_sen, reason || null, now),
        db.prepare('INSERT INTO order_events (order_id, kind, detail, created_at) VALUES (?1, ?2, ?3, ?4)').bind(id, 'refunded', reason || 'Refund direkod — akses ditarik balik', now),
      ]);
      await audit(db, 'admin', 'order.refund', id, `${rm(order.total_sen)} — ${reason}`, ip);
      return c.json({ ok: true });
    }
    case 'extend_access': {
      const days = int(body?.days, 30);
      const newUntil = now + days * 86400_000;
      await db.batch([
        db.prepare('UPDATE orders SET download_access_until = MAX(COALESCE(download_access_until, 0), ?1), updated_at = ?2 WHERE id = ?3').bind(newUntil, now, id),
        db.prepare('UPDATE order_items SET download_until = MAX(download_until, ?1) WHERE order_id = ?2').bind(newUntil, id),
        db.prepare('INSERT INTO order_events (order_id, kind, detail, created_at) VALUES (?1, ?2, ?3, ?4)').bind(id, 'extended', `Akses dilanjutkan +${days} hari`, now),
      ]);
      await audit(db, 'admin', 'order.extend_access', id, `+${days}d`, ip);
      return c.json({ ok: true });
    }
    case 'reset_limits': {
      await db.batch([
        db.prepare('UPDATE order_items SET download_count_color = 0, download_count_ink = 0 WHERE order_id = ?1').bind(id),
        db.prepare('INSERT INTO order_events (order_id, kind, detail, created_at) VALUES (?1, ?2, ?3, ?4)').bind(id, 'limits_reset', 'Kuota muat turun dipulihkan', now),
      ]);
      await audit(db, 'admin', 'order.reset_limits', id, undefined, ip);
      return c.json({ ok: true });
    }
    case 'add_note': {
      const note = String(body?.note ?? '').trim().slice(0, 500);
      if (note.length < 2) return c.json({ error: 'Nota terlalu pendek.' }, 400);
      await orderEvent(db, id, 'merchant_note', note);
      await audit(db, 'admin', 'order.note', id, note.slice(0, 100), ip);
      return c.json({ ok: true });
    }
    default:
      return c.json({ error: 'Tindakan tidak dikenali.' }, 400);
  }
});

/* ------------------------------ admin: products ------------------------------ */

admin.get('/products', async (c) => {
  const db = c.env.DB;
  const { results: products } = await db.prepare('SELECT * FROM products ORDER BY sort DESC, id DESC').all<any>();
  const { results: assets } = await db
    .prepare("SELECT product_id, kind, r2_key, version FROM product_assets WHERE kind IN ('pdf_color','pdf_ink','cover') ORDER BY version DESC")
    .all<{ product_id: number; kind: string; r2_key: string; version: number }>();
  const byProduct = new Map<number, Map<string, { r2_key: string; version: number }>>();
  for (const a of assets) {
    const m = byProduct.get(a.product_id) ?? new Map();
    if (!m.has(a.kind)) m.set(a.kind, { r2_key: a.r2_key, version: a.version });
    byProduct.set(a.product_id, m);
  }
  return c.json({
    products: products.map((p) => {
      const m = byProduct.get(p.id) ?? new Map();
      return {
        slug: p.slug, title: p.title, subtitle: p.subtitle, description: p.description, age: p.age,
        pages: p.pages, priceSen: p.price_sen, comparePriceSen: p.compare_price_sen, year: p.year, theme: p.theme,
        color: p.color, featured: !!p.featured, published: !!p.published, demo: !!p.demo, sort: p.sort,
        cover: publicUrl(p.cover_r2_key),
        hasColorPdf: m.has('pdf_color'),
        hasInkPdf: m.has('pdf_ink'),
      };
    }),
  });
});

admin.post('/products', async (c) => {
  const db = c.env.DB;
  const ip = clientIp(c);
  const body: any = await c.req.json().catch(() => ({}));
  const title = String(body?.title ?? '').trim();
  if (title.length < 2) return c.json({ error: 'Tajuk diperlukan.' }, 400);
  const priceSen = Math.round(Number(body?.priceSen));
  if (!Number.isFinite(priceSen) || priceSen < 0 || priceSen > 10_000_000) return c.json({ error: 'Harga tidak sah.' }, 400);

  let slug = slugify(title);
  for (let i = 2; i < 20; i++) {
    const exists = await db.prepare('SELECT 1 FROM products WHERE slug = ?1').bind(slug).first();
    if (!exists) break;
    slug = `${slugify(title)}-${i}`;
  }
  const now = Date.now();
  await db
    .prepare(
      `INSERT INTO products (slug, title, subtitle, description, age, pages, price_sen, compare_price_sen, year, theme,
        color, featured, published, demo, sort, created_at, updated_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?16)`
    )
    .bind(
      slug, title, String(body?.subtitle ?? '').slice(0, 200), String(body?.description ?? '').slice(0, 20000),
      String(body?.age ?? '').slice(0, 40), int(body?.pages, 20), priceSen,
      body?.comparePriceSen ? Math.round(Number(body.comparePriceSen)) : null,
      String(body?.year ?? 'Tahun 1').slice(0, 40), String(body?.theme ?? 'Akademi Matematik').slice(0, 80),
      String(body?.color ?? 'purple'), body?.featured ? 1 : 0, 0, body?.demo === false ? 0 : 1, 0, now
    )
    .run();
  await audit(db, 'admin', 'product.create', slug, title, ip);
  return c.json({ ok: true, product: { slug } });
});

admin.patch('/products/:slug', async (c) => {
  const db = c.env.DB;
  const ip = clientIp(c);
  const slug = c.req.param('slug');
  const product = await db.prepare('SELECT id, published FROM products WHERE slug = ?1').bind(slug).first<{ id: number; published: number }>();
  if (!product) return c.json({ error: 'Produk tidak dijumpai.' }, 404);
  const body: any = await c.req.json().catch(() => ({}));

  // publishing guard: both PDF editions must exist
  if (body?.published === true && !product.published) {
    const color = await latestAsset(db, product.id, 'pdf_color');
    const ink = await latestAsset(db, product.id, 'pdf_ink');
    if (!color || !ink) {
      return c.json({ error: 'Produk tidak boleh diterbitkan — Edisi Warna Penuh & Edisi Jimat Dakwat PDF diperlukan.' }, 400);
    }
  }

  const sets: string[] = [];
  const binds: any[] = [];
  const push = (col: string, val: unknown) => {
    sets.push(`${col} = ?${binds.length + 1}`);
    binds.push(val);
  };
  if (body.title !== undefined) push('title', String(body.title).trim().slice(0, 120));
  if (body.subtitle !== undefined) push('subtitle', String(body.subtitle).slice(0, 200));
  if (body.description !== undefined) push('description', String(body.description).slice(0, 20000));
  if (body.age !== undefined) push('age', String(body.age).slice(0, 40));
  if (body.pages !== undefined) push('pages', int(body.pages, 20));
  if (body.priceSen !== undefined) {
    const priceSen = Math.round(Number(body.priceSen));
    if (!Number.isFinite(priceSen) || priceSen < 0 || priceSen > 10_000_000) return c.json({ error: 'Harga tidak sah.' }, 400);
    push('price_sen', priceSen);
  }
  if (body.comparePriceSen !== undefined) push('compare_price_sen', body.comparePriceSen ? Math.round(Number(body.comparePriceSen)) : null);
  if (body.year !== undefined) push('year', String(body.year).slice(0, 40));
  if (body.theme !== undefined) push('theme', String(body.theme).slice(0, 80));
  if (body.color !== undefined) push('color', String(body.color).slice(0, 20));
  if (body.featured !== undefined) push('featured', body.featured ? 1 : 0);
  if (body.published !== undefined) push('published', body.published ? 1 : 0);
  if (body.demo !== undefined) push('demo', body.demo ? 1 : 0);
  if (body.sort !== undefined) push('sort', int(body.sort, 0));
  if (sets.length === 0) return c.json({ error: 'Tiada perubahan.' }, 400);
  push('updated_at', Date.now());

  await db.prepare(`UPDATE products SET ${sets.join(', ')} WHERE id = ?${binds.length + 1}`).bind(...binds, product.id).run();
  await audit(db, 'admin', 'product.update', slug, Object.keys(body).join(','), ip);
  return c.json({ ok: true });
});

admin.post('/upload', async (c) => {
  const db = c.env.DB;
  const ip = clientIp(c);
  const form = await c.req.formData().catch(() => null);
  if (!form) return c.json({ error: 'Permintaan tidak sah.' }, 400);
  const kind = String(form.get('kind') ?? '');
  const entry = form.get('file');
  const file = entry as File | null;
  if (!file || typeof file === 'string' || !file.size) return c.json({ error: 'Fail tidak dijumpai.' }, 400);
  const fileBytes = await file.arrayBuffer();
  const isPdf = kind.startsWith('pdf-');
  if (isPdf) {
    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      return c.json({ error: 'Fail mesti PDF.' }, 400);
    }
    if (file.size > 40 * 1024 * 1024) return c.json({ error: 'PDF terlalu besar (maks 40MB).' }, 400);
  } else {
    if (!file.type.startsWith('image/')) return c.json({ error: 'Fail mesti imej.' }, 400);
    if (file.size > 8 * 1024 * 1024) return c.json({ error: 'Imej terlalu besar (maks 8MB).' }, 400);
  }

  const now = Date.now();
  if (kind === 'qr') {
    const key = `asset/qr`;
    await c.env.STORAGE.put(key, fileBytes, { httpMetadata: { contentType: file.type } });
    await setSetting(db, 'tngQr', key);
    await audit(db, 'admin', 'upload.qr', key, undefined, ip);
    return c.json({ ok: true, url: publicUrl(key) });
  }

  const slug = String(form.get('slug') ?? '');
  const product = await db.prepare('SELECT id FROM products WHERE slug = ?1').bind(slug).first<{ id: number }>();
  if (!product) return c.json({ error: 'Produk tidak dijumpai.' }, 404);

  if (kind === 'cover' || kind === 'preview') {
    let key: string;
    if (kind === 'cover') {
      key = `asset/${slug}/cover`;
    } else {
      const count = await db.prepare("SELECT COUNT(*) n FROM product_assets WHERE product_id = ?1 AND kind = 'preview'").bind(product.id).first<{ n: number }>();
      key = `asset/${slug}/preview-${(count?.n ?? 0) + 1}`;
    }
    await c.env.STORAGE.put(key, fileBytes, { httpMetadata: { contentType: file.type } });
    const existing = await db.prepare('SELECT id FROM product_assets WHERE product_id = ?1 AND kind = ?2 AND r2_key = ?3').bind(product.id, kind, key).first<{ id: number }>();
    if (existing) {
      await db.prepare('UPDATE product_assets SET created_at = ?1 WHERE id = ?2').bind(now, existing.id).run();
    } else {
      await db.prepare('INSERT INTO product_assets (product_id, kind, r2_key, version, size_bytes, content_type, created_at) VALUES (?1, ?2, ?3, 1, ?4, ?5, ?6)')
        .bind(product.id, kind, key, file.size, file.type, now)
        .run();
    }
    if (kind === 'cover') {
      await db.prepare('UPDATE products SET cover_r2_key = ?1, updated_at = ?2 WHERE id = ?3').bind(key, now, product.id).run();
    }
    await audit(db, 'admin', `upload.${kind}`, slug, key, ip);
    return c.json({ ok: true, key, url: publicUrl(key) });
  }

  if (kind === 'pdf-color' || kind === 'pdf-ink') {
    const assetKind = kind === 'pdf-color' ? 'pdf_color' : 'pdf_ink';
    const latest = await latestAsset(db, product.id, assetKind);
    const version = (latest?.version ?? 0) + 1;
    const key = `pdf/${slug}/${assetKind === 'pdf_color' ? 'color' : 'ink'}-v${version}`;
    await c.env.STORAGE.put(key, fileBytes, { httpMetadata: { contentType: 'application/pdf' } });
    await db.prepare('INSERT INTO product_assets (product_id, kind, r2_key, version, size_bytes, content_type, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)')
      .bind(product.id, assetKind, key, version, file.size, 'application/pdf', now)
      .run();
    await audit(db, 'admin', `upload.${assetKind}`, slug, `${key} (${file.size} bytes)`, ip);
    return c.json({ ok: true, key, version });
  }

  return c.json({ error: 'Jenis muat naik tidak dikenali.' }, 400);
});

/* ------------------------------ admin: customers / settings / reports ------------------------------ */

admin.get('/customers', async (c) => {
  const db = c.env.DB;
  const q = (c.req.query('q') ?? '').trim().slice(0, 40);
  const like = `%${q}%`;
  const { results } = await db
    .prepare(
      `SELECT cu.id, cu.name, cu.phone_last4, cu.email, cu.first_seen,
        (SELECT o.customer_phone FROM orders o WHERE o.customer_id = cu.id ORDER BY o.created_at DESC LIMIT 1) AS latest_phone,
        (SELECT COUNT(*) FROM orders o WHERE o.customer_id = cu.id) AS orders,
        (SELECT COALESCE(SUM(o.total_sen),0) FROM orders o WHERE o.customer_id = cu.id AND o.status IN ${PAID_SET}) AS total_spent,
        (SELECT MAX(o.created_at) FROM orders o WHERE o.customer_id = cu.id) AS last_order
       FROM customers cu
       WHERE (?1 = '' OR cu.name LIKE ?2 OR cu.email LIKE ?2 OR (?3 != '' AND cu.phone_last4 = ?3))
       ORDER BY last_order DESC LIMIT 50`
    )
    .bind(q, like, /^\d{4}$/.test(q) ? q : '')
    .all<any>();
  const customers = [];
  for (const cu of results) {
    const { results: cuOrders } = await db
      .prepare('SELECT id, status, total_sen, created_at FROM orders WHERE customer_id = ?1 ORDER BY created_at DESC LIMIT 5')
      .bind(cu.id)
      .all<any>();
    customers.push({
      id: cu.id, name: cu.name, phone: cu.latest_phone ?? '', email: cu.email ?? '',
      orders: cu.orders, totalSpentSen: cu.total_spent, lastOrderAt: new Date(cu.last_order).toISOString(),
      orderList: cuOrders.map((o: any) => ({ id: o.id, status: o.status, totalSen: o.total_sen, createdAt: new Date(o.created_at).toISOString() })),
    });
  }
  return c.json({ customers, hasMore: false });
});

admin.get('/settings', async (c) => {
  const settings = await getSettings(c.env.DB);
  return c.json({ settings: { ...settings, tngQr: publicUrl(settings.tngQr) } });
});

admin.patch('/settings', async (c) => {
  const db = c.env.DB;
  const ip = clientIp(c);
  const body: any = await c.req.json().catch(() => ({}));

  if (body.storeName !== undefined) {
    const v = String(body.storeName).trim().slice(0, 80);
    if (v.length < 2) return c.json({ error: 'Nama kedai tidak sah.' }, 400);
    await setSetting(db, 'storeName', v);
  }
  if (body.whatsapp !== undefined) {
    const v = String(body.whatsapp).replace(/[\s\-()+]/g, '');
    if (!/^\d{8,15}$/.test(v)) return c.json({ error: 'Nombor WhatsApp tidak sah (format antarabangsa tanpa +).' }, 400);
    await setSetting(db, 'whatsapp', v);
  }
  if (body.supportEmail !== undefined) {
    const v = String(body.supportEmail).trim().slice(0, 120);
    if (v && !isValidEmail(v)) return c.json({ error: 'Emel tidak sah.' }, 400);
    await setSetting(db, 'supportEmail', v);
  }
  if (body.tngName !== undefined) await setSetting(db, 'tngName', String(body.tngName).trim().slice(0, 80));
  if (body.tngLink !== undefined) {
    const v = String(body.tngLink).trim().slice(0, 300);
    if (v && !/^https:\/\//.test(v)) return c.json({ error: 'Pautan mesti bermula dengan https://' }, 400);
    await setSetting(db, 'tngLink', v);
  }
  if (body.orderExpiryHours !== undefined) await setSetting(db, 'orderExpiryHours', String(Math.min(168, Math.max(1, int(body.orderExpiryHours, 24)))));
  if (body.downloadDays !== undefined) await setSetting(db, 'downloadDays', String(Math.min(365, Math.max(1, int(body.downloadDays, 30)))));
  if (body.downloadLimit !== undefined) await setSetting(db, 'downloadLimit', String(Math.min(100, Math.max(1, int(body.downloadLimit, 10)))));
  if (body.banners !== undefined) {
    const banners = Array.isArray(body.banners) ? body.banners.map((b: any) => String(b).slice(0, 140)).filter(Boolean).slice(0, 5) : [];
    await setSetting(db, 'banners', JSON.stringify(banners));
  }
  if (body.maintenance !== undefined) await setSetting(db, 'maintenance', body.maintenance ? 'true' : 'false');
  if (body.policyPrivacy !== undefined) await setSetting(db, 'policyPrivacy', String(body.policyPrivacy).slice(0, 20000));
  if (body.policyPayment !== undefined) await setSetting(db, 'policyPayment', String(body.policyPayment).slice(0, 20000));

  await audit(db, 'admin', 'settings.update', undefined, Object.keys(body).join(','), ip);
  return c.json({ ok: true });
});

admin.get('/reports', async (c) => {
  const db = c.env.DB;
  const from = /^\d{4}-\d{2}-\d{2}$/.test(c.req.query('from') ?? '') ? c.req.query('from')! : new Date(Date.now() - 30 * 86400_000).toISOString().slice(0, 10);
  const to = /^\d{4}-\d{2}-\d{2}$/.test(c.req.query('to') ?? '') ? c.req.query('to')! : new Date().toISOString().slice(0, 10);
  const fromTs = Date.parse(`${from}T00:00:00+08:00`);
  const toTs = Date.parse(`${to}T00:00:00+08:00`) + 86400_000;
  if (!Number.isFinite(fromTs) || !Number.isFinite(toTs) || toTs <= fromTs) return c.json({ error: 'Julat tarikh tidak sah.' }, 400);

  const { results: paidOrders } = await db
    .prepare(`SELECT id, total_sen, paid_at, customer_id FROM orders WHERE status IN ${PAID_SET} AND paid_at >= ?1 AND paid_at < ?2`)
    .bind(fromTs, toTs)
    .all<{ id: string; total_sen: number; paid_at: number; customer_id: number | null }>();

  const grossSen = paidOrders.reduce((s, o) => s + o.total_sen, 0);
  const dailyMap = new Map<string, { orders: number; revenueSen: number }>();
  for (const o of paidOrders) {
    const d = mytDate(o.paid_at);
    const entry = dailyMap.get(d) ?? { orders: 0, revenueSen: 0 };
    entry.orders += 1;
    entry.revenueSen += o.total_sen;
    dailyMap.set(d, entry);
  }
  const daily: { date: string; orders: number; revenueSen: number }[] = [];
  for (let ts = fromTs; ts < toTs; ts += 86400_000) {
    const d = mytDate(ts);
    const entry = dailyMap.get(d) ?? { orders: 0, revenueSen: 0 };
    daily.push({ date: d, ...entry });
  }

  const refunds = await db.prepare('SELECT COALESCE(SUM(amount_sen),0) total FROM refunds WHERE created_at >= ?1 AND created_at < ?2').bind(fromTs, toTs).first<{ total: number }>();
  const downloads = await db.prepare('SELECT COUNT(*) n FROM download_logs WHERE created_at >= ?1 AND created_at < ?2').bind(fromTs, toTs).first<{ n: number }>();
  const newCustomers = await db.prepare('SELECT COUNT(*) n FROM customers WHERE first_seen >= ?1 AND first_seen < ?2').bind(fromTs, toTs).first<{ n: number }>();
  const returning = await db
    .prepare(`SELECT COUNT(*) n FROM (SELECT customer_id FROM orders WHERE status IN ${PAID_SET} AND paid_at >= ?1 AND paid_at < ?2 AND customer_id IS NOT NULL GROUP BY customer_id HAVING COUNT(*) >= 2)`)
    .bind(fromTs, toTs)
    .first<{ n: number }>();
  const byTheme = await db
    .prepare(`SELECT oi.theme theme, SUM(oi.qty) qty, SUM(oi.line_total_sen) rev FROM order_items oi JOIN orders o ON o.id = oi.order_id
      WHERE o.status IN ${PAID_SET} AND o.paid_at >= ?1 AND o.paid_at < ?2 GROUP BY oi.theme ORDER BY rev DESC LIMIT 10`)
    .bind(fromTs, toTs)
    .all<{ theme: string; qty: number; rev: number }>();
  const byYear = await db
    .prepare(`SELECT oi.year year, SUM(oi.qty) qty, SUM(oi.line_total_sen) rev FROM order_items oi JOIN orders o ON o.id = oi.order_id
      WHERE o.status IN ${PAID_SET} AND o.paid_at >= ?1 AND o.paid_at < ?2 GROUP BY oi.year ORDER BY rev DESC LIMIT 10`)
    .bind(fromTs, toTs)
    .all<{ year: string; qty: number; rev: number }>();
  const topProducts = await db
    .prepare(`SELECT oi.title, SUM(oi.qty) qty, SUM(oi.line_total_sen) rev FROM order_items oi JOIN orders o ON o.id = oi.order_id
      WHERE o.status IN ${PAID_SET} AND o.paid_at >= ?1 AND o.paid_at < ?2 GROUP BY oi.product_slug ORDER BY rev DESC LIMIT 10`)
    .bind(fromTs, toTs)
    .all<{ title: string; qty: number; rev: number }>();

  return c.json({
    summary: {
      grossSen,
      refundSen: refunds?.total ?? 0,
      netSen: grossSen - (refunds?.total ?? 0),
      orders: paidOrders.length,
      newCustomers: newCustomers?.n ?? 0,
      returningCustomers: returning?.n ?? 0,
      downloads: downloads?.n ?? 0,
    },
    daily,
    byTheme: byTheme.results.map((t) => ({ theme: t.theme, qty: t.qty, revenueSen: t.rev })),
    byYear: byYear.results.map((t) => ({ year: t.year, qty: t.qty, revenueSen: t.rev })),
    topProducts: topProducts.results.map((t) => ({ title: t.title, qty: t.qty, revenueSen: t.rev })),
  });
});

app.route('/api/admin', admin);

/* ============================================================================
 * Cron — scheduled maintenance
 * ========================================================================== */
async function runMaintenance(env: Env) {
  const db = env.DB;
  const now = Date.now();
  try {
    // 1) expire unpaid orders past their deadline
    const { results: expired } = await db
      .prepare("SELECT id FROM orders WHERE status = 'pending_payment' AND expires_at < ?1")
      .bind(now)
      .all<{ id: string }>();
    if (expired.length > 0) {
      await db.batch([
        db.prepare("UPDATE orders SET status = 'expired', updated_at = ?1 WHERE status = 'pending_payment' AND expires_at < ?1").bind(now),
        db.prepare("INSERT INTO order_events (order_id, kind, detail, created_at) SELECT id, 'expired', 'Tamtempoh automatik (cron)', ?1 FROM orders WHERE status = 'expired' AND updated_at = ?1").bind(now),
      ]);
      await notifyExpired(env, expired.map((o) => o.id));
      await audit(db, 'system', 'orders.expire', undefined, `${expired.length} expired`);
    }

    // 2) stale payment submissions → move to under_review so merchant sees them as action items
    const { results: stale } = await db
      .prepare("SELECT id FROM orders WHERE status = 'payment_submitted' AND updated_at < ?1")
      .bind(now - 24 * 3600_000)
      .all<{ id: string }>();
    if (stale.length > 0) {
      await db.prepare("UPDATE orders SET status = 'under_review', updated_at = ?1 WHERE status = 'payment_submitted' AND updated_at < ?2").bind(now, now - 24 * 3600_000).run();
      await notifyOrder(env, 'under_review', { id: `${stale.length} pesanan tertunggu semakan`, customerName: '-', totalSen: 0, status: 'under_review', itemCount: 0 });
    }

    // 3) clean expired sessions, checkout idempotency rows & old rate limits
    await db.batch([
      db.prepare('DELETE FROM sessions WHERE expires_at < ?1').bind(now),
      db.prepare('DELETE FROM checkout_idem WHERE created_at < ?1').bind(now - 48 * 3600_000),
    ]);
    await cleanupRateLimits(db);
  } catch (e: any) {
    console.error('maintenance error:', e);
    await notifyError(env, 'cron', e?.message ?? String(e));
  }
}

export default {
  fetch: app.fetch,
  async scheduled(_event: unknown, env: Env, _ctx: { waitUntil: (p: Promise<unknown>) => void }) {
    await runMaintenance(env);
  },
};

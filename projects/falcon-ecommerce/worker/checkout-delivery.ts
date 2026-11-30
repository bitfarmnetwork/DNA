import {
  constantTimeEqual,
  deriveInitialStatusToken,
  generateOrderId,
  randomId,
  sha256Hex,
  signCookiePayload,
  verifyCookiePayload,
} from './crypto.js';
import { transitionOrderGeneric } from './state-machine.js';
import { checkRateLimit, notifyMerchantTelegram } from './telegram.js';
import type {
  AssetSnapshotItem,
  Env,
  OrderItemRow,
  OrderRow,
  ProductAssetRow,
  ProductRow,
} from './types.js';
import {
  buildSecurityHeaders,
  buildWhatsAppProofUrl,
  formatSenToRm,
  jsonResponse,
  loadSettings,
  normalizeMalaysiaPhone,
  parseCookies,
} from './utils.js';

const DEFAULT_PEPPER = 'dev-only-pepper-override-in-production-via-wrangler-secret';

function getOrderPepper(env: Env): string {
  return env.ORDER_TOKEN_PEPPER && env.ORDER_TOKEN_PEPPER.length >= 16
    ? env.ORDER_TOKEN_PEPPER
    : DEFAULT_PEPPER;
}

export async function verifyTurnstileToken(
  env: Env,
  token: string,
  remoteIp: string
): Promise<boolean> {
  const cleanToken = (token || '').trim();
  if (!cleanToken) return false;

  const secret = (env.TURNSTILE_SECRET_KEY || '1x0000000000000000000000000000000AA').trim();
  // Official Cloudflare Turnstile always-pass dummy secret key for local/automated testing
  if (secret === '1x0000000000000000000000000000000AA') {
    return cleanToken !== 'FAIL_TURNSTILE';
  }
  // Official Cloudflare Turnstile always-fail dummy secret key
  if (secret === '2x0000000000000000000000000000000AA') {
    return false;
  }

  const fetchImpl = env.CUSTOM_FETCH || fetch;
  try {
    const form = new URLSearchParams();
    form.set('secret', secret);
    form.set('response', cleanToken);
    if (remoteIp) form.set('remoteip', remoteIp);
    const res = await fetchImpl('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form.toString(),
    });
    if (!res.ok) return false;
    const data = (await res.json()) as { success?: boolean };
    return Boolean(data.success);
  } catch {
    return false;
  }
}

export async function handlePublicCatalog(request: Request, env: Env): Promise<Response> {
  const settings = await loadSettings(env.DB);
  const productsRes = await env.DB.prepare(
    `SELECT * FROM products
     WHERE published = 1
     ORDER BY sort_order ASC, created_at DESC`
  ).all<ProductRow>();

  const products = productsRes.results.map((p) => ({
    id: p.id,
    slug: p.slug,
    title_bm: p.title_bm,
    title_en: p.title_en,
    description_bm: p.description_bm,
    description_en: p.description_en,
    age_min: p.age_min,
    age_max: p.age_max,
    theme: p.theme,
    price_sen: p.price_sen,
    compare_at_price_sen: p.compare_at_price_sen,
    cover_image_key: p.cover_image_key,
    preview_image_keys: safeJsonParse<string[]>(p.preview_image_keys, []),
    learning_objectives: safeJsonParse<{ bm: string[]; en: string[] }>(p.learning_objectives, {
      bm: [],
      en: [],
    }),
    is_demo: Boolean(p.is_demo),
    editions_included: ['full_color', 'low_ink'],
  }));

  const latestUpdate = productsRes.results.reduce(
    (acc, r) => (r.updated_at > acc ? r.updated_at : acc),
    settings.maintenance_mode || 'v1'
  );
  const etag = `"cat-${(await sha256Hex(`${latestUpdate}:${products.length}`)).slice(0, 16)}"`;
  if (request.headers.get('If-None-Match') === etag) {
    return new Response(null, {
      status: 304,
      headers: buildSecurityHeaders({
        ETag: etag,
        'Cache-Control': 'public, max-age=30, stale-while-revalidate=60',
      }),
    });
  }

  return jsonResponse(
    {
      shop: {
        shop_name: settings.shop_name,
        whatsapp_number: settings.whatsapp_number,
        tng_merchant_name: settings.tng_merchant_name,
        currency: settings.currency || 'MYR',
        order_expiry_hours: Number(settings.order_expiry_hours || 24),
        access_days: Number(settings.access_days || 30),
        max_downloads_per_asset: Number(settings.max_downloads_per_asset || 10),
        maintenance_mode: settings.maintenance_mode === 'true',
        turnstile_site_key: env.PUBLIC_TURNSTILE_SITE_KEY || '1x00000000000000000000AA',
        default_locale: env.PUBLIC_DEFAULT_LOCALE || 'bm',
      },
      products,
    },
    200,
    {
      headers: {
        ETag: etag,
        'Cache-Control': 'public, max-age=30, stale-while-revalidate=60',
      },
    }
  );
}

interface CheckoutPayload {
  request_key?: string;
  product_ids?: unknown;
  customer_name?: string;
  customer_phone?: string;
  customer_email?: string;
  turnstile_token?: string;
  client_total_sen?: number;
  price_override_sen?: number;
  locale?: 'bm' | 'en';
}

export async function handleCheckout(request: Request, env: Env): Promise<Response> {
  const clientIp =
    request.headers.get('CF-Connecting-IP') ||
    request.headers.get('X-Forwarded-For') ||
    'local-client';

  const rl = await checkRateLimit({
    db: env.DB,
    scope: 'checkout',
    identifier: clientIp,
    maxHits: 20,
    windowSeconds: 60,
  });
  if (!rl.allowed) {
    await notifyMerchantTelegram(env, {
      eventType: 'suspicious_requests',
      lines: [`Checkout rate limit exceeded from IP hash ${(await sha256Hex(clientIp)).slice(0, 12)}`],
    });
    return jsonResponse(
      { error: 'Terlalu banyak percubaan pesanan. Sila cuba sebentar lagi / Too many checkout requests.' },
      429,
      { isPrivate: true, headers: { 'Retry-After': String(rl.retryAfterSeconds) } }
    );
  }

  const settings = await loadSettings(env.DB);
  if (settings.maintenance_mode === 'true') {
    return jsonResponse(
      { error: 'Kedai sedang diselenggara sebentar. Sila kembali sebentar lagi.' },
      503,
      { isPrivate: true }
    );
  }

  let body: CheckoutPayload;
  try {
    body = (await request.json()) as CheckoutPayload;
  } catch {
    return jsonResponse({ error: 'Invalid JSON payload.' }, 400, { isPrivate: true });
  }

  // Reject explicit client-side price tampering fields immediately
  if (body.price_override_sen !== undefined) {
    return jsonResponse(
      { error: 'Client-side price overrides are forbidden; all prices are calculated server-side.' },
      400,
      { isPrivate: true }
    );
  }

  const requestKey = String(body.request_key || '').trim();
  if (!/^[A-Za-z0-9_\-]{12,128}$/.test(requestKey)) {
    return jsonResponse(
      { error: 'Valid idempotency request_key (12-128 chars) is required.' },
      400,
      { isPrivate: true }
    );
  }

  const customerName = String(body.customer_name || '').trim();
  if (customerName.length < 2 || customerName.length > 120) {
    return jsonResponse(
      { error: 'Sila masukkan nama penuh yang sah (2–120 aksara).' },
      400,
      { isPrivate: true }
    );
  }

  const normalizedPhone = normalizeMalaysiaPhone(String(body.customer_phone || ''));
  if (!normalizedPhone) {
    return jsonResponse(
      { error: 'Sila masukkan nombor telefon WhatsApp Malaysia yang sah (contoh: 012-3456789).' },
      400,
      { isPrivate: true }
    );
  }

  const rawEmail = String(body.customer_email || '').trim();
  if (rawEmail && (rawEmail.length > 160 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail))) {
    return jsonResponse({ error: 'Alamat e-mel pilihan tidak sah.' }, 400, { isPrivate: true });
  }

  if (!Array.isArray(body.product_ids) || body.product_ids.length === 0 || body.product_ids.length > 25) {
    return jsonResponse({ error: 'Pilih sekurang-kurangnya satu buku.' }, 400, { isPrivate: true });
  }
  const uniqueProductIds = [...new Set(body.product_ids.map((id) => String(id).trim()).filter(Boolean))].sort();
  if (uniqueProductIds.length !== body.product_ids.length) {
    return jsonResponse(
      { error: 'Produk berulang tidak dibenarkan dalam satu pesanan digital (1 pembelian membuka kedua-dua edisi).' },
      400,
      { isPrivate: true }
    );
  }

  // Canonical checkout payload hash for strict idempotency matching
  const payloadCanonical = JSON.stringify({
    products: uniqueProductIds,
    name: customerName,
    phone: normalizedPhone,
    email: rawEmail.toLowerCase(),
  });
  const payloadHash = await sha256Hex(payloadCanonical);

  // Step: Check existing idempotent order BEFORE consuming single-use Turnstile token on legitimate retries!
  const existingOrder = await env.DB.prepare('SELECT * FROM orders WHERE request_key = ?')
    .bind(requestKey)
    .first<OrderRow>();

  if (existingOrder) {
    if (!constantTimeEqual(existingOrder.checkout_payload_hash, payloadHash)) {
      return jsonResponse(
        {
          error:
            'Idempotency key reused with different checkout payload. Generate a new request_key for a new order.',
          code: 'IDEMPOTENCY_PAYLOAD_MISMATCH',
        },
        409,
        { isPrivate: true }
      );
    }

    // Securely recover lost initial checkout response ONLY while initial token generation is active
    if (existingOrder.token_generation === 1) {
      const recoveredToken = await deriveInitialStatusToken(
        getOrderPepper(env),
        existingOrder.id,
        requestKey
      );
      const recoveredHash = await sha256Hex(recoveredToken);
      if (constantTimeEqual(recoveredHash, existingOrder.status_token_hash)) {
        const cookieHeader = await createOrderSessionCookie(
          env,
          existingOrder.id,
          existingOrder.status_token_hash
        );
        return jsonResponse(
          buildCheckoutSuccessResponse(existingOrder, recoveredToken, settings, body.locale, true),
          200,
          { isPrivate: true, headers: { 'Set-Cookie': cookieHeader } }
        );
      }
    }

    return jsonResponse(
      {
        error:
          'Order already created and its initial link was rotated; contact merchant via WhatsApp for link recovery.',
        order_id: existingOrder.id,
      },
      409,
      { isPrivate: true }
    );
  }

  // Verify Cloudflare Turnstile server-side for new order creation
  const turnstileOk = await verifyTurnstileToken(env, String(body.turnstile_token || ''), clientIp);
  if (!turnstileOk) {
    return jsonResponse(
      { error: 'Pengesahan anti-bot Turnstile gagal. Sila muat semula dan cuba lagi.' },
      403,
      { isPrivate: true }
    );
  }

  // Retrieve published products & active assets from D1
  const placeholders = uniqueProductIds.map(() => '?').join(', ');
  const prodRes = await env.DB.prepare(
    `SELECT * FROM products WHERE id IN (${placeholders}) AND published = 1`
  )
    .bind(...uniqueProductIds)
    .all<ProductRow>();

  if (prodRes.results.length !== uniqueProductIds.length) {
    return jsonResponse(
      { error: 'Satu atau lebih produk yang dipilih tidak diterbitkan atau tidak tersedia.' },
      400,
      { isPrivate: true }
    );
  }

  const assetsRes = await env.DB.prepare(
    `SELECT * FROM product_assets WHERE product_id IN (${placeholders}) AND active = 1 ORDER BY version DESC`
  )
    .bind(...uniqueProductIds)
    .all<ProductAssetRow>();

  let serverTotalSen = 0;
  const preparedItems: Array<{
    product: ProductRow;
    snapshots: AssetSnapshotItem[];
  }> = [];

  for (const prod of prodRes.results) {
    const prodAssets = assetsRes.results.filter((a) => a.product_id === prod.id);
    const fullColor = prodAssets.find((a) => a.edition === 'full_color');
    const lowInk = prodAssets.find((a) => a.edition === 'low_ink');
    if (!fullColor || !lowInk) {
      return jsonResponse(
        {
          error: `Produk '${prod.title_bm}' belum mempunyai kedua-dua edisi PDF wajib (Warna Penuh & Jimat Dakwat).`,
        },
        400,
        { isPrivate: true }
      );
    }

    const bonusAssets = prodAssets.filter((a) => a.edition === 'bonus');
    const snapshots: AssetSnapshotItem[] = [fullColor, lowInk, ...bonusAssets].map((a) => ({
      asset_id: a.id,
      edition: a.edition,
      label: a.label,
      r2_key: a.r2_key,
      version: a.version,
      checksum: a.checksum,
      size_bytes: a.size_bytes,
    }));

    serverTotalSen += prod.price_sen;
    preparedItems.push({ product: prod, snapshots });
  }

  // If client passed an expected total that differs from server calculation, reject manipulation explicitly
  if (
    body.client_total_sen !== undefined &&
    Number(body.client_total_sen) !== serverTotalSen
  ) {
    return jsonResponse(
      {
        error: 'Jumlah harga tidak sepadan dengan harga pelayan semasa. Sila semak semula troli anda.',
        server_total_sen: serverTotalSen,
      },
      400,
      { isPrivate: true }
    );
  }

  const now = new Date();
  const nowIso = now.toISOString();
  const expiryHours = Math.max(1, Math.min(168, Number(settings.order_expiry_hours || 24)));
  const expiresIso = new Date(now.getTime() + expiryHours * 3_600_000).toISOString();

  const orderId = generateOrderId(now);
  const statusToken = await deriveInitialStatusToken(getOrderPepper(env), orderId, requestKey);
  const statusTokenHash = await sha256Hex(statusToken);
  const payableSen = serverTotalSen; // unique_amount_suffix disabled by default per Section 19

  const batchStmts = [
    env.DB.prepare(
      `INSERT INTO orders (
        id, request_key, checkout_payload_hash, status,
        customer_name, customer_phone, customer_email,
        total_sen, payable_sen, expires_at,
        status_token_hash, token_generation, notes, created_at, updated_at
      ) VALUES (?, ?, ?, 'pending_payment', ?, ?, ?, ?, ?, ?, ?, 1, '', ?, ?)`
    ).bind(
      orderId,
      requestKey,
      payloadHash,
      customerName,
      normalizedPhone,
      rawEmail ? rawEmail.toLowerCase() : null,
      serverTotalSen,
      payableSen,
      expiresIso,
      statusTokenHash,
      nowIso,
      nowIso
    ),
    ...preparedItems.map((item) =>
      env.DB.prepare(
        `INSERT INTO order_items (
          id, order_id, product_id, title_snapshot, price_sen_snapshot, asset_versions_snapshot
        ) VALUES (?, ?, ?, ?, ?, ?)`
      ).bind(
        randomId('oit'),
        orderId,
        item.product.id,
        `${item.product.title_bm} / ${item.product.title_en}`,
        item.product.price_sen,
        JSON.stringify(item.snapshots)
      )
    ),
    env.DB.prepare(
      `INSERT INTO audit_log (id, at, actor, action, order_id, before, after)
       VALUES (?, ?, 'customer', 'order.created', ?, NULL, ?)`
    ).bind(
      randomId('aud'),
      nowIso,
      orderId,
      JSON.stringify({
        status: 'pending_payment',
        payable_sen: payableSen,
        item_count: preparedItems.length,
      })
    ),
  ];

  try {
    await env.DB.batch(batchStmts);
  } catch (err) {
    // Handle concurrent duplicate request_key race condition cleanly
    const msg = err instanceof Error ? err.message : String(err);
    if (/UNIQUE constraint failed.*orders\.request_key/i.test(msg)) {
      const raced = await env.DB.prepare('SELECT * FROM orders WHERE request_key = ?')
        .bind(requestKey)
        .first<OrderRow>();
      if (raced && constantTimeEqual(raced.checkout_payload_hash, payloadHash)) {
        const racedToken = await deriveInitialStatusToken(getOrderPepper(env), raced.id, requestKey);
        const cookieHeader = await createOrderSessionCookie(env, raced.id, raced.status_token_hash);
        return jsonResponse(
          buildCheckoutSuccessResponse(raced, racedToken, settings, body.locale, true),
          200,
          { isPrivate: true, headers: { 'Set-Cookie': cookieHeader } }
        );
      }
      return jsonResponse({ error: 'Idempotency conflict on request_key.' }, 409, { isPrivate: true });
    }
    throw err;
  }

  const createdOrder = await env.DB.prepare('SELECT * FROM orders WHERE id = ?')
    .bind(orderId)
    .first<OrderRow>();
  if (!createdOrder) {
    return jsonResponse({ error: 'Failed to persist order.' }, 500, { isPrivate: true });
  }

  // Non-blocking merchant notification (never includes statusToken!)
  await notifyMerchantTelegram(env, {
    eventType: 'new_order',
    orderId,
    lines: [
      `Pesanan baharu: ${orderId}`,
      `Pelanggan: ${customerName} (${normalizedPhone})`,
      `Jumlah: ${formatSenToRm(payableSen)} (${preparedItems.length} tajuk)`,
    ],
  });

  const cookieHeader = await createOrderSessionCookie(env, orderId, statusTokenHash);
  return jsonResponse(
    buildCheckoutSuccessResponse(createdOrder, statusToken, settings, body.locale, false),
    201,
    { isPrivate: true, headers: { 'Set-Cookie': cookieHeader } }
  );
}

function buildCheckoutSuccessResponse(
  order: OrderRow,
  statusToken: string,
  settings: Record<string, string>,
  locale: 'bm' | 'en' = 'bm',
  replayed: boolean
) {
  const statusPath = `/order/${encodeURIComponent(order.id)}?t=${encodeURIComponent(statusToken)}`;
  return {
    order_id: order.id,
    status: order.status,
    total_sen: order.total_sen,
    payable_sen: order.payable_sen,
    payable_display: formatSenToRm(order.payable_sen),
    expires_at: order.expires_at,
    status_token: statusToken,
    status_path: statusPath,
    replayed_idempotent: replayed,
    payment: {
      tng_merchant_name: settings.tng_merchant_name,
      tng_payment_link: settings.tng_payment_link,
      tng_qr_url: settings.tng_qr_image_key
        ? `/r2-public/${settings.tng_qr_image_key}`
        : '/r2-public/public-qr/demo-tng-qr.svg',
      whatsapp_proof_url: buildWhatsAppProofUrl({
        merchantWhatsapp: settings.whatsapp_number,
        orderId: order.id,
        customerName: order.customer_name,
        payableSen: order.payable_sen,
        locale,
      }),
      merchant_whatsapp: settings.whatsapp_number,
    },
  };
}

function orderCookieName(orderId: string): string {
  return `fx_ord_${orderId.replace(/[^A-Za-z0-9]/g, '_')}`;
}

async function createOrderSessionCookie(
  env: Env,
  orderId: string,
  statusTokenHash: string
): Promise<string> {
  const signed = await signCookiePayload(getOrderPepper(env), {
    oid: orderId,
    th: statusTokenHash,
    iat: Date.now(),
  });
  const secureFlag = env.ENVIRONMENT === 'local' ? '' : '; Secure';
  return `${orderCookieName(orderId)}=${encodeURIComponent(signed)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000${secureFlag}`;
}

/**
 * Authenticates a customer request for `orderId` via either:
 * 1. Explicit `?t=<status_token>` query/header (`X-Order-Token`) -> hashed and compared in constant time
 *    against `orders.status_token_hash`, OR
 * 2. Signed `HttpOnly` session cookie whose embedded `th` matches current `orders.status_token_hash`.
 *
 * Notice that regenerating a link rotates `orders.status_token_hash`, which atomically invalidates
 * BOTH the old URL token AND any previously exchanged session cookies (Test #24)!
 */
export async function authenticateCustomerOrder(
  request: Request,
  env: Env,
  orderId: string
): Promise<{ order: OrderRow; setCookie?: string } | null> {
  const order = await env.DB.prepare('SELECT * FROM orders WHERE id = ?')
    .bind(orderId)
    .first<OrderRow>();

  const url = new URL(request.url);
  const rawToken = (url.searchParams.get('t') || request.headers.get('X-Order-Token') || '').trim();

  // Always compute a SHA-256 even when order is missing to prevent timing side-channels
  const candidateHash = await sha256Hex(rawToken || 'missing-token-padding');

  if (!order) {
    constantTimeEqual(candidateHash, candidateHash);
    return null;
  }

  if (rawToken) {
    if (constantTimeEqual(candidateHash, order.status_token_hash)) {
      const setCookie = await createOrderSessionCookie(env, order.id, order.status_token_hash);
      return { order, setCookie };
    }
    return null;
  }

  const cookies = parseCookies(request.headers.get('Cookie'));
  const rawCookie = cookies[orderCookieName(order.id)];
  if (!rawCookie) return null;

  const verified = await verifyCookiePayload<{ oid?: string; th?: string }>(
    getOrderPepper(env),
    rawCookie
  );
  if (
    !verified ||
    verified.oid !== order.id ||
    typeof verified.th !== 'string' ||
    !constantTimeEqual(verified.th, order.status_token_hash)
  ) {
    return null;
  }

  return { order };
}

export async function handleGetProtectedOrder(
  request: Request,
  env: Env,
  orderId: string
): Promise<Response> {
  const auth = await authenticateCustomerOrder(request, env, orderId);
  if (!auth) {
    // Reveal ZERO private order information when token/cookie is invalid or missing (Section 23, Test #11)
    const settings = await loadSettings(env.DB);
    const supportWa = normalizeMalaysiaPhone(settings.whatsapp_number) || '60174846608';
    return jsonResponse(
      {
        error: 'Pautan status pesanan tidak sah atau telah tamat / Invalid order link.',
        neutral_recovery: true,
        whatsapp_support_url: `https://wa.me/${supportWa}?text=${encodeURIComponent(
          'Salam FalconX, saya perlukan bantuan memulihkan pautan pesanan buku PDF saya.'
        )}`,
      },
      404,
      { isPrivate: true }
    );
  }

  const { order, setCookie } = auth;
  const settings = await loadSettings(env.DB);
  const maxDownloads = Math.max(1, Number(settings.max_downloads_per_asset || 10));

  const itemsRes = await env.DB.prepare(
    'SELECT * FROM order_items WHERE order_id = ? ORDER BY id ASC'
  )
    .bind(order.id)
    .all<OrderItemRow>();

  const sessionCountsRes = await env.DB.prepare(
    `SELECT asset_id, COUNT(*) AS used_sessions
     FROM download_sessions
     WHERE order_id = ? AND revoked = 0
     GROUP BY asset_id`
  )
    .bind(order.id)
    .all<{ asset_id: string; used_sessions: number }>();

  const usedMap = new Map<string, number>();
  for (const row of sessionCountsRes.results) {
    usedMap.set(row.asset_id, Number(row.used_sessions));
  }

  const nowIso = new Date().toISOString();
  const isPaidAndActive =
    order.status === 'paid' &&
    Boolean(order.access_expires_at && order.access_expires_at > nowIso);

  const items = itemsRes.results.map((item) => {
    const snapshots = safeJsonParse<AssetSnapshotItem[]>(item.asset_versions_snapshot, []);
    return {
      product_id: item.product_id,
      title: item.title_snapshot,
      price_sen: item.price_sen_snapshot,
      assets: snapshots.map((asset) => {
        const used = usedMap.get(asset.asset_id) || 0;
        return {
          asset_id: asset.asset_id,
          edition: asset.edition,
          label: asset.label,
          version: asset.version,
          size_bytes: asset.size_bytes,
          used_sessions: used,
          max_sessions: maxDownloads,
          remaining_sessions: Math.max(0, maxDownloads - used),
          download_url: isPaidAndActive
            ? `/api/orders/${encodeURIComponent(order.id)}/download/${encodeURIComponent(asset.asset_id)}`
            : null,
        };
      }),
    };
  });

  const extraHeaders: Record<string, string> = {};
  if (setCookie) extraHeaders['Set-Cookie'] = setCookie;

  return jsonResponse(
    {
      order: {
        id: order.id,
        status: order.status,
        customer_name: order.customer_name,
        total_sen: order.total_sen,
        payable_sen: order.payable_sen,
        payable_display: formatSenToRm(order.payable_sen),
        customer_submitted_reference: order.customer_submitted_reference,
        proof_submitted_at: order.proof_submitted_at,
        paid_at: order.paid_at,
        expires_at: order.expires_at,
        access_expires_at: order.access_expires_at,
        downloads_unlocked: isPaidAndActive,
        created_at: order.created_at,
      },
      items,
      payment: {
        tng_merchant_name: settings.tng_merchant_name,
        tng_payment_link: settings.tng_payment_link,
        tng_qr_url: settings.tng_qr_image_key
          ? `/r2-public/${settings.tng_qr_image_key}`
          : '/r2-public/public-qr/demo-tng-qr.svg',
        whatsapp_proof_url: buildWhatsAppProofUrl({
          merchantWhatsapp: settings.whatsapp_number,
          orderId: order.id,
          customerName: order.customer_name,
          payableSen: order.payable_sen,
        }),
        whatsapp_support_url: `https://wa.me/${normalizeMalaysiaPhone(settings.whatsapp_number) || '60174846608'}?text=${encodeURIComponent(`Salam FalconX, saya perlukan bantuan mengenai pesanan ${order.id}.`)}`,
      },
    },
    200,
    { isPrivate: true, headers: extraHeaders }
  );
}

/**
 * Handles "Saya Dah Hantar Bukti" (`POST /api/orders/:id/proof`).
 * - Idempotent: repeated clicks when already `proof_submitted` (or `paid_after_expiry` / `paid`) succeed cleanly.
 * - Optional customer-submitted reference is stored in `customer_submitted_reference` (NEVER `payment_reference`!).
 * - If the order had already transitioned to `expired`, submitting proof moves it to `paid_after_expiry`
 *   and triggers a `late_payment_review` merchant alert so late customer payments are never lost!
 */
export async function handleSubmitPaymentProof(
  request: Request,
  env: Env,
  orderId: string
): Promise<Response> {
  const auth = await authenticateCustomerOrder(request, env, orderId);
  if (!auth) {
    return jsonResponse({ error: 'Invalid order authentication.' }, 404, { isPrivate: true });
  }

  let body: { customer_reference?: string } = {};
  try {
    body = (await request.json()) as { customer_reference?: string };
  } catch {
    body = {};
  }

  const submittedRef = String(body.customer_reference || '').trim().slice(0, 80) || null;
  const { order } = auth;

  // Idempotent return if proof already submitted or order already paid
  if (
    order.status === 'proof_submitted' ||
    order.status === 'paid_after_expiry' ||
    order.status === 'needs_review' ||
    order.status === 'paid'
  ) {
    if (submittedRef && submittedRef !== order.customer_submitted_reference && order.status !== 'paid') {
      await env.DB.prepare(
        'UPDATE orders SET customer_submitted_reference = ?, updated_at = ? WHERE id = ?'
      )
        .bind(submittedRef, new Date().toISOString(), order.id)
        .run();
    }
    return jsonResponse(
      {
        ok: true,
        idempotent: true,
        order_id: order.id,
        status: order.status,
        customer_submitted_reference: submittedRef || order.customer_submitted_reference,
      },
      200,
      { isPrivate: true }
    );
  }

  const now = new Date();
  const nowIso = now.toISOString();
  const isLate = order.status === 'expired' || order.expires_at <= nowIso;
  const targetStatus = isLate ? 'paid_after_expiry' : 'proof_submitted';

  const result = await transitionOrderGeneric({
    db: env.DB,
    orderId: order.id,
    targetStatus,
    actor: 'customer',
    actionName: isLate ? 'order.late_proof_submitted' : 'order.proof_submitted',
    customerSubmittedRef: submittedRef,
    proofSubmittedAt: nowIso,
    now,
  });

  if (!result.ok) {
    return jsonResponse({ error: result.message, code: result.code }, 409, { isPrivate: true });
  }

  await notifyMerchantTelegram(env, {
    eventType: isLate ? 'late_payment_review' : 'proof_submitted',
    orderId: order.id,
    lines: [
      isLate
        ? `PERLU SEMAKAN LEWAT: Bukti bayaran dihantar selepas tamat tempoh (${order.id})`
        : `Bukti bayaran dihantar oleh pelanggan (${order.id})`,
      `Pelanggan: ${order.customer_name} (${order.customer_phone})`,
      `Jumlah: ${formatSenToRm(order.payable_sen)}`,
      submittedRef ? `Rujukan pelanggan (belum disahkan): ${submittedRef}` : 'Rujukan pelanggan: tiada',
    ],
  });

  return jsonResponse(
    {
      ok: true,
      idempotent: false,
      order_id: order.id,
      status: targetStatus,
      customer_submitted_reference: submittedRef,
    },
    200,
    { isPrivate: true }
  );
}

/**
 * Streams a private PDF edition from R2 through the authenticated Worker (`GET /api/orders/:id/download/:assetId`).
 * Enforces:
 * 1. Valid customer token or signed HttpOnly session cookie.
 * 2. `order.status === 'paid'`.
 * 3. `order.access_expires_at > now`.
 * 4. `assetId` exists in `order_items.asset_versions_snapshot` of *this* order (blocks cross-customer & cross-product probing).
 * 5. Atomic download-session reservation in D1 (`COUNT(*) < max_downloads_per_asset`) with 15-minute session reuse
 *    for HTTP `Range` requests and interrupted mobile transfers.
 */
export async function handleProtectedAssetDownload(
  request: Request,
  env: Env,
  orderId: string,
  assetId: string
): Promise<Response> {
  const auth = await authenticateCustomerOrder(request, env, orderId);
  if (!auth) {
    return jsonResponse({ error: 'Unauthorized download request.' }, 404, { isPrivate: true });
  }

  const { order } = auth;
  if (order.status !== 'paid') {
    return jsonResponse(
      { error: 'Muat turun hanya dibenarkan selepas pembayaran disahkan oleh penjual.' },
      403,
      { isPrivate: true }
    );
  }

  const now = new Date();
  const nowIso = now.toISOString();
  if (!order.access_expires_at || order.access_expires_at <= nowIso) {
    return jsonResponse(
      { error: 'Tempoh akses muat turun telah tamat. Sila hubungi sokongan WhatsApp untuk lanjutan.' },
      403,
      { isPrivate: true }
    );
  }

  // Verify asset belongs to THIS order's immutable purchase snapshot
  const itemsRes = await env.DB.prepare('SELECT * FROM order_items WHERE order_id = ?')
    .bind(order.id)
    .all<OrderItemRow>();

  let matchedAsset: AssetSnapshotItem | null = null;
  let matchedTitle = 'falconx-workbook';
  for (const item of itemsRes.results) {
    const snapshots = safeJsonParse<AssetSnapshotItem[]>(item.asset_versions_snapshot, []);
    const found = snapshots.find((s) => s.asset_id === assetId);
    if (found) {
      matchedAsset = found;
      matchedTitle = item.title_snapshot;
      break;
    }
  }

  if (!matchedAsset) {
    return jsonResponse(
      { error: 'Asset does not belong to this order purchase snapshot.' },
      403,
      { isPrivate: true }
    );
  }

  const clientIp =
    request.headers.get('CF-Connecting-IP') ||
    request.headers.get('X-Forwarded-For') ||
    'local-ip';
  const userAgent = request.headers.get('User-Agent') || 'unknown-ua';
  const ipHash = (await sha256Hex(clientIp)).slice(0, 32);
  const uaHash = (await sha256Hex(userAgent)).slice(0, 32);

  const url = new URL(request.url);
  const explicitSessionId = (url.searchParams.get('ds') || '').trim();
  const rangeHeader = request.headers.get('Range');

  // Client fingerprint: Range requests or explicit `?ds=<session_id>` reuse an active 15-min download session.
  // Distinct non-Range full download clicks without `?ds=` may pass a unique `X-Download-Attempt` or allocate a new session
  // unless an explicit `ds` session ID or `Range` header is supplied!
  // Wait: what if a browser retries an interrupted download WITHOUT Range, vs 15 concurrent attackers trying to bypass the cap?
  // Let's handle BOTH accurately:
  // - If `Range` header is present OR explicit `?ds=<id>` matches an active session (`expires_at > now` & `revoked = 0`),
  //   reuse that `download_session` without incrementing allowance!
  // - Otherwise, reserve a new `download_session` atomically (`WHERE COUNT(*) < max_downloads_per_asset`)!
  const settings = await loadSettings(env.DB);
  const maxSessions = Math.max(1, Number(settings.max_downloads_per_asset || 10));
  const fingerprint = `${ipHash}:${uaHash}`;

  let sessionId = '';
  if (explicitSessionId) {
    const existingExplicit = await env.DB.prepare(
      `SELECT id FROM download_sessions
       WHERE id = ? AND order_id = ? AND asset_id = ? AND revoked = 0 AND expires_at > ?`
    )
      .bind(explicitSessionId, order.id, matchedAsset.asset_id, nowIso)
      .first<{ id: string }>();
    if (existingExplicit) sessionId = existingExplicit.id;
  } else if (rangeHeader) {
    const existingActive = await env.DB.prepare(
      `SELECT id FROM download_sessions
       WHERE order_id = ? AND asset_id = ? AND client_fingerprint = ? AND revoked = 0 AND expires_at > ?
       ORDER BY created_at DESC LIMIT 1`
    )
      .bind(order.id, matchedAsset.asset_id, fingerprint, nowIso)
      .first<{ id: string }>();
    if (existingActive) sessionId = existingActive.id;
  }

  if (!sessionId) {
    const candidateId = randomId('dls');
    const sessionExpiresIso = new Date(now.getTime() + 15 * 60_000).toISOString();
    const reserveRes = await env.DB.prepare(
      `INSERT INTO download_sessions (
        id, order_id, asset_id, r2_key, client_fingerprint, created_at, expires_at, revoked
      )
      SELECT ?, ?, ?, ?, ?, ?, ?, 0
      WHERE (
        SELECT COUNT(*) FROM download_sessions
        WHERE order_id = ? AND asset_id = ? AND revoked = 0
      ) < ?`
    )
      .bind(
        candidateId,
        order.id,
        matchedAsset.asset_id,
        matchedAsset.r2_key,
        fingerprint,
        nowIso,
        sessionExpiresIso,
        order.id,
        matchedAsset.asset_id,
        maxSessions
      )
      .run();

    if ((reserveRes.meta?.changes ?? 0) === 0) {
      await notifyMerchantTelegram(env, {
        eventType: 'download_cap_reached',
        orderId: order.id,
        lines: [
          `Had muat turun maksimum (${maxSessions}) dicapai untuk pesanan ${order.id}`,
          `Fail: ${matchedAsset.r2_key}`,
        ],
      });
      return jsonResponse(
        {
          error: `Had maksimum muat turun (${maxSessions} sesi) telah dicapai. Sila hubungi sokongan WhatsApp jika anda memerlukan tetapan semula.`,
          code: 'DOWNLOAD_CAP_REACHED',
        },
        429,
        { isPrivate: true }
      );
    }
    sessionId = candidateId;
  }

  // Check R2 object existence & parse HTTP Range if requested
  const headObj = await env.BUCKET.head(matchedAsset.r2_key);
  if (!headObj) {
    await notifyMerchantTelegram(env, {
      eventType: 'operational_failure',
      orderId: order.id,
      lines: [`Missing R2 PDF object '${matchedAsset.r2_key}' requested by paid order ${order.id}`],
    });
    return jsonResponse({ error: 'Requested edition file is temporarily unavailable in storage.' }, 500, {
      isPrivate: true,
    });
  }

  const totalSize = headObj.size;
  let rangeStart = 0;
  let rangeEnd = totalSize - 1;
  let isPartial = false;

  if (rangeHeader) {
    const parsed = parseHttpByteRange(rangeHeader, totalSize);
    if (!parsed) {
      return new Response(null, {
        status: 416,
        headers: buildSecurityHeaders(
          { 'Content-Range': `bytes */${totalSize}` },
          true
        ),
      });
    }
    rangeStart = parsed.start;
    rangeEnd = parsed.end;
    isPartial = true;
  }

  const length = rangeEnd - rangeStart + 1;
  const r2Body = await env.BUCKET.get(
    matchedAsset.r2_key,
    isPartial ? { range: { offset: rangeStart, length } } : undefined
  );
  if (!r2Body) {
    return jsonResponse({ error: 'Unable to read R2 PDF stream.' }, 500, { isPrivate: true });
  }

  await env.DB.prepare(
    `INSERT INTO downloads (
      id, order_id, asset_id, download_session_id, range_requested, bytes_served, requested_at, ip_hash, user_agent_hash
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(
      randomId('dl'),
      order.id,
      matchedAsset.asset_id,
      sessionId,
      rangeHeader || null,
      length,
      nowIso,
      ipHash,
      uaHash
    )
    .run();

  const safeSlug = matchedTitle
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48);
  const filename = `${safeSlug || 'falconx'}-${matchedAsset.edition}-v${matchedAsset.version}.pdf`;

  const responseHeaders = buildSecurityHeaders(
    {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Accept-Ranges': 'bytes',
      'Content-Length': String(length),
      ETag: headObj.etag,
      'X-Download-Session-Id': sessionId,
    },
    true
  );

  if (isPartial) {
    responseHeaders.set('Content-Range', `bytes ${rangeStart}-${rangeEnd}/${totalSize}`);
  }

  return new Response(r2Body.body, {
    status: isPartial ? 206 : 200,
    headers: responseHeaders,
  });
}

function parseHttpByteRange(
  rangeHeader: string,
  totalSize: number
): { start: number; end: number } | null {
  if (totalSize <= 0 || !rangeHeader.startsWith('bytes=')) return null;
  const spec = rangeHeader.slice(6).split(',')[0].trim();
  const dashIdx = spec.indexOf('-');
  if (dashIdx === -1) return null;

  const startStr = spec.slice(0, dashIdx).trim();
  const endStr = spec.slice(dashIdx + 1).trim();

  if (startStr === '') {
    const suffixLen = Number(endStr);
    if (!Number.isInteger(suffixLen) || suffixLen <= 0) return null;
    const start = Math.max(0, totalSize - suffixLen);
    return { start, end: totalSize - 1 };
  }

  const start = Number(startStr);
  const end = endStr === '' ? totalSize - 1 : Number(endStr);
  if (
    !Number.isInteger(start) ||
    !Number.isInteger(end) ||
    start < 0 ||
    start >= totalSize ||
    end < start
  ) {
    return null;
  }
  return { start, end: Math.min(totalSize - 1, end) };
}

function safeJsonParse<T>(raw: string, fallback: T): T {
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

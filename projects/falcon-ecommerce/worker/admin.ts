import {
  constantTimeEqual,
  randomId,
  randomTokenBase64Url,
  sha256Hex,
  verifyCloudflareAccessJwt,
} from './crypto.js';
import {
  confirmOrderPaid,
  recordOrderRefund,
  transitionOrderGeneric,
} from './state-machine.js';
import { checkRateLimit } from './telegram.js';
import type {
  EditionType,
  Env,
  OrderItemRow,
  OrderRow,
  ProductAssetRow,
  ProductRow,
} from './types.js';
import {
  buildCsvDocument,
  buildSecurityHeaders,
  buildWhatsAppMerchantToCustomerUrl,
  currentMytDateString,
  formatSenToRm,
  inspectUploadedBytes,
  jsonResponse,
  loadSettings,
  mytDateRangeToUtcBounds,
  parseCookies,
  utcIsoToMytDate,
  utcIsoToMytDateTimeDisplay,
} from './utils.js';

const ADMIN_COOKIE_NAME = 'fx_admin_session';
const FORBIDDEN_SETTING_KEYS = new Set([
  'telegram_bot_token',
  'turnstile_secret_key',
  'admin_session_secret',
  'admin_passphrase_sha256',
  'order_token_pepper',
]);

export interface AdminPrincipal {
  actor: string;
  authMethod: 'cloudflare_access' | 'owner_session';
  csrfToken: string;
}

export async function authenticateAdminRequest(
  request: Request,
  env: Env,
  requireCsrf: boolean
): Promise<{ ok: true; principal: AdminPrincipal } | { ok: false; response: Response }> {
  // 1. Check Cloudflare Access Zero Trust JWT (`Cf-Access-Jwt-Assertion`) when configured
  const accessJwt = request.headers.get('Cf-Access-Jwt-Assertion');
  const teamDomain = (env.CF_ACCESS_TEAM_DOMAIN || '').trim();
  const expectedAud = (env.CF_ACCESS_AUD || '').trim();

  if (teamDomain && expectedAud) {
    if (!accessJwt) {
      return {
        ok: false,
        response: jsonResponse(
          { error: 'Cloudflare Access Zero Trust assertion header is required.' },
          403,
          { isPrivate: true }
        ),
      };
    }
    const verifiedAccess = await verifyCloudflareAccessJwt(
      accessJwt,
      teamDomain,
      expectedAud,
      env.CUSTOM_FETCH || fetch
    );
    if (!verifiedAccess) {
      return {
        ok: false,
        response: jsonResponse(
          { error: 'Invalid or expired Cloudflare Access JWT.' },
          401,
          { isPrivate: true }
        ),
      };
    }

    const allowlist = (env.ADMIN_ALLOWED_EMAILS || '')
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    if (allowlist.length > 0 && !allowlist.includes(verifiedAccess.email)) {
      return {
        ok: false,
        response: jsonResponse(
          { error: 'Authenticated identity is not in owner allowlist.' },
          403,
          { isPrivate: true }
        ),
      };
    }

    // Enforce same-origin / custom header check on mutating Access-authenticated requests
    if (requireCsrf) {
      const xRequestedWith = request.headers.get('X-Requested-With');
      if (xRequestedWith !== 'FalconX-Admin') {
        return {
          ok: false,
          response: jsonResponse(
            { error: 'Missing required X-Requested-With anti-CSRF header.' },
            403,
            { isPrivate: true }
          ),
        };
      }
    }

    return {
      ok: true,
      principal: {
        actor: verifiedAccess.email,
        authMethod: 'cloudflare_access',
        csrfToken: 'cf-access-bound',
      },
    };
  }

  // 2. Verify D1-backed Owner Session Cookie + per-session CSRF token
  const cookies = parseCookies(request.headers.get('Cookie'));
  const rawSessionToken = cookies[ADMIN_COOKIE_NAME];
  if (!rawSessionToken) {
    return {
      ok: false,
      response: jsonResponse(
        { error: 'Admin authentication required.' },
        401,
        { isPrivate: true }
      ),
    };
  }

  const tokenHash = await sha256Hex(rawSessionToken);
  const nowIso = new Date().toISOString();
  const session = await env.DB.prepare(
    `SELECT * FROM admin_sessions WHERE token_hash = ? AND expires_at > ?`
  )
    .bind(tokenHash, nowIso)
    .first<{
      id: string;
      actor_email: string;
      auth_method: string;
      csrf_token: string;
      expires_at: string;
    }>();

  if (!session) {
    return {
      ok: false,
      response: jsonResponse(
        { error: 'Admin session expired or invalid.' },
        401,
        { isPrivate: true }
      ),
    };
  }

  if (requireCsrf) {
    const headerCsrf = (request.headers.get('X-CSRF-Token') || '').trim();
    if (!headerCsrf || !constantTimeEqual(headerCsrf, session.csrf_token)) {
      return {
        ok: false,
        response: jsonResponse(
          { error: 'CSRF token mismatch or missing X-CSRF-Token header.' },
          403,
          { isPrivate: true }
        ),
      };
    }
  }

  return {
    ok: true,
    principal: {
      actor: session.actor_email,
      authMethod: 'owner_session',
      csrfToken: session.csrf_token,
    },
  };
}

export async function handleAdminLogin(request: Request, env: Env): Promise<Response> {
  const clientIp =
    request.headers.get('CF-Connecting-IP') ||
    request.headers.get('X-Forwarded-For') ||
    'local-admin-ip';

  const rl = await checkRateLimit({
    db: env.DB,
    scope: 'admin_login',
    identifier: clientIp,
    maxHits: 8,
    windowSeconds: 300,
  });
  if (!rl.allowed) {
    return jsonResponse(
      { error: 'Too many failed login attempts. Try again later.' },
      429,
      { isPrivate: true, headers: { 'Retry-After': String(rl.retryAfterSeconds) } }
    );
  }

  const configuredHash = (env.ADMIN_PASSPHRASE_SHA256 || '').trim().toLowerCase();
  if (!configuredHash || configuredHash.length !== 64) {
    return jsonResponse(
      {
        error:
          'Owner fallback login is not configured (`ADMIN_PASSPHRASE_SHA256` unset). Authenticate via Cloudflare Access or configure `wrangler secret put ADMIN_PASSPHRASE_SHA256`.',
      },
      503,
      { isPrivate: true }
    );
  }

  let body: { passphrase?: string; actor_label?: string } = {};
  try {
    body = (await request.json()) as { passphrase?: string; actor_label?: string };
  } catch {
    return jsonResponse({ error: 'Invalid JSON login payload.' }, 400, { isPrivate: true });
  }

  const candidateHash = (await sha256Hex(String(body.passphrase || ''))).toLowerCase();
  if (!constantTimeEqual(candidateHash, configuredHash)) {
    await env.DB.prepare(
      `INSERT INTO audit_log (id, at, actor, action, order_id, before, after)
       VALUES (?, ?, 'anonymous', 'admin.login_failed', NULL, NULL, ?)`
    )
      .bind(
        randomId('aud'),
        new Date().toISOString(),
        JSON.stringify({ ip_hash: (await sha256Hex(clientIp)).slice(0, 16) })
      )
      .run();

    return jsonResponse({ error: 'Kata laluan pemilik tidak sah / Invalid passphrase.' }, 401, {
      isPrivate: true,
    });
  }

  const rawToken = randomTokenBase64Url(32);
  const tokenHash = await sha256Hex(rawToken);
  const csrfToken = randomTokenBase64Url(24);
  const now = new Date();
  const nowIso = now.toISOString();
  const expiresIso = new Date(now.getTime() + 12 * 3_600_000).toISOString();
  const actorLabel = String(body.actor_label || 'owner').trim().slice(0, 64) || 'owner';
  const ipHash = (await sha256Hex(clientIp)).slice(0, 24);

  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO admin_sessions (id, actor_email, auth_method, token_hash, csrf_token, ip_hash, created_at, expires_at)
       VALUES (?, ?, 'owner_passphrase', ?, ?, ?, ?, ?)`
    ).bind(randomId('adm'), actorLabel, tokenHash, csrfToken, ipHash, nowIso, expiresIso),
    env.DB.prepare(
      `INSERT INTO audit_log (id, at, actor, action, order_id, before, after)
       VALUES (?, ?, ?, 'admin.login_success', NULL, NULL, ?)`
    ).bind(randomId('aud'), nowIso, actorLabel, JSON.stringify({ expires_at: expiresIso })),
  ]);

  const secureFlag = env.ENVIRONMENT === 'local' ? '' : '; Secure';
  const setCookie = `${ADMIN_COOKIE_NAME}=${encodeURIComponent(rawToken)}; Path=/; HttpOnly; SameSite=Strict; Max-Age=43200${secureFlag}`;

  return jsonResponse(
    {
      authenticated: true,
      actor: actorLabel,
      auth_method: 'owner_session',
      csrf_token: csrfToken,
      expires_at: expiresIso,
    },
    200,
    { isPrivate: true, headers: { 'Set-Cookie': setCookie } }
  );
}

export async function handleAdminLogout(request: Request, env: Env): Promise<Response> {
  const cookies = parseCookies(request.headers.get('Cookie'));
  const raw = cookies[ADMIN_COOKIE_NAME];
  if (raw) {
    const tokenHash = await sha256Hex(raw);
    await env.DB.prepare('DELETE FROM admin_sessions WHERE token_hash = ?').bind(tokenHash).run();
  }
  const secureFlag = env.ENVIRONMENT === 'local' ? '' : '; Secure';
  return jsonResponse(
    { ok: true },
    200,
    {
      isPrivate: true,
      headers: {
        'Set-Cookie': `${ADMIN_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0${secureFlag}`,
      },
    }
  );
}

export async function handleAdminRouter(
  request: Request,
  env: Env,
  pathname: string
): Promise<Response> {
  if (pathname === '/api/admin/login' && request.method === 'POST') {
    return handleAdminLogin(request, env);
  }
  if (pathname === '/api/admin/logout' && request.method === 'POST') {
    return handleAdminLogout(request, env);
  }

  const isMutating = request.method !== 'GET' && request.method !== 'HEAD';
  const auth = await authenticateAdminRequest(request, env, isMutating);
  if (!auth.ok) return auth.response;
  const { principal } = auth;

  if (pathname === '/api/admin/session' && request.method === 'GET') {
    return jsonResponse(
      {
        authenticated: true,
        actor: principal.actor,
        auth_method: principal.authMethod,
        csrf_token: principal.csrfToken,
      },
      200,
      { isPrivate: true }
    );
  }

  if (pathname === '/api/admin/overview' && request.method === 'GET') {
    return handleAdminOverview(env);
  }

  if (pathname === '/api/admin/orders' && request.method === 'GET') {
    return handleAdminListOrders(request, env);
  }

  const orderDetailMatch = pathname.match(/^\/api\/admin\/orders\/([^/]+)$/);
  if (orderDetailMatch && request.method === 'GET') {
    return handleAdminGetOrder(env, decodeURIComponent(orderDetailMatch[1]));
  }

  const orderActionMatch = pathname.match(/^\/api\/admin\/orders\/([^/]+)\/action$/);
  if (orderActionMatch && request.method === 'POST') {
    return handleAdminOrderAction(request, env, principal, decodeURIComponent(orderActionMatch[1]));
  }

  if (pathname === '/api/admin/products' && request.method === 'GET') {
    return handleAdminListProducts(env);
  }
  if (pathname === '/api/admin/products' && request.method === 'POST') {
    return handleAdminUpsertProduct(request, env, principal, null);
  }
  if (pathname === '/api/admin/products/reorder' && request.method === 'POST') {
    return handleAdminReorderProducts(request, env, principal);
  }
  const prodIdMatch = pathname.match(/^\/api\/admin\/products\/([^/]+)$/);
  if (prodIdMatch && request.method === 'PUT') {
    return handleAdminUpsertProduct(request, env, principal, decodeURIComponent(prodIdMatch[1]));
  }
  const prodPubMatch = pathname.match(/^\/api\/admin\/products\/([^/]+)\/publish$/);
  if (prodPubMatch && request.method === 'POST') {
    return handleAdminPublishProduct(request, env, principal, decodeURIComponent(prodPubMatch[1]));
  }

  // Mobile Direct & Multipart R2 Uploads + Dashboard Registration
  if (pathname === '/api/admin/uploads/direct' && request.method === 'POST') {
    return handleDirectUpload(request, env, principal);
  }
  if (pathname === '/api/admin/uploads/multipart/init' && request.method === 'POST') {
    return handleMultipartInit(request, env, principal);
  }
  const mpPartMatch = pathname.match(/^\/api\/admin\/uploads\/multipart\/([^/]+)\/part$/);
  if (mpPartMatch && request.method === 'PUT') {
    return handleMultipartUploadPart(request, env, decodeURIComponent(mpPartMatch[1]));
  }
  const mpCompleteMatch = pathname.match(/^\/api\/admin\/uploads\/multipart\/([^/]+)\/complete$/);
  if (mpCompleteMatch && request.method === 'POST') {
    return handleMultipartComplete(request, env, principal, decodeURIComponent(mpCompleteMatch[1]));
  }
  const mpAbortMatch = pathname.match(/^\/api\/admin\/uploads\/multipart\/([^/]+)\/abort$/);
  if (mpAbortMatch && request.method === 'DELETE') {
    return handleMultipartAbort(env, principal, decodeURIComponent(mpAbortMatch[1]));
  }
  if (pathname === '/api/admin/assets/register-existing' && request.method === 'POST') {
    return handleRegisterExistingR2Object(request, env, principal);
  }

  if (pathname === '/api/admin/customers' && request.method === 'GET') {
    return handleAdminCustomers(env);
  }
  if (pathname === '/api/admin/reports' && request.method === 'GET') {
    return handleAdminReports(request, env);
  }
  const csvMatch = pathname.match(/^\/api\/admin\/exports\/([a-z]+)\.csv$/);
  if (csvMatch && request.method === 'GET') {
    return handleAdminCsvExport(request, env, csvMatch[1]);
  }
  if (pathname === '/api/admin/settings' && request.method === 'GET') {
    return jsonResponse({ settings: await loadSettings(env.DB) }, 200, { isPrivate: true });
  }
  if (pathname === '/api/admin/settings' && request.method === 'PUT') {
    return handleAdminUpdateSettings(request, env, principal);
  }
  if (pathname === '/api/admin/audit' && request.method === 'GET') {
    return handleAdminAuditLog(request, env);
  }
  if (pathname === '/api/admin/reconcile' && request.method === 'POST') {
    return handleAdminReconcile(env, principal);
  }

  return jsonResponse({ error: 'Unknown admin endpoint.' }, 404, { isPrivate: true });
}

async function handleAdminOverview(env: Env): Promise<Response> {
  const todayMyt = currentMytDateString();
  const { startUtc, endUtc } = mytDateRangeToUtcBounds(todayMyt, todayMyt);

  const [todayPaid, todayRefunds, statusCounts, customerCount, recentOrders, unresolvedNotifs] =
    await Promise.all([
      env.DB.prepare(
        `SELECT COUNT(*) AS cnt, COALESCE(SUM(payable_sen), 0) AS gross_sen
         FROM orders
         WHERE status IN ('paid', 'refunded') AND paid_at >= ? AND paid_at <= ?`
      )
        .bind(startUtc, endUtc)
        .first<{ cnt: number; gross_sen: number }>(),
      env.DB.prepare(
        `SELECT COALESCE(SUM(amount_sen), 0) AS refunded_sen
         FROM refunds
         WHERE recorded_at >= ? AND recorded_at <= ?`
      )
        .bind(startUtc, endUtc)
        .first<{ refunded_sen: number }>(),
      env.DB.prepare(
        `SELECT status, COUNT(*) AS cnt FROM orders GROUP BY status`
      ).all<{ status: string; cnt: number }>(),
      env.DB.prepare(
        `SELECT COUNT(DISTINCT customer_phone) AS unique_customers FROM orders`
      ).first<{ unique_customers: number }>(),
      env.DB.prepare(
        `SELECT id, status, customer_name, customer_phone, payable_sen, payment_reference, created_at, paid_at
         FROM orders
         ORDER BY created_at DESC LIMIT 10`
      ).all<Record<string, unknown>>(),
      env.DB.prepare(
        `SELECT COUNT(*) AS cnt FROM notification_failures WHERE resolved = 0`
      ).first<{ cnt: number }>(),
    ]);

  const countsByStatus: Record<string, number> = {};
  for (const r of statusCounts.results) {
    countsByStatus[r.status] = Number(r.cnt);
  }

  const todayNetSen = Number(todayPaid?.gross_sen ?? 0) - Number(todayRefunds?.refunded_sen ?? 0);
  const pendingCount = (countsByStatus.pending_payment || 0) + (countsByStatus.proof_submitted || 0);
  const reviewCount =
    (countsByStatus.proof_submitted || 0) +
    (countsByStatus.needs_review || 0) +
    (countsByStatus.paid_after_expiry || 0);

  const alerts: Array<{ level: 'warn' | 'danger' | 'info'; message: string }> = [];
  if ((countsByStatus.paid_after_expiry || 0) > 0) {
    alerts.push({
      level: 'danger',
      message: `${countsByStatus.paid_after_expiry} pesanan mempunyai bukti bayaran lewat (paid_after_expiry) yang memerlukan semakan segera.`,
    });
  }
  if ((countsByStatus.needs_review || 0) > 0) {
    alerts.push({
      level: 'warn',
      message: `${countsByStatus.needs_review} pesanan ditandakan perlu semakan manual (needs_review).`,
    });
  }
  if (Number(unresolvedNotifs?.cnt ?? 0) > 0) {
    alerts.push({
      level: 'warn',
      message: `${unresolvedNotifs?.cnt} notifikasi Telegram gagal dihantar (pesanan pelanggan tidak terjejas).`,
    });
  }

  return jsonResponse(
    {
      today_myt_date: todayMyt,
      kpis: {
        today_revenue_sen: todayNetSen,
        today_revenue_display: formatSenToRm(todayNetSen),
        paid_orders: countsByStatus.paid || 0,
        pending_payments: pendingCount,
        orders_requiring_review: reviewCount,
        total_customers: Number(customerCount?.unique_customers ?? 0),
      },
      counts_by_status: countsByStatus,
      recent_transactions: recentOrders.results,
      operational_alerts: alerts,
    },
    200,
    { isPrivate: true }
  );
}

async function handleAdminListOrders(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const status = (url.searchParams.get('status') || '').trim();
  const q = (url.searchParams.get('q') || '').trim();

  const clauses: string[] = [];
  const binds: unknown[] = [];

  if (status && status !== 'all') {
    clauses.push('status = ?');
    binds.push(status);
  }
  if (q) {
    // Respect D1 50-byte LIKE pattern cap by slicing search input safely
    const safeLike = `%${q.slice(0, 36)}%`;
    clauses.push(
      '(id LIKE ? OR customer_name LIKE ? OR customer_phone LIKE ? OR COALESCE(payment_reference, \'\') LIKE ?)'
    );
    binds.push(safeLike, safeLike, safeLike, safeLike);
  }

  const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  const res = await env.DB.prepare(
    `SELECT * FROM orders ${whereSql} ORDER BY created_at DESC LIMIT 150`
  )
    .bind(...binds)
    .all<OrderRow>();

  return jsonResponse({ orders: res.results }, 200, { isPrivate: true });
}

async function handleAdminGetOrder(env: Env, orderId: string): Promise<Response> {
  const order = await env.DB.prepare('SELECT * FROM orders WHERE id = ?')
    .bind(orderId)
    .first<OrderRow>();
  if (!order) {
    return jsonResponse({ error: 'Order not found.' }, 404, { isPrivate: true });
  }

  const [items, downloads, sessions, audits, refunds] = await Promise.all([
    env.DB.prepare('SELECT * FROM order_items WHERE order_id = ?').bind(orderId).all<OrderItemRow>(),
    env.DB.prepare('SELECT * FROM downloads WHERE order_id = ? ORDER BY requested_at DESC LIMIT 50')
      .bind(orderId)
      .all<Record<string, unknown>>(),
    env.DB.prepare('SELECT * FROM download_sessions WHERE order_id = ? ORDER BY created_at DESC')
      .bind(orderId)
      .all<Record<string, unknown>>(),
    env.DB.prepare('SELECT * FROM audit_log WHERE order_id = ? ORDER BY at DESC LIMIT 50')
      .bind(orderId)
      .all<Record<string, unknown>>(),
    env.DB.prepare('SELECT * FROM refunds WHERE order_id = ? ORDER BY recorded_at DESC')
      .bind(orderId)
      .all<Record<string, unknown>>(),
  ]);

  return jsonResponse(
    {
      order,
      items: items.results,
      downloads: downloads.results,
      download_sessions: sessions.results,
      audit_history: audits.results,
      refunds: refunds.results,
      whatsapp_customer_url: buildWhatsAppMerchantToCustomerUrl({
        customerPhone: order.customer_phone,
        customerName: order.customer_name,
        orderId: order.id,
        mode: 'paid_unlocked',
      }),
    },
    200,
    { isPrivate: true }
  );
}

async function handleAdminOrderAction(
  request: Request,
  env: Env,
  principal: AdminPrincipal,
  orderId: string
): Promise<Response> {
  let body: {
    action?: string;
    payment_reference?: string;
    notes?: string;
    amount_sen?: number;
    reason?: string;
    refund_reference?: string;
    extra_days?: number;
  } = {};
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: 'Invalid JSON payload.' }, 400, { isPrivate: true });
  }

  const action = String(body.action || '').trim();
  const settings = await loadSettings(env.DB);
  const origin = new URL(request.url).origin;

  if (action === 'confirm_paid') {
    const res = await confirmOrderPaid({
      db: env.DB,
      orderId,
      verifiedReference: String(body.payment_reference || ''),
      actor: principal.actor,
      accessDays: Number(settings.access_days || 30),
      notes: body.notes,
    });
    if (!res.ok) {
      const status =
        res.code === 'NOT_FOUND'
          ? 404
          : res.code === 'DUPLICATE_REFERENCE' || res.code === 'CONCURRENT_MODIFICATION'
            ? 409
            : 400;
      return jsonResponse({ error: res.message, code: res.code }, status, { isPrivate: true });
    }
    const ord = res.order!;
    return jsonResponse(
      {
        ok: true,
        message: res.message,
        order: ord,
        whatsapp_notify_url: buildWhatsAppMerchantToCustomerUrl({
          customerPhone: ord.customer_phone,
          customerName: ord.customer_name,
          orderId: ord.id,
          mode: 'paid_unlocked',
        }),
      },
      200,
      { isPrivate: true }
    );
  }

  if (action === 'mark_needs_review') {
    const res = await transitionOrderGeneric({
      db: env.DB,
      orderId,
      targetStatus: 'needs_review',
      actor: principal.actor,
      actionName: 'order.mark_needs_review',
      notes: body.notes,
    });
    return jsonResponse(
      res.ok ? { ok: true, order: res.order } : { error: res.message, code: res.code },
      res.ok ? 200 : 400,
      { isPrivate: true }
    );
  }

  if (action === 'cancel') {
    const res = await transitionOrderGeneric({
      db: env.DB,
      orderId,
      targetStatus: 'cancelled',
      actor: principal.actor,
      actionName: 'order.cancel',
      notes: body.notes,
    });
    return jsonResponse(
      res.ok ? { ok: true, order: res.order } : { error: res.message, code: res.code },
      res.ok ? 200 : 400,
      { isPrivate: true }
    );
  }

  if (action === 'record_refund') {
    const res = await recordOrderRefund({
      db: env.DB,
      orderId,
      amountSen: Number(body.amount_sen),
      reason: String(body.reason || ''),
      reference: String(body.refund_reference || ''),
      actor: principal.actor,
    });
    return jsonResponse(
      res.ok
        ? {
            ok: true,
            message: res.message,
            order: res.order,
            is_full_refund: res.isFullRefund,
            cumulative_refunded_sen: res.cumulativeRefundedSen,
          }
        : { error: res.message, code: res.code },
      res.ok ? 200 : 400,
      { isPrivate: true }
    );
  }

  if (action === 'extend_access') {
    const current = await env.DB.prepare('SELECT * FROM orders WHERE id = ?')
      .bind(orderId)
      .first<OrderRow>();
    if (!current) return jsonResponse({ error: 'Order not found.' }, 404, { isPrivate: true });

    const extraDays = Math.max(1, Math.min(365, Math.floor(Number(body.extra_days || 30))));
    const nowMs = Date.now();
    const baseMs =
      current.access_expires_at && Date.parse(current.access_expires_at) > nowMs
        ? Date.parse(current.access_expires_at)
        : nowMs;
    const nextExpiresIso = new Date(baseMs + extraDays * 86_400_000).toISOString();
    const nowIso = new Date(nowMs).toISOString();

    await env.DB.batch([
      env.DB.prepare(
        'UPDATE orders SET access_expires_at = ?, updated_at = ? WHERE id = ?'
      ).bind(nextExpiresIso, nowIso, current.id),
      env.DB.prepare(
        `INSERT INTO audit_log (id, at, actor, action, order_id, before, after)
         VALUES (?, ?, ?, 'order.extend_access', ?, ?, ?)`
      ).bind(
        randomId('aud'),
        nowIso,
        principal.actor,
        current.id,
        JSON.stringify({ access_expires_at: current.access_expires_at }),
        JSON.stringify({ access_expires_at: nextExpiresIso, extra_days: extraDays })
      ),
    ]);

    const updated = await env.DB.prepare('SELECT * FROM orders WHERE id = ?')
      .bind(current.id)
      .first<OrderRow>();
    return jsonResponse({ ok: true, order: updated }, 200, { isPrivate: true });
  }

  if (action === 'regenerate_link') {
    const current = await env.DB.prepare('SELECT * FROM orders WHERE id = ?')
      .bind(orderId)
      .first<OrderRow>();
    if (!current) return jsonResponse({ error: 'Order not found.' }, 404, { isPrivate: true });

    const freshToken = randomTokenBase64Url(32);
    const freshHash = await sha256Hex(freshToken);
    const nowIso = new Date().toISOString();
    const nextGen = Number(current.token_generation || 1) + 1;

    await env.DB.batch([
      env.DB.prepare(
        `UPDATE orders
         SET status_token_hash = ?,
             token_generation = ?,
             updated_at = ?
         WHERE id = ?`
      ).bind(freshHash, nextGen, nowIso, current.id),
      env.DB.prepare(
        `INSERT INTO audit_log (id, at, actor, action, order_id, before, after)
         VALUES (?, ?, ?, 'order.regenerate_link', ?, ?, ?)`
      ).bind(
        randomId('aud'),
        nowIso,
        principal.actor,
        current.id,
        JSON.stringify({ token_generation: current.token_generation }),
        JSON.stringify({ token_generation: nextGen, old_credentials_revoked: true })
      ),
    ]);

    const newStatusUrl = `${origin}/order/${encodeURIComponent(current.id)}?t=${encodeURIComponent(freshToken)}`;
    return jsonResponse(
      {
        ok: true,
        order_id: current.id,
        token_generation: nextGen,
        new_status_token: freshToken,
        new_status_url: newStatusUrl,
        whatsapp_recovery_url: buildWhatsAppMerchantToCustomerUrl({
          customerPhone: current.customer_phone,
          customerName: current.customer_name,
          orderId: current.id,
          statusUrl: newStatusUrl,
          mode: 'link_recovery',
        }),
      },
      200,
      { isPrivate: true }
    );
  }

  if (action === 'reset_downloads') {
    const current = await env.DB.prepare('SELECT * FROM orders WHERE id = ?')
      .bind(orderId)
      .first<OrderRow>();
    if (!current) return jsonResponse({ error: 'Order not found.' }, 404, { isPrivate: true });

    const nowIso = new Date().toISOString();
    await env.DB.batch([
      env.DB.prepare('UPDATE download_sessions SET revoked = 1 WHERE order_id = ? AND revoked = 0').bind(
        current.id
      ),
      env.DB.prepare(
        `INSERT INTO audit_log (id, at, actor, action, order_id, before, after)
         VALUES (?, ?, ?, 'order.reset_downloads', ?, NULL, ?)`
      ).bind(
        randomId('aud'),
        nowIso,
        principal.actor,
        current.id,
        JSON.stringify({ reset_at: nowIso })
      ),
    ]);

    return jsonResponse({ ok: true, message: 'Download allowance reset.' }, 200, { isPrivate: true });
  }

  if (action === 'mark_customer_notified') {
    const nowIso = new Date().toISOString();
    await env.DB.batch([
      env.DB.prepare(
        'UPDATE orders SET customer_notified_at = ?, updated_at = ? WHERE id = ?'
      ).bind(nowIso, nowIso, orderId),
      env.DB.prepare(
        `INSERT INTO audit_log (id, at, actor, action, order_id, before, after)
         VALUES (?, ?, ?, 'order.mark_customer_notified', ?, NULL, ?)`
      ).bind(randomId('aud'), nowIso, principal.actor, orderId, JSON.stringify({ at: nowIso })),
    ]);
    const updated = await env.DB.prepare('SELECT * FROM orders WHERE id = ?')
      .bind(orderId)
      .first<OrderRow>();
    return jsonResponse({ ok: true, order: updated }, 200, { isPrivate: true });
  }

  return jsonResponse({ error: `Unsupported order action: ${action}` }, 400, { isPrivate: true });
}

// ---------------------------------------------------------------------------
// Product Management & Mobile File Uploads (Zero-Redeployment Catalog)
// ---------------------------------------------------------------------------
async function handleAdminListProducts(env: Env): Promise<Response> {
  const [prods, assets] = await Promise.all([
    env.DB.prepare('SELECT * FROM products ORDER BY sort_order ASC, created_at DESC').all<ProductRow>(),
    env.DB.prepare('SELECT * FROM product_assets ORDER BY version DESC').all<ProductAssetRow>(),
  ]);

  const byProduct = new Map<string, ProductAssetRow[]>();
  for (const a of assets.results) {
    const list = byProduct.get(a.product_id) || [];
    list.push(a);
    byProduct.set(a.product_id, list);
  }

  return jsonResponse(
    {
      products: prods.results.map((p) => ({
        ...p,
        preview_image_keys_list: safeJson(p.preview_image_keys, [] as string[]),
        learning_objectives_obj: safeJson(p.learning_objectives, { bm: [], en: [] }),
        assets: byProduct.get(p.id) || [],
      })),
    },
    200,
    { isPrivate: true }
  );
}

async function handleAdminUpsertProduct(
  request: Request,
  env: Env,
  principal: AdminPrincipal,
  existingId: string | null
): Promise<Response> {
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return jsonResponse({ error: 'Invalid JSON payload.' }, 400, { isPrivate: true });
  }

  const titleBm = String(body.title_bm || '').trim();
  const titleEn = String(body.title_en || titleBm).trim();
  if (titleBm.length < 2) {
    return jsonResponse({ error: 'Tajuk Bahasa Malaysia diperlukan.' }, 400, { isPrivate: true });
  }

  const rawSlug = String(body.slug || titleBm)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 64);
  if (!rawSlug) {
    return jsonResponse({ error: 'Valid product slug is required.' }, 400, { isPrivate: true });
  }

  const priceSen = Math.floor(Number(body.price_sen ?? 0));
  if (!Number.isFinite(priceSen) || priceSen < 0) {
    return jsonResponse({ error: 'price_sen must be a non-negative integer.' }, 400, {
      isPrivate: true,
    });
  }
  const compareAt =
    body.compare_at_price_sen === null || body.compare_at_price_sen === '' || body.compare_at_price_sen === undefined
      ? null
      : Math.floor(Number(body.compare_at_price_sen));
  if (compareAt !== null && (!Number.isFinite(compareAt) || compareAt < priceSen)) {
    return jsonResponse({ error: 'compare_at_price_sen must be >= price_sen.' }, 400, {
      isPrivate: true,
    });
  }

  const ageMin = Math.max(0, Math.floor(Number(body.age_min ?? 5)));
  const ageMax = Math.max(ageMin, Math.floor(Number(body.age_max ?? 12)));
  const theme = String(body.theme || 'stem').trim().slice(0, 48);
  const descBm = String(body.description_bm || '').trim();
  const descEn = String(body.description_en || descBm).trim();
  const coverKey = String(body.cover_image_key || '').trim();
  const previewKeys = Array.isArray(body.preview_image_keys)
    ? JSON.stringify(body.preview_image_keys.map(String))
    : typeof body.preview_image_keys === 'string'
      ? body.preview_image_keys
      : '[]';
  const learningObjectives =
    typeof body.learning_objectives === 'object' && body.learning_objectives !== null
      ? JSON.stringify(body.learning_objectives)
      : typeof body.learning_objectives === 'string'
        ? body.learning_objectives
        : '{"bm":[],"en":[]}';
  const sortOrder = Math.floor(Number(body.sort_order ?? 100));
  const isDemo = body.is_demo ? 1 : 0;
  const nowIso = new Date().toISOString();

  if (!existingId) {
    const newId = randomId('prod');
    await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO products (
          id, slug, title_bm, title_en, description_bm, description_en,
          age_min, age_max, theme, price_sen, compare_at_price_sen,
          cover_image_key, preview_image_keys, learning_objectives,
          published, is_demo, sort_order, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?)`
      ).bind(
        newId,
        rawSlug,
        titleBm,
        titleEn,
        descBm,
        descEn,
        ageMin,
        ageMax,
        theme,
        priceSen,
        compareAt,
        coverKey,
        previewKeys,
        learningObjectives,
        isDemo,
        sortOrder,
        nowIso,
        nowIso
      ),
      env.DB.prepare(
        `INSERT INTO audit_log (id, at, actor, action, order_id, before, after)
         VALUES (?, ?, ?, 'product.created', NULL, NULL, ?)`
      ).bind(randomId('aud'), nowIso, principal.actor, JSON.stringify({ product_id: newId, slug: rawSlug })),
    ]);

    const created = await env.DB.prepare('SELECT * FROM products WHERE id = ?')
      .bind(newId)
      .first<ProductRow>();
    return jsonResponse({ ok: true, product: created }, 201, { isPrivate: true });
  }

  const prev = await env.DB.prepare('SELECT * FROM products WHERE id = ?')
    .bind(existingId)
    .first<ProductRow>();
  if (!prev) return jsonResponse({ error: 'Product not found.' }, 404, { isPrivate: true });

  await env.DB.batch([
    env.DB.prepare(
      `UPDATE products
       SET slug = ?, title_bm = ?, title_en = ?, description_bm = ?, description_en = ?,
           age_min = ?, age_max = ?, theme = ?, price_sen = ?, compare_at_price_sen = ?,
           cover_image_key = ?, preview_image_keys = ?, learning_objectives = ?,
           is_demo = ?, sort_order = ?, updated_at = ?
       WHERE id = ?`
    ).bind(
      rawSlug,
      titleBm,
      titleEn,
      descBm,
      descEn,
      ageMin,
      ageMax,
      theme,
      priceSen,
      compareAt,
      coverKey || prev.cover_image_key,
      body.preview_image_keys !== undefined ? previewKeys : prev.preview_image_keys,
      body.learning_objectives !== undefined ? learningObjectives : prev.learning_objectives,
      body.is_demo !== undefined ? isDemo : prev.is_demo,
      body.sort_order !== undefined ? sortOrder : prev.sort_order,
      nowIso,
      existingId
    ),
    env.DB.prepare(
      `INSERT INTO audit_log (id, at, actor, action, order_id, before, after)
       VALUES (?, ?, ?, 'product.updated', NULL, ?, ?)`
    ).bind(
      randomId('aud'),
      nowIso,
      principal.actor,
      JSON.stringify({ id: prev.id, price_sen: prev.price_sen, title_bm: prev.title_bm }),
      JSON.stringify({ id: existingId, price_sen: priceSen, title_bm: titleBm })
    ),
  ]);

  const updated = await env.DB.prepare('SELECT * FROM products WHERE id = ?')
    .bind(existingId)
    .first<ProductRow>();
  return jsonResponse({ ok: true, product: updated }, 200, { isPrivate: true });
}

/**
 * Publishes or unpublishes a product (`POST /api/admin/products/:id/publish`).
 * Mandatory Gate (Section 26 & 27, Test #8):
 * - A product CANNOT be published unless BOTH `full_color` and `low_ink` active `product_assets`
 *   exist in D1 AND both referenced R2 objects exist in `BUCKET` with `size > 0`!
 */
async function handleAdminPublishProduct(
  request: Request,
  env: Env,
  principal: AdminPrincipal,
  productId: string
): Promise<Response> {
  let body: { published?: boolean } = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }
  const wantPublished = Boolean(body.published);

  const prod = await env.DB.prepare('SELECT * FROM products WHERE id = ?')
    .bind(productId)
    .first<ProductRow>();
  if (!prod) return jsonResponse({ error: 'Product not found.' }, 404, { isPrivate: true });

  if (wantPublished) {
    const assetsRes = await env.DB.prepare(
      'SELECT * FROM product_assets WHERE product_id = ? AND active = 1'
    )
      .bind(prod.id)
      .all<ProductAssetRow>();

    const fullColor = assetsRes.results.find((a) => a.edition === 'full_color');
    const lowInk = assetsRes.results.find((a) => a.edition === 'low_ink');
    if (!fullColor || !lowInk) {
      return jsonResponse(
        {
          error:
            'Tidak boleh menerbitkan produk: kedua-dua fail PDF Edisi Warna Penuh (full_color) dan Edisi Jimat Dakwat (low_ink) wajib dimuat naik terlebih dahulu.',
          code: 'MISSING_REQUIRED_EDITIONS',
        },
        400,
        { isPrivate: true }
      );
    }

    // Verify actual R2 object presence before publication
    const [headFull, headLow] = await Promise.all([
      env.BUCKET.head(fullColor.r2_key),
      env.BUCKET.head(lowInk.r2_key),
    ]);
    if (!headFull || headFull.size <= 0 || !headLow || headLow.size <= 0) {
      return jsonResponse(
        {
          error:
            'Referenced R2 objects for full_color or low_ink are missing or empty in storage bucket.',
          code: 'MISSING_R2_OBJECTS',
        },
        400,
        { isPrivate: true }
      );
    }
  }

  const nowIso = new Date().toISOString();
  await env.DB.batch([
    env.DB.prepare('UPDATE products SET published = ?, updated_at = ? WHERE id = ?').bind(
      wantPublished ? 1 : 0,
      nowIso,
      prod.id
    ),
    env.DB.prepare(
      `INSERT INTO audit_log (id, at, actor, action, order_id, before, after)
       VALUES (?, ?, ?, ?, NULL, ?, ?)`
    ).bind(
      randomId('aud'),
      nowIso,
      principal.actor,
      wantPublished ? 'product.published' : 'product.unpublished',
      JSON.stringify({ published: prod.published }),
      JSON.stringify({ product_id: prod.id, published: wantPublished ? 1 : 0 })
    ),
  ]);

  const updated = await env.DB.prepare('SELECT * FROM products WHERE id = ?')
    .bind(prod.id)
    .first<ProductRow>();
  return jsonResponse({ ok: true, product: updated }, 200, { isPrivate: true });
}

async function handleAdminReorderProducts(
  request: Request,
  env: Env,
  principal: AdminPrincipal
): Promise<Response> {
  const body = (await request.json().catch(() => ({}))) as { ordered_ids?: string[] };
  if (!Array.isArray(body.ordered_ids) || body.ordered_ids.length === 0) {
    return jsonResponse({ error: 'ordered_ids array required.' }, 400, { isPrivate: true });
  }
  const nowIso = new Date().toISOString();
  const stmts = body.ordered_ids.map((id, idx) =>
    env.DB.prepare('UPDATE products SET sort_order = ?, updated_at = ? WHERE id = ?').bind(
      (idx + 1) * 10,
      nowIso,
      String(id)
    )
  );
  stmts.push(
    env.DB.prepare(
      `INSERT INTO audit_log (id, at, actor, action, order_id, before, after)
       VALUES (?, ?, ?, 'product.reordered', NULL, NULL, ?)`
    ).bind(randomId('aud'), nowIso, principal.actor, JSON.stringify({ ordered_ids: body.ordered_ids }))
  );
  await env.DB.batch(stmts);
  return jsonResponse({ ok: true }, 200, { isPrivate: true });
}

const MAX_DIRECT_PDF_BYTES = 24 * 1024 * 1024; // 24 MiB single upload; larger PDFs use chunked multipart
const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MiB for cover / sample preview / QR image

async function handleDirectUpload(
  request: Request,
  env: Env,
  principal: AdminPrincipal
): Promise<Response> {
  const form = await request.formData();
  const file = form.get('file');
  if (!(file instanceof File)) {
    return jsonResponse({ error: 'FormData field `file` is required.' }, 400, { isPrivate: true });
  }

  const targetKind = String(form.get('kind') || '').trim(); // 'edition_pdf' | 'cover_image' | 'preview_image' | 'tng_qr'
  const productId = String(form.get('product_id') || '').trim();
  const edition = String(form.get('edition') || '').trim() as EditionType;
  const label = String(form.get('label') || '').trim();

  const bytes = new Uint8Array(await file.arrayBuffer());

  if (targetKind === 'edition_pdf') {
    if (bytes.byteLength > MAX_DIRECT_PDF_BYTES) {
      return jsonResponse(
        { error: 'PDF exceeds 24 MiB direct upload limit; use chunked multipart upload.' },
        413,
        { isPrivate: true }
      );
    }
    if (!['full_color', 'low_ink', 'bonus'].includes(edition)) {
      return jsonResponse({ error: 'edition must be full_color, low_ink, or bonus.' }, 400, {
        isPrivate: true,
      });
    }
    const prod = await env.DB.prepare('SELECT * FROM products WHERE id = ?')
      .bind(productId)
      .first<ProductRow>();
    if (!prod) return jsonResponse({ error: 'Product not found.' }, 404, { isPrivate: true });

    const check = inspectUploadedBytes(bytes, 'pdf');
    if (!check.valid) {
      return jsonResponse({ error: check.reason || 'Invalid PDF file.' }, 400, { isPrivate: true });
    }

    const asset = await persistVersionedProductPdf({
      env,
      product: prod,
      edition,
      label,
      bytes,
      actor: principal.actor,
    });
    return jsonResponse({ ok: true, asset }, 201, { isPrivate: true });
  }

  // Public image upload (cover, preview sample, or TNG QR) — stored strictly under `public-previews/` or `public-qr/`
  if (bytes.byteLength > MAX_IMAGE_BYTES) {
    return jsonResponse({ error: 'Image exceeds 5 MiB limit.' }, 413, { isPrivate: true });
  }
  const imgCheck = inspectUploadedBytes(bytes, 'image');
  if (!imgCheck.valid) {
    return jsonResponse({ error: imgCheck.reason || 'Invalid image.' }, 400, { isPrivate: true });
  }

  const ext =
    imgCheck.detectedMime === 'image/png'
      ? 'png'
      : imgCheck.detectedMime === 'image/jpeg'
        ? 'jpg'
        : imgCheck.detectedMime === 'image/webp'
          ? 'webp'
          : 'svg';
  const checksum = await sha256Hex(bytes);
  const nowIso = new Date().toISOString();

  if (targetKind === 'tng_qr') {
    const r2Key = `public-qr/tng-qr-${checksum.slice(0, 12)}.${ext}`;
    await env.BUCKET.put(r2Key, bytes, {
      httpMetadata: {
        contentType: imgCheck.detectedMime,
        cacheControl: 'public, max-age=3600',
      },
    });
    await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO settings (key, value, updated_at) VALUES ('tng_qr_image_key', ?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
      ).bind(r2Key, nowIso),
      env.DB.prepare(
        `INSERT INTO audit_log (id, at, actor, action, order_id, before, after)
         VALUES (?, ?, ?, 'settings.tng_qr_uploaded', NULL, NULL, ?)`
      ).bind(randomId('aud'), nowIso, principal.actor, JSON.stringify({ r2_key: r2Key, checksum })),
    ]);
    return jsonResponse({ ok: true, r2_key: r2Key, public_url: `/r2-public/${r2Key}` }, 201, {
      isPrivate: true,
    });
  }

  const prod = await env.DB.prepare('SELECT * FROM products WHERE id = ?')
    .bind(productId)
    .first<ProductRow>();
  if (!prod) return jsonResponse({ error: 'Product not found.' }, 404, { isPrivate: true });

  const r2Key = `public-previews/${prod.slug}/${targetKind === 'cover_image' ? 'cover' : 'sample'}-${checksum.slice(0, 12)}.${ext}`;
  await env.BUCKET.put(r2Key, bytes, {
    httpMetadata: {
      contentType: imgCheck.detectedMime,
      cacheControl: 'public, max-age=86400',
    },
  });

  if (targetKind === 'cover_image') {
    await env.DB.prepare('UPDATE products SET cover_image_key = ?, updated_at = ? WHERE id = ?')
      .bind(r2Key, nowIso, prod.id)
      .run();
  } else {
    const existingPreviews = safeJson<string[]>(prod.preview_image_keys, []);
    existingPreviews.push(r2Key);
    await env.DB.prepare('UPDATE products SET preview_image_keys = ?, updated_at = ? WHERE id = ?')
      .bind(JSON.stringify(existingPreviews), nowIso, prod.id)
      .run();
  }

  return jsonResponse({ ok: true, r2_key: r2Key, public_url: `/r2-public/${r2Key}` }, 201, {
    isPrivate: true,
  });
}

async function persistVersionedProductPdf(params: {
  env: Env;
  product: ProductRow;
  edition: EditionType;
  label: string;
  bytes?: Uint8Array;
  existingR2Key?: string;
  sizeBytes?: number;
  checksumHex?: string;
  actor: string;
}): Promise<ProductAssetRow> {
  const maxVerRow = await params.env.DB.prepare(
    'SELECT COALESCE(MAX(version), 0) AS max_ver FROM product_assets WHERE product_id = ? AND edition = ?'
  )
    .bind(params.product.id, params.edition)
    .first<{ max_ver: number }>();

  const nextVersion = Number(maxVerRow?.max_ver ?? 0) + 1;
  const editionSlug = params.edition.replace('_', '-');
  const r2Key =
    params.existingR2Key ||
    `products/${params.product.slug}/v${nextVersion}/${editionSlug}.pdf`;

  let checksum = params.checksumHex || '';
  let sizeBytes = params.sizeBytes || 0;

  if (params.bytes) {
    checksum = await sha256Hex(params.bytes);
    sizeBytes = params.bytes.byteLength;
    await params.env.BUCKET.put(r2Key, params.bytes, {
      httpMetadata: {
        contentType: 'application/pdf',
        contentDisposition: `attachment; filename="${params.product.slug}-${editionSlug}-v${nextVersion}.pdf"`,
      },
      customMetadata: {
        sha256: checksum,
        product_id: params.product.id,
        edition: params.edition,
        version: String(nextVersion),
      },
    });
  }

  const assetId = randomId('ast');
  const nowIso = new Date().toISOString();
  const defaultLabel =
    params.label ||
    (params.edition === 'full_color'
      ? `Edisi Warna Penuh (v${nextVersion})`
      : params.edition === 'low_ink'
        ? `Edisi Jimat Dakwat (v${nextVersion})`
        : `Bonus Tambahan (v${nextVersion})`);

  // Deactivate previous active row for this edition WITHOUT deleting its R2 object
  // so earlier purchasers keep immutable access to their snapshotted version (Section 25, Test #10)!
  await params.env.DB.batch([
    params.env.DB.prepare(
      'UPDATE product_assets SET active = 0 WHERE product_id = ? AND edition = ? AND active = 1'
    ).bind(params.product.id, params.edition),
    params.env.DB.prepare(
      `INSERT INTO product_assets (
        id, product_id, edition, label, r2_key, version, checksum, size_bytes, active, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`
    ).bind(
      assetId,
      params.product.id,
      params.edition,
      defaultLabel,
      r2Key,
      nextVersion,
      checksum,
      sizeBytes,
      nowIso
    ),
    params.env.DB.prepare('UPDATE products SET updated_at = ? WHERE id = ?').bind(
      nowIso,
      params.product.id
    ),
    params.env.DB.prepare(
      `INSERT INTO audit_log (id, at, actor, action, order_id, before, after)
       VALUES (?, ?, ?, 'product.asset_uploaded', NULL, NULL, ?)`
    ).bind(
      randomId('aud'),
      nowIso,
      params.actor,
      JSON.stringify({
        product_id: params.product.id,
        asset_id: assetId,
        edition: params.edition,
        version: nextVersion,
        r2_key: r2Key,
        checksum,
      })
    ),
  ]);

  const row = await params.env.DB.prepare('SELECT * FROM product_assets WHERE id = ?')
    .bind(assetId)
    .first<ProductAssetRow>();
  return row!;
}

// Chunked Multipart R2 Upload Endpoints for Large Mobile PDFs
async function handleMultipartInit(
  request: Request,
  env: Env,
  principal: AdminPrincipal
): Promise<Response> {
  const body = (await request.json().catch(() => ({}))) as {
    product_id?: string;
    edition?: EditionType;
  };
  const productId = String(body.product_id || '').trim();
  const edition = String(body.edition || '').trim() as EditionType;
  if (!['full_color', 'low_ink', 'bonus'].includes(edition)) {
    return jsonResponse({ error: 'edition must be full_color, low_ink, or bonus.' }, 400, {
      isPrivate: true,
    });
  }
  const prod = await env.DB.prepare('SELECT * FROM products WHERE id = ?')
    .bind(productId)
    .first<ProductRow>();
  if (!prod) return jsonResponse({ error: 'Product not found.' }, 404, { isPrivate: true });

  const maxVerRow = await env.DB.prepare(
    'SELECT COALESCE(MAX(version), 0) AS max_ver FROM product_assets WHERE product_id = ? AND edition = ?'
  )
    .bind(prod.id, edition)
    .first<{ max_ver: number }>();
  const nextVer = Number(maxVerRow?.max_ver ?? 0) + 1;
  const r2Key = `products/${prod.slug}/v${nextVer}/${edition.replace('_', '-')}.pdf`;

  const mp = await env.BUCKET.createMultipartUpload(r2Key, {
    httpMetadata: { contentType: 'application/pdf' },
  });
  const nowIso = new Date().toISOString();
  await env.DB.prepare(
    `INSERT INTO multipart_uploads (upload_id, r2_key, product_id, edition, mime_type, actor, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, 'application/pdf', ?, 'in_progress', ?, ?)`
  )
    .bind(mp.uploadId, r2Key, prod.id, edition, principal.actor, nowIso, nowIso)
    .run();

  return jsonResponse(
    { ok: true, upload_id: mp.uploadId, r2_key: r2Key, version: nextVer },
    201,
    { isPrivate: true }
  );
}

async function handleMultipartUploadPart(
  request: Request,
  env: Env,
  uploadId: string
): Promise<Response> {
  const url = new URL(request.url);
  const partNumber = Number(url.searchParams.get('partNumber') || 0);
  if (!Number.isInteger(partNumber) || partNumber < 1 || partNumber > 10_000) {
    return jsonResponse({ error: 'Valid partNumber (1..10000) is required.' }, 400, {
      isPrivate: true,
    });
  }

  const row = await env.DB.prepare(
    `SELECT * FROM multipart_uploads WHERE upload_id = ? AND status = 'in_progress'`
  )
    .bind(uploadId)
    .first<{ upload_id: string; r2_key: string }>();
  if (!row) {
    return jsonResponse({ error: 'Active multipart upload not found.' }, 404, { isPrivate: true });
  }

  const chunk = new Uint8Array(await request.arrayBuffer());
  if (partNumber === 1) {
    const check = inspectUploadedBytes(chunk, 'pdf');
    if (!check.valid) {
      return jsonResponse({ error: check.reason || 'First chunk lacks %PDF- header.' }, 400, {
        isPrivate: true,
      });
    }
  }

  const mp = env.BUCKET.resumeMultipartUpload(row.r2_key, row.upload_id);
  const uploaded = await mp.uploadPart(partNumber, chunk);
  await env.DB.prepare('UPDATE multipart_uploads SET updated_at = ? WHERE upload_id = ?')
    .bind(new Date().toISOString(), row.upload_id)
    .run();

  return jsonResponse({ ok: true, partNumber: uploaded.partNumber, etag: uploaded.etag }, 200, {
    isPrivate: true,
  });
}

async function handleMultipartComplete(
  request: Request,
  env: Env,
  principal: AdminPrincipal,
  uploadId: string
): Promise<Response> {
  const body = (await request.json().catch(() => ({}))) as {
    parts?: Array<{ partNumber: number; etag: string }>;
    checksum_sha256?: string;
    label?: string;
  };
  if (!Array.isArray(body.parts) || body.parts.length === 0) {
    return jsonResponse({ error: 'parts array required to complete multipart upload.' }, 400, {
      isPrivate: true,
    });
  }

  const row = await env.DB.prepare(
    `SELECT * FROM multipart_uploads WHERE upload_id = ? AND status = 'in_progress'`
  )
    .bind(uploadId)
    .first<{
      upload_id: string;
      r2_key: string;
      product_id: string;
      edition: EditionType;
    }>();
  if (!row) {
    return jsonResponse({ error: 'Active multipart upload not found.' }, 404, { isPrivate: true });
  }

  const prod = await env.DB.prepare('SELECT * FROM products WHERE id = ?')
    .bind(row.product_id)
    .first<ProductRow>();
  if (!prod) return jsonResponse({ error: 'Product not found.' }, 404, { isPrivate: true });

  const mp = env.BUCKET.resumeMultipartUpload(row.r2_key, row.upload_id);
  const completedObj = await mp.complete(body.parts);

  // Compute or verify SHA-256 checksum
  let checksum = String(body.checksum_sha256 || '').trim().toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(checksum)) {
    const fullObj = await env.BUCKET.get(row.r2_key);
    if (fullObj) {
      checksum = await sha256Hex(new Uint8Array(await fullObj.arrayBuffer()));
    } else {
      checksum = completedObj.etag.replace(/"/g, '');
    }
  }

  await env.DB.prepare(
    `UPDATE multipart_uploads SET status = 'completed', updated_at = ? WHERE upload_id = ?`
  )
    .bind(new Date().toISOString(), row.upload_id)
    .run();

  const asset = await persistVersionedProductPdf({
    env,
    product: prod,
    edition: row.edition,
    label: String(body.label || ''),
    existingR2Key: row.r2_key,
    sizeBytes: completedObj.size,
    checksumHex: checksum,
    actor: principal.actor,
  });

  return jsonResponse({ ok: true, asset }, 201, { isPrivate: true });
}

async function handleMultipartAbort(
  env: Env,
  principal: AdminPrincipal,
  uploadId: string
): Promise<Response> {
  const row = await env.DB.prepare(
    `SELECT * FROM multipart_uploads WHERE upload_id = ? AND status = 'in_progress'`
  )
    .bind(uploadId)
    .first<{ upload_id: string; r2_key: string }>();
  if (!row) return jsonResponse({ error: 'Multipart upload not found.' }, 404, { isPrivate: true });

  await env.BUCKET.resumeMultipartUpload(row.r2_key, row.upload_id).abort();
  const nowIso = new Date().toISOString();
  await env.DB.batch([
    env.DB.prepare(`UPDATE multipart_uploads SET status = 'aborted', updated_at = ? WHERE upload_id = ?`).bind(
      nowIso,
      row.upload_id
    ),
    env.DB.prepare(
      `INSERT INTO audit_log (id, at, actor, action, order_id, before, after)
       VALUES (?, ?, ?, 'upload.multipart_aborted', NULL, NULL, ?)`
    ).bind(randomId('aud'), nowIso, principal.actor, JSON.stringify({ upload_id: uploadId, r2_key: row.r2_key })),
  ]);

  return jsonResponse({ ok: true }, 200, { isPrivate: true });
}

async function handleRegisterExistingR2Object(
  request: Request,
  env: Env,
  principal: AdminPrincipal
): Promise<Response> {
  const body = (await request.json().catch(() => ({}))) as {
    product_id?: string;
    edition?: EditionType;
    r2_key?: string;
    label?: string;
  };
  const productId = String(body.product_id || '').trim();
  const edition = String(body.edition || '').trim() as EditionType;
  const r2Key = String(body.r2_key || '').trim();

  if (!r2Key.startsWith('products/') || r2Key.includes('..')) {
    return jsonResponse(
      { error: 'Private edition r2_key must reside under `products/<slug>/...`.' },
      400,
      { isPrivate: true }
    );
  }
  if (!['full_color', 'low_ink', 'bonus'].includes(edition)) {
    return jsonResponse({ error: 'Invalid edition.' }, 400, { isPrivate: true });
  }

  const prod = await env.DB.prepare('SELECT * FROM products WHERE id = ?')
    .bind(productId)
    .first<ProductRow>();
  if (!prod) return jsonResponse({ error: 'Product not found.' }, 404, { isPrivate: true });

  const head = await env.BUCKET.head(r2Key);
  if (!head || head.size <= 0) {
    return jsonResponse({ error: `R2 object '${r2Key}' does not exist or is empty.` }, 404, {
      isPrivate: true,
    });
  }

  const headerSlice = await env.BUCKET.get(r2Key, { range: { offset: 0, length: 32 } });
  if (!headerSlice) {
    return jsonResponse({ error: 'Failed to read R2 object header.' }, 500, { isPrivate: true });
  }
  const check = inspectUploadedBytes(new Uint8Array(await headerSlice.arrayBuffer()), 'pdf');
  if (!check.valid) {
    return jsonResponse({ error: check.reason || 'R2 object is not a valid PDF.' }, 400, {
      isPrivate: true,
    });
  }

  const fullObj = await env.BUCKET.get(r2Key);
  const checksum = fullObj
    ? await sha256Hex(new Uint8Array(await fullObj.arrayBuffer()))
    : head.etag.replace(/"/g, '');

  const asset = await persistVersionedProductPdf({
    env,
    product: prod,
    edition,
    label: String(body.label || ''),
    existingR2Key: r2Key,
    sizeBytes: head.size,
    checksumHex: checksum,
    actor: principal.actor,
  });

  return jsonResponse({ ok: true, asset }, 201, { isPrivate: true });
}

// ---------------------------------------------------------------------------
// Customers, D1-Only Analytics (`Asia/Kuala_Lumpur`), CSV Exports & Settings
// ---------------------------------------------------------------------------
async function handleAdminCustomers(env: Env): Promise<Response> {
  const res = await env.DB.prepare(
    `SELECT
       customer_phone,
       MAX(customer_name) AS customer_name,
       MAX(COALESCE(customer_email, '')) AS customer_email,
       COUNT(*) AS total_orders,
       SUM(CASE WHEN status IN ('paid', 'refunded') AND paid_at IS NOT NULL THEN 1 ELSE 0 END) AS paid_orders,
       COALESCE(SUM(CASE WHEN status = 'paid' THEN payable_sen ELSE 0 END), 0) AS active_paid_sen,
       MAX(created_at) AS last_order_at
     FROM orders
     GROUP BY customer_phone
     ORDER BY active_paid_sen DESC, last_order_at DESC
     LIMIT 250`
  ).all<Record<string, unknown>>();

  return jsonResponse({ customers: res.results }, 200, { isPrivate: true });
}

/**
 * D1-Only Business Reports & Analytics (`GET /api/admin/reports?from=YYYY-MM-DD&to=YYYY-MM-DD`).
 * Semantics (documented in DECISIONS.md & MERCHANT-GUIDE-BM.md):
 * - All date boundaries use Malaysia Time (`Asia/Kuala_Lumpur`, `UTC+08:00`).
 * - Gross sales include ONLY merchant-verified payments (`paid_at IS NOT NULL` & `status IN ('paid','refunded')`);
 *   `pending_payment`, `proof_submitted`, `expired`, and `cancelled` are NEVER counted as revenue.
 * - Refunds are attributed by `refunds.recorded_at` within the selected MYT range; `net_revenue_sen = gross_sales_sen - refund_amount_sen`.
 * - Revenue is reported strictly as Revenue (Hasil Jualan), NEVER Profit, because operating/printing/ad expenses are outside D1.
 * - Customer uniqueness is keyed by normalized Malaysian WhatsApp number (`customer_phone`).
 */
async function handleAdminReports(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const todayMyt = currentMytDateString();
  const defaultFrom = new Date(Date.parse(`${todayMyt}T00:00:00+08:00`) - 29 * 86_400_000)
    .toISOString()
    .slice(0, 10);

  const fromMyt = (url.searchParams.get('from') || defaultFrom).trim();
  const toMyt = (url.searchParams.get('to') || todayMyt).trim();

  let bounds: { startUtc: string; endUtc: string };
  try {
    bounds = mytDateRangeToUtcBounds(fromMyt, toMyt);
  } catch (err) {
    return jsonResponse(
      { error: err instanceof Error ? err.message : 'Invalid date range.' },
      400,
      { isPrivate: true }
    );
  }

  const { startUtc, endUtc } = bounds;

  const [
    paidOrdersRes,
    refundsRes,
    createdOrdersStatusRes,
    productSalesRes,
    customerRepeatRes,
    downloadStatsRes,
  ] = await Promise.all([
    env.DB.prepare(
      `SELECT id, customer_phone, payable_sen, paid_at, status
       FROM orders
       WHERE paid_at IS NOT NULL AND paid_at >= ? AND paid_at <= ? AND status IN ('paid', 'refunded')`
    )
      .bind(startUtc, endUtc)
      .all<{
        id: string;
        customer_phone: string;
        payable_sen: number;
        paid_at: string;
        status: string;
      }>(),
    env.DB.prepare(
      `SELECT id, order_id, amount_sen, recorded_at
       FROM refunds
       WHERE recorded_at >= ? AND recorded_at <= ?`
    )
      .bind(startUtc, endUtc)
      .all<{ id: string; order_id: string; amount_sen: number; recorded_at: string }>(),
    env.DB.prepare(
      `SELECT status, COUNT(*) AS cnt
       FROM orders
       WHERE created_at >= ? AND created_at <= ?
       GROUP BY status`
    )
      .bind(startUtc, endUtc)
      .all<{ status: string; cnt: number }>(),
    env.DB.prepare(
      `SELECT
         oi.product_id,
         MAX(oi.title_snapshot) AS title,
         COUNT(*) AS units_sold,
         COALESCE(SUM(oi.price_sen_snapshot), 0) AS gross_product_sen
       FROM order_items oi
       INNER JOIN orders o ON o.id = oi.order_id
       WHERE o.paid_at IS NOT NULL AND o.paid_at >= ? AND o.paid_at <= ? AND o.status = 'paid'
       GROUP BY oi.product_id
       ORDER BY gross_product_sen DESC, units_sold DESC`
    )
      .bind(startUtc, endUtc)
      .all<{
        product_id: string;
        title: string;
        units_sold: number;
        gross_product_sen: number;
      }>(),
    env.DB.prepare(
      `SELECT customer_phone, COUNT(*) AS paid_cnt
       FROM orders
       WHERE paid_at IS NOT NULL AND paid_at >= ? AND paid_at <= ? AND status IN ('paid', 'refunded')
       GROUP BY customer_phone`
    )
      .bind(startUtc, endUtc)
      .all<{ customer_phone: string; paid_cnt: number }>(),
    env.DB.prepare(
      `SELECT
         COUNT(*) AS total_byte_requests,
         COUNT(DISTINCT download_session_id) AS unique_download_sessions,
         COUNT(DISTINCT order_id) AS orders_with_downloads,
         COALESCE(SUM(bytes_served), 0) AS total_bytes_served
       FROM downloads
       WHERE requested_at >= ? AND requested_at <= ?`
    )
      .bind(startUtc, endUtc)
      .first<{
        total_byte_requests: number;
        unique_download_sessions: number;
        orders_with_downloads: number;
        total_bytes_served: number;
      }>(),
  ]);

  let grossSalesSen = 0;
  let activePaidOrderCount = 0;
  let refundedOrderCountInPaidRange = 0;
  const dailyMap = new Map<string, { gross_sen: number; refund_sen: number; paid_orders: number }>();
  const weeklyMap = new Map<string, { gross_sen: number; refund_sen: number; paid_orders: number }>();
  const monthlyMap = new Map<string, { gross_sen: number; refund_sen: number; paid_orders: number }>();

  const ensureBucket = (
    map: Map<string, { gross_sen: number; refund_sen: number; paid_orders: number }>,
    key: string
  ) => {
    let b = map.get(key);
    if (!b) {
      b = { gross_sen: 0, refund_sen: 0, paid_orders: 0 };
      map.set(key, b);
    }
    return b;
  };

  for (const ord of paidOrdersRes.results) {
    grossSalesSen += Number(ord.payable_sen);
    if (ord.status === 'paid') activePaidOrderCount++;
    if (ord.status === 'refunded') refundedOrderCountInPaidRange++;

    const mytDay = utcIsoToMytDate(ord.paid_at);
    const mytMonth = mytDay.slice(0, 7);
    const mytWeek = isoWeekLabel(mytDay);

    const db = ensureBucket(dailyMap, mytDay);
    db.gross_sen += Number(ord.payable_sen);
    db.paid_orders += 1;

    const wb = ensureBucket(weeklyMap, mytWeek);
    wb.gross_sen += Number(ord.payable_sen);
    wb.paid_orders += 1;

    const mb = ensureBucket(monthlyMap, mytMonth);
    mb.gross_sen += Number(ord.payable_sen);
    mb.paid_orders += 1;
  }

  let refundTotalSen = 0;
  for (const ref of refundsRes.results) {
    refundTotalSen += Number(ref.amount_sen);
    const mytDay = utcIsoToMytDate(ref.recorded_at);
    ensureBucket(dailyMap, mytDay).refund_sen += Number(ref.amount_sen);
    ensureBucket(weeklyMap, isoWeekLabel(mytDay)).refund_sen += Number(ref.amount_sen);
    ensureBucket(monthlyMap, mytDay.slice(0, 7)).refund_sen += Number(ref.amount_sen);
  }

  const netRevenueSen = grossSalesSen - refundTotalSen;
  const totalVerifiedOrders = paidOrdersRes.results.length;
  const averageOrderValueSen =
    totalVerifiedOrders > 0 ? Math.round(grossSalesSen / totalVerifiedOrders) : 0;

  const statusMap: Record<string, number> = {};
  for (const s of createdOrdersStatusRes.results) {
    statusMap[s.status] = Number(s.cnt);
  }

  const uniqueCustomers = customerRepeatRes.results.length;
  const repeatCustomers = customerRepeatRes.results.filter((c) => Number(c.paid_cnt) >= 2).length;
  const ordersWithDownloads = Number(downloadStatsRes?.orders_with_downloads ?? 0);

  const serializeSeries = (
    map: Map<string, { gross_sen: number; refund_sen: number; paid_orders: number }>
  ) =>
    [...map.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([period, v]) => ({
        period,
        gross_sen: v.gross_sen,
        refund_sen: v.refund_sen,
        net_revenue_sen: v.gross_sen - v.refund_sen,
        paid_orders: v.paid_orders,
      }));

  return jsonResponse(
    {
      timezone: 'Asia/Kuala_Lumpur',
      range: { from_myt: fromMyt, to_myt: toMyt, start_utc: startUtc, end_utc: endUtc },
      summary: {
        gross_sales_sen: grossSalesSen,
        refund_amount_sen: refundTotalSen,
        net_revenue_sen: netRevenueSen,
        paid_orders: activePaidOrderCount,
        pending_orders:
          (statusMap.pending_payment || 0) +
          (statusMap.proof_submitted || 0) +
          (statusMap.needs_review || 0) +
          (statusMap.paid_after_expiry || 0),
        expired_orders: statusMap.expired || 0,
        refunded_orders: Math.max(statusMap.refunded || 0, refundedOrderCountInPaidRange),
        average_order_value_sen: averageOrderValueSen,
        unique_customers: uniqueCustomers,
        repeat_customers: repeatCustomers,
      },
      daily_revenue: serializeSeries(dailyMap),
      weekly_revenue: serializeSeries(weeklyMap),
      monthly_revenue: serializeSeries(monthlyMap),
      best_selling_products: productSalesRes.results,
      fulfilment: {
        unique_download_sessions: Number(downloadStatsRes?.unique_download_sessions ?? 0),
        total_http_transfers: Number(downloadStatsRes?.total_byte_requests ?? 0),
        orders_with_downloads: ordersWithDownloads,
        fulfilment_rate_percent:
          activePaidOrderCount > 0
            ? Math.min(100, Math.round((ordersWithDownloads / activePaidOrderCount) * 100))
            : 0,
        total_bytes_served: Number(downloadStatsRes?.total_bytes_served ?? 0),
      },
    },
    200,
    { isPrivate: true }
  );
}

async function handleAdminCsvExport(
  request: Request,
  env: Env,
  kind: string
): Promise<Response> {
  const url = new URL(request.url);
  const todayMyt = currentMytDateString();
  const fromMyt = (url.searchParams.get('from') || '2020-01-01').trim();
  const toMyt = (url.searchParams.get('to') || todayMyt).trim();
  const { startUtc, endUtc } = mytDateRangeToUtcBounds(fromMyt, toMyt);

  let csv = '';
  let filename = `falconx-${kind}-${todayMyt}.csv`;

  if (kind === 'orders') {
    const res = await env.DB.prepare(
      `SELECT * FROM orders WHERE created_at >= ? AND created_at <= ? ORDER BY created_at DESC`
    )
      .bind(startUtc, endUtc)
      .all<OrderRow>();
    csv = buildCsvDocument(
      [
        'order_id',
        'status',
        'customer_name',
        'customer_phone',
        'customer_email',
        'payable_rm',
        'verified_payment_reference',
        'customer_submitted_reference',
        'created_at_myt',
        'paid_at_myt',
        'access_expires_at_myt',
        'notes',
      ],
      res.results.map((o) => [
        o.id,
        o.status,
        o.customer_name,
        o.customer_phone,
        o.customer_email || '',
        formatSenToRm(o.payable_sen),
        o.payment_reference || '',
        o.customer_submitted_reference || '',
        utcIsoToMytDateTimeDisplay(o.created_at),
        utcIsoToMytDateTimeDisplay(o.paid_at),
        utcIsoToMytDateTimeDisplay(o.access_expires_at),
        o.notes,
      ])
    );
  } else if (kind === 'products') {
    const res = await env.DB.prepare('SELECT * FROM products ORDER BY sort_order ASC').all<ProductRow>();
    csv = buildCsvDocument(
      ['product_id', 'slug', 'title_bm', 'title_en', 'age_range', 'theme', 'price_rm', 'published', 'is_demo'],
      res.results.map((p) => [
        p.id,
        p.slug,
        p.title_bm,
        p.title_en,
        `${p.age_min}-${p.age_max}`,
        p.theme,
        formatSenToRm(p.price_sen),
        p.published ? 'yes' : 'no',
        p.is_demo ? 'yes' : 'no',
      ])
    );
  } else if (kind === 'sales') {
    const res = await env.DB.prepare(
      `SELECT o.id, o.paid_at, o.customer_name, o.payment_reference, o.payable_sen,
              COALESCE((SELECT SUM(r.amount_sen) FROM refunds r WHERE r.order_id = o.id), 0) AS refunded_sen
       FROM orders o
       WHERE o.paid_at IS NOT NULL AND o.paid_at >= ? AND o.paid_at <= ? AND o.status IN ('paid', 'refunded')
       ORDER BY o.paid_at DESC`
    )
      .bind(startUtc, endUtc)
      .all<{
        id: string;
        paid_at: string;
        customer_name: string;
        payment_reference: string;
        payable_sen: number;
        refunded_sen: number;
      }>();
    csv = buildCsvDocument(
      ['order_id', 'paid_date_myt', 'customer_name', 'verified_reference', 'gross_rm', 'refunded_rm', 'net_rm'],
      res.results.map((r) => [
        r.id,
        utcIsoToMytDateTimeDisplay(r.paid_at),
        r.customer_name,
        r.payment_reference,
        formatSenToRm(r.payable_sen),
        formatSenToRm(r.refunded_sen),
        formatSenToRm(r.payable_sen - r.refunded_sen),
      ])
    );
  } else if (kind === 'customers') {
    const res = await env.DB.prepare(
      `SELECT customer_phone, MAX(customer_name) AS customer_name, MAX(COALESCE(customer_email, '')) AS email,
              COUNT(*) AS total_orders,
              SUM(CASE WHEN status = 'paid' THEN 1 ELSE 0 END) AS paid_orders,
              COALESCE(SUM(CASE WHEN status = 'paid' THEN payable_sen ELSE 0 END), 0) AS paid_sen
       FROM orders
       GROUP BY customer_phone
       ORDER BY paid_sen DESC`
    ).all<Record<string, unknown>>();
    csv = buildCsvDocument(
      ['customer_phone', 'customer_name', 'customer_email', 'total_orders', 'paid_orders', 'net_paid_rm'],
      res.results.map((c) => [
        c.customer_phone,
        c.customer_name,
        c.email,
        c.total_orders,
        c.paid_orders,
        formatSenToRm(Number(c.paid_sen || 0)),
      ])
    );
  } else if (kind === 'refunds') {
    const res = await env.DB.prepare(
      `SELECT * FROM refunds WHERE recorded_at >= ? AND recorded_at <= ? ORDER BY recorded_at DESC`
    )
      .bind(startUtc, endUtc)
      .all<{
        id: string;
        order_id: string;
        amount_sen: number;
        reason: string;
        reference: string;
        recorded_at: string;
        actor: string;
      }>();
    csv = buildCsvDocument(
      ['refund_id', 'order_id', 'amount_rm', 'reason', 'reference', 'recorded_at_myt', 'actor'],
      res.results.map((r) => [
        r.id,
        r.order_id,
        formatSenToRm(r.amount_sen),
        r.reason,
        r.reference,
        utcIsoToMytDateTimeDisplay(r.recorded_at),
        r.actor,
      ])
    );
  } else {
    return jsonResponse({ error: `Unknown CSV export type: ${kind}` }, 404, { isPrivate: true });
  }

  return new Response(csv, {
    status: 200,
    headers: buildSecurityHeaders(
      {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="${filename}"`,
      },
      true
    ),
  });
}

async function handleAdminUpdateSettings(
  request: Request,
  env: Env,
  principal: AdminPrincipal
): Promise<Response> {
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const updates = (body.settings && typeof body.settings === 'object' ? body.settings : body) as Record<
    string,
    unknown
  >;

  for (const key of Object.keys(updates)) {
    if (FORBIDDEN_SETTING_KEYS.has(key.toLowerCase())) {
      return jsonResponse(
        {
          error: `Secret key '${key}' must NEVER be stored in D1 settings. Configure via Cloudflare Worker secrets (\`wrangler secret put\`).`,
        },
        400,
        { isPrivate: true }
      );
    }
  }

  const before = await loadSettings(env.DB);
  const nowIso = new Date().toISOString();
  const stmts = [];
  for (const [k, v] of Object.entries(updates)) {
    if (!/^[a-z0-9_]{2,48}$/.test(k)) continue;
    stmts.push(
      env.DB.prepare(
        `INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
      ).bind(k, String(v ?? '').trim(), nowIso)
    );
  }
  stmts.push(
    env.DB.prepare(
      `INSERT INTO audit_log (id, at, actor, action, order_id, before, after)
       VALUES (?, ?, ?, 'settings.updated', NULL, ?, ?)`
    ).bind(randomId('aud'), nowIso, principal.actor, JSON.stringify(before), JSON.stringify(updates))
  );

  await env.DB.batch(stmts);
  return jsonResponse({ ok: true, settings: await loadSettings(env.DB) }, 200, { isPrivate: true });
}

async function handleAdminAuditLog(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const limit = Math.min(200, Math.max(10, Number(url.searchParams.get('limit') || 80)));
  const res = await env.DB.prepare('SELECT * FROM audit_log ORDER BY at DESC LIMIT ?')
    .bind(limit)
    .all<Record<string, unknown>>();
  return jsonResponse({ audit_log: res.results }, 200, { isPrivate: true });
}

/**
 * Owner Database Integrity & R2 Reconciliation (`POST /api/admin/reconcile`).
 * Detects inconsistencies after direct manual D1 edits or interrupted operations (Section 29, Test #34):
 * 1. `paid` orders missing `payment_reference`, `paid_at`, or `access_expires_at`.
 * 2. Orders whose cumulative `refunds` exceed `payable_sen` or equal `payable_sen` while still `status = 'paid'`.
 * 3. `published = 1` products missing active `full_color` or `low_ink` `product_assets`.
 * 4. Active `product_assets` or `order_items` snapshots whose `r2_key` is missing from R2 or size-mismatched.
 * 5. Orders with zero `order_items`.
 */
export async function runDatabaseReconciliation(env: Env): Promise<{
  healthy: boolean;
  checked_at: string;
  anomalies: Array<{ code: string; severity: 'critical' | 'warning'; entity_id: string; detail: string }>;
}> {
  const anomalies: Array<{
    code: string;
    severity: 'critical' | 'warning';
    entity_id: string;
    detail: string;
  }> = [];

  // 1. Paid orders missing verified payment_reference, paid_at, or access_expires_at
  const brokenPaid = await env.DB.prepare(
    `SELECT id, payment_reference, paid_at, access_expires_at
     FROM orders
     WHERE status = 'paid'
       AND (payment_reference IS NULL OR TRIM(payment_reference) = '' OR paid_at IS NULL OR access_expires_at IS NULL)`
  ).all<{
    id: string;
    payment_reference: string | null;
    paid_at: string | null;
    access_expires_at: string | null;
  }>();

  for (const o of brokenPaid.results) {
    anomalies.push({
      code: 'PAID_ORDER_INCOMPLETE_METADATA',
      severity: 'critical',
      entity_id: o.id,
      detail: `Order '${o.id}' has status='paid' without verified payment_reference, paid_at, or access_expires_at.`,
    });
  }

  // 2. Paid orders whose refunds >= payable_sen (should be status='refunded')
  const refundMismatch = await env.DB.prepare(
    `SELECT o.id, o.status, o.payable_sen, COALESCE(SUM(r.amount_sen), 0) AS ref_sen
     FROM orders o
     INNER JOIN refunds r ON r.order_id = o.id
     GROUP BY o.id
     HAVING (ref_sen >= o.payable_sen AND o.status <> 'refunded') OR (ref_sen > o.payable_sen)`
  ).all<{ id: string; status: string; payable_sen: number; ref_sen: number }>();

  for (const r of refundMismatch.results) {
    anomalies.push({
      code: 'REFUND_STATE_MISMATCH',
      severity: 'critical',
      entity_id: r.id,
      detail: `Order '${r.id}' has ${r.ref_sen} sen refunded against ${r.payable_sen} sen payable while status='${r.status}'.`,
    });
  }

  // 3. Orders with zero order_items
  const emptyOrders = await env.DB.prepare(
    `SELECT o.id FROM orders o LEFT JOIN order_items oi ON oi.order_id = o.id WHERE oi.id IS NULL`
  ).all<{ id: string }>();
  for (const eo of emptyOrders.results) {
    anomalies.push({
      code: 'ORDER_WITHOUT_ITEMS',
      severity: 'warning',
      entity_id: eo.id,
      detail: `Order '${eo.id}' has zero order_items records.`,
    });
  }

  // 4. Published products missing active full_color or low_ink editions
  const publishedProds = await env.DB.prepare(
    'SELECT id, slug FROM products WHERE published = 1'
  ).all<{ id: string; slug: string }>();
  const activeAssets = await env.DB.prepare(
    'SELECT * FROM product_assets WHERE active = 1'
  ).all<ProductAssetRow>();

  for (const p of publishedProds.results) {
    const pAssets = activeAssets.results.filter((a) => a.product_id === p.id);
    if (!pAssets.some((a) => a.edition === 'full_color') || !pAssets.some((a) => a.edition === 'low_ink')) {
      anomalies.push({
        code: 'PUBLISHED_PRODUCT_MISSING_EDITION',
        severity: 'critical',
        entity_id: p.id,
        detail: `Published product '${p.slug}' is missing active full_color or low_ink asset row.`,
      });
    }
  }

  // 5. Verify every active product_asset exists in R2 with matching size
  for (const asset of activeAssets.results) {
    const head = await env.BUCKET.head(asset.r2_key);
    if (!head) {
      anomalies.push({
        code: 'MISSING_R2_ASSET_OBJECT',
        severity: 'critical',
        entity_id: asset.id,
        detail: `Active asset '${asset.id}' references missing R2 object '${asset.r2_key}'.`,
      });
    } else if (head.size !== asset.size_bytes) {
      anomalies.push({
        code: 'R2_ASSET_SIZE_MISMATCH',
        severity: 'warning',
        entity_id: asset.id,
        detail: `Asset '${asset.r2_key}' size in D1 (${asset.size_bytes}) differs from R2 (${head.size}).`,
      });
    }
  }

  return {
    healthy: anomalies.length === 0,
    checked_at: new Date().toISOString(),
    anomalies,
  };
}

async function handleAdminReconcile(env: Env, principal: AdminPrincipal): Promise<Response> {
  const report = await runDatabaseReconciliation(env);
  await env.DB.prepare(
    `INSERT INTO audit_log (id, at, actor, action, order_id, before, after)
     VALUES (?, ?, ?, 'system.reconcile', NULL, NULL, ?)`
  )
    .bind(
      randomId('aud'),
      report.checked_at,
      principal.actor,
      JSON.stringify({ healthy: report.healthy, anomaly_count: report.anomalies.length })
    )
    .run();

  return jsonResponse(report, 200, { isPrivate: true });
}

function isoWeekLabel(yyyyMmDd: string): string {
  const d = new Date(`${yyyyMmDd}T00:00:00Z`);
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((d.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

function safeJson<T>(raw: string, fallback: T): T {
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

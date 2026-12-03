import { authenticateAdminRequest, handleAdminRouter } from './admin.js';
import {
  handleCheckout,
  handleGetProtectedOrder,
  handleProtectedAssetDownload,
  handlePublicCatalog,
  handleSubmitPaymentProof,
} from './checkout-delivery.js';
import { createPrivateWeeklyBackup, handleScheduledTasks } from './scheduled.js';
import type { Env, ExecutionContextLike, ScheduledControllerLike } from './types.js';
import { buildSecurityHeaders, jsonResponse } from './utils.js';

const DEMO_TNG_QR_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 360" width="320" height="360" role="img" aria-label="Demo Touch n Go Merchant QR Placeholder">
  <rect width="320" height="360" rx="18" fill="#ffffff" stroke="#0f5c43" stroke-width="4"/>
  <rect x="16" y="16" width="288" height="44" rx="10" fill="#0f5c43"/>
  <text x="160" y="43" text-anchor="middle" font-family="sans-serif" font-size="14" font-weight="700" fill="#ffffff">TNG eWALLET · QR DEMO UJIAN</text>
  <rect x="50" y="80" width="220" height="220" fill="#f2f6f3" stroke="#132620" stroke-width="3"/>
  <rect x="66" y="96" width="52" height="52" fill="none" stroke="#132620" stroke-width="8"/>
  <rect x="82" y="112" width="20" height="20" fill="#132620"/>
  <rect x="202" y="96" width="52" height="52" fill="none" stroke="#132620" stroke-width="8"/>
  <rect x="218" y="112" width="20" height="20" fill="#132620"/>
  <rect x="66" y="232" width="52" height="52" fill="none" stroke="#132620" stroke-width="8"/>
  <rect x="82" y="248" width="20" height="20" fill="#132620"/>
  <path d="M138 100h16v16h-16zM170 100h16v32h-16zM138 132h32v16h-32zM138 164h48v16h-48zM70 168h48v16H70zM70 200h32v16H70zM122 196h32v32h-32zM170 196h16v48h-16zM202 168h48v16h-48zM218 200h32v32h-32zM154 252h32v32h-32zM202 252h48v32h-48z" fill="#132620"/>
  <text x="160" y="326" text-anchor="middle" font-family="sans-serif" font-size="12" font-weight="700" fill="#b44318">CONTOH SAHAJA — GANTI DI TETAPAN ADMIN</text>
  <text x="160" y="344" text-anchor="middle" font-family="sans-serif" font-size="11" fill="#415850">FALCONX EDU ENTERPRISE</text>
</svg>`;

export default {
  async fetch(request: Request, env: Env, _ctx?: ExecutionContextLike): Promise<Response> {
    try {
      const url = new URL(request.url);
      const { pathname } = url;

      // Reject cross-origin state-mutating browser requests cleanly
      if (request.method === 'OPTIONS') {
        return new Response(null, {
          status: 204,
          headers: buildSecurityHeaders({
            Allow: 'GET, POST, PUT, DELETE, OPTIONS',
          }),
        });
      }

      // 1. Health & Public Catalog API
      if (pathname === '/api/health' && request.method === 'GET') {
        return jsonResponse({ ok: true, service: 'falconx-commerce', runtime: 'cloudflare-workers' });
      }
      if (pathname === '/api/catalog' && request.method === 'GET') {
        return handlePublicCatalog(request, env);
      }

      // 2. Public Checkout
      if (pathname === '/api/checkout' && request.method === 'POST') {
        return handleCheckout(request, env);
      }

      // 3. Protected Customer Order Status, Payment Proof & Private R2 PDF Delivery
      const orderGetMatch = pathname.match(/^\/api\/orders\/([^/]+)$/);
      if (orderGetMatch && request.method === 'GET') {
        return handleGetProtectedOrder(request, env, decodeURIComponent(orderGetMatch[1]));
      }
      const orderProofMatch = pathname.match(/^\/api\/orders\/([^/]+)\/proof$/);
      if (orderProofMatch && request.method === 'POST') {
        return handleSubmitPaymentProof(request, env, decodeURIComponent(orderProofMatch[1]));
      }
      const orderDownloadMatch = pathname.match(/^\/api\/orders\/([^/]+)\/download\/([^/]+)$/);
      if (orderDownloadMatch && request.method === 'GET') {
        return handleProtectedAssetDownload(
          request,
          env,
          decodeURIComponent(orderDownloadMatch[1]),
          decodeURIComponent(orderDownloadMatch[2])
        );
      }

      // 4. Admin Backup Endpoints + Full Merchant Admin Router
      if (pathname === '/api/admin/backups' && request.method === 'GET') {
        const auth = await authenticateAdminRequest(request, env, false);
        if (!auth.ok) return auth.response;
        const rows = await env.DB.prepare(
          'SELECT * FROM backups_manifest ORDER BY created_at DESC LIMIT 20'
        ).all();
        return jsonResponse({ backups: rows.results }, 200, { isPrivate: true });
      }
      if (pathname === '/api/admin/backups/run' && request.method === 'POST') {
        const auth = await authenticateAdminRequest(request, env, true);
        if (!auth.ok) return auth.response;
        const res = await createPrivateWeeklyBackup(env);
        return jsonResponse({ ok: true, backup: res }, 201, { isPrivate: true });
      }
      if (pathname.startsWith('/api/admin/')) {
        return handleAdminRouter(request, env, pathname);
      }

      // 5. Strictly Allowlisted Public Preview & QR Object Route (`/r2-public/*`)
      // Paid PDFs (`products/...`) and private backups (`backups/...`) are HARD-BLOCKED here!
      if (pathname.startsWith('/r2-public/')) {
        return handlePublicR2Asset(pathname.slice('/r2-public/'.length), env);
      }

      // Block any direct probing of `/products/...` or `/backups/...`
      if (pathname.startsWith('/products/') || pathname.startsWith('/backups/')) {
        return jsonResponse(
          { error: 'Private digital assets are never publicly accessible.' },
          403,
          { isPrivate: true }
        );
      }

      // Unknown `/api/*` route
      if (pathname.startsWith('/api/')) {
        return jsonResponse({ error: 'API route not found.' }, 404, { isPrivate: true });
      }

      // 6. Serve Same-Origin Frontend SPA via Cloudflare Workers Static Assets
      if (env.ASSETS) {
        const assetRes = await env.ASSETS.fetch(request);
        const isPrivatePage = pathname.startsWith('/order/') || pathname.startsWith('/admin');
        const securedHeaders = buildSecurityHeaders({}, isPrivatePage);
        assetRes.headers.forEach((value, key) => {
          if (!securedHeaders.has(key)) {
            securedHeaders.set(key, value);
          }
        });
        if (isPrivatePage) {
          securedHeaders.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');
          securedHeaders.set('Referrer-Policy', 'no-referrer');
          securedHeaders.set('X-Robots-Tag', 'noindex, nofollow');
        }
        return new Response(assetRes.body, {
          status: assetRes.status,
          headers: securedHeaders,
        });
      }

      return jsonResponse({ error: 'Static assets binding not configured.' }, 404);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Internal server error';
      return jsonResponse({ error: 'Ralat dalaman pelayan.', detail: msg }, 500, {
        isPrivate: true,
      });
    }
  },

  async scheduled(
    controller: ScheduledControllerLike,
    env: Env,
    ctx?: ExecutionContextLike
  ): Promise<void> {
    const promise = handleScheduledTasks(controller, env);
    if (ctx?.waitUntil) {
      ctx.waitUntil(promise);
    } else {
      await promise;
    }
  },
};

async function handlePublicR2Asset(rawKey: string, env: Env): Promise<Response> {
  let decodedKey = '';
  try {
    decodedKey = decodeURIComponent(rawKey);
  } catch {
    return jsonResponse({ error: 'Malformed asset path.' }, 400, { isPrivate: true });
  }

  if (
    decodedKey.includes('..') ||
    (!decodedKey.startsWith('public-previews/') && !decodedKey.startsWith('public-qr/'))
  ) {
    return jsonResponse(
      { error: 'Forbidden: only public-previews/* and public-qr/* are publicly servable.' },
      403,
      { isPrivate: true }
    );
  }

  // Built-in default demo TNG QR fallback if merchant hasn't uploaded a custom QR yet
  if (decodedKey === 'public-qr/demo-tng-qr.svg') {
    const existing = await env.BUCKET.get(decodedKey);
    if (!existing) {
      return new Response(DEMO_TNG_QR_SVG, {
        status: 200,
        headers: buildSecurityHeaders({
          'Content-Type': 'image/svg+xml; charset=utf-8',
          'Cache-Control': 'public, max-age=300',
        }),
      });
    }
  }

  // Defense in depth: verify key is NOT registered as a paid asset in `product_assets`
  const paidCheck = await env.DB.prepare('SELECT id FROM product_assets WHERE r2_key = ? LIMIT 1')
    .bind(decodedKey)
    .first<{ id: string }>();
  if (paidCheck) {
    return jsonResponse({ error: 'Paid asset cannot be served from public route.' }, 403, {
      isPrivate: true,
    });
  }

  const obj = await env.BUCKET.get(decodedKey);
  if (!obj) {
    return jsonResponse({ error: 'Public preview image not found.' }, 404);
  }

  return new Response(obj.body, {
    status: 200,
    headers: buildSecurityHeaders({
      'Content-Type': obj.httpMetadata?.contentType || 'application/octet-stream',
      'Cache-Control': obj.httpMetadata?.cacheControl || 'public, max-age=3600',
      ETag: obj.etag,
    }),
  });
}

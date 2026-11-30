import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { buildDeliverableBundle } from '../scripts/package-deliverables.js';
import { sha256Hex } from '../worker/crypto.js';
import worker from '../worker/index.js';
import {
  createBootstrappedLocalEnv,
  SqliteD1Database,
} from '../worker/local-runtime.js';
import {
  type BackupSnapshotPayload,
  restoreBackupIntoIsolatedDatabase,
} from '../worker/scheduled.js';
import type { AssetsFetcher, Env } from '../worker/types.js';
import { buildDemoPdfBytes } from '../worker/utils.js';

function buildMinimalValidPdf(label: string): Uint8Array<ArrayBuffer> {
  const raw = buildDemoPdfBytes(label, 'Test Edition', 1);
  return new Uint8Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength)) as Uint8Array<ArrayBuffer>;
}

const TEST_DIR = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(TEST_DIR, '..');
const DIST_CLIENT = path.join(PROJECT_ROOT, 'dist', 'client');

function createDistAssetsFetcher(): AssetsFetcher {
  return {
    async fetch(req: Request): Promise<Response> {
      const url = new URL(req.url);
      let rel = decodeURIComponent(url.pathname).replace(/^\/+/, '');
      if (!rel) rel = 'index.html';
      const candidate = path.resolve(DIST_CLIENT, rel);
      if (
        candidate.startsWith(DIST_CLIENT) &&
        fs.existsSync(candidate) &&
        fs.statSync(candidate).isFile()
      ) {
        return new Response(fs.readFileSync(candidate), { status: 200 });
      }
      return new Response(fs.readFileSync(path.join(DIST_CLIENT, 'index.html')), {
        status: 200,
        headers: { 'Content-Type': 'text/html; charset=utf-8' },
      });
    },
  };
}

function extractSetCookiePair(res: Response): string {
  const raw = res.headers.get('set-cookie') || '';
  return raw.split(';')[0] || '';
}

async function loginAdmin(env: Env, passphrase = 'test-owner-secret-passphrase') {
  const res = await worker.fetch(
    new Request('https://falconx.test/api/admin/login', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'CF-Connecting-IP': '198.51.100.1',
      },
      body: JSON.stringify({ passphrase, actor_label: 'owner-qa' }),
    }),
    env
  );
  assert.equal(res.status, 200, 'Expected admin login 200');
  const body = (await res.json()) as { csrf_token: string };
  const cookie = extractSetCookiePair(res);
  return { cookie, csrfToken: body.csrf_token };
}

function adminHeaders(auth: { cookie: string; csrfToken: string }, extra: Record<string, string> = {}) {
  return {
    Cookie: auth.cookie,
    'X-CSRF-Token': auth.csrfToken,
    'X-Requested-With': 'FalconX-Admin',
    ...extra,
  };
}

describe('FalconX Commerce — Mandatory Acceptance Tests (#1–#39)', () => {
  it('Tests #1, #2, #3: Storefront responsive shell, BM/EN catalog, age/theme filters, and strict public/private R2 isolation', async () => {
    const { env, db } = await createBootstrappedLocalEnv({
      projectRoot: PROJECT_ROOT,
      adminPassphrase: 'test-owner-secret-passphrase',
    });
    env.ASSETS = createDistAssetsFetcher();

    try {
      // #1: Storefront HTML & responsive CSS breakpoints
      const homeRes = await worker.fetch(new Request('https://falconx.test/'), env);
      assert.equal(homeRes.status, 200);
      const homeHtml = await homeRes.text();
      assert.match(homeHtml, /viewport/);
      const cssSource = fs.readFileSync(
        path.join(PROJECT_ROOT, 'src', 'styles', 'falconx-commerce.css'),
        'utf8'
      );
      assert.match(cssSource, /@media \(min-width: 680px\)/);
      assert.match(cssSource, /@media \(min-width: 920px\)/);
      assert.match(cssSource, /min-height: 44px/);

      // #2 & #3: Public catalog exposes BM/EN metadata, age/theme fields, and ZERO private R2 keys
      const catRes = await worker.fetch(new Request('https://falconx.test/api/catalog'), env);
      assert.equal(catRes.status, 200);
      const catRaw = await catRes.text();
      assert.equal(catRaw.includes('products/mission-mars-demo'), false, 'Private R2 key must never leak in public catalog');
      const cat = JSON.parse(catRaw) as {
        shop: { whatsapp_number: string; currency: string };
        products: Array<{
          id: string;
          age_min: number;
          age_max: number;
          theme: string;
          is_demo: boolean;
          editions_included: string[];
        }>;
      };
      assert.equal(cat.shop.whatsapp_number, '60174846608');
      assert.equal(cat.shop.currency, 'MYR');
      assert.equal(cat.products.length, 1);
      assert.equal(cat.products[0].is_demo, true);
      assert.deepEqual(cat.products[0].editions_included, ['full_color', 'low_ink']);
    } finally {
      db.raw.close();
    }
  });

  it('Tests #4, #5, #6, #7: Single & multi-product integer-sen checkout, request_key idempotency, Turnstile block, and IP rate limit', async () => {
    const { env, db } = await createBootstrappedLocalEnv({
      projectRoot: PROJECT_ROOT,
      adminPassphrase: 'test-owner-secret-passphrase',
    });

    try {
      const admin = await loginAdmin(env);

      // Upload required PDFs and publish second book ('prod_plan_hari_pertama', 1900 sen) for multi-product cart test
      for (const edition of ['full_color', 'low_ink'] as const) {
        const fd = new FormData();
        const pdfBytes = buildMinimalValidPdf(`First Day ${edition}`);
        fd.set('file', new File([pdfBytes], `${edition}.pdf`, { type: 'application/pdf' }));
        fd.set('kind', 'edition_pdf');
        fd.set('product_id', 'prod_plan_hari_pertama');
        fd.set('edition', edition);
        const upRes = await worker.fetch(
          new Request('https://falconx.test/api/admin/uploads/direct', {
            method: 'POST',
            headers: adminHeaders(admin),
            body: fd,
          }),
          env
        );
        assert.equal(upRes.status, 201);
      }

      const pubRes = await worker.fetch(
        new Request('https://falconx.test/api/admin/products/prod_plan_hari_pertama/publish', {
          method: 'POST',
          headers: adminHeaders(admin, { 'Content-Type': 'application/json' }),
          body: JSON.stringify({ published: true }),
        }),
        env
      );
      assert.equal(pubRes.status, 200);

      // #4a: Single-product checkout (1500 sen) + #5: Idempotent retry with identical request_key
      const singlePayload = {
        request_key: 'idem_req_single_00001',
        customer_name: 'Puan Siti Aminah',
        customer_phone: '012-345 6789',
        customer_email: 'siti@example.com',
        product_ids: ['prod_demo_mars'],
        turnstile_token: 'local-pass-token',
      };

      const res1 = await worker.fetch(
        new Request('https://falconx.test/api/checkout', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '203.0.113.10' },
          body: JSON.stringify(singlePayload),
        }),
        env
      );
      assert.equal(res1.status, 201);
      const order1 = (await res1.json()) as {
        order_id: string;
        payable_sen: number;
        status_token: string;
        replayed_idempotent: boolean;
      };
      assert.equal(order1.payable_sen, 1500);
      assert.equal(order1.replayed_idempotent, false);

      // #5: Retry with exact same request_key -> returns 200, same order_id & recoverable status_token, zero duplicate rows
      const resRetry = await worker.fetch(
        new Request('https://falconx.test/api/checkout', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '203.0.113.10' },
          body: JSON.stringify(singlePayload),
        }),
        env
      );
      assert.equal(resRetry.status, 200);
      const orderRetry = (await resRetry.json()) as typeof order1;
      assert.equal(orderRetry.order_id, order1.order_id);
      assert.equal(orderRetry.status_token, order1.status_token);
      assert.equal(orderRetry.replayed_idempotent, true);

      // Reuse same request_key with DIFFERENT cart -> 409 Conflict
      const resMismatch = await worker.fetch(
        new Request('https://falconx.test/api/checkout', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '203.0.113.10' },
          body: JSON.stringify({
            ...singlePayload,
            product_ids: ['prod_demo_mars', 'prod_plan_hari_pertama'],
          }),
        }),
        env
      );
      assert.equal(resMismatch.status, 409);

      // #4b: Multi-product checkout (1500 + 1900 = 3400 sen)
      const resMulti = await worker.fetch(
        new Request('https://falconx.test/api/checkout', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '203.0.113.11' },
          body: JSON.stringify({
            request_key: 'idem_req_multi_000002',
            customer_name: 'Encik Hafiz',
            customer_phone: '+6017-8889999',
            product_ids: ['prod_demo_mars', 'prod_plan_hari_pertama'],
            turnstile_token: 'local-pass-token',
          }),
        }),
        env
      );
      assert.equal(resMulti.status, 201);
      const multiData = (await resMulti.json()) as { payable_sen: number; payable_display: string };
      assert.equal(multiData.payable_sen, 3400);
      assert.equal(multiData.payable_display, 'RM34.00');

      // #6: Turnstile failure blocks checkout and creates 0 orders
      const strictTurnstileEnv: Env = {
        ...env,
        TURNSTILE_SECRET_KEY: 'live_secret_key_requiring_siteverify',
        CUSTOM_FETCH: async () =>
          new Response(JSON.stringify({ success: false, 'error-codes': ['invalid-input-response'] }), {
            status: 200,
          }),
      };
      const turnstileFailRes = await worker.fetch(
        new Request('https://falconx.test/api/checkout', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '203.0.113.12' },
          body: JSON.stringify({
            request_key: 'idem_turnstile_blocked_01',
            customer_name: 'Bot Attempt',
            customer_phone: '0123456789',
            product_ids: ['prod_demo_mars'],
            turnstile_token: 'forged-token',
          }),
        }),
        strictTurnstileEnv
      );
      assert.equal(turnstileFailRes.status, 403);
      const blockedCheck = await env.DB.prepare('SELECT id FROM orders WHERE request_key = ?')
        .bind('idem_turnstile_blocked_01')
        .first();
      assert.equal(blockedCheck, null);

      // #7: Server-side checkout rate limiting blocks repeated abuse (>20/min per IP)
      let hit429 = false;
      for (let i = 0; i < 23; i++) {
        const r = await worker.fetch(
          new Request('https://falconx.test/api/checkout', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '203.0.113.99' },
            body: JSON.stringify({
              request_key: `idem_flood_key_${String(i).padStart(6, '0')}`,
              customer_name: 'Flood Tester',
              customer_phone: '0123456789',
              product_ids: ['prod_demo_mars'],
              turnstile_token: 'local-pass-token',
            }),
          }),
          env
        );
        if (r.status === 429) {
          hit429 = true;
          break;
        }
      }
      assert.equal(hit429, true, 'Expected 429 rate-limit response on checkout flood');
    } finally {
      db.raw.close();
    }
  });

  it('Tests #8–#19 & #30: Payment QR/WhatsApp, Telegram proof alert, unpaid/tampered/public R2 blocks, confirm paid, duplicate ref block, Range sessions, limit reset, expiry extend, and link regeneration', async () => {
    const telegramCalls: Array<{ url: string; body: string }> = [];
    const { env, db } = await createBootstrappedLocalEnv({
      projectRoot: PROJECT_ROOT,
      adminPassphrase: 'test-owner-secret-passphrase',
    });
    env.ASSETS = createDistAssetsFetcher();
    env.TELEGRAM_BOT_TOKEN = 'test_tg_bot_token_secret_999';
    env.CUSTOM_FETCH = async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('api.telegram.org')) {
        telegramCalls.push({ url, body: String(init?.body || '') });
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }
      return new Response(JSON.stringify({ success: true }), { status: 200 });
    };

    try {
      const admin = await loginAdmin(env);
      await worker.fetch(
        new Request('https://falconx.test/api/admin/settings', {
          method: 'PUT',
          headers: adminHeaders(admin, { 'Content-Type': 'application/json' }),
          body: JSON.stringify({
            settings: {
              telegram_chat_id: '123456789',
              tng_payment_link: 'https://payment.tngdigital.com.my/sc/bDLnDemo',
            },
          }),
        }),
        env
      );

      // Create customer order
      const createRes = await worker.fetch(
        new Request('https://falconx.test/api/checkout', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '198.51.100.25' },
          body: JSON.stringify({
            request_key: 'idem_lifecycle_order_001',
            customer_name: 'Puan Nurul Izzah',
            customer_phone: '019-2233445',
            product_ids: ['prod_demo_mars'],
            turnstile_token: 'pass',
          }),
        }),
        env
      );
      assert.equal(createRes.status, 201);
      const created = (await createRes.json()) as { order_id: string; status_token: string };

      // #8 & #30: Protected order status exchange, QR image, payment link, WhatsApp proof link, and privacy headers
      const statusRes = await worker.fetch(
        new Request(
          `https://falconx.test/api/orders/${created.order_id}?t=${encodeURIComponent(created.status_token)}`
        ),
        env
      );
      assert.equal(statusRes.status, 200);
      assert.equal(statusRes.headers.get('referrer-policy'), 'no-referrer');
      assert.match(statusRes.headers.get('cache-control') || '', /no-store/);
      assert.equal(statusRes.headers.get('x-robots-tag'), 'noindex, nofollow');
      const customerCookie = extractSetCookiePair(statusRes);
      assert.ok(customerCookie.startsWith('fx_ord_'), 'Expected signed HttpOnly order cookie');

      const statusData = (await statusRes.json()) as {
        order: { payable_display: string; downloads_unlocked: boolean };
        items: Array<{ assets: Array<{ asset_id: string; edition: string }> }>;
        payment: { tng_qr_url: string; tng_payment_link: string; whatsapp_proof_url: string };
      };
      assert.equal(statusData.order.payable_display, 'RM15.00');
      assert.equal(statusData.order.downloads_unlocked, false);
      assert.equal(statusData.payment.tng_payment_link, 'https://payment.tngdigital.com.my/sc/bDLnDemo');
      assert.match(statusData.payment.whatsapp_proof_url, /^https:\/\/wa\.me\/60174846608\?text=/);
      assert.match(decodeURIComponent(statusData.payment.whatsapp_proof_url), new RegExp(created.order_id));

      // Verify QR public endpoint works while private R2 keys (#12) are strictly blocked
      const qrRes = await worker.fetch(
        new Request(`https://falconx.test${statusData.payment.tng_qr_url}`),
        env
      );
      assert.equal(qrRes.status, 200);

      for (const forbiddenPath of [
        '/r2-public/products/mission-mars-demo/v1/full-color.pdf',
        '/r2-public/backups/d1-snapshot.json',
        '/r2-public/public-previews/../../products/mission-mars-demo/v1/full-color.pdf',
        '/products/mission-mars-demo/v1/full-color.pdf',
      ]) {
        const blockRes = await worker.fetch(new Request(`https://falconx.test${forbiddenPath}`), env);
        assert.equal(blockRes.status, 403, `Expected 403 for ${forbiddenPath}`);
      }

      // #30: HTML route `/order/:id` also sets no-referrer, no-store, noindex
      const htmlOrderRes = await worker.fetch(
        new Request(`https://falconx.test/order/${created.order_id}`),
        env
      );
      assert.equal(htmlOrderRes.headers.get('referrer-policy'), 'no-referrer');
      assert.match(htmlOrderRes.headers.get('cache-control') || '', /no-store/);
      assert.equal(htmlOrderRes.headers.get('x-robots-tag'), 'noindex, nofollow');

      // #11: Wrong, missing, or tampered token -> denied with neutral recovery & zero leaked PII
      for (const badUrl of [
        `https://falconx.test/api/orders/${created.order_id}`,
        `https://falconx.test/api/orders/${created.order_id}?t=tampered_wrong_token_value`,
        `https://falconx.test/api/orders/FX-NONEXISTENT-9999?t=tampered_wrong_token_value`,
      ]) {
        const badRes = await worker.fetch(new Request(badUrl), env);
        assert.equal(badRes.status, 404);
        const badRaw = await badRes.text();
        assert.equal(badRaw.includes('Nurul Izzah'), false, 'Neutral recovery must never leak customer name');
        assert.equal(badRaw.includes('60192233445'), false, 'Neutral recovery must never leak customer phone');
        assert.match(badRaw, /wa\.me\/60174846608/);
      }

      // #10: Attempt download BEFORE merchant confirmation -> denied (pending_payment)
      const fullColorAssetId = statusData.items[0].assets.find((a) => a.edition === 'full_color')!.asset_id;
      const lowInkAssetId = statusData.items[0].assets.find((a) => a.edition === 'low_ink')!.asset_id;

      const prePaidDl1 = await worker.fetch(
        new Request(`https://falconx.test/api/orders/${created.order_id}/download/${fullColorAssetId}`, {
          headers: { Cookie: customerCookie },
        }),
        env
      );
      assert.equal(prePaidDl1.status, 403);

      // #9: Submit "Saya Dah Hantar Bukti" -> status becomes `proof_submitted` + Telegram notification sent
      const tgBefore = telegramCalls.length;
      const proofRes = await worker.fetch(
        new Request(`https://falconx.test/api/orders/${created.order_id}/proof`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Cookie: customerCookie },
          body: JSON.stringify({ customer_reference: 'CUST-CLAIMED-REF-888' }),
        }),
        env
      );
      assert.equal(proofRes.status, 200);
      const proofJson = (await proofRes.json()) as { status: string };
      assert.equal(proofJson.status, 'proof_submitted');
      assert.ok(telegramCalls.length > tgBefore, 'Expected Telegram Bot API notification on proof_submitted');

      // Verify customer_submitted_reference did NOT populate verified payment_reference, and download is STILL denied (#10)
      const rowAfterProof = await env.DB.prepare('SELECT * FROM orders WHERE id = ?')
        .bind(created.order_id)
        .first<{ customer_submitted_reference: string; payment_reference: string | null }>();
      assert.equal(rowAfterProof?.customer_submitted_reference, 'CUST-CLAIMED-REF-888');
      assert.equal(rowAfterProof?.payment_reference, null);

      const prePaidDl2 = await worker.fetch(
        new Request(`https://falconx.test/api/orders/${created.order_id}/download/${fullColorAssetId}`, {
          headers: { Cookie: customerCookie },
        }),
        env
      );
      assert.equal(prePaidDl2.status, 403);

      // #13: Confirm payment from merchant admin
      const confirmRes = await worker.fetch(
        new Request(`https://falconx.test/api/admin/orders/${created.order_id}/action`, {
          method: 'POST',
          headers: adminHeaders(admin, { 'Content-Type': 'application/json' }),
          body: JSON.stringify({
            action: 'confirm_paid',
            payment_reference: 'TNG-VERIFIED-20261130-001',
            notes: 'Disemak dalam aplikasi TNG Merchant.',
          }),
        }),
        env
      );
      assert.equal(confirmRes.status, 200);

      // #14: Attempt duplicate payment_reference on another order -> blocked (409)
      const secondOrderRes = await worker.fetch(
        new Request('https://falconx.test/api/checkout', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '198.51.100.26' },
          body: JSON.stringify({
            request_key: 'idem_second_dup_ref_002',
            customer_name: 'Encik Azlan',
            customer_phone: '013-7778888',
            product_ids: ['prod_demo_mars'],
            turnstile_token: 'pass',
          }),
        }),
        env
      );
      const secondOrder = (await secondOrderRes.json()) as { order_id: string };
      const dupConfirmRes = await worker.fetch(
        new Request(`https://falconx.test/api/admin/orders/${secondOrder.order_id}/action`, {
          method: 'POST',
          headers: adminHeaders(admin, { 'Content-Type': 'application/json' }),
          body: JSON.stringify({
            action: 'confirm_paid',
            payment_reference: 'TNG-VERIFIED-20261130-001',
          }),
        }),
        env
      );
      assert.equal(dupConfirmRes.status, 409, 'Duplicate payment_reference must be rejected with 409');

      // #15: Download BOTH Full Color Edition and Low Ink Edition after merchant confirmation
      for (const assetId of [fullColorAssetId, lowInkAssetId]) {
        const dlRes = await worker.fetch(
          new Request(`https://falconx.test/api/orders/${created.order_id}/download/${assetId}`, {
            headers: {
              Cookie: customerCookie,
              'CF-Connecting-IP': '198.51.100.25',
              'User-Agent': 'MobileSafari/18.0',
            },
          }),
          env
        );
        assert.equal(dlRes.status, 200);
        assert.equal(dlRes.headers.get('content-type'), 'application/pdf');
        assert.equal(dlRes.headers.get('referrer-policy'), 'no-referrer');
        assert.match(dlRes.headers.get('cache-control') || '', /no-store/);
        const bytes = new Uint8Array(await dlRes.arrayBuffer());
        assert.equal(new TextDecoder().decode(bytes.slice(0, 8)), '%PDF-1.4');
      }

      // #16: Multiple HTTP Range requests in the same 10-minute session return 206 Partial Content
      // and consume ONLY ONE download session!
      for (const rangeSpec of ['bytes=0-15', 'bytes=16-31', 'bytes=32-63', 'bytes=64-95']) {
        const rangeRes = await worker.fetch(
          new Request(`https://falconx.test/api/orders/${created.order_id}/download/${fullColorAssetId}`, {
            headers: {
              Cookie: customerCookie,
              Range: rangeSpec,
              'CF-Connecting-IP': '198.51.100.25',
              'User-Agent': 'MobileSafari/18.0',
            },
          }),
          env
        );
        assert.equal(rangeRes.status, 206);
        assert.match(rangeRes.headers.get('content-range') || '', /^bytes \d+-\d+\/\d+$/);
      }

      const sessionCountRow = await env.DB.prepare(
        'SELECT COUNT(*) AS cnt FROM download_sessions WHERE order_id = ? AND asset_id = ?'
      )
        .bind(created.order_id, fullColorAssetId)
        .first<{ cnt: number }>();
      assert.equal(
        Number(sessionCountRow?.cnt),
        1,
        'Full PDF fetch + 4 Range requests from same client within 10m must consume only 1 session'
      );

      // #17: Exceed download limit (10 sessions), verify 403 block, then reset from admin and download again
      for (let s = 2; s <= 10; s++) {
        const dlS = await worker.fetch(
          new Request(`https://falconx.test/api/orders/${created.order_id}/download/${fullColorAssetId}`, {
            headers: {
              Cookie: customerCookie,
              'CF-Connecting-IP': `198.51.100.${50 + s}`,
              'User-Agent': `Device-${s}`,
            },
          }),
          env
        );
        assert.equal(dlS.status, 200);
      }
      const dl11Blocked = await worker.fetch(
        new Request(`https://falconx.test/api/orders/${created.order_id}/download/${fullColorAssetId}`, {
          headers: {
            Cookie: customerCookie,
            'CF-Connecting-IP': '198.51.100.200',
            'User-Agent': 'Device-11',
          },
        }),
        env
      );
      assert.equal(dl11Blocked.status, 429, '11th distinct download session must be blocked (429)');

      const resetRes = await worker.fetch(
        new Request(`https://falconx.test/api/admin/orders/${created.order_id}/action`, {
          method: 'POST',
          headers: adminHeaders(admin, { 'Content-Type': 'application/json' }),
          body: JSON.stringify({ action: 'reset_downloads' }),
        }),
        env
      );
      assert.equal(resetRes.status, 200);

      const dlAfterReset = await worker.fetch(
        new Request(`https://falconx.test/api/orders/${created.order_id}/download/${fullColorAssetId}`, {
          headers: { Cookie: customerCookie, 'CF-Connecting-IP': '198.51.100.200' },
        }),
        env
      );
      assert.equal(dlAfterReset.status, 200, 'Download must succeed after merchant resets allowance');

      // #18: Expire access window, verify 403 block, then extend from admin and download again
      await env.DB.prepare('UPDATE orders SET access_expires_at = ? WHERE id = ?')
        .bind('2020-01-01T00:00:00.000Z', created.order_id)
        .run();

      const expiredAccessDl = await worker.fetch(
        new Request(`https://falconx.test/api/orders/${created.order_id}/download/${fullColorAssetId}`, {
          headers: { Cookie: customerCookie },
        }),
        env
      );
      assert.equal(expiredAccessDl.status, 403);

      const extendRes = await worker.fetch(
        new Request(`https://falconx.test/api/admin/orders/${created.order_id}/action`, {
          method: 'POST',
          headers: adminHeaders(admin, { 'Content-Type': 'application/json' }),
          body: JSON.stringify({ action: 'extend_access', extra_days: 30 }),
        }),
        env
      );
      assert.equal(extendRes.status, 200);

      const dlAfterExtend = await worker.fetch(
        new Request(`https://falconx.test/api/orders/${created.order_id}/download/${fullColorAssetId}`, {
          headers: { Cookie: customerCookie },
        }),
        env
      );
      assert.equal(dlAfterExtend.status, 200);

      // #19: Regenerate lost customer link -> old token AND old cookie immediately stop working; new link works
      const regenRes = await worker.fetch(
        new Request(`https://falconx.test/api/admin/orders/${created.order_id}/action`, {
          method: 'POST',
          headers: adminHeaders(admin, { 'Content-Type': 'application/json' }),
          body: JSON.stringify({ action: 'regenerate_link' }),
        }),
        env
      );
      assert.equal(regenRes.status, 200);
      const regenData = (await regenRes.json()) as {
        new_status_token: string;
        new_status_url: string;
        whatsapp_recovery_url: string;
      };
      assert.ok(regenData.new_status_token && regenData.new_status_token !== created.status_token);
      assert.match(regenData.whatsapp_recovery_url, /^https:\/\/wa\.me\/60192233445/);

      const oldTokenRes = await worker.fetch(
        new Request(
          `https://falconx.test/api/orders/${created.order_id}?t=${encodeURIComponent(created.status_token)}`
        ),
        env
      );
      assert.equal(oldTokenRes.status, 404, 'Revoked old URL token must fail');

      const oldCookieDl = await worker.fetch(
        new Request(`https://falconx.test/api/orders/${created.order_id}/download/${fullColorAssetId}`, {
          headers: { Cookie: customerCookie },
        }),
        env
      );
      assert.equal(oldCookieDl.status, 404, 'Revoked old session cookie must fail');

      const newTokenExchange = await worker.fetch(
        new Request(
          `https://falconx.test/api/orders/${created.order_id}?t=${encodeURIComponent(regenData.new_status_token)}`
        ),
        env
      );
      assert.equal(newTokenExchange.status, 200);
      const newCookie = extractSetCookiePair(newTokenExchange);
      const newDl = await worker.fetch(
        new Request(`https://falconx.test/api/orders/${created.order_id}/download/${fullColorAssetId}`, {
          headers: { Cookie: newCookie },
        }),
        env
      );
      assert.equal(newDl.status, 200);
    } finally {
      db.raw.close();
    }
  });

  it('Tests #20, #21, #22, #27, #28: Cancel, Refund + Reports deduction, Cron expiry preserving proof_submitted, MYT timezone midnight boundary, and CSV formula sanitization', async () => {
    const { env, db } = await createBootstrappedLocalEnv({
      projectRoot: PROJECT_ROOT,
      adminPassphrase: 'test-owner-secret-passphrase',
    });

    try {
      const admin = await loginAdmin(env);

      async function createTestOrder(key: string, name: string, phone: string) {
        const r = await worker.fetch(
          new Request('https://falconx.test/api/checkout', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '198.51.100.70' },
            body: JSON.stringify({
              request_key: key,
              customer_name: name,
              customer_phone: phone,
              product_ids: ['prod_demo_mars'],
              turnstile_token: 'pass',
            }),
          }),
          env
        );
        return (await r.json()) as { order_id: string; status_token: string };
      }

      // #20: Cancel order -> downloads remain blocked
      const ordCancel = await createTestOrder('idem_cancel_order_001', 'Encik Farid', '012-9001001');
      const cancelAct = await worker.fetch(
        new Request(`https://falconx.test/api/admin/orders/${ordCancel.order_id}/action`, {
          method: 'POST',
          headers: adminHeaders(admin, { 'Content-Type': 'application/json' }),
          body: JSON.stringify({ action: 'cancel', notes: 'Dibatalkan atas permintaan pelanggan' }),
        }),
        env
      );
      assert.equal(cancelAct.status, 200);
      const cancelDl = await worker.fetch(
        new Request(
          `https://falconx.test/api/orders/${ordCancel.order_id}/download/asset_demo_mars_color_v1?t=${encodeURIComponent(ordCancel.status_token)}`
        ),
        env
      );
      assert.equal(cancelDl.status, 403);

      // #21 & #27 & #28: Paid orders, MYT midnight boundary (`2026-11-29T17:30:00Z` = `2026-11-30 01:30 MYT`),
      // Refund revocation, and CSV formula-injection sanitization (`=CMD...`)
      const ordMyt = await createTestOrder(
        'idem_myt_formula_002',
        "=CMD|' /C calc'!A0",
        '012-9001002'
      );
      await worker.fetch(
        new Request(`https://falconx.test/api/admin/orders/${ordMyt.order_id}/action`, {
          method: 'POST',
          headers: adminHeaders(admin, { 'Content-Type': 'application/json' }),
          body: JSON.stringify({
            action: 'confirm_paid',
            payment_reference: 'TNG-MYT-REF-001',
            notes: '+SUM(A1:A9)',
          }),
        }),
        env
      );
      // Pin paid_at to 2026-11-29T17:30:00.000Z -> UTC date is Nov 29, MYT date is Nov 30 (01:30 AM)!
      await env.DB.prepare('UPDATE orders SET paid_at = ?, created_at = ? WHERE id = ?')
        .bind('2026-11-29T17:30:00.000Z', '2026-11-29T17:15:00.000Z', ordMyt.order_id)
        .run();

      const repNov29 = await (
        await worker.fetch(
          new Request('https://falconx.test/api/admin/reports?from=2026-11-29&to=2026-11-29', {
            headers: adminHeaders(admin),
          }),
          env
        )
      ).json();
      assert.equal(
        repNov29.summary.gross_sales_sen,
        0,
        '2026-11-29T17:30Z is 01:30 AM Nov 30 MYT and must NOT count in Nov 29 MYT'
      );

      const repNov30BeforeRefund = await (
        await worker.fetch(
          new Request('https://falconx.test/api/admin/reports?from=2026-11-30&to=2026-11-30', {
            headers: adminHeaders(admin),
          }),
          env
        )
      ).json();
      assert.equal(repNov30BeforeRefund.summary.gross_sales_sen, 1500);
      assert.equal(repNov30BeforeRefund.summary.net_revenue_sen, 1500);

      // #28: Export all 5 CSV reports and verify formula-injection sanitization
      for (const csvKind of ['orders', 'sales', 'products', 'customers', 'refunds']) {
        const csvRes = await worker.fetch(
          new Request(
            `https://falconx.test/api/admin/exports/${csvKind}.csv?from=2026-11-29&to=2026-11-30`,
            { headers: adminHeaders(admin) }
          ),
          env
        );
        assert.equal(csvRes.status, 200);
        assert.match(csvRes.headers.get('content-type') || '', /text\/csv/);
        const csvBody = await csvRes.text();
        if (csvKind === 'orders' || csvKind === 'customers') {
          assert.equal(
            csvBody.includes("'=CMD|' /C calc'!A0"),
            true,
            `Expected formula-sanitized '=CMD cell in ${csvKind}.csv`
          );
          assert.equal(
            csvBody.includes(",=CMD|' /C calc'!A0"),
            false,
            `Raw unsanitized =CMD formula must never appear in ${csvKind}.csv`
          );
        }
      }

      // #21: Record full refund -> downloads stop immediately + net_revenue_sen updates
      const refundAct = await worker.fetch(
        new Request(`https://falconx.test/api/admin/orders/${ordMyt.order_id}/action`, {
          method: 'POST',
          headers: adminHeaders(admin, { 'Content-Type': 'application/json' }),
          body: JSON.stringify({
            action: 'record_refund',
            amount_sen: 1500,
            reason: 'Bayaran dua kali tidak sengaja',
            refund_reference: 'TNG-REFUND-991',
          }),
        }),
        env
      );
      assert.equal(refundAct.status, 200);
      await env.DB.prepare('UPDATE refunds SET recorded_at = ? WHERE order_id = ?')
        .bind('2026-11-30T02:00:00.000Z', ordMyt.order_id)
        .run();

      const refundedDl = await worker.fetch(
        new Request(
          `https://falconx.test/api/orders/${ordMyt.order_id}/download/asset_demo_mars_color_v1?t=${encodeURIComponent(ordMyt.status_token)}`
        ),
        env
      );
      assert.equal(refundedDl.status, 403, 'Refunded order must immediately lose download access');

      const repNov30AfterRefund = await (
        await worker.fetch(
          new Request('https://falconx.test/api/admin/reports?from=2026-11-30&to=2026-11-30', {
            headers: adminHeaders(admin),
          }),
          env
        )
      ).json();
      assert.equal(repNov30AfterRefund.summary.gross_sales_sen, 1500);
      assert.equal(repNov30AfterRefund.summary.refund_amount_sen, 1500);
      assert.equal(repNov30AfterRefund.summary.net_revenue_sen, 0);

      // #22: Scheduled expiry job marks stale `pending_payment` -> `expired` WITHOUT deleting `proof_submitted`
      const ordStalePending = await createTestOrder('idem_stale_pending_01', 'Encik Lim', '016-5551111');
      const ordStaleProof = await createTestOrder('idem_stale_proof_02', 'Puan Kavitha', '016-5552222');
      await worker.fetch(
        new Request(
          `https://falconx.test/api/orders/${ordStaleProof.order_id}/proof?t=${encodeURIComponent(ordStaleProof.status_token)}`,
          { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }
        ),
        env
      );

      // Backdate expires_at into the past
      await env.DB.prepare('UPDATE orders SET expires_at = ? WHERE id IN (?, ?)')
        .bind('2025-01-01T00:00:00.000Z', ordStalePending.order_id, ordStaleProof.order_id)
        .run();

      await worker.scheduled({ cron: '*/15 * * * *', scheduledTime: Date.now() }, env);

      const pState = await env.DB.prepare('SELECT status FROM orders WHERE id = ?')
        .bind(ordStalePending.order_id)
        .first<{ status: string }>();
      const prState = await env.DB.prepare('SELECT status FROM orders WHERE id = ?')
        .bind(ordStaleProof.order_id)
        .first<{ status: string }>();
      assert.equal(pState?.status, 'expired');
      assert.notEqual(prState?.status, 'expired', 'proof_submitted order must NEVER be expired or deleted by cron');

      // Customer submitting late proof on `expired` transitions to `paid_after_expiry`
      const lateProofRes = await worker.fetch(
        new Request(
          `https://falconx.test/api/orders/${ordStalePending.order_id}/proof?t=${encodeURIComponent(ordStalePending.status_token)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ customer_reference: 'LATE-TNG-777' }),
          }
        ),
        env
      );
      assert.equal(lateProofRes.status, 200);
      const lateOrderRow = await env.DB.prepare('SELECT status FROM orders WHERE id = ?')
        .bind(ordStalePending.order_id)
        .first<{ status: string }>();
      assert.equal(lateOrderRow?.status, 'paid_after_expiry');
    } finally {
      db.raw.close();
    }
  });

  it('Tests #23, #24, #25, #26: Dynamic mobile product creation, direct + chunked multipart R2 PDF uploads, dual-edition publish guard, and immutable order snapshots', async () => {
    const { env, db } = await createBootstrappedLocalEnv({
      projectRoot: PROJECT_ROOT,
      adminPassphrase: 'test-owner-secret-passphrase',
    });

    try {
      const admin = await loginAdmin(env);

      // #23: Add new product dynamically from admin without code changes
      const createProdRes = await worker.fetch(
        new Request('https://falconx.test/api/admin/products', {
          method: 'POST',
          headers: adminHeaders(admin, { 'Content-Type': 'application/json' }),
          body: JSON.stringify({
            title_bm: 'Kembara Geometri Nusantara',
            title_en: 'Nusantara Geometry Quest',
            slug: 'kembara-geometri-nusantara',
            description_bm: 'Aktiviti bentuk dan simetri untuk umur 8-10.',
            description_en: 'Shapes and symmetry activities for ages 8-10.',
            age_min: 8,
            age_max: 10,
            theme: 'architecture-math',
            price_sen: 1800,
            compare_at_price_sen: 3200,
          }),
        }),
        env
      );
      assert.equal(createProdRes.status, 201);
      const newProd = ((await createProdRes.json()) as { product: { id: string } }).product;

      // #24a: Direct upload of Full Color PDF + Cover Image + Preview Image
      const colorPdf = buildMinimalValidPdf('Geometri Full Color v1');
      const fdColor = new FormData();
      fdColor.set('file', new File([colorPdf], 'full-color.pdf', { type: 'application/pdf' }));
      fdColor.set('kind', 'edition_pdf');
      fdColor.set('product_id', newProd.id);
      fdColor.set('edition', 'full_color');
      const upColorRes = await worker.fetch(
        new Request('https://falconx.test/api/admin/uploads/direct', {
          method: 'POST',
          headers: adminHeaders(admin),
          body: fdColor,
        }),
        env
      );
      assert.equal(upColorRes.status, 201);

      const svgCover = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="#0f5c43"/></svg>');
      for (const imgKind of ['cover_image', 'preview_image'] as const) {
        const fdImg = new FormData();
        fdImg.set('file', new File([svgCover], `${imgKind}.svg`, { type: 'image/svg+xml' }));
        fdImg.set('kind', imgKind);
        fdImg.set('product_id', newProd.id);
        const rImg = await worker.fetch(
          new Request('https://falconx.test/api/admin/uploads/direct', {
            method: 'POST',
            headers: adminHeaders(admin),
            body: fdImg,
          }),
          env
        );
        assert.equal(rImg.status, 201);
      }

      // #25: Attempt to publish when `low_ink` edition is still missing -> MUST BE BLOCKED (400)
      const prematurePub = await worker.fetch(
        new Request(`https://falconx.test/api/admin/products/${newProd.id}/publish`, {
          method: 'POST',
          headers: adminHeaders(admin, { 'Content-Type': 'application/json' }),
          body: JSON.stringify({ published: true }),
        }),
        env
      );
      assert.equal(prematurePub.status, 400, 'Product missing Low Ink edition must not be publishable');

      // #24b: Upload Low Ink PDF using Chunked Multipart Upload (`init` -> `part 1` -> `part 2` -> `complete`)
      const lowInkFullBytes = buildMinimalValidPdf('Geometri Low Ink Multipart Edition v1 - Extra Content Padding');
      const splitPoint = Math.floor(lowInkFullBytes.byteLength / 2);
      const part1Bytes = lowInkFullBytes.slice(0, splitPoint);
      const part2Bytes = lowInkFullBytes.slice(splitPoint);

      const mpInitRes = await worker.fetch(
        new Request('https://falconx.test/api/admin/uploads/multipart/init', {
          method: 'POST',
          headers: adminHeaders(admin, { 'Content-Type': 'application/json' }),
          body: JSON.stringify({ product_id: newProd.id, edition: 'low_ink' }),
        }),
        env
      );
      assert.equal(mpInitRes.status, 201);
      const { upload_id: uploadId } = (await mpInitRes.json()) as { upload_id: string };

      const p1Res = await worker.fetch(
        new Request(`https://falconx.test/api/admin/uploads/multipart/${uploadId}/part?partNumber=1`, {
          method: 'PUT',
          headers: adminHeaders(admin),
          body: part1Bytes,
        }),
        env
      );
      assert.equal(p1Res.status, 200);
      const p1Data = (await p1Res.json()) as { etag: string };

      const p2Res = await worker.fetch(
        new Request(`https://falconx.test/api/admin/uploads/multipart/${uploadId}/part?partNumber=2`, {
          method: 'PUT',
          headers: adminHeaders(admin),
          body: part2Bytes,
        }),
        env
      );
      assert.equal(p2Res.status, 200);
      const p2Data = (await p2Res.json()) as { etag: string };

      const mpCompRes = await worker.fetch(
        new Request(`https://falconx.test/api/admin/uploads/multipart/${uploadId}/complete`, {
          method: 'POST',
          headers: adminHeaders(admin, { 'Content-Type': 'application/json' }),
          body: JSON.stringify({
            parts: [
              { partNumber: 1, etag: p1Data.etag },
              { partNumber: 2, etag: p2Data.etag },
            ],
          }),
        }),
        env
      );
      assert.equal(mpCompRes.status, 201);

      // Now publish succeeds (#25/#26)!
      const validPub = await worker.fetch(
        new Request(`https://falconx.test/api/admin/products/${newProd.id}/publish`, {
          method: 'POST',
          headers: adminHeaders(admin, { 'Content-Type': 'application/json' }),
          body: JSON.stringify({ published: true }),
        }),
        env
      );
      assert.equal(validPub.status, 200);

      // #26: Place order at RM18.00 (1800 sen), confirm paid, then edit price to RM27.00 (2700 sen),
      // upload v2 PDF, reorder, and unpublish -> historical order price & v1 PDF snapshot MUST stay unchanged!
      const snapOrderRes = await worker.fetch(
        new Request('https://falconx.test/api/checkout', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '198.51.100.88' },
          body: JSON.stringify({
            request_key: 'idem_snapshot_immutability_01',
            customer_name: 'Puan Zainab',
            customer_phone: '017-3334444',
            product_ids: [newProd.id],
            turnstile_token: 'pass',
          }),
        }),
        env
      );
      const snapOrder = (await snapOrderRes.json()) as { order_id: string; status_token: string };
      await worker.fetch(
        new Request(`https://falconx.test/api/admin/orders/${snapOrder.order_id}/action`, {
          method: 'POST',
          headers: adminHeaders(admin, { 'Content-Type': 'application/json' }),
          body: JSON.stringify({ action: 'confirm_paid', payment_reference: 'TNG-SNAP-001' }),
        }),
        env
      );

      // Edit product price to 2700 sen, upload v2 Full Color PDF, reorder, and unpublish
      await worker.fetch(
        new Request(`https://falconx.test/api/admin/products/${newProd.id}`, {
          method: 'PUT',
          headers: adminHeaders(admin, { 'Content-Type': 'application/json' }),
          body: JSON.stringify({
            title_bm: 'Kembara Geometri Nusantara (Kemas Kini)',
            title_en: 'Nusantara Geometry Quest (Updated)',
            slug: 'kembara-geometri-nusantara',
            age_min: 8,
            age_max: 10,
            theme: 'architecture-math',
            price_sen: 2700,
          }),
        }),
        env
      );

      // Register an existing R2 v2 bonus PDF via dashboard fallback endpoint
      const v2ColorBytes = buildMinimalValidPdf('Geometri Full Color VERSION 2');
      await env.BUCKET.put('products/kembara-geometri-nusantara/v2/full-color.pdf', v2ColorBytes);
      const regRes = await worker.fetch(
        new Request('https://falconx.test/api/admin/assets/register-existing', {
          method: 'POST',
          headers: adminHeaders(admin, { 'Content-Type': 'application/json' }),
          body: JSON.stringify({
            product_id: newProd.id,
            edition: 'full_color',
            r2_key: 'products/kembara-geometri-nusantara/v2/full-color.pdf',
          }),
        }),
        env
      );
      assert.equal(regRes.status, 201);

      await worker.fetch(
        new Request('https://falconx.test/api/admin/products/reorder', {
          method: 'POST',
          headers: adminHeaders(admin, { 'Content-Type': 'application/json' }),
          body: JSON.stringify({ ordered_ids: [newProd.id, 'prod_demo_mars'] }),
        }),
        env
      );
      await worker.fetch(
        new Request(`https://falconx.test/api/admin/products/${newProd.id}/publish`, {
          method: 'POST',
          headers: adminHeaders(admin, { 'Content-Type': 'application/json' }),
          body: JSON.stringify({ published: false }),
        }),
        env
      );

      // Verify historical order STILL has 1800 sen AND v1 Full Color PDF!
      const snapDetailRes = await worker.fetch(
        new Request(
          `https://falconx.test/api/orders/${snapOrder.order_id}?t=${encodeURIComponent(snapOrder.status_token)}`
        ),
        env
      );
      const snapDetail = (await snapDetailRes.json()) as {
        order: { payable_sen: number };
        items: Array<{ price_sen: number; assets: Array<{ asset_id: string; edition: string; version: number }> }>;
      };
      assert.equal(snapDetail.order.payable_sen, 1800);
      assert.equal(snapDetail.items[0].price_sen, 1800);
      const v1Asset = snapDetail.items[0].assets.find((a) => a.edition === 'full_color')!;
      assert.equal(v1Asset.version, 1);

      const v1Dl = await worker.fetch(
        new Request(
          `https://falconx.test/api/orders/${snapOrder.order_id}/download/${v1Asset.asset_id}?t=${encodeURIComponent(snapOrder.status_token)}`
        ),
        env
      );
      assert.equal(v1Dl.status, 200);
      const v1DownloadedText = new TextDecoder().decode(await v1Dl.arrayBuffer());
      assert.match(v1DownloadedText, /Geometri Full Color v1/);
    } finally {
      db.raw.close();
    }
  });

  it('Tests #29, #31, #32, #33, #34: Admin auth/Access/CSRF gates, zero trackers/prohibited services, zero secret leaks, backup + isolated restore, and direct-D1 reconciliation', async () => {
    const { env, db } = await createBootstrappedLocalEnv({
      projectRoot: PROJECT_ROOT,
      adminPassphrase: 'test-owner-secret-passphrase',
    });

    try {
      // #29a: Unauthenticated requests to `/api/admin/*` rejected with 401
      for (const pathCheck of ['/api/admin/overview', '/api/admin/orders', '/api/admin/backups']) {
        const unauthRes = await worker.fetch(new Request(`https://falconx.test${pathCheck}`), env);
        assert.equal(unauthRes.status, 401);
      }

      // #29b: When Cloudflare Access Zero Trust env vars are configured, missing/invalid JWT is rejected (403/401)
      const cfAccessEnv: Env = {
        ...env,
        CF_ACCESS_TEAM_DOMAIN: 'falconx-team.cloudflareaccess.com',
        CF_ACCESS_AUD: 'aud_tag_production_12345',
      };
      const missingAccessJwt = await worker.fetch(
        new Request('https://falconx.test/api/admin/overview'),
        cfAccessEnv
      );
      assert.equal(missingAccessJwt.status, 403);

      // #29c: Authenticated owner session WITHOUT X-CSRF-Token on mutating POST is rejected (403)
      const admin = await loginAdmin(env);
      const noCsrfRes = await worker.fetch(
        new Request('https://falconx.test/api/admin/backups/run', {
          method: 'POST',
          headers: { Cookie: admin.cookie },
        }),
        env
      );
      assert.equal(noCsrfRes.status, 403);

      // #33: Trigger private R2 backup and verify full restore into a fresh isolated D1 target!
      const ordRes = await worker.fetch(
        new Request('https://falconx.test/api/checkout', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '198.51.100.61' },
          body: JSON.stringify({
            request_key: 'idem_backup_restore_order_01',
            customer_name: 'Puan Rohani',
            customer_phone: '014-6007000',
            product_ids: ['prod_demo_mars'],
            turnstile_token: 'pass',
          }),
        }),
        env
      );
      assert.equal(ordRes.status, 201);

      const backupRunRes = await worker.fetch(
        new Request('https://falconx.test/api/admin/backups/run', {
          method: 'POST',
          headers: adminHeaders(admin),
        }),
        env
      );
      assert.equal(backupRunRes.status, 201);
      const backupMeta = ((await backupRunRes.json()) as {
        backup: { backupR2Key: string; checksumSha256: string; rowCounts: Record<string, number> };
      }).backup;

      // Verify private R2 backup is NOT publicly accessible
      const pubBackupAttempt = await worker.fetch(
        new Request(`https://falconx.test/r2-public/${backupMeta.backupR2Key}`),
        env
      );
      assert.equal(pubBackupAttempt.status, 403);

      const r2BackupObj = await env.BUCKET.get(backupMeta.backupR2Key);
      assert.ok(r2BackupObj, 'Backup snapshot must exist in private R2');
      const rawSnapshotText = await r2BackupObj.text();
      assert.equal(await sha256Hex(rawSnapshotText), backupMeta.checksumSha256);
      const parsedSnapshot = JSON.parse(rawSnapshotText) as BackupSnapshotPayload;

      // Restore into a brand-new empty SQLite D1 instance
      const isolatedDb = new SqliteD1Database(':memory:');
      try {
        const migrationSql = fs.readFileSync(
          path.join(PROJECT_ROOT, 'migrations', '0001_init.sql'),
          'utf8'
        );
        await isolatedDb.exec(migrationSql);
        const restoreRes = await restoreBackupIntoIsolatedDatabase(isolatedDb, parsedSnapshot);
        assert.ok(restoreRes.restoredRows > 10);

        const restoredOrderCount = await isolatedDb
          .prepare('SELECT COUNT(*) AS cnt FROM orders')
          .first<{ cnt: number }>();
        assert.equal(Number(restoredOrderCount?.cnt), backupMeta.rowCounts.orders);
      } finally {
        isolatedDb.raw.close();
      }

      // #34: Simulate direct owner SQL edit in D1 (setting status='paid' without paid_at/payment_reference
      // and deleting an R2 object), then run `/api/admin/reconcile`!
      const ordId = ((await env.DB.prepare('SELECT id FROM orders LIMIT 1').first()) as { id: string }).id;
      await env.DB.prepare("UPDATE orders SET status = 'paid', paid_at = NULL WHERE id = ?")
        .bind(ordId)
        .run();
      await env.BUCKET.delete('products/mission-mars-demo/v1/bonus-parent-guide.pdf');

      const recRes = await worker.fetch(
        new Request('https://falconx.test/api/admin/reconcile', {
          method: 'POST',
          headers: adminHeaders(admin),
        }),
        env
      );
      assert.equal(recRes.status, 200);
      const recData = (await recRes.json()) as {
        healthy: boolean;
        anomalies: Array<{ code: string }>;
      };
      assert.equal(recData.healthy, false);
      assert.ok(
        recData.anomalies.some((a) => a.code === 'PAID_ORDER_INCOMPLETE_METADATA'),
        'Reconciliation must flag manual SQL paid order missing paid_at/payment_reference'
      );
      assert.ok(
        recData.anomalies.some((a) => a.code.includes('R2')),
        'Reconciliation must flag missing R2 digital asset'
      );

      // #31 & #32: Verify zero prohibited SaaS/analytics dependencies & zero leaked secrets in built client bundle
      const pkgRaw = fs.readFileSync(path.join(PROJECT_ROOT, 'package.json'), 'utf8');
      for (const forbiddenPkg of [
        'googleapis',
        'supabase',
        'firebase',
        'stripe',
        'posthog',
        'mixpanel',
        'sentry',
        'resend',
        'nodemailer',
      ]) {
        assert.equal(pkgRaw.toLowerCase().includes(forbiddenPkg), false, `Forbidden dependency: ${forbiddenPkg}`);
      }

      const clientFiles = fs.readdirSync(path.join(DIST_CLIENT, 'assets'));
      for (const cf of clientFiles) {
        const content = fs.readFileSync(path.join(DIST_CLIENT, 'assets', cf), 'utf8');
        assert.equal(content.includes('test-owner-secret-passphrase'), false);
        assert.equal(content.includes('ORDER_TOKEN_PEPPER'), false);
        assert.equal(content.includes('TELEGRAM_BOT_TOKEN'), false);
        assert.equal(content.includes('TURNSTILE_SECRET_KEY'), false);
        assert.equal(content.includes('google-analytics.com'), false);
        assert.equal(content.includes('connect.facebook.net'), false);
      }
    } finally {
      db.raw.close();
    }
  });

  it('Tests #35, #36, #37, #38, #39: Clean build, 8 required docs, clean repo/gitignore hygiene, deliverable manifest, and isolated source ZIP build verification', () => {
    // #35 & #36: Verify compiled dist exists and all 8 required documentation files exist & are substantive
    assert.equal(fs.existsSync(path.join(DIST_CLIENT, 'index.html')), true);

    const requiredDocs = [
      'DECISIONS.md',
      'SECURITY.md',
      'SETUP.md',
      'MERCHANT-GUIDE-BM.md',
      'TEST-RESULTS.md',
      'BACKUP-RESTORE.md',
      'COSTS-AND-LIMITS.md',
      'DEPLOYMENT.md',
    ];
    for (const docName of requiredDocs) {
      const fullDoc = path.join(PROJECT_ROOT, 'docs', docName);
      assert.equal(fs.existsSync(fullDoc), true, `Missing required doc: docs/${docName}`);
      assert.ok(fs.statSync(fullDoc).size > 800, `Expected substantive documentation in docs/${docName}`);
    }

    // #37: Verify .gitignore hygiene and absence of .env / .dev.vars secrets
    const gitignore = fs.readFileSync(path.join(PROJECT_ROOT, '.gitignore'), 'utf8');
    for (const entry of ['node_modules/', 'dist/', '.wrangler/', '.dev.vars', '.env', '.local-deliverables/']) {
      assert.equal(gitignore.includes(entry), true, `.gitignore must exclude ${entry}`);
    }
    assert.equal(fs.existsSync(path.join(PROJECT_ROOT, '.env')), false);
    assert.equal(fs.existsSync(path.join(PROJECT_ROOT, '.dev.vars')), false);

    // #38: Package deliverables & verify structured folders + MANIFEST.json SHA-256 integrity
    const bundle = buildDeliverableBundle();
    assert.equal(fs.existsSync(bundle.manifestPath), true);
    const manifest = JSON.parse(fs.readFileSync(bundle.manifestPath, 'utf8')) as {
      subfolders: string[];
      artifacts: Array<{ relative_path: string; size_bytes: number; sha256: string }>;
    };
    assert.equal(manifest.subfolders.length, 7);
    assert.ok(manifest.artifacts.length >= 16);

    // #39: Extract standalone source ZIP into an isolated temp directory and run `tsc --noEmit && vite build`!
    const tmpExtract = fs.mkdtempSync(path.join(os.tmpdir(), 'falconx-zip-verify-'));
    try {
      execFileSync('unzip', ['-q', bundle.sourceZipPath, '-d', tmpExtract]);
      assert.equal(fs.existsSync(path.join(tmpExtract, 'node_modules')), false, 'Source ZIP must not bundle node_modules');
      assert.equal(fs.existsSync(path.join(tmpExtract, 'dist')), false, 'Source ZIP must not bundle stale dist');

      // Symlink existing verified node_modules so offline isolated verification runs fast & deterministically
      fs.symlinkSync(
        path.join(PROJECT_ROOT, 'node_modules'),
        path.join(tmpExtract, 'node_modules'),
        'dir'
      );

      execFileSync('npm', ['run', 'build'], { cwd: tmpExtract, stdio: 'pipe' });
      assert.equal(
        fs.existsSync(path.join(tmpExtract, 'dist', 'client', 'index.html')),
        true,
        'Isolated source ZIP build must produce dist/client/index.html'
      );
    } finally {
      fs.rmSync(tmpExtract, { recursive: true, force: true });
    }
  });
});

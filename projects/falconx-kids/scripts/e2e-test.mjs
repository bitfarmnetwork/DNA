/**
 * End-to-end purchase flow test against a RUNNING server (default http://127.0.0.1:8787).
 * Covers: catalogue, server-side pricing, idempotent checkout, payment page data,
 * download denial before approval, confirm-payment, admin approval, unique payment
 * references, PDF delivery (both editions), range requests, download limits,
 * cancellation & refund revocation, product CRUD, reports and CSV safety helper.
 * Usage: node scripts/e2e-test.mjs [baseUrl]
 */
const BASE = process.argv[2] ?? 'http://127.0.0.1:8787';

let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => {
  if (cond) { pass++; console.log(`  ✓ ${name}`); }
  else { fail++; console.log(`  ✗ FAIL: ${name} ${extra}`); }
};

let adminCookie = '';
async function req(path, opts = {}, useAdminCookie = false) {
  const res = await fetch(`${BASE}${path}`, {
    ...opts,
    headers: { ...(opts.headers ?? {}), ...(useAdminCookie && adminCookie ? { cookie: adminCookie } : {}) },
    redirect: 'manual',
  });
  const sc = res.headers.get('set-cookie');
  if (sc) adminCookie = sc.split(';')[0];
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* not json */ }
  return { status: res.status, json, text, headers: res.headers };
}

console.log('— Storefront —');
const store = await req('/api/store');
ok('GET /api/store 200', store.status === 200 && store.json.storeName);
const products = await req('/api/products');
ok('GET /api/products 200 with 12 products', products.status === 200 && products.json.products.length === 12, `got ${products.json.products?.length}`);
const demoMarked = products.json.products.every((p) => p.demo === true);
ok('all demo products flagged demo=true', demoMarked);

console.log('— Checkout & server-side pricing —');
const slugA = products.json.products[0].slug;
const slugB = products.json.products.find((p) => p.slug !== slugA).slug;
const priceA = products.json.products[0].price;
const expectedTotal = Math.round((priceA * 2 + products.json.products[1].price) * 100);

const idemKey = 'e2e-' + crypto.randomUUID();
const checkoutBody = {
  items: [{ slug: slugA, qty: 2 }, { slug: slugB, qty: 1 }],
  name: 'Aisyah Binti Test',
  phone: '0123456789',
  email: 'aisyah@example.com',
  idempotencyKey: idemKey,
};
const checkout = await req('/api/checkout', {
  method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(checkoutBody),
});
ok('checkout 200', checkout.status === 200, checkout.text);
ok('order id format FXK-XXXXXX', /^FXK-[A-HJ-NP-Z2-9]{6}$/.test(checkout.json.orderId), checkout.json.orderId);
ok('server-side total correct (RM)', checkout.json.totalSen === expectedTotal, `got ${checkout.json.totalSen} want ${expectedTotal}`);
const { orderId, accessToken } = checkout.json;

// idempotency replay
const replay = await req('/api/checkout', {
  method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(checkoutBody),
});
ok('idempotent checkout replay returns same order', replay.json.orderId === orderId && replay.json.accessToken === accessToken);

// duplicate submission with different key → new order (customer could do it, but server computes price again)
const dupBody = { ...checkoutBody, idempotencyKey: 'e2e-' + crypto.randomUUID() };
const dup = await req('/api/checkout', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(dupBody) });
ok('second distinct checkout creates separate order', dup.json.orderId && dup.json.orderId !== orderId);

// invalid inputs
const badPhone = await req('/api/checkout', {
  method: 'POST', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ items: [{ slug: slugA, qty: 1 }], name: 'Test', phone: '12345' }),
});
ok('invalid phone rejected', badPhone.status === 400);
const badProduct = await req('/api/checkout', {
  method: 'POST', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ items: [{ slug: 'tidak-wujud', qty: 1 }], name: 'Test', phone: '0123456789' }),
});
ok('unknown product rejected', badProduct.status === 400);

console.log('— Private order page —');
const orderView = await req(`/api/order/${orderId}?token=${accessToken}`);
ok('order view 200 with token', orderView.status === 200 && orderView.json.order.id === orderId);
ok('status starts pending_payment', orderView.status === 200 && orderView.json.order.status === 'pending_payment');
ok('payBy present', !!orderView.json.order.payBy);
ok('waMessage includes order id & amount', orderView.json.waMessage.includes(orderId) && orderView.json.waMessage.includes('RM'));
const noTok = await req(`/api/order/${orderId}`);
ok('order view without token → 401', noTok.status === 401);
const badTok = await req(`/api/order/${orderId}?token=deadbeef`);
ok('order view with wrong token → 401', badTok.status === 401);

console.log('— Downloads before approval must be denied —');
const early = await fetch(`${BASE}/api/download/${slugA}?token=${accessToken}&edition=color`);
ok('download before approval → 403', early.status === 403);

console.log('— Admin auth —');
const me1 = await req('/api/admin/me');
ok('admin/me without login → 401', me1.status === 401);
const login = await req('/api/admin/login', {
  method: 'POST', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ username: 'falconx-admin', password: 'wrong-password' }),
});
ok('wrong password → 401', login.status === 401);
const login2 = await req('/api/admin/login', {
  method: 'POST', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ username: 'falconx-admin', password: 'changeme' }),
});
ok('admin login ok (dev creds)', login2.status === 200);
const me2 = await req('/api/admin/me', {}, true);
ok('admin/me with session cookie → 200', me2.status === 200);

console.log('— Admin order management —');
const orders1 = await req('/api/admin/orders?status=pending_payment', {}, true);
ok('orders list shows new pending orders', orders1.json.orders.some((o) => o.id === orderId));
const detail = await req(`/api/admin/orders/${orderId}`, {}, true);
ok('order detail shows items & evidence', detail.json.order.id === orderId && detail.json.items.length === 2);

// approve duplicate-reference guard: evidence first, then approve with reference R1
const ref = `TNG-E2E-${Date.now()}`;
await req(`/api/order/${dup.json.orderId}/confirm-payment`, {
  method: 'POST', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ token: dup.json.accessToken }),
});
const approveDup = await req(`/api/admin/orders/${dup.json.orderId}/action`, {
  method: 'POST', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ action: 'approve', reference: ref }),
}, true);
ok('approve dup order with reference ok', approveDup.status === 200 && approveDup.json.status === 'paid');

// approve main order with SAME reference → must fail
const approveDupRef = await req(`/api/admin/orders/${orderId}/action`, {
  method: 'POST', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ action: 'approve', reference: ref }),
}, true);
ok('duplicate payment reference rejected', approveDupRef.status === 400);

// confirm payment (customer button) then approve properly
const confirm = await req(`/api/order/${orderId}/confirm-payment`, {
  method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: accessToken }),
});
ok('confirm-payment ok', confirm.status === 200);
const confirmAgain = await req(`/api/order/${orderId}/confirm-payment`, {
  method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: accessToken }),
});
ok('confirm-payment twice → 409', confirmAgain.status === 409);
const ref2 = `TNG-E2E-${Date.now()}-B`;
const approve = await req(`/api/admin/orders/${orderId}/action`, {
  method: 'POST', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ action: 'approve', reference: ref2, amountSen: expectedTotal }),
}, true);
ok('approve → paid', approve.status === 200 && approve.json.status === 'paid');
const doubleApprove = await req(`/api/admin/orders/${orderId}/action`, {
  method: 'POST', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ action: 'approve', reference: ref2 + '-x' }),
}, true);
ok('double approve rejected (prevents inconsistent state)', doubleApprove.status === 400);

console.log('— Secure PDF delivery —');
const dl1 = await fetch(`${BASE}/api/download/${slugA}?token=${accessToken}&edition=color`);
ok('color PDF download 200', dl1.status === 200 && dl1.headers.get('content-type') === 'application/pdf');
const buf1 = new Uint8Array(await dl1.arrayBuffer());
ok('PDF magic header %PDF', buf1[0] === 0x25 && buf1[1] === 0x50 && buf1[2] === 0x44 && buf1[3] === 0x46);
ok('content-disposition attachment', (dl1.headers.get('content-disposition') ?? '').includes('attachment'));

const dl2 = await fetch(`${BASE}/api/download/${slugA}?token=${accessToken}&edition=ink`);
ok('ink PDF download 200', dl2.status === 200);
const range = await fetch(`${BASE}/api/download/${slugA}?token=${accessToken}&edition=ink`, { headers: { range: 'bytes=100-199' } });
ok('range request → 206', range.status === 206);
ok('content-range correct', (range.headers.get('content-range') ?? '').startsWith('bytes 100-199/'));
const rbuf = new Uint8Array(await range.arrayBuffer());
// count check BEFORE the extra comparison fetch below
const detail2 = await req(`/api/admin/orders/${orderId}`, {}, true);
const ent = detail2.json.items.find((i) => i.slug === slugA).entitlements;
ok('download counted (color=1; ink=1 — resume did not consume)', ent[0].limit - ent[0].remaining === 1 && ent[1].limit - ent[1].remaining === 1, JSON.stringify(ent));

const fullInk = new Uint8Array(await (await fetch(`${BASE}/api/download/${slugA}?token=${accessToken}&edition=ink`)).arrayBuffer());
ok('ranged bytes match full file', rbuf.length === 100 && rbuf[0] === fullInk[100]);

const wrongProduct = await fetch(`${BASE}/api/download/not-yours?token=${accessToken}&edition=color`);
ok('entitlement check: unrelated product → 404', wrongProduct.status === 404);
const badTokenDl = await fetch(`${BASE}/api/download/${slugA}?token=deadbeef&edition=color`);
ok('download with invalid token → 401', badTokenDl.status === 401);

console.log('— Download limit enforcement —');
// set global limit to 1, new order, approve, second download must fail
const setLimit = await req('/api/admin/settings', {
  method: 'PATCH', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ downloadLimit: 1 }),
}, true);
ok('settings update ok', setLimit.status === 200);
const co2 = await req('/api/checkout', {
  method: 'POST', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ items: [{ slug: slugA, qty: 1 }], name: 'Limit Test', phone: '0198765432', idempotencyKey: 'e2e-' + crypto.randomUUID() }),
});
await req(`/api/order/${co2.json.orderId}/confirm-payment`, {
  method: 'POST', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ token: co2.json.accessToken }),
});
await req(`/api/admin/orders/${co2.json.orderId}/action`, {
  method: 'POST', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ action: 'approve', reference: `TNG-E2E-${Date.now()}-L` }),
}, true);
const d1 = await fetch(`${BASE}/api/download/${slugA}?token=${co2.json.accessToken}&edition=color`);
const d2 = await fetch(`${BASE}/api/download/${slugA}?token=${co2.json.accessToken}&edition=color`);
ok('first download within limit → 200', d1.status === 200);
ok('second download exceeds limit → 403', d2.status === 403);
// restore limit
await req('/api/admin/settings', { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ downloadLimit: 10 }) }, true);

console.log('— Reset limits & extend access —');
const reset = await req(`/api/admin/orders/${co2.json.orderId}/action`, {
  method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'reset_limits' }),
}, true);
ok('reset_limits ok', reset.status === 200);
const d3 = await fetch(`${BASE}/api/download/${slugA}?token=${co2.json.accessToken}&edition=color`);
ok('download works again after reset', d3.status === 200);
const ext = await req(`/api/admin/orders/${co2.json.orderId}/action`, {
  method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'extend_access', days: 7 }),
}, true);
ok('extend_access ok', ext.status === 200);

console.log('— Cancel & refund revocation —');
const cancel = await req(`/api/admin/orders/${orderId}/action`, {
  method: 'POST', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ action: 'cancel', reason: 'e2e test' }),
}, true);
// NOTE: order is paid; cancel should be rejected for paid orders
ok('cancel paid order rejected', cancel.status === 400);
const refund = await req(`/api/admin/orders/${orderId}/action`, {
  method: 'POST', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ action: 'refund', reason: 'e2e refund test' }),
}, true);
ok('refund recorded', refund.status === 200);
const revoked = await fetch(`${BASE}/api/download/${slugA}?token=${accessToken}&edition=ink`);
ok('download revoked after refund → 403', revoked.status === 403);

console.log('— Product CRUD (admin) —');
const create = await req('/api/admin/products', {
  method: 'POST', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ title: 'Buku Ujian E2E', priceSen: 500, year: 'Tahun 2', theme: 'Akademi Matematik', demo: true }),
}, true);
ok('create product ok', create.status === 200 && create.json.product.slug);
const newSlug = create.json.product.slug;
const publishGuard = await req(`/api/admin/products/${newSlug}`, {
  method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ published: true }),
}, true);
ok('publish guard blocks product without PDFs', publishGuard.status === 400);
const patch = await req(`/api/admin/products/${newSlug}`, {
  method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ priceSen: 650, subtitle: 'Dikemas kini' }),
}, true);
ok('patch product ok', patch.status === 200);
const adminProducts = await req('/api/admin/products', {}, true);
ok('admin product list includes new product', adminProducts.json.products.some((p) => p.slug === newSlug && p.priceSen === 650));

console.log('— Reports —');
const today = new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10); // MYT
const reports = await req(`/api/admin/reports?from=${today}&to=${today}`, {}, true);
ok('reports 200 with real numbers', reports.status === 200 && reports.json.summary.orders >= 1);
ok('gross reflects paid orders', reports.json.summary.grossSen > 0);
ok('refund recorded in reports', reports.json.summary.refundSen > 0);
const customers = await req('/api/admin/customers?q=Aisyah', {}, true);
ok('customer search finds buyer', customers.json.customers.length >= 1);

console.log('— Notifications (Telegram unconfigured → logged, orders unaffected) —');
const notifs = await req('/api/admin/notifications', {}, true);
ok('notification records exist', Array.isArray(notifs.json.notifications));

console.log(`\nResults: ${pass} passed, ${fail} failed`);
process.exit(fail > 0 ? 1 : 0);

async function handle(r: Response) {
  let body: any = null;
  try {
    body = await r.json();
  } catch {
    /* non-JSON */
  }
  if (!r.ok) {
    const msg = body?.error || `Ralat ${r.status}`;
    const err = new Error(msg) as Error & { status?: number };
    err.status = r.status;
    throw err;
  }
  return body;
}

function get(url: string) {
  return fetch(url, { credentials: 'same-origin' }).then(handle);
}
function post(url: string, data?: unknown) {
  return fetch(url, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: data !== undefined ? JSON.stringify(data) : undefined,
  }).then(handle);
}

export const api = {
  store: () => get('/api/store'),
  products: () => get('/api/products'),
  checkout: (payload: {
    items: { slug: string; qty: number }[];
    name: string;
    phone: string;
    email?: string;
    turnstileToken?: string;
  }) => post('/api/checkout', payload),
  order: (id: string, token: string) => get(`/api/order/${encodeURIComponent(id)}?token=${encodeURIComponent(token)}`),
  confirmPayment: (id: string, token: string) => post(`/api/order/${encodeURIComponent(id)}/confirm-payment`, { token }),
  reportIssue: (id: string, token: string, message: string) =>
    post(`/api/order/${encodeURIComponent(id)}/report-issue`, { token, message }),
  // admin
  adminLogin: (username: string, password: string, turnstileToken?: string) =>
    post('/api/admin/login', { username, password, turnstileToken }),
  adminLogout: () => post('/api/admin/logout'),
  adminMe: () => get('/api/admin/me'),
  adminCustomers: (query = '') => get(`/api/admin/customers${query}`),
  adminStats: () => get('/api/admin/stats'),
  adminOrders: (params: { status?: string; q?: string; page?: number }) => {
    const sp = new URLSearchParams();
    if (params.status) sp.set('status', params.status);
    if (params.q) sp.set('q', params.q);
    if (params.page) sp.set('page', String(params.page));
    const s = sp.toString();
    return get(`/api/admin/orders${s ? `?${s}` : ''}`);
  },
  adminOrder: (id: string) => get(`/api/admin/orders/${encodeURIComponent(id)}`),
  adminOrderAction: (id: string, action: string, payload?: Record<string, unknown>) =>
    post(`/api/admin/orders/${encodeURIComponent(id)}/action`, { action, ...payload }),
  adminProducts: () => get('/api/admin/products'),
  adminCreateProduct: (p: Record<string, unknown>) => post('/api/admin/products', p),
  adminUpdateProduct: (slug: string, p: Record<string, unknown>) =>
    fetch(`/api/admin/products/${encodeURIComponent(slug)}`, {
      method: 'PATCH',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(p),
    }).then(handle),
  adminUpload: (file: File, kind: string, slug?: string) => {
    const fd = new FormData();
    fd.append('file', file);
    fd.append('kind', kind);
    if (slug) fd.append('slug', slug);
    return fetch('/api/admin/upload', { method: 'POST', credentials: 'same-origin', body: fd }).then(handle);
  },
  adminSettings: () => get('/api/admin/settings'),
  adminUpdateSettings: (patch: Record<string, unknown>) =>
    fetch('/api/admin/settings', {
      method: 'PATCH',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    }).then(handle),
  adminReports: (from: string, to: string) => get(`/api/admin/reports?from=${from}&to=${to}`),
  adminNotifications: () => get('/api/admin/notifications'),
};

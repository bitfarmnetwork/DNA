import React, { useCallback, useEffect, useState } from 'react';
import { ORDER_STATUS_LABELS } from '../i18n';
import { formatRm } from '../types';

type AdminTab =
  | 'overview'
  | 'orders'
  | 'products'
  | 'customers'
  | 'reports'
  | 'settings'
  | 'audit';

interface AdminSessionState {
  authenticated: boolean;
  actor: string;
  auth_method: string;
  csrf_token: string;
}

const MULTIPART_CHUNK_BYTES = 5 * 1024 * 1024; // 5 MiB chunks per Cloudflare R2 multipart spec

export function AdminDashboardView({ onBackToStore }: { onBackToStore: () => void }) {
  const [session, setSession] = useState<AdminSessionState | null>(null);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [passphrase, setPassphrase] = useState('');
  const [actorLabel, setActorLabel] = useState('owner');
  const [loginError, setLoginError] = useState('');

  const [tab, setTab] = useState<AdminTab>('overview');
  const [toast, setToast] = useState('');
  const [errorBanner, setErrorBanner] = useState('');

  // Overview state
  const [overview, setOverview] = useState<Record<string, unknown> | null>(null);

  // Orders state
  const [orders, setOrders] = useState<Array<Record<string, unknown>>>([]);
  const [orderSearch, setOrderSearch] = useState('');
  const [orderStatusFilter, setOrderStatusFilter] = useState('all');
  const [selectedOrderDetail, setSelectedOrderDetail] = useState<Record<string, unknown> | null>(null);
  const [verifiedRefInput, setVerifiedRefInput] = useState('');
  const [orderNotesInput, setOrderNotesInput] = useState('');
  const [refundRmInput, setRefundRmInput] = useState('');
  const [refundReasonInput, setRefundReasonInput] = useState('');
  const [refundRefInput, setRefundRefInput] = useState('');
  const [extendDaysInput, setExtendDaysInput] = useState('30');
  const [regeneratedUrl, setRegeneratedUrl] = useState<{ url: string; wa: string } | null>(null);

  // Products state
  const [products, setProducts] = useState<Array<Record<string, unknown>>>([]);
  const [editingProd, setEditingProd] = useState<Record<string, unknown> | null>(null);
  const [uploadStatus, setUploadStatus] = useState('');
  const [existingR2KeyInput, setExistingR2KeyInput] = useState('');
  const [existingR2Edition, setExistingR2Edition] = useState<'full_color' | 'low_ink' | 'bonus'>('full_color');

  // Customers, Reports, Settings, Audit, Reconciliation
  const [customers, setCustomers] = useState<Array<Record<string, unknown>>>([]);
  const [reportFrom, setReportFrom] = useState(() => {
    const d = new Date(Date.now() + 8 * 3_600_000 - 29 * 86_400_000);
    return d.toISOString().slice(0, 10);
  });
  const [reportTo, setReportTo] = useState(() =>
    new Date(Date.now() + 8 * 3_600_000).toISOString().slice(0, 10)
  );
  const [reports, setReports] = useState<Record<string, unknown> | null>(null);
  const [settingsForm, setSettingsForm] = useState<Record<string, string>>({});
  const [auditLog, setAuditLog] = useState<Array<Record<string, unknown>>>([]);
  const [reconcileResult, setReconcileResult] = useState<Record<string, unknown> | null>(null);
  const [backupsList, setBackupsList] = useState<Array<Record<string, unknown>>>([]);

  const adminFetch = useCallback(
    async (path: string, init: RequestInit = {}) => {
      const headers = new Headers(init.headers || {});
      headers.set('X-Requested-With', 'FalconX-Admin');
      if (session?.csrf_token && init.method && init.method !== 'GET') {
        headers.set('X-CSRF-Token', session.csrf_token);
      }
      return fetch(path, {
        ...init,
        headers,
        credentials: 'same-origin',
        cache: 'no-store',
      });
    },
    [session?.csrf_token]
  );

  const checkSession = useCallback(async () => {
    setCheckingAuth(true);
    try {
      const res = await fetch('/api/admin/session', {
        credentials: 'same-origin',
        cache: 'no-store',
      });
      if (res.ok) {
        const data = (await res.json()) as AdminSessionState;
        setSession(data);
      } else {
        setSession(null);
      }
    } finally {
      setCheckingAuth(false);
    }
  }, []);

  useEffect(() => {
    void checkSession();
  }, [checkSession]);

  const loadActiveTab = useCallback(async () => {
    if (!session) return;
    setErrorBanner('');
    try {
      if (tab === 'overview') {
        const res = await adminFetch('/api/admin/overview');
        if (res.ok) setOverview(await res.json());
      } else if (tab === 'orders') {
        const qs = new URLSearchParams({
          status: orderStatusFilter,
          q: orderSearch,
        });
        const res = await adminFetch(`/api/admin/orders?${qs.toString()}`);
        if (res.ok) {
          const d = await res.json();
          setOrders(d.orders || []);
        }
      } else if (tab === 'products') {
        const res = await adminFetch('/api/admin/products');
        if (res.ok) {
          const d = await res.json();
          setProducts(d.products || []);
        }
      } else if (tab === 'customers') {
        const res = await adminFetch('/api/admin/customers');
        if (res.ok) {
          const d = await res.json();
          setCustomers(d.customers || []);
        }
      } else if (tab === 'reports') {
        const res = await adminFetch(
          `/api/admin/reports?from=${encodeURIComponent(reportFrom)}&to=${encodeURIComponent(reportTo)}`
        );
        if (res.ok) setReports(await res.json());
      } else if (tab === 'settings') {
        const [sRes, bRes] = await Promise.all([
          adminFetch('/api/admin/settings'),
          adminFetch('/api/admin/backups'),
        ]);
        if (sRes.ok) {
          const sd = await sRes.json();
          setSettingsForm(sd.settings || {});
        }
        if (bRes.ok) {
          const bd = await bRes.json();
          setBackupsList(bd.backups || []);
        }
      } else if (tab === 'audit') {
        const res = await adminFetch('/api/admin/audit?limit=100');
        if (res.ok) {
          const d = await res.json();
          setAuditLog(d.audit_log || []);
        }
      }
    } catch {
      setErrorBanner('Gagal memuatkan data papan pemuka admin.');
    }
  }, [adminFetch, orderSearch, orderStatusFilter, reportFrom, reportTo, session, tab]);

  useEffect(() => {
    void loadActiveTab();
  }, [loadActiveTab]);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setLoginError('');
    const res = await fetch('/api/admin/login', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ passphrase, actor_label: actorLabel }),
    });
    const data = await res.json();
    if (!res.ok) {
      setLoginError(data.error || 'Log masuk gagal.');
      return;
    }
    setPassphrase('');
    setSession(data as AdminSessionState);
  }

  async function handleLogout() {
    await adminFetch('/api/admin/logout', { method: 'POST' });
    setSession(null);
  }

  async function openOrderInspector(orderId: string) {
    setRegeneratedUrl(null);
    const res = await adminFetch(`/api/admin/orders/${encodeURIComponent(orderId)}`);
    if (!res.ok) return;
    const detail = await res.json();
    setSelectedOrderDetail(detail);
    setVerifiedRefInput(String(detail.order?.payment_reference || ''));
    setOrderNotesInput(String(detail.order?.notes || ''));
  }

  async function executeOrderAction(orderId: string, payload: Record<string, unknown>) {
    setErrorBanner('');
    setToast('');
    const res = await adminFetch(`/api/admin/orders/${encodeURIComponent(orderId)}/action`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) {
      setErrorBanner(data.error || 'Tindakan pesanan gagal.');
      return;
    }
    if (payload.action === 'regenerate_link' && data.new_status_url) {
      setRegeneratedUrl({ url: data.new_status_url, wa: data.whatsapp_recovery_url });
    }
    setToast(data.message || `Tindakan '${payload.action}' berjaya disimpan.`);
    await openOrderInspector(orderId);
    await loadActiveTab();
  }

  async function handleSaveProduct(e: React.FormEvent) {
    e.preventDefault();
    if (!editingProd) return;
    setErrorBanner('');
    const isNew = !editingProd.id;
    const url = isNew
      ? '/api/admin/products'
      : `/api/admin/products/${encodeURIComponent(String(editingProd.id))}`;
    const res = await adminFetch(url, {
      method: isNew ? 'POST' : 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(editingProd),
    });
    const data = await res.json();
    if (!res.ok) {
      setErrorBanner(data.error || 'Gagal menyimpan produk.');
      return;
    }
    setToast(isNew ? 'Produk baharu ditambah (Draf).' : 'Produk dikemas kini.');
    setEditingProd(data.product);
    await loadActiveTab();
  }

  async function handleTogglePublish(productId: string, nextPublished: boolean) {
    setErrorBanner('');
    const res = await adminFetch(
      `/api/admin/products/${encodeURIComponent(productId)}/publish`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ published: nextPublished }),
      }
    );
    const data = await res.json();
    if (!res.ok) {
      setErrorBanner(data.error || 'Gagal menukar status penerbitan.');
      return;
    }
    setToast(nextPublished ? 'Produk diterbitkan ke kedai!' : 'Produk dinyahaktifkan (Draf).');
    await loadActiveTab();
  }

  async function handleMoveProduct(index: number, direction: -1 | 1) {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= products.length) return;
    const reordered = [...products];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(targetIdx, 0, moved);
    setProducts(reordered);
    await adminFetch('/api/admin/products/reorder', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ordered_ids: reordered.map((p) => String(p.id)) }),
    });
    setToast('Susunan katalog dikemas kini.');
  }

  async function handleMobileFileUpload(params: {
    file: File;
    kind: 'edition_pdf' | 'cover_image' | 'preview_image' | 'tng_qr';
    productId?: string;
    edition?: 'full_color' | 'low_ink' | 'bonus';
  }) {
    setErrorBanner('');
    setUploadStatus(`Memuat naik ${params.file.name}...`);

    try {
      // Automatically use chunked R2 Multipart Upload for PDFs > 18 MiB
      if (params.kind === 'edition_pdf' && params.file.size > 18 * 1024 * 1024 && params.productId && params.edition) {
        const initRes = await adminFetch('/api/admin/uploads/multipart/init', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ product_id: params.productId, edition: params.edition }),
        });
        const initData = await initRes.json();
        if (!initRes.ok) throw new Error(initData.error || 'Gagal memulakan muat naik multipart.');

        const uploadId = String(initData.upload_id);
        const parts: Array<{ partNumber: number; etag: string }> = [];
        let partNumber = 1;
        for (let offset = 0; offset < params.file.size; offset += MULTIPART_CHUNK_BYTES) {
          const slice = params.file.slice(offset, offset + MULTIPART_CHUNK_BYTES);
          setUploadStatus(
            `Memuat naik bahagian ${partNumber} (${Math.round((offset / params.file.size) * 100)}%)...`
          );
          const partRes = await adminFetch(
            `/api/admin/uploads/multipart/${encodeURIComponent(uploadId)}/part?partNumber=${partNumber}`,
            {
              method: 'PUT',
              body: await slice.arrayBuffer(),
            }
          );
          const partData = await partRes.json();
          if (!partRes.ok) {
            await adminFetch(`/api/admin/uploads/multipart/${encodeURIComponent(uploadId)}/abort`, {
              method: 'DELETE',
            });
            throw new Error(partData.error || 'Gagal memuat naik bahagian PDF.');
          }
          parts.push({ partNumber, etag: partData.etag });
          partNumber++;
        }

        const compRes = await adminFetch(
          `/api/admin/uploads/multipart/${encodeURIComponent(uploadId)}/complete`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ parts }),
          }
        );
        const compData = await compRes.json();
        if (!compRes.ok) throw new Error(compData.error || 'Gagal melengkapkan multipart PDF.');
      } else {
        const fd = new FormData();
        fd.set('file', params.file);
        fd.set('kind', params.kind);
        if (params.productId) fd.set('product_id', params.productId);
        if (params.edition) fd.set('edition', params.edition);

        const res = await adminFetch('/api/admin/uploads/direct', {
          method: 'POST',
          body: fd,
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Muat naik gagal.');
      }

      setUploadStatus('');
      setToast(`Fail '${params.file.name}' berjaya dimuat naik & disahkan SHA-256!`);
      await loadActiveTab();
    } catch (err) {
      setUploadStatus('');
      setErrorBanner(err instanceof Error ? err.message : 'Ralat muat naik fail.');
    }
  }

  async function handleRegisterExistingR2(productId: string) {
    if (!existingR2KeyInput.trim()) return;
    const res = await adminFetch('/api/admin/assets/register-existing', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        product_id: productId,
        edition: existingR2Edition,
        r2_key: existingR2KeyInput.trim(),
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setErrorBanner(data.error || 'Gagal mendaftarkan objek R2 sedia ada.');
      return;
    }
    setExistingR2KeyInput('');
    setToast('Objek R2 sedia ada disahkan dan didaftarkan!');
    await loadActiveTab();
  }

  if (checkingAuth) {
    return (
      <main className="fx-container fx-order-shell">
        <div className="fx-sheet">Memeriksa pengesahan pentadbir...</div>
      </main>
    );
  }

  if (!session) {
    return (
      <main className="fx-container fx-order-shell" id="main-content">
        <div className="fx-sheet" style={{ maxWidth: '480px', margin: '2rem auto' }}>
          <h1 style={{ fontSize: 'var(--fx-text-xl)', marginBottom: '0.5rem' }}>
            Log Masuk Pentadbir Penjual
          </h1>
          <p style={{ color: 'var(--fx-ink-muted)', fontSize: 'var(--fx-text-sm)', marginBottom: '1.25rem' }}>
            Dilindungi oleh Cloudflare Access Zero Trust (apabila diaktifkan) dan sesi pemilik bertanda tangan HMAC dengan perlindungan CSRF.
          </p>
          {loginError && <div className="fx-alert fx-alert-danger">{loginError}</div>}
          <form onSubmit={handleLogin}>
            <div className="fx-field">
              <label className="fx-label" htmlFor="fx-admin-actor">
                Label Pengendali
              </label>
              <input
                id="fx-admin-actor"
                type="text"
                required
                value={actorLabel}
                onChange={(e) => setActorLabel(e.target.value)}
              />
            </div>
            <div className="fx-field">
              <label className="fx-label" htmlFor="fx-admin-pass">
                Kata Laluan Pemilik (`ADMIN_PASSPHRASE`)
              </label>
              <input
                id="fx-admin-pass"
                type="password"
                required
                autoComplete="current-password"
                value={passphrase}
                onChange={(e) => setPassphrase(e.target.value)}
              />
            </div>
            <div style={{ display: 'flex', gap: '0.65rem', flexWrap: 'wrap' }}>
              <button type="submit" className="fx-btn fx-btn-primary">
                Log Masuk Pentadbir
              </button>
              <button type="button" className="fx-btn fx-btn-secondary" onClick={onBackToStore}>
                Kembali ke Kedai
              </button>
            </div>
          </form>
        </div>
      </main>
    );
  }

  const kpis = (overview?.kpis || {}) as Record<string, unknown>;
  const alerts = (overview?.operational_alerts || []) as Array<{ level: string; message: string }>;
  const recentTx = (overview?.recent_transactions || []) as Array<Record<string, unknown>>;
  const reportSummary = (reports?.summary || {}) as Record<string, number>;
  const dailySeries = (reports?.daily_revenue || []) as Array<{
    period: string;
    gross_sen: number;
    refund_sen: number;
    net_revenue_sen: number;
    paid_orders: number;
  }>;

  return (
    <div className="fx-admin-layout">
      <header className="fx-header">
        <div className="fx-container fx-header-inner">
          <div>
            <span className="fx-brand-title">Pentadbiran FalconX Commerce</span>
            <span className="fx-brand-sub">
              Pengendali: {session.actor} ({session.auth_method}) · Zon Masa Laporan: Asia/Kuala_Lumpur
            </span>
          </div>
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            <button type="button" className="fx-btn fx-btn-secondary" onClick={onBackToStore}>
              Lihat Kedai
            </button>
            <button type="button" className="fx-btn fx-btn-muted" onClick={() => void handleLogout()}>
              Log Keluar
            </button>
          </div>
        </div>

        <nav className="fx-admin-tabs" role="tablist" aria-label="Navigasi Pentadbir">
          {(
            [
              ['overview', 'Ringkasan'],
              ['orders', 'Pesanan'],
              ['products', 'Produk & PDF'],
              ['customers', 'Pelanggan'],
              ['reports', 'Laporan D1 & CSV'],
              ['settings', 'Tetapan & Sandaran'],
              ['audit', 'Rekod Audit'],
            ] as Array<[AdminTab, string]>
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              className="fx-admin-tab"
              onClick={() => setTab(id)}
            >
              {label}
            </button>
          ))}
        </nav>
      </header>

      <main className="fx-container" style={{ paddingTop: '1.5rem' }} id="main-content">
        {toast && <div className="fx-alert fx-alert-ok">{toast}</div>}
        {errorBanner && <div className="fx-alert fx-alert-danger">{errorBanner}</div>}
        {uploadStatus && <div className="fx-alert fx-alert-warn">{uploadStatus}</div>}

        {/* 1. OVERVIEW */}
        {tab === 'overview' && (
          <section>
            <div className="fx-kpi-strip">
              <div className="fx-kpi-cell">
                <div className="fx-kpi-label">Hasil Hari Ini (MYT)</div>
                <div className="fx-kpi-val">{String(kpis.today_revenue_display || 'RM0.00')}</div>
              </div>
              <div className="fx-kpi-cell">
                <div className="fx-kpi-label">Pesanan Dibayar</div>
                <div className="fx-kpi-val">{Number(kpis.paid_orders || 0)}</div>
              </div>
              <div className="fx-kpi-cell">
                <div className="fx-kpi-label">Menunggu Bayaran</div>
                <div className="fx-kpi-val">{Number(kpis.pending_payments || 0)}</div>
              </div>
              <div className="fx-kpi-cell">
                <div className="fx-kpi-label">Perlu Semakan</div>
                <div className="fx-kpi-val">{Number(kpis.orders_requiring_review || 0)}</div>
              </div>
              <div className="fx-kpi-cell">
                <div className="fx-kpi-label">Jumlah Pelanggan</div>
                <div className="fx-kpi-val">{Number(kpis.total_customers || 0)}</div>
              </div>
              <div className="fx-kpi-cell">
                <div className="fx-kpi-label">Tarikh Semasa MYT</div>
                <div className="fx-kpi-val" style={{ fontSize: '1rem' }}>
                  {String(overview?.today_myt_date || '')}
                </div>
              </div>
            </div>

            {alerts.map((al, i) => (
              <div
                key={i}
                className={`fx-alert ${al.level === 'danger' ? 'fx-alert-danger' : 'fx-alert-warn'}`}
              >
                {al.message}
              </div>
            ))}

            <h2 style={{ fontSize: 'var(--fx-text-lg)', marginBottom: '0.75rem' }}>
              Transaksi Terkini
            </h2>
            <div className="fx-table-scroll">
              <table className="fx-data-table">
                <thead>
                  <tr>
                    <th>ID Pesanan</th>
                    <th>Pelanggan</th>
                    <th>Jumlah</th>
                    <th>Status</th>
                    <th>Tindakan</th>
                  </tr>
                </thead>
                <tbody>
                  {recentTx.length === 0 ? (
                    <tr>
                      <td colSpan={5}>Tiada pesanan direkodkan lagi.</td>
                    </tr>
                  ) : (
                    recentTx.map((tx) => (
                      <tr key={String(tx.id)}>
                        <td className="fx-mono">{String(tx.id)}</td>
                        <td className="fx-wrap-anywhere">
                          {String(tx.customer_name)} ({String(tx.customer_phone)})
                        </td>
                        <td className="fx-mono">{formatRm(Number(tx.payable_sen || 0))}</td>
                        <td>
                          <span className="fx-badge fx-badge-age">{String(tx.status)}</span>
                        </td>
                        <td>
                          <button
                            type="button"
                            className="fx-btn fx-btn-secondary"
                            onClick={() => {
                              setTab('orders');
                              void openOrderInspector(String(tx.id));
                            }}
                          >
                            Urus
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* 2. ORDER MANAGEMENT */}
        {tab === 'orders' && (
          <section>
            <div className="fx-filter-bar">
              <div style={{ flex: '1 1 240px' }}>
                <input
                  type="search"
                  placeholder="Cari ID pesanan, nama, telefon atau rujukan TNG..."
                  value={orderSearch}
                  onChange={(e) => setOrderSearch(e.target.value)}
                />
              </div>
              <div style={{ flex: '0 1 240px' }}>
                <select
                  value={orderStatusFilter}
                  onChange={(e) => setOrderStatusFilter(e.target.value)}
                  aria-label="Tapis status pesanan"
                >
                  <option value="all">Semua Status</option>
                  {Object.entries(ORDER_STATUS_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v.bm}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="fx-table-scroll" style={{ marginBottom: '1.5rem' }}>
              <table className="fx-data-table">
                <thead>
                  <tr>
                    <th>ID Pesanan</th>
                    <th>Pelanggan</th>
                    <th>Jumlah</th>
                    <th>Status</th>
                    <th>Rujukan Disahkan</th>
                    <th>Tindakan</th>
                  </tr>
                </thead>
                <tbody>
                  {orders.length === 0 ? (
                    <tr>
                      <td colSpan={6}>Tiada pesanan ditemui untuk carian semasa.</td>
                    </tr>
                  ) : (
                    orders.map((o) => (
                      <tr key={String(o.id)}>
                        <td className="fx-mono">{String(o.id)}</td>
                        <td className="fx-wrap-anywhere">
                          <strong>{String(o.customer_name)}</strong>
                          <div style={{ fontSize: 'var(--fx-text-xs)', color: 'var(--fx-ink-muted)' }}>
                            {String(o.customer_phone)}
                          </div>
                        </td>
                        <td className="fx-mono">{formatRm(Number(o.payable_sen || 0))}</td>
                        <td>
                          <span
                            className={`fx-badge ${
                              o.status === 'paid'
                                ? 'fx-badge-ok'
                                : o.status === 'proof_submitted' || o.status === 'paid_after_expiry'
                                  ? 'fx-badge-demo'
                                  : 'fx-badge-age'
                            }`}
                          >
                            {String(o.status)}
                          </span>
                        </td>
                        <td className="fx-mono">{String(o.payment_reference || '—')}</td>
                        <td>
                          <button
                            type="button"
                            className="fx-btn fx-btn-primary"
                            onClick={() => void openOrderInspector(String(o.id))}
                          >
                            Periksa &amp; Sahkan
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {selectedOrderDetail && (() => {
              const ord = selectedOrderDetail.order as Record<string, unknown>;
              const ordId = String(ord.id);
              return (
                <div className="fx-sheet">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
                    <h3 className="fx-mono">Butiran Pesanan: {ordId}</h3>
                    <button
                      type="button"
                      className="fx-btn fx-btn-muted"
                      onClick={() => setSelectedOrderDetail(null)}
                    >
                      Tutup Panel
                    </button>
                  </div>

                  <p style={{ fontSize: 'var(--fx-text-sm)', color: 'var(--fx-ink-muted)', marginBottom: '1rem' }}>
                    Status: <strong>{String(ord.status)}</strong> · Jumlah: <strong>{formatRm(Number(ord.payable_sen || 0))}</strong> · Rujukan Pelanggan (Belum Disahkan): <span className="fx-mono">{String(ord.customer_submitted_reference || 'tiada')}</span>
                  </p>

                  {regeneratedUrl && (
                    <div className="fx-alert fx-alert-ok">
                      <div style={{ fontWeight: 700 }}>Pautan Baharu Dijana (Pautan Lama Dibatalkan):</div>
                      <div className="fx-mono fx-wrap-anywhere" style={{ margin: '0.4rem 0' }}>
                        {regeneratedUrl.url}
                      </div>
                      <a
                        href={regeneratedUrl.wa}
                        target="_blank"
                        rel="noreferrer"
                        className="fx-btn fx-btn-primary"
                      >
                        Hantar Pautan Baharu ke WhatsApp Pelanggan
                      </a>
                    </div>
                  )}

                  {/* Confirm Paid Box */}
                  <div style={{ display: 'grid', gap: '0.75rem', marginBottom: '1.25rem' }}>
                    <div className="fx-field" style={{ marginBottom: 0 }}>
                      <label className="fx-label" htmlFor="fx-ver-ref">
                        Rujukan Transaksi TNG Sebenar (Disemak dalam Aplikasi TNG Merchant) *
                      </label>
                      <input
                        id="fx-ver-ref"
                        type="text"
                        placeholder="Masukkan ID transaksi TNG yang disahkan..."
                        value={verifiedRefInput}
                        onChange={(e) => setVerifiedRefInput(e.target.value)}
                      />
                    </div>
                    <div className="fx-field" style={{ marginBottom: 0 }}>
                      <label className="fx-label" htmlFor="fx-ord-notes">
                        Nota Dalaman Penjual
                      </label>
                      <input
                        id="fx-ord-notes"
                        type="text"
                        value={orderNotesInput}
                        onChange={(e) => setOrderNotesInput(e.target.value)}
                      />
                    </div>

                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
                      <button
                        type="button"
                        className="fx-btn fx-btn-primary"
                        onClick={() =>
                          void executeOrderAction(ordId, {
                            action: 'confirm_paid',
                            payment_reference: verifiedRefInput,
                            notes: orderNotesInput,
                          })
                        }
                      >
                        Sahkan Bayaran Diterima (Unlock PDF)
                      </button>
                      <button
                        type="button"
                        className="fx-btn fx-btn-secondary"
                        onClick={() =>
                          void executeOrderAction(ordId, {
                            action: 'mark_needs_review',
                            notes: orderNotesInput,
                          })
                        }
                      >
                        Tanda Perlu Semakan
                      </button>
                      <button
                        type="button"
                        className="fx-btn fx-btn-danger"
                        onClick={() =>
                          void executeOrderAction(ordId, {
                            action: 'cancel',
                            notes: orderNotesInput,
                          })
                        }
                      >
                        Batalkan Pesanan
                      </button>
                      <button
                        type="button"
                        className="fx-btn fx-btn-secondary"
                        onClick={() =>
                          void executeOrderAction(ordId, { action: 'regenerate_link' })
                        }
                      >
                        Jana Semula Pautan Peribadi
                      </button>
                      <button
                        type="button"
                        className="fx-btn fx-btn-secondary"
                        onClick={() =>
                          void executeOrderAction(ordId, { action: 'reset_downloads' })
                        }
                      >
                        Reset Had Muat Turun
                      </button>
                      <a
                        href={String(selectedOrderDetail.whatsapp_customer_url || '#')}
                        target="_blank"
                        rel="noreferrer"
                        className="fx-btn fx-btn-muted"
                      >
                        Buka WhatsApp Pelanggan
                      </a>
                      <button
                        type="button"
                        className="fx-btn fx-btn-muted"
                        onClick={() =>
                          void executeOrderAction(ordId, { action: 'mark_customer_notified' })
                        }
                      >
                        Tanda Pelanggan Dimaklumkan
                      </button>
                    </div>
                  </div>

                  {/* Extend Access & Record Refund */}
                  <div className="fx-two-col" style={{ paddingTop: '1rem', borderTop: '1px solid var(--fx-border)' }}>
                    <div>
                      <h4 style={{ marginBottom: '0.5rem' }}>Lanjutkan Tempoh Akses</h4>
                      <div style={{ display: 'flex', gap: '0.5rem' }}>
                        <input
                          type="number"
                          min={1}
                          max={365}
                          value={extendDaysInput}
                          onChange={(e) => setExtendDaysInput(e.target.value)}
                          aria-label="Hari tambahan"
                        />
                        <button
                          type="button"
                          className="fx-btn fx-btn-secondary"
                          onClick={() =>
                            void executeOrderAction(ordId, {
                              action: 'extend_access',
                              extra_days: Number(extendDaysInput),
                            })
                          }
                        >
                          + Hari Akses
                        </button>
                      </div>
                    </div>

                    <div>
                      <h4 style={{ marginBottom: '0.5rem' }}>Rekod Bayaran Balik (Manual TNG)</h4>
                      <div style={{ display: 'grid', gap: '0.45rem' }}>
                        <input
                          type="number"
                          step="0.01"
                          placeholder="Jumlah RM (cth: 15.00)"
                          value={refundRmInput}
                          onChange={(e) => setRefundRmInput(e.target.value)}
                        />
                        <input
                          type="text"
                          placeholder="Sebab bayaran balik"
                          value={refundReasonInput}
                          onChange={(e) => setRefundReasonInput(e.target.value)}
                        />
                        <input
                          type="text"
                          placeholder="Rujukan pemulangan TNG"
                          value={refundRefInput}
                          onChange={(e) => setRefundRefInput(e.target.value)}
                        />
                        <button
                          type="button"
                          className="fx-btn fx-btn-danger"
                          onClick={() =>
                            void executeOrderAction(ordId, {
                              action: 'record_refund',
                              amount_sen: Math.round(Number(refundRmInput || 0) * 100),
                              reason: refundReasonInput,
                              refund_reference: refundRefInput,
                            })
                          }
                        >
                          Rekod Bayaran Balik
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })()}
          </section>
        )}

        {/* 3. PRODUCT MANAGEMENT & MOBILE R2 UPLOADS */}
        {tab === 'products' && (
          <section>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.5rem' }}>
              <h2 style={{ fontSize: 'var(--fx-text-lg)' }}>
                Urus Katalog Buku &amp; Edisi PDF (Tanpa Redeploy)
              </h2>
              <button
                type="button"
                className="fx-btn fx-btn-primary"
                onClick={() =>
                  setEditingProd({
                    title_bm: '',
                    title_en: '',
                    slug: '',
                    description_bm: '',
                    description_en: '',
                    age_min: 6,
                    age_max: 9,
                    theme: 'stem',
                    price_sen: 1500,
                    compare_at_price_sen: 2900,
                    is_demo: 0,
                    sort_order: (products.length + 1) * 10,
                  })
                }
              >
                + Tambah Buku Baharu
              </button>
            </div>

            {editingProd && (
              <form className="fx-sheet" onSubmit={handleSaveProduct}>
                <h3 style={{ marginBottom: '1rem' }}>
                  {editingProd.id ? `Sunting Produk: ${String(editingProd.title_bm)}` : 'Tambah Produk Baharu'}
                </h3>
                <div className="fx-two-col">
                  <div className="fx-field">
                    <label className="fx-label">Tajuk (Bahasa Malaysia) *</label>
                    <input
                      type="text"
                      required
                      value={String(editingProd.title_bm || '')}
                      onChange={(e) => setEditingProd({ ...editingProd, title_bm: e.target.value })}
                    />
                  </div>
                  <div className="fx-field">
                    <label className="fx-label">Tajuk (English)</label>
                    <input
                      type="text"
                      value={String(editingProd.title_en || '')}
                      onChange={(e) => setEditingProd({ ...editingProd, title_en: e.target.value })}
                    />
                  </div>
                  <div className="fx-field">
                    <label className="fx-label">Harga Jualan (dalam sen, cth 1500 = RM15.00)</label>
                    <input
                      type="number"
                      min={0}
                      required
                      value={Number(editingProd.price_sen ?? 1500)}
                      onChange={(e) =>
                        setEditingProd({ ...editingProd, price_sen: Number(e.target.value) })
                      }
                    />
                  </div>
                  <div className="fx-field">
                    <label className="fx-label">Harga Perbandingan / Asal (sen)</label>
                    <input
                      type="number"
                      min={0}
                      value={Number(editingProd.compare_at_price_sen ?? 2900)}
                      onChange={(e) =>
                        setEditingProd({
                          ...editingProd,
                          compare_at_price_sen: e.target.value ? Number(e.target.value) : null,
                        })
                      }
                    />
                  </div>
                  <div className="fx-field">
                    <label className="fx-label">Umur Minimum &amp; Maksimum</label>
                    <div style={{ display: 'flex', gap: '0.5rem' }}>
                      <input
                        type="number"
                        min={0}
                        max={18}
                        value={Number(editingProd.age_min ?? 5)}
                        onChange={(e) =>
                          setEditingProd({ ...editingProd, age_min: Number(e.target.value) })
                        }
                      />
                      <input
                        type="number"
                        min={0}
                        max={18}
                        value={Number(editingProd.age_max ?? 12)}
                        onChange={(e) =>
                          setEditingProd({ ...editingProd, age_max: Number(e.target.value) })
                        }
                      />
                    </div>
                  </div>
                  <div className="fx-field">
                    <label className="fx-label">Tema Katalog</label>
                    <select
                      value={String(editingProd.theme || 'stem')}
                      onChange={(e) => setEditingProd({ ...editingProd, theme: e.target.value })}
                    >
                      <option value="stem">Sains &amp; Logik STEM</option>
                      <option value="school-readiness">Kesediaan Sekolah</option>
                      <option value="financial-literacy">Literasi Wang</option>
                      <option value="architecture-math">Geometri &amp; Ruang</option>
                      <option value="logic-puzzles">Pemanas Minda</option>
                    </select>
                  </div>
                </div>

                <div className="fx-field">
                  <label className="fx-label">Penerangan (BM)</label>
                  <textarea
                    rows={2}
                    value={String(editingProd.description_bm || '')}
                    onChange={(e) =>
                      setEditingProd({ ...editingProd, description_bm: e.target.value })
                    }
                  />
                </div>
                <div className="fx-field">
                  <label className="fx-label">Penerangan (EN)</label>
                  <textarea
                    rows={2}
                    value={String(editingProd.description_en || '')}
                    onChange={(e) =>
                      setEditingProd({ ...editingProd, description_en: e.target.value })
                    }
                  />
                </div>

                <div style={{ display: 'flex', gap: '0.65rem', flexWrap: 'wrap' }}>
                  <button type="submit" className="fx-btn fx-btn-primary">
                    Simpan Maklumat Produk
                  </button>
                  <button
                    type="button"
                    className="fx-btn fx-btn-secondary"
                    onClick={() => setEditingProd(null)}
                  >
                    Tutup Borang
                  </button>
                </div>

                {Boolean(editingProd.id) && (
                  <div style={{ marginTop: '1.5rem', paddingTop: '1.25rem', borderTop: '1px solid var(--fx-border)' }}>
                    <h4 style={{ marginBottom: '0.75rem' }}>
                      Muat Naik Fail dari Telefon / Komputer ke Cloudflare R2
                    </h4>
                    <div className="fx-two-col">
                      <div>
                        <label className="fx-label">1. PDF Edisi Warna Penuh (Wajib) *</label>
                        <input
                          type="file"
                          accept="application/pdf"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) {
                              void handleMobileFileUpload({
                                file: f,
                                kind: 'edition_pdf',
                                productId: String(editingProd.id),
                                edition: 'full_color',
                              });
                            }
                          }}
                        />
                      </div>
                      <div>
                        <label className="fx-label">2. PDF Edisi Jimat Dakwat (Wajib) *</label>
                        <input
                          type="file"
                          accept="application/pdf"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) {
                              void handleMobileFileUpload({
                                file: f,
                                kind: 'edition_pdf',
                                productId: String(editingProd.id),
                                edition: 'low_ink',
                              });
                            }
                          }}
                        />
                      </div>
                      <div>
                        <label className="fx-label">3. PDF Bonus / Panduan (Pilihan)</label>
                        <input
                          type="file"
                          accept="application/pdf"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) {
                              void handleMobileFileUpload({
                                file: f,
                                kind: 'edition_pdf',
                                productId: String(editingProd.id),
                                edition: 'bonus',
                              });
                            }
                          }}
                        />
                      </div>
                      <div>
                        <label className="fx-label">4. Gambar Kulit Buku Awam (PNG/JPG/WEBP/SVG)</label>
                        <input
                          type="file"
                          accept="image/*"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) {
                              void handleMobileFileUpload({
                                file: f,
                                kind: 'cover_image',
                                productId: String(editingProd.id),
                              });
                            }
                          }}
                        />
                      </div>
                    </div>

                    <div style={{ marginTop: '1rem' }}>
                      <label className="fx-label">
                        Sandaran Papan Pemuka R2: Daftar Kunci Objek R2 Sedia Ada (`products/&lt;slug&gt;/...`)
                      </label>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
                        <select
                          style={{ width: 'auto' }}
                          value={existingR2Edition}
                          onChange={(e) =>
                            setExistingR2Edition(
                              e.target.value as 'full_color' | 'low_ink' | 'bonus'
                            )
                          }
                        >
                          <option value="full_color">full_color</option>
                          <option value="low_ink">low_ink</option>
                          <option value="bonus">bonus</option>
                        </select>
                        <input
                          type="text"
                          style={{ flex: '1 1 240px' }}
                          placeholder="products/misi-hari-pertama/v1/full-color.pdf"
                          value={existingR2KeyInput}
                          onChange={(e) => setExistingR2KeyInput(e.target.value)}
                        />
                        <button
                          type="button"
                          className="fx-btn fx-btn-secondary"
                          onClick={() => void handleRegisterExistingR2(String(editingProd.id))}
                        >
                          Sahkan &amp; Daftar R2
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </form>
            )}

            <div className="fx-table-scroll">
              <table className="fx-data-table">
                <thead>
                  <tr>
                    <th>Susunan</th>
                    <th>Tajuk Buku</th>
                    <th>Harga</th>
                    <th>Edisi Aktif R2</th>
                    <th>Status</th>
                    <th>Tindakan</th>
                  </tr>
                </thead>
                <tbody>
                  {products.map((p, idx) => {
                    const pAssets = ((p.assets || []) as Array<Record<string, unknown>>).filter(
                      (a) => Number(a.active) === 1
                    );
                    return (
                      <tr key={String(p.id)}>
                        <td>
                          <div style={{ display: 'flex', gap: '0.25rem' }}>
                            <button
                              type="button"
                              className="fx-btn fx-btn-muted"
                              style={{ padding: '0.2rem 0.5rem', minHeight: '36px' }}
                              onClick={() => void handleMoveProduct(idx, -1)}
                              aria-label="Naikkan susunan"
                            >
                              ↑
                            </button>
                            <button
                              type="button"
                              className="fx-btn fx-btn-muted"
                              style={{ padding: '0.2rem 0.5rem', minHeight: '36px' }}
                              onClick={() => void handleMoveProduct(idx, 1)}
                              aria-label="Turunkan susunan"
                            >
                              ↓
                            </button>
                          </div>
                        </td>
                        <td className="fx-wrap-anywhere">
                          <strong>{String(p.title_bm)}</strong>
                          <div style={{ fontSize: 'var(--fx-text-xs)', color: 'var(--fx-ink-muted)' }}>
                            Umur {String(p.age_min)}–{String(p.age_max)} · {String(p.theme)}
                          </div>
                        </td>
                        <td className="fx-mono">{formatRm(Number(p.price_sen || 0))}</td>
                        <td className="fx-mono" style={{ fontSize: 'var(--fx-text-xs)' }}>
                          {pAssets.length === 0
                            ? 'Tiada PDF'
                            : pAssets.map((a) => `${String(a.edition)}(v${String(a.version)})`).join(', ')}
                        </td>
                        <td>
                          <span className={`fx-badge ${Number(p.published) === 1 ? 'fx-badge-ok' : 'fx-badge-age'}`}>
                            {Number(p.published) === 1 ? 'Diterbitkan' : 'Draf'}
                          </span>
                        </td>
                        <td>
                          <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                            <button
                              type="button"
                              className="fx-btn fx-btn-secondary"
                              onClick={() => setEditingProd(p)}
                            >
                              Sunting / PDF
                            </button>
                            <button
                              type="button"
                              className="fx-btn fx-btn-primary"
                              onClick={() =>
                                void handleTogglePublish(String(p.id), Number(p.published) !== 1)
                              }
                            >
                              {Number(p.published) === 1 ? 'Nyahaktif' : 'Terbitkan'}
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* 4. CUSTOMERS */}
        {tab === 'customers' && (
          <section>
            <h2 style={{ fontSize: 'var(--fx-text-lg)', marginBottom: '1rem' }}>
              Direktori Pelanggan (Unik mengikut Telefon WhatsApp)
            </h2>
            <div className="fx-table-scroll">
              <table className="fx-data-table">
                <thead>
                  <tr>
                    <th>Telefon WhatsApp</th>
                    <th>Nama Terkini</th>
                    <th>Jumlah Pesanan</th>
                    <th>Pesanan Dibayar</th>
                    <th>Jumlah Belian Disahkan</th>
                  </tr>
                </thead>
                <tbody>
                  {customers.length === 0 ? (
                    <tr>
                      <td colSpan={5}>Tiada rekod pelanggan lagi.</td>
                    </tr>
                  ) : (
                    customers.map((c) => (
                      <tr key={String(c.customer_phone)}>
                        <td className="fx-mono">{String(c.customer_phone)}</td>
                        <td className="fx-wrap-anywhere">{String(c.customer_name)}</td>
                        <td className="fx-mono">{Number(c.total_orders || 0)}</td>
                        <td className="fx-mono">
                          {Number(c.paid_orders || 0)}{' '}
                          {Number(c.paid_orders || 0) >= 2 && (
                            <span className="fx-badge fx-badge-ok">Berulang</span>
                          )}
                        </td>
                        <td className="fx-mono">{formatRm(Number(c.active_paid_sen || 0))}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* 5. REPORTS & ANALYTICS (D1 ONLY) */}
        {tab === 'reports' && (
          <section>
            <div className="fx-filter-bar">
              <div style={{ display: 'flex', gap: '0.65rem', alignItems: 'center', flexWrap: 'wrap' }}>
                <label className="fx-label" style={{ marginBottom: 0 }}>
                  Dari (MYT):
                </label>
                <input
                  type="date"
                  style={{ width: 'auto' }}
                  value={reportFrom}
                  onChange={(e) => setReportFrom(e.target.value)}
                />
                <label className="fx-label" style={{ marginBottom: 0 }}>
                  Hingga (MYT):
                </label>
                <input
                  type="date"
                  style={{ width: 'auto' }}
                  value={reportTo}
                  onChange={(e) => setReportTo(e.target.value)}
                />
              </div>

              <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
                {(['orders', 'sales', 'products', 'customers', 'refunds'] as const).map((kind) => (
                  <a
                    key={kind}
                    className="fx-btn fx-btn-secondary"
                    href={`/api/admin/exports/${kind}.csv?from=${encodeURIComponent(reportFrom)}&to=${encodeURIComponent(reportTo)}`}
                  >
                    CSV {kind}
                  </a>
                ))}
              </div>
            </div>

            <div className="fx-kpi-strip">
              <div className="fx-kpi-cell">
                <div className="fx-kpi-label">Jualan Kasar (Disahkan)</div>
                <div className="fx-kpi-val">{formatRm(reportSummary.gross_sales_sen || 0)}</div>
              </div>
              <div className="fx-kpi-cell">
                <div className="fx-kpi-label">Bayaran Balik</div>
                <div className="fx-kpi-val">{formatRm(reportSummary.refund_amount_sen || 0)}</div>
              </div>
              <div className="fx-kpi-cell">
                <div className="fx-kpi-label">Hasil Bersih (Bukan Untung)</div>
                <div className="fx-kpi-val">{formatRm(reportSummary.net_revenue_sen || 0)}</div>
              </div>
              <div className="fx-kpi-cell">
                <div className="fx-kpi-label">Purata Pesanan (AOV)</div>
                <div className="fx-kpi-val">{formatRm(reportSummary.average_order_value_sen || 0)}</div>
              </div>
              <div className="fx-kpi-cell">
                <div className="fx-kpi-label">Pelanggan Unik / Berulang</div>
                <div className="fx-kpi-val">
                  {reportSummary.unique_customers || 0} / {reportSummary.repeat_customers || 0}
                </div>
              </div>
              <div className="fx-kpi-cell">
                <div className="fx-kpi-label">Dibayar / Belum / Tamat / Refund</div>
                <div className="fx-kpi-val" style={{ fontSize: '0.98rem' }}>
                  {reportSummary.paid_orders || 0} / {reportSummary.pending_orders || 0} /{' '}
                  {reportSummary.expired_orders || 0} / {reportSummary.refunded_orders || 0}
                </div>
              </div>
            </div>

            {/* Visual Daily Net Revenue Bar Chart */}
            <div className="fx-sheet">
              <h3 style={{ marginBottom: '0.75rem' }}>
                Aliran Hasil Harian (Zon Masa Malaysia · Asia/Kuala_Lumpur)
              </h3>
              {dailySeries.length === 0 ? (
                <p style={{ color: 'var(--fx-ink-muted)' }}>
                  Tiada transaksi disahkan dalam julat tarikh ini. (Pesanan belum bayar tidak dikira sebagai hasil.)
                </p>
              ) : (
                <div style={{ display: 'grid', gap: '0.5rem' }}>
                  {dailySeries.map((d) => {
                    const maxSen = Math.max(
                      1,
                      ...dailySeries.map((x) => Math.max(0, x.net_revenue_sen))
                    );
                    const pct = Math.max(4, Math.round((Math.max(0, d.net_revenue_sen) / maxSen) * 100));
                    return (
                      <div
                        key={d.period}
                        style={{ display: 'grid', gridTemplateColumns: '110px 1fr 120px', gap: '0.75rem', alignItems: 'center' }}
                      >
                        <span className="fx-mono" style={{ fontSize: 'var(--fx-text-xs)' }}>
                          {d.period}
                        </span>
                        <div style={{ background: 'var(--fx-surface-muted)', borderRadius: '6px', height: '18px', overflow: 'hidden' }}>
                          <div
                            style={{
                              width: `${pct}%`,
                              height: '100%',
                              background: 'var(--fx-primary)',
                            }}
                          />
                        </div>
                        <span className="fx-mono" style={{ textAlign: 'right', fontSize: 'var(--fx-text-sm)', fontWeight: 700 }}>
                          {formatRm(d.net_revenue_sen)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </section>
        )}

        {/* 6. SETTINGS, RECONCILIATION & BACKUPS */}
        {tab === 'settings' && (
          <section className="fx-two-col">
            <form
              className="fx-sheet"
              onSubmit={async (e) => {
                e.preventDefault();
                const res = await adminFetch('/api/admin/settings', {
                  method: 'PUT',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ settings: settingsForm }),
                });
                const d = await res.json();
                if (!res.ok) {
                  setErrorBanner(d.error || 'Gagal menyimpan tetapan.');
                } else {
                  setToast('Tetapan kedai disimpan dalam D1.');
                  setSettingsForm(d.settings);
                }
              }}
            >
              <h2 style={{ fontSize: 'var(--fx-text-lg)', marginBottom: '1rem' }}>
                Tetapan Kedai &amp; Pembayaran TNG
              </h2>
              {[
                ['shop_name', 'Nama Kedai'],
                ['tng_merchant_name', 'Nama Akaun TNG Merchant'],
                ['tng_payment_link', 'Pautan Pembayaran TNG'],
                ['whatsapp_number', 'Nombor WhatsApp Penjual (601...)'],
                ['telegram_chat_id', 'ID Sembang Telegram (Token Bot disimpan dalam Cloudflare Secret)'],
                ['order_expiry_hours', 'Tempoh Tamat Pesanan Belum Bayar (Jam)'],
                ['access_days', 'Tempoh Akses Muat Turun Pelanggan (Hari)'],
                ['max_downloads_per_asset', 'Had Sesi Muat Turun setiap Edisi PDF'],
              ].map(([key, label]) => (
                <div className="fx-field" key={key}>
                  <label className="fx-label">{label}</label>
                  <input
                    type="text"
                    value={settingsForm[key] || ''}
                    onChange={(e) => setSettingsForm({ ...settingsForm, [key]: e.target.value })}
                  />
                </div>
              ))}

              <div className="fx-field">
                <label className="fx-label">Mod Penyelenggaraan</label>
                <select
                  value={settingsForm.maintenance_mode || 'false'}
                  onChange={(e) =>
                    setSettingsForm({ ...settingsForm, maintenance_mode: e.target.value })
                  }
                >
                  <option value="false">Tidak Aktif (Kedai Dibuka)</option>
                  <option value="true">Aktif (Sekat Pesanan Baharu)</option>
                </select>
              </div>

              <div className="fx-field">
                <label className="fx-label">Muat Naik Gambar Kod QR TNG Merchant Baharu</label>
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleMobileFileUpload({ file: f, kind: 'tng_qr' });
                  }}
                />
              </div>

              <button type="submit" className="fx-btn fx-btn-primary">
                Simpan Tetapan
              </button>
            </form>

            <div>
              <div className="fx-sheet">
                <h3 style={{ marginBottom: '0.5rem' }}>
                  Semakan Integriti &amp; Penyesuaian Pangkalan Data D1 / R2
                </h3>
                <p style={{ fontSize: 'var(--fx-text-sm)', color: 'var(--fx-ink-muted)', marginBottom: '1rem' }}>
                  Gunakan selepas suntingan terus SQL D1 oleh pemilik untuk mengesan pesanan tidak konsisten atau objek R2 yang hilang.
                </p>
                <button
                  type="button"
                  className="fx-btn fx-btn-secondary"
                  onClick={async () => {
                    const res = await adminFetch('/api/admin/reconcile', { method: 'POST' });
                    if (res.ok) setReconcileResult(await res.json());
                  }}
                >
                  Jalankan Semakan Integriti Sekarang
                </button>
                {reconcileResult && (
                  <pre
                    className="fx-mono"
                    style={{
                      marginTop: '1rem',
                      padding: '0.75rem',
                      background: 'var(--fx-surface-muted)',
                      borderRadius: '8px',
                      fontSize: 'var(--fx-text-xs)',
                      overflowX: 'auto',
                    }}
                  >
                    {JSON.stringify(reconcileResult, null, 2)}
                  </pre>
                )}
              </div>

              <div className="fx-sheet">
                <h3 style={{ marginBottom: '0.5rem' }}>Sandaran Peribadi R2 (D1 + Inventori SHA-256)</h3>
                <button
                  type="button"
                  className="fx-btn fx-btn-primary"
                  onClick={async () => {
                    const res = await adminFetch('/api/admin/backups/run', { method: 'POST' });
                    if (res.ok) {
                      setToast('Sandaran peribadi R2 berjaya dijana!');
                      await loadActiveTab();
                    }
                  }}
                >
                  Jana Sandaran R2 Sekarang
                </button>
                <ul className="fx-clean-list" style={{ marginTop: '0.85rem', fontSize: 'var(--fx-text-xs)' }}>
                  {backupsList.map((b) => (
                    <li key={String(b.id)} className="fx-mono fx-wrap-anywhere">
                      {String(b.backup_r2_key)} ({Number(b.size_bytes)}B)
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </section>
        )}

        {/* 7. AUDIT HISTORY */}
        {tab === 'audit' && (
          <section>
            <h2 style={{ fontSize: 'var(--fx-text-lg)', marginBottom: '1rem' }}>
              Rekod Audit Sistem &amp; Pentadbir
            </h2>
            <div className="fx-table-scroll">
              <table className="fx-data-table">
                <thead>
                  <tr>
                    <th>Masa (UTC)</th>
                    <th>Pelaku</th>
                    <th>Tindakan</th>
                    <th>ID Pesanan</th>
                    <th>Perubahan Selepas</th>
                  </tr>
                </thead>
                <tbody>
                  {auditLog.map((a) => (
                    <tr key={String(a.id)}>
                      <td className="fx-mono" style={{ fontSize: 'var(--fx-text-xs)' }}>
                        {String(a.at)}
                      </td>
                      <td>{String(a.actor)}</td>
                      <td className="fx-mono">{String(a.action)}</td>
                      <td className="fx-mono">{String(a.order_id || '—')}</td>
                      <td className="fx-mono fx-wrap-anywhere" style={{ fontSize: 'var(--fx-text-xs)' }}>
                        {String(a.after || '')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}

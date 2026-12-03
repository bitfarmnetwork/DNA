import React, { useCallback, useEffect, useState } from 'react';
import { ORDER_STATUS_LABELS, type Locale } from '../i18n';
import { formatRm } from '../types';

interface ProtectedOrderPayload {
  order: {
    id: string;
    status: string;
    customer_name: string;
    total_sen: number;
    payable_sen: number;
    payable_display: string;
    customer_submitted_reference: string | null;
    proof_submitted_at: string | null;
    paid_at: string | null;
    expires_at: string;
    access_expires_at: string | null;
    downloads_unlocked: boolean;
    created_at: string;
  };
  items: Array<{
    product_id: string;
    title: string;
    price_sen: number;
    assets: Array<{
      asset_id: string;
      edition: 'full_color' | 'low_ink' | 'bonus';
      label: string;
      version: number;
      size_bytes: number;
      used_sessions: number;
      max_sessions: number;
      remaining_sessions: number;
      download_url: string | null;
    }>;
  }>;
  payment: {
    tng_merchant_name: string;
    tng_payment_link: string;
    tng_qr_url: string;
    whatsapp_proof_url: string;
    whatsapp_support_url: string;
  };
}

export function OrderStatusView({
  orderId,
  initialToken,
  locale,
  onBackToStore,
}: {
  orderId: string;
  initialToken: string;
  locale: Locale;
  onBackToStore: () => void;
}) {
  const [data, setData] = useState<ProtectedOrderPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [unauthorized, setUnauthorized] = useState(false);
  const [customerRef, setCustomerRef] = useState('');
  const [proofBusy, setProofBusy] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [copiedField, setCopiedField] = useState('');
  const [countdownText, setCountdownText] = useState('');
  const [savedBookmarkUrl, setSavedBookmarkUrl] = useState('');

  useEffect(() => {
    if (initialToken) {
      const fullPrivateUrl = `${window.location.origin}/order/${encodeURIComponent(orderId)}?t=${encodeURIComponent(initialToken)}`;
      setSavedBookmarkUrl(fullPrivateUrl);
      try {
        sessionStorage.setItem(`fx_saved_link_${orderId}`, fullPrivateUrl);
      } catch {
        // ignore
      }
    } else {
      try {
        setSavedBookmarkUrl(sessionStorage.getItem(`fx_saved_link_${orderId}`) || '');
      } catch {
        // ignore
      }
    }
  }, [orderId, initialToken]);

  const fetchOrder = useCallback(async (tokenToExchange?: string) => {
    setLoading(true);
    const qs = tokenToExchange ? `?t=${encodeURIComponent(tokenToExchange)}` : '';
    try {
      const res = await fetch(`/api/orders/${encodeURIComponent(orderId)}${qs}`, {
        credentials: 'same-origin',
        cache: 'no-store',
        referrerPolicy: 'no-referrer',
      });
      if (!res.ok) {
        setUnauthorized(true);
        setData(null);
        setLoading(false);
        return;
      }
      const payload = (await res.json()) as ProtectedOrderPayload;
      setData(payload);
      setCustomerRef(payload.order.customer_submitted_reference || '');
      setUnauthorized(false);

      // Strip secret `?t=` from the visible browser URL bar once the HttpOnly session cookie is established!
      if (tokenToExchange && window.location.search.includes('t=')) {
        window.history.replaceState({}, '', `/order/${encodeURIComponent(orderId)}`);
      }
    } catch {
      setFeedback('Gagal memuatkan status pesanan. Sila semak sambungan internet anda.');
    } finally {
      setLoading(false);
    }
  }, [orderId]);

  useEffect(() => {
    void fetchOrder(initialToken || undefined);
  }, [fetchOrder, initialToken]);

  // Live payment expiry countdown (`tabular-nums`)
  useEffect(() => {
    if (!data?.order.expires_at) return;
    const updateTimer = () => {
      const diffMs = Date.parse(data.order.expires_at) - Date.now();
      if (diffMs <= 0) {
        setCountdownText(locale === 'bm' ? 'Tamat tempoh' : 'Expired');
        return;
      }
      const hrs = Math.floor(diffMs / 3_600_000);
      const mins = Math.floor((diffMs % 3_600_000) / 60_000);
      const secs = Math.floor((diffMs % 60_000) / 1000);
      setCountdownText(
        `${String(hrs).padStart(2, '0')}j : ${String(mins).padStart(2, '0')}m : ${String(secs).padStart(2, '0')}s`
      );
    };
    updateTimer();
    const timer = window.setInterval(updateTimer, 1000);
    return () => window.clearInterval(timer);
  }, [data?.order.expires_at, locale]);

  async function copyText(label: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(label);
      window.setTimeout(() => setCopiedField(''), 2200);
    } catch {
      setFeedback(value);
    }
  }

  async function handleConfirmProofSent() {
    if (!data || proofBusy) return;
    setProofBusy(true);
    setFeedback('');
    try {
      const res = await fetch(`/api/orders/${encodeURIComponent(orderId)}/proof`, {
        method: 'POST',
        credentials: 'same-origin',
        referrerPolicy: 'no-referrer',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ customer_reference: customerRef }),
      });
      const json = await res.json();
      if (!res.ok) {
        setFeedback(json.error || 'Gagal mengemas kini status bukti.');
      } else {
        setFeedback(
          locale === 'bm'
            ? 'Terima kasih! Status dikemas kini kepada Bukti Dihantar. Penjual akan menyemak transaksi TNG sebenar anda.'
            : 'Thank you! Order updated to Proof Submitted. The merchant will verify your received TNG transaction.'
        );
        await fetchOrder();
      }
    } finally {
      setProofBusy(false);
    }
  }

  if (loading) {
    return (
      <main className="fx-container fx-order-shell">
        <div className="fx-sheet">
          <p>{locale === 'bm' ? 'Memuatkan maklumat pesanan peribadi...' : 'Loading private order status...'}</p>
        </div>
      </main>
    );
  }

  if (unauthorized || !data) {
    return (
      <main className="fx-container fx-order-shell">
        <div className="fx-sheet">
          <h1 style={{ fontSize: 'var(--fx-text-xl)', marginBottom: '0.75rem' }}>
            {locale === 'bm'
              ? 'Pautan Status Pesanan Tidak Sah atau Telah Dibatalkan'
              : 'Invalid or Revoked Order Status Link'}
          </h1>
          <p style={{ color: 'var(--fx-ink-muted)', marginBottom: '1.25rem' }}>
            {locale === 'bm'
              ? 'Demi keselamatan pelanggan, tiada maklumat pesanan dipaparkan tanpa token pengesahan yang sah. Jika anda kehilangan pautan peribadi anda, sila hubungi penjual melalui WhatsApp untuk pengesahan dan pautan baharu.'
              : 'To protect customer privacy, no order details are shown without a valid private token. If you lost your link, contact the merchant via WhatsApp for identity verification and link recovery.'}
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem' }}>
            <a
              className="fx-btn fx-btn-primary"
              href="https://wa.me/60174846608?text=Salam%20FalconX%2C%20saya%20perlukan%20bantuan%20pemulihan%20pautan%20pesanan%20saya."
              target="_blank"
              rel="noreferrer"
            >
              {locale === 'bm' ? 'Bantuan Pemulihan Pautan (WhatsApp)' : 'WhatsApp Link Recovery Support'}
            </a>
            <button type="button" className="fx-btn fx-btn-secondary" onClick={onBackToStore}>
              {locale === 'bm' ? 'Kembali ke Kedai' : 'Back to Storefront'}
            </button>
          </div>
        </div>
      </main>
    );
  }

  const { order, items, payment } = data;
  const statusInfo = ORDER_STATUS_LABELS[order.status] || { bm: order.status, en: order.status };
  const exactRmDigits = (order.payable_sen / 100).toFixed(2);
  const showPaymentInstructions =
    order.status === 'pending_payment' ||
    order.status === 'proof_submitted' ||
    order.status === 'needs_review' ||
    order.status === 'expired' ||
    order.status === 'paid_after_expiry';

  return (
    <main className="fx-container fx-order-shell" id="main-content">
      <div style={{ marginBottom: '1.25rem', display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
        <button type="button" className="fx-btn fx-btn-secondary" onClick={onBackToStore}>
          {locale === 'bm' ? '← Kembali ke Katalog' : '← Back to Catalog'}
        </button>
        <button type="button" className="fx-btn fx-btn-muted" onClick={() => void fetchOrder()}>
          {locale === 'bm' ? 'Semak Status Terkini' : 'Refresh Order Status'}
        </button>
      </div>

      {/* Private Link Bookmark Reminder */}
      <div className="fx-alert fx-alert-warn">
        <div style={{ fontWeight: 700, marginBottom: '0.35rem' }}>
          {locale === 'bm'
            ? 'Simpan Pautan Status Pesanan Peribadi Anda'
            : 'Save Your Private Order Status Link'}
        </div>
        <p style={{ marginBottom: savedBookmarkUrl ? '0.6rem' : 0 }}>
          {locale === 'bm'
            ? 'Pautan ini ialah kunci muat turun buku PDF anda. Jangan kongsi pautan ini kepada orang awam.'
            : 'This private link is your key to download both PDF editions. Do not share it publicly.'}
        </p>
        {savedBookmarkUrl && (
          <button
            type="button"
            className="fx-btn fx-btn-secondary"
            onClick={() => void copyText('link', savedBookmarkUrl)}
          >
            {copiedField === 'link'
              ? locale === 'bm'
                ? 'Pautan Peribadi Disalin!'
                : 'Private Link Copied!'
              : locale === 'bm'
                ? 'Salin Pautan Peribadi Pesanan'
                : 'Copy Private Order Link'}
          </button>
        )}
      </div>

      {feedback && <div className="fx-alert fx-alert-ok">{feedback}</div>}

      {/* Order Summary Sheet */}
      <section className="fx-sheet">
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: '0.75rem', marginBottom: '1rem' }}>
          <div>
            <div style={{ fontSize: 'var(--fx-text-xs)', color: 'var(--fx-ink-muted)', fontWeight: 700 }}>
              {locale === 'bm' ? 'ID PESANAN' : 'ORDER ID'}
            </div>
            <h1 className="fx-mono" style={{ fontSize: '1.4rem' }}>
              {order.id}
            </h1>
          </div>
          <span
            className={`fx-badge ${
              order.status === 'paid'
                ? 'fx-badge-ok'
                : order.status === 'cancelled' || order.status === 'refunded'
                  ? 'fx-badge-danger'
                  : 'fx-badge-demo'
            }`}
            style={{ fontSize: 'var(--fx-text-sm)', padding: '0.4rem 0.8rem' }}
          >
            {locale === 'bm' ? statusInfo.bm : statusInfo.en}
          </span>
        </div>

        <table className="fx-kv-table">
          <tbody>
            <tr>
              <th>{locale === 'bm' ? 'Nama Pembeli' : 'Customer'}</th>
              <td className="fx-wrap-anywhere">{order.customer_name}</td>
            </tr>
            <tr>
              <th>{locale === 'bm' ? 'Jumlah Tepat Bayaran' : 'Exact Payable Amount'}</th>
              <td>
                <strong className="fx-mono" style={{ fontSize: '1.15rem', marginRight: '0.75rem' }}>
                  {order.payable_display}
                </strong>
                <button
                  type="button"
                  className="fx-btn fx-btn-muted"
                  style={{ minHeight: '36px', padding: '0.25rem 0.65rem' }}
                  onClick={() => void copyText('amount', exactRmDigits)}
                >
                  {copiedField === 'amount'
                    ? locale === 'bm'
                      ? 'Disalin!'
                      : 'Copied!'
                    : locale === 'bm'
                      ? `Salin Jumlah (${exactRmDigits})`
                      : `Copy Amount (${exactRmDigits})`}
                </button>
              </td>
            </tr>
            {order.status === 'pending_payment' && (
              <tr>
                <th>{locale === 'bm' ? 'Masa Bayaran Berbaki' : 'Payment Window Countdown'}</th>
                <td className="fx-mono" style={{ fontWeight: 700 }}>
                  {countdownText}
                </td>
              </tr>
            )}
            {order.access_expires_at && (
              <tr>
                <th>{locale === 'bm' ? 'Tamat Tempoh Akses Muat Turun' : 'Download Access Expiry'}</th>
                <td className="fx-mono">{new Date(order.access_expires_at).toLocaleString('ms-MY')}</td>
              </tr>
            )}
          </tbody>
        </table>
      </section>

      {/* Unlocked Private Digital Delivery */}
      {order.downloads_unlocked && (
        <section className="fx-sheet">
          <h2 style={{ fontSize: 'var(--fx-text-lg)', marginBottom: '0.5rem' }}>
            {locale === 'bm'
              ? 'Muat Turun Buku PDF Anda (2 Edisi Lengkap)'
              : 'Download Your PDF Workbooks (Both Complete Editions)'}
          </h2>
          <p style={{ color: 'var(--fx-ink-muted)', marginBottom: '1.25rem', fontSize: 'var(--fx-text-sm)' }}>
            {locale === 'bm'
              ? 'Nota penting: Penghantaran pelayan tidak mengesahkan fail telah berjaya disimpan ke dalam storan peranti anda. Sila pastikan fail dibuka dan disimpan dalam folder Files / Muat Turun anda.'
              : 'Important note: Server transmission does not prove local device storage succeeded. Verify the saved PDF inside your device’s Files / Downloads folder.'}
          </p>

          {items.map((item) => (
            <div
              key={item.product_id}
              style={{
                padding: '1rem 0',
                borderTop: '1px solid var(--fx-border)',
              }}
            >
              <h3 style={{ fontSize: '1.08rem', marginBottom: '0.75rem' }} className="fx-wrap-anywhere">
                {item.title}
              </h3>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.65rem' }}>
                {item.assets.map((asset) => {
                  const btnLabel =
                    asset.edition === 'full_color'
                      ? locale === 'bm'
                        ? 'Muat Turun Edisi Warna Penuh (PDF)'
                        : 'Download Full Color Edition (PDF)'
                      : asset.edition === 'low_ink'
                        ? locale === 'bm'
                          ? 'Muat Turun Edisi Jimat Dakwat (PDF)'
                          : 'Download Low Ink Edition (PDF)'
                        : asset.label || 'Download Bonus PDF';

                  return (
                    <div key={asset.asset_id} style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                      {asset.download_url && asset.remaining_sessions > 0 ? (
                        <a
                          href={asset.download_url}
                          className={`fx-btn ${asset.edition === 'full_color' ? 'fx-btn-primary' : 'fx-btn-secondary'}`}
                          onClick={() => {
                            window.setTimeout(() => void fetchOrder(), 1200);
                          }}
                        >
                          {btnLabel}
                        </a>
                      ) : (
                        <button type="button" className="fx-btn fx-btn-muted" disabled>
                          {btnLabel} (Had Dicapai)
                        </button>
                      )}
                      <span className="fx-mono" style={{ fontSize: 'var(--fx-text-xs)', color: 'var(--fx-ink-muted)' }}>
                        v{asset.version} · Baki sesi: {asset.remaining_sessions}/{asset.max_sessions}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </section>
      )}

      {/* Manual TNG Merchant Payment & WhatsApp Proof Instructions */}
      {showPaymentInstructions && (
        <section className="fx-sheet">
          <h2 style={{ fontSize: 'var(--fx-text-lg)', marginBottom: '0.5rem' }}>
            {locale === 'bm'
              ? 'Arahan Pembayaran Touch ’n Go Merchant'
              : 'Touch ’n Go Merchant Payment Instructions'}
          </h2>
          <p style={{ color: 'var(--fx-ink-muted)', marginBottom: '1rem', fontSize: 'var(--fx-text-sm)' }}>
            {locale === 'bm'
              ? `Akaun Penerima: ${payment.tng_merchant_name}. Sila bayar jumlah tepat ${order.payable_display}.`
              : `Merchant Account: ${payment.tng_merchant_name}. Pay the exact amount ${order.payable_display}.`}
          </p>

          <div className="fx-qr-frame">
            <img
              src={payment.tng_qr_url}
              alt={`Kod QR TNG Merchant ${payment.tng_merchant_name}`}
              style={{ width: '100%', borderRadius: '10px', border: '1px solid var(--fx-border)' }}
            />
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.65rem', justifyContent: 'center', marginBottom: '1.25rem' }}>
            <a
              href={payment.tng_qr_url}
              download={`TNG-QR-${order.id}.svg`}
              className="fx-btn fx-btn-secondary"
            >
              {locale === 'bm' ? 'Simpan Gambar QR' : 'Save QR Image'}
            </a>
            {payment.tng_payment_link && (
              <a
                href={payment.tng_payment_link}
                target="_blank"
                rel="noreferrer"
                className="fx-btn fx-btn-primary"
              >
                {locale === 'bm' ? 'Buka Pautan Bayaran TNG' : 'Open TNG Payment Link'}
              </a>
            )}
          </div>

          <div className="fx-alert fx-alert-warn" style={{ marginBottom: '1.5rem' }}>
            {locale === 'bm'
              ? 'Tip Android & iOS: Pautan TNG tidak sentiasa membuka aplikasi secara automatik di dalam pelayar telefon. Jika aplikasi tidak terbuka, tekan "Simpan Gambar QR", buka aplikasi Touch ’n Go eWallet secara manual, pilih "Scan", dan muat naik gambar QR daripada Galeri anda.'
              : 'Android & iOS Fallback: TNG links do not always auto-open the eWallet app inside mobile browsers. If it does not open, tap "Save QR Image", open Touch ’n Go eWallet manually, tap "Scan", and select "Scan from Gallery".'}
          </div>

          <div style={{ borderTop: '1px solid var(--fx-border)', paddingTop: '1.25rem' }}>
            <h3 style={{ fontSize: '1.1rem', marginBottom: '0.5rem' }}>
              {locale === 'bm' ? 'Langkah Selepas Bayar: Hantar Bukti Resit' : 'After Paying: Submit Receipt Proof'}
            </h3>
            <ol className="fx-clean-list" style={{ marginBottom: '1rem', fontSize: 'var(--fx-text-sm)' }}>
              <li>
                {locale === 'bm'
                  ? 'Tekan butang hijau WhatsApp di bawah (ID Pesanan, Nama & Jumlah telah diisi siap).'
                  : 'Tap the WhatsApp button below (Order ID, Name & Payable Amount are prefilled).'}
              </li>
              <li>
                {locale === 'bm'
                  ? 'Lampirkan tangkap layar (screenshot) resit TNG anda secara manual di WhatsApp dan tekan Hantar. (Pautan klik-ke-sembang tidak menghantar gambar secara automatik.)'
                  : 'Manually attach your TNG receipt screenshot inside WhatsApp and send the message. (Click-to-chat does not auto-send attachments.)'}
              </li>
              <li>
                {locale === 'bm'
                  ? 'Kembali ke halaman ini dan tekan "Saya Dah Hantar Bukti" supaya penjual menerima makluman semakan.'
                  : 'Return here and tap "Saya Dah Hantar Bukti" to notify the merchant for verification.'}
              </li>
            </ol>

            <div style={{ marginBottom: '1rem' }}>
              <a
                href={payment.whatsapp_proof_url}
                target="_blank"
                rel="noreferrer"
                className="fx-btn fx-btn-primary fx-btn-full"
              >
                Hantar Bukti Pembayaran melalui WhatsApp
              </a>
            </div>

            <div className="fx-field">
              <label className="fx-label" htmlFor="fx-cust-ref">
                {locale === 'bm'
                  ? 'Nombor Rujukan Transaksi TNG (Pilihan — akan disahkan oleh penjual)'
                  : 'TNG Transaction Reference (Optional — subject to merchant verification)'}
              </label>
              <input
                id="fx-cust-ref"
                type="text"
                maxLength={80}
                placeholder={locale === 'bm' ? 'Contoh: 20261130TNG88991' : 'e.g. 20261130TNG88991'}
                value={customerRef}
                onChange={(e) => setCustomerRef(e.target.value)}
              />
            </div>

            <button
              type="button"
              className="fx-btn fx-btn-stamp fx-btn-full"
              disabled={proofBusy}
              onClick={() => void handleConfirmProofSent()}
            >
              {proofBusy ? 'Sedang Menghantar Makluman...' : 'Saya Dah Hantar Bukti'}
            </button>
          </div>
        </section>
      )}

      {/* Purchased Items List & WhatsApp Support */}
      <section className="fx-sheet">
        <h2 style={{ fontSize: 'var(--fx-text-lg)', marginBottom: '0.75rem' }}>
          {locale === 'bm' ? 'Ringkasan Buku Dibeli & Sokongan' : 'Purchased Titles & Support'}
        </h2>
        {items.map((it) => (
          <div
            key={it.product_id}
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              gap: '1rem',
              padding: '0.6rem 0',
              borderBottom: '1px solid var(--fx-border)',
            }}
          >
            <span className="fx-wrap-anywhere">{it.title}</span>
            <span className="fx-mono" style={{ fontWeight: 700, flexShrink: 0 }}>
              {formatRm(it.price_sen)}
            </span>
          </div>
        ))}
        <div style={{ marginTop: '1.25rem' }}>
          <a
            href={payment.whatsapp_support_url}
            target="_blank"
            rel="noreferrer"
            className="fx-btn fx-btn-secondary"
          >
            {locale === 'bm' ? 'Hubungi Sokongan WhatsApp (+6017-484 6608)' : 'WhatsApp Customer Support (+6017-484 6608)'}
          </a>
        </div>
      </section>
    </main>
  );
}

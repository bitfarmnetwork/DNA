import React, { useEffect, useRef, useState } from 'react';
import type { Locale } from '../i18n';
import { formatRm, type CatalogProduct, type ShopConfig } from '../types';

declare global {
  interface Window {
    turnstile?: {
      render: (
        container: HTMLElement,
        options: {
          sitekey: string;
          callback: (token: string) => void;
          'expired-callback'?: () => void;
          'error-callback'?: () => void;
        }
      ) => string;
      remove?: (widgetId: string) => void;
    };
  }
}

function generateIdempotencyKey(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return (
    'chk_' +
    Array.from(bytes)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('')
  );
}

export function CartCheckoutDrawer({
  open,
  onClose,
  cartIds,
  products,
  onRemoveFromCart,
  onClearCart,
  shop,
  locale,
  onOrderCreated,
}: {
  open: boolean;
  onClose: () => void;
  cartIds: string[];
  products: CatalogProduct[];
  onRemoveFromCart: (id: string) => void;
  onClearCart: () => void;
  shop: ShopConfig;
  locale: Locale;
  onOrderCreated: (orderId: string, statusToken: string) => void;
}) {
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [turnstileToken, setTurnstileToken] = useState('');
  const [requestKey, setRequestKey] = useState(() => generateIdempotencyKey());
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const turnstileRef = useRef<HTMLDivElement | null>(null);

  const selectedBooks = cartIds
    .map((id) => products.find((p) => p.id === id))
    .filter((p): p is CatalogProduct => Boolean(p));

  const totalSen = selectedBooks.reduce((sum, p) => sum + p.price_sen, 0);

  // Rotate idempotency key whenever the customer intentionally changes cart items or identity fields
  useEffect(() => {
    setRequestKey(generateIdempotencyKey());
  }, [cartIds.join(','), customerName, customerPhone, customerEmail]);

  useEffect(() => {
    if (!open) return;
    setErrorMsg('');

    const siteKey = shop.turnstile_site_key || '1x00000000000000000000AA';
    // When running with Cloudflare's official dummy sitekey or offline sandbox where challenges.cloudflare.com is unreachable,
    // initialize a deterministic pass token while still mounting the real widget if loaded.
    if (siteKey === '1x00000000000000000000AA') {
      setTurnstileToken('local-turnstile-test-pass-token');
    }

    let widgetId: string | undefined;
    if (window.turnstile && turnstileRef.current) {
      try {
        turnstileRef.current.innerHTML = '';
        widgetId = window.turnstile.render(turnstileRef.current, {
          sitekey: siteKey,
          callback: (tok: string) => setTurnstileToken(tok),
          'expired-callback': () => {
            if (siteKey !== '1x00000000000000000000AA') setTurnstileToken('');
          },
        });
      } catch {
        // Fallback already set for dummy test key
      }
    }
    return () => {
      if (widgetId && window.turnstile?.remove) {
        try {
          window.turnstile.remove(widgetId);
        } catch {
          // ignore cleanup
        }
      }
    };
  }, [open, shop.turnstile_site_key]);

  if (!open) return null;

  async function handleSubmitCheckout(e: React.FormEvent) {
    e.preventDefault();
    if (selectedBooks.length === 0 || submitting) return;
    setSubmitting(true);
    setErrorMsg('');

    try {
      const res = await fetch('/api/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          request_key: requestKey,
          product_ids: selectedBooks.map((b) => b.id),
          customer_name: customerName,
          customer_phone: customerPhone,
          customer_email: customerEmail || undefined,
          turnstile_token: turnstileToken,
          client_total_sen: totalSen,
          locale,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'Gagal membuat pesanan. Sila semak maklumat anda.');
        setSubmitting(false);
        return;
      }

      // Persist latest private order link in sessionStorage so accidental tab refresh never loses it
      try {
        sessionStorage.setItem(
          `fx_saved_link_${data.order_id}`,
          `${window.location.origin}/order/${encodeURIComponent(data.order_id)}?t=${encodeURIComponent(data.status_token)}`
        );
      } catch {
        // ignore storage restrictions
      }

      onClearCart();
      setSubmitting(false);
      onOrderCreated(data.order_id, data.status_token);
    } catch {
      // Notice: We intentionally KEEP `requestKey` unchanged on network error so tapping submit again
      // safely recovers any created order idempotently without creating a duplicate!
      setErrorMsg(
        locale === 'bm'
          ? 'Sambungan internet terganggu. Tekan butang sekali lagi — sistem melindungi anda daripada pesanan berganda.'
          : 'Network interrupted. Tap submit again — idempotency protection prevents duplicate orders.'
      );
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fx-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={locale === 'bm' ? 'Troli dan Semak Keluar' : 'Shopping Cart & Checkout'}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="fx-drawer">
        <div className="fx-drawer-head">
          <h2>
            {locale === 'bm' ? 'Troli & Buat Pesanan' : 'Cart & Checkout'} ({selectedBooks.length})
          </h2>
          <button type="button" className="fx-btn fx-btn-secondary" onClick={onClose}>
            {locale === 'bm' ? 'Tutup' : 'Close'}
          </button>
        </div>

        <div className="fx-drawer-body">
          {selectedBooks.length === 0 ? (
            <div style={{ padding: '2rem 0' }}>
              <h3 style={{ marginBottom: '0.5rem' }}>
                {locale === 'bm' ? 'Troli anda masih kosong.' : 'Your cart is currently empty.'}
              </h3>
              <p style={{ color: 'var(--fx-ink-muted)', marginBottom: '1.25rem' }}>
                {locale === 'bm'
                  ? 'Pilih mana-mana buku aktiviti di katalog untuk mendapatkan kedua-dua Edisi Warna Penuh dan Edisi Jimat Dakwat.'
                  : 'Choose any activity book from the catalog to receive both Full Color and Low Ink editions.'}
              </p>
              <button type="button" className="fx-btn fx-btn-primary" onClick={onClose}>
                {locale === 'bm' ? 'Kembali ke Katalog' : 'Back to Catalog'}
              </button>
            </div>
          ) : (
            <form id="fx-checkout-form" onSubmit={handleSubmitCheckout}>
              <div style={{ marginBottom: '1.5rem' }}>
                {selectedBooks.map((book) => (
                  <div
                    key={book.id}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'flex-start',
                      gap: '0.75rem',
                      padding: '0.75rem 0',
                      borderBottom: '1px solid var(--fx-border)',
                    }}
                  >
                    <div className="fx-wrap-anywhere">
                      <div style={{ fontWeight: 700 }}>
                        {locale === 'bm' ? book.title_bm : book.title_en}
                      </div>
                      <div style={{ fontSize: 'var(--fx-text-xs)', color: 'var(--fx-ink-muted)' }}>
                        {locale === 'bm'
                          ? 'Termasuk: PDF Warna Penuh + PDF Jimat Dakwat'
                          : 'Includes: Full Color PDF + Low Ink PDF'}
                      </div>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexShrink: 0 }}>
                      <span className="fx-mono" style={{ fontWeight: 700 }}>
                        {formatRm(book.price_sen)}
                      </span>
                      <button
                        type="button"
                        className="fx-btn fx-btn-muted"
                        onClick={() => onRemoveFromCart(book.id)}
                        aria-label={`Buang ${book.title_bm}`}
                        style={{ padding: '0.35rem 0.65rem' }}
                      >
                        {locale === 'bm' ? 'Buang' : 'Remove'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {errorMsg && (
                <div className="fx-alert fx-alert-danger" role="alert">
                  {errorMsg}
                </div>
              )}

              <div className="fx-field">
                <label className="fx-label" htmlFor="fx-cust-name">
                  {locale === 'bm' ? 'Nama Ibu / Bapa / Pembeli *' : 'Parent / Buyer Name *'}
                </label>
                <input
                  id="fx-cust-name"
                  type="text"
                  required
                  minLength={2}
                  maxLength={120}
                  autoComplete="name"
                  placeholder={locale === 'bm' ? 'Contoh: Siti Aminah binti Ahmad' : 'e.g. Siti Aminah'}
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                />
              </div>

              <div className="fx-field">
                <label className="fx-label" htmlFor="fx-cust-phone">
                  {locale === 'bm' ? 'Nombor Telefon WhatsApp Malaysia *' : 'Malaysian WhatsApp Number *'}
                </label>
                <input
                  id="fx-cust-phone"
                  type="tel"
                  inputMode="tel"
                  required
                  autoComplete="tel"
                  placeholder="012-345 6789"
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                />
                <div className="fx-help">
                  {locale === 'bm'
                    ? 'Digunakan untuk pengesahan resit TNG dan bantuan pemulihan pautan muat turun.'
                    : 'Used for TNG receipt verification and WhatsApp link-recovery support.'}
                </div>
              </div>

              <div className="fx-field">
                <label className="fx-label" htmlFor="fx-cust-email">
                  {locale === 'bm' ? 'E-mel (Pilihan — Sandaran Sahaja)' : 'Email (Optional Fallback Only)'}
                </label>
                <input
                  id="fx-cust-email"
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  placeholder="nama@contoh.my"
                  value={customerEmail}
                  onChange={(e) => setCustomerEmail(e.target.value)}
                />
                <div className="fx-help">
                  {locale === 'bm'
                    ? 'Tiada penghantaran e-mel automatik semasa fasa perintis; fail dimuat turun terus melalui halaman status pesanan peribadi.'
                    : 'No automated email is sent during pilot; PDFs download directly from your private order status page.'}
                </div>
              </div>

              <div ref={turnstileRef} style={{ margin: '0.75rem 0' }} />

              <div className="fx-alert fx-alert-warn">
                {locale === 'bm'
                  ? 'Penting: Selepas pesanan dibuat, simpan pautan status pesanan peribadi anda. Pembayaran dibuat secara manual melalui QR/pautan Touch ’n Go Merchant.'
                  : 'Important: After creating your order, bookmark or copy your private order status link. Payment is verified manually via Touch ’n Go Merchant.'}
              </div>
            </form>
          )}
        </div>

        {selectedBooks.length > 0 && (
          <div className="fx-drawer-foot">
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'baseline',
                marginBottom: '0.75rem',
              }}
            >
              <span style={{ fontWeight: 700 }}>
                {locale === 'bm' ? 'Jumlah Perlu Dibayar' : 'Total Payable'}
              </span>
              <span className="fx-price-current">{formatRm(totalSen)}</span>
            </div>
            <button
              type="submit"
              form="fx-checkout-form"
              className="fx-btn fx-btn-primary fx-btn-full"
              disabled={submitting || !turnstileToken}
            >
              {submitting
                ? locale === 'bm'
                  ? 'Sedang Mencipta Pesanan...'
                  : 'Creating Order...'
                : locale === 'bm'
                  ? `Teruskan ke Arahan Bayaran TNG (${formatRm(totalSen)})`
                  : `Continue to TNG Payment Instructions (${formatRm(totalSen)})`}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

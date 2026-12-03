import React, { useEffect, useMemo, useState } from 'react';
import { AdminDashboardView } from './components/AdminDashboardView';
import {
  BookCoverArtwork,
  CaptainFalkoBadge,
  SampleEditionWorksheetPreview,
} from './components/BookArtwork';
import { CartCheckoutDrawer } from './components/CartCheckoutDrawer';
import { OrderStatusView } from './components/OrderStatusView';
import { AGE_FILTERS, COPY, THEME_LABELS, type Locale } from './i18n';
import { formatRm, type CatalogProduct, type ShopConfig } from './types';

const DEFAULT_SHOP: ShopConfig = {
  shop_name: 'FalconX Kids Malaysia',
  whatsapp_number: '60174846608',
  tng_merchant_name: 'FALCONX EDU ENTERPRISE',
  currency: 'MYR',
  order_expiry_hours: 24,
  access_days: 30,
  max_downloads_per_asset: 10,
  maintenance_mode: false,
  turnstile_site_key: '1x00000000000000000000AA',
  default_locale: 'bm',
};

// Realistic worst-case dataset for `break-ui` visual stress verification (`?break_ui=1`)
const WORST_CASE_PRODUCTS: CatalogProduct[] = [
  {
    id: 'wc_long_title',
    slug: 'wc-long-title',
    title_bm:
      '[DEMO] Kembara Sains, Matematik, Geometri & Penyelesaian Masalah Kompleks Bersama Kapten Falko Edisi Lengkap Keluarga Malaysia',
    title_en:
      '[DEMO] Comprehensive Science, Applied Mathematics, Spatial Geometry & Multi-Step Problem Solving Workbook for Malaysian Households',
    description_bm:
      'Penerangan panjang dengan rujukan tanpa ruang https://wa.me/60174846608?text=RujukanPanjangTanpaRuang_20261130_ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 untuk menguji pembalutan teks mudah alih.',
    description_en:
      'Long unbroken token stress test https://wa.me/60174846608?text=LongUnbrokenReferenceToken_20261130_ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 on narrow 320px–390px viewports.',
    age_min: 5,
    age_max: 12,
    theme: 'stem',
    price_sen: 12990,
    compare_at_price_sen: 24990,
    cover_image_key: '/non-existent-broken-cover-image.png',
    preview_image_keys: [],
    learning_objectives: {
      bm: ['Menguji nama panjang, imej kulit rosak (fallback automatik), dan harga 5 digit tanpa limpahan mendatar.'],
      en: ['Verifies long titles, broken image fallback, and wide prices with zero horizontal overflow.'],
    },
    is_demo: true,
    editions_included: ['full_color', 'low_ink'],
  },
];

function parseRoute() {
  const path = window.location.pathname;
  const search = new URLSearchParams(window.location.search);
  if (path.startsWith('/admin')) {
    return { view: 'admin' as const, orderId: '', token: '' };
  }
  const orderMatch = path.match(/^\/order\/([^/]+)/);
  if (orderMatch) {
    return {
      view: 'order' as const,
      orderId: decodeURIComponent(orderMatch[1]),
      token: search.get('t') || '',
    };
  }
  return { view: 'store' as const, orderId: '', token: '' };
}

export function App() {
  const [route, setRoute] = useState(parseRoute);
  const [locale, setLocale] = useState<Locale>('bm');
  const [shop, setShop] = useState<ShopConfig>(DEFAULT_SHOP);
  const [catalog, setCatalog] = useState<CatalogProduct[]>([]);
  const [loadingCatalog, setLoadingCatalog] = useState(true);

  const [ageFilter, setAgeFilter] = useState('all');
  const [themeFilter, setThemeFilter] = useState('all');
  const [sortBy, setSortBy] = useState<'featured' | 'price_asc' | 'title_asc'>('featured');
  const [heroEdition, setHeroEdition] = useState<'full_color' | 'low_ink'>('full_color');

  const [detailBook, setDetailBook] = useState<CatalogProduct | null>(null);
  const [detailEdition, setDetailEdition] = useState<'full_color' | 'low_ink'>('full_color');

  const [cartIds, setCartIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem('fx_cart_ids');
      return raw ? (JSON.parse(raw) as string[]) : [];
    } catch {
      return [];
    }
  });
  const [cartOpen, setCartOpen] = useState(false);

  const isBreakUiMode = useMemo(
    () => new URLSearchParams(window.location.search).get('break_ui') === '1',
    []
  );

  useEffect(() => {
    const onPop = () => setRoute(parseRoute());
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem('fx_cart_ids', JSON.stringify(cartIds));
    } catch {
      // ignore storage errors
    }
  }, [cartIds]);

  useEffect(() => {
    document.documentElement.lang = locale === 'bm' ? 'ms' : 'en';
  }, [locale]);

  useEffect(() => {
    let active = true;
    setLoadingCatalog(true);
    fetch('/api/catalog')
      .then((r) => r.json())
      .then((data) => {
        if (!active) return;
        if (data.shop) setShop(data.shop);
        if (Array.isArray(data.products)) {
          setCatalog(data.products);
          // Prune any stale unpublished IDs from saved cart
          const validSet = new Set((data.products as CatalogProduct[]).map((p) => p.id));
          setCartIds((prev) => prev.filter((id) => validSet.has(id)));
        }
      })
      .catch(() => {
        // Keep graceful empty/fallback state
      })
      .finally(() => {
        if (active) setLoadingCatalog(false);
      });
    return () => {
      active = false;
    };
  }, [route.view]);

  function navigateTo(path: string) {
    window.history.pushState({}, '', path);
    setRoute(parseRoute());
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function toggleCartItem(productId: string) {
    setCartIds((prev) =>
      prev.includes(productId) ? prev.filter((id) => id !== productId) : [...prev, productId]
    );
  }

  const activeProducts = isBreakUiMode ? [...WORST_CASE_PRODUCTS, ...catalog] : catalog;

  const filteredBooks = useMemo(() => {
    const ageSpec = AGE_FILTERS.find((a) => a.id === ageFilter) || AGE_FILTERS[0];
    const list = activeProducts.filter((p) => {
      const ageOverlap = p.age_min <= ageSpec.max && p.age_max >= ageSpec.min;
      const themeOk = themeFilter === 'all' || p.theme === themeFilter;
      return ageOverlap && themeOk;
    });

    if (sortBy === 'price_asc') {
      return [...list].sort((a, b) => a.price_sen - b.price_sen);
    }
    if (sortBy === 'title_asc') {
      return [...list].sort((a, b) =>
        (locale === 'bm' ? a.title_bm : a.title_en).localeCompare(
          locale === 'bm' ? b.title_bm : b.title_en
        )
      );
    }
    return list;
  }, [activeProducts, ageFilter, locale, sortBy, themeFilter]);

  const t = COPY[locale];
  const cartTotalSen = cartIds.reduce((sum, id) => {
    const found = activeProducts.find((p) => p.id === id);
    return sum + (found ? found.price_sen : 0);
  }, 0);

  if (route.view === 'admin') {
    return <AdminDashboardView onBackToStore={() => navigateTo('/')} />;
  }

  if (route.view === 'order') {
    return (
      <>
        <div className="fx-pilot-banner">{t.pilotBanner}</div>
        <OrderStatusView
          orderId={route.orderId}
          initialToken={route.token}
          locale={locale}
          onBackToStore={() => navigateTo('/')}
        />
      </>
    );
  }

  return (
    <div>
      <a href="#main-content" className="fx-skip-link">
        {locale === 'bm' ? 'Langkau ke kandungan utama' : 'Skip to main content'}
      </a>

      <div className="fx-pilot-banner">{t.pilotBanner}</div>

      {/* Storefront Header */}
      <header className="fx-header">
        <div className="fx-container fx-header-inner">
          <a
            href="/"
            className="fx-brand"
            onClick={(e) => {
              e.preventDefault();
              navigateTo('/');
            }}
          >
            <CaptainFalkoBadge size={40} />
            <span>
              <span className="fx-brand-title">{shop.shop_name}</span>
              <span className="fx-brand-sub">{t.brandSub}</span>
            </span>
          </a>

          <nav className="fx-nav-links" aria-label="Navigasi Utama">
            <a href="#katalog" className="fx-nav-link">
              {t.navCatalog}
            </a>
            <a href="#cara-beli" className="fx-nav-link">
              {t.navHowItWorks}
            </a>
            <a href="#panduan-cetakan" className="fx-nav-link">
              {t.navPrintGuide}
            </a>
            <a href="#soalan-lazim" className="fx-nav-link">
              {t.navFaq}
            </a>
            <a href="#polisi" className="fx-nav-link">
              {t.navPolicies}
            </a>
            <a
              href="/admin"
              className="fx-nav-link"
              onClick={(e) => {
                e.preventDefault();
                navigateTo('/admin');
              }}
            >
              {t.navAdmin}
            </a>
          </nav>

          <div className="fx-header-actions">
            <div className="fx-lang-toggle" role="group" aria-label="Pilihan Bahasa">
              <button
                type="button"
                className="fx-lang-btn"
                aria-pressed={locale === 'bm'}
                onClick={() => setLocale('bm')}
              >
                BM
              </button>
              <button
                type="button"
                className="fx-lang-btn"
                aria-pressed={locale === 'en'}
                onClick={() => setLocale('en')}
              >
                EN
              </button>
            </div>

            <button
              type="button"
              className="fx-btn fx-btn-primary"
              onClick={() => setCartOpen(true)}
            >
              {t.cartButton} ({cartIds.length})
            </button>
          </div>
        </div>
      </header>

      <main id="main-content">
        {/* Campaign Hero */}
        <section className="fx-hero">
          <div className="fx-container fx-hero-grid">
            <div>
              <div className="fx-edition-stamp">{t.stampDualEdition}</div>
              <h1 className="fx-hero-title">{t.heroTitle}</h1>
              <p className="fx-hero-lead">{t.heroLead}</p>

              <div className="fx-hero-cta-row">
                <a href="#katalog" className="fx-btn fx-btn-primary">
                  {t.heroExploreCta}
                </a>
                <a href="#panduan-cetakan" className="fx-btn fx-btn-secondary">
                  {t.heroPreviewCta}
                </a>
              </div>

              <div className="fx-hero-pillars">
                <div>
                  <div className="fx-pillar-title">{t.pillar1Title}</div>
                  <div className="fx-pillar-desc">{t.pillar1Desc}</div>
                </div>
                <div>
                  <div className="fx-pillar-title">{t.pillar2Title}</div>
                  <div className="fx-pillar-desc">{t.pillar2Desc}</div>
                </div>
                <div>
                  <div className="fx-pillar-title">{t.pillar3Title}</div>
                  <div className="fx-pillar-desc">{t.pillar3Desc}</div>
                </div>
              </div>
            </div>

            {/* Interactive Full Color vs Low Ink Sample Switcher */}
            <div className="fx-stage-sheet">
              <h2 style={{ fontSize: '1.08rem', marginBottom: '0.75rem' }}>{t.stageHeading}</h2>
              <div className="fx-edition-switcher" role="tablist" aria-label="Pilih pratonton edisi">
                <button
                  type="button"
                  role="tab"
                  className="fx-edition-tab"
                  aria-selected={heroEdition === 'full_color'}
                  onClick={() => setHeroEdition('full_color')}
                >
                  {t.tabFullColor}
                </button>
                <button
                  type="button"
                  role="tab"
                  className="fx-edition-tab"
                  aria-selected={heroEdition === 'low_ink'}
                  onClick={() => setHeroEdition('low_ink')}
                >
                  {t.tabLowInk}
                </button>
              </div>
              <SampleEditionWorksheetPreview edition={heroEdition} locale={locale} />
              <p style={{ marginTop: '0.75rem', fontSize: 'var(--fx-text-sm)', color: 'var(--fx-ink-muted)' }}>
                {heroEdition === 'full_color' ? t.stageCaptionColor : t.stageCaptionLowInk}
              </p>
            </div>
          </div>
        </section>

        {/* Product Catalog with Age & Theme Filters */}
        <section className="fx-section" id="katalog">
          <div className="fx-container">
            <div className="fx-section-head">
              <div>
                <h2 className="fx-section-title">{t.catalogHeading}</h2>
                <p className="fx-section-sub">{t.catalogSub}</p>
              </div>
              <div style={{ minWidth: '210px' }}>
                <select
                  value={sortBy}
                  onChange={(e) =>
                    setSortBy(e.target.value as 'featured' | 'price_asc' | 'title_asc')
                  }
                  aria-label={locale === 'bm' ? 'Susun ikut' : 'Sort books'}
                >
                  <option value="featured">{t.sortFeatured}</option>
                  <option value="price_asc">{t.sortPriceAsc}</option>
                  <option value="title_asc">{t.sortTitleAsc}</option>
                </select>
              </div>
            </div>

            {/* Age & Theme Filter Bar */}
            <div className="fx-filter-bar">
              <div className="fx-chip-row" role="group" aria-label="Tapis mengikut umur">
                {AGE_FILTERS.map((af) => (
                  <button
                    key={af.id}
                    type="button"
                    className="fx-chip"
                    aria-pressed={ageFilter === af.id}
                    onClick={() => setAgeFilter(af.id)}
                  >
                    {locale === 'bm' ? af.bm : af.en}
                  </button>
                ))}
              </div>

              <div style={{ minWidth: '220px' }}>
                <select
                  value={themeFilter}
                  onChange={(e) => setThemeFilter(e.target.value)}
                  aria-label={locale === 'bm' ? 'Tapis mengikut tema' : 'Filter by theme'}
                >
                  {Object.entries(THEME_LABELS).map(([key, val]) => (
                    <option key={key} value={key}>
                      {locale === 'bm' ? val.bm : val.en}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {loadingCatalog ? (
              <div className="fx-sheet">
                {locale === 'bm' ? 'Memuatkan katalog buku...' : 'Loading activity books...'}
              </div>
            ) : filteredBooks.length === 0 ? (
              <div className="fx-sheet">
                <h3 style={{ marginBottom: '0.5rem' }}>{t.emptyCatalogTitle}</h3>
                <button
                  type="button"
                  className="fx-btn fx-btn-secondary"
                  onClick={() => {
                    setAgeFilter('all');
                    setThemeFilter('all');
                  }}
                >
                  {t.emptyCatalogAction}
                </button>
              </div>
            ) : (
              <div className="fx-catalog-grid">
                {filteredBooks.map((book) => {
                  const title = locale === 'bm' ? book.title_bm : book.title_en;
                  const desc = locale === 'bm' ? book.description_bm : book.description_en;
                  const themeInfo = THEME_LABELS[book.theme] || {
                    bm: book.theme,
                    en: book.theme,
                  };
                  const inCart = cartIds.includes(book.id);

                  return (
                    <article className="fx-book-item" key={book.id}>
                      <div className="fx-book-cover-wrap">
                        <BookCoverArtwork
                          coverKey={book.cover_image_key}
                          title={title}
                          theme={book.theme}
                          ageMin={book.age_min}
                          ageMax={book.age_max}
                        />
                      </div>

                      <div className="fx-book-body">
                        <div className="fx-meta-row">
                          <span className="fx-badge fx-badge-age">
                            {locale === 'bm'
                              ? `Umur ${book.age_min}–${book.age_max} thn`
                              : `Ages ${book.age_min}–${book.age_max}`}
                          </span>
                          <span className="fx-badge fx-badge-ok">
                            {locale === 'bm' ? themeInfo.bm : themeInfo.en}
                          </span>
                          {book.is_demo && (
                            <span className="fx-badge fx-badge-demo">DEMO UJIAN</span>
                          )}
                        </div>

                        <h3 style={{ fontSize: 'var(--fx-text-lg)' }} className="fx-wrap-anywhere">
                          {title}
                        </h3>

                        <p
                          style={{
                            fontSize: 'var(--fx-text-sm)',
                            color: 'var(--fx-ink-muted)',
                          }}
                          className="fx-wrap-anywhere"
                        >
                          {desc}
                        </p>

                        <div className="fx-price-row">
                          <span className="fx-price-current">{formatRm(book.price_sen)}</span>
                          {book.compare_at_price_sen && book.compare_at_price_sen > book.price_sen && (
                            <span className="fx-price-compare">
                              {formatRm(book.compare_at_price_sen)}
                            </span>
                          )}
                        </div>

                        <div className="fx-book-actions">
                          <button
                            type="button"
                            className={`fx-btn ${inCart ? 'fx-btn-stamp' : 'fx-btn-primary'}`}
                            onClick={() => toggleCartItem(book.id)}
                          >
                            {inCart ? `✓ ${t.inCart}` : t.addToCart}
                          </button>
                          <button
                            type="button"
                            className="fx-btn fx-btn-secondary"
                            onClick={() => {
                              setDetailBook(book);
                              setDetailEdition('full_color');
                            }}
                          >
                            {t.viewDetails}
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {/* 4-Step Sequential Purchase Flow */}
        <section className="fx-section fx-section-surface" id="cara-beli">
          <div className="fx-container">
            <h2 className="fx-section-title" style={{ marginBottom: '1.5rem' }}>
              {t.stepsHeading}
            </h2>
            <div className="fx-steps-grid">
              {[
                ['01', t.step1Title, t.step1Desc],
                ['02', t.step2Title, t.step2Desc],
                ['03', t.step3Title, t.step3Desc],
                ['04', t.step4Title, t.step4Desc],
              ].map(([num, title, desc]) => (
                <div className="fx-step-item" key={num}>
                  <div className="fx-step-num">{num}</div>
                  <h3 style={{ fontSize: '1.1rem', marginBottom: '0.4rem' }}>{title}</h3>
                  <p style={{ fontSize: 'var(--fx-text-sm)', color: 'var(--fx-ink-muted)' }}>
                    {desc}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Printing Guidance & Parent Guidance */}
        <section className="fx-section" id="panduan-cetakan">
          <div className="fx-container fx-two-col">
            <div className="fx-sheet" style={{ marginBottom: 0 }}>
              <h2 style={{ fontSize: 'var(--fx-text-lg)', marginBottom: '0.5rem' }}>
                {t.printTitle}
              </h2>
              <ul className="fx-clean-list">
                {t.printItems.map((line, i) => (
                  <li key={i}>{line}</li>
                ))}
              </ul>
            </div>

            <div className="fx-sheet" style={{ marginBottom: 0 }}>
              <h2 style={{ fontSize: 'var(--fx-text-lg)', marginBottom: '0.5rem' }}>
                {t.parentTitle}
              </h2>
              <ul className="fx-clean-list">
                {t.parentItems.map((line, i) => (
                  <li key={i}>{line}</li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        {/* FAQ */}
        <section className="fx-section fx-section-surface" id="soalan-lazim">
          <div className="fx-container">
            <h2 className="fx-section-title" style={{ marginBottom: '1.25rem' }}>
              {t.faqTitle}
            </h2>
            <div className="fx-faq-list">
              {t.faqs.map((f, idx) => (
                <details className="fx-faq-item" key={idx}>
                  <summary className="fx-faq-summary">
                    <span>{f.q}</span>
                    <span aria-hidden="true">+</span>
                  </summary>
                  <div className="fx-faq-answer">
                    <p>{f.a}</p>
                  </div>
                </details>
              ))}
            </div>
          </div>
        </section>

        {/* Contact, PDPA Privacy Notice & Digital Refund Policy */}
        <section className="fx-section" id="polisi">
          <div className="fx-container fx-two-col">
            <div>
              <h2 className="fx-section-title" style={{ marginBottom: '0.75rem' }}>
                {t.policiesTitle}
              </h2>
              <p style={{ fontSize: 'var(--fx-text-sm)', color: 'var(--fx-ink-muted)', marginBottom: '1rem' }}>
                {t.privacyNotice}
              </p>
              <p style={{ fontSize: 'var(--fx-text-sm)', color: 'var(--fx-ink-muted)' }}>
                {t.refundPolicy}
              </p>
            </div>

            <div className="fx-sheet" style={{ marginBottom: 0 }}>
              <h3 style={{ fontSize: 'var(--fx-text-lg)', marginBottom: '0.5rem' }}>
                {locale === 'bm' ? 'Hubungi & Sokongan Pelanggan' : 'Contact & Customer Support'}
              </h3>
              <p style={{ fontSize: 'var(--fx-text-sm)', color: 'var(--fx-ink-muted)', marginBottom: '1rem' }}>
                {locale === 'bm'
                  ? `Penjual: ${shop.tng_merchant_name}. Pertanyaan produk, semakan bayaran TNG dan bantuan pemulihan pautan dikendalikan melalui WhatsApp rasmi.`
                  : `Merchant: ${shop.tng_merchant_name}. Product questions, TNG verification and lost-link recovery are handled via official WhatsApp.`}
              </p>
              <a
                href={`https://wa.me/${shop.whatsapp_number}?text=${encodeURIComponent('Salam FalconX, saya ingin bertanya tentang buku aktiviti PDF kanak-kanak.')}`}
                target="_blank"
                rel="noreferrer"
                className="fx-btn fx-btn-primary"
              >
                WhatsApp +{shop.whatsapp_number}
              </a>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="fx-footer">
        <div className="fx-container" style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: '1rem' }}>
          <div>
            <strong>{shop.shop_name}</strong> · {t.brandSub}
          </div>
          <div style={{ display: 'flex', gap: '1rem' }}>
            <a
              href="/admin"
              onClick={(e) => {
                e.preventDefault();
                navigateTo('/admin');
              }}
            >
              {t.navAdmin}
            </a>
          </div>
        </div>
      </footer>

      {/* Mobile Sticky Cart Bar */}
      {cartIds.length > 0 && (
        <div className="fx-mobile-cart-bar">
          <div>
            <div style={{ fontSize: 'var(--fx-text-xs)', color: 'var(--fx-ink-muted)' }}>
              {cartIds.length} {locale === 'bm' ? 'buku dipilih' : 'books in cart'}
            </div>
            <div className="fx-mono" style={{ fontWeight: 700, fontSize: '1.1rem' }}>
              {formatRm(cartTotalSen)}
            </div>
          </div>
          <button
            type="button"
            className="fx-btn fx-btn-primary"
            onClick={() => setCartOpen(true)}
          >
            {locale === 'bm' ? 'Semak Keluar Sekarang' : 'Checkout Now'}
          </button>
        </div>
      )}

      {/* Product Detail & Sample Edition Preview Modal */}
      {detailBook && (
        <div
          className="fx-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={locale === 'bm' ? detailBook.title_bm : detailBook.title_en}
          onClick={(e) => {
            if (e.target === e.currentTarget) setDetailBook(null);
          }}
        >
          <div className="fx-modal-center">
            <div className="fx-drawer-head">
              <h2 className="fx-wrap-anywhere" style={{ fontSize: '1.2rem' }}>
                {locale === 'bm' ? detailBook.title_bm : detailBook.title_en}
              </h2>
              <button
                type="button"
                className="fx-btn fx-btn-secondary"
                onClick={() => setDetailBook(null)}
              >
                {locale === 'bm' ? 'Tutup' : 'Close'}
              </button>
            </div>

            <div className="fx-drawer-body">
              <div className="fx-two-col">
                <div>
                  <div className="fx-edition-switcher" role="tablist">
                    <button
                      type="button"
                      role="tab"
                      className="fx-edition-tab"
                      aria-selected={detailEdition === 'full_color'}
                      onClick={() => setDetailEdition('full_color')}
                    >
                      {t.tabFullColor}
                    </button>
                    <button
                      type="button"
                      role="tab"
                      className="fx-edition-tab"
                      aria-selected={detailEdition === 'low_ink'}
                      onClick={() => setDetailEdition('low_ink')}
                    >
                      {t.tabLowInk}
                    </button>
                  </div>
                  <SampleEditionWorksheetPreview edition={detailEdition} locale={locale} />
                </div>

                <div>
                  <p style={{ marginBottom: '1rem', color: 'var(--fx-ink-muted)' }}>
                    {locale === 'bm' ? detailBook.description_bm : detailBook.description_en}
                  </p>
                  <h3 style={{ fontSize: '1rem', marginBottom: '0.4rem' }}>
                    {locale === 'bm' ? 'Objektif & Kandungan Aktiviti:' : 'Activity Objectives:'}
                  </h3>
                  <ul className="fx-clean-list" style={{ marginBottom: '1.25rem', fontSize: 'var(--fx-text-sm)' }}>
                    {(locale === 'bm'
                      ? detailBook.learning_objectives.bm
                      : detailBook.learning_objectives.en
                    ).map((obj, idx) => (
                      <li key={idx}>{obj}</li>
                    ))}
                  </ul>

                  <div className="fx-price-row" style={{ marginBottom: '1rem' }}>
                    <span className="fx-price-current">{formatRm(detailBook.price_sen)}</span>
                    {detailBook.compare_at_price_sen && (
                      <span className="fx-price-compare">
                        {formatRm(detailBook.compare_at_price_sen)}
                      </span>
                    )}
                  </div>

                  <button
                    type="button"
                    className="fx-btn fx-btn-primary fx-btn-full"
                    onClick={() => {
                      if (!cartIds.includes(detailBook.id)) {
                        toggleCartItem(detailBook.id);
                      }
                      setDetailBook(null);
                      setCartOpen(true);
                    }}
                  >
                    {locale === 'bm'
                      ? 'Tambah ke Troli & Teruskan'
                      : 'Add to Cart & Continue'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Shopping Cart & Checkout Drawer */}
      <CartCheckoutDrawer
        open={cartOpen}
        onClose={() => setCartOpen(false)}
        cartIds={cartIds}
        products={activeProducts}
        onRemoveFromCart={(id) => setCartIds((prev) => prev.filter((x) => x !== id))}
        onClearCart={() => setCartIds([])}
        shop={shop}
        locale={locale}
        onOrderCreated={(orderId, statusToken) => {
          setCartOpen(false);
          navigateTo(
            `/order/${encodeURIComponent(orderId)}?t=${encodeURIComponent(statusToken)}`
          );
        }}
      />
    </div>
  );
}

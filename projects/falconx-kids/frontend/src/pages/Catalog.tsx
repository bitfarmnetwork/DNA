import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Search, SlidersHorizontal, RotateCcw } from 'lucide-react';
import { api } from '../api';
import { Product } from '../types';
import { YEARS, THEME_META } from '../data/content';
import BookCard from '../components/BookCard';

const PRICE_FILTERS = [
  { key: 'all', label: 'Semua Harga' },
  { key: 'under10', label: 'Bawah RM 10' },
  { key: '10to15', label: 'RM 10 – RM 15' },
  { key: 'above15', label: 'Atas RM 15' },
];

const SORTS = [
  { key: 'popular', label: 'Terlaris' },
  { key: 'new', label: 'Terbaru' },
  { key: 'price-asc', label: 'Harga: Rendah → Tinggi' },
  { key: 'price-desc', label: 'Harga: Tinggi → Rendah' },
  { key: 'pages', label: 'Halaman Terbanyak' },
];

export default function Catalog() {
  const [products, setProducts] = useState<Product[] | null>(null);
  const [searchParams, setSearchParams] = useSearchParams();
  const [qInput, setQInput] = useState(searchParams.get('q') ?? '');

  const q = searchParams.get('q') ?? '';
  const year = searchParams.get('year') ?? '';
  const theme = searchParams.get('theme') ?? '';
  const price = searchParams.get('price') ?? 'all';
  const sort = searchParams.get('sort') ?? 'popular';

  const setParam = (key: string, value: string, defaultValue = '') => {
    const next = new URLSearchParams(searchParams);
    if (!value || value === defaultValue) next.delete(key);
    else next.set(key, value);
    setSearchParams(next, { replace: true });
  };

  useEffect(() => {
    api.products().then((r: any) => setProducts(r.products)).catch(() => setProducts([]));
    document.title = 'Katalog — FalconX Kids Malaysia';
  }, []);

  useEffect(() => setQInput(q), [q]);

  const filtered = useMemo(() => {
    if (!products) return [];
    let list = [...products];
    if (q) {
      const needle = q.toLowerCase();
      list = list.filter(
        (p) =>
          p.title.toLowerCase().includes(needle) ||
          p.subtitle.toLowerCase().includes(needle) ||
          p.theme.toLowerCase().includes(needle) ||
          p.year.toLowerCase().includes(needle)
      );
    }
    if (year) list = list.filter((p) => p.year === year);
    if (theme) list = list.filter((p) => p.theme === theme);
    if (price === 'under10') list = list.filter((p) => p.price < 10);
    if (price === '10to15') list = list.filter((p) => p.price >= 10 && p.price <= 15);
    if (price === 'above15') list = list.filter((p) => p.price > 15);
    switch (sort) {
      case 'new':
        list.sort((a, b) => (b.slug > a.slug ? 1 : -1));
        break;
      case 'price-asc':
        list.sort((a, b) => a.price - b.price);
        break;
      case 'price-desc':
        list.sort((a, b) => b.price - a.price);
        break;
      case 'pages':
        list.sort((a, b) => b.pages - a.pages);
        break;
      default:
        list.sort((a, b) => b.reviews * b.rating - a.reviews * a.rating);
    }
    return list;
  }, [products, q, year, theme, price, sort]);

  const hasFilters = !!(q || year || theme || price !== 'all');

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      {/* header */}
      <div className="relative overflow-hidden rounded-[2rem] bg-gradient-to-br from-plum-900 to-plum-950 p-7 text-white sm:p-9">
        <div className="dot-grid-light absolute inset-0" />
        <div className="relative">
          <h1 className="font-display text-3xl font-extrabold sm:text-4xl">Katalog Buku</h1>
          <p className="mt-1 max-w-lg text-cream-100/75">
            Setiap buku termasuk Edisi Warna Penuh + Edisi Jimat Dakwat. Pratonton halaman sebelum beli.
          </p>
          <div className="mt-5 flex max-w-xl items-center gap-2 rounded-full bg-white p-1.5 pl-4 shadow-lg">
            <Search className="h-5 w-5 shrink-0 text-plum-900/50" />
            <input
              value={qInput}
              onChange={(e) => setQInput(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && setParam('q', qInput)}
              onBlur={() => setParam('q', qInput)}
              placeholder="Cari buku, tema atau tahun…"
              className="w-full bg-transparent py-2 font-semibold text-plum-950 placeholder:text-plum-900/40 focus:outline-none"
              aria-label="Cari buku"
            />
            {q && (
              <button onClick={() => { setQInput(''); setParam('q', ''); }} className="rounded-full bg-plum-900/10 px-3 py-1.5 text-sm font-bold text-plum-900">
                Padam
              </button>
            )}
          </div>
        </div>
      </div>

      {/* year quick chips */}
      <div className="mt-6 flex flex-wrap gap-2">
        <button
          onClick={() => setParam('year', '')}
          className={`chip font-display text-sm ${!year ? 'bg-plum-900 text-cream-50' : 'bg-white text-plum-900 hover:bg-cream-100'} border-2 border-cream-200`}
        >
          Semua Tahun
        </button>
        {YEARS.map((y) => (
          <button
            key={y}
            onClick={() => setParam('year', y)}
            className={`chip font-display text-sm ${year === y ? 'bg-plum-900 text-cream-50' : 'bg-white text-plum-900 hover:bg-cream-100'} border-2 border-cream-200`}
          >
            {y}
          </button>
        ))}
      </div>

      {/* filter bar */}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <span className="flex items-center gap-1.5 font-display font-bold text-plum-900/70">
          <SlidersHorizontal className="h-4 w-4" /> Tapis:
        </span>
        <select value={theme} onChange={(e) => setParam('theme', e.target.value)} className="rounded-full border-2 border-cream-200 bg-white px-3 py-1.5 text-sm font-bold text-plum-900" aria-label="Tapis tema">
          <option value="">Semua Tema</option>
          {THEME_META.map((t) => <option key={t.key} value={t.key}>{t.key}</option>)}
        </select>
        <select value={price} onChange={(e) => setParam('price', e.target.value, 'all')} className="rounded-full border-2 border-cream-200 bg-white px-3 py-1.5 text-sm font-bold text-plum-900" aria-label="Tapis harga">
          {PRICE_FILTERS.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}
        </select>
        <select value={sort} onChange={(e) => setParam('sort', e.target.value, 'popular')} className="rounded-full border-2 border-cream-200 bg-white px-3 py-1.5 text-sm font-bold text-plum-900" aria-label="Susun">
          {SORTS.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
        </select>
        {hasFilters && (
          <button
            onClick={() => setSearchParams({}, { replace: true })}
            className="chip bg-blush-400/20 text-blush-500 hover:bg-blush-400/30"
          >
            <RotateCcw className="h-3.5 w-3.5" /> Set semula
          </button>
        )}
        <span className="ml-auto text-sm font-bold text-plum-900/60">
          {products ? `${filtered.length} buku` : 'Memuatkan…'}
        </span>
      </div>

      {/* grid */}
      {products === null ? (
        <div className="mt-10 grid grid-cols-2 gap-4 sm:gap-6 lg:grid-cols-4">
          {[...Array(8)].map((_, i) => <div key={i} className="aspect-[3/4] animate-pulse rounded-3xl bg-cream-200/70" />)}
        </div>
      ) : filtered.length === 0 ? (
        <div className="card mx-auto mt-10 max-w-md p-10 text-center">
          <img src="/img/mascot-falcon.jpg" alt="" className="mx-auto w-28 rounded-3xl bg-cream-100" />
          <p className="mt-4 font-display text-xl font-extrabold text-plum-950">Tiada buku ditemui</p>
          <p className="mt-1 text-sm text-plum-900/60">Cuba ayat carian lain atau set semula penapis.</p>
          <button onClick={() => setSearchParams({}, { replace: true })} className="btn-primary mt-5 !py-2.5 !text-base">Set Semula Penapis</button>
        </div>
      ) : (
        <div className="mt-8 grid grid-cols-2 gap-4 sm:gap-6 lg:grid-cols-4">
          {filtered.map((p) => <BookCard key={p.slug} book={p} />)}
        </div>
      )}

      <p className="mt-10 text-center text-sm text-plum-900/60">
        Cari koleksi lain? <Link to="/tema" className="font-bold text-flame-600 hover:underline">Layari halaman tema →</Link>
      </p>
    </div>
  );
}

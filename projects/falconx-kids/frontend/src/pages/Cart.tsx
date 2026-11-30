import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Trash2, Minus, Plus, ArrowRight, ShoppingBag, FileDown, Printer } from 'lucide-react';
import { api } from '../api';
import { Product } from '../types';
import { useCart } from '../store/cart';
import BookCover from '../components/BookCover';

export default function Cart() {
  const items = useCart((s) => s.items);
  const setQty = useCart((s) => s.setQty);
  const remove = useCart((s) => s.remove);
  const [products, setProducts] = useState<Product[]>([]);
  const navigate = useNavigate();

  useEffect(() => {
    api.products().then((r: any) => setProducts(r.products)).catch(() => {});
    document.title = 'Troli — FalconX Kids Malaysia';
  }, []);

  const lines = items
    .map((i) => ({ item: i, product: products.find((p) => p.slug === i.slug) }))
    .filter((l): l is { item: typeof l.item; product: Product } => !!l.product);
  const total = lines.reduce((sum, l) => sum + l.product.price * l.item.qty, 0);

  if (items.length === 0) {
    return (
      <div className="mx-auto max-w-md px-4 py-24 text-center">
        <img src="/img/mascot-falcon.jpg" alt="" className="anim-floaty mx-auto w-36 rounded-[2.5rem] border-4 border-white bg-cream-100 shadow-lg" />
        <h1 className="mt-6 font-display text-3xl font-extrabold text-plum-950">Troli anda masih kosong</h1>
        <p className="mt-2 text-plum-900/70">Terokai koleksi buku matematik kami dan mula tambah!</p>
        <Link to="/katalog" className="btn-primary mt-6">
          <ShoppingBag className="h-5 w-5" /> Layari Katalog
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <h1 className="font-display text-3xl font-extrabold text-plum-950 sm:text-4xl">Troli Anda</h1>
      <p className="mt-1 text-plum-900/70">Semua buku digital (PDF). Pilihan anda disimpan dalam peranti ini.</p>

      <div className="mt-8 grid gap-8 lg:grid-cols-[1fr_360px]">
        <div className="space-y-4">
          {lines.map(({ item, product }) => (
            <div key={product.slug} className="card flex gap-4 p-4">
              <Link to={`/produk/${product.slug}`} className="w-24 shrink-0 sm:w-28">
                <BookCover book={product} className="aspect-[3/4] w-full" />
              </Link>
              <div className="flex flex-1 flex-col">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <Link to={`/produk/${product.slug}`} className="font-display font-extrabold text-plum-950 hover:text-flame-600">
                      {product.title}
                    </Link>
                    <p className="text-xs font-bold text-plum-900/60">{product.year} · {product.theme}</p>
                  </div>
                  <button
                    onClick={() => remove(product.slug)}
                    className="rounded-full p-2 text-plum-900/50 hover:bg-rose-50 hover:text-rose-500"
                    aria-label={`Buang ${product.title}`}
                  >
                    <Trash2 className="h-5 w-5" />
                  </button>
                </div>
                <p className="mt-1 flex flex-wrap gap-2 text-xs font-semibold text-plum-900/60">
                  <span className="chip bg-[#ffedd9] text-flame-600">🌈 Warna Penuh</span>
                  <span className="chip bg-[#e3f6ec] text-teal-600">🖨️ Jimat Dakwat</span>
                </p>
                <div className="mt-auto flex items-center justify-between pt-3">
                  <div className="flex items-center gap-1 rounded-full border-2 border-cream-200 bg-white px-1 py-1">
                    <button
                      onClick={() => setQty(product.slug, item.qty - 1)}
                      className="rounded-full p-1.5 text-plum-900 hover:bg-cream-100"
                      aria-label="Kurangkan"
                    >
                      <Minus className="h-4 w-4" />
                    </button>
                    <span className="w-7 text-center font-display font-extrabold">{item.qty}</span>
                    <button
                      onClick={() => setQty(product.slug, Math.min(9, item.qty + 1))}
                      className="rounded-full p-1.5 text-plum-900 hover:bg-cream-100"
                      aria-label="Tambah"
                    >
                      <Plus className="h-4 w-4" />
                    </button>
                  </div>
                  <p className="font-display text-lg font-extrabold text-flame-600">
                    RM{(product.price * item.qty).toFixed(2)}
                  </p>
                </div>
              </div>
            </div>
          ))}
        </div>

        <div>
          <div className="card sticky top-24 p-6">
            <h2 className="font-display text-xl font-extrabold text-plum-950">Ringkasan</h2>
            <dl className="mt-4 space-y-2 text-sm font-semibold text-plum-900/75">
              <div className="flex justify-between">
                <dt>Buku digital</dt>
                <dd>{lines.reduce((n, l) => n + l.item.qty, 0)} salinan</dd>
              </div>
              <div className="flex justify-between">
                <dt>Fail PDF disertakan</dt>
                <dd>{lines.reduce((n, l) => n + l.item.qty * 2, 0)} fail</dd>
              </div>
              <div className="flex justify-between">
                <dt>Penghantaran</dt>
                <dd className="text-teal-600">Digital — Percuma</dd>
              </div>
            </dl>
            <div className="mt-4 flex items-end justify-between border-t-2 border-dashed border-cream-200 pt-4">
              <span className="font-display text-lg font-bold text-plum-950">Jumlah</span>
              <span className="font-display text-3xl font-black text-flame-600">RM{total.toFixed(2)}</span>
            </div>
            <button onClick={() => navigate('/checkout')} className="btn-primary mt-5 w-full">
              Ke Checkout <ArrowRight className="h-5 w-5" />
            </button>
            <Link to="/katalog" className="mt-3 block text-center font-display font-bold text-flame-600 hover:underline">
              ← Teruskan membeli
            </Link>
            <p className="mt-4 rounded-2xl bg-cream-100 p-3 text-xs font-semibold leading-relaxed text-plum-900/70">
              Harga muktamad akan dikira & disahkan oleh pelayan semasa checkout. Bayaran melalui Touch ’n Go eWallet.
            </p>
          </div>
        </div>
      </div>

      <div className="mt-10 grid gap-4 sm:grid-cols-2">
        <div className="card flex items-center gap-4 p-5">
          <FileDown className="h-8 w-8 shrink-0 text-flame-500" />
          <p className="text-sm font-semibold text-plum-900/75">
            <strong className="text-plum-950">Edisi Warna Penuh</strong> — untuk skrin tablet & cetakan berwarna.
          </p>
        </div>
        <div className="card flex items-center gap-4 p-5">
          <Printer className="h-8 w-8 shrink-0 text-teal-500" />
          <p className="text-sm font-semibold text-plum-900/75">
            <strong className="text-plum-950">Edisi Jimat Dakwat</strong> — untuk pencetak rumah, jimat dakwat 60%.
          </p>
        </div>
      </div>
    </div>
  );
}

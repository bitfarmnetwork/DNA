import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Star, Check, ShoppingBag, Printer, Smartphone, ShieldCheck, Zap, ZoomIn, FileDown } from 'lucide-react';
import { api } from '../api';
import { Product } from '../types';
import BookCover from '../components/BookCover';
import Lightbox from '../components/Lightbox';
import BookCard from '../components/BookCard';
import { useCart } from '../store/cart';

const PRINT_STEPS = [
  'Muat turun PDF daripada halaman status pesanan anda (pautan aktif 30 hari).',
  'Buka fail dengan pembaca PDF (Adobe Acrobat, Chrome atau pembaca telefon).',
  'Pilih saiz kertas A4 dan skala "Fit to page" / "Muat pada halaman".',
  'Untuk edisi Jimat Dakwat, pilih mod "Black & White" atau "Economy" pada pencetak.',
  'Ikat buku dengan pengapit, staples atau fail — dan mula belajar!',
];

export default function ProductDetail() {
  const { slug } = useParams();
  const navigate = useNavigate();
  const add = useCart((s) => s.add);
  const [book, setBook] = useState<Product | null>(null);
  const [related, setRelated] = useState<Product[]>([]);
  const [tab, setTab] = useState<'terperinci' | 'objektif' | 'cetak'>('terperinci');
  const [lightbox, setLightbox] = useState<number | null>(null);
  const [added, setAdded] = useState(false);
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    api.products().then((r: any) => {
      const list: Product[] = r.products;
      const found = list.find((p) => p.slug === slug);
      if (!found) {
        setNotFound(true);
        return;
      }
      setBook(found);
      setRelated(list.filter((p) => p.slug !== slug && (p.theme === found.theme || p.year === found.year)).slice(0, 4));
      document.title = `${found.title} — FalconX Kids Malaysia`;
    }).catch(() => setNotFound(true));
  }, [slug]);

  const previewImages = useMemo(() => book?.preview_pages ?? [], [book]);

  if (notFound) {
    return (
      <div className="mx-auto max-w-md px-4 py-24 text-center">
        <img src="/img/mascot-falcon.jpg" alt="" className="mx-auto w-32 rounded-3xl bg-cream-100 shadow" />
        <h1 className="mt-6 font-display text-3xl font-extrabold text-plum-950">Buku tidak dijumpai</h1>
        <p className="mt-2 text-plum-900/70">Buku ini mungkin telah ditanda balik oleh merchant.</p>
        <Link to="/katalog" className="btn-primary mt-6">Kembali ke Katalog</Link>
      </div>
    );
  }

  if (!book) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
        <div className="grid gap-8 lg:grid-cols-2">
          <div className="aspect-[3/4] animate-pulse rounded-3xl bg-cream-200/70" />
          <div className="space-y-4">
            <div className="h-10 w-3/4 animate-pulse rounded-2xl bg-cream-200/70" />
            <div className="h-24 animate-pulse rounded-2xl bg-cream-200/70" />
          </div>
        </div>
      </div>
    );
  }

  const onAdd = () => {
    add(book.slug);
    setAdded(true);
    setTimeout(() => setAdded(false), 1800);
  };
  const onBuyNow = () => {
    add(book.slug);
    navigate('/cart');
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-12">
      <nav className="text-sm font-semibold text-plum-900/60" aria-label="Breadcrumb">
        <Link to="/" className="hover:text-flame-600">Utama</Link> <span className="mx-1">/</span>
        <Link to="/katalog" className="hover:text-flame-600">Katalog</Link> <span className="mx-1">/</span>
        <span className="text-plum-900">{book.title}</span>
      </nav>

      <div className="mt-6 grid gap-10 lg:grid-cols-[1fr_400px]">
        {/* ------------------------- LEFT: gallery + info ------------------------- */}
        <div>
          <div className="grid grid-cols-[1.2fr_1fr] gap-4 sm:gap-6">
            <Link to={`/produk/${book.slug}`} className="block" onClick={(e) => e.preventDefault()} aria-hidden>
              <BookCover book={book} className="aspect-[3/4] w-full shadow-xl" />
            </Link>
            <div className="grid grid-rows-3 gap-3 sm:gap-4">
              {previewImages.length > 0 ? (
                previewImages.slice(0, 3).map((img, i) => (
                  <button
                    key={i}
                    onClick={() => setLightbox(i)}
                    className="group relative overflow-hidden rounded-2xl border-2 border-cream-200 bg-white shadow"
                  >
                    <img src={img} alt={`Halaman contoh ${i + 1}`} className="h-full w-full object-cover" />
                    <span className="absolute bottom-2 right-2 chip bg-plum-950/80 text-white opacity-0 transition-opacity group-hover:opacity-100">
                      <ZoomIn className="h-3.5 w-3.5" /> Besarkan
                    </span>
                  </button>
                ))
              ) : (
                <div className="row-span-3 flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-cream-200 bg-cream-50 p-4 text-center">
                  <span className="text-4xl">📖</span>
                  <p className="mt-2 text-sm font-bold text-plum-900/60">Halaman contoh akan dimuat naik oleh merchant</p>
                </div>
              )}
            </div>
          </div>

          {/* edition preview note */}
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <div className="flex items-center gap-3 rounded-2xl border-2 border-flame-500/30 bg-[#ffedd9] p-4">
              <span className="text-2xl">🌈</span>
              <div>
                <p className="font-display font-extrabold text-plum-950">Pratonton Edisi Warna Penuh</p>
                <p className="text-xs font-semibold text-plum-900/70">Ilustrasi penuh — klik halaman untuk besarkan</p>
              </div>
            </div>
            <div className="flex items-center gap-3 rounded-2xl border-2 border-teal-500/30 bg-[#e3f6ec] p-4">
              <span className="text-2xl">🖨️</span>
              <div>
                <p className="font-display font-extrabold text-plum-950">Pratonton Edisi Jimat Dakwat</p>
                <p className="text-xs font-semibold text-plum-900/70">Garis hitam-putih, jimat dakwat 60%</p>
              </div>
            </div>
          </div>

          {/* tabs */}
          <div className="mt-8">
            <div className="flex gap-2">
              {([
                ['terperinci', 'Terperinci'],
                ['objektif', 'Objektif Pembelajaran'],
                ['cetak', 'Arahan Mencetak'],
              ] as const).map(([key, label]) => (
                <button
                  key={key}
                  onClick={() => setTab(key)}
                  className={`rounded-full px-4 py-2 font-display text-sm font-bold transition-colors sm:text-base ${
                    tab === key ? 'bg-plum-900 text-cream-50' : 'bg-white text-plum-900 hover:bg-cream-100 border-2 border-cream-200'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="card mt-4 p-6">
              {tab === 'terperinci' && (
                <div>
                  <p className="whitespace-pre-line leading-relaxed text-plum-900/80">{book.description}</p>
                  <dl className="mt-6 grid gap-x-8 gap-y-3 text-sm sm:grid-cols-2">
                    {[
                      ['Umur disyorkan', book.age],
                      ['Tahun persekolahan', book.year],
                      ['Jumlah muka surat', `${book.pages} muka surat`],
                      ['Bahasa', 'Bahasa Malaysia'],
                      ['Format', 'PDF digital (2 edisi)'],
                      ['Tema', book.theme],
                    ].map(([k, v]) => (
                      <div key={k} className="flex justify-between border-b border-dashed border-cream-200 py-1">
                        <dt className="font-bold text-plum-900/60">{k}</dt>
                        <dd className="font-bold text-plum-950">{v}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              )}
              {tab === 'objektif' && (
                <ul className="space-y-3">
                  {[
                    `Menguasai kemahiran teras Matematik KSSM Semakan peringkat ${book.year}.`,
                    'Membina keyakinan melalui contoh berilustrasi sebelum latihan.',
                    'Mengaplikasi konsep nombor dalam aktiviti & permainan yang menyeronokkan.',
                    'Memupuk tabiat belajar harian melalui halaman latihan pendek.',
                    'Melibatkan ibu bapa melalui panduan sokongan di dalam modul.',
                  ].map((o, i) => (
                    <li key={i} className="flex items-start gap-3">
                      <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-mango-400 font-display text-xs font-black text-plum-950">{i + 1}</span>
                      <span className="text-plum-900/80">{o}</span>
                    </li>
                  ))}
                </ul>
              )}
              {tab === 'cetak' && (
                <div>
                  <ol className="space-y-3">
                    {PRINT_STEPS.map((s, i) => (
                      <li key={i} className="flex items-start gap-3">
                        <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-teal-500 font-display text-xs font-black text-white">{i + 1}</span>
                        <span className="text-plum-900/80">{s}</span>
                      </li>
                    ))}
                  </ol>
                  <p className="mt-5 flex items-start gap-2 rounded-2xl bg-cream-100 p-4 text-sm font-semibold text-plum-900/80">
                    <Printer className="mt-0.5 h-5 w-5 shrink-0 text-teal-600" />
                    Tip: Edisi Jimat Dakwat direka khas untuk pencetak rumah — garisan tekal & tanpa blok warna besar, jimat dakwat sehingga 60%.
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* ------------------------- RIGHT: buy box ------------------------- */}
        <div>
          <div className="card sticky top-24 p-6">
            <div className="flex flex-wrap items-center gap-1">
              {[...Array(5)].map((_, i) => (
                <Star key={i} className={`h-5 w-5 ${i < Math.round(book.rating) ? 'fill-mango-400 text-mango-500' : 'text-plum-900/20'}`} />
              ))}
              <span className="ml-1 text-sm font-bold text-plum-900/60">{book.rating.toFixed(1)} ({book.reviews} ulasan)</span>
            </div>
            <h1 className="mt-2 font-display text-3xl font-extrabold leading-tight text-plum-950">{book.title}</h1>
            <p className="mt-2 text-plum-900/70">{book.subtitle}</p>

            <div className="mt-5 flex items-end gap-2">
              {book.original_price && (
                <span className="pb-1 text-lg font-bold text-plum-900/40 line-through">RM{book.original_price.toFixed(2)}</span>
              )}
              <span className="font-display text-4xl font-black text-flame-600">RM{book.price.toFixed(2)}</span>
              {book.original_price && (
                <span className="mb-1.5 chip bg-teal-500 text-white">Jimat {Math.round((1 - book.price / book.original_price) * 100)}%</span>
              )}
            </div>

            <div className="mt-4 rounded-2xl bg-cream-100 p-4">
              <p className="font-display text-sm font-extrabold text-plum-950">Termasuk 2 fail PDF:</p>
              <p className="mt-2 flex items-center gap-2 text-sm font-semibold text-plum-900/80">
                <span className="text-lg">🌈</span> Edisi Warna Penuh (PDF)
              </p>
              <p className="mt-1 flex items-center gap-2 text-sm font-semibold text-plum-900/80">
                <span className="text-lg">🖨️</span> Edisi Jimat Dakwat (PDF)
              </p>
            </div>

            <div className="mt-5 grid gap-3">
              <button onClick={onAdd} className={`btn-primary w-full ${added ? '!bg-teal-500 !shadow-[0_6px_0_0_#0f766e]' : ''}`}>
                {added ? <Check className="h-5 w-5" /> : <ShoppingBag className="h-5 w-5" />}
                {added ? 'Ditambah ke Troli ✓' : 'Tambah ke Troli'}
              </button>
              <button onClick={onBuyNow} className="btn-secondary w-full">
                <Zap className="h-5 w-5" /> Beli Sekarang
              </button>
            </div>

            <ul className="mt-5 space-y-2 text-sm font-semibold text-plum-900/75">
              <li className="flex items-center gap-2"><FileDown className="h-4 w-4 text-flame-500" /> Muat turun terus selepas bayaran disahkan</li>
              <li className="flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-flame-500" /> Akses selamat 30 hari · 10 muat turun / fail</li>
              <li className="flex items-center gap-2"><Smartphone className="h-4 w-4 text-flame-500" /> Bayaran mudah Touch ’n Go eWallet</li>
            </ul>

            {book.demo && (
              <p className="mt-5 rounded-2xl border-2 border-blush-400/40 bg-blush-400/10 p-3 text-xs font-semibold leading-relaxed text-blush-500">
                ⚠️ Buku demonstrasi — fail contoh & kupon ujian disediakan untuk menguji aliran pembelian sebelum buku sebenar merchant dilancarkan.
              </p>
            )}
          </div>
        </div>
      </div>

      {/* related */}
      {related.length > 0 && (
        <section className="mt-16">
          <h2 className="font-display text-2xl font-extrabold text-plum-950 sm:text-3xl">Buku Berkaitan</h2>
          <div className="mt-6 grid grid-cols-2 gap-4 sm:gap-6 lg:grid-cols-4">
            {related.map((p) => <BookCard key={p.slug} book={p} />)}
          </div>
        </section>
      )}

      <Lightbox
        images={previewImages}
        index={lightbox}
        onClose={() => setLightbox(null)}
        onNav={setLightbox}
        caption={book.title}
      />
    </div>
  );
}

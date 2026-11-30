import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  Sparkles, Download, Printer, ShieldCheck, MessageCircle, ChevronDown,
  ArrowRight, BadgePercent, Smartphone,
} from 'lucide-react';
import { api } from '../api';
import { Product, StoreInfo } from '../types';
import { THEME_META, YEAR_CARDS, STEPS, FAQS, EDITIONS } from '../data/content';
import BookCard from '../components/BookCard';

function SectionHead({ eyebrow, title, sub, center = false }: { eyebrow: string; title: string; sub?: string; center?: boolean }) {
  return (
    <div className={center ? 'text-center' : ''}>
      <span className="chip bg-mango-400/25 font-display text-mango-600">{eyebrow}</span>
      <h2 className="mt-2 font-display text-3xl font-extrabold text-plum-950 sm:text-4xl">{title}</h2>
      {sub && <p className={`mt-2 max-w-2xl text-plum-900/70 ${center ? 'mx-auto' : ''}`}>{sub}</p>}
    </div>
  );
}

export default function Home() {
  const [products, setProducts] = useState<Product[]>([]);
  const [store, setStore] = useState<StoreInfo | null>(null);
  const [faqOpen, setFaqOpen] = useState(0);

  useEffect(() => {
    api.products().then((r: any) => setProducts(r.products)).catch(() => {});
    api.store().then(setStore).catch(() => {});
    document.title = 'FalconX Kids Malaysia — Buku Matematik Digital';
  }, []);

  const featured = products.filter((p) => p.featured).slice(0, 4);
  const popular = [...products].sort((a, b) => b.reviews - a.reviews).slice(0, 4);
  const yearCount = (y: string) => products.filter((p) => p.year === y).length;

  return (
    <div>
      {/* ------------------------------ HERO ------------------------------ */}
      <section className="relative overflow-hidden bg-plum-950 text-white">
        <img
          src="/img/hero.jpg"
          alt="Kanak-kanak Malaysia membaca buku aktiviti matematik bersama maskot FalconX"
          className="absolute inset-0 h-full w-full object-cover object-[70%_center] lg:object-right"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-plum-950 via-plum-950/85 to-plum-950/20" />
        <div className="relative mx-auto max-w-7xl px-4 py-16 sm:px-6 sm:py-20 lg:py-28">
          <div className="max-w-xl">
            <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }}>
              <span className="chip bg-mango-400 font-display text-plum-950 shadow-lg">
                <Sparkles className="h-4 w-4" /> Prasekolah hingga Tahun 6 · KSSM Semakan
              </span>
              <h1 className="mt-4 font-display text-4xl font-black leading-[1.08] sm:text-5xl lg:text-6xl">
                Buku Matematik
                <span className="block text-mango-400">Yang Anak Ananda</span>
                <span className="block">Gila-gila nak buat!</span>
              </h1>
              <p className="mt-4 text-lg leading-relaxed text-cream-100/85">
                Modul matematik & buku aktiviti digital yang boleh terus dicetak. Satu harga, <strong className="text-mango-400">dua edisi</strong> —
                Warna Penuh untuk skrin & Jimat Dakwat untuk pencetak rumah.
              </p>
              <div className="mt-7 flex flex-wrap gap-3">
                <Link to="/katalog" className="btn-primary text-base sm:text-lg">
                  Lihat Semua Buku <ArrowRight className="h-5 w-5" />
                </Link>
                <Link to="/cara-beli" className="inline-flex items-center justify-center gap-2 rounded-full border-2 border-white/40 px-6 py-3 font-display text-base font-bold text-white transition-colors hover:bg-white/10 sm:text-lg">
                  Cara Beli
                </Link>
              </div>
              <div className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-sm font-semibold text-cream-100/75">
                <span className="flex items-center gap-2"><Download className="h-4 w-4 text-mango-400" /> Muat turun segera selepas pengesahan</span>
                <span className="flex items-center gap-2"><Smartphone className="h-4 w-4 text-mango-400" /> Bayar dengan TnG eWallet</span>
                <span className="flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-mango-400" /> Disahkan manual oleh merchant</span>
              </div>
            </motion.div>
          </div>
        </div>
        {/* wave into cream */}
        <svg viewBox="0 0 1440 70" className="relative block w-full fill-cream-50" preserveAspectRatio="none" aria-hidden>
          <path d="M0,70 C240,20 480,0 720,18 C960,36 1200,50 1440,10 L1440,70 Z" />
        </svg>
      </section>

      {/* --------------------------- COLLECTIONS --------------------------- */}
      <section id="koleksi" className="mx-auto max-w-7xl px-4 pt-10 sm:px-6">
        <div className="flex items-end justify-between gap-4">
          <SectionHead eyebrow="Koleksi Tema" title="Terokai Dunia FalconX" sub="Setiap koleksi ada maskot, cerita & objektif pembelajaran tersendiri." />
          <Link to="/tema" className="hidden shrink-0 font-display font-bold text-flame-600 hover:underline sm:block">
            Semua tema →
          </Link>
        </div>
        <div className="-mx-4 mt-6 flex snap-x gap-4 overflow-x-auto px-4 pb-4 sm:mx-0 sm:px-0 [scrollbar-width:thin]">
          {THEME_META.map((t) => (
            <Link
              key={t.key}
              to={`/katalog?theme=${encodeURIComponent(t.key)}`}
              className={`group relative w-64 shrink-0 snap-start overflow-hidden rounded-3xl border-2 border-white shadow-lg transition-transform hover:-translate-y-1.5 ${t.bg}`}
            >
              <img src={t.image} alt="" className="h-40 w-full object-cover" />
              <div className="p-4">
                <p className="font-display text-lg font-extrabold leading-tight text-plum-950">
                  {t.emoji} {t.key}
                </p>
                <p className="mt-1 line-clamp-2 text-sm text-plum-900/70">{t.blurb}</p>
                <span className="mt-3 inline-flex items-center gap-1 font-display text-sm font-bold text-flame-600 group-hover:underline">
                  Layari koleksi <ArrowRight className="h-4 w-4" />
                </span>
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* ----------------------------- FEATURED ----------------------------- */}
      <section id="popular" className="mx-auto max-w-7xl px-4 py-14 sm:px-6">
        <SectionHead eyebrow="Pilihan Merchant" title="Buku Paling Digemari" sub="Koleksi saranan kami untuk setiap peringkat — semuanya PDF sedia muat turun." />
        <div className="mt-8 grid grid-cols-2 gap-4 lg:grid-cols-4 sm:gap-6">
          {featured.map((p) => <BookCard key={p.slug} book={p} />)}
        </div>
        <div className="mt-8 grid grid-cols-2 gap-4 lg:grid-cols-4 sm:gap-6">
          {popular.map((p) => <BookCard key={`pop-${p.slug}`} book={p} />)}
        </div>
      </section>

      {/* ---------------------------- SHOP BY YEAR ---------------------------- */}
      <section id="tahun" className="dot-grid bg-cream-100 py-14">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <SectionHead center eyebrow="Ikut Kelas" title="Pilih Tahun Persekolahan" sub="Kandungan diselaraskan dengan skill Matematik KSSM Semakan bagi setiap tahun." />
          <div className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7 sm:gap-4">
            {YEAR_CARDS.map((y) => (
              <Link
                key={y.year}
                to={`/katalog?year=${encodeURIComponent(y.year)}`}
                className={`group flex flex-col items-center rounded-3xl bg-gradient-to-br ${y.grad} p-4 text-center text-white shadow-md transition-transform hover:-translate-y-1.5`}
              >
                <span className="text-3xl transition-transform group-hover:scale-125">{y.emoji}</span>
                <span className="mt-2 font-display text-base font-extrabold">{y.year}</span>
                <span className="text-xs text-white/85">{y.blurb}</span>
                <span className="mt-1 text-[11px] font-bold text-white/70">{yearCount(y.year)} buku</span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* ----------------------------- BENEFITS ----------------------------- */}
      <section id="faedah" className="mx-auto max-w-7xl px-4 py-14 sm:px-6">
        <div className="grid items-center gap-8 lg:grid-cols-2">
          <div className="relative order-2 lg:order-1">
            <div className="absolute -left-4 -top-4 h-24 w-24 rounded-full bg-mango-400/40 blur-2xl" />
            <img
              src="/img/mascot-falcon.jpg"
              alt="Maskot FalconX"
              className="anim-floaty mx-auto max-w-xs rounded-[3rem] border-4 border-white bg-cream-100 shadow-xl lg:max-w-sm"
            />
          </div>
          <div className="order-1 lg:order-2">
            <SectionHead
              eyebrow="Kenapa FalconX Kids?"
              title="Belajar Rasa Main. Ibu Bapa Rasa Tenang."
              sub="Dibina oleh pendidik, diuji dengan kanak-kanak sebenar. Setiap modul gabungkan cerita, watak dan latihan berstruktur."
            />
            <ul className="mt-6 space-y-4">
              {[
                { icon: '🧮', t: 'Konsep sebelum latihan', d: 'Penjelasan berilustrasi & contoh bahasa Melayu mudah sebelum setiap set soalan.' },
                { icon: '🎯', t: 'Selaras KSSM Semakan', d: 'Skill dipetakan kepada tahun persekolahan — sesuai untuk latihan rumah & kelas tambahan.' },
                { icon: '🖨️', t: 'Siap cetak dalam masa 5 minit', d: 'Edisi Jimat Dakwat direka untuk pencetak rumah — tak perlu cetak kedai.' },
                { icon: '💝', t: 'Satu harga, dua edisi', d: 'Warna Penuh + Jimat Dakwat disertakan bersama setiap pembelian. Tiada caj tersembunyi.' },
              ].map((b) => (
                <li key={b.t} className="flex gap-4">
                  <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-white text-2xl shadow">{b.icon}</span>
                  <div>
                    <p className="font-display text-lg font-extrabold text-plum-950">{b.t}</p>
                    <p className="text-sm text-plum-900/70">{b.d}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* -------------------------- EDITION COMPARISON -------------------------- */}
      <section id="edisi" className="bg-plum-950 py-14 text-white">
        <div className="dot-grid-light mx-auto max-w-7xl px-4 sm:px-6">
          <div className="text-center">
            <span className="chip bg-white/10 font-display text-mango-400">Dua Edisi, Satu Harga</span>
            <h2 className="mt-2 font-display text-3xl font-extrabold sm:text-4xl">Warna Penuh + Jimat Dakwat</h2>
            <p className="mx-auto mt-2 max-w-2xl text-cream-100/70">
              Setiap pembelian termasuk kedua-dua versi PDF. Cetak versi yang paling sesuai untuk keluarga anda.
            </p>
          </div>
          <div className="mx-auto mt-8 grid max-w-4xl gap-5 md:grid-cols-2">
            {EDITIONS.map((e) => (
              <div key={e.key} className={`rounded-3xl border-2 ${e.classes} p-6 text-plum-950 shadow-lg`}>
                <span className={`chip mb-3 font-display text-white ${e.badge}`}>{e.emoji} {e.name}</span>
                <p className="text-sm font-semibold text-plum-900/80">{e.desc}</p>
                <ul className="mt-4 space-y-2 text-sm font-semibold">
                  {e.points.map((pt) => (
                    <li key={pt} className="flex items-center gap-2">
                      <span className="flex h-5 w-5 items-center justify-center rounded-full bg-plum-950 text-[10px] font-black text-mango-400">✓</span>
                      {pt}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ---------------------------- HOW IT WORKS ---------------------------- */}
      <section id="cara" className="mx-auto max-w-7xl px-4 py-14 sm:px-6">
        <SectionHead center eyebrow="Cara Beli" title="4 Langkah Mudah" sub="Tiada pendaftaran akaun diperlukan. Bayar dengan TnG eWallet, terima PDF terus dalam telefon." />
        <div className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {STEPS.map((s, i) => (
            <motion.div
              key={s.n}
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ delay: i * 0.08 }}
              className="card relative p-6 pt-8"
            >
              <span className="absolute -top-5 left-6 flex h-11 w-11 items-center justify-center rounded-full border-4 border-cream-50 bg-flame-500 font-display text-xl font-black text-white shadow">
                {s.n}
              </span>
              <span className="text-3xl">{s.emoji}</span>
              <p className="mt-2 font-display text-xl font-extrabold text-plum-950">{s.title}</p>
              <p className="mt-1 text-sm leading-relaxed text-plum-900/70">{s.text}</p>
            </motion.div>
          ))}
        </div>
        <div className="mt-8 text-center">
          <Link to="/cara-beli" className="btn-outline">Panduan Terperinci <ArrowRight className="h-5 w-5" /></Link>
        </div>
      </section>

      {/* --------------------------- BACK TO SCHOOL --------------------------- */}
      <section id="bts" className="mx-auto max-w-7xl px-4 pb-14 sm:px-6">
        <div className="relative overflow-hidden rounded-[2.5rem] bg-gradient-to-br from-flame-500 via-flame-600 to-plum-900 p-8 text-white shadow-xl sm:p-12">
          <div className="dot-grid-light absolute inset-0" />
          <div className="relative flex flex-col items-start gap-6 sm:flex-row sm:items-center">
            <img src="/img/mascot-falcon.jpg" alt="" className="anim-wiggle w-28 shrink-0 rounded-3xl border-4 border-white/80 shadow-lg sm:w-36" />
            <div className="flex-1">
              <span className="chip bg-mango-400 font-display text-plum-950">
                <BadgePercent className="h-4 w-4" /> Promosi Back to School
              </span>
              <h2 className="mt-2 font-display text-3xl font-extrabold sm:text-4xl">
                {store?.banners?.[0] ?? 'Persediaan awal untuk sekolah baru!'}
              </h2>
              <p className="mt-2 max-w-xl text-white/85">
                Kuasai tambang & darab sebelum sesi persekolahan bermula. Kupon ujian tersedia semasa fasa demo.
              </p>
              <div className="mt-5 flex flex-wrap gap-3">
                <Link to="/katalog?theme=Akademi%20Matematik" className="inline-flex items-center gap-2 rounded-full bg-white px-6 py-3 font-display font-bold text-flame-600 shadow transition-transform hover:scale-105">
                  Beli Promosi Back to School
                </Link>
                <span className="chip bg-white/15 font-mono text-sm text-white">{store?.banners?.[1] ?? 'Kupon: FALCON10'}</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* -------------------------------- FAQ -------------------------------- */}
      <section id="faq" className="bg-cream-100 py-14">
        <div className="mx-auto max-w-3xl px-4 sm:px-6">
          <SectionHead center eyebrow="Soalan Lazim" title="Ada Pertanyaan?" />
          <div className="mt-8 space-y-3">
            {FAQS.slice(0, 5).map((f, i) => (
              <div key={i} className="card overflow-hidden">
                <button
                  className="flex w-full items-center justify-between gap-4 p-5 text-left font-display text-lg font-bold text-plum-950"
                  onClick={() => setFaqOpen(faqOpen === i ? -1 : i)}
                  aria-expanded={faqOpen === i}
                >
                  {f.q}
                  <ChevronDown className={`h-5 w-5 shrink-0 text-flame-500 transition-transform ${faqOpen === i ? 'rotate-180' : ''}`} />
                </button>
                {faqOpen === i && <p className="px-5 pb-5 text-sm leading-relaxed text-plum-900/75">{f.a}</p>}
              </div>
            ))}
          </div>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3 text-center">
            <Link to="/faq" className="btn-outline !py-2.5 !text-base">Semua Soalan</Link>
            <a
              href="https://wa.me/60123456789"
              className="inline-flex items-center gap-2 rounded-full bg-emerald-500 px-5 py-2.5 font-display font-bold text-white shadow-md transition-transform hover:scale-105"
            >
              <MessageCircle className="h-5 w-5" /> WhatsApp Kami
            </a>
          </div>
        </div>
      </section>

      {/* ------------------------------ FINAL CTA ------------------------------ */}
      <section className="mx-auto max-w-7xl px-4 py-14 text-center sm:px-6">
        <h2 className="font-display text-3xl font-extrabold text-plum-950 sm:text-4xl">
          Sedia jadikan matematik <span className="text-flame-600">mata pelajaran kegemaran</span>?
        </h2>
        <p className="mx-auto mt-3 max-w-xl text-plum-900/70">
          Mula dengan satu modul hari ini. Muat turun segera, cetak sebanyak mana diperlukan untuk isi rumah anda.
        </p>
        <div className="mt-6 flex justify-center">
          <Link to="/katalog" className="btn-primary text-lg">Mula Membeli <ArrowRight className="h-5 w-5" /></Link>
        </div>
      </section>
    </div>
  );
}

import { Link } from 'react-router-dom';
import { Heart, ShieldCheck, Zap } from 'lucide-react';
import { useLocation } from 'react-router-dom';

export default function Footer() {
  const { pathname } = useLocation();
  if (pathname.startsWith('/admin')) return null;

  return (
    <footer className="mt-16 bg-plum-950 text-cream-100">
      <div className="dot-grid-light">
        <div className="mx-auto grid max-w-7xl gap-10 px-4 py-14 sm:px-6 md:grid-cols-2 lg:grid-cols-4">
          <div>
            <div className="flex items-center gap-3">
              <img src="/img/mascot-falcon.jpg" alt="" className="h-14 w-14 rounded-2xl border-2 border-mango-400/60 object-cover" />
              <div>
                <p className="font-display text-2xl font-extrabold">
                  FalconX<span className="text-mango-400"> Kids</span>
                </p>
                <p className="text-sm text-cream-100/70">Buku matematik digital Malaysia</p>
              </div>
            </div>
            <p className="mt-4 max-w-xs text-sm leading-relaxed text-cream-100/70">
              Modul matematik & buku aktiviti yang boleh cetak untuk murid Prasekolah hingga Tahun 6. Satu pembelian, dua
              edisi: Warna Penuh & Jimat Dakwat.
            </p>
            <div className="mt-4 flex flex-wrap gap-2 text-xs font-bold">
              <span className="chip bg-white/10 text-cream-100"><Zap className="h-3.5 w-3.5" /> Muat turun segera</span>
              <span className="chip bg-white/10 text-cream-100"><ShieldCheck className="h-3.5 w-3.5" /> Bayaran disemak manual</span>
            </div>
          </div>

          <div>
            <p className="font-display text-lg font-bold text-mango-400">Terokai</p>
            <ul className="mt-3 space-y-2 text-sm">
              <li><Link className="hover:text-mango-400" to="/katalog">Semua Buku</Link></li>
              <li><Link className="hover:text-mango-400" to="/tema">Koleksi Tema</Link></li>
              <li><Link className="hover:text-mango-400" to="/katalog?year=Tahun%201">Tahun 1</Link></li>
              <li><Link className="hover:text-mango-400" to="/katalog?year=Tahun%206">Tahun 6</Link></li>
              <li><Link className="hover:text-mango-400" to="/cara-beli">Cara Membeli</Link></li>
            </ul>
          </div>

          <div>
            <p className="font-display text-lg font-bold text-mango-400">Bantuan</p>
            <ul className="mt-3 space-y-2 text-sm">
              <li><Link className="hover:text-mango-400" to="/faq">Soalan Lazim</Link></li>
              <li><Link className="hover:text-mango-400" to="/polisi-bayaran">Polisi Bayaran & Refund</Link></li>
              <li><Link className="hover:text-mango-400" to="/polisi-privasi">Polisi Privasi</Link></li>
              <li><Link className="hover:text-mango-400" to="/admin">Log Masuk Merchant</Link></li>
            </ul>
          </div>

          <div>
            <p className="font-display text-lg font-bold text-mango-400">Sokongan WhatsApp</p>
            <p className="mt-3 text-sm text-cream-100/70">
              Ada soalan tentang buku, bayaran atau muat turun? mesej kami — balasan dalam waktu bekerja.
            </p>
            <a
              id="footer-wa"
              href="https://wa.me/60123456789"
              target="_blank"
              rel="noreferrer"
              className="mt-3 inline-flex items-center gap-2 rounded-full bg-emerald-500 px-5 py-2.5 font-display font-bold text-white transition-transform hover:scale-105"
            >
              WhatsApp Kami
            </a>
            <p className="mt-4 text-xs text-cream-100/50">
              Nombor sebenar dikonfigurasi oleh merchant dalam Panel Admin.
            </p>
          </div>
        </div>

        <div className="border-t border-white/10">
          <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-2 px-4 py-5 text-xs text-cream-100/60 sm:flex-row sm:px-6">
            <p>© {new Date().getFullYear()} FalconX Kids Malaysia. Semua hak cipta terpelihara.</p>
            <p className="flex items-center gap-1">
              Dibina dengan <Heart className="h-3.5 w-3.5 text-blush-400" /> untuk kanak-kanak Malaysia
            </p>
          </div>
        </div>
      </div>
    </footer>
  );
}

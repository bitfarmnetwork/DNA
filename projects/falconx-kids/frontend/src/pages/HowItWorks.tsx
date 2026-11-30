import { Link } from 'react-router-dom';
import { MessageCircle, ShieldCheck, Clock, FileDown, Smartphone } from 'lucide-react';
import { STEPS } from '../data/content';

export default function HowItWorks() {
  document.title = 'Cara Beli — FalconX Kids Malaysia';
  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
      <div className="text-center">
        <span className="chip bg-mango-400/25 font-display text-mango-600">Panduan</span>
        <h1 className="mt-2 font-display text-4xl font-extrabold text-plum-950">Cara Membeli</h1>
        <p className="mx-auto mt-3 max-w-2xl text-plum-900/70">
          Dari troli ke PDF dalam telefon — ikut 4 langkah mudah ini. Tiada akaun diperlukan.
        </p>
      </div>

      <div className="mt-10 space-y-5">
        {STEPS.map((s) => (
          <div key={s.n} className="card flex gap-5 p-6">
            <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-flame-500 to-mango-500 font-display text-2xl font-black text-white shadow-md">
              {s.n}
            </span>
            <div>
              <h2 className="font-display text-xl font-extrabold text-plum-950">{s.emoji} {s.title}</h2>
              <p className="mt-1 leading-relaxed text-plum-900/75">{s.text}</p>
            </div>
          </div>
        ))}
      </div>

      <div className="mt-10 grid gap-4 sm:grid-cols-2">
        <div className="card p-6">
          <h3 className="flex items-center gap-2 font-display text-lg font-extrabold text-plum-950">
            <Smartphone className="h-5 w-5 text-flame-500" /> Bayaran Touch ’n Go
          </h3>
          <p className="mt-2 text-sm leading-relaxed text-plum-900/75">
            Imbas QR merchant atau gunakan pautan pembayaran yang disediakan. Pastikan jumlah <strong>tepat</strong> seperti
            yang dipaparkan supaya pengesahan mudah. Screenshot resit dan hantar melalui WhatsApp.
          </p>
        </div>
        <div className="card p-6">
          <h3 className="flex items-center gap-2 font-display text-lg font-extrabold text-plum-950">
            <ShieldCheck className="h-5 w-5 text-teal-500" /> Kenapa Disahkan Manual?
          </h3>
          <p className="mt-2 text-sm leading-relaxed text-plum-900/75">
            Untuk kekal tanpa yuran gateway, merchant menyemak setiap bayaran secara manual sebelum butang muat turun
            diaktifkan — biasanya dalam 1–2 jam waktu bekerja. Ini melindungi anda daripada kesilapan jumlah atau resit palsu.
          </p>
        </div>
        <div className="card p-6">
          <h3 className="flex items-center gap-2 font-display text-lg font-extrabold text-plum-950">
            <FileDown className="h-5 w-5 text-flame-500" /> Muat Turun & Cetak
          </h3>
          <p className="mt-2 text-sm leading-relaxed text-plum-900/75">
            Setiap buku disertakan 2 fail: Edisi Warna Penuh & Edisi Jimat Dakwat. Akses lalai 30 hari, 10 muat turun
            setiap fail. Merchant boleh lanjutkan akses jika diperlukan.
          </p>
        </div>
        <div className="card p-6">
          <h3 className="flex items-center gap-2 font-display text-lg font-extrabold text-plum-950">
            <Clock className="h-5 w-5 text-teal-500" /> Tempoh Pesanan
          </h3>
          <p className="mt-2 text-sm leading-relaxed text-plum-900/75">
            Pesanan perlu dibayar dalam masa 24 jam. Selepas tempoh tamat, pesanan ditanda tamat tempoh — tetapi jika anda
            sudah bayar, WhatsApp kami dan merchant boleh aktifkan semula selepas semakan.
          </p>
        </div>
      </div>

      <div className="mt-10 rounded-[2rem] bg-plum-950 p-8 text-center text-white">
        <MessageCircle className="mx-auto h-10 w-10 text-mango-400" />
        <h2 className="mt-3 font-display text-2xl font-extrabold">Masih ada soalan?</h2>
        <p className="mt-1 text-cream-100/75">WhatsApp kami — kami bantu dengan senang hati.</p>
        <div className="mt-5 flex flex-wrap justify-center gap-3">
          <Link to="/faq" className="btn-outline">Baca FAQ</Link>
          <a href="https://wa.me/60123456789" className="inline-flex items-center gap-2 rounded-full bg-emerald-500 px-6 py-3 font-display font-bold text-white">
            <MessageCircle className="h-5 w-5" /> WhatsApp Kami
          </a>
        </div>
      </div>
    </div>
  );
}

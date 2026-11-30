import { ShieldCheck, RefreshCcw } from 'lucide-react';

export default function Policy({ kind }: { kind: 'privacy' | 'payment' }) {
  const isPrivacy = kind === 'privacy';
  document.title = isPrivacy ? 'Polisi Privasi — FalconX Kids Malaysia' : 'Polisi Bayaran & Refund — FalconX Kids Malaysia';
  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <div className="card p-8">
        <div className="flex items-center gap-3">
          {isPrivacy ? <ShieldCheck className="h-9 w-9 text-teal-500" /> : <RefreshCcw className="h-9 w-9 text-flame-500" />}
          <h1 className="font-display text-3xl font-extrabold text-plum-950">
            {isPrivacy ? 'Polisi Privasi' : 'Polisi Bayaran & Refund'}
          </h1>
        </div>
        <p className="mt-2 rounded-2xl bg-cream-100 p-4 text-sm font-semibold text-plum-900/70">
          Pernyataan di bawah adalah polisi contoh untuk semakan merchant sebelum pelancaran rasmi. Merchant perlu mengemas
          kini polisi sebenar dalam Panel Admin → Tetapan sebelum menjual secara komersial.
        </p>

        {isPrivacy ? (
          <div className="mt-6 space-y-5 leading-relaxed text-plum-900/80">
            <section>
              <h2 className="font-display text-xl font-extrabold text-plum-950">Maklumat yang kami kumpul</h2>
              <p className="mt-1.5">Hanya yang diperlukan untuk memproses pesanan anda: nama penuh, nombor WhatsApp, emel (pilihan) dan butiran pesanan. Tiada pendaftaran akaun, tiada kata laluan disimpan.</p>
            </section>
            <section>
              <h2 className="font-display text-xl font-extrabold text-plum-950">Bagaimana maklumat digunakan</h2>
              <p className="mt-1.5">Untuk memproses pesanan, mengesahkan bayaran, menghantar pautan muat turun peribadi dan sokongan pelanggan. Kami tidak menjual atau berkongsi maklumat anda dengan pihak ketiga untuk pemasaran.</p>
            </section>
            <section>
              <h2 className="font-display text-xl font-extrabold text-plum-950">Pautan peribadi & keselamatan</h2>
              <p className="mt-1.5">Halaman pesanan anda dilindungi token peribadi ber-entropi tinggi (token disimpan sebagai hash dalam pangkalan data). Jangan kongsi pautan tersebut — sesiapa yang memilikinya boleh melihat status & memuat turun fail pesanan itu.</p>
            </section>
            <section>
              <h2 className="font-display text-xl font-extrabold text-plum-950">Tempoh simpanan</h2>
              <p className="mt-1.5">Rekod pesanan disimpan untuk tujuan perakaunan & sokongan. Anda boleh minta pemadaman maklumat peribadi melalui WhatsApp (rekod transaksi yang diwajibkan undang-undang dikecualikan).</p>
            </section>
          </div>
        ) : (
          <div className="mt-6 space-y-5 leading-relaxed text-plum-900/80">
            <section>
              <h2 className="font-display text-xl font-extrabold text-plum-950">Kaedah bayaran</h2>
              <p className="mt-1.5">Bayaran secara manual melalui Touch ’n Go eWallet ke akaun merchant yang dipaparkan semasa checkout. Bayar jumlah <strong>tepat</strong> dan simpan resit anda.</p>
            </section>
            <section>
              <h2 className="font-display text-xl font-extrabold text-plum-950">Pengesahan & pelulusan</h2>
              <p className="mt-1.5">Setiap bayaran disemak manual oleh merchant sebelum muat turun diaktifkan (biasanya 1–2 jam waktu bekerja). Screenshot sahaja tidak mengaktifkan muat turun — merchant mesti sahkan transaksi sebenar dalam aplikasi TnG.</p>
            </section>
            <section>
              <h2 className="font-display text-xl font-extrabold text-plum-950">Tempoh pesanan</h2>
              <p className="mt-1.5">Pesanan perlu dibayar dalam masa 24 jam. Jika anda bayar selepas tempoh tamat, merchant boleh meluluskan pesanan sebagai “Bayaran Lewat Diterima” selepas semakan.</p>
            </section>
            <section>
              <h2 className="font-display text-xl font-extrabold text-plum-950">Refund</h2>
              <p className="mt-1.5">
                Kerana produk digital, refund diberikan mengikut budi bicara merchant dalam situasi berikut: fail rosak/tidak
                boleh dibuka, pembayaran berganda, atau produk tidak seperti diterangkan. Hubungi kami dalam masa 7 hari dengan
                No. Pesanan & resit. Selepas refund, akses muat turun ditarik balik.
              </p>
            </section>
            <section>
              <h2 className="font-display text-xl font-extrabold text-plum-950">Lisensi penggunaan</h2>
              <p className="mt-1.5">Anda boleh cetak fail untuk isi rumah atau kelas anda sendiri. Tidak dibenarkan: jualan semula, perkongsian awam, muat naik ke platform lain atau ubah suai kandungan.</p>
            </section>
          </div>
        )}
      </div>
    </div>
  );
}

# TESTING — Liputan & Keputusan

## Cara menjalankan

```bash
# dengan server berjalan di :8787 & demo setup selesai
npx wrangler d1 execute DB --local --command "DELETE FROM rate_limits"   # elak had kadar semasa ujian
node scripts/e2e-test.mjs
```

**Keputusan semasa penyerahan: 57 lulus / 0 gagal** (dijalankan terhadap Worker sebenar
dengan D1 + R2 tempatan wrangler).

## Liputan ujian (semuanya lulus)

- **Kedai**: `/api/store`, katalog 12 produk, semua produk demo ditanda
- **Checkout**: harga dikira pelayan (sen), format ID `FXK-XXXXXX`, idempotensi (replay
  pulangkan pesanan sama), pesanan berasingan untuk troli berbeza, nombor telefon
  tidak sah ditolak, produk tidak wujud ditolak
- **Akses pesanan**: token sah diterima, tiada/salah token → 401, `payBy`, mesej
  WhatsApp terpraisamat mengandungi ID & jumlah
- **Muat turun sebelum kelulusan** → 403
- **Auth admin**: tanpa sesi → 401, kata laluan salah → 401, log masuk OK, sesi cookie
- **Urus pesanan**: senarai + tapis status, butiran, sah bayaran → kelulusan, **rujukan
  bayaran unik** (duplikasi ditolak), kelulusan berganda ditolak, `confirm-payment`
  dua kali → 409
- **PDF delivery**: kedua-dua edisi 200 + `%PDF` magic + Content-Disposition; **Range
  206** dengan Content-Range & bait sepadan; resume (start>0) **tidak** guna kuota;
  kuota tidak cukup → 403; reset kuota → lulus semula; produk bukan milik pesanan → 404
- **Had kadar & tetapan**: kemas kini `downloadLimit` diterapkan pada pesanan baharu
- **Batal/Refund**: batal pesanan berbayar ditolak; refund direkod & akses ditarik balik (403)
- **Produk CRUD**: cipta, patch harga, **guard penerbitan** (PDF tidak lengkap → 400)
- **Laporan**: angka sebenar (kasar/refund), carian pelanggan
- **Notifikasi**: direkod walaupun Telegram tidak dikonfigurasi (kegagalan tidak menjatuhkan pesanan)
- **Cron**: `/cdn-cgi/local/scheduled` — pesanan luput → `expired`, notifikasi direkod, pembersihan berjalan
- **Penyelenggaraan**: toggle → checkout 503, flag kedai `maintenance: true`
- **Halaman statik SPA**: `/`, `/admin`, `/produk/:slug` → 200

## Diuji secara manual tambahan

- Muat naik fail admin (24 PDF demo) melalui endpoint `/api/admin/upload`
- Perjalanan penuh pelanggan: checkout → bayar → sah → lulus → muat turun kedua-dua edisi
- Semakan BM status & halaman bayaran (mobile-first markup)

## Belum diuji dengan kredensial sebenar (jujur)

1. **Telegram penghantaran sebenar** — tiada bot token. Kod, laluan kegagalan & rekod
   `notifications` diuji. Ujian sebenar: masukkan token → buat pesanan → semak chat.
2. **Turnstile siteverify sebenar** — kunci demo frontend + backend melangkau bila
   secret tiada. Ujian sebenar: set `TURNSTILE_SECRET_KEY` + sitekey produksi.
3. **R2/Cron produksi** — diuji melalui emulasi wrangler (persekitaran yang sama dengan
   runtime Workers, tetapi bukan infrastruktur live). Semak selepas deploy pertama.
4. **Kadar sebenar telefon / peranti fizikal** — markup mobile-first diuji melalui
   breakpoint Tailwind; tiada ujian peranti automatik dijalankan.

Tiada keputusan ujian direka-reka — semua baris di atas dilaksanakan terhadap pelayan berjalan.

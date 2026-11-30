# FalconX Kids Malaysia 🦅

**Buku aktiviti & modul matematik digital untuk murid Prasekolah hingga Tahun 6** — storefront e-dagang penuh dengan bayaran manual Touch ’n Go eWallet, penghantaran PDF selamat dan panel pentadbir merchant.

> ⚠️ **Fasa demonstrasi** — semua buku dalam katalog adalah **produk demo** (ditanda dengan jelas di kedai & admin) dengan fail PDF contoh dan kupon ujian. Gantikan dengan buku sebenar merchant sebelum jualan komersial bermula.

---

## Ciri-ciri

**Storefront (Bahasa Malaysia)**
- Halaman utama hero berilustrasi, koleksi tema bermaskot, beli ikut tahun persekolahan, perbandingan edisi, cara beli, FAQ & promo Back to School
- Katalog dengan carian, tapis tahun/tema/harga, susunan & label
- Halaman produk dengan galeri pratonton + lightbox, objektif pembelajaran, arahan cetak
- Troli berterusan (localStorage), checkout tetamu (nama + WhatsApp sahaja)
- Halaman bayaran TnG: jumlah tepat, QR, salin, buka pautan TnG, mesej WhatsApp terpraisamat, butang “Saya Sudah Membuat Bayaran”
- Halaman status pesanan peribadi (token 256-bit) dengan auto-refresh 12s & muat turun dua edisi
- Responsive penuh untuk telefon

**Backend (Cloudflare Workers)**
- Hono + D1 (SQL berparameter, nilai wang integer **sen**) + R2 peribadi
- Semakan harga di pelayan, idempotensi checkout, pengesahan Turnstile, had kadar
- Muat turun PDF melalui endpoint yang disahkan: status pesanan, entitlement, tempoh (30 hari), kuota (10/fail), sokongan **Range/206** (resume tidak membazirkan kuota), log muat turun
- Token akses pesanan disimpan sebagai **hash SHA-256**; sesi admin cookie `HttpOnly` + guard CSRF + PBKDF2
- Notifikasi Telegram (pesanan baharu, bayaran dihantar, diluluskan, tamat tempoh, isu, ralat) — kegagalan Telegram **tidak** menggagalkan pesanan
- Cron 15 minit: luput pesanan, semakan bayaran lapuk, pembersihan sesi/kadar
- Audit log, rujukan bayaran unik (eceh pengelakan penduplikasi kelulusan)

**Panel Merchant (`/admin`)**
- Dashboard jualan hari ini, pesanan menunggu/semakan, hasil, buku terlaris, notifikasi
- Urus pesanan: semak bukti, rekod rujukan/jumlah/masa transaksi, lulus, tolak, batal, refund, lanjut akses, pulihkan kuota, nota dalaman — mesra telefon
- Urus produk: cipta/sunting, muat naik cover, pratonton, **PDF Warna & PDF Jimat Dakwat**, terbitkan (dengan **guard PDF lengkap**), tanda demo
- Pelanggan, Laporan (harian/tema/tahun/terlaris + CSV selamat), Tetapan penuh (TnG, QR, WhatsApp, tempoh, banner, polisi, mod penyelenggaraan)

---

## Struktur

```
falconx-kids/
├── frontend/            # Vite + React + TS + Tailwind v4 + Framer Motion
│   ├── src/pages/       # Storefront (Home, Catalog, Checkout, Payment, OrderStatus…)
│   ├── src/admin/       # Panel merchant (sections/*)
│   └── public/img/      # Ilustrasi & maskot demo (dijana AI — lihat notis)
├── backend/
│   ├── src/index.ts     # Worker: API awam + admin + cron
│   ├── src/admin-auth.ts# PBKDF2 + sesi + CSRF guard
│   ├── src/telegram.ts  # Notifikasi Bot API (selamat-gagal)
│   ├── src/util.ts      # Wang sen, token, had kadar, audit, MYT
│   └── migrations/      # Skema D1
├── scripts/
│   ├── generate-demo-pdfs.mjs  # PDF demo sebenar (pdf-lib)
│   ├── seed-demo.sql / .mjs    # Data demo
│   ├── demo-upload.mjs         # Muat naik PDF demo + terbitkan (E2E)
│   ├── e2e-test.mjs            # 57 ujian hujung-ke-hujung
│   └── hash-password.mjs       # PBKDF2 untuk ADMIN_PASSWORD_HASH
└── wrangler.toml        # Konfigurasi Cloudflare (D1, R2, assets, cron)
```

## Mula Pantas (tempatan)

```bash
npm install
npm run db:migrate:local     # skema D1 (tempatan)
npm run seed:demo            # 12 produk demo + tetapan
npm run gen:pdfs             # jana PDF demo (demo-files/)
npm run build:web            # bina storefront
npm run dev:api              # http://localhost:8787  (Worker + assets)
node scripts/demo-upload.mjs # login admin, muat naik PDF, terbitkan
node scripts/e2e-test.mjs    # 57 ujian E2E (jika ada server berjalan)
```

Kredensial admin tempatan (dev sahaja): **falconx-admin / changeme** — tetapkan `ADMIN_USERNAME` & `ADMIN_PASSWORD_HASH` untuk produksi (lihat `docs/SETUP.md`).

> Ralat “Terlalu banyak permintaan” semasa ujian berulang? Had kadar checkout 6/10 minit adalah **fitur**. Kosongkan dengan:
> `npx wrangler d1 execute DB --local --command "DELETE FROM rate_limits"`

## Deploy ke Cloudflare

Lihat **`docs/SETUP.md`** (D1, R2, secrets, cron, Turnstile, Telegram) dan **`docs/DEPLOYMENT.md`** (langkah penerbangan pertama + kos free-tier). Panduan harian merchant: **`docs/PANDUAN-MERCHANT.md`** (BM). Liputan ujian: **`docs/TESTING.md`**.

## Integrasi luaran

| Integrasi | Status | Nota |
|---|---|---|
| Touch ’n Go eWallet | **Manual (diuji E2E)** | QR/pautan dikonfigurasi merchant; pengesahan manual di panel. Tiada gateway. |
| WhatsApp | **Diuji** | Mesej terpraisamat dibina oleh pelayan; resit dilampir manual oleh pelanggan. |
| Telegram | **Kod siap, tiada kredensial sebenar** | Kegagalan dicatat dalam `notifications`; pesanan kekal berjaya. |
| Turnstile | **Kunci demo frontend; backend melangkau bila secret tiada** | Aktifkan dengan `TURNSTILE_SECRET_KEY`. |

## Notis kandungan

Ilustrasi/maskot demo dijana AI untuk kegunaan demonstrasi — merchant mesti menggantikan dengan seni buku yang diluluskan sebelum pelancaran komersial. Teks produk demo ditulis untuk demo.

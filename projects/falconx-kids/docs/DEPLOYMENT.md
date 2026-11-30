# DEPLOYMENT — Langkah Penerbangan Pertama

Senario: merchant baru dengan **tiada kredensial sebenar** lagi. Aplikasi dibina supaya
kredensial yang tiada tidak menyekat pembangunan — nilai demo boleh dikonfigurasi
semua melalui Panel Admin.

## A. Tempatan → Demo penuh (sudah diuji dalam repo ini)

1. `npm install && npm run db:migrate:local && npm run seed:demo && npm run gen:pdfs`
2. `npm run build:web && npm run dev:api`
3. `node scripts/demo-upload.mjs` — ini adalah ujian E2E sebenar: log masuk admin,
   muat naik 24 PDF demo, terbitkan 12 produk.
4. `node scripts/e2e-test.mjs` — 57 semakan automatik (checkout → kelulusan → PDF).

## B. Cloudflare (free)

```bash
npx wrangler login
npx wrangler d1 create falconx-kids-db     # → kemas kini database_id dalam wrangler.toml
npx wrangler r2 bucket create falconx-files
npx wrangler d1 execute DB --remote --file=backend/migrations/0001_init.sql
npm run deploy
```

Kemudian secrets (lihat SETUP.md §4) dan konfigurasi kedai dalam `/admin → Tetapan`.

## C. Aliran operasi harian merchant

1. Pelanggan checkout → pesanan `FXK-XXXXXX` + halaman bayaran peribadi.
2. Pelanggan bayar TnG, hantar resit ke WhatsApp, tekan **“Saya Sudah Membuat Bayaran”**.
3. Merchant terima notifikasi Telegram → buka panel → **Pesanan**.
4. Sahkan transaksi sebenar dalam aplikasi TnG → rekod **rujukan** (unik) → **Sahkan & Lulus**.
5. Status pelanggan bertukar **Paid** secara automatik — butang muat turun aktif.

## D. Yang belum diuji dengan kredensial sebenar (dokumen jujuk)

| Item | Keadaan |
|---|---|
| Telegram dengan bot sebenar | Kod + laluan ralat diuji; **penghantaran sebenar belum diuji** (tiada token) |
| Turnstile siteverify dengan secret sebenar | Backend melangkau bila secret tiada; **siteverify sebenar belum diuji** |
| Domain tersuai + TLS | Tidak berkenaan dalam sandbox |
| Kelakuan R2 produksi | Diuji melalui emulasi R2 wrangler (persekitaran tempatan) |
| Cron di produksi | Logik diuji melalui `/cdn-cgi/local/scheduled`; jadual produksi perlu disemak selepas deploy |

## E. Rollback

`wrangler versions rollback` atau deploy semula commit git terakhir yang baik.
Skema D1 bersifat tambahan (`CREATE TABLE IF NOT EXISTS`) — migrasi lama selalu selamat dijalankan semula.

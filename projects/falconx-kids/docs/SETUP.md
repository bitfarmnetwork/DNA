# SETUP — Konfigurasi & Pemasangan

## 1. Prasyarat

- Node.js ≥ 18
- Akaun Cloudflare (free plan mencukupi untuk pelancaran)
- `npm install` di root `falconx-kids/`

## 2. Pembangunan Tempatan

```bash
npm install
npm run db:migrate:local   # skema D1 ke pangkalan data tempatan (.wrangler/state)
npm run seed:demo          # data demo (12 buku, tetapan, tema, kategori)
npm run gen:pdfs           # jana PDF demo ke demo-files/
npm run build:web          # bina frontend ke frontend/dist
npm run dev:api            # Worker + assets di http://localhost:8787
node scripts/demo-upload.mjs   # muat naik PDF demo + terbitkan semua produk
```

Salin `.dev.vars.example` → `.dev.vars` untuk secrets tempatan. **Lalai dev**: admin
`falconx-admin` / `changeme` (hanya apabila `ADMIN_PASSWORD_HASH` tidak ditetapkan).

## 3. Cloudflare — Sumber Diperlukan

```bash
npx wrangler login

# D1
npx wrangler d1 create falconx-kids-db
# → salin database_id ke wrangler.toml ([[d1_databases]])

# R2
npx wrangler r2 bucket create falconx-files

# Skema ke D1 produksi
npx wrangler d1 execute DB --remote --file=backend/migrations/0001_init.sql

# (Pilihan) seed demo ke produksi
npx wrangler d1 execute DB --remote --file=scripts/seed-demo.sql
```

## 4. Secrets (WAJIB sebelum produksi)

```bash
npx wrangler secret put ADMIN_USERNAME        # nama pengguna admin
node scripts/hash-password.mjs <kata-laluan>  # → salin output
npx wrangler secret put ADMIN_PASSWORD_HASH   # tampal hash pbkdf2$...

# Pilihan
npx wrangler secret put TELEGRAM_BOT_TOKEN    # dari @BotFather
npx wrangler secret put TELEGRAM_CHAT_ID      # chat id merchant
npx wrangler secret put TURNSTILE_SECRET_KEY  # dari dashboard Cloudflare Turnstile
```

Jangan sesekali commit secrets. `.dev.vars` diabaikan oleh git.

## 5. Turnstile

1. Cloudflare Dashboard → Turnstile → Add site → masukkan domain produksi.
2. Ganti kunci demo `0x4AAAAAAADnPIDROzhrhOdI` di `frontend/src/components/Turnstile.tsx`
   dengan **sitekey** produksi, kemudian `npm run build:web`.
3. Simpan **secret key** sebagai `TURNSTILE_SECRET_KEY` (langkah 4).

> Bila `TURNSTILE_SECRET_KEY` tidak ditetapkan, backend melangkau pengesahan (mod demo).

## 6. Telegram

1. Cipta bot dengan **@BotFather** → dapatkan token.
2. Dapatkan `chat_id` (contohnya mesej bot anda sendiri, kemudian
   `https://api.telegram.org/bot<TOKEN>/getUpdates`).
3. Simpan kedua-duanya sebagai secrets. Uji dengan membuat pesanan demo.

## 7. Deploy

```bash
npm run deploy   # bina frontend + wrangler deploy (assets + worker + cron)
```

Pada deploy pertama, Wrangler akan bertanya untuk mencipta cron trigger `*/15 * * * *`.
URL free `*.workers.dev` aktif serta-merta; domain tersuai boleh ditambah kemudian.

### Senarai semak selepas deploy

- [ ] `/admin` boleh log masuk dengan kredensial produksi
- [ ] Tetapan → muat naik **QR merchant sebenar**, nama akaun TnG, nombor WhatsApp
- [ ] Buku sebenar dimuat naik (cover, pratonton, 2 PDF) & diterbitkan
- [ ] Buat satu pesanan ujian hujung-ke-hujung & luluskan
- [ ] Telegram menerima notifikasi
- [ ] Turnstile aktif (widget muncul di checkout)

## 8. Operasi & Penyenggaraan

- **Cron** `*/15 * * * *`: luput pesanan bayar, tandakan semakan lapuk (>24h), bersihkan sesi/kadar.
- **Backup D1** (dari mesin merchant, data peribadi kekal di tempatan merchant):
  ```bash
  npx wrangler d1 export falconx-kids-db --remote --output=backup-$(date +%F).sql
  ```
  Simpan fail SQL di tempat selamat; ia mengandungi data pelanggan — JANGAN kongsi.
- **Pulihara**: `npx wrangler d1 execute falconx-kids-db --remote --file=backup.sql` (ke D1 baharu).
- R2 PDF boleh disalin dengan `wrangler r2 object get` jika perlu.

## 9. Had Free-Tier (semak semula sebelum pelancaran)

| Servis | Free tier | Anggaran penggunaan kedai kecil |
|---|---|---|
| Workers | 100k req/hari | cukup untuk permulaan |
| D1 | 5 GB + 5 juta baris dibaca/hari | jauh lebih besar daripada keperluan |
| R2 | 10 GB storan + Class A/B operasi | PDF ~1–5 MB setiap fail |
| Turnstile / Telegram | percuma | — |

Jalankan nombor semasa dengan halaman harga Cloudflare sebelum melancarkan promosi besar.

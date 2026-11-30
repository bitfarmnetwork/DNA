# Panduan Merchant — FalconX Kids Malaysia

Selamat datang! Panduan ringkas ini menunjukkan cara mengurus kedai anda sepenuhnya
daripada telefon.

## 1. Log Masuk Panel

Buka **`/admin`** di pelayar (contohnya `https://kedai-anda.workers.dev/admin`).
Masukkan nama pengguna & kata laluan admin. Sesi bertahan 12 jam.

## 2. Tetapan Kedai (lakukan sekali sebelum jualan)

Panel → **Tetapan**:

- **Nombor WhatsApp** — format `60123456789` (tanpa `+`). Pelanggan akan tekan butang
  WhatsApp di halaman bayaran & hantar resit ke nombor ini.
- **Nama akaun TnG** — dipaparkan di halaman bayaran. Contoh: `FalconX Kids Enterprise`.
- **QR merchant** — muat naik imej QR Touch ’n Go eWallet merchant anda (PNG/JPG).
- **Pautan pembayaran TnG** — jika ada pautan rasmi dari TnG, isikan; butang
  “Buka Touch ’n Go” akan muncul untuk pelanggan. Kosongkan jika tiada.
- **Peraturan** — tamat tempoh bayaran (24 jam), akses muat turun (30 hari),
  had muat turun (10 kali / fail). Boleh diubah bila-bila masa.
- **Banner promosi & polisi** — baris pertama dipaparkan di laman utama; polisi privasi
  & bayaran boleh ditulis sendiri (kosong = polisi contoh).
- **Mod Penyelenggaraan** — matikan checkout sementara (contohnya ketika tukar stok buku).

Jangan lupa tekan **Simpan Tetapan**.

## 3. Tambah Buku

Panel → **Produk** → **Tambah Buku**:

1. Isi tajuk, subtajuk, penerangan (BM dan/atau EN), umur, tahun, tema, harga, muka surat.
2. Muat naik **cover**, **halaman pratonton** (boleh banyak), **PDF Edisi Warna Penuh**
   dan **PDF Edisi Jimat Dakwat**.
3. Tekan **Simpan Produk**. Produk baharu TIDAK diterbitkan lagi.
4. Buka senarai produk → **Terbitkan**. Sistem hanya benarkan terbitan jika kedua-dua
   PDF sedia (guard keselamatan).

Tanda **“Produk demo”** pada buku contoh — padam tanda ini untuk buku sebenar anda.
Produk demo sentiasa berlabel jelas di kedai supaya tidak terjual secara tersilap.

## 4. Urus Pesanan (aliran harian)

Panel → **Pesanan** → pilih pesanan:

1. **Semak bukti** — pelanggan hantar resit via WhatsApp. Sahkan transaksi sebenar
   dalam aplikasi Touch ’n Go (nama, jumlah, masa).
2. Isi **Rujukan transaksi TnG** (wajib unik — sistem tolak rujukan yang sama untuk
   pesanan lain), jumlah disahkan & masa transaksi.
3. Tekan **Sahkan & Lulus → Paid**. Status pelanggan berubah serta-merta — butang
   muat turun aktif di halaman status pesanan mereka.

Tindakan lain:

- **Tolak Bukti** — resit tidak sah; pesanan kembali “Menunggu Bayaran”.
- **Batal Pesanan** / **Rekod Refund** — refund menarik balik akses muat turun serta-merta.
- **Lanjut Tempoh** / **Pulihkan Kuota** — untuk pelanggan yang lepas akses atau gagal
  muat turun. Sentiasa sahkan identiti pelanggan dahulu.
- **Nota dalaman** — rekod untuk rujukan anda sendiri.

## 5. Status Pesanan (apa yang pelanggan nampak)

| Status | Maksud |
|---|---|
| Menunggu Bayaran | Pelanggan belum bayar / belum tekan butang |
| Bayaran Dihantar | Pelanggan tekan “Saya Sudah Membuat Bayaran” — perlu semakan anda |
| Dalam Semakan | Anda sedang semak (automatik selepas 24 jam atau tangan anda) |
| Bayaran Berjaya | Diluluskan — muat turun aktif |
| Bayaran Lewat Diterima | Diluluskan selepas tamat tempoh 24 jam |
| Tamat Tempoh / Dibatalkan / Dipulangkan | Tiada akses muat turun |

## 6. Laporan

Panel → **Laporan**: hasil kasar/bersih, refund, bilangan pesanan, nilai purata,
pelanggan baharu/berulang, muat turun, jualan ikut tema & tahun, buku terlaris —
semuanya daripada rekod sebenar. Butang **CSV** untuk eksport (buka dalam Excel).

Nota: jualan **produk demo** bukan angka perniagaan sebenar.

## 7. Keselamatan Asas

- Jangan kongsi kata laluan admin; gunakan kata laluan kuat (simpan hash melalui
  `scripts/hash-password.mjs`).
- Pautan status pesanan pelanggan adalah **peribadi** — jangan siarkan.
- Rujukan TnG unik menghalang kelulusan berganda — sentiasa isi rujukan sebenar.
- Screenshot pelanggan **bukan** bukti automatik: lulus HANYA selepas anda semak
  transaksi dalam aplikasi TnG.

## 8. Bila Berlaku Masalah

- Pelanggan kata sudah bayar tetapi tiada dalam TnG → minta resit, semak sekali lagi;
  gunakan **Nota dalaman** untuk rekod.
- Telegram tidak berbunyi? Semak bahagian Notifikasi di Dashboard — kegagalan
  dihantar direkodkan di sana.
- Fail pelanggan tamat tempoh → **Lanjut Tempoh** selepas semakan.

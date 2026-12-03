# Panduan Operasi Penjual (Bahasa Malaysia) — FalconX Commerce

Panduan ini ditulis khusus untuk pemilik kedai menguruskan pesanan, bayaran Touch 'n Go (TNG) Merchant, fail buku PDF, dan laporan jualan terus daripada **telefon pintar**.

---

## 1. Aliran Semakan Bayaran Harian (Sangat Penting!)

Semua bayaran Touch 'n Go disahkan secara manual oleh anda. **Tangkapan skrin WhatsApp pelanggan sahaja BUKAN bukti muktamad.**

1. Apabila pelanggan menghantar resit melalui WhatsApp (`+60174846608`) atau menekan *"Saya Dah Hantar Bukti"*, status pesanan bertukar kepada **`proof_submitted`** (dan notifikasi Telegram dihantar jika diaktifkan).
2. **Buka aplikasi rasmi Touch 'n Go Merchant / penyata bank anda** dan pastikan wang Ringgit Malaysia yang tepat benar-benar telah masuk.
3. Buka **`/admin`** di telefon anda -> tab **Pesanan** -> tekan **Periksa & Sahkan** pada pesanan tersebut.
4. Masukkan **ID / Nombor Rujukan Transaksi TNG sebenar** ke dalam ruangan *Rujukan Transaksi TNG Sebenar*.
   - Sistem akan menyekat secara automatik jika nombor rujukan TNG yang sama cuba digunakan dua kali pada pesanan berbeza.
5. Tekan **Sahkan Bayaran Diterima (Unlock PDF)**.
   - Kedua-dua edisi buku (**Edisi Warna Penuh** + **Edisi Jimat Dakwat**) serta sebarang PDF bonus akan dibuka serta-merta untuk tempoh **30 hari** (10 sesi muat turun setiap fail).
6. Tekan **Buka WhatsApp Pelanggan** untuk memaklumkan pelanggan bahawa fail PDF mereka sudah sedia dimuat turun, kemudian tekan **Tanda Pelanggan Dimaklumkan**.

---

## 2. Situasi Khas Pesanan & Khidmat Pelanggan

- **Pelanggan Kehilangan Pautan Pesanan**:
  - Buka pesanan dalam `/admin` -> tekan **Jana Semula Pautan Peribadi**.
  - Pautan lama akan terbatal serta-merta demi keselamatan. Tekan butang hijau **Hantar Pautan Baharu ke WhatsApp Pelanggan**.
- **Pelanggan Habis Had Muat Turun (10 Sesi)**:
  - Buka pesanan -> tekan **Reset Had Muat Turun**.
- **Pelanggan Minta Lanjutan Masa Selepas 30 Hari**:
  - Buka pesanan -> masukkan bilangan hari (contoh: `30`) -> tekan **+ Hari Akses**.
- **Pelanggan Membayar Selepas Pesanan Tamat Tempoh (`paid_after_expiry`)**:
  - Sistem TIDAK memadamkan pesanan tamat tempoh. Jika bayaran sebenar diterima dalam TNG Merchant, buka pesanan tersebut, masukkan rujukan TNG sebenar, dan tekan **Sahkan Bayaran Diterima (Unlock PDF)**.
- **Bayaran Balik (Refund Manual)**:
  - Pulangkan wang secara manual melalui TNG/bank anda terlebih dahulu.
  - Dalam panel pesanan `/admin`, isi jumlah RM, sebab, dan nombor rujukan pemulangan -> tekan **Rekod Bayaran Balik**. Muat turun PDF pesanan tersebut akan ditutup serta-merta dan laporan hasil bersih akan dikemas kini.

---

## 3. Menambah Buku Baharu & Muat Naik PDF Dari Telefon (Tanpa Ubah Kod)

Setiap buku di FalconX Commerce wajib menyertakan **2 edisi PDF**:
1. **Edisi Warna Penuh** (`full_color`)
2. **Edisi Jimat Dakwat** (`low_ink`)

Langkah-langkah:
1. Pergi ke `/admin` -> tab **Produk & PDF** -> tekan **+ Tambah Buku Baharu**.
2. Isi tajuk BM/EN, harga dalam **sen** (contoh: `1900` = `RM19.00`), julat umur, tema, dan penerangan -> tekan **Simpan Maklumat Produk** (buku disimpan sebagai **Draf**).
3. Muat naik **PDF Edisi Warna Penuh**, **PDF Edisi Jimat Dakwat**, gambar kulit buku, dan PDF bonus (pilihan).
   - Fail di bawah 18 MB dimuat naik secara terus; fail PDF besar sehingga 100 MB dipecahkan secara automatik kepada bahagian 5 MB (Multipart R2).
   - Jika anda memuat naik fail terus dalam papan pemuka Cloudflare R2 di bawah `products/<slug>/v1/...`, anda boleh mendaftarkan kuncinya dalam ruangan *Daftar Kunci Objek R2 Sedia Ada*.
4. Setelah kedua-dua edisi wajib aktif, tekan **Terbitkan** supaya buku muncul di halaman kedai.
5. Gunakan anak panah `↑` dan `↓` untuk menyusun kedudukan buku di katalog.

---

## 4. Laporan Jualan D1 & Eksport CSV

- Pergi ke tab **Laporan D1 & CSV**, pilih tarikh mula dan tamat (mengikut waktu Malaysia `Asia/Kuala_Lumpur`).
- Hanya pesanan yang disahkan dibayar dikira sebagai **Jualan Kasar**; pesanan belum bayar tidak pernah mencemarkan angka hasil.
- Tekan butang **CSV orders / sales / products / customers / refunds** untuk memuat turun fail hamparan yang selamat dibuka dalam Excel atau Google Sheets secara luar talian.

---

## 5. Akses Terus Pangkalan Data D1 Pemilik & Semakan Integriti

Anda mempunyai hak milik penuh ke atas pangkalan data Cloudflare D1. Jika anda menyunting rekod secara terus melalui konsol SQL D1:
- Elakkan menukar `price_sen` dalam `order_items` lama atau memadam rekod `orders` yang mempunyai bayaran.
- Selepas membuat suntingan SQL manual, buka `/admin` -> **Tetapan & Sandaran** -> tekan **Jalankan Semakan Integriti Sekarang** untuk memastikan tiada pesanan berstatus `paid` yang kehilangan tarikh akses atau fail PDF R2.

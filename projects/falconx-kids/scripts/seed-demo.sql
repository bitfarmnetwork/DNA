-- FalconX Kids — demonstration seed data (safe to re-run).
-- Demo products are clearly marked demo=1 and are NOT for commercial sale until
-- the merchant replaces them with approved books.

INSERT OR IGNORE INTO store_settings (key, value, updated_at) VALUES
  ('storeName', 'FalconX Kids Malaysia', strftime('%s','now') * 1000),
  ('whatsapp', '60123456789', strftime('%s','now') * 1000),
  ('tngName', 'FalconX Kids Demo (TnG Merchant)', strftime('%s','now') * 1000),
  ('tngLink', '', strftime('%s','now') * 1000),
  ('tngQr', '', strftime('%s','now') * 1000),
  ('orderExpiryHours', '24', strftime('%s','now') * 1000),
  ('downloadDays', '30', strftime('%s','now') * 1000),
  ('downloadLimit', '10', strftime('%s','now') * 1000),
  ('banners', '["Persediaan awal untuk sekolah baru!","Kupon: FALCON10"]', strftime('%s','now') * 1000),
  ('maintenance', 'false', strftime('%s','now') * 1000),
  ('policyPrivacy', '', strftime('%s','now') * 1000),
  ('policyPayment', '', strftime('%s','now') * 1000);

INSERT OR IGNORE INTO themes (name, blurb, color, sort) VALUES
  ('Kawaii Adventure', 'Dunia pastel Kiko si Kucing — nombor & wang.', 'pink', 10),
  ('Little Genius: Mission to Mars', 'Misi angkasa — darab & bahagi.', 'purple', 20),
  ('Honeybee Explorer Academy', 'Sarang madu — pecahan & geometri.', 'yellow', 30),
  ('Kembara Rimba', 'Hutan tropika — perpuluhan & ukuran.', 'green', 40),
  ('Ekspedisi Sungai', 'Sungai — volum & isipadu.', 'blue', 50),
  ('Akademi Matematik', 'Modul teras KSSM Semakan.', 'orange', 60);

INSERT OR IGNORE INTO categories (key, kind, label, label_en, sort) VALUES
  ('prasekolah','year','Prasekolah','Preschool',1),
  ('tahun-1','year','Tahun 1','Year 1',2),
  ('tahun-2','year','Tahun 2','Year 2',3),
  ('tahun-3','year','Tahun 3','Year 3',4),
  ('tahun-4','year','Tahun 4','Year 4',5),
  ('tahun-5','year','Tahun 5','Year 5',6),
  ('tahun-6','year','Tahun 6','Year 6',7),
  ('nombor','subject','Nombor & Operasi','Numbers & Operations',1),
  ('pecahan','subject','Pecahan, Perpuluhan & Peratus','Fractions & Decimals',2),
  ('geometri','subject','Geometri & Ukuran','Geometry & Measurement',3);

INSERT OR REPLACE INTO products
  (slug, title, subtitle, description, age, year, theme, color, featured, published, demo, pages, price_sen, compare_price_sen, sort, created_at, updated_at) VALUES
  ('nombor-saya-prasekolah','Nombor Saya 1–20','Kenali & kira nombor bersama Kiko si Kucing',
   'Modul permulaan untuk murid Prasekolah. Kenali nombor 1–20, kira objek, padan kuantiti & tulis nombor dengan bantuan ilustrasi comel.

Termasuk: penjelasan konsep, contoh berilustrasi, latihan interaktif, permainan kira & panduan ibu bapa.

--- EN ---
A gentle first numbers workbook for preschoolers: counting 1–20, matching quantities and number tracing with adorable illustrations. Includes parent guidance pages.',
   '4-6 tahun','Prasekolah','Kawaii Adventure','pink',1,0,1,24,690,NULL,24,strftime('%s','now')*1000,strftime('%s','now')*1000),
  ('tambah-ceria-tahun1','Tambah Ceria: Asas Tambah','Kuasai tambah 1–20 dengan aktiviti harian',
   'Modul tambah untuk Tahun 1 mengikut skill KSSM Semakan. Bermula dengan konsep "tambah lagi", strategi jari & garis nombor, diakhiri latihan pantas harian.

Termasuk: contoh langkah demi langkah, latihan berperingkat, aktiviti gunting-tampal & jawapan.

--- EN ---
A cheerful Year 1 addition module: number bonds, number lines and daily quick drills, fully illustrated with worked examples and answer keys.',
   '6-7 tahun','Tahun 1','Akademi Matematik','orange',0,0,1,28,790,NULL,23,strftime('%s','now')*1000,strftime('%s','now')*1000),
  ('geometri-bentuk-tahun1','Geometri: Dunia Bentuk','Cari bentuk di sekeliling anda!',
   'Kenal segi tiga, segi empat, bulatan & lebih. Aktiviti cari-bentuk, corak & tangram ringkas untuk Tahun 1.

Termasuk: kad bentuk boleh potong, latihan corak & projek tangan.

--- EN ---
A playful Year 1 shapes workbook: identify, sort and pattern with 2D shapes, includes cut-out cards and hands-on activities.',
   '6-7 tahun','Tahun 1','Honeybee Explorer Academy','yellow',0,0,1,26,790,NULL,22,strftime('%s','now')*1000,strftime('%s','now')*1000),
  ('wang-kedai-runcit-tahun2','Wang di Kedai Runcit','Belajar wang RM & sen sambil shopping',
   'Modul wang untuk Tahun 2: nilai wang, tambah & tolak wang, membuat bayaran & kira baki — semua dalam suasana kedai runcit Malaysia.

Termasuk: drama peranan kedai, resit contoh & latihan kira baki.

--- EN ---
Year 2 money module using Malaysian ringgit & sen: prices, adding money, paying and calculating change with shop-keeper role play.',
   '7-8 tahun','Tahun 2','Kawaii Adventure','pink',0,0,1,24,690,NULL,21,strftime('%s','now')*1000,strftime('%s','now')*1000),
  ('latih-tubi-darab-tahun3','Latih Tubi Darab 1–10','Kuasai sifir dengan misi angkasa!',
   'Latih tubi darab penuh ×1 hingga ×10 dengan strategi skip-counting, mistar darab & ujian masa. Sesuai untuk Tahun 3.

Termasuk: jadual darab berilustrasi, latihan beransur, ujian masa mingguan & laporan kemajuan.

--- EN ---
Complete Year 3 times-tables bootcamp (×1–×10): skip-counting strategies, weekly timed tests and progress trackers.',
   '8-9 tahun','Tahun 3','Little Genius: Mission to Mars','purple',1,0,1,36,990,NULL,30,strftime('%s','now')*1000,strftime('%s','now')*1000),
  ('pecahan-madu-tahun3','Pecahan di Sarang Madu','Pecahan serata & tak serata, cara Beep',
   'Konsep pecahan melalui sarang madu: serata, tak serata, pecahan sama nilai & perbandingan — untuk Tahun 3.

Termasuk: aktiviti lipat kertas, latihan berperingkat & jawapan.

--- EN ---
Year 3 fractions workbook: unit fractions, equivalent fractions and comparisons taught through honeycomb folding activities.',
   '8-9 tahun','Tahun 3','Honeybee Explorer Academy','yellow',0,0,1,30,890,NULL,20,strftime('%s','now')*1000,strftime('%s','now')*1000),
  ('bahagi-angkasa-tahun4','Bahagi Angkasa','Bahagi dengan baki, gaya astronaut',
   'Modul bahagi untuk Tahun 4: hubungan darab-bahagi, bahagi 2-digit, baki & masalah kata.

Termasuk: rajah langkah, latihan bermula mudah → mencabar & jawapan penuh.

--- EN ---
Year 4 division module: fact families, 2-digit division, remainders and word problems with step-by-step diagrams.',
   '9-10 tahun','Tahun 4','Little Genius: Mission to Mars','purple',0,0,1,32,990,NULL,19,strftime('%s','now')*1000,strftime('%s','now')*1000),
  ('masalah-harian-tahun4','Masalah Matematik Harian','15 minit sehari, otak cemerlang',
   'Koleksi masalah kata harian untuk Tahun 4: tambah, tolak, darab, bahagi, masa & wang — 5 soalan sehari sepanjang 4 minggu.

Termasuk: strategi "faham, rancang, jalan, semak" & jawapan.

--- EN ---
A Year 4 daily word-problem journal: 5 questions a day for 4 weeks covering all operations, time and money, with a 4-step strategy guide.',
   '9-10 tahun','Tahun 4','Akademi Matematik','orange',0,0,1,34,990,NULL,18,strftime('%s','now')*1000,strftime('%s','now')*1000),
  ('perpuluhan-rimba-tahun5','Perpuluhan di Rimba','Perpuluhan, tempat nilai & operasi',
   'Modul perpuluhan Tahun 5: tempat nilai perpuluhan, tambah/tolak/darab perpuluhan & penukaran pecahan→perpuluhan.

Termasuk: rajah tempat nilai, latihan berperingkat & jawapan.

--- EN ---
Year 5 decimals module: place value, all four operations with decimals and fraction-decimal conversion.',
   '10-11 tahun','Tahun 5','Kembara Rimba','green',0,0,1,30,990,NULL,17,strftime('%s','now')*1000,strftime('%s','now')*1000),
  ('volum-ekspedisi-tahun5','Volum Ekspedisi Sungai','Isipadu cecair & volum kuboid',
   'Modul volum Tahun 5: unit isipadu (ml & l), volum kuboid & kubus, masalah kata eksperimen.

Termasuk: aktiviti ukur di rumah, rajah isometrik & jawapan.

--- EN ---
Year 5 volume module: millilitres & litres, volume of cuboids and cubes, and hands-on measuring activities.',
   '10-11 tahun','Tahun 5','Ekspedisi Sungai','blue',0,0,1,26,890,NULL,16,strftime('%s','now')*1000,strftime('%s','now')*1000),
  ('graf-nombor-tahun6','Graf & Data','Baca & bina graf — jadi penganalisis data',
   'Modul graf untuk Tahun 6: carta pai, graf garis, purata & kadar — dengan data sebenar tentang Malaysia!

Termasuk: aktiviti kaji selidik keluarga, latihan graf & jawapan.

--- EN ---
Year 6 data module: pie charts, line graphs, averages and rates using real Malaysia-flavoured datasets.',
   '11-12 tahun','Tahun 6','Akademi Matematik','orange',1,0,1,32,990,1590,15,strftime('%s','now')*1000,strftime('%s','now')*1000),
  ('persediaan-menengah-tahun6','Persediaan Sekolah Menengah','Pakej ulang kaji komprehensif Tahun 6',
   'Ulang kaji menyeluruh untuk pelajar Tahun 6 bersedia ke sekolah menengah: nombor bulat, pecahan, peratus, geometri, statistik & masalah HOTS.

Termasuk: 4 set ujian cubaan, senarai semak skill & jawapan terperinci.

--- EN ---
A comprehensive Year 6 revision pack preparing students for secondary school: mixed operations, fractions, percentages, geometry, statistics and HOTS problems with 4 practice sets.',
   '11-12 tahun','Tahun 6','Akademi Matematik','orange',1,0,1,40,1290,1590,14,strftime('%s','now')*1000,strftime('%s','now')*1000);

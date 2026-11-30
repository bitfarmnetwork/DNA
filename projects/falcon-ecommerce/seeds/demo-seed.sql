-- ============================================================================
-- FalconX Commerce — Development & Pilot Verification Seed (seeds/demo-seed.sql)
-- Clearly labels demo product so it is NEVER misrepresented as a live commercial book.
-- Planned catalog items (Section 12) are seeded as UNPUBLISHED drafts (`published = 0`).
-- ============================================================================

INSERT OR IGNORE INTO products (
  id, slug, title_bm, title_en, description_bm, description_en,
  age_min, age_max, theme, price_sen, compare_at_price_sen,
  cover_image_key, preview_image_keys, learning_objectives,
  published, is_demo, sort_order, created_at, updated_at
) VALUES
(
  'prod_demo_mars',
  'mission-mars-demo',
  '[DEMO] Mission Mars: Kembara Sains & Logik Kapten Falko',
  '[DEMO] Mission Mars: Captain Falko Science & Logic Expedition',
  'PRODUK DEMO UJIAN SISTEM (Bukan untuk jualan awam). Buku aktiviti cetak sendiri untuk diteroka bersama ibu bapa dan anak di meja makan — lengkap dengan Edisi Warna Penuh dan Edisi Jimat Dakwat.',
  'SYSTEM TEST DEMO PRODUCT (Not for public commercial sale). Hands-on printable activity workbook for parents and children — includes both the Full Color Edition and the Low Ink Home-Printing Edition.',
  6, 10, 'stem', 1500, 2900,
  'builtin:cover-mars',
  '["builtin:preview-mars-color-1","builtin:preview-mars-color-2","builtin:preview-mars-lowink-1","builtin:preview-mars-lowink-2"]',
  '{"bm":["Menyelesaikan teka-teki laluan rover dan urutan logik mudah","Membandingkan ukuran, berat dan jadual bekalan angkasawan","Aktiviti gunting-dan-susun bersama panduan jawapan ibu bapa"],"en":["Solve rover path puzzles and step-by-step logic sequences","Compare measurements, weights and astronaut supply tables","Hands-on cut-and-arrange activities with full parent answer guide"]}',
  1, 1, 1,
  '2026-11-30T00:00:00.000Z', '2026-11-30T00:00:00.000Z'
),
(
  'prod_plan_hari_pertama',
  'misi-hari-pertama',
  'Misi Hari Pertama',
  'First Day Mission',
  'Aktiviti persediaan rutin sekolah, emosi dan kemahiran kendiri untuk kanak-kanak prasekolah dan Tahun 1 (Draf katalog — menunggu fail PDF pemilik).',
  'School-routine readiness, social situations and self-help activity sheets for ages 5–7 (Catalog draft — awaiting owner PDF assets).',
  5, 7, 'school-readiness', 1900, 3500,
  'builtin:cover-first-day',
  '[]',
  '{"bm":["Mengenal jadual pagi dan barang keperluan beg sekolah","Aktiviti suai kenal kawan baharu dan komunikasi sopan"],"en":["Practice morning routines and schoolbag packing","Friendly introductions and classroom communication activities"]}',
  0, 0, 10,
  '2026-11-30T00:00:00.000Z', '2026-11-30T00:00:00.000Z'
),
(
  'prod_plan_boss_kantin',
  'boss-kantin-duit-saku',
  'Boss Kantin & Duit Saku',
  'Canteen Boss & Pocket Money',
  'Aktiviti literasi wang Ringgit Malaysia, kira baki kantin dan beza keperluan lawan kemahuan (Draf katalog — menunggu fail PDF pemilik).',
  'Hands-on Malaysian Ringgit counting, canteen change math and needs-vs-wants activities (Catalog draft — awaiting owner PDF assets).',
  7, 9, 'financial-literacy', 2200, 3900,
  'builtin:cover-canteen',
  '[]',
  '{"bm":["Mengira gabungan syiling sen dan wang kertas Ringgit Malaysia","Merancang bajet duit belanja mingguan dengan jadual mudah"],"en":["Count Malaysian sen coins and Ringgit notes accurately","Plan weekly pocket-money budgets with printable trackers"]}',
  0, 0, 20,
  '2026-11-30T00:00:00.000Z', '2026-11-30T00:00:00.000Z'
),
(
  'prod_plan_arkitek_kelas',
  'arkitek-kelas-sekolah',
  'Arkitek Kelas & Sekolah',
  'Classroom & School Architect',
  'Cabaran ukuran ruang, pelan lantai grid, skala dan reka bentuk sudut bacaan sekolah (Draf katalog — menunggu fail PDF pemilik).',
  'Grid floor-plan geometry, perimeter, area and classroom layout challenges (Catalog draft — awaiting owner PDF assets).',
  9, 11, 'architecture-math', 2400, 4200,
  'builtin:cover-architect',
  '[]',
  '{"bm":["Melukis pelan lantai mengikut grid dan skala mudah","Mengira perimeter dan luas susun atur meja bilik darjah"],"en":["Draw scaled grid floor plans","Calculate perimeter and area for real classroom layouts"]}',
  0, 0, 30,
  '2026-11-30T00:00:00.000Z', '2026-11-30T00:00:00.000Z'
),
(
  'prod_plan_matematik_ai',
  'matematik-dunia-sebenar-ai',
  'Matematik Dunia Sebenar & AI',
  'Real-World Mathematics & AI Logic',
  'Penerokaan corak data, pokok keputusan dan matematik harian tanpa skrin untuk Tahun 5–6 (Draf katalog — menunggu fail PDF pemilik).',
  'Unplugged decision trees, pattern classification and applied everyday mathematics for ages 11–12 (Catalog draft — awaiting owner PDF assets).',
  11, 12, 'stem', 2600, 4500,
  'builtin:cover-ai-math',
  '[]',
  '{"bm":["Membina pokok keputusan dan jadual kebarangkalian asas di atas kertas","Menganalisis graf jadual perjalanan dan perbandingan harga sebenar"],"en":["Build paper decision trees and introductory probability tables","Analyze travel timetables and unit-price comparisons"]}',
  0, 0, 40,
  '2026-11-30T00:00:00.000Z', '2026-11-30T00:00:00.000Z'
),
(
  'prod_plan_pemanas_minda',
  '7-hari-pemanas-minda',
  '7-Hari Pemanas Minda (2 Tahap Kesukaran)',
  '7-Day Mind Warm-Ups (Two Difficulty Levels)',
  'Set cabaran logik 15 minit sehari dalam dua tahap kesukaran untuk adik-beradik belajar serentak (Draf katalog — menunggu fail PDF pemilik).',
  'Seven daily logic and pattern warm-ups in two difficulty tiers so siblings can work side by side (Catalog draft — awaiting owner PDF assets).',
  6, 12, 'logic-puzzles', 1800, 3200,
  'builtin:cover-mind-warmup',
  '[]',
  '{"bm":["Dua tahap kesukaran (Asas & Cabaran) untuk setiap hari","Jawapan lengkap dan tip bimbingan ibu bapa disertakan"],"en":["Two difficulty tiers (Foundation & Challenge) for each day","Complete answer keys and parent coaching prompts included"]}',
  0, 0, 50,
  '2026-11-30T00:00:00.000Z', '2026-11-30T00:00:00.000Z'
);

-- Seed Demo Product Assets (matched by deterministic valid PDF binaries seeded into R2 on local/bootstrap init)
INSERT OR IGNORE INTO product_assets (
  id, product_id, edition, label, r2_key, version, checksum, size_bytes, active, created_at
) VALUES
(
  'asset_demo_mars_color_v1',
  'prod_demo_mars',
  'full_color',
  'Edisi Warna Penuh / Full Color Edition (v1)',
  'products/mission-mars-demo/v1/full-color.pdf',
  1,
  'DEMO_SEED_CHECKSUM_UPDATED_AT_INIT',
  1024,
  1,
  '2026-11-30T00:00:00.000Z'
),
(
  'asset_demo_mars_lowink_v1',
  'prod_demo_mars',
  'low_ink',
  'Edisi Jimat Dakwat / Low Ink Edition (v1)',
  'products/mission-mars-demo/v1/low-ink.pdf',
  1,
  'DEMO_SEED_CHECKSUM_UPDATED_AT_INIT',
  1024,
  1,
  '2026-11-30T00:00:00.000Z'
),
(
  'asset_demo_mars_bonus_v1',
  'prod_demo_mars',
  'bonus',
  'Bonus: Panduan Ibu Bapa & Skema Jawapan (v1)',
  'products/mission-mars-demo/v1/bonus-parent-guide.pdf',
  1,
  'DEMO_SEED_CHECKSUM_UPDATED_AT_INIT',
  1024,
  1,
  '2026-11-30T00:00:00.000Z'
);

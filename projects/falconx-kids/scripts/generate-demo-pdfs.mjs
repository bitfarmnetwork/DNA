/**
 * Generates real (small) demonstration PDFs for every demo product:
 *  - {slug}-warna.pdf  : Edisi Warna Penuh (colored headers & shapes)
 *  - {slug}-jimat.pdf  : Edisi Jimat Dakwat (outline-only, print friendly)
 * Output goes to ./demo-files/ (gitignored) and is uploaded by scripts/demo-upload.mjs
 */
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const OUT = join(__dirname, '..', 'demo-files');
mkdirSync(OUT, { recursive: true });

const SLUGS = [
  'nombor-saya-prasekolah', 'tambah-ceria-tahun1', 'geometri-bentuk-tahun1',
  'wang-kedai-runcit-tahun2', 'latih-tubi-darab-tahun3', 'pecahan-madu-tahun3',
  'bahagi-angkasa-tahun4', 'masalah-harian-tahun4', 'perpuluhan-rimba-tahun5',
  'volum-ekspedisi-tahun5', 'graf-nombor-tahun6', 'persediaan-menengah-tahun6',
];

const YEAR_TITLE = {
  'nombor-saya-prasekolah': 'Nombor Saya 1–20',
  'tambah-ceria-tahun1': 'Tambah Ceria: Asas Tambah',
  'geometri-bentuk-tahun1': 'Geometri: Dunia Bentuk',
  'wang-kedai-runcit-tahun2': 'Wang di Kedai Runcit',
  'latih-tubi-darab-tahun3': 'Latih Tubi Darab 1–10',
  'pecahan-madu-tahun3': 'Pecahan di Sarang Madu',
  'bahagi-angkasa-tahun4': 'Bahagi Angkasa',
  'masalah-harian-tahun4': 'Masalah Matematik Harian',
  'perpuluhan-rimba-tahun5': 'Perpuluhan di Rimba',
  'volum-ekspedisi-tahun5': 'Volum Ekspedisi Sungai',
  'graf-nombor-tahun6': 'Graf & Data',
  'persediaan-menengah-tahun6': 'Persediaan Sekolah Menengah',
};

const ACCENTS = [rgb(1, 0.48, 0.1), rgb(0.07, 0.71, 0.65), rgb(0.97, 0.43, 0.61), rgb(0.19, 0.15, 0.42)];

async function makePdf(slug, edition) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.HelveticaBold);
  const body = await doc.embedFont(StandardFonts.Helvetica);
  const colorMode = edition === 'warna';
  const accent = ACCENTS[SLUGS.indexOf(slug) % ACCENTS.length];
  const pages = 8;

  // ---- cover page ----
  let page = doc.addPage([595, 842]);
  if (colorMode) page.drawRectangle({ x: 0, y: 700, width: 595, height: 142, color: accent });
  else page.drawRectangle({ x: 0, y: 700, width: 595, height: 142, borderColor: rgb(0.1, 0.1, 0.1), borderWidth: 2 });
  page.drawText('FALCONX KIDS', { x: 40, y: 795, size: 22, font, color: colorMode ? rgb(1, 1, 1) : rgb(0.1, 0.1, 0.1) });
  page.drawText(colorMode ? 'EDISI WARNA PENUH' : 'EDISI JIMAT DAKWAT', { x: 40, y: 765, size: 11, font, color: colorMode ? rgb(1, 1, 1) : rgb(0.1, 0.1, 0.1) });
  page.drawText(YEAR_TITLE[slug] ?? slug, { x: 40, y: 640, size: 26, font, color: rgb(0.12, 0.12, 0.15) });
  page.drawText('Modul Matematik Digital (Contoh Demo)', { x: 40, y: 610, size: 12, font: body, color: rgb(0.3, 0.3, 0.35) });
  page.drawText('Fail demonstrasi — bukan buku komersial', { x: 40, y: 592, size: 9, font: body, color: rgb(0.45, 0.45, 0.5) });
  // playful shapes on cover
  for (let i = 0; i < 6; i++) {
    const x = 60 + i * 80;
    if (colorMode) {
      page.drawCircle({ x, y: 480, size: 30, color: i % 2 ? accent : rgb(1, 0.77, 0.24) });
    } else {
      page.drawCircle({ x, y: 480, size: 30, borderColor: rgb(0.15, 0.15, 0.15), borderWidth: 2 });
    }
    page.drawText(String(i + 1), { x: x - 5, y: 472, size: 20, font, color: colorMode && i % 2 ? rgb(1, 1, 1) : rgb(0.1, 0.1, 0.1) });
  }

  // ---- content pages ----
  for (let p = 1; p <= pages - 1; p++) {
    page = doc.addPage([595, 842]);
    page.drawText(`Latihan ${p}`, { x: 40, y: 780, size: 18, font, color: rgb(0.12, 0.12, 0.15) });
    page.drawText(`${YEAR_TITLE[slug] ?? slug}`, { x: 40, y: 756, size: 10, font: body, color: rgb(0.4, 0.4, 0.45) });
    if (colorMode) page.drawRectangle({ x: 40, y: 742, width: 515, height: 4, color: accent });

    // 2x2 exercise grid
    const cells = [
      [40, 560], [315, 560], [40, 340], [315, 340],
    ];
    cells.forEach(([x, y], idx) => {
      const a = 1 + ((p * 7 + idx * 3) % 9);
      const b = 1 + ((p * 5 + idx * 4) % 9);
      if (colorMode) page.drawRectangle({ x, y, width: 240, height: 180, color: rgb(1, 0.96, 0.9) });
      else page.drawRectangle({ x, y, width: 240, height: 180, borderColor: rgb(0.2, 0.2, 0.2), borderWidth: 1.5 });
      page.drawText(`${a}  +  ${b}  =`, { x: x + 20, y: y + 120, size: 22, font, color: rgb(0.1, 0.1, 0.12) });
      page.drawLine({ start: { x: x + 20, y: y + 70 }, end: { x: x + 200, y: y + 70 }, thickness: 1.5, color: rgb(0.4, 0.4, 0.45) });
      page.drawText('Jawapan: ______', { x: x + 20, y: y + 30, size: 12, font: body, color: rgb(0.35, 0.35, 0.4) });
    });
    page.drawText('Nama: ______________________     Tarikh: ______________', { x: 40, y: 60, size: 11, font: body, color: rgb(0.3, 0.3, 0.35) });
    page.drawText('© FalconX Kids Malaysia — demo file', { x: 40, y: 35, size: 8, font: body, color: rgb(0.55, 0.55, 0.6) });
  }

  const bytes = await doc.save();
  const file = join(OUT, `${slug}-${edition}.pdf`);
  writeFileSync(file, bytes);
  return { file, size: bytes.length };
}

for (const slug of SLUGS) {
  const w = await makePdf(slug, 'warna');
  const j = await makePdf(slug, 'jimat');
  console.log(`✓ ${slug}: warna=${(w.size / 1024).toFixed(0)}KB jimat=${(j.size / 1024).toFixed(0)}KB`);
}
console.log('Done → demo-files/');

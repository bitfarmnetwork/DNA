// Synthetic PDF factory for AGENT_06 unit tests: Chromium (native paged media) renders controlled
// HTML, pdf-lib post-processes boxes/metadata or injects precise defects.
import fs from 'node:fs';
import { chromium } from 'playwright';
import { PDFDocument, PDFName, PDFString, StandardFonts, rgb } from 'pdf-lib';
import { PNG } from 'pngjs';
import { mmToPt } from '@book-factory/bus-protocol';

const TEMPLATE = JSON.parse(fs.readFileSync('/book-factory/02_THEME_PACKS/_template-theme-pack/theme.json', 'utf8'));

// Template theme re-pointed at fonts Chromium can embed in this environment.
export function testTheme(over = {}) {
  const t = structuredClone(TEMPLATE);
  t.typography.display_font.family = 'DejaVu Serif';
  t.typography.body_font.family = 'DejaVu Sans';
  t.typography.mono_font.family = 'DejaVu Sans Mono';
  Object.assign(t.print, over.print ?? {});
  return t;
}

export const CSS_BASE = (trim = { w: 210, h: 297 }) => `
@page { size: ${trim.w}mm ${trim.h}mm; margin: 18mm 15mm 18mm 20mm; @bottom-center { content: counter(page); font: 9pt "DejaVu Sans"; } }
@page :left { margin-left: 15mm; margin-right: 20mm; }
@page :right { margin-left: 20mm; margin-right: 15mm; }
@page cover { margin: 0; @bottom-center { content: none; } }
:root { --font-display: "DejaVu Serif"; --font-body: "DejaVu Sans"; --color-primary: #1F4E79; --color-ink: #1C1B1A; }
body { font-family: var(--font-body); font-size: 11pt; line-height: 1.5; color: var(--color-ink); margin: 0; orphans: 2; widows: 2; }
h1, h2, h3 { font-family: var(--font-display); color: var(--color-primary); break-after: avoid; }
h1.chapter-title { font-size: 26pt; break-before: page; margin: 0 0 12pt; }
h2.section-title { font-size: 17pt; margin: 14pt 0 6pt; }
.cover { page: cover; break-after: page; height: 297mm; padding: 40mm 25mm; box-sizing: border-box; }
.cover h1 { font-size: 30pt; margin: 0; }
.toc p { margin: 2pt 0; } .toc a { color: var(--color-ink); text-decoration: none; }
p { margin: 0 0 6pt; text-align: justify; }
`;

export const para = (i, n = 1) => Array.from({ length: n }, (_, k) => `<p>Paragraph ${i}.${k + 1}. Fractions describe equal parts of a whole; the denominator names how many equal parts the whole is cut into and the numerator counts the parts we take. Learners compare unit fractions by imagining the same whole shared among more people.</p>`).join('\n');

// A small valid book: cover, TOC (numbers supplied), 3 chapters x 2 sections.
export function bookSpec({ chapters = 3, parasPerSection = 4, title = 'QA Specimen Book' } = {}) {
  const ch = Array.from({ length: chapters }, (_, c) => ({
    chapter_id: `ch-${String(c + 1).padStart(3, '0')}`, chapter_number: c + 1, title: `Chapter ${c + 1} Fractions in Context`,
    sections: [1, 2].map((s) => ({ section_id: `sec-${String(c + 1).padStart(3, '0')}-00${s}`, section_number: s, title: `Section ${c + 1}.${s} Equal Parts`, blocks: [] })),
  }));
  const toc = [];
  let i = 0;
  for (const c of ch) {
    toc.push({ toc_id: `toc-${String(++i).padStart(4, '0')}`, level: 1, title: c.title, chapter_id: c.chapter_id, section_id: null, display_page: null });
    for (const s of c.sections) toc.push({ toc_id: `toc-${String(++i).padStart(4, '0')}`, level: 2, title: s.title, chapter_id: c.chapter_id, section_id: s.section_id, display_page: null });
  }
  return {
    job_id: 'job-20261201-unit01',
    book_metadata: { title, author: 'QA Unit Author', trim_size: { preset: 'A4' }, grade_group: 'primary-upper', language: 'en' },
    table_of_contents: toc, chapters: ch, answer_keys: [], parasPerSection,
  };
}

export function bookHtml(book, { tocPages = null, extraBody = '', colour = true, sectionExtra = {} } = {}) {
  const toc = book.table_of_contents.map((e) => `<p class="toc-entry toc-level-${e.level}"><a href="#${e.section_id ?? e.chapter_id}">${e.title}</a> <span class="pg">${tocPages?.[e.toc_id] ?? '?'}</span></p>`).join('\n');
  const chapters = book.chapters.map((c) => `<section class="chapter" id="${c.chapter_id}"><h1 class="chapter-title">${c.title}</h1>
${c.sections.map((s) => `<section id="${s.section_id}"><h2 class="section-title">${s.title}</h2>${para(`${c.chapter_number}.${s.section_number}`, book.parasPerSection)}${sectionExtra[s.section_id] ?? ''}</section>`).join('\n')}</section>`).join('\n');
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${book.book_metadata.title}</title><style>${CSS_BASE()}${colour ? '' : ':root{--color-primary:#000;--color-ink:#000}'}</style></head><body>
<section class="cover"><h1>${book.book_metadata.title}</h1><p>${book.book_metadata.author}</p></section>
<nav class="toc"><h1 style="font-size:20pt">Contents</h1>${toc}</nav>
${chapters}${extraBody}</body></html>`;
}

let browser = null;
export async function browserOnce() { browser ??= await chromium.launch(); return browser; }
export async function closeBrowser() { await browser?.close(); browser = null; }

export async function htmlToPdf(html) {
  const b = await browserOnce();
  const page = await b.newPage();
  await page.setContent(html, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  const pdf = await page.pdf({ preferCSSPageSize: true, printBackground: true });
  await page.close();
  return Buffer.from(pdf);
}

// Text-position based TOC numbers: locate each heading's page from a first render.
export async function headingPages(pdfBytes, titles) {
  const { analyzePdf } = await import('../../src/pdf/analyze.mjs');
  const m = await analyzePdf(pdfBytes);
  const out = {};
  for (const [id, title] of Object.entries(titles)) {
    const p = m.pages.find((pg, i) => i > 1 && pg.lines.some((l) => l.text === title && l.fontSize > 14));
    out[id] = p ? String(p.index) : '?';
  }
  return out;
}

// Post-process: bleed boxes + metadata (what a compliant AGENT_04 does).
export async function finalize(bytes, { bleedMm = 3, title, author = 'QA Unit Author', setTrim = true } = {}) {
  const doc = await PDFDocument.load(bytes, { updateMetadata: false });
  const b = mmToPt(bleedMm);
  for (const p of doc.getPages()) {
    const { width, height } = p.getMediaBox();
    if (setTrim) {
      p.setMediaBox(-b, -b, width + 2 * b, height + 2 * b);
      p.setBleedBox(-b, -b, width + 2 * b, height + 2 * b);
      p.setTrimBox(0, 0, width, height);
    }
  }
  if (title) doc.setTitle(title);
  if (author) doc.setAuthor(author);
  doc.setProducer('tray3-qa unit factory');
  return Buffer.from(await doc.save({ useObjectStreams: false }));
}

export async function addBrokenLink(bytes, pageIndex = 1) {
  const doc = await PDFDocument.load(bytes, { updateMetadata: false });
  const page = doc.getPage(pageIndex);
  const annot = doc.context.obj({ Type: 'Annot', Subtype: 'Link', Rect: [60, 60, 200, 80], Border: [0, 0, 0], Dest: PDFString.of('no-such-anchor') });
  const ref = doc.context.register(annot);
  const annots = page.node.lookup(PDFName.of('Annots'));
  if (annots) annots.push(ref); else page.node.set(PDFName.of('Annots'), doc.context.obj([ref]));
  return Buffer.from(await doc.save({ useObjectStreams: false }));
}

export async function addStandardFontText(bytes, pageIndex = 2) {
  const doc = await PDFDocument.load(bytes, { updateMetadata: false });
  const font = await doc.embedFont(StandardFonts.Helvetica); // standard-14: referenced, never embedded
  doc.getPage(pageIndex).drawText('Viewer-substituted text', { x: 80, y: 400, size: 10, font, color: rgb(0, 0, 0) });
  return Buffer.from(await doc.save({ useObjectStreams: false }));
}

// A filled box protruding from the content area into the outer margin (e.g. an unscaled table/figure).
export async function addMarginBox(bytes, pageIndex = 2, { x = 520, y = 400, w = 60, h = 30 } = {}) {
  const doc = await PDFDocument.load(bytes, { updateMetadata: false });
  doc.getPage(pageIndex).drawRectangle({ x, y, width: w, height: h, color: rgb(0.18, 0.49, 0.36) });
  return Buffer.from(await doc.save({ useObjectStreams: false }));
}

export function pngDataUri(w, h, rgbFill = [200, 40, 40]) {
  const png = new PNG({ width: w, height: h });
  for (let i = 0; i < png.data.length; i += 4) { png.data[i] = rgbFill[0]; png.data[i + 1] = rgbFill[1]; png.data[i + 2] = rgbFill[2]; png.data[i + 3] = 255; }
  return `data:image/png;base64,${PNG.sync.write(png).toString('base64')}`;
}

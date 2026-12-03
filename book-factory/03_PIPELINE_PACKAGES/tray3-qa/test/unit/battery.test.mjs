// AGENT_06 battery: one clean specimen + one targeted defect per QAC code. Every generated report
// is validated against the ratified qa-report.schema.json.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';
import { createStorage, SchemaRegistry } from '@book-factory/bus-protocol';
import { buildExpectations, runBattery, buildReport, Rasterizer, BaselineStore } from '../../src/index.mjs';
import * as F from '../helpers/pdf-factory.mjs';

const JOB = 'job-20261201-unit01';
let schemas; let raster; let clean;

async function renderBook(book, opts = {}) {
  const titles = Object.fromEntries(book.table_of_contents.map((e) => [e.toc_id, e.title]));
  const pass1 = await F.htmlToPdf(F.bookHtml(book, opts));
  const pages = opts.tocPages ?? await F.headingPages(pass1, titles);
  const html = F.bookHtml(book, { ...opts, tocPages: pages });
  const htmlInk = F.bookHtml(book, { ...opts, tocPages: pages, colour: false });
  return { html, htmlInk, pages, fcRaw: await F.htmlToPdf(html), isRaw: await F.htmlToPdf(htmlInk) };
}

before(async () => {
  schemas = await SchemaRegistry.load(createStorage({ kind: 'localfs', root: '/book-factory' }));
  raster = await Rasterizer.launch();
  const book = F.bookSpec();
  const r = await renderBook(book);
  const title = book.book_metadata.title;
  clean = { book, ...r, fc: await F.finalize(r.fcRaw, { title }), is: await F.finalize(r.isRaw, { title }) };
});
after(async () => { await raster?.close(); await F.closeBrowser(); });

async function gate(fc, is, { book = clean.book, html = clean.html, theme = F.testTheme(), baselines = null, baselineKey = null, declared = null } = {}) {
  const expect = buildExpectations({ book, theme, composedHtml: html, composedCss: [F.CSS_BASE()] });
  const battery = await runBattery({
    jobId: JOB, expect, declaredPageCounts: declared, baselines, baselineKey, rasterizer: raster,
    editions: { 'full-colour': { bytes: fc, fileName: `${JOB}.full-colour.pdf` }, 'ink-saving': { bytes: is, fileName: `${JOB}.ink-saving.pdf` } },
  });
  const editions = ['full-colour', 'ink-saving'].map((ed) => ({ edition_id: ed, pdf_file_name: `${JOB}.${ed}.pdf`, pdf_sha256: battery.models[ed].sha256, page_count: battery.models[ed].numPages, checks: battery.results[ed] }));
  const { report, gate: g } = buildReport({ jobId: JOB, checkedAt: '2026-12-01T10:00:00Z', stressProfile: battery.stressProfile, editions, findings: battery.findings, policy: { maxWarnings: 3 } });
  const v = schemas.validate('qaReport', report);
  assert.ok(v.valid, `qa-report schema violations:\n${v.errors.join('\n')}`);
  return { report, gate: g, battery };
}
const blockerCodes = (r) => [...new Set(r.summary.blockers.map((b) => b.code))].sort();
const check = (r, ed, name) => r.editions.find((e) => e.edition_id === ed).checks[name];

test('clean specimen pair passes every check (visual WARN only: no baseline)', async () => {
  const { report } = await gate(clean.fc, clean.is);
  const statuses = Object.fromEntries(report.editions.flatMap((e) => Object.entries(e.checks).map(([k, v]) => [`${e.edition_id}.${k}`, v.status])));
  const notPass = Object.entries(statuses).filter(([k, s]) => s !== 'PASS' && !k.endsWith('visual_diff'));
  assert.deepEqual(notPass, [], `unexpected non-PASS checks: ${JSON.stringify(notPass)}\n${JSON.stringify(report.summary, null, 1)}`);
  assert.equal(report.summary.gate_status, 'PASS', JSON.stringify(report.summary, null, 1));
  assert.equal(report.summary.total_warnings, 1, 'missing-baseline warning merged across editions');
  assert.equal(report.signoff.release_approved, true);
  assert.equal(check(report, 'full-colour', 'toc_accuracy').entries_checked, clean.book.table_of_contents.length);
  assert.equal(check(report, 'full-colour', 'fonts').expected_count, 2);
  assert.equal(check(report, 'ink-saving', 'color_mode').detected, 'grayscale');
  assert.equal(check(report, 'full-colour', 'color_mode').detected, 'rgb-full');
  assert.equal(check(report, 'full-colour', 'bleed_crop').bleed_mm, 3);
  assert.equal(report.stress_profile, 'short_book');
});

test('QAC-004 overflow: box protruding into the outer margin -> FAIL_RETRYABLE via AGENT_03', async () => {
  const fc = await F.addMarginBox(clean.fc, 2); // recto page 3: content right edge 552.8 pt; box spans 520..580
  const { report } = await gate(fc, clean.is);
  assert.deepEqual(blockerCodes(report), ['QAC-004']);
  assert.equal(report.summary.gate_status, 'FAIL_RETRYABLE');
  assert.equal(report.summary.blockers[0].reroute_to, 'AGENT_03');
  const inst = check(report, 'full-colour', 'overflow').instances;
  assert.equal(inst[0].page, 3);
  assert.match(inst[0].region, /right margin/);
});

test('QAC-004 overflow masked by print shrink-to-fit is still detected (uniform scale)', async () => {
  const long = 'FRACTIONSTRIPACTIVITY'.repeat(5); // no break opportunities: native Chromium scales the whole document
  const r = await renderBook(clean.book, { sectionExtra: { 'sec-001-002': `<p>See ${long}</p>` } });
  const { report } = await gate(await F.finalize(r.fcRaw, { title: clean.book.book_metadata.title }), await F.finalize(r.isRaw, { title: clean.book.book_metadata.title }), { html: r.html });
  assert.ok(blockerCodes(report).includes('QAC-004'), JSON.stringify(report.summary.blockers));
  assert.match(check(report, 'full-colour', 'overflow').instances[0].detail, /shrunk to fit/);
});

test('QAC-005 orphan heading: heading forced to end a page -> AGENT_04', async () => {
  const extra = '<section><h2 class="section-title" style="break-after: page">Dangling Practice Heading</h2><p>Body that belongs to the dangling heading.</p></section>';
  const r = await renderBook(clean.book, { extraBody: extra });
  const { report } = await gate(await F.finalize(r.fcRaw, { title: clean.book.book_metadata.title }), await F.finalize(r.isRaw, { title: clean.book.book_metadata.title }), { html: r.html });
  assert.ok(blockerCodes(report).includes('QAC-005'), JSON.stringify(report.summary.blockers));
  const inst = check(report, 'full-colour', 'orphan_headings').instances;
  assert.equal(inst[0].heading_text, 'Dangling Practice Heading');
  assert.equal(report.summary.blockers.find((b) => b.code === 'QAC-005').reroute_to, 'AGENT_04');
});

test('QAC-006 unintended blank page: empty forced-break page is pixel-confirmed', async () => {
  const extra = '<section style="break-before: page; break-after: page; height: 4mm"></section><section><h2 class="section-title">After The Gap</h2>' + F.para(9, 2) + '</section>';
  const r = await renderBook(clean.book, { extraBody: extra });
  const { report } = await gate(await F.finalize(r.fcRaw, { title: clean.book.book_metadata.title }), await F.finalize(r.isRaw, { title: clean.book.book_metadata.title }), { html: r.html });
  assert.ok(blockerCodes(report).includes('QAC-006'), JSON.stringify(report.summary.blockers));
  const bp = check(report, 'full-colour', 'blank_pages');
  assert.equal(bp.count, 1);
});

test('QAC-003 image below 300 DPI at print size', async () => {
  const img = `<img alt="strip" src="${F.pngDataUri(120, 60)}" style="width:80mm;height:40mm;display:block">`;
  const r = await renderBook(clean.book, { sectionExtra: { 'sec-002-001': img } });
  const { report } = await gate(await F.finalize(r.fcRaw, { title: clean.book.book_metadata.title }), await F.finalize(r.isRaw, { title: clean.book.book_metadata.title }), { html: r.html });
  assert.ok(blockerCodes(report).includes('QAC-003'));
  const im = check(report, 'full-colour', 'images');
  assert.equal(im.threshold_dpi, 300);
  assert.ok(im.min_dpi_observed < 50 && im.min_dpi_observed > 30, `dpi ${im.min_dpi_observed}`); // 120px / (80mm/25.4) = 38.1 DPI
});

test('QAC-007 broken internal link (unresolvable named destination)', async () => {
  const { report } = await gate(await F.addBrokenLink(clean.fc), clean.is);
  assert.deepEqual(blockerCodes(report), ['QAC-007']);
  assert.match(check(report, 'full-colour', 'hyperlinks').broken[0].detail, /no-such-anchor/);
});

test('QAC-008 missing Author metadata routes to AGENT_04 when the book declares an author', async () => {
  const fc = await F.finalize(clean.fcRaw, { title: clean.book.book_metadata.title, author: null });
  const { report } = await gate(fc, clean.is);
  assert.deepEqual(blockerCodes(report), ['QAC-008']);
  assert.equal(report.summary.blockers[0].reroute_to, 'AGENT_04');
  assert.equal(check(report, 'full-colour', 'metadata').author_present, false);
});

test('QAC-010 chroma leaking into the ink-saving edition', async () => {
  const isColour = await F.finalize(clean.fcRaw, { title: clean.book.book_metadata.title });
  const { report } = await gate(clean.fc, isColour);
  assert.deepEqual(blockerCodes(report), ['QAC-010']);
  assert.match(check(report, 'ink-saving', 'color_mode').detected, /^mixed: /);
});

test('QAC-011 trim/bleed non-conformance: no TrimBox and no bleed', async () => {
  const fc = await F.finalize(clean.fcRaw, { title: clean.book.book_metadata.title, setTrim: false });
  const { report } = await gate(fc, clean.is);
  assert.deepEqual(blockerCodes(report), ['QAC-001', 'QAC-011'].filter((c) => c !== 'QAC-001'));
  assert.equal(check(report, 'full-colour', 'bleed_crop').bleed_mm, 0);
});

test('QAC-011 wrong trim size (Letter delivered for an A4 book)', async () => {
  const html = clean.html.replace('size: 210mm 297mm', 'size: 215.9mm 279.4mm');
  const fc = await F.finalize(await F.htmlToPdf(html), { title: clean.book.book_metadata.title });
  const { report } = await gate(fc, fc.subarray(0), { html });
  assert.ok(blockerCodes(report).includes('QAC-011'));
  assert.match(report.summary.blockers.find((b) => b.code === 'QAC-011').detail, /215\.9x279\.4 mm .*210x297 mm/);
});

test('QAC-012 TOC page numbers off by one', async () => {
  const wrong = Object.fromEntries(Object.entries(clean.pages).map(([k, v]) => [k, String(Number(v) + 1)]));
  const r = await renderBook(clean.book, { tocPages: wrong });
  const { report } = await gate(await F.finalize(r.fcRaw, { title: clean.book.book_metadata.title }), await F.finalize(r.isRaw, { title: clean.book.book_metadata.title }), { html: r.html });
  assert.ok(blockerCodes(report).includes('QAC-012'), JSON.stringify(report.summary.blockers));
  const toc = check(report, 'full-colour', 'toc_accuracy');
  assert.equal(toc.mismatches.length, clean.book.table_of_contents.length);
  assert.equal(report.summary.blockers.find((b) => b.code === 'QAC-012').reroute_to, 'AGENT_04');
});

test('QAC-002 font referenced without an embedded program (standard-14 Helvetica)', async () => {
  const { report } = await gate(await F.addStandardFontText(clean.fc), clean.is);
  assert.deepEqual(blockerCodes(report), ['QAC-002']);
  assert.match(check(report, 'full-colour', 'fonts').missing.join(' '), /Helvetica \(not embedded\)/);
});

test('QAC-001 edition page-count mismatch routes to AGENT_03 (E704 semantics)', async () => {
  const r = await renderBook(clean.book, { tocPages: clean.pages, extraBody: '<section><h2 class="section-title">Ink Only Appendix</h2>' + F.para(42, 12) + '</section>' });
  const isLonger = await F.finalize(r.isRaw, { title: clean.book.book_metadata.title });
  const { report } = await gate(clean.fc, isLonger);
  assert.ok(blockerCodes(report).includes('QAC-001'), JSON.stringify(report.summary.blockers));
  assert.equal(report.summary.blockers.find((b) => b.code === 'QAC-001').reroute_to, 'AGENT_03');
});

test('QAC-009 visual regression vs lineage baseline: identical = 1.0, drift < 0.995 fails', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'qa-baseline-'));
  const store = new BaselineStore({ storage: createStorage({ kind: 'localfs', root }) });
  const key = { themeId: 'theme-unit', themeVersion: '1.0.0', datasetHash: 'a'.repeat(64) };
  const first = await gate(clean.fc, clean.is);
  await store.capture({ jobId: JOB, ...key, snapshots: first.battery.snapshots, pageCounts: { 'full-colour': first.report.editions[0].page_count, 'ink-saving': first.report.editions[1].page_count }, report: first.report, capturedAt: '2026-12-01T10:00:00Z' });
  const same = await gate(clean.fc, clean.is, { baselines: store, baselineKey: key });
  assert.equal(check(same.report, 'full-colour', 'visual_diff').score_min_observed, 1);
  assert.equal(same.report.summary.gate_status, 'PASS');
  assert.equal(same.report.summary.total_warnings, 0);
  const drifted = F.bookHtml(clean.book, { tocPages: clean.pages }).replace('font-size: 26pt', 'font-size: 29pt');
  const d = await gate(await F.finalize(await F.htmlToPdf(drifted), { title: clean.book.book_metadata.title }), clean.is, { baselines: store, baselineKey: key, html: drifted });
  const vd = check(d.report, 'full-colour', 'visual_diff');
  assert.equal(vd.status, 'FAIL');
  assert.ok(vd.score_min_observed < 0.995);
  assert.ok(vd.diff_artifacts.some((n) => n.endsWith('.diff.png')));
  assert.equal(check(d.report, 'ink-saving', 'visual_diff').status, 'PASS');
});

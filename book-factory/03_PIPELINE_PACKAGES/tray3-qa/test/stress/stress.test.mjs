// AGENT_06 battery stress (QA-only, no pipeline): synthetic 12-page booklet and 120-page textbook
// rendered by Chromium, checked against profile thresholds, sampling rules and time budgets.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createStorage, SchemaRegistry } from '@book-factory/bus-protocol';
import { buildExpectations, runBattery, buildReport, Rasterizer } from '../../src/index.mjs';
import * as F from '../helpers/pdf-factory.mjs';

let schemas; let raster;
before(async () => { schemas = await SchemaRegistry.load(createStorage({ kind: 'localfs', root: '/book-factory' })); raster = await Rasterizer.launch(); });
after(async () => { await raster?.close(); await F.closeBrowser(); });

async function book(chapters, paras) {
  const spec = F.bookSpec({ chapters, parasPerSection: paras, title: `Stress ${chapters}x${paras}` });
  const titles = Object.fromEntries(spec.table_of_contents.map((e) => [e.toc_id, e.title]));
  const pages = await F.headingPages(await F.htmlToPdf(F.bookHtml(spec)), titles);
  const html = F.bookHtml(spec, { tocPages: pages });
  const fc = await F.finalize(await F.htmlToPdf(html), { title: spec.book_metadata.title });
  const is = await F.finalize(await F.htmlToPdf(F.bookHtml(spec, { tocPages: pages, colour: false })), { title: spec.book_metadata.title });
  return { spec, html, fc, is };
}

async function gate({ spec, html, fc, is }) {
  const t0 = Date.now();
  const expect = buildExpectations({ book: spec, theme: F.testTheme(), composedHtml: html, composedCss: [F.CSS_BASE()] });
  const b = await runBattery({ jobId: 'job-20261201-stress', expect, rasterizer: raster,
    editions: { 'full-colour': { bytes: fc, fileName: 'job-20261201-stress.full-colour.pdf' }, 'ink-saving': { bytes: is, fileName: 'job-20261201-stress.ink-saving.pdf' } } });
  const editions = ['full-colour', 'ink-saving'].map((ed) => ({ edition_id: ed, pdf_file_name: `job-20261201-stress.${ed}.pdf`, pdf_sha256: b.models[ed].sha256, page_count: b.models[ed].numPages, checks: b.results[ed] }));
  const { report } = buildReport({ jobId: 'job-20261201-stress', checkedAt: '2026-12-01T10:00:00Z', stressProfile: b.stressProfile, editions, findings: b.findings, policy: { maxWarnings: 3 } });
  assert.ok(schemas.validate('qaReport', report).valid);
  return { report, b, seconds: (Date.now() - t0) / 1000 };
}

test('QA stress: 12-page activity booklet -> short_book, every page visually rendered, PASS, < 30 s', async () => {
  const { report, b, seconds } = await gate(await book(5, 8));
  const n = report.editions[0].page_count;
  assert.ok(n >= 8 && n < 16, `pages ${n}`);
  assert.equal(report.stress_profile, 'short_book');
  assert.equal(b.sampled.visual['full-colour'].length, n);
  assert.equal(report.summary.gate_status, 'PASS', JSON.stringify(report.summary.blockers));
  assert.ok(seconds < 30, `${seconds}s`);
});

test('QA stress: 120-page textbook -> standard, every 5th page + key pages, 20-page colour sample, PASS, < 120 s', async () => {
  const { report, b, seconds } = await gate(await book(20, 24));
  const n = report.editions[0].page_count;
  assert.ok(n >= 100, `pages ${n}`);
  assert.equal(report.stress_profile, 'standard');
  assert.equal(b.sampled.color['full-colour'].length, 20);
  for (let p = 1; p <= n; p += 5) assert.ok(b.sampled.visual['full-colour'].includes(p));
  assert.equal(report.summary.gate_status, 'PASS', JSON.stringify(report.summary.blockers));
  assert.ok(seconds < 120, `${seconds}s`);
});

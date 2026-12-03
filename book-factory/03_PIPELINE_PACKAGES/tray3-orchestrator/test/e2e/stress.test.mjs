// Stress suite (AGENT_06 §3.4 profiles) through the FULL pipeline:
//   short activity booklet (A5, 8-16 pp)        -> short_book: battery + visual diff on EVERY page
//   long multi-chapter textbook (Letter, 100+)  -> standard:   battery + visual diff every 5th page
//   survey (A4, > 300 pp)                       -> long_book:  every 10th page + first/last/10 random chapter spot checks
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { ARTIFACTS, PACKAGE_DIR, join } from '@book-factory/bus-protocol';
import { Rasterizer } from '@book-factory/tray3-qa';
import { harness, upload } from '../helpers/sandbox-bus.mjs';

const raster = await Rasterizer.launch();
after(async () => { await raster.close(); });

async function stress(curriculum, label) {
  const t0 = Date.now();
  const h = await harness({ label, rasterizer: raster });
  await upload(h.root, curriculum, `upload-${curriculum}`);
  const [{ jobId }] = await h.orch.pollInbox();
  const r = await h.orch.runJob(jobId);
  const report = await h.storage.readJson(ARTIFACTS.qaReport(jobId));
  const evidence = await h.storage.readJson(join(PACKAGE_DIR.AGENT_06, 'work', jobId, 'battery-evidence.json'));
  return { r, report, evidence, seconds: (Date.now() - t0) / 1000, h, jobId };
}

test('stress: short activity booklet (A5, 8-16 pages) -> short_book profile, every page visually inspected, PUBLISHED', async () => {
  const { r, report, evidence, seconds } = await stress('activity-booklet-a5', 'stress-short');
  const pages = report.editions[0].page_count;
  assert.equal(r.state, 'PUBLISHED', r.manifest.history.at(-1).note);
  assert.ok(pages >= 8 && pages < 16, `booklet pages ${pages}`);
  assert.equal(report.stress_profile, 'short_book');
  assert.equal(evidence.sampled.visual['full-colour'].length, pages, 'every page visually sampled');
  assert.equal(evidence.expected_geometry.trimPreset, 'A5');
  assert.equal(report.editions[0].checks.bleed_crop.status, 'PASS');
  process.stdout.write(`# booklet: ${pages} pp, QA ${(Object.values(evidence.timings_ms).reduce((a, b) => a + b, 0) / 1000).toFixed(1)} s, end-to-end ${seconds.toFixed(1)} s\n`);
});

test('stress: long multi-chapter textbook (US Letter, 100+ pages) -> standard profile, every 5th page sampled, PUBLISHED', async () => {
  const { r, report, evidence, seconds } = await stress('textbook-letter-120', 'stress-long');
  const pages = report.editions[0].page_count;
  assert.equal(r.state, 'PUBLISHED', r.manifest.history.at(-1).note);
  assert.ok(pages >= 100 && pages <= 300, `textbook pages ${pages}`);
  assert.equal(report.stress_profile, 'standard');
  const sampled = evidence.sampled.visual['full-colour'];
  for (let p = 1; p <= pages; p += 5) assert.ok(sampled.includes(p), `page ${p} sampled`);
  assert.equal(evidence.sampled.color['full-colour'].length, 20);
  assert.equal(evidence.expected_geometry.trimPreset, 'Letter');
  assert.ok(report.editions[0].checks.toc_accuracy.entries_checked >= 60);
  assert.equal(report.editions[0].checks.toc_accuracy.mismatches.length, 0);
  assert.ok(seconds < 600, `textbook end-to-end ${seconds}s`);
  process.stdout.write(`# textbook: ${pages} pp, ${report.editions[0].checks.toc_accuracy.entries_checked} TOC entries verified, end-to-end ${seconds.toFixed(1)} s\n`);
});

test('stress: > 300-page survey (A4) -> long_book profile with pagination spot checks (first/last/10 random chapters), PUBLISHED', async () => {
  const { r, report, evidence, seconds } = await stress('textbook-a4-320', 'stress-xl');
  const pages = report.editions[0].page_count;
  assert.equal(r.state, 'PUBLISHED', r.manifest.history.at(-1).note);
  assert.ok(pages > 300, `survey pages ${pages}`);
  assert.equal(report.stress_profile, 'long_book');
  const spot = evidence.sampled.spotChecks['full-colour'];
  assert.equal(spot.length, 12);
  assert.ok(spot.every((s) => s.ok));
  assert.ok(evidence.sampled.visual['full-colour'].includes(pages));
  assert.ok(seconds < 1200, `survey end-to-end ${seconds}s`);
  process.stdout.write(`# survey: ${pages} pp, ${spot.length} spot checks, end-to-end ${seconds.toFixed(1)} s\n`);
});

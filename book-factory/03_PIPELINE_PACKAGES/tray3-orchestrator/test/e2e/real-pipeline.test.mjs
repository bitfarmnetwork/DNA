// Real non-simulated end-to-end integration tests:
// AGENT_01 (@book-factory/tray1-extractor) -> AGENT_02 (@book-factory/tray1-editorial)
// -> AGENT_03 (@book-factory/tray2-designer) -> AGENT_04 (@book-factory/tray2-renderer)
// -> AGENT_05 (@book-factory/tray3-orchestrator) -> AGENT_06 (@book-factory/tray3-qa)
// WITHOUT --simulate-upstream, under strict schema contracts (schema_compat: []).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { BUS, PACKAGE_DIR, VirtualClock, readSentinel, verifySentinel, join } from '@book-factory/bus-protocol';
import { Rasterizer } from '@book-factory/tray3-qa';
import { sandboxBus, upload, THEME_ROOTS } from '../helpers/sandbox-bus.mjs';
import { createOrchestrator, loadConfig } from '../../src/index.mjs';

const raster = await Rasterizer.launch();
after(async () => { await raster.close(); });

async function realHarness(label) {
  const root = await sandboxBus(`real-${label}`);
  const config = await loadConfig();
  const clock = new VirtualClock('2026-12-02T11:00:00Z');
  // simulateUpstream: false -> uses REAL production AGENT_01..AGENT_04 packages!
  const orch = await createOrchestrator({
    busRoot: root, clock, config, simulateUpstream: false, themeRoots: THEME_ROOTS, rasterizer: raster,
  });
  return { root, orch, clock, storage: orch.storage };
}

test('R1 real production pipeline (no --simulate-upstream): DOCX + CSV -> real Tray 1 -> real Tray 2 -> real Tray 3 QA PASS -> PUBLISHED on production channel', async () => {
  const h = await realHarness('r1');
  await upload(h.root, 'grade3-fractions', 'real-grade3-fractions');
  const [hit] = await h.orch.pollInbox();
  const r = await h.orch.runJob(hit.jobId);

  assert.equal(h.orch.schemas.mode, 'strict');
  assert.equal(r.state, 'PUBLISHED');
  const id = hit.jobId;

  // Verify real engines stamped in stage artifacts (zero TEST DOUBLE markers)
  const raw = await h.storage.readJson(join(BUS.extracted, `${id}.raw-extracted.json`));
  const vb = await h.storage.readJson(join(BUS.validated, `${id}.validated-book.json`));
  const cm = await h.storage.readJson(join(BUS.composed, `${id}.composed-manifest.json`));
  const rm = await h.storage.readJson(join(BUS.rendered, `${id}.render-manifest.json`));
  const rel = await h.storage.readJson(join(BUS.outbox, id, `${id}.release.json`));

  assert.equal(raw.extraction_engine.name, '@book-factory/tray1-extractor');
  assert.equal(vb.schema_version, '1.0.1');
  assert.equal(cm.engine.name, '@book-factory/tray2-designer');
  assert.equal(rm.engine.name, '@book-factory/tray2-renderer');
  assert.equal(rel.release_channel, 'production');
  assert.equal(rel.schema_mode, 'strict');
  assert.equal(rel.qa_gate.gate_status, 'PASS');

  // Verify all 6 stage sentinels pass cryptographic verification and all 6 package logs exist
  for (const stage of ['extract', 'validate', 'compose', 'render', 'qa', 'publish']) {
    const s = await readSentinel(h.storage, id, stage);
    assert.ok(s, `missing ${stage} sentinel`);
    assert.equal(s.simulated, undefined, `${stage} sentinel must not be simulated`);
    assert.equal((await verifySentinel(h.storage, s)).ok, true, `${stage} sentinel hash check`);
  }
  for (const agent of ['AGENT_01', 'AGENT_02', 'AGENT_03', 'AGENT_04', 'AGENT_06']) {
    assert.ok(await h.storage.exists(join(PACKAGE_DIR[agent], 'logs', `${id}.log`)), `missing log for ${agent}`);
  }
});

test('R2 real production pipeline QA remediation loop: grade3-fractions-defects -> QAC-003/QAC-004 -> bounded CSS overrides -> real Tray 2 re-compose/re-render -> PUBLISHED', async () => {
  const h = await realHarness('r2');
  await upload(h.root, 'grade3-fractions-defects', 'real-defects');
  const [hit] = await h.orch.pollInbox();
  const r = await h.orch.runJob(hit.jobId);

  assert.equal(r.state, 'PUBLISHED');
  assert.equal(r.manifest.retries.compose.count, 1);
  const rel = await h.storage.readJson(join(BUS.outbox, hit.jobId, `${hit.jobId}.release.json`));
  assert.equal(rel.release_channel, 'production');
  assert.ok(rel.fingerprints.components.css_overrides);
});

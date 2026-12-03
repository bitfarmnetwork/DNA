import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  createStorage, SchemaRegistry, VirtualClock, readSentinel, verifySentinel, BUS, join,
} from '@book-factory/bus-protocol';
import { runExtraction } from '../../tray1-extractor/src/index.mjs';
import { runEditorial } from '../../tray1-editorial/src/index.mjs';
import { runComposition } from '../../tray2-designer/src/index.mjs';
import { runQaGate } from '../../tray3-qa/src/index.mjs';
import { runRender } from '../src/index.mjs';

async function sandbox(label) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), `bf-t2ren-${label}-`));
  for (const d of ['00_GOVERNANCE', '01_SCHEMA_CONTRACTS', '02_THEME_PACKS']) {
    await fs.cp(path.join('/book-factory', d), path.join(root, d), { recursive: true });
  }
  await fs.cp(
    '/book-factory/03_PIPELINE_PACKAGES/tray3-orchestrator/test/fixtures/theme-packs',
    path.join(root, '02_THEME_PACKS_EXTRA'),
    { recursive: true },
  );
  for (const d of ['01_INBOX_RAW', '02_STAGE_EXTRACTED', '03_STAGE_VALIDATED', '04_STAGE_COMPOSED', '05_STAGE_RENDERED', '06_STAGE_QA_REPORTS']) {
    await fs.mkdir(path.join(root, '04_DRIVE_IO_BUS', d), { recursive: true });
  }
  const storage = createStorage({ kind: 'localfs', root });
  const schemas = await SchemaRegistry.load(storage);
  const clock = new VirtualClock('2026-12-02T10:30:00Z');
  return { root, storage, schemas, clock, themeRoots: ['02_THEME_PACKS', '02_THEME_PACKS_EXTRA'] };
}

test('REAL Tray 1 -> REAL Tray 2 -> REAL Tray 3 QA passes all 12 QAC checks (gate_status=PASS) with embedded fonts and deterministic parity', async () => {
  const { root, storage, schemas, clock, themeRoots } = await sandbox('realchain');
  const jobId = 'job-20261202-ren001';
  await fs.cp('/book-factory/03_PIPELINE_PACKAGES/tray3-orchestrator/test/fixtures/curricula/grade3-fractions', path.join(root, BUS.inbox, jobId), { recursive: true });

  await runExtraction({ storage, schemas, clock, jobId });
  await runEditorial({ storage, schemas, clock, jobId, themeRoots });
  await runComposition({ storage, schemas, clock, jobId, themeRoots });
  const ren = await runRender({ storage, schemas, clock, jobId, themeRoots });

  assert.equal(ren.editions['full-colour'].page_count, ren.editions['ink-saving'].page_count);
  assert.equal(ren.renderManifest.engine.name, '@book-factory/tray2-renderer');
  const sent = await readSentinel(storage, jobId, 'render');
  assert.equal((await verifySentinel(storage, sent)).ok, true);

  // Run AGENT_06 full 12-check QA gate over the real AGENT_04 PDFs!
  const qa = await runQaGate({ storage, schemas, clock, jobId, themeRoots });
  assert.equal(qa.report.summary.gate_status, 'PASS', JSON.stringify(qa.report.summary.blockers));
  assert.equal(qa.report.summary.total_blockers, 0);

  // Determinism check: re-running AGENT_04 produces identical page counts and byte-identical PDFs
  const ren2 = await runRender({ storage, schemas, clock, jobId, themeRoots });
  assert.equal(ren2.editions['full-colour'].sha256, ren.editions['full-colour'].sha256);
  assert.equal(ren2.editions['ink-saving'].sha256, ren.editions['ink-saving'].sha256);
});

test('missing embed:true fonts raise E702 and tampered bundle raises E701', async () => {
  const { root, storage, schemas, clock, themeRoots } = await sandbox('e702');
  const jobId = 'job-20261202-ren002';
  await fs.rm(path.join(root, '02_THEME_PACKS', '_template-theme-pack', 'fonts'), { recursive: true, force: true });
  await fs.cp('/book-factory/03_PIPELINE_PACKAGES/tray3-orchestrator/test/fixtures/curricula/grade3-fractions-template-theme', path.join(root, BUS.inbox, jobId), { recursive: true });
  await runExtraction({ storage, schemas, clock, jobId });
  await runEditorial({ storage, schemas, clock, jobId, themeRoots });
  await runComposition({ storage, schemas, clock, jobId, themeRoots });
  await assert.rejects(() => runRender({ storage, schemas, clock, jobId, themeRoots }), (e) => e.code === 'E702');

  // Tamper composed bundle HTML -> E701
  await fs.appendFile(path.join(root, BUS.composed, jobId, 'book.html'), '\n<!-- tampered -->\n');
  await assert.rejects(() => runRender({ storage, schemas, clock, jobId, themeRoots }), (e) => e.code === 'E701');
});

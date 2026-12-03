import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { PNG } from 'pngjs';
import {
  createStorage, SchemaRegistry, VirtualClock, readSentinel, verifySentinel, BUS, join,
} from '@book-factory/bus-protocol';
import { runExtraction } from '../../tray1-extractor/src/index.mjs';
import { runEditorial } from '../../tray1-editorial/src/index.mjs';
import { runComposition, toGrayscalePng, validateCssSyntax } from '../src/index.mjs';

async function sandbox(label) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), `bf-t2des-${label}-`));
  for (const d of ['00_GOVERNANCE', '01_SCHEMA_CONTRACTS', '02_THEME_PACKS']) {
    await fs.cp(path.join('/book-factory', d), path.join(root, d), { recursive: true });
  }
  await fs.cp(
    '/book-factory/03_PIPELINE_PACKAGES/tray3-orchestrator/test/fixtures/theme-packs',
    path.join(root, '02_THEME_PACKS_EXTRA'),
    { recursive: true },
  );
  for (const d of ['01_INBOX_RAW', '02_STAGE_EXTRACTED', '03_STAGE_VALIDATED', '04_STAGE_COMPOSED']) {
    await fs.mkdir(path.join(root, '04_DRIVE_IO_BUS', d), { recursive: true });
  }
  const storage = createStorage({ kind: 'localfs', root });
  const schemas = await SchemaRegistry.load(storage);
  const clock = new VirtualClock('2026-12-02T10:15:00Z');
  return { root, storage, schemas, clock, themeRoots: ['02_THEME_PACKS', '02_THEME_PACKS_EXTRA'] };
}

test('AGENT_01 -> AGENT_02 -> AGENT_03 composes self-contained HTML/CSS bundle with fonts, grayscale figures, character cues, and valid sentinel', async () => {
  const { root, storage, schemas, clock, themeRoots } = await sandbox('compose');
  const jobId = 'job-20261202-des001';
  await fs.cp('/book-factory/03_PIPELINE_PACKAGES/tray3-orchestrator/test/fixtures/curricula/grade3-fractions', path.join(root, BUS.inbox, jobId), { recursive: true });
  await runExtraction({ storage, schemas, clock, jobId });
  await runEditorial({ storage, schemas, clock, jobId, themeRoots });
  const out = await runComposition({ storage, schemas, clock, jobId, themeRoots });

  const sent = await readSentinel(storage, jobId, 'compose');
  const ver = await verifySentinel(storage, sent);
  assert.equal(ver.ok, true);
  const paths = out.manifest.files.map((f) => f.path);
  assert.ok(paths.includes('book.html'));
  assert.ok(paths.includes('paged.css'));
  assert.ok(paths.includes('editions/full-colour.css'));
  assert.ok(paths.includes('editions/ink-saving.css'));
  assert.ok(paths.some((p) => p.startsWith('assets/fonts/')));
  assert.ok(paths.some((p) => p.endsWith('.gray.png')), 'compose-time lossless grayscale figure derivative emitted');
  assert.ok(paths.some((p) => p.startsWith('assets/characters/')), 'READY character SVG copied into bundle');
  const html = await storage.readText(join(BUS.composed, jobId, 'book.html'));
  assert.equal(/\{\{[a-z_.]+\}\}/.test(html), false, 'zero unresolved layout tokens');
});

test('grayscale PNG converter preserves dimensions and eliminates chroma; broken CSS raises E602; invalid Theme Pack raises E603', async () => {
  const srcPng = new PNG({ width: 4, height: 4 });
  for (let i = 0; i < srcPng.data.length; i += 4) {
    srcPng.data[i] = 220; srcPng.data[i + 1] = 40; srcPng.data[i + 2] = 90; srcPng.data[i + 3] = 255;
  }
  const grayBytes = toGrayscalePng(PNG.sync.write(srcPng));
  const parsedGray = PNG.sync.read(grayBytes);
  assert.equal(parsedGray.width, 4);
  assert.equal(parsedGray.height, 4);
  assert.equal(parsedGray.data[0], parsedGray.data[1]);
  assert.equal(parsedGray.data[1], parsedGray.data[2]);

  assert.throws(() => validateCssSyntax('.broken { color: red; ', 'bad.css'), (e) => e.code === 'E602');

  const { root, storage, schemas, clock, themeRoots } = await sandbox('badtheme');
  const jobId = 'job-20261202-des002';
  await fs.cp('/book-factory/03_PIPELINE_PACKAGES/tray3-orchestrator/test/fixtures/curricula/grade3-fractions-template-theme', path.join(root, BUS.inbox, jobId), { recursive: true });
  await runExtraction({ storage, schemas, clock, jobId });
  await runEditorial({ storage, schemas, clock, jobId, themeRoots });
  // Corrupt theme.json in sandbox after validation to trigger E603 at compose time
  const tpPath = path.join(root, '02_THEME_PACKS', '_template-theme-pack', 'theme.json');
  const tpDoc = JSON.parse(await fs.readFile(tpPath, 'utf8'));
  delete tpDoc.colors;
  await fs.writeFile(tpPath, JSON.stringify(tpDoc));
  await assert.rejects(() => runComposition({ storage, schemas, clock, jobId, themeRoots }), (e) => e.code === 'E603');
});

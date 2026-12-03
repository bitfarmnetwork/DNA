import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  createStorage, SchemaRegistry, VirtualClock, readSentinel, verifySentinel, BUS, join,
} from '@book-factory/bus-protocol';
import { runExtraction } from '../../tray1-extractor/src/index.mjs';
import { runEditorial, enforceLanguageVariant } from '../src/index.mjs';

async function sandbox(label) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), `bf-t1ed-${label}-`));
  for (const d of ['00_GOVERNANCE', '01_SCHEMA_CONTRACTS', '02_THEME_PACKS']) {
    await fs.cp(path.join('/book-factory', d), path.join(root, d), { recursive: true });
  }
  await fs.cp(
    '/book-factory/03_PIPELINE_PACKAGES/tray3-orchestrator/test/fixtures/theme-packs',
    path.join(root, '02_THEME_PACKS_EXTRA'),
    { recursive: true },
  );
  for (const d of ['01_INBOX_RAW', '02_STAGE_EXTRACTED', '03_STAGE_VALIDATED']) {
    await fs.mkdir(path.join(root, '04_DRIVE_IO_BUS', d), { recursive: true });
  }
  const storage = createStorage({ kind: 'localfs', root });
  const schemas = await SchemaRegistry.load(storage);
  const clock = new VirtualClock('2026-12-02T10:05:00Z');
  return { root, storage, schemas, clock, themeRoots: ['02_THEME_PACKS', '02_THEME_PACKS_EXTRA'] };
}

test('AGENT_01 -> AGENT_02 over grade3-fractions produces strict-schema-valid validated-book with RESOLVED answer keys', async () => {
  const { root, storage, schemas, clock, themeRoots } = await sandbox('fractions');
  const jobId = 'job-20261202-edt001';
  await fs.cp('/book-factory/03_PIPELINE_PACKAGES/tray3-orchestrator/test/fixtures/curricula/grade3-fractions', path.join(root, BUS.inbox, jobId), { recursive: true });
  await runExtraction({ storage, schemas, clock, jobId });
  const out = await runEditorial({ storage, schemas, clock, jobId, themeRoots });
  assert.equal(schemas.mode, 'strict');
  assert.equal(out.book.schema_version, '1.0.1');
  assert.ok(out.book.chapters.length >= 2);
  assert.ok(out.book.answer_keys.length >= 1);
  assert.ok(out.book.answer_keys.every((a) => a.resolution === 'RESOLVED'));
  const sent = await readSentinel(storage, jobId, 'validate');
  assert.equal((await verifySentinel(storage, sent)).ok, true);
});

test('missing sections renumbered (W001), duplicate sections merged (W002), H2-only promotion (W003), footnotes paired, en-GB spelling enforced (W007)', async () => {
  const { root, storage, schemas, clock, themeRoots } = await sandbox('rules');
  const jobId = 'job-20261202-edt002';
  const inbox = path.join(root, BUS.inbox, jobId);
  await fs.mkdir(inbox, { recursive: true });
  await fs.writeFile(path.join(inbox, 'manuscript.md'), [
    '## Unit Overview',
    '### Section 1: Color and Center',
    'We organize colors around the center[^fn1] and measure 5 meters.',
    '',
    '### Section 3: Shapes',
    'Triangles have three sides.',
    '',
    '### Section 3: Shapes',
    'Equilateral triangles have three equal angles.',
    '',
    '#### Exercise 1: Quick Check',
    'Answer each question.',
    '- What has three sides?',
    '',
    '[^fn1]: British English normalises US spellings.',
  ].join('\n'));
  await fs.writeFile(path.join(inbox, 'ingest-hints.json'), JSON.stringify({ language: 'en-GB', target_group: 'primary-lower' }));

  await runExtraction({ storage, schemas, clock, jobId });
  const out = await runEditorial({ storage, schemas, clock, jobId, themeRoots });
  const summary = out.book.editorial_summary;
  assert.equal(summary.missing_sections_renumbered, 1);
  assert.equal(summary.duplicate_sections_merged, 1);
  assert.equal(summary.counts.footnotes, 1);
  assert.equal(out.book.answer_keys[0].resolution, 'PENDING_SOURCE');
  const codes = new Set(summary.structural_warnings.map((w) => w.code));
  for (const expected of ['W001', 'W002', 'W003', 'W004', 'W007']) assert.ok(codes.has(expected), `expected ${expected}`);
  const firstPara = out.book.chapters[0].sections[0].blocks[0];
  assert.match(firstPara.text, /organise colours around the centre/);
  assert.deepEqual(firstPara.footnote_refs, ['fn-0001']);
});

test('conflicting duplicate sections raise E504 and irreconcilable script mixture raises E505', async () => {
  const { root, storage, schemas, clock, themeRoots } = await sandbox('errors');
  const jobConflict = 'job-20261202-edt003';
  await fs.mkdir(path.join(root, BUS.inbox, jobConflict), { recursive: true });
  await fs.writeFile(path.join(root, BUS.inbox, jobConflict, 'conflict.md'), '# Chapter 1\n## Rules\nRule A.\n## Rules\n[CONFLICT] Rule B.\n');
  await runExtraction({ storage, schemas, clock, jobId: jobConflict });
  await assert.rejects(() => runEditorial({ storage, schemas, clock, jobId: jobConflict, themeRoots }), (e) => e.code === 'E504');

  const jobLang = 'job-20261202-edt004';
  await fs.mkdir(path.join(root, BUS.inbox, jobLang), { recursive: true });
  await fs.writeFile(path.join(root, BUS.inbox, jobLang, 'mixed.md'), '# Chapter 1\n## Intro\nHello world Привет мир это длинный русский текст без перевода в английской книге.\n');
  await runExtraction({ storage, schemas, clock, jobId: jobLang });
  await assert.rejects(() => runEditorial({ storage, schemas, clock, jobId: jobLang, themeRoots }), (e) => e.code === 'E505');

  assert.equal(enforceLanguageVariant('Favorite color in the center', 'en-GB').replacements >= 2, true);
});

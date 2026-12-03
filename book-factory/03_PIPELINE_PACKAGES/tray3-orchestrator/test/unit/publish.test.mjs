import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createStorage, BUS, join, sha256Hex } from '@book-factory/bus-protocol';
import { sealOutboxRelease, verifyOutboxRelease } from '../../src/publish.mjs';

async function seedMockOutbox(root, jobId) {
  const storage = createStorage({ kind: 'localfs', root });
  const outDir = join(BUS.outbox, jobId);
  const items = [
    ['full-colour.pdf', true],
    ['ink-saving.pdf', true],
    ['qa-report.json', true],
    ['validated-book.json', true],
    ['raw-extracted.json', true],
    ['source-manifest.json', true],
    ['composed-manifest.json', true],
    ['render-manifest.json', true],
    ['sample.pdf', false],
    ['book-metadata.json', false],
  ];
  const artifacts = [];
  const written = [];
  for (const [suffix, governed] of items) {
    const name = `${jobId}.${suffix}`;
    const bytes = Buffer.from(`payload:${name}\n`, 'utf8');
    const sha = sha256Hex(bytes);
    await storage.writeAtomic(join(outDir, name), bytes);
    artifacts.push({ name, sha256: sha, bytes: bytes.length, governed });
    written.push({ name, rel: `${jobId}/${name}`, sha256: sha, bytes: bytes.length, governed });
  }
  const relDoc = { release_version: '1.0.0', job_id: jobId, artifacts };
  const relName = `${jobId}.release.json`;
  const relBytes = Buffer.from(JSON.stringify(relDoc, null, 2) + '\n', 'utf8');
  const relSha = sha256Hex(relBytes);
  await storage.writeAtomic(join(outDir, relName), relBytes);
  written.push({ name: relName, rel: `${jobId}/${relName}`, sha256: relSha, bytes: relBytes.length, governed: true });
  return { storage, outDir, written, relSha };
}

test('publish.mjs: writes S-01 inner seal and stage-level publish.complete.json strictly last with sync ordering', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'bf-pub-'));
  const jobId = 'job-20261202-pubtst';
  const { storage, outDir, written, relSha } = await seedMockOutbox(root, jobId);

  const writeOrder = [];
  const origWrite = storage.writeAtomic.bind(storage);
  storage.writeAtomic = async (relPath, data) => {
    writeOrder.push(relPath);
    return origWrite(relPath, data);
  };

  let synced = null;
  const seal = await sealOutboxRelease({
    storage,
    jobId,
    written,
    releaseSha256: relSha,
    profile: 'governance-v1+storefront',
    governedCount: 9,
    writtenAt: '2026-12-02T12:00:00Z',
    syncHook: async (plan) => { synced = plan; },
  });

  // Stage-level 07_OUTBOX_PUBLISHED/{job_id}.publish.complete.json MUST be written strictly last
  assert.deepEqual(writeOrder, [
    join(outDir, `${jobId}.publish.complete.json`),
    join(BUS.outbox, `${jobId}.publish.complete.json`),
  ]);

  // Both copies must be byte-identical and match all 11 bundle artifacts
  const innerBytes = await storage.readBytes(join(outDir, `${jobId}.publish.complete.json`));
  const rootBytes = await storage.readBytes(join(BUS.outbox, `${jobId}.publish.complete.json`));
  assert.deepEqual(innerBytes, rootBytes);
  assert.equal(sha256Hex(rootBytes), seal.sha256);
  assert.equal(seal.doc.artifacts.length, 11);
  assert.equal(seal.doc.governed_artifacts, 9);
  assert.equal(seal.doc.storefront_artifacts, 2);

  // Sync plan pushes all 11 bundle artifacts first, inner S-01 seal second-to-last, root seal strictly LAST
  assert.ok(synced);
  assert.equal(synced.orderedSyncPlan.length, 13);
  assert.equal(synced.orderedSyncPlan.at(-2), join(outDir, `${jobId}.publish.complete.json`));
  assert.equal(synced.orderedSyncPlan.at(-1), join(BUS.outbox, `${jobId}.publish.complete.json`));

  await fs.rm(root, { recursive: true, force: true });
});

test('publish.mjs: aborts with E805 and writes neither sentinel if any outbox artifact sha256 mismatches release.json', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'bf-pub-bad-'));
  const jobId = 'job-20261202-pubbad';
  const { storage, outDir, written, relSha } = await seedMockOutbox(root, jobId);

  // Tamper with sample.pdf before sealing
  await storage.writeAtomic(join(outDir, `${jobId}.sample.pdf`), Buffer.from('corrupted', 'utf8'));

  await assert.rejects(
    () => sealOutboxRelease({
      storage, jobId, written, releaseSha256: relSha,
      profile: 'governance-v1+storefront', governedCount: 9, writtenAt: '2026-12-02T12:00:00Z',
    }),
    (err) => err.code === 'E805',
  );

  assert.equal(await storage.exists(join(outDir, `${jobId}.publish.complete.json`)), false);
  assert.equal(await storage.exists(join(BUS.outbox, `${jobId}.publish.complete.json`)), false);

  // verifyOutboxRelease also catches lingering .partial files
  await fs.writeFile(path.join(root, outDir, 'stray.partial'), 'x');
  await assert.rejects(() => verifyOutboxRelease({ storage, jobId, outDir }), (err) => err.code === 'E805');

  await fs.rm(root, { recursive: true, force: true });
});

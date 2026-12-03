// Atomic release sealer & publish sentinel publisher (AGENT_05 §3.6, S-01, F-01 remediation).
//
// Guarantees for every production and verification release:
//  1. Every artifact recorded in {job_id}.release.json + {job_id}.release.json itself is re-read
//     from 07_OUTBOX_PUBLISHED/{job_id}/ and cryptographically verified against its expected
//     SHA-256 digest before any publish sentinel is emitted.
//  2. Zero .partial files may exist inside 07_OUTBOX_PUBLISHED/{job_id}/.
//  3. {job_id}.publish.complete.json is written atomically inside 07_OUTBOX_PUBLISHED/{job_id}/
//     (per S-01 per-job bundle convention) AND strictly LAST at 07_OUTBOX_PUBLISHED/{job_id}.publish.complete.json
//     as the canonical bus-stage release seal.
//  4. When an external sync adapter / hook (`syncPublishSeal`) is attached, all bundle files are
//     synced first, followed by {job_id}/{job_id}.publish.complete.json, and finally
//     07_OUTBOX_PUBLISHED/{job_id}.publish.complete.json strictly last.
import { ARTIFACTS, BUS, BusError, join, sha256Hex, writeSentinel } from '@book-factory/bus-protocol';

/**
 * Verify all outbox bundle artifacts on storage against {job_id}.release.json before sealing.
 */
export async function verifyOutboxRelease({ storage, jobId, outDir = ARTIFACTS.outboxDir(jobId), expectedReleaseSha256 = null }) {
  const entries = await storage.list(outDir);
  const partials = entries.filter((e) => !e.isDir && e.name.endsWith('.partial'));
  if (partials.length > 0) {
    throw new BusError('E805', `outbox contains unpromoted .partial file(s): ${partials.map((p) => p.name).join(', ')}`);
  }

  const relName = `${jobId}.release.json`;
  const relPath = join(outDir, relName);
  if (!(await storage.exists(relPath))) {
    throw new BusError('E805', `missing ${relName} in ${outDir}`);
  }
  const relBytes = await storage.readBytes(relPath);
  const actualRelSha = sha256Hex(relBytes);
  if (expectedReleaseSha256 && actualRelSha !== expectedReleaseSha256) {
    throw new BusError('E805', `${relName} sha256 mismatch (${actualRelSha.slice(0, 12)} != ${expectedReleaseSha256.slice(0, 12)})`);
  }

  let release;
  try {
    release = JSON.parse(relBytes.toString('utf8'));
  } catch (err) {
    throw new BusError('E805', `unparseable ${relName}: ${err.message}`);
  }

  const verified = [];
  for (const item of release.artifacts ?? []) {
    const p = join(outDir, item.name);
    if (!(await storage.exists(p))) {
      throw new BusError('E805', `outbox artifact missing before seal: ${item.name}`);
    }
    const bytes = await storage.readBytes(p);
    const sha = sha256Hex(bytes);
    if (sha !== item.sha256) {
      throw new BusError('E805', `outbox artifact sha256 mismatch for ${item.name} (${sha.slice(0, 12)} != ${String(item.sha256).slice(0, 12)})`);
    }
    verified.push({ name: item.name, rel: `${jobId}/${item.name}`, sha256: sha, bytes: bytes.length, governed: Boolean(item.governed) });
  }
  verified.push({ name: relName, rel: `${jobId}/${relName}`, sha256: actualRelSha, bytes: relBytes.length, governed: true });
  return { release, releaseSha256: actualRelSha, verified };
}

/**
 * Seal a verified outbox release by writing {job_id}.publish.complete.json inside
 * 07_OUTBOX_PUBLISHED/{job_id}/ (S-01) and strictly LAST at 07_OUTBOX_PUBLISHED/{job_id}.publish.complete.json,
 * then invoking any configured remote bus sync hook in strict bundle -> inner-seal -> root-seal order.
 */
export async function sealOutboxRelease({
  storage, jobId, written, releaseSha256, profile, governedCount, writtenAt, syncHook = null,
}) {
  const outDir = ARTIFACTS.outboxDir(jobId);
  const check = await verifyOutboxRelease({ storage, jobId, outDir, expectedReleaseSha256: releaseSha256 });
  if (written && check.verified.length !== written.length) {
    throw new BusError('E805', `outbox artifact count mismatch: verified ${check.verified.length}, expected ${written.length}`);
  }

  const artifacts = (written ?? check.verified).map((f) => f.rel);
  const extra = {
    release_sha256: check.releaseSha256,
    gate_status: 'PASS',
    bundle_profile: profile,
    governed_artifacts: governedCount,
    storefront_artifacts: artifacts.length - governedCount,
  };

  // Build deterministic sentinel payload verified against on-storage bytes; write S-01 inner copy
  // first and stage-level 07_OUTBOX_PUBLISHED/{job_id}.publish.complete.json strictly LAST.
  const shaMap = {};
  for (const rel of artifacts) {
    shaMap[rel] = sha256Hex(await storage.readBytes(join(BUS.outbox, rel)));
  }
  const sentinelDoc = {
    job_id: jobId,
    stage: 'publish',
    artifacts,
    sha256: shaMap,
    written_at: writtenAt,
    producer: 'AGENT_05',
    ...extra,
  };
  const sentinelBytes = Buffer.from(JSON.stringify(sentinelDoc, null, 2) + '\n', 'utf8');
  const sentinelSha = sha256Hex(sentinelBytes);

  const innerSentinelPath = join(outDir, `${jobId}.publish.complete.json`);
  const rootSentinelPath = join(BUS.outbox, `${jobId}.publish.complete.json`);

  // 1. S-01 per-job bundle seal inside 07_OUTBOX_PUBLISHED/{job_id}/
  await storage.writeAtomic(innerSentinelPath, sentinelBytes);

  // 2. Canonical stage-level release seal strictly LAST at 07_OUTBOX_PUBLISHED/{job_id}.publish.complete.json
  const rootSentinel = await writeSentinel(storage, {
    jobId,
    stage: 'publish',
    artifacts,
    producer: 'AGENT_05',
    writtenAt,
    extra,
  });

  // 3. Re-read both seals and assert cryptographic parity.
  const innerBack = sha256Hex(await storage.readBytes(innerSentinelPath));
  const rootBack = sha256Hex(await storage.readBytes(rootSentinelPath));
  if (innerBack !== sentinelSha || rootBack !== sentinelSha) {
    throw new BusError('E805', `publish sentinel post-write verification failed (${innerBack.slice(0, 12)} / ${rootBack.slice(0, 12)})`);
  }

  // 4. Optional remote Drive sync adapter: sync all bundle files first, inner S-01 seal second-to-last,
  //    and stage-level {job_id}.publish.complete.json strictly LAST.
  const hook = syncHook ?? (typeof storage.syncPublishSeal === 'function' ? storage.syncPublishSeal.bind(storage) : null);
  if (hook) {
    await hook({
      jobId,
      bundlePaths: artifacts.map((rel) => join(BUS.outbox, rel)),
      innerSentinelPath,
      rootSentinelPath,
      sentinelSha256: sentinelSha,
      orderedSyncPlan: [
        ...artifacts.map((rel) => join(BUS.outbox, rel)),
        innerSentinelPath,
        rootSentinelPath,
      ],
    });
  }

  return {
    doc: rootSentinel.doc,
    path: rootSentinelPath,
    innerPath: innerSentinelPath,
    sha256: sentinelSha,
  };
}

// Stage completion sentinels (ARCHITECTURE.md §4.3):
//   {job_id, stage, artifacts[], sha256{}, written_at, producer}
// Written LAST via the same .partial -> rename protocol. Consumers act only on
// sentinel presence and must verify every referenced artifact's sha256.
import { sha256Hex } from './hash.mjs';
import { STAGE_FOLDER, sentinelPath, join } from './paths.mjs';

export async function writeSentinel(storage, { jobId, stage, artifacts, producer, writtenAt, extra = {} }) {
  const folder = STAGE_FOLDER[stage];
  const sha = {};
  for (const name of artifacts) sha[name] = sha256Hex(await storage.readBytes(join(folder, name)));
  const doc = { job_id: jobId, stage, artifacts: [...artifacts], sha256: sha, written_at: writtenAt, producer, ...extra };
  const res = await storage.writeAtomic(sentinelPath(jobId, stage), JSON.stringify(doc, null, 2) + '\n');
  return { doc, ...res };
}

export async function readSentinel(storage, jobId, stage) {
  const p = sentinelPath(jobId, stage);
  if (!(await storage.exists(p))) return null;
  return storage.readJson(p);
}

// -> { ok, missing[], mismatched[{name, expected, actual}], bytes: Map(name -> Buffer) }
export async function verifySentinel(storage, sentinel) {
  const folder = STAGE_FOLDER[sentinel.stage];
  const missing = [];
  const mismatched = [];
  const bytes = new Map();
  for (const name of sentinel.artifacts ?? []) {
    const p = join(folder, name);
    if (!(await storage.exists(p))) { missing.push(name); continue; }
    const b = await storage.readBytes(p);
    const actual = sha256Hex(b);
    bytes.set(name, b);
    if (sentinel.sha256?.[name] && sentinel.sha256[name] !== actual) mismatched.push({ name, expected: sentinel.sha256[name], actual });
  }
  return { ok: missing.length === 0 && mismatched.length === 0, missing, mismatched, bytes };
}

// Idempotent re-run helper: delete ONLY {job_id}.* entries the agent owns in its stage folder.
export async function deleteOwnArtifacts(storage, folder, jobId, { includeDirs = true } = {}) {
  const removed = [];
  for (const e of await storage.list(folder)) {
    if ((e.name.startsWith(`${jobId}.`) || (includeDirs && e.isDir && e.name === jobId))) {
      await storage.delete(e.path);
      removed.push(e.name);
    }
  }
  return removed;
}

// Job manifest store: 03_PIPELINE_PACKAGES/tray3-orchestrator/jobs/{job_id}.job-manifest.json
//
// Enforces, on EVERY write:
//  - field ownership (AGENT_05 §2.3.4, ARCHITECTURE §5): only AGENT_05 mutates state, priority,
//    drive.*, review_decision, qa; workers mutate only lock, retries[own stage], artifacts (append,
//    own stage), versions (own hash fields) and append to history; HUMAN_OPERATOR sets review_decision.
//  - append-only history and artifacts (byte-exact prefix preserved)
//  - ratified job-manifest.schema.json validity
//  - single writer per mutation via an exclusive mutex file, then .partial -> rename promotion.
import { randomBytes } from 'node:crypto';
import { canonicalJson } from './hash.mjs';
import { isoSeconds } from './clock.mjs';
import { BusError } from './errors.mjs';
import { ORCH, AGENT_STAGE, manifestPath, manifestMutexPath, JOB_ID_RE } from './paths.mjs';

export const LEASE_MINUTES = 15;
export const HEARTBEAT_MINUTES = 5;
export const STEAL_AFTER_EXPIRY_MINUTES = 2;

const WORKER_AGENTS = new Set(['AGENT_01', 'AGENT_02', 'AGENT_03', 'AGENT_04', 'AGENT_06']);
const WORKER_TOP_FIELDS = new Set(['lock', 'retries', 'artifacts', 'history', 'updated_at', 'versions']);
const VERSION_FIELDS_BY_AGENT = {
  AGENT_01: ['dataset_hash'],
  AGENT_02: ['theme_pack_id', 'theme_pack_version'],
  AGENT_03: ['theme_hash', 'composed_hash'],
  AGENT_04: ['rendered_hash'],
  AGENT_06: [],
};

const same = (a, b) => canonicalJson(a ?? null) === canonicalJson(b ?? null);
const changedKeys = (a = {}, b = {}) => [...new Set([...Object.keys(a ?? {}), ...Object.keys(b ?? {})])].filter((k) => !same(a?.[k], b?.[k]));

export function leaseActive(lock, now) {
  return !!lock && new Date(lock.lease_expires_at).getTime() > new Date(now).getTime();
}
export function leaseStealable(lock, now, stealAfterMinutes = STEAL_AFTER_EXPIRY_MINUTES) {
  return !lock || new Date(now).getTime() >= new Date(lock.lease_expires_at).getTime() + stealAfterMinutes * 60_000;
}

export class OwnershipViolation extends BusError {
  constructor(actor, detail) { super('E803', `ownership violation by ${actor}: ${detail}`); this.name = 'OwnershipViolation'; }
}

export function enforceOwnership(actor, before, after, now) {
  // Append-only history and artifacts for everyone.
  for (const key of ['history', 'artifacts']) {
    const b = before?.[key] ?? [];
    const a = after?.[key] ?? [];
    if (a.length < b.length || !same(a.slice(0, b.length), b)) throw new OwnershipViolation(actor, `${key} is append-only`);
    for (const entry of a.slice(b.length)) {
      if (key === 'history' && entry.actor !== actor && actor !== 'AGENT_05') throw new OwnershipViolation(actor, `history entry actor ${entry.actor} != ${actor}`);
      if (key === 'artifacts' && actor !== 'AGENT_05' && entry.written_by !== actor) throw new OwnershipViolation(actor, `artifact written_by ${entry.written_by} != ${actor}`);
      if (key === 'artifacts' && actor !== 'AGENT_05' && entry.stage !== AGENT_STAGE[actor]) throw new OwnershipViolation(actor, `artifact stage ${entry.stage} not owned by ${actor}`);
    }
  }
  if (!before) return; // creation is validated separately (AGENT_05 only)
  const top = changedKeys(before, after);
  if (actor === 'AGENT_05' || actor === 'MASTER_ORCHESTRATOR') {
    // AGENT_05 may only revoke/steal a worker lease (set null), never forge one.
    if (top.includes('lock') && after.lock !== null && after.lock !== undefined) throw new OwnershipViolation(actor, 'AGENT_05 may only revoke leases (lock -> null)');
    return;
  }
  if (actor === 'HUMAN_OPERATOR') {
    const bad = top.filter((k) => !['review_decision', 'history', 'updated_at'].includes(k));
    if (bad.length) throw new OwnershipViolation(actor, `operator may only set review_decision (touched ${bad.join(', ')})`);
    return;
  }
  if (!WORKER_AGENTS.has(actor)) throw new OwnershipViolation(actor, 'unknown actor');
  const bad = top.filter((k) => !WORKER_TOP_FIELDS.has(k));
  if (bad.length) throw new OwnershipViolation(actor, `workers may not mutate ${bad.join(', ')}`);
  const stage = AGENT_STAGE[actor];
  if (top.includes('retries')) {
    const rk = changedKeys(before.retries, after.retries);
    if (rk.some((k) => k !== stage)) throw new OwnershipViolation(actor, `retries.${rk.join(',')} not owned`);
    if (!same(before.retries?.[stage]?.next_retry_at, after.retries?.[stage]?.next_retry_at)) throw new OwnershipViolation(actor, 'next_retry_at is AGENT_05 scheduling metadata');
  }
  if (top.includes('versions')) {
    const vk = changedKeys(before.versions, after.versions);
    const allowed = VERSION_FIELDS_BY_AGENT[actor] ?? [];
    const illegal = vk.filter((k) => !allowed.includes(k));
    if (illegal.length) throw new OwnershipViolation(actor, `versions.${illegal.join(',')} not owned`);
  }
  if (top.includes('lock')) {
    const held = before.lock;
    const next = after.lock;
    if (held && held.owner_agent !== actor && !leaseStealable(held, now)) throw new BusError('E402', `lease held by ${held.owner_agent} until ${held.lease_expires_at}`);
    if (held && held.owner_agent === actor && next && next.token !== held.token) throw new OwnershipViolation(actor, 'lease token mismatch on heartbeat');
    if (next && next.owner_agent !== actor) throw new OwnershipViolation(actor, 'cannot assign a lease to another agent');
  }
}

export class ManifestStore {
  constructor({ storage, schemas, clock, mutexTtlMs = 30_000, mutexWaitMs = 15_000, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) }) {
    Object.assign(this, { storage, schemas, clock, mutexTtlMs, mutexWaitMs, sleep });
  }

  path(jobId) { return manifestPath(jobId); }
  async exists(jobId) { return this.storage.exists(manifestPath(jobId)); }

  async list() {
    const entries = await this.storage.list(ORCH.jobs);
    return entries.filter((e) => !e.isDir && e.name.endsWith('.job-manifest.json')).map((e) => e.name.replace('.job-manifest.json', '')).filter((id) => JOB_ID_RE.test(id)).sort();
  }

  async read(jobId) {
    let doc;
    try { doc = await this.storage.readJson(manifestPath(jobId)); } catch (err) { throw new BusError('E801', `manifest ${jobId} missing or unparseable`, { cause: err }); }
    const r = this.schemas.validate('jobManifest', doc);
    if (!r.valid) throw new BusError('E801', `manifest ${jobId} corrupt: ${r.errors.slice(0, 4).join('; ')}`, { evidence: r.errors });
    return doc;
  }

  async readAll() {
    const out = [];
    for (const id of await this.list()) out.push(await this.read(id));
    return out;
  }

  async withMutex(jobId, owner, fn) {
    const p = manifestMutexPath(jobId);
    const token = randomBytes(8).toString('hex');
    const deadline = Date.now() + this.mutexWaitMs;
    for (;;) {
      try {
        await this.storage.createExclusive(p, JSON.stringify({ owner, token, expires_at_ms: Date.now() + this.mutexTtlMs }));
        break;
      } catch (err) {
        if (err.code !== 'EEXIST') throw err;
        let held = null;
        try { held = JSON.parse(await this.storage.readText(p)); } catch { /* racing delete */ }
        if (held && held.expires_at_ms < Date.now()) { await this.storage.delete(p); continue; }
        if (Date.now() > deadline) throw new BusError('E402', `manifest mutex for ${jobId} held by ${held?.owner ?? 'unknown'}`);
        await this.sleep(25 + Math.random() * 75);
      }
    }
    try { return await fn(); } finally {
      try { const held = JSON.parse(await this.storage.readText(p)); if (held.token === token) await this.storage.delete(p); } catch { /* already gone */ }
    }
  }

  // Idempotent mint: an existing manifest is returned untouched (AGENT_05 §4.3).
  async create(manifest) {
    return this.withMutex(manifest.job_id, 'AGENT_05', async () => {
      if (await this.exists(manifest.job_id)) return { manifest: await this.read(manifest.job_id), created: false };
      enforceOwnership('AGENT_05', null, manifest, this.clock.now());
      this.schemas.assert('jobManifest', manifest, `manifest ${manifest.job_id}`);
      await this.storage.writeAtomic(manifestPath(manifest.job_id), JSON.stringify(manifest, null, 2) + '\n');
      return { manifest, created: true };
    });
  }

  // fn(draft) mutates a deep copy; return value ignored unless an object (replacement).
  async mutate(jobId, actor, fn) {
    return this.withMutex(jobId, actor, async () => {
      const before = await this.read(jobId);
      const draft = structuredClone(before);
      const replaced = await fn(draft, before);
      const after = replaced && typeof replaced === 'object' ? replaced : draft;
      if (same(before, after)) return before;
      after.updated_at = isoSeconds(this.clock.now());
      enforceOwnership(actor, before, after, this.clock.now());
      this.schemas.assert('jobManifest', after, `manifest ${jobId} after ${actor} mutation`);
      await this.storage.writeAtomic(manifestPath(jobId), JSON.stringify(after, null, 2) + '\n');
      return after;
    });
  }
}

// ---- Worker lease protocol (15 min lease, 5 min heartbeat, steal after expiry + 2 min) ----

export async function acquireLease(store, jobId, agent, { stage = AGENT_STAGE[agent], expectStates = null } = {}) {
  const token = randomBytes(12).toString('hex');
  const now = store.clock.now();
  const m = await store.mutate(jobId, agent, (d) => {
    if (expectStates && !expectStates.includes(d.state)) throw new BusError('E402', `job ${jobId} is ${d.state}; ${agent} may lease only in ${expectStates.join('/')}`);
    if (d.lock && d.lock.owner_agent !== agent && !leaseStealable(d.lock, now)) throw new BusError('E402', `lease held by ${d.lock.owner_agent} until ${d.lock.lease_expires_at}`);
    d.lock = {
      owner_agent: agent,
      acquired_at: isoSeconds(now),
      lease_expires_at: isoSeconds(now.getTime() + LEASE_MINUTES * 60_000),
      token,
      stage,
    };
  });
  return { token, lock: m.lock, manifest: m };
}

export async function heartbeatLease(store, jobId, agent, token) {
  const now = store.clock.now();
  return store.mutate(jobId, agent, (d) => {
    if (!d.lock || d.lock.owner_agent !== agent || d.lock.token !== token) throw new BusError('E804', `${agent} lost lease on ${jobId}`);
    d.lock.lease_expires_at = isoSeconds(now.getTime() + LEASE_MINUTES * 60_000);
  });
}

// Release the lease, optionally applying final worker mutations (artifacts, retries, versions) atomically.
export async function releaseLease(store, jobId, agent, token, finalize = null) {
  return store.mutate(jobId, agent, async (d) => {
    if (!d.lock || d.lock.owner_agent !== agent || d.lock.token !== token) throw new BusError('E804', `${agent} cannot release lease on ${jobId}: not holder`);
    if (finalize) await finalize(d);
    d.lock = null;
  });
}

// Initial retry ledger. Schema defect S-01: retry_state.last_error_at is required and,
// because its $ref targets a non-null timestamp, may not be null. The ledger epoch
// (manifest created_at) is recorded instead; last_error_code === null is the authoritative
// "no error" signal.
export function emptyRetryState(epochIso) {
  return { count: 0, max_attempts: 3, last_error_code: null, last_error_at: epochIso };
}

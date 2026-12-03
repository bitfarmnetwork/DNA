// Shared protocol harness for the Tray 1/2 REFERENCE TEST DOUBLES.
//
// These are NOT the production AGENT_01..04 runtimes (Phase 1/2 Master Prompts pending). They exist
// so AGENT_05/AGENT_06 can be integration-tested end-to-end over the real bus protocol: lease
// acquisition, .partial->rename promotion, sentinels written last, schema-valid outputs, artifact
// registration, failure signalling via retries.{stage}.last_error_* and quarantine reports.
import {
  acquireLease, releaseLease, writeSentinel, deleteOwnArtifacts, STAGE_FOLDER, PACKAGE_DIR, join, sha256Hex, BusError, JsonlLogger, severityOf,
} from '@book-factory/bus-protocol';

export const HARNESS_VERSION = 'reference-workers@1.0.0';
export const HARNESS_ROOT = '03_PIPELINE_PACKAGES/tray3-orchestrator/test/harness/runtime';

export function harnessLogger(ctx, agent, jobId) {
  return new JsonlLogger({ storage: ctx.storage, agent, clock: ctx.clock, files: [join(HARNESS_ROOT, agent, 'logs', `${jobId}.log`)] });
}

// Fault injection: options.faults = { AGENT_04: ['E706', ...] } consumed one per run;
// options.crash = { AGENT_04: n } simulates n silent crashes while holding the lease.
function takeFault(ctx, agent) {
  const q = ctx.options?.faults?.[agent];
  return Array.isArray(q) && q.length ? q.shift() : null;
}
function takeCrash(ctx, agent) {
  const c = ctx.options?.crash;
  if (c?.[agent] > 0) { c[agent] -= 1; return true; }
  return false;
}

export async function registerArtifacts(d, storage, { stage, agent, names, schemaRefs = {}, at }) {
  for (const name of names) {
    const p = join(STAGE_FOLDER[stage], name);
    d.artifacts.push({ artifact_name: name, stage, drive_file_id: await storage.fileId(p), sha256: sha256Hex(await storage.readBytes(p)), schema_ref: schemaRefs[name] ?? null, written_at: at, written_by: agent });
  }
}

/**
 * Run fn under a stage lease with the full worker protocol.
 * fn(ctx) -> { artifacts: [stage-relative names], sentinelExtra, versions: {...}, note, register?: [names] }
 */
export async function runStage(ctx, { agent, stage, jobId, onLeaseAcquired, fn }) {
  const store = ctx.orchestrator.store;
  const S = { extract: 'EXTRACT', validate: 'VALIDATE', compose: 'COMPOSE', render: 'RENDER' }[stage];
  const running = { extract: 'EXTRACTING', validate: 'VALIDATING', compose: 'COMPOSING', render: 'RENDERING' }[stage];
  const { token } = await acquireLease(store, jobId, agent, { stage, expectStates: [`QUEUED_${S}`, running] });
  if (onLeaseAcquired) await onLeaseAcquired();
  const log = harnessLogger(ctx, agent, jobId);
  if (takeCrash(ctx, agent)) { await log.warn('simulated_crash', { job_id: jobId, detail: 'worker exits holding the lease (fault injection)' }); return { ok: false, code: 'CRASH' }; }
  try {
    const fault = takeFault(ctx, agent);
    if (fault) throw new BusError(fault, 'injected transient fault (harness fault injection)');
    await deleteOwnArtifacts(ctx.storage, STAGE_FOLDER[stage], jobId); // idempotent re-run: own namespace only
    const res = await fn({ ...ctx, log, jobId, agent, stage });
    const sentinel = await writeSentinel(ctx.storage, { jobId, stage, artifacts: res.artifacts, producer: agent, writtenAt: ctx.clock.iso(), extra: { simulated: true, harness: HARNESS_VERSION, ...(res.sentinelExtra ?? {}) } });
    await releaseLease(store, jobId, agent, token, async (d) => {
      const at = ctx.clock.iso();
      await registerArtifacts(d, ctx.storage, { stage, agent, names: [...(res.register ?? res.artifacts.filter((a) => !a.includes('/'))), `${jobId}.${stage}.complete.json`], schemaRefs: res.schemaRefs ?? {}, at });
      Object.assign(d.versions, res.versions ?? {});
      d.history.push({ at, actor: agent, to_state: d.state, note: `[${HARNESS_VERSION}] ${res.note ?? `${stage} complete`}`.slice(0, 1500) });
    });
    await log.info('stage_complete', { job_id: jobId, detail: res.note, artifacts: res.artifacts.length, sentinel_sha: sha256Hex(JSON.stringify(sentinel.doc)).slice(0, 12) });
    return { ok: true };
  } catch (err) {
    const code = err instanceof BusError ? err.code : 'E706';
    const detail = (err.detail ?? err.message ?? String(err)).slice(0, 400);
    await log.error('stage_failed', { job_id: jobId, code, detail });
    const q = { job_id: jobId, agent, code, severity: severityOf(code), detail, evidence: err.evidence ?? null, timestamp: ctx.clock.iso(), ...(err.routeUpstream ? { route_upstream: true } : {}) };
    if (severityOf(code) !== 'RETRYABLE' || err.routeUpstream) await ctx.storage.writeAtomic(join(PACKAGE_DIR[agent], 'quarantine', jobId, 'quarantine-report.json'), JSON.stringify(q, null, 2) + '\n');
    await releaseLease(store, jobId, agent, token, (d) => {
      d.retries[stage].last_error_code = code;
      d.retries[stage].last_error_at = ctx.clock.iso();
      d.history.push({ at: ctx.clock.iso(), actor: agent, to_state: d.state, note: `[${HARNESS_VERSION}] ${code} ${detail}`.slice(0, 1500) });
    });
    return { ok: false, code };
  }
}

export const normText = (s) => String(s ?? '').normalize('NFC').replace(/\r\n?/g, '\n').replace(/[​-‍﻿]/g, '').replace(/\n{3,}/g, '\n\n').replace(/[ \t]+$/gm, '').trim();
export const escapeHtml = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

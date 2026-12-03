// AGENT_03 lease-holding bus worker adapter (ARCHITECTURE §5, AGENT_03_DIRECTIVE §2.3).
import {
  acquireLease, heartbeatLease, releaseLease, BUS, PACKAGE_DIR, HEARTBEAT_MINUTES, BusError, JsonlLogger, sha256Hex, join,
} from '@book-factory/bus-protocol';
import { DESIGNER_ENGINE, DESIGNER_VERSION, runComposition, quarantineDesignerFailure } from './designer.mjs';

export async function runDesignerJob({
  storage, store, schemas, clock, jobId, themeRoots, logger = null, onLeaseAcquired = null, heartbeatMs = HEARTBEAT_MINUTES * 60_000,
}) {
  const log = logger ?? new JsonlLogger({ storage, agent: 'AGENT_03', clock, files: [join(PACKAGE_DIR.AGENT_03, 'logs', `${jobId}.log`)] });
  const { token } = await acquireLease(store, jobId, 'AGENT_03', { stage: 'compose', expectStates: ['QUEUED_COMPOSE', 'COMPOSING'] });
  if (onLeaseAcquired) await onLeaseAcquired();
  const timer = setInterval(() => { heartbeatLease(store, jobId, 'AGENT_03', token).catch(() => {}); }, heartbeatMs);
  timer.unref?.();

  try {
    const out = await runComposition({ storage, schemas, clock, jobId, themeRoots, logger: log });
    await releaseLease(store, jobId, 'AGENT_03', token, async (d) => {
      const at = clock.iso();
      for (const name of out.registeredNames) {
        const p = join(BUS.composed, name);
        d.artifacts.push({
          artifact_name: name,
          stage: 'compose',
          drive_file_id: await storage.fileId(p),
          sha256: sha256Hex(await storage.readBytes(p)),
          schema_ref: null,
          written_at: at,
          written_by: 'AGENT_03',
        });
      }
      d.versions.theme_hash = out.themeHash;
      d.versions.composed_hash = out.composedHash;
      d.history.push({ at, actor: 'AGENT_03', to_state: d.state, note: out.note.slice(0, 1500) });
    });
    return { ok: true, ...out };
  } catch (err) {
    const code = err instanceof BusError ? err.code : 'E602';
    const detail = (err.detail ?? err.message ?? String(err)).slice(0, 400);
    await log.error('compose_failed', { job_id: jobId, code, detail });
    await quarantineDesignerFailure({ storage, clock, jobId, code, detail, evidence: err.evidence ?? null }).catch(() => {});
    await releaseLease(store, jobId, 'AGENT_03', token, (d) => {
      d.retries.compose.last_error_code = code;
      d.retries.compose.last_error_at = clock.iso();
      d.history.push({
        at: clock.iso(),
        actor: 'AGENT_03',
        to_state: d.state,
        note: `[${DESIGNER_ENGINE}@${DESIGNER_VERSION}] ${code} ${detail}`.slice(0, 1500),
      });
    }).catch(() => {});
    return { ok: false, code, error: err };
  } finally {
    clearInterval(timer);
  }
}

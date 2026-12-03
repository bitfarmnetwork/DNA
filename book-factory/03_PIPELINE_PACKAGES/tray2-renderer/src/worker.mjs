// AGENT_04 lease-holding bus worker adapter (ARCHITECTURE §5, AGENT_04_DIRECTIVE §2.3).
import {
  acquireLease, heartbeatLease, releaseLease, BUS, PACKAGE_DIR, HEARTBEAT_MINUTES, BusError, JsonlLogger, sha256Hex, join,
} from '@book-factory/bus-protocol';
import { RENDERER_ENGINE, RENDERER_VERSION, runRender, quarantineRenderFailure } from './renderer.mjs';

export async function runRendererJob({
  storage, store, schemas, clock, jobId, themeRoots, logger = null, onLeaseAcquired = null, heartbeatMs = HEARTBEAT_MINUTES * 60_000,
}) {
  const log = logger ?? new JsonlLogger({ storage, agent: 'AGENT_04', clock, files: [join(PACKAGE_DIR.AGENT_04, 'logs', `${jobId}.log`)] });
  const { token } = await acquireLease(store, jobId, 'AGENT_04', { stage: 'render', expectStates: ['QUEUED_RENDER', 'RENDERING'] });
  if (onLeaseAcquired) await onLeaseAcquired();
  const timer = setInterval(() => { heartbeatLease(store, jobId, 'AGENT_04', token).catch(() => {}); }, heartbeatMs);
  timer.unref?.();

  try {
    const out = await runRender({ storage, schemas, clock, jobId, themeRoots, logger: log });
    await releaseLease(store, jobId, 'AGENT_04', token, async (d) => {
      const at = clock.iso();
      for (const name of out.registeredNames) {
        const p = join(BUS.rendered, name);
        d.artifacts.push({
          artifact_name: name,
          stage: 'render',
          drive_file_id: await storage.fileId(p),
          sha256: sha256Hex(await storage.readBytes(p)),
          schema_ref: null,
          written_at: at,
          written_by: 'AGENT_04',
        });
      }
      d.versions.rendered_hash = {
        'full-colour': out.editions['full-colour'].sha256,
        'ink-saving': out.editions['ink-saving'].sha256,
      };
      d.history.push({ at, actor: 'AGENT_04', to_state: d.state, note: out.note.slice(0, 1500) });
    });
    return { ok: true, ...out };
  } catch (err) {
    const code = err instanceof BusError ? err.code : 'E706';
    const detail = (err.detail ?? err.message ?? String(err)).slice(0, 400);
    await log.error('render_failed', { job_id: jobId, code, detail });
    await quarantineRenderFailure({
      storage, clock, jobId, code, detail, evidence: err.evidence ?? null, routeUpstream: Boolean(err.routeUpstream),
    }).catch(() => {});
    await releaseLease(store, jobId, 'AGENT_04', token, (d) => {
      d.retries.render.last_error_code = code;
      d.retries.render.last_error_at = clock.iso();
      d.history.push({
        at: clock.iso(),
        actor: 'AGENT_04',
        to_state: d.state,
        note: `[${RENDERER_ENGINE}@${RENDERER_VERSION}] ${code} ${detail}`.slice(0, 1500),
      });
    }).catch(() => {});
    return { ok: false, code, error: err };
  } finally {
    clearInterval(timer);
  }
}

// AGENT_02 lease-holding bus worker adapter (ARCHITECTURE §5, AGENT_02_DIRECTIVE §2.3).
import {
  acquireLease, heartbeatLease, releaseLease, BUS, PACKAGE_DIR, HEARTBEAT_MINUTES, BusError, JsonlLogger, sha256Hex, join,
} from '@book-factory/bus-protocol';
import { EDITORIAL_ENGINE, EDITORIAL_VERSION, runEditorial, quarantineEditorialFailure } from './editorial.mjs';

export async function runEditorialJob({
  storage, store, schemas, clock, jobId, themeRoots, defaultThemeId = 'theme-template-neutral',
  logger = null, onLeaseAcquired = null, heartbeatMs = HEARTBEAT_MINUTES * 60_000,
}) {
  const log = logger ?? new JsonlLogger({ storage, agent: 'AGENT_02', clock, files: [join(PACKAGE_DIR.AGENT_02, 'logs', `${jobId}.log`)] });
  const { token } = await acquireLease(store, jobId, 'AGENT_02', { stage: 'validate', expectStates: ['QUEUED_VALIDATE', 'VALIDATING'] });
  if (onLeaseAcquired) await onLeaseAcquired();
  const timer = setInterval(() => { heartbeatLease(store, jobId, 'AGENT_02', token).catch(() => {}); }, heartbeatMs);
  timer.unref?.();

  try {
    const out = await runEditorial({ storage, schemas, clock, jobId, themeRoots, defaultThemeId, logger: log });
    await releaseLease(store, jobId, 'AGENT_02', token, async (d) => {
      const at = clock.iso();
      for (const name of out.registeredNames) {
        const p = join(BUS.validated, name);
        d.artifacts.push({
          artifact_name: name,
          stage: 'validate',
          drive_file_id: await storage.fileId(p),
          sha256: sha256Hex(await storage.readBytes(p)),
          schema_ref: out.schemaRefs[name] ?? null,
          written_at: at,
          written_by: 'AGENT_02',
        });
      }
      d.versions.theme_pack_id = out.themeId;
      d.versions.theme_pack_version = out.themeVersion;
      d.history.push({ at, actor: 'AGENT_02', to_state: d.state, note: out.note.slice(0, 1500) });
    });
    return { ok: true, ...out };
  } catch (err) {
    const code = err instanceof BusError ? err.code : 'E501';
    const detail = (err.detail ?? err.message ?? String(err)).slice(0, 400);
    await log.error('validate_failed', { job_id: jobId, code, detail });
    await quarantineEditorialFailure({ storage, clock, jobId, code, detail, evidence: err.evidence ?? null }).catch(() => {});
    await releaseLease(store, jobId, 'AGENT_02', token, (d) => {
      d.retries.validate.last_error_code = code;
      d.retries.validate.last_error_at = clock.iso();
      d.history.push({
        at: clock.iso(),
        actor: 'AGENT_02',
        to_state: d.state,
        note: `[${EDITORIAL_ENGINE}@${EDITORIAL_VERSION}] ${code} ${detail}`.slice(0, 1500),
      });
    }).catch(() => {});
    return { ok: false, code, error: err };
  } finally {
    clearInterval(timer);
  }
}

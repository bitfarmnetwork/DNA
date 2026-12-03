// AGENT_01 lease-holding bus worker adapter (ARCHITECTURE §5, AGENT_01_DIRECTIVE §2.3).
import {
  acquireLease, heartbeatLease, releaseLease, BUS, PACKAGE_DIR, HEARTBEAT_MINUTES, BusError, JsonlLogger, sha256Hex, join,
} from '@book-factory/bus-protocol';
import { ENGINE_NAME, ENGINE_VERSION } from './normalize.mjs';
import { runExtraction, quarantineExtractionFailure } from './extractor.mjs';

export async function runExtractorJob({
  storage, store, schemas, clock, jobId, logger = null, onLeaseAcquired = null, heartbeatMs = HEARTBEAT_MINUTES * 60_000,
}) {
  const log = logger ?? new JsonlLogger({ storage, agent: 'AGENT_01', clock, files: [join(PACKAGE_DIR.AGENT_01, 'logs', `${jobId}.log`)] });
  const { token } = await acquireLease(store, jobId, 'AGENT_01', { stage: 'extract', expectStates: ['QUEUED_EXTRACT', 'EXTRACTING'] });
  if (onLeaseAcquired) await onLeaseAcquired();
  const timer = setInterval(() => { heartbeatLease(store, jobId, 'AGENT_01', token).catch(() => {}); }, heartbeatMs);
  timer.unref?.();

  try {
    const out = await runExtraction({ storage, schemas, clock, jobId, logger: log });
    await releaseLease(store, jobId, 'AGENT_01', token, async (d) => {
      const at = clock.iso();
      for (const name of out.registeredNames) {
        const p = join(BUS.extracted, name);
        d.artifacts.push({
          artifact_name: name,
          stage: 'extract',
          drive_file_id: await storage.fileId(p),
          sha256: sha256Hex(await storage.readBytes(p)),
          schema_ref: out.schemaRefs[name] ?? null,
          written_at: at,
          written_by: 'AGENT_01',
        });
      }
      d.versions.dataset_hash = out.datasetHash;
      d.history.push({ at, actor: 'AGENT_01', to_state: d.state, note: out.note.slice(0, 1500) });
    });
    return { ok: true, ...out };
  } catch (err) {
    const code = err instanceof BusError ? err.code : 'E401';
    const detail = (err.detail ?? err.message ?? String(err)).slice(0, 400);
    await log.error('extract_failed', { job_id: jobId, code, detail });
    await quarantineExtractionFailure({
      storage, clock, jobId, code, detail, evidence: err.evidence ?? null, offendingFiles: err.offendingFiles ?? [],
    }).catch(() => {});
    await releaseLease(store, jobId, 'AGENT_01', token, (d) => {
      d.retries.extract.last_error_code = code;
      d.retries.extract.last_error_at = clock.iso();
      d.history.push({
        at: clock.iso(),
        actor: 'AGENT_01',
        to_state: d.state,
        note: `[${ENGINE_NAME}@${ENGINE_VERSION}] ${code} ${detail}`.slice(0, 1500),
      });
    }).catch(() => {});
    return { ok: false, code, error: err };
  } finally {
    clearInterval(timer);
  }
}

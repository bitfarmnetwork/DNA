// AGENT_06 as a bus worker: acquire the job lease, heartbeat, run the gate, register artifacts,
// release the lease (ARCHITECTURE §5, AGENT_06 §2.3). Never mutates state — AGENT_05 transitions
// QUEUED_QA -> QA_RUNNING on lease acquisition and QA_RUNNING -> verdict on sentinel arrival.
import {
  acquireLease, heartbeatLease, releaseLease, ARTIFACTS, BUS, SCHEMA_IDS, BusError, HEARTBEAT_MINUTES, sha256Hex, join,
} from '@book-factory/bus-protocol';
import { runQaGate, NotReadyError } from './runner.mjs';

export async function runQaJob({ storage, store, schemas, clock, jobId, logger = null, themeRoots, policy, rasterizer = null, onLeaseAcquired = null, heartbeatMs = HEARTBEAT_MINUTES * 60_000 }) {
  const { token } = await acquireLease(store, jobId, 'AGENT_06', { stage: 'qa', expectStates: ['QUEUED_QA', 'QA_RUNNING'] });
  if (onLeaseAcquired) await onLeaseAcquired();
  const timer = setInterval(() => { heartbeatLease(store, jobId, 'AGENT_06', token).catch(() => {}); }, heartbeatMs);
  timer.unref?.();
  try {
    const out = await runQaGate({ storage, jobId, clock, schemas, logger, themeRoots, policy, rasterizer });
    await releaseLease(store, jobId, 'AGENT_06', token, async (d) => {
      const at = clock.iso();
      for (const name of [`${jobId}.qa-report.json`, `${jobId}.qa.complete.json`]) {
        const p = join(BUS.qa, name);
        d.artifacts.push({
          artifact_name: name, stage: 'qa', drive_file_id: await storage.fileId(p), sha256: sha256Hex(await storage.readBytes(p)),
          schema_ref: name.endsWith('qa-report.json') ? SCHEMA_IDS.qaReport : null, written_at: at, written_by: 'AGENT_06',
        });
      }
      d.history.push({ at, actor: 'AGENT_06', to_state: d.state,
        note: `QA battery complete on ${out.report.editions.map((e) => `${e.edition_id}(${e.page_count}p)`).join(' + ')}: gate ${out.report.summary.gate_status}, ${out.report.summary.total_blockers} blocker(s), ${out.report.summary.total_warnings} warning(s), profile ${out.report.stress_profile}` });
    });
    return { ok: true, ...out };
  } catch (err) {
    const code = err instanceof BusError ? err.code : err instanceof NotReadyError ? 'E901' : 'E903';
    const detail = (err.detail ?? err.message ?? String(err)).slice(0, 300);
    await logger?.error('qa_job_failed', { job_id: jobId, code, detail });
    await releaseLease(store, jobId, 'AGENT_06', token, (d) => {
      // Workers record the failure; AGENT_05 increments retries.qa.count when it schedules a retry.
      const r = d.retries.qa;
      r.last_error_code = code;
      r.last_error_at = clock.iso();
      d.history.push({ at: clock.iso(), actor: 'AGENT_06', to_state: d.state, note: `QA could not issue a verdict: ${code} ${detail}` });
    }).catch(() => {});
    return { ok: false, code, error: err };
  } finally {
    clearInterval(timer);
  }
}

export { ARTIFACTS };

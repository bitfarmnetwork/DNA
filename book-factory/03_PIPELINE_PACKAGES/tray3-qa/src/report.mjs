// Gate derivation (AGENT_06 §3.5) and qa-report.schema.json assembly.
//  PASS            : no FAIL check on either edition AND total warnings <= 3
//  FAIL_RETRYABLE  : >= 1 blocker and EVERY blocker carries reroute_to (AGENT_02/03/04)
//  FAIL_MANUAL     : any blocker without a clear reroute, or warning budget exceeded
// WARN-status checks are non-blocking (a missing baseline must never fail the gate) but count
// toward the warning budget.
import { QA_AGENT } from './config.mjs';

const strip = ({ level, mergeKey, ...f }) => f;

export function mergeFindings(findings) {
  const out = [];
  const merged = new Map();
  for (const f of findings) {
    if (!f.mergeKey) { out.push(f); continue; }
    if (merged.has(f.mergeKey)) { merged.get(f.mergeKey).edition = null; continue; }
    const copy = { ...f };
    merged.set(f.mergeKey, copy);
    out.push(copy);
  }
  return out;
}

export function deriveGate(findings, { maxWarnings = 3 } = {}) {
  const blockers = findings.filter((f) => f.level === 'blocker');
  const warnings = findings.filter((f) => f.level === 'warning');
  let gate_status = 'PASS';
  let reason = 'all checks PASS on both editions; warnings within budget';
  if (blockers.length) {
    const manual = blockers.filter((b) => !b.reroute_to);
    gate_status = manual.length ? 'FAIL_MANUAL' : 'FAIL_RETRYABLE';
    reason = manual.length ? `${manual.length} blocker(s) without a clear reroute require human judgment` : 'all blockers have a remediation route';
  } else if (warnings.length > maxWarnings) {
    gate_status = 'FAIL_MANUAL';
    reason = `warning budget exceeded (${warnings.length} > ${maxWarnings})`;
  }
  return { gate_status, reason, blockers, warnings };
}

export function buildReport({ jobId, checkedAt, stressProfile, editions, findings, policy, approver = 'AGENT_06 automated preflight gate' }) {
  const all = mergeFindings(findings);
  const gate = deriveGate(all, policy);
  const pass = gate.gate_status === 'PASS';
  return {
    report: {
      report_version: '1.0.0',
      job_id: jobId,
      produced_by: QA_AGENT,
      checked_at: checkedAt,
      stress_profile: stressProfile,
      editions,
      summary: {
        gate_status: gate.gate_status,
        total_blockers: gate.blockers.length,
        total_warnings: gate.warnings.length,
        blockers: gate.blockers.map(strip),
        warnings: gate.warnings.map(strip),
      },
      // Schema defect S-01: approved_at may not be null; for FAIL verdicts it records the
      // signoff decision time while release_approved=false / approved_by=null carry the refusal.
      signoff: { release_approved: pass, approved_by: pass ? approver : null, approved_at: checkedAt },
    },
    gate,
  };
}

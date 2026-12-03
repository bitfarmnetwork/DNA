// Error taxonomy (ARCHITECTURE.md §9). Codes are namespaced per agent:
// AGENT_01 E1xx–E4xx, AGENT_02 E5xx, AGENT_03 E6xx, AGENT_04 E7xx, AGENT_05 E8xx, AGENT_06 E9xx.
export const SEVERITY = Object.freeze({
  RETRYABLE: 'RETRYABLE',
  FATAL_INPUT: 'FATAL_INPUT',
  FATAL_SYSTEM: 'FATAL_SYSTEM',
});

export const ERROR_CATALOG = Object.freeze({
  E101: ['AGENT_01', 'Unreadable container (corrupt ZIP/OOXML)', SEVERITY.FATAL_INPUT],
  E102: ['AGENT_01', 'Malformed XML inside container', SEVERITY.FATAL_INPUT],
  E103: ['AGENT_01', 'Password-protected/encrypted file', SEVERITY.FATAL_INPUT],
  E201: ['AGENT_01', 'Empty extraction (no blocks produced)', SEVERITY.FATAL_INPUT],
  E202: ['AGENT_01', 'No text layer (scanned PDF)', SEVERITY.FATAL_INPUT],
  E204: ['AGENT_01', 'Fully image-only PDF', SEVERITY.FATAL_INPUT],
  E205: ['AGENT_01', 'Unsupported JSON shape', SEVERITY.FATAL_INPUT],
  E301: ['AGENT_01', 'Size mismatch vs. Drive metadata', SEVERITY.FATAL_SYSTEM],
  E303: ['AGENT_01', 'SHA-256 checksum mismatch', SEVERITY.FATAL_SYSTEM],
  E401: ['AGENT_01', 'Drive quota / API failure', SEVERITY.RETRYABLE],
  E402: ['*', 'Lock contention', SEVERITY.RETRYABLE],
  E501: ['AGENT_02', 'Input checksum/schema mismatch', SEVERITY.FATAL_SYSTEM],
  E502: ['AGENT_02', 'No heading structure derivable', SEVERITY.FATAL_INPUT],
  E503: ['AGENT_02', 'Unresolved footnotes above threshold after repair pass', SEVERITY.FATAL_INPUT],
  E504: ['AGENT_02', 'Conflicting duplicate sections', SEVERITY.FATAL_INPUT],
  E505: ['AGENT_02', 'Irreconcilable language mixture', SEVERITY.FATAL_INPUT],
  E601: ['AGENT_03', 'Input schema/checksum mismatch', SEVERITY.FATAL_SYSTEM],
  E602: ['AGENT_03', 'Unresolved layout token after composition', SEVERITY.FATAL_SYSTEM],
  E603: ['AGENT_03', 'Theme Pack invalid or hash mismatch', SEVERITY.FATAL_INPUT],
  E604: ['AGENT_03', 'Character asset missing beyond fallback chain', SEVERITY.RETRYABLE],
  E605: ['AGENT_03', 'Unsupported trim configuration', SEVERITY.FATAL_INPUT],
  E701: ['AGENT_04', 'Bundle/sentinel checksum mismatch', SEVERITY.FATAL_SYSTEM],
  E702: ['AGENT_04', 'Required font file missing (embed = true)', SEVERITY.FATAL_INPUT],
  E703: ['AGENT_04', 'Defects persist after 3 fix iterations', SEVERITY.RETRYABLE],
  E704: ['AGENT_04', 'Edition page-count mismatch', SEVERITY.RETRYABLE],
  E705: ['AGENT_04', 'Nondeterministic pagination', SEVERITY.FATAL_SYSTEM],
  E706: ['AGENT_04', 'Engine crash / timeout', SEVERITY.RETRYABLE],
  E801: ['AGENT_05', 'Manifest missing/corrupt', SEVERITY.FATAL_SYSTEM],
  E802: ['AGENT_05', 'Sentinel references missing artifacts', SEVERITY.FATAL_SYSTEM],
  E803: ['AGENT_05', 'Illegal state transition requested', SEVERITY.FATAL_SYSTEM],
  E804: ['AGENT_05', 'Lease steal conflict', SEVERITY.RETRYABLE],
  E805: ['AGENT_05', 'Outbox assembly incomplete', SEVERITY.RETRYABLE],
  E901: ['AGENT_06', 'Rendered artifact missing/checksum mismatch', SEVERITY.FATAL_SYSTEM],
  E902: ['AGENT_06', 'PDF unparseable (cannot execute battery)', SEVERITY.FATAL_INPUT],
  E903: ['AGENT_06', 'Baseline environment failure (renderer for diff images)', SEVERITY.RETRYABLE],
});

export function severityOf(code) {
  return ERROR_CATALOG[code]?.[2] ?? SEVERITY.FATAL_SYSTEM;
}

export class BusError extends Error {
  constructor(code, detail, { evidence = null, cause } = {}) {
    super(`${code} ${ERROR_CATALOG[code]?.[1] ?? 'Unknown error'}: ${detail}`, cause ? { cause } : undefined);
    this.name = 'BusError';
    this.code = code;
    this.severity = severityOf(code);
    this.detail = detail;
    this.evidence = evidence;
  }
}

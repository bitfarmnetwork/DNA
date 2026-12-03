export const PASS = 'PASS';
export const WARN = 'WARN';
export const FAIL = 'FAIL';

export const otherEdition = (ed) => (ed === 'full-colour' ? 'ink-saving' : 'full-colour');
export const r1 = (x) => Math.round(x * 10) / 10;
export const r2 = (x) => Math.round(x * 100) / 100;
export const clip = (s, n = 300) => (String(s).length > n ? String(s).slice(0, n - 1) + '…' : String(s));

// Internal finding; `level` is stripped when written to the qa-report.
export function finding(code, edition, level, detail, { evidence = null, reroute = null, hint = null } = {}) {
  return { code, edition, level, detail: clip(detail, 2000), evidence: evidence === null ? null : clip(evidence, 2000), remediation_hint: hint === null ? null : clip(hint, 300), reroute_to: reroute };
}

export function statusOf(findings) {
  if (findings.some((f) => f.level === 'blocker')) return FAIL;
  if (findings.some((f) => f.level === 'warning')) return WARN;
  return PASS;
}

export function median(values) {
  const v = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (!v.length) return null;
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}

export function pageList(pages, max = 12) {
  const p = [...new Set(pages)].sort((a, b) => a - b);
  return p.length > max ? `${p.slice(0, max).join(', ')} … (+${p.length - max})` : p.join(', ');
}

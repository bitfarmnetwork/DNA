// Pure-logic tests: gate derivation (AGENT_06 §3.5) and stress profiles / sampling (§3.4).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deriveGate, mergeFindings, stressProfile, visualSample, colorSample, evenlySpaced } from '../../src/index.mjs';
import { spotCheckChapters } from '../../src/profiles.mjs';

const f = (code, level, reroute = null, extra = {}) => ({ code, edition: 'full-colour', level, detail: 'x', evidence: null, remediation_hint: null, reroute_to: reroute, ...extra });

test('gate: no findings -> PASS', () => assert.equal(deriveGate([]).gate_status, 'PASS'));
test('gate: <= 3 warnings still PASS', () => assert.equal(deriveGate([f('QAC-009', 'warning'), f('QAC-008', 'warning'), f('QAC-001', 'warning')]).gate_status, 'PASS'));
test('gate: 4 warnings exceed the budget -> FAIL_MANUAL', () => {
  const g = deriveGate([1, 2, 3, 4].map(() => f('QAC-001', 'warning')));
  assert.equal(g.gate_status, 'FAIL_MANUAL');
  assert.match(g.reason, /warning budget/);
});
test('gate: all blockers routed -> FAIL_RETRYABLE', () => assert.equal(deriveGate([f('QAC-004', 'blocker', 'AGENT_03'), f('QAC-005', 'blocker', 'AGENT_04')]).gate_status, 'FAIL_RETRYABLE'));
test('gate: any unrouted blocker -> FAIL_MANUAL', () => assert.equal(deriveGate([f('QAC-004', 'blocker', 'AGENT_03'), f('QAC-002', 'blocker', null)]).gate_status, 'FAIL_MANUAL'));
test('gate: a WARN never downgrades a FAIL (no forced pass)', () => assert.notEqual(deriveGate([f('QAC-011', 'blocker', 'AGENT_04'), f('QAC-009', 'warning')]).gate_status, 'PASS'));
test('mergeFindings collapses per-edition baseline-absent warnings into one edition:null finding', () => {
  const m = mergeFindings([f('QAC-009', 'warning', null, { mergeKey: 'baseline-absent' }), { ...f('QAC-009', 'warning', null, { mergeKey: 'baseline-absent' }), edition: 'ink-saving' }]);
  assert.equal(m.length, 1);
  assert.equal(m[0].edition, null);
});

test('stress profiles follow directive thresholds (<16 short, 16-300 standard, >300 long)', () => {
  assert.equal(stressProfile(8), 'short_book');
  assert.equal(stressProfile(15), 'short_book');
  assert.equal(stressProfile(16), 'standard');
  assert.equal(stressProfile(120), 'standard');
  assert.equal(stressProfile(300), 'standard');
  assert.equal(stressProfile(301), 'long_book');
});
test('visual sampling: short = every page, standard = every 5th + key pages, long = every 10th + last + spot chapters', () => {
  assert.deepEqual(visualSample('short_book', 12), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  assert.deepEqual(visualSample('standard', 24, { keyPages: [1, 4, 7] }), [1, 4, 6, 7, 11, 16, 21]);
  const long = visualSample('long_book', 320, { spot: [{ page: 37 }, { page: 288 }] });
  assert.ok(long.includes(1) && long.includes(11) && long.includes(320) && long.includes(37) && long.includes(288));
  assert.equal(long.filter((p) => (p - 1) % 10 === 0).length, 32);
});
test('colour sampling: >= 20 pages evenly spread incl. first/last, or all pages when fewer', () => {
  assert.equal(colorSample(12).length, 12);
  const s = colorSample(320);
  assert.equal(s.length, 20);
  assert.equal(s[0], 1);
  assert.equal(s[19], 320);
  assert.deepEqual(evenlySpaced(5, 20), [1, 2, 3, 4, 5]);
});
test('long_book spot checks: first + last + 10 seeded-random chapters, reproducible per seed', () => {
  const ch = Array.from({ length: 40 }, (_, i) => ({ title: `C${i + 1}`, page: 10 + i * 8 }));
  const a = spotCheckChapters(ch, 'job-x:full-colour');
  const b = spotCheckChapters(ch, 'job-x:full-colour');
  assert.equal(a.length, 12);
  assert.deepEqual(a, b);
  assert.equal(a[0].title, 'C1');
  assert.equal(a[a.length - 1].title, 'C40');
});

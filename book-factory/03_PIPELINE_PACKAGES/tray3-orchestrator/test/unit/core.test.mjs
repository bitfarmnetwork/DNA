// AGENT_05 core logic: state machine conformance, manifest ownership/append-only/leases/mutex,
// deterministic fingerprints, intake sniffing/hints/minting, remediation bounds, retry schedules.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import {
  createStorage, SchemaRegistry, ManifestStore, VirtualClock, acquireLease, heartbeatLease, releaseLease, emptyRetryState,
  datasetHash, canonicalJson, sha256Canonical, themeHash, stageBackoffMs, exponentialDelayMs, withBackoff, isTransientError, BusError,
} from '@book-factory/bus-protocol';
import { StateMachine, sniffMime, validateHints, mintJobId, canonicalJobId, fingerprint, planRemediation, loadConfig } from '../../src/index.mjs';

const mirror = createStorage({ kind: 'localfs', root: '/book-factory' });
const schemas = await SchemaRegistry.load(mirror, { compat: ['S-02'] });
const sm = await StateMachine.load(mirror);
const config = await loadConfig();

// ---------------- state machine ----------------
test('STATE_MACHINE v1.0.0: 27 states / 44 explicit + 2 wildcard transitions, mirrors job-manifest job_state enum exactly', async () => {
  assert.equal(sm.states.size, 27);
  assert.equal(sm.transitions.filter((t) => t.from !== '*').length, 44); // PHASE0 manifest count excludes the wildcards
  assert.equal(sm.transitions.filter((t) => t.from === '*').length, 2);
  const schema = JSON.parse(await fs.readFile('/book-factory/01_SCHEMA_CONTRACTS/job-manifest.schema.json', 'utf8'));
  assert.deepEqual([...sm.states.keys()].sort(), [...schema.$defs.job_state.enum].sort());
  for (const t of sm.transitions) { if (t.from !== '*') assert.ok(sm.states.has(t.from)); assert.ok(sm.states.has(t.to)); }
});
test('legal transitions resolve to their declared actor/trigger', () => {
  assert.equal(sm.assert('QUEUED_EXTRACT', 'EXTRACTING').actor, 'AGENT_01');
  assert.equal(sm.assert('QA_RUNNING', 'QA_PASSED').trigger, 'gate_verdict');
  assert.equal(sm.assert('RENDER_FAILED', 'QUEUED_COMPOSE', 'root_cause_upstream').guard.startsWith('recompose_required'), true);
  assert.equal(sm.assert('VALIDATING', 'QUARANTINED').trigger, 'integrity_breach'); // wildcard
});
test('illegal transitions are rejected with E803 (e.g. publishing outside QA_PASSED, QA retry to VALIDATE)', () => {
  for (const [f, t] of [['QUEUED_EXTRACT', 'PUBLISHED'], ['QA_FAILED_RETRYABLE', 'QUEUED_VALIDATE'], ['QA_RUNNING', 'MANUAL_REVIEW'], ['PUBLISHED', 'QUEUED_EXTRACT'], ['COMPOSED', 'QUEUED_COMPOSE']]) {
    assert.throws(() => sm.assert(f, t), (e) => e instanceof BusError && e.code === 'E803', `${f}->${t}`);
  }
  assert.ok(sm.isTerminal('PUBLISHED') && sm.isTerminal('QUARANTINED') && sm.isTerminal('CANCELLED') && !sm.isTerminal('MANUAL_REVIEW'));
});

// ---------------- manifest store ----------------
async function store() {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'bf-ms-'));
  await fs.cp('/book-factory/01_SCHEMA_CONTRACTS', path.join(root, '01_SCHEMA_CONTRACTS'), { recursive: true });
  const st = createStorage({ kind: 'localfs', root });
  const clock = new VirtualClock('2026-12-01T09:00:00Z');
  const s = new ManifestStore({ storage: st, schemas, clock });
  const now = clock.iso();
  const bus = Object.fromEntries(['inbox_raw', 'stage_extracted', 'stage_validated', 'stage_composed', 'stage_rendered', 'stage_qa_reports', 'outbox_published'].map((k, i) => [k, { path: `04_DRIVE_IO_BUS/0${i + 1}_STAGE_X/`, folder_id: `folder${i}abcdefgh` }]));
  const m = { manifest_version: '1.0.0', job_id: 'job-20261201-unit02', created_at: now, updated_at: now, state: 'QUEUED_EXTRACT', priority: 'normal', review_decision: null,
    drive: { root_folder_id: '1Ck60KiBphFIUYijXvnI5SdvVycKxDXlK', bus }, artifacts: [],
    versions: { dataset_hash: null, theme_pack_id: null, theme_pack_version: null, theme_hash: null, composed_hash: null, rendered_hash: { 'full-colour': null, 'ink-saving': null } },
    lock: null, retries: Object.fromEntries(['extract', 'validate', 'compose', 'render', 'qa'].map((k) => [k, emptyRetryState(now)])), qa: null,
    history: [{ at: now, actor: 'AGENT_05', to_state: 'QUEUED_EXTRACT', note: 'unit fixture' }] };
  await s.create(m);
  return { s, clock, id: m.job_id };
}
test('mint is idempotent: creating an existing manifest returns it untouched', async () => {
  const { s, id } = await store();
  const again = await s.create({ ...(await s.read(id)), priority: 'rush' });
  assert.equal(again.created, false);
  assert.equal((await s.read(id)).priority, 'normal');
});
test('ownership: workers cannot mutate state/priority/drive/qa/review_decision', async () => {
  const { s, id } = await store();
  for (const f of [(d) => { d.state = 'PUBLISHED'; }, (d) => { d.priority = 'rush'; }, (d) => { d.qa = { gate_status: 'PASS', report_artifact: 'x', checked_at: '2026-12-01T09:00:00Z' }; }, (d) => { d.review_decision = 'cancel'; }]) {
    await assert.rejects(() => s.mutate(id, 'AGENT_03', f), (e) => e.code === 'E803');
  }
});
test('ownership: history and artifacts are append-only for everyone, incl. AGENT_05', async () => {
  const { s, id } = await store();
  await assert.rejects(() => s.mutate(id, 'AGENT_05', (d) => { d.history[0].note = 'rewritten'; }), /append-only/);
  await assert.rejects(() => s.mutate(id, 'AGENT_05', (d) => { d.history = []; }), /append-only/);
});
test('ownership: a worker may touch only its own retries stage and never next_retry_at; only its own version hashes', async () => {
  const { s, id, clock } = await store();
  await assert.rejects(() => s.mutate(id, 'AGENT_04', (d) => { d.retries.compose.last_error_code = 'E604'; }), /not owned/);
  await assert.rejects(() => s.mutate(id, 'AGENT_04', (d) => { d.retries.render.next_retry_at = clock.iso(); }), /next_retry_at/);
  await assert.rejects(() => s.mutate(id, 'AGENT_04', (d) => { d.versions.composed_hash = 'a'.repeat(64); }), /not owned/);
  const ok = await s.mutate(id, 'AGENT_04', (d) => { d.retries.render.last_error_code = 'E706'; d.retries.render.last_error_at = clock.iso(); d.versions.rendered_hash = { 'full-colour': 'b'.repeat(64), 'ink-saving': null }; });
  assert.equal(ok.retries.render.last_error_code, 'E706');
});
test('every write is validated against the ratified job-manifest schema', async () => {
  const { s, id } = await store();
  await assert.rejects(() => s.mutate(id, 'AGENT_05', (d) => { d.state = 'NOT_A_STATE'; }), /schema/);
});
test('leases: acquire -> contention E402 -> heartbeat -> release; steal only after expiry + 2 min', async () => {
  const { s, id, clock } = await store();
  const { token } = await acquireLease(s, id, 'AGENT_01', { expectStates: ['QUEUED_EXTRACT'] });
  await assert.rejects(() => acquireLease(s, id, 'AGENT_02'), (e) => e.code === 'E402');
  clock.advance(10 * 60_000);
  await heartbeatLease(s, id, 'AGENT_01', token);
  clock.advance(16 * 60_000); // expired (15 min) but within the 2-minute grace
  await assert.rejects(() => acquireLease(s, id, 'AGENT_02'), (e) => e.code === 'E402');
  clock.advance(2 * 60_000);
  const stolen = await acquireLease(s, id, 'AGENT_02');
  assert.equal(stolen.lock.owner_agent, 'AGENT_02');
  await assert.rejects(() => releaseLease(s, id, 'AGENT_01', token), (e) => e.code === 'E804');
  await releaseLease(s, id, 'AGENT_02', stolen.token);
  assert.equal((await s.read(id)).lock, null);
});
test('mutex serialises concurrent writers: 25 parallel appends, zero lost updates', async () => {
  const { s, id } = await store();
  await Promise.all(Array.from({ length: 25 }, (_, i) => s.mutate(id, 'AGENT_05', (d) => { d.history.push({ at: d.updated_at, actor: 'AGENT_05', to_state: d.state, note: `concurrent ${i}` }); })));
  assert.equal((await s.read(id)).history.length, 26);
});

// ---------------- hashing & fingerprints ----------------
test('dataset_hash matches the governance Python formula byte-for-byte', () => {
  const files = [{ file_name: 'b.csv', sha256: 'f'.repeat(64) }, { file_name: 'a.docx', sha256: '0'.repeat(64) }, { file_name: 'ingest-hints.json', sha256: '1'.repeat(64) }];
  const py = execFileSync('python3', ['-c', `import hashlib,json,sys\nfiles=json.loads(sys.argv[1])\nprint(hashlib.sha256("\\n".join(sorted(f"{f['file_name']}:{f['sha256']}" for f in files)).encode()).hexdigest())`, JSON.stringify(files)]).toString().trim();
  assert.equal(datasetHash(files), py);
});
test('canonical JSON is key-order independent; theme_hash formula = sha256(sha(canon(theme)) + sha(manifest bytes))', () => {
  assert.equal(canonicalJson({ b: 1, a: [2, { d: 1, c: 2 }] }), canonicalJson({ a: [2, { c: 2, d: 1 }], b: 1 }));
  assert.equal(sha256Canonical({ x: 1, y: 2 }), sha256Canonical({ y: 2, x: 1 }));
  assert.match(themeHash({ a: 1 }, Buffer.from('{}')), /^[a-f0-9]{64}$/);
});
test('build fingerprint changes with dataset, theme identity, css overrides and pipeline release only', () => {
  const theme = { themeId: 'theme-x', version: '1.0.0', themeHash: 'a'.repeat(64), treeHash: 'b'.repeat(64), layoutHash: 'c'.repeat(64) };
  const base = fingerprint({ datasetHash: 'd'.repeat(64), theme, pipelineRelease: 'p@1' }).fingerprint;
  assert.equal(fingerprint({ datasetHash: 'd'.repeat(64), theme: { ...theme }, pipelineRelease: 'p@1' }).fingerprint, base);
  assert.notEqual(fingerprint({ datasetHash: 'e'.repeat(64), theme, pipelineRelease: 'p@1' }).fingerprint, base);
  assert.notEqual(fingerprint({ datasetHash: 'd'.repeat(64), theme: { ...theme, treeHash: 'f'.repeat(64) }, pipelineRelease: 'p@1' }).fingerprint, base);
  assert.notEqual(fingerprint({ datasetHash: 'd'.repeat(64), theme, cssOverrides: { font_scale: 0.96 }, pipelineRelease: 'p@1' }).fingerprint, base);
  assert.notEqual(fingerprint({ datasetHash: 'd'.repeat(64), theme, pipelineRelease: 'p@2' }).fingerprint, base);
  assert.equal(fingerprint({ datasetHash: 'd'.repeat(64), theme, cssOverrides: {}, pipelineRelease: 'p@1' }).fingerprint, base);
});

// ---------------- intake ----------------
test('MIME sniffing uses magic bytes, not extensions', async () => {
  const docx = await fs.readFile(new URL('../fixtures/curricula/grade3-fractions/Grade3_Fractions_Workbook.docx', import.meta.url));
  assert.equal(sniffMime('renamed.bin', docx).mime, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  assert.equal(sniffMime('fake.pdf', Buffer.from('not a pdf')).accepted, false);
  assert.equal(sniffMime('x.pdf', Buffer.from('%PDF-1.7\n')).mime, 'application/pdf');
  assert.equal(sniffMime('art.png', Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0])).accepted, false);
  assert.equal(sniffMime('bad.json', Buffer.from('{oops')).accepted, false);
});
test('ingest-hints validation rejects unknown keys and out-of-contract values', () => {
  assert.equal(validateHints({ priority: 'high', trim_hint: 'A5', theme_pack_hint: 'theme-e2e-specimen' }).ok, true);
  const bad = validateHints({ priority: 'urgent', trim_hint: 'B5', colour: 'red', language: 'English' });
  assert.equal(bad.ok, false);
  assert.equal(bad.errors.length, 4);
});
test('job ids follow job-YYYYMMDD-xxxxxx; valid provisional folder names are adopted, collisions re-minted', () => {
  const clock = new VirtualClock('2026-12-01T23:59:00Z');
  assert.match(mintJobId(clock), /^job-20261201-[a-z0-9]{6}$/);
  assert.equal(canonicalJobId('job-20261130-abc123', new Set(), clock), 'job-20261130-abc123');
  assert.notEqual(canonicalJobId('job-20261130-abc123', new Set(['job-20261130-abc123']), clock), 'job-20261130-abc123');
  assert.match(canonicalJobId('upload grade 3', new Set(), clock), /^job-20261201-/);
});

// ---------------- remediation ----------------
const report = (blockers) => ({ summary: { gate_status: 'FAIL_RETRYABLE', blockers }, checked_at: '2026-12-01T09:00:00Z' });
const B = (code, reroute, extra = {}) => ({ code, edition: 'full-colour', detail: 'd', evidence: 'e', remediation_hint: null, reroute_to: reroute, ...extra });
test('remediation: overflow escalates overflow-wrap -> font scale, clamped at the 0.88 floor; one step per defect class', () => {
  const bounds = config.remediation_bounds;
  let prev = null; const scales = [];
  for (let i = 0; i < 6; i++) {
    const plan = planRemediation({ report: report([B('QAC-004', 'AGENT_03'), { ...B('QAC-004', 'AGENT_03'), edition: 'ink-saving' }]), previous: prev, bounds });
    scales.push(plan.layout_overrides.font_scale ?? 1);
    prev = { layout_overrides: plan.layout_overrides, render_directives: plan.render_directives };
  }
  assert.deepEqual(scales, [1, 0.96, 0.92, 0.88, 0.88, 0.88]);
});
test('remediation: identical plan to the previous attempt is not actionable (no re-run on identical inputs)', () => {
  const bounds = config.remediation_bounds;
  const first = planRemediation({ report: report([B('QAC-006', 'AGENT_04')]), previous: null, bounds });
  assert.equal(first.actionable, true);
  const second = planRemediation({ report: report([B('QAC-006', 'AGENT_04')]), previous: first, bounds });
  assert.equal(second.actionable, false);
});
test('remediation: AGENT_02 reroutes go to MANUAL_REVIEW with recommended decision revalidate (no legal direct transition)', () => {
  const plan = planRemediation({ report: report([B('QAC-008', 'AGENT_02')]), previous: null, bounds: config.remediation_bounds });
  assert.equal(plan.route, 'MANUAL');
  assert.equal(plan.recommendedDecision, 'revalidate');
});
test('remediation: QAC-003 derives the figure width cap from the DPI evidence', () => {
  const plan = planRemediation({ report: report([B('QAC-003', 'AGENT_03', { remediation_hint: 'Constrain figure print width (worst asset: <= 101.6 mm at 300 DPI) or supply a higher-resolution asset.' })]), previous: null, bounds: config.remediation_bounds });
  assert.equal(plan.layout_overrides.figure_max_width_mm, 101);
});

// ---------------- retry schedules ----------------
test('stage backoff follows the governance schedule 5/15/45 minutes', () => {
  assert.deepEqual([0, 1, 2, 3].map((c) => stageBackoffMs(c) / 60_000), [5, 15, 45, 45]);
});
test('transport backoff is exponential with jitter and capped; only transient errors are retried', async () => {
  for (let a = 0; a < 8; a++) { const d = exponentialDelayMs(a, { baseMs: 500, maxMs: 32_000, random: () => 0.999 }); assert.ok(d <= 32_000 && d >= Math.min(32_000, 500 * 2 ** a) / 2); }
  let n = 0;
  const v = await withBackoff(async () => { if (++n < 4) { const e = new Error('busy'); e.status = 503; throw e; } return 'ok'; }, { sleep: async () => {} });
  assert.equal(v, 'ok'); assert.equal(n, 4);
  await assert.rejects(() => withBackoff(async () => { const e = new Error('bad'); e.status = 404; throw e; }, { sleep: async () => {} }));
  assert.equal(isTransientError({ code: 'ECONNRESET' }), true);
});

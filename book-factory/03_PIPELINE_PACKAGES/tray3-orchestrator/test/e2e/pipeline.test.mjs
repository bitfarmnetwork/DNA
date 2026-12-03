// End-to-end integration: raw curriculum uploads flow 01_INBOX_RAW -> Tray 1 -> Tray 2 -> Tray 3 QA
// -> 07_OUTBOX_PUBLISHED over the real bus protocol (isolated bus roots, virtual clock).
// Tray 1/2 are REFERENCE TEST DOUBLES (Phase 1/2 runtimes not yet built); AGENT_05 + AGENT_06 are
// the production Tray 3 implementations under test.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { BUS, ORCH, PACKAGE_DIR, sha256Hex, join, readSentinel, ARTIFACTS, VirtualClock } from '@book-factory/bus-protocol';
import { Rasterizer } from '@book-factory/tray3-qa';
import { harness, upload, sandboxBus, THEME_ROOTS } from '../helpers/sandbox-bus.mjs';
import { createOrchestrator, loadConfig, readRemediation } from '../../src/index.mjs';

const raster = await Rasterizer.launch();
after(async () => { await raster.close(); });
const H = (o) => harness({ ...o, rasterizer: raster });

async function walk(dir) { const out = []; for (const e of await fs.readdir(dir, { withFileTypes: true })) { const p = path.join(dir, e.name); if (e.isDirectory()) out.push(...await walk(p)); else out.push(p); } return out; }
const partials = async (root) => (await walk(root)).filter((p) => p.endsWith('.partial'));

function assertHistoryLegal(orch, m) {
  let state = null;
  for (const h of m.history) {
    if (h.from_state !== undefined) {
      assert.equal(h.from_state, state, `history discontinuity at ${h.at}: ${h.from_state} after ${state}`);
      assert.ok(orch.sm.find(h.from_state, h.to_state), `illegal transition in history ${h.from_state} -> ${h.to_state}`);
    }
    if (h.from_state !== undefined || state === null) state = h.to_state;
  }
  assert.equal(state, m.state);
  assert.ok(orch.schemas.validate('jobManifest', m).valid);
}
const transitions = (m) => m.history.filter((h) => h.from_state !== undefined).map((h) => `${h.from_state}>${h.to_state}`);

async function run(h, curriculum, folder = `upload-${curriculum}`) {
  await upload(h.root, curriculum, folder);
  const minted = await h.orch.pollInbox();
  const hit = minted.find((x) => x.folder === folder);
  return { hit, r: await h.orch.runJob(hit.jobId) };
}

test('S1 golden path: DOCX curriculum upload -> Tray 1 -> Tray 2 -> QA PASS -> PUBLISHED with the full release bundle', async () => {
  const h = await H({ label: 's1' });
  const { hit, r } = await run(h, 'grade3-fractions');
  const id = hit.jobId;
  assert.equal(hit.decision, 'MINTED');
  assert.equal(r.state, 'PUBLISHED', JSON.stringify(r.manifest.history.slice(-3)));
  assertHistoryLegal(h.orch, r.manifest);
  assert.deepEqual(transitions(r.manifest), ['CREATED>QUEUED_EXTRACT', 'QUEUED_EXTRACT>EXTRACTING', 'EXTRACTING>EXTRACTED', 'EXTRACTED>QUEUED_VALIDATE', 'QUEUED_VALIDATE>VALIDATING', 'VALIDATING>VALIDATED',
    'VALIDATED>QUEUED_COMPOSE', 'QUEUED_COMPOSE>COMPOSING', 'COMPOSING>COMPOSED', 'COMPOSED>QUEUED_RENDER', 'QUEUED_RENDER>RENDERING', 'RENDERING>RENDERED', 'RENDERED>QUEUED_QA',
    'QUEUED_QA>QA_RUNNING', 'QA_RUNNING>QA_PASSED', 'QA_PASSED>PUBLISHING', 'PUBLISHING>PUBLISHED']);
  // QA report: schema-valid PASS, every check PASS except the score-only visual check
  const report = await h.storage.readJson(ARTIFACTS.qaReport(id));
  assert.ok(h.orch.schemas.validate('qaReport', report).valid);
  assert.equal(report.summary.gate_status, 'PASS');
  for (const e of report.editions) for (const [k, v] of Object.entries(e.checks)) if (k !== 'visual_diff') assert.equal(v.status, 'PASS', `${e.edition_id}.${k}`);
  assert.equal(report.editions[0].page_count, report.editions[1].page_count);
  // release bundle: 9 governed + sample.pdf + book-metadata.json, sentinel last with matching hashes
  const out = (await fs.readdir(path.join(h.root, BUS.outbox, id))).sort();
  assert.deepEqual(out, ['book-metadata.json', 'composed-manifest.json', 'full-colour.pdf', 'ink-saving.pdf', 'publish.complete.json', 'qa-report.json', 'raw-extracted.json', 'release.json', 'render-manifest.json', 'sample.pdf', 'source-manifest.json', 'validated-book.json'].map((n) => `${id}.${n}`).sort());
  const ps = await readSentinel(h.storage, id, 'publish');
  assert.equal(ps.artifacts.length, 11);
  for (const a of ps.artifacts) assert.equal(ps.sha256[a], sha256Hex(await h.storage.readBytes(join(BUS.outbox, a))));
  const release = await h.storage.readJson(join(BUS.outbox, id, `${id}.release.json`));
  assert.equal(release.qa_gate.gate_status, 'PASS');
  assert.equal(release.editions['full-colour'].sha256, r.manifest.versions.rendered_hash['full-colour']);
  assert.equal(release.artifacts.filter((a) => a.governed).length, 8, 'release.json lists the other 8 governed artifacts; it is itself the 9th');
  assert.equal(ps.governed_artifacts, 9);
  assert.equal(ps.storefront_artifacts, 2);
  assert.equal(release.schema_mode, 'strict');
  assert.equal(release.release_channel, 'verification');
  const meta = await h.storage.readJson(join(BUS.outbox, id, `${id}.book-metadata.json`));
  assert.equal(meta.sample.audit.verdict, 'PASS');
  assert.match(meta.storefront.r2.objects['full-colour'], /^books\/SKU-\d{8}-[A-Z0-9]+\//);
  assert.equal(meta.author, 'Amara Okafor');
  // registries, logs, atomicity
  const build = (await h.orch.builds.all())[0];
  assert.equal(build.status, 'PUBLISHED');
  assert.equal(build.job_id, id);
  assert.deepEqual(await partials(h.root), []);
  for (const f of [join(ORCH.logs, `${id}.log`), join(ORCH.logs, 'orchestrator.log'), join(PACKAGE_DIR.AGENT_06, 'logs', `${id}.log`)]) assert.ok(await h.storage.exists(f), f);
  assert.equal(r.manifest.artifacts.filter((a) => a.stage === 'publish').length, 12);
});

test('S2 idempotency: identical re-upload is deduplicated by build fingerprint; --force spawns a superseding job', async () => {
  const h = await H({ label: 's2' });
  const first = await run(h, 'grade3-fractions', 'upload-a');
  assert.equal(first.r.state, 'PUBLISHED');
  await upload(h.root, 'grade3-fractions', 'upload-b');
  const dup = (await h.orch.pollInbox()).find((x) => x.folder === 'upload-b');
  assert.equal(dup.decision, 'DEDUPLICATED_PUBLISHED');
  assert.equal(dup.jobId, first.hit.jobId);
  assert.equal(dup.fingerprint, first.hit.fingerprint);
  assert.equal((await h.orch.store.list()).length, 1);
  assert.deepEqual(await h.orch.pollInbox(), [], 'decided folders are not re-processed');
  const forced = (await h.orch.pollInbox({ force: true, onlyFolder: 'upload-b' }))[0];
  assert.equal(forced.decision, 'FORCED_REBUILD');
  assert.notEqual(forced.jobId, first.hit.jobId);
  const r2 = await h.orch.runJob(forced.jobId);
  assert.equal(r2.state, 'PUBLISHED');
  const rel = await h.storage.readJson(join(BUS.outbox, forced.jobId, `${forced.jobId}.release.json`));
  assert.equal(rel.revision.supersedes_job_id, first.hit.jobId);
  assert.equal(rel.revision.dataset_reference, first.r.manifest.versions.dataset_hash);
  const build = await h.orch.builds.get(first.hit.fingerprint);
  assert.deepEqual(build.previous_jobs, [first.hit.jobId]);
});

test('S3 QA feedback loop: FAIL_RETRYABLE (QAC-003 DPI + QAC-004 overflow) -> bounded layout overrides -> Tray 2 re-run -> PASS -> PUBLISHED', async () => {
  const h = await H({ label: 's3' });
  const { hit, r } = await run(h, 'grade3-fractions-defects');
  assert.equal(r.state, 'PUBLISHED');
  assertHistoryLegal(h.orch, r.manifest);
  const t = transitions(r.manifest);
  assert.ok(t.includes('QA_RUNNING>QA_FAILED_RETRYABLE') && t.includes('QA_FAILED_RETRYABLE>QUEUED_COMPOSE') && t.includes('QA_RUNNING>QA_PASSED'));
  const verdict = r.manifest.history.find((x) => x.to_state === 'QA_FAILED_RETRYABLE');
  assert.match(verdict.note, /QAC-003/); assert.match(verdict.note, /QAC-004/);
  assert.equal(r.manifest.retries.compose.count, 1);
  const rem = await readRemediation(h.storage, hit.jobId);
  assert.equal(rem.attempt, 1);
  assert.equal(rem.route, 'AGENT_03');
  assert.equal(rem.layout_overrides.overflow_wrap, 'anywhere');
  assert.equal(rem.layout_overrides.figure_max_width_mm, 101);
  assert.ok(rem.rationale.some((x) => x.code === 'QAC-003') && rem.rationale.some((x) => x.code === 'QAC-004'));
  const cm = await h.storage.readJson(ARTIFACTS.composedManifest(hit.jobId));
  assert.deepEqual(cm.layout_overrides, rem.layout_overrides);
  const rel = await h.storage.readJson(join(BUS.outbox, hit.jobId, `${hit.jobId}.release.json`));
  assert.notEqual(rel.fingerprints.build, rel.fingerprints.request, 'remediation overrides are folded into the build fingerprint');
  assert.ok(rel.fingerprints.components.css_overrides);
});

test('S4 template Theme Pack readiness probe: embed:true fonts absent -> AGENT_04 E702 (FATAL_INPUT) -> MANUAL_REVIEW -> operator cancel', async () => {
  const h = await H({ label: 's4' });
  // Strip fonts inside the sandbox copy to probe E702 missing-font enforcement independently of GOV-AMEND-001 font supply.
  await fs.rm(path.join(h.root, '02_THEME_PACKS', '_template-theme-pack', 'fonts'), { recursive: true, force: true });
  const { hit, r } = await run(h, 'grade3-fractions-template-theme');
  assert.equal(r.state, 'MANUAL_REVIEW');
  assertHistoryLegal(h.orch, r.manifest);
  assert.equal(r.manifest.retries.render.last_error_code, 'E702');
  assert.equal(r.manifest.retries.render.count, 0, 'FATAL_INPUT burns no retries');
  const q = await h.storage.readJson(join(PACKAGE_DIR.AGENT_04, 'quarantine', hit.jobId, 'quarantine-report.json'));
  assert.equal(q.code, 'E702');
  assert.match(q.detail, /Source Serif 4|Inter/);
  const cm = await h.storage.readJson(ARTIFACTS.composedManifest(hit.jobId));
  assert.ok(cm.warnings.some((w) => /not supplied by the Theme Pack/.test(w)));
  assert.ok(cm.warnings.some((w) => /no READY asset/.test(w)), 'AWAITING_ASSET cues are skipped with a bundle warning (fallback chain exhausted)');
  await h.orch.store.mutate(hit.jobId, 'HUMAN_OPERATOR', (d) => { d.review_decision = 'cancel'; d.history.push({ at: h.clock.iso(), actor: 'HUMAN_OPERATOR', to_state: d.state, note: 'theme pack not production-ready' }); });
  const r2 = await h.orch.runJob(hit.jobId);
  assert.equal(r2.state, 'CANCELLED');
  assert.equal(r2.manifest.review_decision, null);
});

test('S4b remediated _template-theme-pack (GOV-AMEND-001 OFL fonts + T-01..T-10) renders and publishes cleanly', async () => {
  const h = await H({ label: 's4b' });
  const { hit, r } = await run(h, 'grade3-fractions-template-theme');
  assert.equal(r.state, 'PUBLISHED');
  assertHistoryLegal(h.orch, r.manifest);
  const rel = await h.storage.readJson(join(BUS.outbox, hit.jobId, `${hit.jobId}.release.json`));
  assert.equal(rel.release_channel, 'verification');
  assert.equal(rel.schema_mode, 'strict');
});

test('S5 integrity breach: rendered PDF tampered after its sentinel -> AGENT_06 E901 + quarantine -> QUARANTINED with frozen evidence', async () => {
  const h = await H({ label: 's5' });
  const qa = h.orch.workers.AGENT_06;
  delete h.orch.workers.AGENT_06; // hold the job at QUEUED_QA
  const { hit, r } = await run(h, 'grade3-fractions');
  assert.equal(r.state, 'QUEUED_QA');
  assert.equal(r.outcome, 'waiting_on_AGENT_06');
  const pdf = path.join(h.root, ARTIFACTS.pdf(hit.jobId, 'full-colour'));
  await fs.appendFile(pdf, '\n%tampered\n');
  h.orch.workers.AGENT_06 = qa;
  const r2 = await h.orch.runJob(hit.jobId);
  assert.equal(r2.state, 'QUARANTINED');
  assertHistoryLegal(h.orch, r2.manifest);
  const reg = await h.storage.readJson(join(ORCH.quarantine, `${hit.jobId}.registry.json`));
  assert.equal(reg.code, 'E901');
  const frozen = reg.frozen_artifacts.find((a) => a.artifact_name === `${hit.jobId}.full-colour.pdf`);
  assert.notEqual(frozen.current_sha256, frozen.registered_sha256);
  assert.ok(reg.worker_quarantine_reports.some((p) => p.includes('tray3-qa/quarantine')));
  assert.ok(await h.storage.exists(join(PACKAGE_DIR.AGENT_06, 'quarantine', hit.jobId, `${hit.jobId}.full-colour.pdf`)), 'evidence preserved');
  assert.equal(await h.storage.exists(join(BUS.outbox, hit.jobId)), false, 'nothing published');
});

test('S6 transient failures: E706 x2 -> exponential stage backoff 5 min then 15 min -> recovered -> PUBLISHED', async () => {
  const h = await H({ label: 's6', upstreamOptions: { faults: { AGENT_04: ['E706', 'E706'] } } });
  const { r } = await run(h, 'grade3-fractions');
  assert.equal(r.state, 'PUBLISHED');
  assertHistoryLegal(h.orch, r.manifest);
  assert.equal(r.manifest.retries.render.count, 2);
  const retries = r.manifest.history.filter((x) => x.to_state === 'QUEUED_RENDER' && x.from_state === 'RENDER_FAILED');
  const fails = r.manifest.history.filter((x) => x.to_state === 'RENDER_FAILED' && x.from_state !== undefined); // transitions only, not scheduling notes
  assert.equal(retries.length, 2);
  assert.equal((Date.parse(retries[0].at) - Date.parse(fails[0].at)) / 60_000, 5);
  assert.equal((Date.parse(retries[1].at) - Date.parse(fails[1].at)) / 60_000, 15);
});

test('S6b retries exhausted: E706 x4 -> 3 retries (5/15/45 min) -> MANUAL_REVIEW', async () => {
  const h = await H({ label: 's6b', upstreamOptions: { faults: { AGENT_01: ['E401', 'E401', 'E401', 'E401'] } } });
  const { r } = await run(h, 'grade3-fractions');
  assert.equal(r.state, 'MANUAL_REVIEW');
  assert.equal(r.manifest.retries.extract.count, 3);
  const gaps = r.manifest.history.filter((x) => x.from_state === 'EXTRACT_FAILED' && x.to_state === 'QUEUED_EXTRACT').map((x, i, arr) => x.at);
  assert.equal(gaps.length, 3);
  const fails = r.manifest.history.filter((x) => x.to_state === 'EXTRACT_FAILED' && x.from_state !== undefined).map((x) => Date.parse(x.at));
  assert.deepEqual(gaps.map((g, i) => (Date.parse(g) - fails[i]) / 60_000), [5, 15, 45]);
  assert.match(r.manifest.history.at(-1).note, /3 retries exhausted/);
});

test('S7 crash recovery: worker dies holding the lease -> stolen after expiry + 2 min (E804) -> retried -> PUBLISHED', async () => {
  const h = await H({ label: 's7', upstreamOptions: { crash: { AGENT_03: 1 } } });
  const { r } = await run(h, 'grade3-fractions');
  assert.equal(r.state, 'PUBLISHED');
  assertHistoryLegal(h.orch, r.manifest);
  const steal = r.manifest.history.find((x) => /stolen for crash recovery/.test(x.note));
  assert.ok(steal);
  const acquired = r.manifest.history.find((x) => x.to_state === 'COMPOSING');
  assert.ok(Date.parse(steal.at) - Date.parse(acquired.at) >= 17 * 60_000, 'no steal before lease (15 min) + grace (2 min)');
  assert.ok(transitions(r.manifest).includes('COMPOSING>COMPOSE_FAILED'));
});

test('S8 illegal transitions are rejected with E803, logged, and leave the manifest untouched', async () => {
  const h = await H({ label: 's8' });
  await upload(h.root, 'grade3-fractions', 'upload-x');
  const [{ jobId }] = await h.orch.pollInbox();
  await h.orch.settle(jobId);
  const before = await h.orch.store.read(jobId);
  await assert.rejects(() => h.orch.requestTransition(jobId, 'PUBLISHED', 'skip everything'), (e) => e.code === 'E803');
  await assert.rejects(() => h.orch.requestTransition(jobId, 'QA_PASSED', 'forge a verdict'), (e) => e.code === 'E803');
  assert.deepEqual(await h.orch.store.read(jobId), before);
  const log = await h.storage.readText(join(ORCH.logs, `${jobId}.log`));
  assert.equal(log.split('\n').filter((l) => l.includes('illegal_transition_rejected')).length, 2);
});

test('S9 strict schema mode (GOV-AMEND-001 v1.0.1 ratified S-02): schema_compat=[] succeeds end-to-end in strict mode', async () => {
  const config = await loadConfig();
  assert.deepEqual(config.schema_compat, []);
  const h = await H({ label: 's9', config });
  const { r } = await run(h, 'grade3-fractions');
  assert.equal(h.orch.schemas.mode, 'strict');
  assert.equal(r.state, 'PUBLISHED');
  assertHistoryLegal(h.orch, r.manifest);
});

test('S9b strict schema rejection probe (archived v1.0.0 S-02 defect): unsatisfiable contract -> AGENT_02 E501 -> MANUAL_REVIEW', async () => {
  const root = await sandboxBus('s9b');
  await fs.copyFile(
    path.join(root, '00_GOVERNANCE', 'amendments', 'archive', 'validated-book.v1.0.0.json'),
    path.join(root, '01_SCHEMA_CONTRACTS', 'validated-book.schema.json'),
  );
  const config = await loadConfig(); config.schema_compat = [];
  const clock = new VirtualClock('2026-12-01T09:00:00Z');
  const orch = await createOrchestrator({ busRoot: root, clock, config, simulateUpstream: true, themeRoots: THEME_ROOTS, rasterizer: raster });
  const h = { root, orch, clock, storage: orch.storage };
  const { hit, r } = await run(h, 'grade3-fractions');
  assert.equal(h.orch.schemas.mode, 'strict');
  assert.equal(r.state, 'MANUAL_REVIEW');
  assert.equal(r.manifest.retries.validate.last_error_code, 'E501');
  const q = await h.storage.readJson(join(PACKAGE_DIR.AGENT_02, 'quarantine', hit.jobId, 'quarantine-report.json'));
  assert.match(q.detail, /validated-book\.schema\.json \(strict\)/);
  assert.match(q.evidence, /must NOT have additional properties/);
});

test('S10 unpatched Phase 0 template: QA catches template defects (blank page 1, TOC without numbers) and the feedback loop remediates them', async () => {
  const h = await H({ label: 's10', upstreamOptions: { templatePatches: false } });
  const { hit, r } = await run(h, 'activity-booklet-a5');
  const firstVerdict = r.manifest.history.find((x) => x.to_state === 'QA_FAILED_RETRYABLE');
  assert.ok(firstVerdict, 'unpatched template must fail the QA gate');
  // T-02 (element before the cover -> blank page 1) and T-04 (leader() drops TOC numbers). T-01's trim
  // aspect is masked at render time because AGENT_04's marks layer must restate @page size (engine note E-01).
  for (const code of ['QAC-006', 'QAC-012']) assert.match(firstVerdict.note, new RegExp(code));
  const rem = await readRemediation(h.storage, hit.jobId);
  const first = rem.history[0] ?? rem;
  assert.equal(first.layout_overrides.toc_target_counter, true);
  assert.equal(first.render_directives.suppress_blank_pages, true);
  assert.equal(r.manifest.retries.compose.count, 1);
  assert.equal(r.state, 'PUBLISHED', JSON.stringify(r.manifest.history.slice(-2)));
  assertHistoryLegal(h.orch, r.manifest);
});

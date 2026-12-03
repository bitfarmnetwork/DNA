// AGENT_05 orchestration engine.
//
// advance(jobId) performs at most ONE legal transition, derived purely from bus truth (sentinels,
// leases, retry ledgers, QA verdicts) — the manifest is a replayable projection of the bus
// (AGENT_05 §4.3). Only AGENT_05 writes `state`; every transition is validated against
// STATE_MACHINE.json (E803 on violation) and appends an audit entry to `history`.
import {
  SchemaRegistry, ManifestStore, JsonlLogger, RealClock, VirtualClock, BusError, readSentinel, verifySentinel, resolveThemePack,
  STAGE_AGENT, STAGE_FOLDER, ORCH, BUS, BUS_KEYS, ARTIFACTS, SCHEMA_IDS, severityOf, SEVERITY, leaseActive, leaseStealable,
  emptyRetryState, sha256Hex, treeHash, join, isoSeconds, PACKAGE_DIR, THEME_PACKS_DIR, minutes,
} from '@book-factory/bus-protocol';
import { StateMachine, STAGE_STATES, stageOfState, REVIEW_DECISION_TARGET, PRIORITY_RANK } from './state-machine.mjs';
import { scanInbox, IntakeRegistry, canonicalJobId } from './intake.mjs';
import { inboxDataset, fingerprint, BuildRegistry } from './fingerprint.mjs';
import { planRemediation, writeRemediation, readRemediation } from './remediation.mjs';
import { assembleRelease } from './release.mjs';

// Integrity-breach codes (checksum mismatch / missing referenced artifacts / tamper) route to
// QUARANTINED (STATE_MACHINE * -> QUARANTINED guard). Other FATAL_SYSTEM codes (e.g. E501/E601
// schema mismatch, E705 nondeterminism) escalate to MANUAL_REVIEW per ARCHITECTURE §9. AGENT_05's
// own handoff verifications quarantine directly with the detected code.
export const INTEGRITY_CODES = new Set(['E301', 'E303', 'E701', 'E802', 'E901']);
// Errors whose root cause sits upstream (STATE_MACHINE root_cause_upstream transitions).
const UPSTREAM_CODES = { render: new Set(['E704']), compose: new Set([]), validate: new Set([]) };

export class Orchestrator {
  constructor({ storage, clock = new RealClock(), config, workers = {}, themeRoots = null, echo = false, auditFn = null, analyzeFn = null }) {
    Object.assign(this, { storage, clock, config, workers, echo, auditFn, analyzeFn });
    this.themeRoots = themeRoots ?? config.defaults.theme_roots ?? [THEME_PACKS_DIR];
    this.busy = new Map();
    this.notes = new Map();
  }

  async init() {
    this.schemas = await SchemaRegistry.load(this.storage, { compat: this.config.schema_compat ?? [] });
    this.sm = await StateMachine.load(this.storage);
    this.store = new ManifestStore({ storage: this.storage, schemas: this.schemas, clock: this.clock });
    this.intake = new IntakeRegistry(this.storage);
    this.builds = new BuildRegistry(this.storage);
    this.global = new JsonlLogger({ storage: this.storage, agent: 'AGENT_05', clock: this.clock, files: [join(ORCH.logs, 'orchestrator.log')], echo: this.echo });
    return this;
  }

  log(jobId) { return new JsonlLogger({ storage: this.storage, agent: 'AGENT_05', clock: this.clock, files: [join(ORCH.logs, `${jobId}.log`), join(ORCH.logs, 'orchestrator.log')], echo: this.echo }); }
  get maxAttempts() { return this.config.policy.stage_max_attempts; }
  backoffMs(count) { const b = this.config.policy.stage_backoff_minutes; return minutes(b[Math.min(count, b.length - 1)]); }

  // ------------------------------------------------------------------ transitions
  async transition(jobId, to, note, { trigger = null, mutate = null } = {}) {
    let from;
    let rule;
    const m = await this.store.mutate(jobId, 'AGENT_05', async (d) => {
      from = d.state;
      rule = this.sm.assert(d.state, to, trigger);
      if (mutate) await mutate(d);
      d.history.push({ at: this.clock.iso(), actor: rule.actor === '*' ? 'AGENT_05' : rule.actor, from_state: from, to_state: to, note: `[${rule.trigger}] ${note}`.slice(0, 2000) });
      d.state = to;
    });
    await this.log(jobId).info('transition', { job_id: jobId, from, to, trigger: rule.trigger, actor: rule.actor, detail: note });
    return m;
  }

  // Attempt an illegal move: rejected with E803 and logged with full evidence, manifest untouched.
  async requestTransition(jobId, to, note) {
    try { return await this.transition(jobId, to, note); }
    catch (err) {
      if (err instanceof BusError && err.code === 'E803') await this.log(jobId).error('illegal_transition_rejected', { job_id: jobId, code: 'E803', detail: err.detail, evidence: err.evidence });
      throw err;
    }
  }

  async quarantine(jobId, code, detail, evidence = null) {
    const m = await this.store.read(jobId);
    const frozen = [];
    for (const a of m.artifacts) {
      const p = a.stage === 'publish' ? join(BUS.outbox, a.artifact_name) : join(STAGE_FOLDER[a.stage], a.artifact_name);
      frozen.push({ artifact_name: a.artifact_name, stage: a.stage, registered_sha256: a.sha256, current_sha256: (await this.storage.exists(p)) ? sha256Hex(await this.storage.readBytes(p)) : null });
    }
    const workerReports = [];
    for (const pkg of Object.values(PACKAGE_DIR)) {
      const qp = join(pkg, 'quarantine', jobId, 'quarantine-report.json');
      if (await this.storage.exists(qp)) workerReports.push(qp);
    }
    const entry = { registry_version: '1.0.0', job_id: jobId, quarantined_at: this.clock.iso(), from_state: m.state, code, severity: severityOf(code), detail, evidence, frozen_artifacts: frozen, worker_quarantine_reports: workerReports };
    await this.storage.writeAtomic(join(ORCH.quarantine, `${jobId}.registry.json`), JSON.stringify(entry, null, 2) + '\n');
    await this.transition(jobId, 'QUARANTINED', `${code} ${detail}`.slice(0, 600), { trigger: 'integrity_breach', mutate: (d) => { d.lock = null; } });
    return entry;
  }

  // ------------------------------------------------------------------ intake
  async pollInbox({ force = false, cssOverrides = null, onlyFolder = null, priority = null } = {}) {
    const minted = [];
    for (const s of await scanInbox(this.storage)) {
      if (onlyFolder && s.folder !== onlyFolder) continue;
      const prior = await this.intake.lookupFolder(s.folder);
      if (prior && !force) continue; // idempotent: each folder decided exactly once unless forced
      if (!s.sealed) { await this.global.info('inbox_unsealed', { detail: `${s.folder}: no accepted source file yet` }); continue; }
      const ds = await inboxDataset(this.storage, s.path);
      const themeId = s.hints?.theme_pack_hint ?? this.config.defaults.theme_pack_id;
      const theme = await resolveThemePack(this.storage, themeId, { roots: this.themeRoots });
      const req = fingerprint({ datasetHash: ds.dataset_hash, theme, cssOverrides, pipelineRelease: this.config.pipeline_release });
      const build = await this.builds.get(req.fingerprint);
      const now = this.clock.iso();
      if (build && !force) {
        const live = build.job_id && (await this.store.exists(build.job_id)) ? await this.store.read(build.job_id) : null;
        const published = build.status === 'PUBLISHED' && this.config.policy.dedup.skip_if_published;
        const inflight = live && !this.sm.isTerminal(live.state) && this.config.policy.dedup.skip_if_in_flight;
        if (published || inflight) {
          await this.intake.record({ intake_version: '1.0.0', inbox_folder: s.folder, inbox_path: s.path, job_id: build.job_id, decision: published ? 'DEDUPLICATED_PUBLISHED' : 'DEDUPLICATED_IN_FLIGHT',
            request_fingerprint: req.fingerprint, dataset_hash: ds.dataset_hash, theme_pack_id: themeId, files: ds.files.map(({ path, ...f }) => f), decided_at: now,
            note: `identical build ${published ? 'already published' : 'in flight'} as ${build.job_id}; rebuild skipped (pass --force to override)` });
          await this.global.info('dedup_skip', { job_id: build.job_id, detail: `${s.folder} == ${req.fingerprint.slice(0, 16)} (${build.status})` });
          minted.push({ folder: s.folder, jobId: build.job_id, decision: published ? 'DEDUPLICATED_PUBLISHED' : 'DEDUPLICATED_IN_FLIGHT', fingerprint: req.fingerprint });
          continue;
        }
      }
      const taken = new Set(await this.store.list());
      const jobId = canonicalJobId(s.folder, taken, this.clock);
      const manifest = this.mintManifest(jobId, { priority: priority ?? s.hints?.priority ?? this.config.defaults.priority, folder: s.folder, fp: req.fingerprint, hintErrors: s.hintsCheck?.errors ?? [] });
      await this.store.create(manifest);
      const decision = build && force ? 'FORCED_REBUILD' : 'MINTED';
      await this.intake.record({ intake_version: '1.0.0', inbox_folder: s.folder, inbox_path: s.path, job_id: jobId, decision, request_fingerprint: req.fingerprint, components: req.components,
        dataset_hash: ds.dataset_hash, theme_pack_id: themeId, hints: s.hints, hint_errors: s.hintsCheck?.errors ?? [], files: ds.files.map(({ path, ...f }) => f),
        rejected_files: s.files.filter((f) => !f.accepted).map((f) => ({ name: f.name, mime: f.mime, reason: f.reason })), decided_at: now });
      await this.builds.put({ build_registry_version: '1.0.0', request_fingerprint: req.fingerprint, components: req.components, job_id: jobId, status: 'IN_FLIGHT', created_at: now,
        supersedes_job_id: build?.job_id ?? null, previous_jobs: [...(build?.previous_jobs ?? []), ...(build?.job_id ? [build.job_id] : [])] });
      if (cssOverrides && Object.keys(cssOverrides).length) {
        await writeRemediation(this.storage, { jobId, attempt: 0, plan: { route: 'AGENT_03', layout_overrides: cssOverrides, render_directives: {}, rationale: [{ code: 'OPERATOR', action: 'operator css overrides' }] }, report: null, issuedAt: now, previous: null });
      }
      await this.log(jobId).info('job_minted', { job_id: jobId, detail: `${decision} from 01_INBOX_RAW/${s.folder}`, fingerprint: req.fingerprint, dataset_hash: ds.dataset_hash, theme: themeId });
      minted.push({ folder: s.folder, jobId, decision, fingerprint: req.fingerprint });
    }
    return minted;
  }

  mintManifest(jobId, { priority, folder, fp, hintErrors }) {
    const now = this.clock.iso();
    const f = this.config.drive.folders;
    const bus = Object.fromEntries(Object.entries(BUS_KEYS).map(([k, p]) => [k, { path: `${p}/`, folder_id: f[p] ?? `local:${sha256Hex(p).slice(0, 16)}` }]));
    return {
      manifest_version: '1.0.0', job_id: jobId, created_at: now, updated_at: now, state: 'CREATED', priority, review_decision: null,
      drive: { root_folder_id: this.config.drive.root_folder_id, bus },
      artifacts: [],
      versions: { dataset_hash: null, theme_pack_id: null, theme_pack_version: null, theme_hash: null, composed_hash: null, rendered_hash: { 'full-colour': null, 'ink-saving': null } },
      lock: null,
      retries: Object.fromEntries(['extract', 'validate', 'compose', 'render', 'qa'].map((s) => [s, emptyRetryState(now)])),
      qa: null,
      history: [{ at: now, actor: 'AGENT_05', to_state: 'CREATED', note: `minted from 01_INBOX_RAW/${folder}; request fingerprint ${fp.slice(0, 16)}…; schema mode ${this.schemas.mode}${hintErrors.length ? `; ingest-hints rejected: ${hintErrors.join('; ')}` : ''}` }],
    };
  }

  // ------------------------------------------------------------------ advancement
  stageStart(m, runningState) {
    for (let i = m.history.length - 1; i >= 0; i--) if (m.history[i].to_state === runningState) return m.history[i].at;
    return m.created_at;
  }

  async advance(jobId) {
    const m = await this.store.read(jobId);
    if (this.sm.isTerminal(m.state)) return false;
    const stage = stageOfState(m.state);
    const S = stage ? STAGE_STATES[stage] : null;
    const now = this.clock.now();
    if (m.state === 'CREATED') {
      const ref = await this.intake.folderForJob(jobId);
      const files = ref ? (await this.storage.list(ref.inbox_path)).filter((e) => !e.isDir && e.name !== 'ingest-hints.json') : [];
      if (!files.length) return false;
      await this.transition(jobId, 'QUEUED_EXTRACT', `job folder 01_INBOX_RAW/${ref.inbox_folder} sealed (${files.length} source file(s)); announced to AGENT_01`);
      return true;
    }
    if (S && m.state === S.queued) {
      const agent = STAGE_AGENT[stage];
      if (m.lock?.owner_agent === agent && leaseActive(m.lock, now)) {
        await this.transition(jobId, S.running, `lease granted to ${agent} until ${m.lock.lease_expires_at} (token ${m.lock.token.slice(0, 6)}…)`, { trigger: 'lease_acquired' });
        return true;
      }
      return false;
    }
    if (S && m.state === S.running) return this.advanceRunning(m, stage, S, now);
    if (S && m.state === S.done) return this.handoff(m, stage, S);
    if (S && m.state === S.failed) return this.recover(m, stage, S, now);
    if (m.state === 'QA_PASSED' || m.state === 'PUBLISHING') return this.publish(m);
    if (m.state === 'QA_FAILED_RETRYABLE') return this.remediate(m);
    if (m.state === 'QA_FAILED_MANUAL') { await this.transition(jobId, 'MANUAL_REVIEW', `QA FAIL_MANUAL: ${m.qa?.report_artifact ?? 'qa-report'} requires human judgment`); return true; }
    if (m.state === 'MANUAL_REVIEW') return this.applyReview(m);
    return false;
  }

  async advanceRunning(m, stage, S, now) {
    const jobId = m.job_id;
    const agent = STAGE_AGENT[stage];
    const start = this.stageStart(m, S.running);
    const sentinel = await readSentinel(this.storage, jobId, stage);
    if (sentinel && !m.lock && new Date(sentinel.written_at) >= new Date(start)) {
      const v = await verifySentinel(this.storage, sentinel);
      if (!v.ok) { await this.quarantine(jobId, 'E802', `${stage} sentinel integrity failure: missing [${v.missing.join(', ')}] mismatched [${v.mismatched.map((x) => x.name).join(', ')}]`, JSON.stringify(v.mismatched)); return true; }
      const check = await this.verifyStageOutputs(m, stage, sentinel, v);
      if (!check.ok) { await this.quarantine(jobId, check.code ?? 'E802', check.detail, check.evidence ?? null); return true; }
      if (stage === 'qa') return this.applyVerdict(m, check.report, check.reportSha256);
      await this.transition(jobId, S.done, `${stage} sentinel verified (${sentinel.artifacts.length} artifact(s) sha256-checked)${check.note ? `; ${check.note}` : ''}`, { trigger: 'stage_sentinel_written' });
      return true;
    }
    const r = m.retries[stage];
    if (!m.lock && r.last_error_code && new Date(r.last_error_at) >= new Date(start)) {
      if (stage === 'qa') return this.qaEnvironmentFailure(m, r, now);
      await this.transition(jobId, S.failed, `${agent} reported ${r.last_error_code} (${severityOf(r.last_error_code)})`, { trigger: 'stage_error' });
      return true;
    }
    if (m.lock && leaseStealable(m.lock, now)) {
      // Crash recovery: worker silent beyond lease expiry + 2 min -> steal, re-drive from last sentinel.
      const holder = m.lock.owner_agent;
      await this.store.mutate(jobId, 'AGENT_05', (d) => {
        d.lock = null;
        d.retries[stage].last_error_code = 'E804';
        d.retries[stage].last_error_at = this.clock.iso();
        d.history.push({ at: this.clock.iso(), actor: 'AGENT_05', to_state: d.state, note: `lease of ${holder} expired at ${m.lock.lease_expires_at} (+2 min grace) — stolen for crash recovery (E804)` });
      });
      await this.log(jobId).warn('lease_stolen', { job_id: jobId, code: 'E804', detail: `${holder} silent beyond lease expiry` });
      return true;
    }
    return false;
  }

  // QA_RUNNING has no failure state in STATE_MACHINE v1.0.0; environmental failures re-dispatch QA
  // in place (worker re-acquires the lease) with stage backoff, bounded by max_attempts.
  async qaEnvironmentFailure(m, r, now) {
    const jobId = m.job_id;
    if (INTEGRITY_CODES.has(r.last_error_code)) { await this.quarantine(jobId, r.last_error_code, `AGENT_06 reported ${r.last_error_code} (integrity breach; evidence in tray3-qa/quarantine/${jobId}/)`); return true; }
    if (severityOf(r.last_error_code) === SEVERITY.FATAL_INPUT) {
      await this.alert(jobId, 'qa_fatal_input', `AGENT_06 ${r.last_error_code}: battery cannot execute; no QA_RUNNING -> MANUAL_REVIEW transition exists (governance gap) — operator must cancel or re-render`);
      return false;
    }
    if (r.count >= this.maxAttempts) { await this.alert(jobId, 'qa_retries_exhausted', `AGENT_06 failed ${r.count + 1}x (${r.last_error_code}); STATE_MACHINE has no QA_RUNNING -> MANUAL_REVIEW path`); return false; }
    if (!r.next_retry_at || new Date(r.next_retry_at) < new Date(r.last_error_at)) {
      const due = isoSeconds(new Date(r.last_error_at).getTime() + this.backoffMs(r.count));
      await this.store.mutate(jobId, 'AGENT_05', (d) => { d.retries.qa.next_retry_at = due; d.history.push({ at: this.clock.iso(), actor: 'AGENT_05', to_state: d.state, note: `QA environment failure ${r.last_error_code}; QA re-dispatch scheduled ${due} (attempt ${r.count + 1}/${this.maxAttempts})` }); });
      return true;
    }
    if (now >= new Date(r.next_retry_at)) {
      await this.store.mutate(jobId, 'AGENT_05', (d) => { d.retries.qa.count += 1; d.retries.qa.last_error_code = null; delete d.retries.qa.next_retry_at; });
      return true;
    }
    return false;
  }

  async alert(jobId, event, detail) {
    const key = `${jobId}:${event}`;
    if (this.notes.has(key)) return;
    this.notes.set(key, true);
    await this.log(jobId).error(event, { job_id: jobId, detail });
  }

  async verifyStageOutputs(m, stage, sentinel, v) {
    const id = m.job_id;
    const json = (name) => JSON.parse(v.bytes.get(name).toString('utf8'));
    const need = (name) => { if (!v.bytes.has(name)) throw new BusError('E802', `${stage} sentinel does not list ${name}`); };
    try {
      if (stage === 'extract') {
        need(`${id}.raw-extracted.json`); need(`${id}.source-manifest.json`);
        this.schemas.assert('rawExtracted', json(`${id}.raw-extracted.json`), 'raw-extracted');
        const sm = json(`${id}.source-manifest.json`);
        this.schemas.assert('sourceManifest', sm, 'source-manifest');
        const intake = await this.intake.lookupFolder((await this.intake.folderForJob(id)).inbox_folder);
        if (sm.integrity.dataset_hash !== intake.dataset_hash) return { ok: false, code: 'E303', detail: `dataset_hash drift: intake ${intake.dataset_hash.slice(0, 12)} vs AGENT_01 ${sm.integrity.dataset_hash.slice(0, 12)} (inbox mutated after seal?)` };
        if (m.versions.dataset_hash !== sm.integrity.dataset_hash) return { ok: false, code: 'E802', detail: 'manifest versions.dataset_hash not recorded by AGENT_01' };
        return { ok: true, note: `dataset_hash ${sm.integrity.dataset_hash.slice(0, 12)}… matches intake` };
      }
      if (stage === 'validate') {
        need(`${id}.validated-book.json`);
        const book = json(`${id}.validated-book.json`);
        this.schemas.assert('validatedBook', book, 'validated-book');
        const raw = await this.storage.readBytes(ARTIFACTS.rawExtracted(id));
        const src = await this.storage.readBytes(ARTIFACTS.sourceManifest(id));
        if (book.lineage.raw_extracted_sha256 !== sha256Hex(raw) || book.lineage.source_manifest_sha256 !== sha256Hex(src)) return { ok: false, code: 'E501', detail: 'validated-book lineage hashes do not match 02_STAGE_EXTRACTED artifacts' };
        if (book.lineage.dataset_hash !== m.versions.dataset_hash) return { ok: false, code: 'E501', detail: 'lineage.dataset_hash drift' };
        return { ok: true, note: `lineage verified; theme ${book.lineage.theme_pack_id}@${book.lineage.theme_pack_version}` };
      }
      if (stage === 'compose') {
        need(`${id}.composed-manifest.json`);
        const cm = json(`${id}.composed-manifest.json`);
        const bundle = sentinel.artifacts.filter((a) => a.startsWith(`${id}/`)).map((a) => ({ path: a.slice(id.length + 1), sha256: sentinel.sha256[a] }));
        const recomputed = treeHash(bundle);
        if (cm.composed_hash !== recomputed) return { ok: false, code: 'E802', detail: `composed_hash ${String(cm.composed_hash).slice(0, 12)} != recomputed ${recomputed.slice(0, 12)}` };
        if (m.versions.composed_hash !== cm.composed_hash) return { ok: false, code: 'E802', detail: 'manifest versions.composed_hash not recorded by AGENT_03' };
        if (m.versions.theme_hash !== cm.theme_hash) return { ok: false, code: 'E802', detail: 'manifest versions.theme_hash disagrees with composed manifest' };
        return { ok: true, note: `composed_hash ${recomputed.slice(0, 12)}… over ${bundle.length} bundle files` };
      }
      if (stage === 'render') {
        for (const ed of ['full-colour', 'ink-saving']) {
          need(`${id}.${ed}.pdf`);
          if (m.versions.rendered_hash?.[ed] !== sha256Hex(v.bytes.get(`${id}.${ed}.pdf`))) return { ok: false, code: 'E802', detail: `versions.rendered_hash[${ed}] not recorded/consistent` };
        }
        return { ok: true, note: `rendered_hash full-colour ${m.versions.rendered_hash['full-colour'].slice(0, 12)}…, ink-saving ${m.versions.rendered_hash['ink-saving'].slice(0, 12)}…` };
      }
      if (stage === 'qa') {
        need(`${id}.qa-report.json`);
        const report = json(`${id}.qa-report.json`);
        this.schemas.assert('qaReport', report, 'qa-report');
        const rs = await readSentinel(this.storage, id, 'render');
        for (const e of report.editions) if (rs?.sha256?.[`${id}.${e.edition_id}.pdf`] !== e.pdf_sha256) return { ok: false, code: 'E901', detail: `qa-report audited ${e.edition_id} sha ${e.pdf_sha256.slice(0, 12)} but the current render is ${String(rs?.sha256?.[`${id}.${e.edition_id}.pdf`]).slice(0, 12)}` };
        if (report.signoff.release_approved !== (report.summary.gate_status === 'PASS')) return { ok: false, code: 'E802', detail: 'qa-report signoff inconsistent with gate_status' };
        return { ok: true, report, reportSha256: sha256Hex(v.bytes.get(`${id}.qa-report.json`)) };
      }
    } catch (err) {
      return { ok: false, code: err.code ?? 'E802', detail: `${stage} output contract violation: ${err.message}`.slice(0, 600), evidence: (err.schemaErrors ?? []).slice(0, 10).join('; ') || null };
    }
    return { ok: true };
  }

  async applyVerdict(m, report, reportSha) {
    const to = { PASS: 'QA_PASSED', FAIL_RETRYABLE: 'QA_FAILED_RETRYABLE', FAIL_MANUAL: 'QA_FAILED_MANUAL' }[report.summary.gate_status];
    const s = report.summary;
    await this.transition(m.job_id, to, `gate ${s.gate_status}: ${s.total_blockers} blocker(s) [${[...new Set(s.blockers.map((b) => b.code))].join(', ') || '-'}], ${s.total_warnings} warning(s); report sha256 ${reportSha.slice(0, 12)}…`, {
      trigger: 'gate_verdict', mutate: (d) => { d.qa = { gate_status: s.gate_status, report_artifact: `${m.job_id}.qa-report.json`, checked_at: report.checked_at }; },
    });
    return true;
  }

  async handoff(m, stage, S) {
    const jobId = m.job_id;
    const next = STAGE_STATES[S.next];
    if (stage === 'validate') {
      const book = await this.storage.readJson(ARTIFACTS.validatedBook(jobId));
      const theme = await resolveThemePack(this.storage, book.lineage.theme_pack_id, { roots: this.themeRoots });
      if (!theme) { await this.alert(jobId, 'theme_unresolved', `guard "theme pack resolved" not met: ${book.lineage.theme_pack_id} not found in ${this.themeRoots.join(', ')}`); return false; }
      await this.transition(jobId, next.queued, `validate sentinel present; theme ${theme.themeId}@${theme.version} resolved (theme_hash ${theme.themeHash.slice(0, 12)}…)`, { trigger: 'handoff',
        mutate: (d) => { d.versions.theme_pack_id ??= theme.themeId; d.versions.theme_pack_version ??= theme.version; } });
      return true;
    }
    if (stage === 'compose') {
      const cm = await this.storage.readJson(ARTIFACTS.composedManifest(jobId));
      const book = await this.storage.readJson(ARTIFACTS.validatedBook(jobId));
      const theme = await resolveThemePack(this.storage, book.lineage.theme_pack_id, { roots: this.themeRoots });
      const drift = theme && theme.themeHash !== cm.theme_hash;
      if (drift) await this.alert(jobId, 'theme_drift', `theme_hash changed after composition (${cm.theme_hash.slice(0, 12)} -> ${theme.themeHash.slice(0, 12)}); publication will be held`);
      await this.transition(jobId, next.queued, `compose sentinel present; composed_hash ${cm.composed_hash.slice(0, 12)}…${drift ? ' (THEME DRIFT flagged)' : ''}`, { trigger: 'handoff' });
      return true;
    }
    const label = { extract: 'extract sentinel present', render: 'render sentinel present' }[stage];
    await this.transition(jobId, next.queued, label, { trigger: 'handoff' });
    return true;
  }

  async upstreamFlag(jobId, stage, code) {
    if (UPSTREAM_CODES[stage]?.has(code)) return true;
    const qp = join(PACKAGE_DIR[STAGE_AGENT[stage]], 'quarantine', jobId, 'quarantine-report.json');
    if (!(await this.storage.exists(qp))) return false;
    const q = await this.storage.readJson(qp);
    return q.route_upstream === true || q.reextraction_required === true || q.revalidation_required === true || q.recompose_required === true;
  }

  async recover(m, stage, S, now) {
    const jobId = m.job_id;
    const r = m.retries[stage];
    const code = r.last_error_code ?? 'E804';
    const sev = severityOf(code);
    if (INTEGRITY_CODES.has(code)) { await this.quarantine(jobId, code, `${STAGE_AGENT[stage]} reported integrity breach ${code}`); return true; }
    if (S.upstream && (await this.upstreamFlag(jobId, stage, code))) {
      const up = STAGE_STATES[S.upstream].queued;
      await this.transition(jobId, up, `${code}: root cause upstream — re-queue ${S.upstream}`, { trigger: 'root_cause_upstream' });
      return true;
    }
    if (sev === SEVERITY.RETRYABLE && r.count < this.maxAttempts) {
      if (!r.next_retry_at || new Date(r.next_retry_at) < new Date(r.last_error_at)) {
        const due = isoSeconds(new Date(r.last_error_at).getTime() + this.backoffMs(r.count));
        await this.store.mutate(jobId, 'AGENT_05', (d) => {
          d.retries[stage].next_retry_at = due;
          d.history.push({ at: this.clock.iso(), actor: 'AGENT_05', to_state: d.state, note: `${code} RETRYABLE: retry ${r.count + 1}/${this.maxAttempts} scheduled at ${due} (backoff ${this.config.policy.stage_backoff_minutes[Math.min(r.count, 2)]} min)` });
        });
        return true;
      }
      if (now >= new Date(r.next_retry_at)) {
        await this.transition(jobId, S.queued, `retry ${r.count + 1}/${this.maxAttempts} after ${code}`, { trigger: 'retry_scheduled', mutate: (d) => { d.retries[stage].count += 1; delete d.retries[stage].next_retry_at; } });
        return true;
      }
      return false;
    }
    await this.transition(jobId, 'MANUAL_REVIEW', sev === SEVERITY.RETRYABLE ? `${code}: ${r.count} retries exhausted (max ${this.maxAttempts})` : `${code} is ${sev}: no automatic retry`, { trigger: 'retries_exhausted' });
    return true;
  }

  async remediate(m) {
    const jobId = m.job_id;
    const report = await this.storage.readJson(ARTIFACTS.qaReport(jobId));
    const reportSha = sha256Hex(await this.storage.readBytes(ARTIFACTS.qaReport(jobId)));
    const previous = await readRemediation(this.storage, jobId);
    const plan = planRemediation({ report, previous, bounds: this.config.remediation_bounds });
    const stage = plan.route === 'AGENT_03' ? 'compose' : plan.route === 'AGENT_04' ? 'render' : null;
    if (!stage || !plan.actionable || m.retries[stage].count >= this.maxAttempts) {
      const why = !stage ? plan.reason : !plan.actionable ? plan.reason : `${stage} routing retries exhausted (${m.retries[stage].count}/${this.maxAttempts})`;
      await this.transition(jobId, 'MANUAL_REVIEW', `routing exhausted: ${why}${plan.recommendedDecision ? `; recommended review_decision=${plan.recommendedDecision}` : ''}`, { trigger: 'retries_exhausted' });
      return true;
    }
    const doc = await writeRemediation(this.storage, { jobId, attempt: (previous?.attempt ?? 0) + 1, plan, report, reportSha256: reportSha, issuedAt: this.clock.iso(), previous });
    const target = STAGE_STATES[stage].queued;
    await this.transition(jobId, target, `QA blockers routed to ${plan.route} (remediation attempt ${doc.attempt}): ${plan.rationale.map((r) => `${r.code} ${r.action}`).join('; ')}`.slice(0, 1800), {
      trigger: 'blockers_routed', mutate: (d) => { d.retries[stage].count += 1; d.qa = null; },
    });
    return true;
  }

  async applyReview(m) {
    if (!m.review_decision) return false;
    const target = REVIEW_DECISION_TARGET[m.review_decision];
    const stage = stageOfState(target);
    await this.transition(m.job_id, target, `operator decision: ${m.review_decision}`, {
      trigger: 'operator_decision',
      mutate: (d) => { d.review_decision = null; if (stage) { d.retries[stage].count = 0; d.retries[stage].last_error_code = null; delete d.retries[stage].next_retry_at; } },
    });
    return true;
  }

  async publish(m) {
    const jobId = m.job_id;
    if (m.state === 'QA_PASSED') {
      const qs = await readSentinel(this.storage, jobId, 'qa');
      const report = await this.storage.readJson(ARTIFACTS.qaReport(jobId));
      if (!qs || m.qa?.gate_status !== 'PASS' || report.signoff.release_approved !== true) return false;
      if (this.notes.has(`${jobId}:theme_drift`)) { await this.alert(jobId, 'publish_held', 'release not approved: theme drift detected after composition'); return false; }
      await this.transition(jobId, 'PUBLISHING', `qa sentinel present; release approved by ${report.signoff.approved_by} at ${report.signoff.approved_at}`, { trigger: 'handoff' });
      return true;
    }
    const intake = await this.intake.lookupFolder((await this.intake.folderForJob(jobId)).inbox_folder);
    const remediation = await readRemediation(this.storage, jobId);
    const book = await this.storage.readJson(ARTIFACTS.validatedBook(jobId));
    const theme = await resolveThemePack(this.storage, book.lineage.theme_pack_id, { roots: this.themeRoots });
    const build = fingerprint({ datasetHash: intake.dataset_hash, theme, cssOverrides: remediation?.layout_overrides ?? null, pipelineRelease: this.config.pipeline_release });
    const prior = await this.builds.get(intake.request_fingerprint);
    let rel;
    const ia = this.config.policy.internal_retry;
    for (let attempt = 1; ; attempt++) {
      try {
        rel = await assembleRelease({ storage: this.storage, jobId, manifest: m, clock: this.clock, config: this.config, schemas: this.schemas, theme: theme.theme,
          fingerprints: { request: intake.request_fingerprint, build: build.fingerprint, components: build.components, supersedes: prior?.supersedes_job_id ?? null },
          audit: this.auditFn, analyze: this.analyzeFn, syncHook: this.onPublishSeal ?? null });
        break;
      } catch (err) {
        await this.log(jobId).error('outbox_assembly_failed', { job_id: jobId, code: err.code ?? 'E805', detail: err.message, attempt });
        if (err.code === 'E802') { await this.quarantine(jobId, 'E802', err.detail ?? err.message); return true; }
        if (attempt >= ia.attempts) return false; // stays PUBLISHING; next tick retries (E805 RETRYABLE)
        await this.clock.sleep(ia.backoff_seconds * 1000);
      }
    }
    await this.transition(jobId, 'PUBLISHED', `outbox bundle complete: ${rel.written.length} artifacts (${rel.written.filter((f) => f.governed).length} governed + ${rel.written.filter((f) => !f.governed).length} storefront) in 07_OUTBOX_PUBLISHED/${jobId}/; publish sentinel written last; build ${build.fingerprint.slice(0, 16)}…`, {
      trigger: 'publish_sentinel_written',
      mutate: async (d) => {
        const at = this.clock.iso();
        for (const f of rel.written) d.artifacts.push({ artifact_name: f.rel, stage: 'publish', drive_file_id: f.id, sha256: f.sha256, schema_ref: f.name.endsWith('.qa-report.json') ? SCHEMA_IDS.qaReport : f.name.endsWith('.validated-book.json') ? SCHEMA_IDS.validatedBook : f.name.endsWith('.raw-extracted.json') ? SCHEMA_IDS.rawExtracted : null, written_at: at, written_by: 'AGENT_05' });
        const sp = join(BUS.outbox, `${jobId}.publish.complete.json`);
        d.artifacts.push({ artifact_name: `${jobId}.publish.complete.json`, stage: 'publish', drive_file_id: await this.storage.fileId(sp), sha256: sha256Hex(await this.storage.readBytes(sp)), schema_ref: null, written_at: at, written_by: 'AGENT_05' });
      },
    });
    await this.builds.put({ ...(prior ?? {}), build_registry_version: '1.0.0', request_fingerprint: intake.request_fingerprint, components: intake.components ?? prior?.components, job_id: jobId,
      status: 'PUBLISHED', build_fingerprint: build.fingerprint, build_components: build.components, published_at: rel.approvedAt, outbox: `${BUS.outbox}/${jobId}/`,
      edition_sha256: Object.fromEntries(Object.entries(rel.release.editions).map(([k, v]) => [k, v.sha256])), release_sha256: rel.sentinel.release_sha256 });
    return true;
  }

  // ------------------------------------------------------------------ dispatch & loops
  retryDue(m) {
    const stage = stageOfState(m.state);
    const at = stage ? m.retries[stage]?.next_retry_at : null;
    return at ? new Date(at) : null;
  }

  dispatchable(m) {
    const stage = stageOfState(m.state);
    if (!stage) return false;
    const S = STAGE_STATES[stage];
    const queued = m.state === S.queued || (stage === 'qa' && m.state === 'QA_RUNNING' && !m.retries.qa.last_error_code);
    if (!queued || m.lock) return false;
    const w = this.workers[STAGE_AGENT[stage]];
    if (!w?.run) return false;
    if (this.busy.has(STAGE_AGENT[stage])) return false;
    const due = this.retryDue(m);
    return !due || this.clock.now() >= due;
  }

  async dispatch(m) {
    const stage = stageOfState(m.state);
    const agent = STAGE_AGENT[stage];
    this.busy.set(agent, m.job_id);
    try {
      const res = await this.workers[agent].run({ jobId: m.job_id, onLeaseAcquired: () => this.advance(m.job_id).then(() => undefined) });
      await this.log(m.job_id).info('worker_returned', { job_id: m.job_id, agent, detail: res?.ok ? 'ok' : `failed ${res?.code ?? ''}` });
      return res;
    } finally { this.busy.delete(agent); }
  }

  async settle(jobId, limit = 60) { let n = 0; while (n < limit && (await this.advance(jobId))) n++; return n; }

  async listActive() {
    const all = await this.store.readAll();
    return all.filter((m) => !this.sm.isTerminal(m.state)).sort((a, b) => (PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority]) || (a.created_at < b.created_at ? -1 : 1));
  }

  // One orchestration cycle across the whole registry (watch-inbox daemon body).
  async tick({ dispatch = true } = {}) {
    const minted = await this.pollInbox();
    let moved = 0;
    for (const m of await this.listActive()) moved += await this.settle(m.job_id);
    let dispatched = 0;
    if (dispatch) {
      for (const m of await this.listActive()) {
        if (!this.dispatchable(m)) continue;
        await this.dispatch(m); dispatched++;
        moved += await this.settle(m.job_id);
      }
    }
    return { minted, moved, dispatched };
  }

  // Drive one job until terminal / MANUAL_REVIEW / waiting on an external agent.
  async runJob(jobId, { maxSteps = 400, wait = 'auto', pollMs = null } = {}) {
    for (let step = 0; step < maxSteps; step++) {
      await this.settle(jobId);
      const m = await this.store.read(jobId);
      if (this.sm.isTerminal(m.state)) return { jobId, state: m.state, manifest: m, outcome: 'terminal' };
      if (m.state === 'MANUAL_REVIEW' && !m.review_decision) return { jobId, state: m.state, manifest: m, outcome: 'manual_review' };
      if (this.dispatchable(m)) { await this.dispatch(m); continue; }
      const due = this.retryDue(m);
      if (due && this.clock.now() < due) {
        if (this.clock instanceof VirtualClock) { this.clock.advanceTo(due); continue; }
        if (wait === 'real') { await this.clock.sleep(due - this.clock.now()); continue; }
        return { jobId, state: m.state, manifest: m, outcome: 'retry_scheduled', due: isoSeconds(due) };
      }
      if (m.lock && !leaseStealable(m.lock, this.clock.now()) && this.clock instanceof VirtualClock && !this.busy.size) {
        this.clock.advanceTo(new Date(new Date(m.lock.lease_expires_at).getTime() + minutes(2) + 1000)); continue; // simulated crash: let the lease lapse
      }
      const stage = stageOfState(m.state);
      if (stage && !this.workers[STAGE_AGENT[stage]]?.run && wait === 'real') { await this.clock.sleep(pollMs ?? this.config.policy.poll_interval_seconds * 1000); continue; }
      return { jobId, state: m.state, manifest: m, outcome: stage && !this.workers[STAGE_AGENT[stage]]?.run ? `waiting_on_${STAGE_AGENT[stage]}` : 'stalled' };
    }
    const m = await this.store.read(jobId);
    return { jobId, state: m.state, manifest: m, outcome: 'max_steps' };
  }
}

#!/usr/bin/env node
// bookfactory — AGENT_05 orchestrator CLI
//
//   bookfactory run-job <inbox-folder|job_id> [--force] [--simulate-upstream] [--priority p] [--css-overrides f.json] [--wait real|none]
//   bookfactory watch-inbox [--interval 30] [--once] [--simulate-upstream]
//   bookfactory retry-job <job_id> [--decision reextract|revalidate|recompose|rerender|reqa|cancel] [--now]
//   bookfactory audit-pdf <file.pdf> [--trim A4|A5|Letter|WxHmm] [--bleed mm] [--intent print|screen] [--expect-color rgb-full|grayscale] [--json]
//   bookfactory status [job_id] [--json]        bookfactory fingerprint <inbox-folder>
//
// Global: --bus-root DIR (local mirror, default /book-factory) | --drive [--credentials key.json]
//         --theme-root DIR (repeatable) --config FILE
import fs from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { createStorage, SchemaRegistry, ManifestStore, RealClock, BUS, join, resolveThemePack, THEME_PACKS_DIR } from '@book-factory/bus-protocol';
import { auditPdf } from '@book-factory/tray3-qa';
import { createOrchestrator, loadConfig, inboxDataset, fingerprint, ORCHESTRATOR_VERSION, IntakeRegistry, REVIEW_DECISION_TARGET } from '../src/index.mjs';

const { values: o, positionals: pos } = parseArgs({
  allowPositionals: true,
  options: {
    'bus-root': { type: 'string', default: process.env.BF_BUS_ROOT ?? '/book-factory' },
    drive: { type: 'boolean' }, credentials: { type: 'string' }, config: { type: 'string' },
    'theme-root': { type: 'string', multiple: true }, 'simulate-upstream': { type: 'boolean' }, 'external-upstream': { type: 'boolean' },
    force: { type: 'boolean' }, priority: { type: 'string' }, 'css-overrides': { type: 'string' }, wait: { type: 'string', default: 'none' },
    interval: { type: 'string', default: '30' }, once: { type: 'boolean' },
    decision: { type: 'string' }, now: { type: 'boolean' },
    trim: { type: 'string' }, bleed: { type: 'string' }, intent: { type: 'string', default: 'print' }, 'expect-color': { type: 'string' }, title: { type: 'string' },
    json: { type: 'boolean' }, quiet: { type: 'boolean' }, help: { type: 'boolean', short: 'h' },
  },
});
const cmd = pos[0];
const out = (x) => process.stdout.write(typeof x === 'string' ? x + '\n' : JSON.stringify(x, null, 2) + '\n');
const die = (m, c = 2) => { process.stderr.write(`bookfactory: ${m}\n`); process.exit(c); };

async function orchestrator() {
  const config = await loadConfig(o.config ?? undefined);
  return createOrchestrator({ config, busRoot: o['bus-root'], drive: o.drive, credentials: o.credentials, themeRoots: o['theme-root'], simulateUpstream: o['simulate-upstream'], externalUpstream: o['external-upstream'], echo: !o.quiet && !o.json });
}

function summary(r) {
  const m = r.manifest;
  return { job_id: r.jobId, state: r.state, outcome: r.outcome, ...(r.due ? { retry_due: r.due } : {}), qa: m.qa, versions: m.versions, transitions: m.history.length,
    last: m.history.slice(-1)[0]?.note, outbox: r.state === 'PUBLISHED' ? `${BUS.outbox}/${r.jobId}/` : null };
}

async function main() {
  if (!cmd || o.help) {
    out(`bookfactory ${ORCHESTRATOR_VERSION} — AGENT_05 Automation & Pipeline Orchestrator\n\n  run-job <inbox-folder|job_id>   mint (or resume) and drive one job\n  watch-inbox [--once]           poll 01_INBOX_RAW + bus sentinels every >=30 s\n  retry-job <job_id>             operator retry / MANUAL_REVIEW decision\n  audit-pdf <file.pdf>           standalone AGENT_06 preflight\n  status [job_id]                registry overview\n  fingerprint <inbox-folder>     compute the request build fingerprint`);
    return;
  }
  if (cmd === 'audit-pdf') {
    const file = pos[1] ?? die('audit-pdf requires a PDF path');
    const storage = createStorage({ kind: 'localfs', root: o['bus-root'] });
    const schemas = await SchemaRegistry.load(storage).catch(() => null);
    const theme = schemas ? (await resolveThemePack(storage, 'theme-template-neutral', { roots: o['theme-root'] ?? [THEME_PACKS_DIR] }).catch(() => null))?.theme : null;
    const t = o.trim && /^([0-9.]+)x([0-9.]+)(mm)?$/i.exec(o.trim);
    const res = await auditPdf(await fs.readFile(file), { fileName: path.basename(file), intent: o.intent, theme, trim: t ? { width_mm: Number(t[1]), height_mm: Number(t[2]) } : o.trim ?? null,
      bleedMm: o.bleed ?? null, expectColor: o['expect-color'] ?? null, title: o.title, schemas });
    if (o.json) out(res);
    else { out(`${res.file}: ${res.verdict} (${res.page_count} pages, ${res.intent}, trim ${res.trim.preset}, DPI floor ${res.image_dpi_threshold})`); for (const f of res.findings) out(`  [${f.level}] ${f.code} ${f.detail}`); }
    process.exitCode = res.verdict === 'PASS' ? 0 : 1;
    return;
  }
  if (cmd === 'fingerprint') {
    const folder = pos[1] ?? die('fingerprint requires an inbox folder');
    const orch = await orchestrator();
    const ds = await inboxDataset(orch.storage, join(BUS.inbox, folder));
    const hints = ds.files.find((f) => f.file_name === 'ingest-hints.json') ? await orch.storage.readJson(join(BUS.inbox, folder, 'ingest-hints.json')) : {};
    const theme = await resolveThemePack(orch.storage, hints.theme_pack_hint ?? orch.config.defaults.theme_pack_id, { roots: orch.themeRoots });
    out(fingerprint({ datasetHash: ds.dataset_hash, theme, pipelineRelease: orch.config.pipeline_release }));
    return;
  }
  const orch = await orchestrator();
  if (cmd === 'run-job') {
    const target = pos[1] ?? die('run-job requires an inbox folder name or job_id');
    let jobId = target;
    if (!(await orch.store.exists(target))) {
      const css = o['css-overrides'] ? JSON.parse(await fs.readFile(o['css-overrides'], 'utf8')) : null;
      const res = await orch.pollInbox({ onlyFolder: target, force: o.force, cssOverrides: css, priority: o.priority });
      const hit = res.find((x) => x.folder === target);
      if (!hit) {
        const prior = await new IntakeRegistry(orch.storage).lookupFolder(target);
        if (!prior) die(`no sealed folder 01_INBOX_RAW/${target} and no job ${target}`);
        jobId = prior.job_id;
        if (!o.quiet) out(`folder already decided (${prior.decision}) -> ${jobId}`);
      } else {
        jobId = hit.jobId;
        if (hit.decision.startsWith('DEDUPLICATED')) { out(o.json ? { folder: target, ...hit } : `${target}: identical build already ${hit.decision === 'DEDUPLICATED_PUBLISHED' ? 'published' : 'in flight'} as ${hit.jobId} (fingerprint ${hit.fingerprint.slice(0, 16)}…) — skipped; use --force to rebuild`); return; }
      }
    }
    const r = await orch.runJob(jobId, { wait: o.wait });
    out(o.json ? summary(r) : `${jobId}: ${r.state} (${r.outcome})${r.state === 'PUBLISHED' ? ` -> ${BUS.outbox}/${jobId}/` : ''}`);
    process.exitCode = r.state === 'PUBLISHED' ? 0 : 1;
    return;
  }
  if (cmd === 'watch-inbox') {
    const interval = Math.max(orch.config.policy.poll_interval_seconds, Number(o.interval)) * 1000;
    for (;;) {
      const t = await orch.tick();
      if (!o.quiet) out(`[${orch.clock.iso()}] minted=${t.minted.length} moved=${t.moved} dispatched=${t.dispatched}`);
      if (o.once) return;
      await new Promise((r) => setTimeout(r, interval));
    }
  }
  if (cmd === 'retry-job') {
    const jobId = pos[1] ?? die('retry-job requires a job_id');
    const m = await orch.store.read(jobId);
    if (m.state === 'MANUAL_REVIEW') {
      const decision = o.decision ?? die(`job is in MANUAL_REVIEW: pass --decision ${Object.keys(REVIEW_DECISION_TARGET).join('|')}`);
      if (!REVIEW_DECISION_TARGET[decision]) die(`invalid decision ${decision}`);
      await orch.store.mutate(jobId, 'HUMAN_OPERATOR', (d) => { d.review_decision = decision; d.history.push({ at: orch.clock.iso(), actor: 'HUMAN_OPERATOR', to_state: d.state, note: `operator review_decision=${decision} via bookfactory retry-job` }); });
    } else if (/_FAILED$/.test(m.state) || m.state === 'QA_RUNNING') {
      if (o.now) await orch.store.mutate(jobId, 'AGENT_05', (d) => { for (const s of Object.values(d.retries)) if (s.next_retry_at) s.next_retry_at = orch.clock.iso(); d.history.push({ at: orch.clock.iso(), actor: 'AGENT_05', to_state: d.state, note: 'operator requested immediate retry (backoff waived)' }); });
    } else if (m.state === 'PUBLISHED') die('published releases are immutable; corrections spawn a new job (upload again or run-job <folder> --force)');
    const r = await orch.runJob(jobId, { wait: o.wait });
    out(o.json ? summary(r) : `${jobId}: ${r.state} (${r.outcome})`);
    return;
  }
  if (cmd === 'status') {
    const ms = pos[1] ? [await orch.store.read(pos[1])] : await orch.store.readAll();
    if (o.json) out(ms);
    else for (const m of ms) out(`${m.job_id}  ${m.state.padEnd(20)} ${m.priority.padEnd(6)} qa=${m.qa?.gate_status ?? '-'}  ${m.history.slice(-1)[0].note.slice(0, 90)}`);
    return;
  }
  die(`unknown command ${cmd}`);
}

main().catch((err) => { process.stderr.write(`bookfactory: ${err.stack ?? err}\n`); process.exit(1); });

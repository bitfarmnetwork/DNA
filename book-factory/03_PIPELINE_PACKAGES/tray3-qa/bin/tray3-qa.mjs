#!/usr/bin/env node
// tray3-qa — AGENT_06 command line.
//   tray3-qa audit <file.pdf> [--trim A4|A5|Letter|WxHmm] [--bleed mm] [--crop-marks] [--intent print|screen]
//                             [--expect-color rgb-full|grayscale] [--title T] [--expect-font F]... [--json] [--out file]
//   tray3-qa gate <job_id>    [--bus-root DIR] [--theme-root DIR]... [--no-lease]
//   tray3-qa watch            [--bus-root DIR] [--interval 30] [--once] [--theme-root DIR]...
//   tray3-qa baseline capture <job_id> [--bus-root DIR]
import fs from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';
import {
  createStorage, SchemaRegistry, ManifestStore, RealClock, JsonlLogger, THEME_PACKS_DIR, readSentinel, ARTIFACTS, join, resolveThemePack,
} from '@book-factory/bus-protocol';
import { auditPdf, runQaGate, runQaJob, QA_PATHS, BaselineStore, QA_VERSION } from '../src/index.mjs';

const { values: o, positionals: pos } = parseArgs({
  allowPositionals: true,
  options: {
    'bus-root': { type: 'string', default: process.env.BF_BUS_ROOT ?? '/book-factory' },
    'theme-root': { type: 'string', multiple: true }, 'schema-compat': { type: 'string', multiple: true },
    trim: { type: 'string' }, bleed: { type: 'string' }, 'crop-marks': { type: 'boolean' },
    intent: { type: 'string', default: 'print' }, 'expect-color': { type: 'string' }, title: { type: 'string' },
    'expect-font': { type: 'string', multiple: true }, json: { type: 'boolean' }, out: { type: 'string' },
    interval: { type: 'string', default: '30' }, once: { type: 'boolean' }, 'no-lease': { type: 'boolean' },
    help: { type: 'boolean', short: 'h' },
  },
});

const cmd = pos[0];
const die = (msg, code = 2) => { process.stderr.write(`tray3-qa: ${msg}\n`); process.exit(code); };

async function context() {
  const storage = createStorage({ kind: 'localfs', root: o['bus-root'] });
  const schemas = await SchemaRegistry.load(storage, { compat: o['schema-compat'] ?? [] });
  const clock = new RealClock();
  const store = new ManifestStore({ storage, schemas, clock });
  const themeRoots = o['theme-root']?.length ? o['theme-root'] : [THEME_PACKS_DIR];
  return { storage, schemas, clock, store, themeRoots };
}

function parseTrim(v) {
  if (!v) return null;
  const m = /^([0-9.]+)x([0-9.]+)(mm)?$/i.exec(v);
  return m ? { width_mm: Number(m[1]), height_mm: Number(m[2]) } : v;
}

async function main() {
  if (!cmd || o.help) {
    process.stdout.write(`tray3-qa ${QA_VERSION} — AGENT_06 QA, Validation & Print Compliance\n\n  audit <file.pdf> [options]   standalone preflight (QAC-001..012)\n  gate <job_id>                run the publication gate on a rendered job\n  watch [--once]               poll QUEUED_QA jobs and gate them (lease-holding worker)\n  baseline capture <job_id>    promote a PASS job's snapshots to the lineage baseline store\n`);
    return;
  }
  if (cmd === 'audit') {
    const file = pos[1] ?? die('audit requires a PDF path');
    const ctx = await context().catch(() => null);
    // Default geometry: the bus's template Theme Pack when reachable (margins/bleed/crop policy), else built-in defaults.
    const theme = ctx ? (await resolveThemePack(ctx.storage, 'theme-template-neutral', { roots: ctx.themeRoots }).catch(() => null))?.theme ?? null : null;
    const res = await auditPdf(await fs.readFile(file), {
      fileName: path.basename(file), intent: o.intent, theme, trim: parseTrim(o.trim), bleedMm: o.bleed ?? null, cropMarks: o['crop-marks'] ?? null,
      expectColor: o['expect-color'] ?? null, title: o.title, expectFonts: o['expect-font'] ?? [], schemas: ctx?.schemas ?? null,
    });
    if (o.out) await fs.writeFile(o.out, JSON.stringify(res, null, 2) + '\n');
    if (o.json) process.stdout.write(JSON.stringify(res, null, 2) + '\n');
    else {
      process.stdout.write(`${res.file}  ${res.page_count} pages  intent=${res.intent}  trim=${res.trim.preset}  profile=${res.stress_profile}\nverdict: ${res.verdict} — ${res.verdict_reason}\n`);
      for (const [k, v] of Object.entries(res.checks)) process.stdout.write(`  ${v.status.padEnd(4)}  ${k}\n`);
      for (const f of res.findings) process.stdout.write(`  [${f.level}] ${f.code} ${f.detail}${f.reroute_to ? ` -> ${f.reroute_to}` : ''}\n`);
    }
    process.exitCode = res.verdict === 'PASS' ? 0 : 1;
    return;
  }
  const ctx = await context();
  const logFor = (jobId) => new JsonlLogger({ storage: ctx.storage, agent: 'AGENT_06', clock: ctx.clock, files: [QA_PATHS.log(jobId)], echo: true });
  if (cmd === 'gate') {
    const jobId = pos[1] ?? die('gate requires a job_id');
    const leased = !o['no-lease'] && await ctx.store.exists(jobId);
    const out = leased
      ? await runQaJob({ ...ctx, jobId, logger: logFor(jobId) })
      : { ok: true, ...(await runQaGate({ ...ctx, jobId, logger: logFor(jobId) })) };
    if (!out.ok) die(`${out.code}: ${out.error?.message ?? out.error}`, 1);
    process.stdout.write(`${jobId}: ${out.report.summary.gate_status} (${out.report.summary.total_blockers} blockers, ${out.report.summary.total_warnings} warnings, ${out.report.stress_profile})\n`);
    process.exitCode = out.report.summary.gate_status === 'PASS' ? 0 : 1;
    return;
  }
  if (cmd === 'watch') {
    const interval = Math.max(30, Number(o.interval)) * 1000; // governance: poll >= 30 s
    for (;;) {
      for (const m of await ctx.store.readAll()) {
        if (m.state !== 'QUEUED_QA' || m.lock) continue;
        if (!(await readSentinel(ctx.storage, m.job_id, 'render'))) continue;
        const out = await runQaJob({ ...ctx, jobId: m.job_id, logger: logFor(m.job_id) });
        process.stdout.write(`${m.job_id}: ${out.ok ? out.report.summary.gate_status : `error ${out.code}`}\n`);
      }
      if (o.once) return;
      await new Promise((r) => setTimeout(r, interval));
    }
  }
  if (cmd === 'baseline' && pos[1] === 'capture') {
    const jobId = pos[2] ?? die('baseline capture requires a job_id');
    const report = await ctx.storage.readJson(ARTIFACTS.qaReport(jobId));
    const book = await ctx.storage.readJson(ARTIFACTS.validatedBook(jobId));
    const theme = await resolveThemePack(ctx.storage, book.lineage.theme_pack_id, { roots: ctx.themeRoots });
    const snapshots = {};
    for (const ed of ['full-colour', 'ink-saving']) {
      snapshots[ed] = new Map();
      for (const e of await ctx.storage.list(join(QA_PATHS.work(jobId), 'snapshots', ed))) {
        const n = Number(/p(\d+)\.png$/.exec(e.name)?.[1]);
        if (n) snapshots[ed].set(n, await ctx.storage.readBytes(e.path));
      }
    }
    const res = await new BaselineStore({ storage: ctx.storage }).capture({
      jobId, themeId: theme.themeId, themeVersion: theme.version, datasetHash: book.lineage.dataset_hash, snapshots,
      pageCounts: Object.fromEntries(report.editions.map((e) => [e.edition_id, e.page_count])), report, capturedAt: ctx.clock.iso(),
    });
    process.stdout.write(`baseline ${res.id} captured (${Object.values(res.meta.pages).flat().length} pages)\n`);
    return;
  }
  die(`unknown command ${cmd}`);
}

main().catch((err) => { process.stderr.write(`tray3-qa: ${err.stack ?? err}\n`); process.exit(1); });

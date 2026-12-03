#!/usr/bin/env node
// tray1-editorial — AGENT_02 standalone CLI & polling daemon.
//   tray1-editorial validate <job_id> [--bus-root DIR] [--theme-root DIR]... [--no-lease] [--json]
//   tray1-editorial watch             [--bus-root DIR] [--theme-root DIR]... [--interval 30] [--once]
import { parseArgs } from 'node:util';
import {
  createStorage, SchemaRegistry, ManifestStore, RealClock, JsonlLogger, PACKAGE_DIR, THEME_PACKS_DIR, readSentinel, join,
} from '@book-factory/bus-protocol';
import { EDITORIAL_ENGINE, EDITORIAL_VERSION, runEditorial, runEditorialJob } from '../src/index.mjs';

const { values: o, positionals: pos } = parseArgs({
  allowPositionals: true,
  options: {
    'bus-root': { type: 'string', default: process.env.BF_BUS_ROOT ?? '/book-factory' },
    'theme-root': { type: 'string', multiple: true },
    interval: { type: 'string', default: '30' },
    once: { type: 'boolean' },
    'no-lease': { type: 'boolean' },
    json: { type: 'boolean' },
    help: { type: 'boolean', short: 'h' },
  },
});

const cmd = pos[0];
const die = (m, c = 2) => { process.stderr.write(`tray1-editorial: ${m}\n`); process.exit(c); };

async function main() {
  if (!cmd || o.help) {
    process.stdout.write(`${EDITORIAL_ENGINE} ${EDITORIAL_VERSION} — AGENT_02 Editorial Intelligence & Content Architect\n\n  validate <job_id>  structure & validate a job into 03_STAGE_VALIDATED\n  watch [--once]     poll QUEUED_VALIDATE jobs (>=30s) and process under lease\n`);
    return;
  }
  const storage = createStorage({ kind: 'localfs', root: o['bus-root'] });
  const schemas = await SchemaRegistry.load(storage);
  const clock = new RealClock();
  const store = new ManifestStore({ storage, schemas, clock });
  const themeRoots = o['theme-root']?.length ? o['theme-root'] : [THEME_PACKS_DIR];
  const logFor = (jobId) => new JsonlLogger({ storage, agent: 'AGENT_02', clock, files: [join(PACKAGE_DIR.AGENT_02, 'logs', `${jobId}.log`)], echo: !o.json });

  if (cmd === 'validate') {
    const jobId = pos[1] ?? die('validate requires <job_id>');
    const useLease = !o['no-lease'] && (await store.exists(jobId));
    const res = useLease
      ? await runEditorialJob({ storage, store, schemas, clock, jobId, themeRoots, logger: logFor(jobId) })
      : { ok: true, ...(await runEditorial({ storage, schemas, clock, jobId, themeRoots, logger: logFor(jobId) })) };
    if (!res.ok) die(`${res.code}: ${res.error?.message ?? res.error}`, 1);
    if (o.json) process.stdout.write(JSON.stringify(res.book.editorial_summary, null, 2) + '\n');
    else process.stdout.write(`${jobId}: validated ${res.book.editorial_summary.counts.chapters} chapters / ${res.book.editorial_summary.counts.blocks} blocks (strict)\n`);
    return;
  }
  if (cmd === 'watch') {
    const interval = Math.max(30, Number(o.interval)) * 1000;
    for (;;) {
      for (const m of await store.readAll()) {
        if (m.state !== 'QUEUED_VALIDATE' || m.lock) continue;
        if (!(await readSentinel(storage, m.job_id, 'extract'))) continue;
        await runEditorialJob({ storage, store, schemas, clock, jobId: m.job_id, themeRoots, logger: logFor(m.job_id) });
      }
      if (o.once) return;
      await new Promise((r) => setTimeout(r, interval));
    }
  }
  die(`unknown command ${cmd}`);
}

main().catch((err) => { process.stderr.write(`tray1-editorial: ${err.stack ?? err}\n`); process.exit(1); });

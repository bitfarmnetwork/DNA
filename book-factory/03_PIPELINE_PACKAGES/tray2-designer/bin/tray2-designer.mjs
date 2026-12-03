#!/usr/bin/env node
// tray2-designer — AGENT_03 standalone CLI & polling daemon.
//   tray2-designer compose <job_id> [--bus-root DIR] [--theme-root DIR]... [--no-lease] [--json]
//   tray2-designer watch            [--bus-root DIR] [--theme-root DIR]... [--interval 30] [--once]
import { parseArgs } from 'node:util';
import {
  createStorage, SchemaRegistry, ManifestStore, RealClock, JsonlLogger, PACKAGE_DIR, THEME_PACKS_DIR, readSentinel, join,
} from '@book-factory/bus-protocol';
import { DESIGNER_ENGINE, DESIGNER_VERSION, runComposition, runDesignerJob } from '../src/index.mjs';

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
const die = (m, c = 2) => { process.stderr.write(`tray2-designer: ${m}\n`); process.exit(c); };

async function main() {
  if (!cmd || o.help) {
    process.stdout.write(`${DESIGNER_ENGINE} ${DESIGNER_VERSION} — AGENT_03 Book Designer & HTML/CSS Architect\n\n  compose <job_id>   compose Paged Media bundle into 04_STAGE_COMPOSED\n  watch [--once]     poll QUEUED_COMPOSE jobs (>=30s) and compose under lease\n`);
    return;
  }
  const storage = createStorage({ kind: 'localfs', root: o['bus-root'] });
  const schemas = await SchemaRegistry.load(storage);
  const clock = new RealClock();
  const store = new ManifestStore({ storage, schemas, clock });
  const themeRoots = o['theme-root']?.length ? o['theme-root'] : [THEME_PACKS_DIR];
  const logFor = (jobId) => new JsonlLogger({ storage, agent: 'AGENT_03', clock, files: [join(PACKAGE_DIR.AGENT_03, 'logs', `${jobId}.log`)], echo: !o.json });

  if (cmd === 'compose') {
    const jobId = pos[1] ?? die('compose requires <job_id>');
    const useLease = !o['no-lease'] && (await store.exists(jobId));
    const res = useLease
      ? await runDesignerJob({ storage, store, schemas, clock, jobId, themeRoots, logger: logFor(jobId) })
      : { ok: true, ...(await runComposition({ storage, schemas, clock, jobId, themeRoots, logger: logFor(jobId) })) };
    if (!res.ok) die(`${res.code}: ${res.error?.message ?? res.error}`, 1);
    if (o.json) process.stdout.write(JSON.stringify(res.manifest, null, 2) + '\n');
    else process.stdout.write(`${jobId}: composed ${res.manifest.files.length} files (composed_hash ${res.composedHash})\n`);
    return;
  }
  if (cmd === 'watch') {
    const interval = Math.max(30, Number(o.interval)) * 1000;
    for (;;) {
      for (const m of await store.readAll()) {
        if (m.state !== 'QUEUED_COMPOSE' || m.lock) continue;
        if (!(await readSentinel(storage, m.job_id, 'validate'))) continue;
        await runDesignerJob({ storage, store, schemas, clock, jobId: m.job_id, themeRoots, logger: logFor(m.job_id) });
      }
      if (o.once) return;
      await new Promise((r) => setTimeout(r, interval));
    }
  }
  die(`unknown command ${cmd}`);
}

main().catch((err) => { process.stderr.write(`tray2-designer: ${err.stack ?? err}\n`); process.exit(1); });

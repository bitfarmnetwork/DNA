#!/usr/bin/env node
// tray2-renderer — AGENT_04 standalone CLI & polling daemon.
//   tray2-renderer render <job_id> [--bus-root DIR] [--theme-root DIR]... [--no-lease] [--json]
//   tray2-renderer watch           [--bus-root DIR] [--theme-root DIR]... [--interval 30] [--once]
import { parseArgs } from 'node:util';
import {
  createStorage, SchemaRegistry, ManifestStore, RealClock, JsonlLogger, PACKAGE_DIR, THEME_PACKS_DIR, readSentinel, join,
} from '@book-factory/bus-protocol';
import { RENDERER_ENGINE, RENDERER_VERSION, runRender, runRendererJob } from '../src/index.mjs';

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
const die = (m, c = 2) => { process.stderr.write(`tray2-renderer: ${m}\n`); process.exit(c); };

async function main() {
  if (!cmd || o.help) {
    process.stdout.write(`${RENDERER_ENGINE} ${RENDERER_VERSION} — AGENT_04 PDF Print Engine Specialist\n\n  render <job_id>    render composed bundle into 05_STAGE_RENDERED PDFs\n  watch [--once]     poll QUEUED_RENDER jobs (>=30s) and render under lease\n`);
    return;
  }
  const storage = createStorage({ kind: 'localfs', root: o['bus-root'] });
  const schemas = await SchemaRegistry.load(storage);
  const clock = new RealClock();
  const store = new ManifestStore({ storage, schemas, clock });
  const themeRoots = o['theme-root']?.length ? o['theme-root'] : [THEME_PACKS_DIR];
  const logFor = (jobId) => new JsonlLogger({ storage, agent: 'AGENT_04', clock, files: [join(PACKAGE_DIR.AGENT_04, 'logs', `${jobId}.log`)], echo: !o.json });

  if (cmd === 'render') {
    const jobId = pos[1] ?? die('render requires <job_id>');
    const useLease = !o['no-lease'] && (await store.exists(jobId));
    const res = useLease
      ? await runRendererJob({ storage, store, schemas, clock, jobId, themeRoots, logger: logFor(jobId) })
      : { ok: true, ...(await runRender({ storage, schemas, clock, jobId, themeRoots, logger: logFor(jobId) })) };
    if (!res.ok) die(`${res.code}: ${res.error?.message ?? res.error}`, 1);
    if (o.json) process.stdout.write(JSON.stringify(res.renderManifest, null, 2) + '\n');
    else process.stdout.write(`${jobId}: rendered ${res.editions['full-colour'].page_count} pages x 2 editions\n`);
    return;
  }
  if (cmd === 'watch') {
    const interval = Math.max(30, Number(o.interval)) * 1000;
    for (;;) {
      for (const m of await store.readAll()) {
        if (m.state !== 'QUEUED_RENDER' || m.lock) continue;
        if (!(await readSentinel(storage, m.job_id, 'compose'))) continue;
        await runRendererJob({ storage, store, schemas, clock, jobId: m.job_id, themeRoots, logger: logFor(m.job_id) });
      }
      if (o.once) return;
      await new Promise((r) => setTimeout(r, interval));
    }
  }
  die(`unknown command ${cmd}`);
}

main().catch((err) => { process.stderr.write(`tray2-renderer: ${err.stack ?? err}\n`); process.exit(1); });

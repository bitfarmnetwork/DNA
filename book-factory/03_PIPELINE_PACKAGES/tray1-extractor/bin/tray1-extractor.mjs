#!/usr/bin/env node
// tray1-extractor — AGENT_01 standalone CLI & polling daemon.
//   tray1-extractor extract <job_id> [--bus-root DIR] [--no-lease] [--json]
//   tray1-extractor watch            [--bus-root DIR] [--interval 30] [--once]
import { parseArgs } from 'node:util';
import {
  createStorage, SchemaRegistry, ManifestStore, RealClock, JsonlLogger, PACKAGE_DIR, join,
} from '@book-factory/bus-protocol';
import { ENGINE_NAME, ENGINE_VERSION, runExtraction, runExtractorJob } from '../src/index.mjs';

const { values: o, positionals: pos } = parseArgs({
  allowPositionals: true,
  options: {
    'bus-root': { type: 'string', default: process.env.BF_BUS_ROOT ?? '/book-factory' },
    interval: { type: 'string', default: '30' },
    once: { type: 'boolean' },
    'no-lease': { type: 'boolean' },
    json: { type: 'boolean' },
    help: { type: 'boolean', short: 'h' },
  },
});

const cmd = pos[0];
const die = (m, c = 2) => { process.stderr.write(`tray1-extractor: ${m}\n`); process.exit(c); };

async function main() {
  if (!cmd || o.help) {
    process.stdout.write(`${ENGINE_NAME} ${ENGINE_VERSION} — AGENT_01 Data Architect & Extraction Engineer\n\n  extract <job_id>   extract a sealed job folder into 02_STAGE_EXTRACTED\n  watch [--once]     poll QUEUED_EXTRACT jobs (>=30s) and process under lease\n`);
    return;
  }
  const storage = createStorage({ kind: 'localfs', root: o['bus-root'] });
  const schemas = await SchemaRegistry.load(storage);
  const clock = new RealClock();
  const store = new ManifestStore({ storage, schemas, clock });
  const logFor = (jobId) => new JsonlLogger({ storage, agent: 'AGENT_01', clock, files: [join(PACKAGE_DIR.AGENT_01, 'logs', `${jobId}.log`)], echo: !o.json });

  if (cmd === 'extract') {
    const jobId = pos[1] ?? die('extract requires <job_id>');
    const useLease = !o['no-lease'] && (await store.exists(jobId));
    const res = useLease
      ? await runExtractorJob({ storage, store, schemas, clock, jobId, logger: logFor(jobId) })
      : { ok: true, ...(await runExtraction({ storage, schemas, clock, jobId, logger: logFor(jobId) })) };
    if (!res.ok) die(`${res.code}: ${res.error?.message ?? res.error}`, 1);
    if (o.json) process.stdout.write(JSON.stringify({ job_id: jobId, dataset_hash: res.datasetHash, summary: res.rawDoc.extraction_summary }, null, 2) + '\n');
    else process.stdout.write(`${jobId}: extracted ${res.rawDoc.extraction_summary.total_blocks} blocks (dataset_hash ${res.datasetHash})\n`);
    return;
  }
  if (cmd === 'watch') {
    const interval = Math.max(30, Number(o.interval)) * 1000;
    for (;;) {
      for (const m of await store.readAll()) {
        if (m.state !== 'QUEUED_EXTRACT' || m.lock) continue;
        await runExtractorJob({ storage, store, schemas, clock, jobId: m.job_id, logger: logFor(m.job_id) });
      }
      if (o.once) return;
      await new Promise((r) => setTimeout(r, interval));
    }
  }
  die(`unknown command ${cmd}`);
}

main().catch((err) => { process.stderr.write(`tray1-extractor: ${err.stack ?? err}\n`); process.exit(1); });

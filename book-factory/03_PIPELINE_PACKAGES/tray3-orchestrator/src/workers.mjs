// Worker registry. AGENT_05 never performs worker-stage work itself (AGENT_05 §6): it dispatches to
// the owning agent's runtime.
//   - AGENT_06: in-process adapter over @book-factory/tray3-qa (lease-holding runQaJob)
//   - AGENT_01..04 (default production mode): in-process adapters over the real Tray 1 & Tray 2
//     packages (@book-factory/tray1-extractor, tray1-editorial, tray2-designer, tray2-renderer).
//   - With --external-upstream (externalUpstream: true): AGENT_01..04 run as standalone `watch`
//     OS daemons on the bus and AGENT_05 observes leases/sentinels only.
//   - With --simulate-upstream (simulateUpstream: true): contract-conformant REFERENCE TEST DOUBLES
//     from test/harness/reference-workers are registered for fault-injection verification.
import { JsonlLogger, PACKAGE_DIR, join } from '@book-factory/bus-protocol';
import { runExtractorJob } from '@book-factory/tray1-extractor';
import { runEditorialJob } from '@book-factory/tray1-editorial';
import { runDesignerJob } from '@book-factory/tray2-designer';
import { runRendererJob } from '@book-factory/tray2-renderer';
import { runQaJob, auditPdf, analyzePdf, pageRoles, buildExpectations } from '@book-factory/tray3-qa';

export function qaWorker(o) {
  return {
    agent: 'AGENT_06', mode: 'in-process',
    run: ({ jobId, onLeaseAcquired }) => runQaJob({
      storage: o.storage, store: o.orchestrator.store, schemas: o.orchestrator.schemas, clock: o.clock, jobId, themeRoots: o.orchestrator.themeRoots,
      logger: new JsonlLogger({ storage: o.storage, agent: 'AGENT_06', clock: o.clock, files: [join(PACKAGE_DIR.AGENT_06, 'logs', `${jobId}.log`)] }),
      onLeaseAcquired, rasterizer: o.rasterizer ?? null,
    }),
  };
}

export function productionWorkers(o) {
  const mkLog = (agent, jobId) =>
    new JsonlLogger({ storage: o.storage, agent, clock: o.clock, files: [join(PACKAGE_DIR[agent], 'logs', `${jobId}.log`)] });
  return {
    AGENT_01: {
      agent: 'AGENT_01', mode: 'in-process (@book-factory/tray1-extractor)',
      run: ({ jobId, onLeaseAcquired }) => runExtractorJob({
        storage: o.storage, store: o.orchestrator.store, schemas: o.orchestrator.schemas, clock: o.clock, jobId,
        logger: mkLog('AGENT_01', jobId), onLeaseAcquired,
      }),
    },
    AGENT_02: {
      agent: 'AGENT_02', mode: 'in-process (@book-factory/tray1-editorial)',
      run: ({ jobId, onLeaseAcquired }) => runEditorialJob({
        storage: o.storage, store: o.orchestrator.store, schemas: o.orchestrator.schemas, clock: o.clock, jobId,
        themeRoots: o.orchestrator.themeRoots, defaultThemeId: o.orchestrator.config.defaults.theme_pack_id,
        logger: mkLog('AGENT_02', jobId), onLeaseAcquired,
      }),
    },
    AGENT_03: {
      agent: 'AGENT_03', mode: 'in-process (@book-factory/tray2-designer)',
      run: ({ jobId, onLeaseAcquired }) => runDesignerJob({
        storage: o.storage, store: o.orchestrator.store, schemas: o.orchestrator.schemas, clock: o.clock, jobId,
        themeRoots: o.orchestrator.themeRoots, logger: mkLog('AGENT_03', jobId), onLeaseAcquired,
      }),
    },
    AGENT_04: {
      agent: 'AGENT_04', mode: 'in-process (@book-factory/tray2-renderer)',
      run: ({ jobId, onLeaseAcquired }) => runRendererJob({
        storage: o.storage, store: o.orchestrator.store, schemas: o.orchestrator.schemas, clock: o.clock, jobId,
        themeRoots: o.orchestrator.themeRoots, logger: mkLog('AGENT_04', jobId), onLeaseAcquired,
      }),
    },
  };
}

export async function referenceWorkers(o) {
  const mod = await import('../test/harness/reference-workers/index.mjs');
  return mod.createReferenceWorkers(o);
}

// AGENT_06-backed helpers used by the release assembler (sample.pdf gate + page roles).
export function releaseQaHooks() {
  return {
    auditFn: (bytes, opts) => auditPdf(bytes, opts),
    analyzeFn: async (bytes) => {
      const model = await analyzePdf(bytes);
      const expect = buildExpectations({ book: { book_metadata: { title: model.info.title?.replace(/ — Sample$/, '') ?? null, trim_size: { preset: 'A4' } }, table_of_contents: [] }, theme: { print: { trims: { A4: { width_mm: 210, height_mm: 297 } }, margins: { inner_mm: 12, outer_mm: 12, top_mm: 12, bottom_mm: 12 }, bleed_mm: 0, crop_marks: false, duplex: false, default_trim: 'A4' }, target_group: 'general', target_group_presets: { general: { margin_profile: 'standard' } }, typography: {} } });
      return { numPages: model.numPages, roles: pageRoles(model, expect) };
    },
  };
}

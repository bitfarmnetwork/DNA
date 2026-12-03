// @book-factory/tray3-orchestrator — AGENT_05 Automation & Pipeline Orchestrator.
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createStorage, RealClock } from '@book-factory/bus-protocol';
import { Orchestrator } from './pipeline.mjs';
import { qaWorker, productionWorkers, referenceWorkers, releaseQaHooks } from './workers.mjs';

export { Orchestrator, INTEGRITY_CODES } from './pipeline.mjs';
export { StateMachine, STAGE_STATES, stageOfState, REVIEW_DECISION_TARGET } from './state-machine.mjs';
export { scanInbox, sniffMime, validateHints, mintJobId, IntakeRegistry, canonicalJobId } from './intake.mjs';
export { fingerprint, inboxDataset, BuildRegistry, FINGERPRINT_VERSION } from './fingerprint.mjs';
export { planRemediation, writeRemediation, readRemediation, remediationPath } from './remediation.mjs';
export { assembleRelease, buildSamplePdf, samplePages, GOVERNED } from './release.mjs';
export { sealOutboxRelease, verifyOutboxRelease } from './publish.mjs';
export { qaWorker, productionWorkers, referenceWorkers, releaseQaHooks } from './workers.mjs';

export const ORCHESTRATOR_VERSION = '1.0.0';
const HERE = path.dirname(fileURLToPath(import.meta.url));

export async function loadConfig(file = path.join(HERE, '..', 'config', 'orchestrator.config.json')) {
  return JSON.parse(await fs.readFile(file, 'utf8'));
}

/**
 * Build a ready orchestrator.
 * @param {object} o { busRoot | storage, clock, config, simulateUpstream, externalUpstream, themeRoots, echo, upstreamOptions }
 */
export async function createOrchestrator(o = {}) {
  const config = o.config ?? await loadConfig(o.configFile);
  const storage = o.storage ?? createStorage(o.drive ? { kind: 'gdrive', rootFolderId: config.drive.root_folder_id, credentials: o.credentials, knownFolderIds: config.drive.folders } : { kind: 'localfs', root: o.busRoot ?? process.env.BF_BUS_ROOT ?? '/book-factory' });
  const clock = o.clock ?? new RealClock();
  const orch = new Orchestrator({ storage, clock, config, themeRoots: o.themeRoots, echo: o.echo ?? false, ...releaseQaHooks() });
  await orch.init();
  orch.workers.AGENT_06 = qaWorker({ storage, clock, orchestrator: orch, rasterizer: o.rasterizer });
  if (o.simulateUpstream) {
    Object.assign(orch.workers, await referenceWorkers({ storage, clock, orchestrator: orch, ...(o.upstreamOptions ?? {}) }));
  } else if (!o.externalUpstream) {
    Object.assign(orch.workers, productionWorkers({ storage, clock, orchestrator: orch }));
  }
  return orch;
}

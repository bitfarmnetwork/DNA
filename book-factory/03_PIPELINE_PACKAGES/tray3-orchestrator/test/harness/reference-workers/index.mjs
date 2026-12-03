// REFERENCE TEST DOUBLES for Tray 1 (AGENT_01/02) and Tray 2 (AGENT_03/04).
// Loaded only with --simulate-upstream / createOrchestrator({ simulateUpstream: true }).
import { agent01 } from './agent01-extractor.mjs';
import { agent02 } from './agent02-editorial.mjs';
import { agent03 } from './agent03-designer.mjs';
import { agent04 } from './agent04-renderer.mjs';

export { HARNESS_VERSION } from './common.mjs';
export { composeBundle } from './agent03-designer.mjs';

// options: { templatePatches: true|false, faults: { AGENT_0x: ['E706', ...] }, crash: { AGENT_0x: n } }
export function createReferenceWorkers({ storage, clock, orchestrator, ...options }) {
  const ctx = { storage, clock, orchestrator, options };
  return { AGENT_01: agent01(ctx), AGENT_02: agent02(ctx), AGENT_03: agent03(ctx), AGENT_04: agent04(ctx) };
}

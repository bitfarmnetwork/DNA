// Isolated bus roots for end-to-end tests: governance, schemas and theme packs are copied from the
// /book-factory mirror (read-only truth); the IO bus starts empty; curricula are "uploaded" into
// 01_INBOX_RAW exactly as an operator would.
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { VirtualClock } from '@book-factory/bus-protocol';
import { createOrchestrator, loadConfig } from '../../src/index.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const MIRROR = process.env.BF_MIRROR ?? '/book-factory';
export const FIXTURES = path.resolve(HERE, '..', 'fixtures');
export const FIXTURE_THEME_ROOT = '03_PIPELINE_PACKAGES/tray3-orchestrator/test/fixtures/theme-packs';
export const THEME_ROOTS = ['02_THEME_PACKS', FIXTURE_THEME_ROOT];
const BUS_DIRS = ['01_INBOX_RAW', '02_STAGE_EXTRACTED', '03_STAGE_VALIDATED', '04_STAGE_COMPOSED', '05_STAGE_RENDERED', '06_STAGE_QA_REPORTS', '07_OUTBOX_PUBLISHED'];

export async function sandboxBus(label = 'e2e') {
  const base = process.env.BF_SANDBOX_DIR ?? os.tmpdir();
  await fs.mkdir(base, { recursive: true });
  const root = await fs.mkdtemp(path.join(base, `bf-${label}-`));
  for (const d of ['00_GOVERNANCE', '01_SCHEMA_CONTRACTS', '02_THEME_PACKS']) await fs.cp(path.join(MIRROR, d), path.join(root, d), { recursive: true });
  await fs.cp(path.join(FIXTURES, 'theme-packs'), path.join(root, FIXTURE_THEME_ROOT), { recursive: true });
  for (const d of BUS_DIRS) await fs.mkdir(path.join(root, '04_DRIVE_IO_BUS', d), { recursive: true });
  return root;
}

export async function upload(root, curriculum, folderName = curriculum) {
  const dst = path.join(root, '04_DRIVE_IO_BUS', '01_INBOX_RAW', folderName);
  await fs.cp(path.join(FIXTURES, 'curricula', curriculum), dst, { recursive: true });
  return folderName;
}

export async function harness({ label, clock = new VirtualClock('2026-12-01T09:00:00Z'), upstreamOptions = {}, config = null, rasterizer = null } = {}) {
  const root = await sandboxBus(label);
  const cfg = config ?? await loadConfig();
  const orch = await createOrchestrator({ busRoot: root, clock, config: cfg, simulateUpstream: true, themeRoots: THEME_ROOTS, upstreamOptions, rasterizer });
  return { root, orch, clock, storage: orch.storage };
}

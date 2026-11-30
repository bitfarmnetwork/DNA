#!/usr/bin/env node
/**
 * falcon.test.mjs
 *
 * End-to-end automated tests for the FALCON-01 Universal AI Agent Orientation System:
 *   1. JSON orientation output across all 10 readiness dimensions.
 *   2. Portable `falcon.mjs init <tmp-repo> --link-skills` bootstrapper.
 *   3. Mission lifecycle: `mission:new` -> Gate 1 failure when deliverable is missing ("Products > Reports") -> PASS once product is shipped.
 *   4. Two-stage knowledge harvesting: `harvest:new` quarantines in `memory/inbox/`, `harvest:promote` rejects broken `evidence_command`, and promotes valid entries to `memory/approved/` + updates `memory/INDEX.md`.
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FALCON_BIN = path.join(ROOT, 'scripts', 'falcon.mjs');

function runFalcon(args, envRoot = ROOT) {
  return spawnSync('node', [FALCON_BIN, ...args], {
    cwd: envRoot,
    env: { ...process.env, FALCON_ROOT: envRoot },
    encoding: 'utf8',
  });
}

// 1. Verify live repo `orient --json` returns all 10 required dimensions
const orientRes = runFalcon(['orient', '--mission', 'FALCON-M001-status-console', '--json']);
assert.equal(orientRes.status, 0, `orient failed: ${orientRes.stderr}`);
const brief = JSON.parse(orientRes.stdout);
for (const key of [
  'identity',
  'hierarchy',
  'knowledge',
  'skills',
  'mission',
  'governance',
  'workspace',
  'validation',
  'harvesting',
  'continuity',
]) {
  assert.ok(brief[key], `Missing orientation dimension: ${key}`);
}
assert.equal(brief.identity.role, 'ui-design-engineer');
assert.equal(brief.mission.id, 'FALCON-M001-status-console');
assert.ok(brief.skills.relevant_skills.some((s) => s.name === 'impeccable' && s.exists));

// 2. Test portable multi-repo `init` in an isolated temp workspace
const tmpRepo = fs.mkdtempSync(path.join(os.tmpdir(), 'falcon-init-test-'));
try {
  const initRes = runFalcon(['init', tmpRepo, '--org', 'Test Falcon Org', '--link-skills']);
  assert.equal(initRes.status, 0, `init failed: ${initRes.stderr}`);
  assert.ok(fs.existsSync(path.join(tmpRepo, 'AGENTS.md')));
  assert.ok(fs.existsSync(path.join(tmpRepo, 'DNA.md')));
  assert.ok(fs.existsSync(path.join(tmpRepo, 'protocol', 'GOVERNANCE.md')));
  assert.ok(fs.existsSync(path.join(tmpRepo, '.claude', 'skills', 'animate', 'SKILL.md')));

  const tmpFalcon = path.join(tmpRepo, 'scripts', 'falcon.mjs');
  const runTmp = (args) =>
    spawnSync('node', [tmpFalcon, ...args], {
      cwd: tmpRepo,
      env: { ...process.env, FALCON_ROOT: tmpRepo },
      encoding: 'utf8',
    });

  // 3. Create a mission and confirm Gate 1 REJECTS report-only completion when deliverable is missing
  const newMission = runTmp([
    'mission:new',
    '--id',
    'FALCON-M100-demo',
    '--title',
    'Ship calculator module',
    '--role',
    'fullstack-builder',
    '--domains',
    'tooling',
    '--skills',
    'pick-ui-library',
  ]);
  assert.equal(newMission.status, 0, newMission.stderr);

  // Override validation_commands in tmp mission to a fast check
  const mPath = path.join(tmpRepo, 'missions', 'FALCON-M100-demo', 'MISSION.md');
  fs.writeFileSync(
    mPath,
    fs.readFileSync(mPath, 'utf8').replace('node scripts/verify-dna.mjs', 'node -e "process.exit(0)"')
  );

  const failValidate = runTmp(['validate', '--mission', 'FALCON-M100-demo']);
  assert.notEqual(failValidate.status, 0, 'Validation MUST fail when deliverable product is missing');
  assert.match(failValidate.stderr, /Missing deliverable on disk/);

  // Materialize actual deliverable -> validation must now PASS
  const delivPath = path.join(tmpRepo, 'projects', 'demo', 'README.md');
  fs.mkdirSync(path.dirname(delivPath), { recursive: true });
  fs.writeFileSync(delivPath, '# Demo Calculator Module\n\nVerified functional deliverable shipped.\n');

  const passValidate = runTmp(['validate', '--mission', 'FALCON-M100-demo']);
  assert.equal(passValidate.status, 0, `Expected validation pass, got: ${passValidate.stderr}`);

  // 4. Test Two-Stage Knowledge Quarantine & Promotion Gate
  const badHarvest = runTmp([
    'harvest:new',
    '--slug',
    'unverified-claim',
    '--domain',
    'tooling',
    '--title',
    'Claim with failing evidence command',
    '--mission',
    'FALCON-M100-demo',
    '--evidence-path',
    'projects/demo/README.md',
    '--evidence-cmd',
    'node -e "process.exit(1)"',
  ]);
  assert.equal(badHarvest.status, 0, badHarvest.stderr);

  // Must NOT be in memory/approved yet
  assert.equal(fs.readdirSync(path.join(tmpRepo, 'memory', 'approved', 'architecture')).length, 0);

  // Attempting to promote with failing evidence_command MUST be rejected
  const rejectPromote = runTmp(['harvest:promote', 'unverified-claim']);
  assert.notEqual(rejectPromote.status, 0, 'Promotion MUST fail when evidence_command fails');

  // Create valid discovery with passing evidence_command -> promote succeeds
  const goodHarvest = runTmp([
    'harvest:new',
    '--slug',
    'verified-pattern',
    '--domain',
    'architecture',
    '--title',
    'Verified zero-dependency CLI pattern',
    '--mission',
    'FALCON-M100-demo',
    '--evidence-path',
    'projects/demo/README.md',
    '--evidence-cmd',
    'node -e "process.exit(0)"',
  ]);
  assert.equal(goodHarvest.status, 0, goodHarvest.stderr);

  const inboxFiles = fs.readdirSync(path.join(tmpRepo, 'memory', 'inbox')).filter((f) => f.includes('verified-pattern'));
  assert.equal(inboxFiles.length, 1);

  const okPromote = runTmp(['harvest:promote', inboxFiles[0], '--reviewer', 'qa-validator']);
  assert.equal(okPromote.status, 0, `Expected promote pass: ${okPromote.stderr}`);

  const indexMd = fs.readFileSync(path.join(tmpRepo, 'memory', 'INDEX.md'), 'utf8');
  assert.match(indexMd, /Verified zero-dependency CLI pattern/);
} finally {
  fs.rmSync(tmpRepo, { recursive: true, force: true });
}

console.log('falcon.test.mjs PASSED (orientation, portable init, deliverable gate, and harvest quarantine/promotion verified).');

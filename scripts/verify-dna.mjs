#!/usr/bin/env node
/**
 * verify-dna.mjs
 *
 * Audits the FALCON-01 / DNA repository to verify:
 * 1. All 24 canonical skills exist in `.agents/skills/` with valid SKILL.md frontmatter.
 * 2. Every entry in `skills-lock.json` is present on disk.
 * 3. Every multi-model / multi-agent entrypoint and 23 harness directories have zero broken links.
 * 4. All FALCON-01 orientation, hierarchy, governance, mission, memory, and validation files exist.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CANONICAL_DIR = path.join(ROOT, '.agents', 'skills');

const REQUIRED_SKILLS = [
  'design-taste-frontend',
  'frontend-design',
  'impeccable',
  'ui-ux-pro-max',
  'animate',
  'animate-expo',
  'animation-performance',
  'animation-vocabulary',
  'apple-design',
  'ask-emil',
  'ask-sonner',
  'break-ui',
  'choreograph',
  'emil-design-eng',
  'find-animation-opportunities',
  'gestures',
  'improve-animations',
  'learn-taste',
  'mobile-native',
  'pick-ui-library',
  'prototype',
  'remove-animations',
  'review-animations',
  'write-swift',
];

const REQUIRED_FILES = [
  'README.md',
  'AGENTS.md',
  'DNA.md',
  'CLAUDE.md',
  'GEMINI.md',
  'PRODUCT.md',
  'DESIGN.md',
  'skills-lock.json',
  'skills/CATALOG.md',
  'skills/_template/SKILL.template.md',
  '.cursor/rules/dna-shared.mdc',
  '.github/copilot-instructions.md',
  '.windsurfrules',
  '.clinerules',
  '.aider.conf.yml',
  '.impeccable/config.json',
  'protocol/BOOTSTRAP.md',
  'protocol/ORG.md',
  'protocol/GOVERNANCE.md',
  'protocol/VALIDATION.md',
  'protocol/HARVEST.md',
  'protocol/roles/architect.md',
  'protocol/roles/fullstack-builder.md',
  'protocol/roles/ui-design-engineer.md',
  'protocol/roles/qa-validator.md',
  'protocol/roles/knowledge-curator.md',
  'missions/REGISTRY.json',
  'missions/_template/MISSION.template.md',
  'missions/_template/HANDOVER.template.md',
  'memory/INDEX.md',
  'memory/inbox/_template.md',
  'design-system/README.md',
  'projects/README.md',
  'scripts/falcon.mjs',
  'scripts/sync-skills.mjs',
];

const HARNESS_DIRS = [
  '.agents/skills',
  'skills',
  '.claude/skills',
  '.cursor/skills',
  '.gemini/skills',
  '.agent/skills',
  '.github/skills',
  '.opencode/skills',
  '.windsurf/skills',
  '.roo/skills',
  '.grok/skills',
  '.qwen/skills',
  '.minimax/skills',
  '.dsh/skills',
  '.vibe/skills',
  '.kiro/skills',
  '.trae/skills',
  '.openhands/skills',
  '.devin/skills',
  '.goose/skills',
  '.continue/skills',
  '.hermes/skills',
  '.aider-desk/skills',
];

const errors = [];

for (const rel of REQUIRED_FILES) {
  if (!fs.existsSync(path.join(ROOT, rel))) {
    errors.push(`Missing required file: ${rel}`);
  }
}

const canonicalSkills = fs.existsSync(CANONICAL_DIR)
  ? fs.readdirSync(CANONICAL_DIR).filter((n) => !n.startsWith('.')).sort()
  : [];

for (const req of REQUIRED_SKILLS) {
  const skillMd = path.join(CANONICAL_DIR, req, 'SKILL.md');
  if (!fs.existsSync(skillMd)) {
    errors.push(`Missing canonical skill SKILL.md: .agents/skills/${req}/SKILL.md`);
    continue;
  }
  const content = fs.readFileSync(skillMd, 'utf8');
  if (!content.startsWith('---\n') && !content.startsWith('---\r\n')) {
    errors.push(`Invalid YAML frontmatter in .agents/skills/${req}/SKILL.md`);
  }
  if (!/^name:\s*\S+/m.test(content)) {
    errors.push(`Missing 'name:' in frontmatter of .agents/skills/${req}/SKILL.md`);
  }
}

const lockPath = path.join(ROOT, 'skills-lock.json');
if (fs.existsSync(lockPath)) {
  const lock = JSON.parse(fs.readFileSync(lockPath, 'utf8'));
  for (const lockedSkill of Object.keys(lock.skills || {})) {
    if (!fs.existsSync(path.join(CANONICAL_DIR, lockedSkill, 'SKILL.md'))) {
      errors.push(`Skill '${lockedSkill}' in skills-lock.json is missing from .agents/skills/`);
    }
  }
}

for (const harnessDir of HARNESS_DIRS) {
  const absDir = path.join(ROOT, harnessDir);
  if (!fs.existsSync(absDir)) {
    errors.push(`Missing harness skill directory: ${harnessDir}`);
    continue;
  }
  for (const skill of canonicalSkills) {
    const skillMd = path.join(absDir, skill, 'SKILL.md');
    if (!fs.existsSync(skillMd)) {
      errors.push(`Skill '${skill}' not readable via ${harnessDir}/${skill}/SKILL.md`);
    }
  }
}

function scanBrokenSymlinks(dir) {
  for (const name of fs.readdirSync(dir)) {
    if (name === '.git' || name === 'node_modules') continue;
    const full = path.join(dir, name);
    const lstat = fs.lstatSync(full);
    if (lstat.isSymbolicLink()) {
      if (!fs.existsSync(full)) {
        errors.push(`Broken symlink: ${path.relative(ROOT, full)} -> ${fs.readlinkSync(full)}`);
      }
    } else if (lstat.isDirectory()) {
      scanBrokenSymlinks(full);
    }
  }
}
scanBrokenSymlinks(ROOT);

if (errors.length > 0) {
  console.error('DNA & FALCON-01 Verification FAILED:');
  for (const err of errors) {
    console.error(`  - ${err}`);
  }
  process.exit(1);
}

console.log('DNA & FALCON-01 Verification PASSED:');
console.log(`  - ${canonicalSkills.length} canonical skills verified in .agents/skills/`);
console.log(`  - ${HARNESS_DIRS.length} agent harness directories verified with 0 broken symlinks`);
console.log(`  - ${REQUIRED_FILES.length} FALCON-01 protocol, memory, mission & entrypoint files verified`);

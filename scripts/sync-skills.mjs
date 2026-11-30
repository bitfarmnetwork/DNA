#!/usr/bin/env node
/**
 * sync-skills.mjs
 *
 * Keeps `.agents/skills/` as the single canonical skill source of truth and
 * bridges every skill into all supported AI coding agent and model directories
 * via lightweight relative symlinks (or full copies when `--copy` is passed,
 * e.g. on Windows environments without symlink privileges).
 *
 * Also promotes any custom real directory authored under `skills/<custom-name>/`
 * (excluding `_template`) into `.agents/skills/<custom-name>/` so new team
 * skills automatically propagate to every agent harness.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CANONICAL_DIR = path.join(ROOT, '.agents', 'skills');
const TOP_SKILLS_DIR = path.join(ROOT, 'skills');

const args = new Set(process.argv.slice(2));
const COPY_MODE = args.has('--copy');
const FORCE_LINKS = args.has('--force-links');

/**
 * Target skill directories across AI coding harnesses and model CLIs.
 * Note: Codex, Cline, Kimi Code CLI, Amp, Replit, Droid, Deep Agents,
 * Kilo Code, Warp, and Zed natively read `.agents/skills/` directly.
 */
const HARNESS_SKILL_DIRS = [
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

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function isRealSkillDir(dirPath) {
  try {
    const lstat = fs.lstatSync(dirPath);
    if (!lstat.isDirectory() || lstat.isSymbolicLink()) return false;
    return fs.existsSync(path.join(dirPath, 'SKILL.md'));
  } catch {
    return false;
  }
}

function hasSkillMd(dirPath) {
  try {
    return fs.statSync(dirPath).isDirectory() && fs.existsSync(path.join(dirPath, 'SKILL.md'));
  } catch {
    return false;
  }
}

// Step 1: Promote any custom real skill folder authored in `skills/<name>` into `.agents/skills/<name>`.
ensureDir(CANONICAL_DIR);
ensureDir(TOP_SKILLS_DIR);

for (const entry of fs.readdirSync(TOP_SKILLS_DIR)) {
  if (entry.startsWith('.') || entry.startsWith('_')) continue;
  const topEntryPath = path.join(TOP_SKILLS_DIR, entry);
  if (!isRealSkillDir(topEntryPath)) continue;

  const canonicalTarget = path.join(CANONICAL_DIR, entry);
  if (!fs.existsSync(canonicalTarget)) {
    fs.cpSync(topEntryPath, canonicalTarget, { recursive: true });
    fs.rmSync(topEntryPath, { recursive: true, force: true });
    console.log(`Promoted custom skill '${entry}' -> .agents/skills/${entry}`);
  }
}

// Step 2: Enumerate canonical skills in `.agents/skills/` (supports both real dirs and cross-repo linked dirs).
const skillNames = fs
  .readdirSync(CANONICAL_DIR)
  .filter((name) => !name.startsWith('.') && hasSkillMd(path.join(CANONICAL_DIR, name)))
  .sort();

if (skillNames.length === 0) {
  console.error('No canonical skills found in .agents/skills/.');
  process.exit(1);
}

let linkedCount = 0;
let preservedCompiledCount = 0;
let copiedCount = 0;

for (const relTargetDir of HARNESS_SKILL_DIRS) {
  const absTargetDir = path.join(ROOT, relTargetDir);
  ensureDir(absTargetDir);

  for (const skillName of skillNames) {
    const canonicalSkillPath = path.join(CANONICAL_DIR, skillName);
    const destSkillPath = path.join(absTargetDir, skillName);

    let existingLstat = null;
    try {
      existingLstat = fs.lstatSync(destSkillPath);
    } catch {
      existingLstat = null;
    }

    if (COPY_MODE) {
      // Preserve compiled provider directories unless --force-links is specified, otherwise refresh copy
      if (existingLstat?.isSymbolicLink()) {
        fs.rmSync(destSkillPath, { force: true });
      }
      if (!fs.existsSync(destSkillPath)) {
        fs.cpSync(canonicalSkillPath, destSkillPath, { recursive: true });
        copiedCount++;
      } else {
        preservedCompiledCount++;
      }
      continue;
    }

    // Symlink mode (default): preserve harness-compiled non-symlink directories (e.g. Impeccable native builds)
    if (existingLstat && existingLstat.isDirectory() && !existingLstat.isSymbolicLink() && !FORCE_LINKS) {
      if (fs.existsSync(path.join(destSkillPath, 'SKILL.md'))) {
        preservedCompiledCount++;
        continue;
      }
    }

    const relLinkTarget = path.relative(absTargetDir, canonicalSkillPath).split(path.sep).join('/');

    if (existingLstat) {
      if (existingLstat.isSymbolicLink()) {
        const currentTarget = fs.readlinkSync(destSkillPath).split(path.sep).join('/');
        if (currentTarget === relLinkTarget && fs.existsSync(destSkillPath)) {
          linkedCount++;
          continue;
        }
      }
      fs.rmSync(destSkillPath, { recursive: true, force: true });
    }

    fs.symlinkSync(relLinkTarget, destSkillPath, 'dir');
    linkedCount++;
  }

  // Clean up any broken symlinks in target harness directory
  for (const existing of fs.readdirSync(absTargetDir)) {
    const fullPath = path.join(absTargetDir, existing);
    try {
      const st = fs.lstatSync(fullPath);
      if (st.isSymbolicLink() && !fs.existsSync(fullPath)) {
        fs.rmSync(fullPath, { force: true });
        console.log(`Removed stale broken symlink: ${relTargetDir}/${existing}`);
      }
    } catch {
      // ignore
    }
  }
}

console.log(
  `Synced ${skillNames.length} canonical skills across ${HARNESS_SKILL_DIRS.length + 1} harness locations ` +
    `(${linkedCount} symlinks verified, ${preservedCompiledCount} native compiled folders preserved` +
    (copiedCount ? `, ${copiedCount} copied` : '') +
    `).`
);

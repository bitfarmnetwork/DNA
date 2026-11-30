#!/usr/bin/env node
/**
 * build-snapshot.mjs
 *
 * Introspects the live FALCON-01 / DNA repository and writes deterministic
 * telemetry to `projects/falcon-console/falcon-snapshot.json`, plus updates
 * the inline `<script id="falcon-inline-snapshot">` block in `index.html` so
 * the console works both via static HTTP server and direct `file://` open.
 *
 * Pass `--check` to verify zero drift without modifying files.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseFrontmatter } from '../../scripts/falcon.mjs';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(DIR, '..', '..');
const CHECK_ONLY = process.argv.includes('--check');

function extractSection(markdown, heading) {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const idx = lines.findIndex((l) => l.trim() === `## ${heading}`);
  if (idx === -1) return '';
  const out = [];
  for (let i = idx + 1; i < lines.length; i++) {
    if (lines[i].startsWith('## ')) break;
    out.push(lines[i]);
  }
  return out.join('\n').trim();
}

export function buildSnapshot() {
  // 1. Missions
  const registry = JSON.parse(
    fs.readFileSync(path.join(ROOT, 'missions', 'REGISTRY.json'), 'utf8')
  );
  const missions = (registry.missions || []).map((entry) => {
    const mPath = path.join(ROOT, entry.path, 'MISSION.md');
    const hPath = path.join(ROOT, entry.path, 'HANDOVER.md');
    const { meta } = fs.existsSync(mPath)
      ? parseFrontmatter(fs.readFileSync(mPath, 'utf8'))
      : { meta: {} };
    const handover = fs.existsSync(hPath) ? fs.readFileSync(hPath, 'utf8') : '';
    return {
      id: entry.id,
      title: meta.title || entry.title,
      status: meta.status || entry.status,
      assigned_role: meta.assigned_role || entry.assigned_role,
      supervisor: meta.supervisor || 'architect',
      approver: meta.approver || 'L4-Human-Principal',
      governance_tier: meta.governance_tier || 'T2',
      domains: meta.domains || entry.domains || [],
      skills: meta.skills || [],
      deliverables: meta.deliverables || [],
      validation_commands: meta.validation_commands || [],
      current_state: extractSection(handover, 'Current State'),
      next_instructions: extractSection(handover, 'Next Agent Instructions'),
    };
  });

  // 2. Roles
  const rolesDir = path.join(ROOT, 'protocol', 'roles');
  const roles = fs
    .readdirSync(rolesDir)
    .filter((f) => f.endsWith('.md'))
    .sort()
    .map((file) => {
      const raw = fs.readFileSync(path.join(rolesDir, file), 'utf8');
      const { meta, body } = parseFrontmatter(raw);
      return {
        role: meta.role || file.replace(/\.md$/, ''),
        title: meta.title || file,
        level: meta.level || 'L2',
        governance_tier: meta.governance_tier || 'T2',
        reports_to: meta.reports_to || 'L4 Human Principal',
        default_skills: meta.default_skills || [],
        charter: extractSection(body, 'Mission Charter'),
      };
    });

  // 3. Canonical Skills + Upstream Lock Info
  const lockPath = path.join(ROOT, 'skills-lock.json');
  const lock = fs.existsSync(lockPath)
    ? JSON.parse(fs.readFileSync(lockPath, 'utf8')).skills || {}
    : {};
  const skillsDir = path.join(ROOT, '.agents', 'skills');
  const skills = fs
    .readdirSync(skillsDir)
    .filter((n) => !n.startsWith('.'))
    .sort()
    .map((name) => {
      const mdPath = path.join(skillsDir, name, 'SKILL.md');
      const { meta } = parseFrontmatter(fs.readFileSync(mdPath, 'utf8'));
      const source = lock[name]?.source || (name === 'impeccable' ? 'pbakaus/impeccable' : 'local/dna');
      return {
        name,
        source,
        path: `skills/${name}/SKILL.md`,
        description: String(meta.description || '').replace(/\s+/g, ' ').trim(),
      };
    });

  // 4. Two-Stage Institutional Memory
  const approved = [];
  const approvedRoot = path.join(ROOT, 'memory', 'approved');
  if (fs.existsSync(approvedRoot)) {
    for (const domain of fs.readdirSync(approvedRoot).sort()) {
      const dPath = path.join(approvedRoot, domain);
      if (!fs.statSync(dPath).isDirectory()) continue;
      for (const file of fs.readdirSync(dPath).filter((f) => f.endsWith('.md')).sort()) {
        const raw = fs.readFileSync(path.join(dPath, file), 'utf8');
        const { meta, body } = parseFrontmatter(raw);
        approved.push({
          id: meta.id || file.replace(/\.md$/, ''),
          title: meta.title || file,
          domain: meta.domain || domain,
          status: 'approved',
          approved_by: meta.approved_by || 'knowledge-curator',
          source_mission: meta.source_mission || '',
          date: meta.date || '',
          path: `memory/approved/${domain}/${file}`,
          summary: extractSection(body, 'Rule / Pattern'),
        });
      }
    }
  }

  const inbox = [];
  const inboxRoot = path.join(ROOT, 'memory', 'inbox');
  if (fs.existsSync(inboxRoot)) {
    for (const file of fs.readdirSync(inboxRoot).filter((f) => f.endsWith('.md') && !f.startsWith('_')).sort()) {
      const raw = fs.readFileSync(path.join(inboxRoot, file), 'utf8');
      const { meta, body } = parseFrontmatter(raw);
      inbox.push({
        id: meta.id || file.replace(/\.md$/, ''),
        title: meta.title || file,
        domain: meta.domain || 'tooling',
        status: 'candidate',
        source_mission: meta.source_mission || '',
        date: meta.date || '',
        path: `memory/inbox/${file}`,
        summary: extractSection(body, 'Rule / Pattern'),
      });
    }
  }

  return {
    schema_version: 1,
    organization: registry.organization || 'MUSK VISION-FALCON01 / Bitfarm DNA',
    default_mission: registry.default_mission,
    counts: {
      skills: skills.length,
      harness_bridges: 23,
      roles: roles.length,
      missions_total: missions.length,
      missions_completed: missions.filter((m) => m.status === 'COMPLETED').length,
      memory_approved: approved.length,
      memory_inbox: inbox.length,
    },
    missions,
    roles,
    skills,
    memory: { approved, inbox },
  };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const snapshot = buildSnapshot();
  const jsonText = `${JSON.stringify(snapshot, null, 2)}\n`;
  const snapshotPath = path.join(DIR, 'falcon-snapshot.json');
  const htmlPath = path.join(DIR, 'index.html');

  const markerRegex =
    /(<script id="falcon-inline-snapshot" type="application\/json">\n)([\s\S]*?)(\n\s*<\/script>)/;

  if (CHECK_ONLY) {
    if (!fs.existsSync(snapshotPath)) {
      console.error('Drift check failed: falcon-snapshot.json missing.');
      process.exit(1);
    }
    const currentJson = fs.readFileSync(snapshotPath, 'utf8');
    if (currentJson !== jsonText) {
      console.error('Drift check failed: falcon-snapshot.json is out of date. Run node projects/falcon-console/build-snapshot.mjs');
      process.exit(1);
    }
    if (fs.existsSync(htmlPath)) {
      const html = fs.readFileSync(htmlPath, 'utf8');
      const m = html.match(markerRegex);
      if (!m || `${m[2].trim()}\n` !== jsonText) {
        console.error('Drift check failed: inline snapshot in index.html is out of date.');
        process.exit(1);
      }
    }
    console.log('Snapshot freshness check PASSED (falcon-snapshot.json & index.html match live repo).');
    process.exit(0);
  }

  fs.writeFileSync(snapshotPath, jsonText);
  if (fs.existsSync(htmlPath)) {
    const html = fs.readFileSync(htmlPath, 'utf8');
    if (markerRegex.test(html)) {
      const updatedHtml = html.replace(markerRegex, `$1${jsonText.trim()}$3`);
      fs.writeFileSync(htmlPath, updatedHtml);
    }
  }
  console.log(
    `Built falcon-snapshot.json (${snapshot.counts.skills} skills, ${snapshot.counts.missions_total} missions, ${snapshot.counts.memory_approved} approved memories).`
  );
}

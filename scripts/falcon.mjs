#!/usr/bin/env node
/**
 * falcon.mjs — Universal AI Agent Orientation, Validation & Knowledge Engine (FALCON-01)
 *
 * Zero-dependency CLI implementing:
 *   node scripts/falcon.mjs orient [--mission <ID>] [--role <role>] [--json]
 *   node scripts/falcon.mjs status
 *   node scripts/falcon.mjs validate [--mission <ID>] [--enforce-paths]
 *   node scripts/falcon.mjs mission:new --id <ID> --title "<Title>" [--role <role>] [--domains <a,b>] [--skills <a,b>]
 *   node scripts/falcon.mjs harvest:new --slug <slug> --domain <domain> --title "<Title>" --mission <ID> --evidence-path <path> [--evidence-cmd "<cmd>"]
 *   node scripts/falcon.mjs harvest:validate
 *   node scripts/falcon.mjs harvest:promote <id-or-filename> [--reviewer <name>]
 *   node scripts/falcon.mjs memory:index
 *   node scripts/falcon.mjs init <target-dir> [--org "<Org Name>"] [--link-skills]
 */

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const SCRIPT_PATH = fileURLToPath(import.meta.url);
const ROOT = process.env.FALCON_ROOT
  ? path.resolve(process.env.FALCON_ROOT)
  : path.resolve(path.dirname(SCRIPT_PATH), '..');

const PROTECTED_PATHS = [
  'DNA.md',
  'protocol/GOVERNANCE.md',
  'protocol/ORG.md',
  'protocol/VALIDATION.md',
];

const VALID_DOMAINS = new Set(['architecture', 'ui', 'motion', 'tooling', 'testing', 'security']);

// ---------------------------------------------------------------------------
// Minimal YAML Frontmatter Parser (supports scalars and `- item` string lists)
// ---------------------------------------------------------------------------
export function parseFrontmatter(markdown) {
  const normalized = markdown.replace(/\r\n/g, '\n');
  if (!normalized.startsWith('---\n')) {
    return { meta: {}, body: normalized };
  }
  const endIdx = normalized.indexOf('\n---\n', 4);
  if (endIdx === -1) {
    return { meta: {}, body: normalized };
  }
  const rawYaml = normalized.slice(4, endIdx);
  const body = normalized.slice(endIdx + 5);
  const meta = {};
  let currentListKey = null;

  for (const line of rawYaml.split('\n')) {
    if (!line.trim() || line.trim().startsWith('#')) continue;
    const listMatch = line.match(/^\s*-\s+(.*)$/);
    if (listMatch && currentListKey) {
      meta[currentListKey].push(stripQuotes(listMatch[1].trim()));
      continue;
    }
    const kvMatch = line.match(/^([A-Za-z0-9_-]+):\s*(.*)$/);
    if (kvMatch) {
      const [, key, rawVal] = kvMatch;
      const val = rawVal.trim();
      if (val === '') {
        meta[key] = [];
        currentListKey = key;
      } else if (val.startsWith('[') && val.endsWith(']')) {
        meta[key] = val
          .slice(1, -1)
          .split(',')
          .map((s) => stripQuotes(s.trim()))
          .filter(Boolean);
        currentListKey = null;
      } else {
        meta[key] = stripQuotes(val);
        currentListKey = null;
      }
    }
  }
  return { meta, body };
}

function stripQuotes(str) {
  if (str.startsWith('"') && str.endsWith('"')) {
    return str.slice(1, -1).replace(/\\"/g, '"').replace(/\\\\/g, '\\');
  }
  if (str.startsWith("'") && str.endsWith("'")) {
    return str.slice(1, -1);
  }
  return str;
}

function parseFlags(argv) {
  const positional = [];
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg.startsWith('--')) {
      const eq = arg.indexOf('=');
      if (eq !== -1) {
        flags[arg.slice(2, eq)] = arg.slice(eq + 1);
      } else {
        const key = arg.slice(2);
        const next = argv[i + 1];
        if (next && !next.startsWith('--')) {
          flags[key] = next;
          i++;
        } else {
          flags[key] = true;
        }
      }
    } else {
      positional.push(arg);
    }
  }
  return { positional, flags };
}

function readJson(relPath) {
  const full = path.join(ROOT, relPath);
  if (!fs.existsSync(full)) return null;
  return JSON.parse(fs.readFileSync(full, 'utf8'));
}

function listApprovedMemories() {
  const approvedRoot = path.join(ROOT, 'memory', 'approved');
  const results = [];
  if (!fs.existsSync(approvedRoot)) return results;

  for (const domain of fs.readdirSync(approvedRoot).sort()) {
    const domainDir = path.join(approvedRoot, domain);
    if (!fs.statSync(domainDir).isDirectory()) continue;
    for (const file of fs.readdirSync(domainDir).filter((f) => f.endsWith('.md')).sort()) {
      const relPath = `memory/approved/${domain}/${file}`;
      const raw = fs.readFileSync(path.join(ROOT, relPath), 'utf8');
      const { meta } = parseFrontmatter(raw);
      results.push({
        id: meta.id || file.replace(/\.md$/, ''),
        title: meta.title || file,
        domain: meta.domain || domain,
        date: meta.date || '',
        approved_by: meta.approved_by || 'curator',
        source_mission: meta.source_mission || '',
        path: relPath,
      });
    }
  }
  return results;
}

function listInboxCandidates() {
  const inboxRoot = path.join(ROOT, 'memory', 'inbox');
  if (!fs.existsSync(inboxRoot)) return [];
  return fs
    .readdirSync(inboxRoot)
    .filter((f) => f.endsWith('.md') && !f.startsWith('_'))
    .sort()
    .map((file) => {
      const relPath = `memory/inbox/${file}`;
      const raw = fs.readFileSync(path.join(ROOT, relPath), 'utf8');
      const { meta, body } = parseFrontmatter(raw);
      return { file, relPath, meta, body };
    });
}

function loadSkillSummary(skillName) {
  const relPath = `.agents/skills/${skillName}/SKILL.md`;
  const absPath = path.join(ROOT, relPath);
  if (!fs.existsSync(absPath)) {
    return { name: skillName, path: relPath, exists: false, description: '(missing from .agents/skills/)' };
  }
  const { meta } = parseFrontmatter(fs.readFileSync(absPath, 'utf8'));
  const desc = String(meta.description || '').replace(/\s+/g, ' ').trim();
  return {
    name: skillName,
    path: `skills/${skillName}/SKILL.md`,
    canonical_path: relPath,
    exists: true,
    description: desc.length > 140 ? `${desc.slice(0, 137)}...` : desc,
  };
}

function resolveMission(explicitId) {
  const registry = readJson('missions/REGISTRY.json') || { missions: [] };
  let targetId = explicitId;
  if (!targetId) {
    const inProgress = registry.missions.find((m) => m.status === 'IN_PROGRESS' || m.status === 'PENDING');
    targetId = registry.default_mission || inProgress?.id || registry.missions[0]?.id;
  }
  if (!targetId) return null;

  const missionDir = path.join(ROOT, 'missions', targetId);
  const missionMdPath = path.join(missionDir, 'MISSION.md');
  if (!fs.existsSync(missionMdPath)) {
    throw new Error(`Mission '${targetId}' not found at missions/${targetId}/MISSION.md`);
  }
  const { meta, body } = parseFrontmatter(fs.readFileSync(missionMdPath, 'utf8'));
  const handoverPath = path.join(missionDir, 'HANDOVER.md');
  const handover = fs.existsSync(handoverPath) ? fs.readFileSync(handoverPath, 'utf8') : '';
  return { id: targetId, meta, body, handover, relDir: `missions/${targetId}` };
}

function resolveRole(roleSlug) {
  const slug = roleSlug || 'fullstack-builder';
  const relPath = `protocol/roles/${slug}.md`;
  const absPath = path.join(ROOT, relPath);
  if (!fs.existsSync(absPath)) {
    return { slug, relPath, meta: { role: slug, title: slug, level: 'L2', governance_tier: 'T2', default_skills: [] } };
  }
  const { meta, body } = parseFrontmatter(fs.readFileSync(absPath, 'utf8'));
  return { slug, relPath, meta, body };
}

function extractMarkdownSection(markdown, heading) {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const startIdx = lines.findIndex((l) => l.trim() === `## ${heading}`);
  if (startIdx === -1) return '';
  const collected = [];
  for (let i = startIdx + 1; i < lines.length; i++) {
    if (lines[i].startsWith('## ')) break;
    collected.push(lines[i]);
  }
  return collected.join('\n').trim();
}

// ---------------------------------------------------------------------------
// Command: orient
// ---------------------------------------------------------------------------
function cmdOrient(flags) {
  const mission = resolveMission(flags.mission);
  const roleSlug = flags.role || mission?.meta.assigned_role || 'fullstack-builder';
  const role = resolveRole(roleSlug);

  const missionSkills = Array.isArray(mission?.meta.skills) ? mission.meta.skills : [];
  const roleSkills = Array.isArray(role.meta.default_skills) ? role.meta.default_skills : [];
  const mergedSkillNames = [...new Set([...missionSkills, ...roleSkills])];
  const skills = mergedSkillNames.map(loadSkillSummary);

  const domains = Array.isArray(mission?.meta.domains) ? mission.meta.domains : [];
  const allApproved = listApprovedMemories();
  const matchedMemories =
    domains.length > 0 ? allApproved.filter((m) => domains.includes(m.domain)) : allApproved;
  const inbox = listInboxCandidates();

  const brief = {
    system: 'FALCON-01 Universal AI Agent Orientation System',
    identity: {
      role: role.slug,
      title: role.meta.title || role.slug,
      level: role.meta.level || 'L2',
      profile_path: role.relPath,
    },
    hierarchy: {
      reports_to: role.meta.reports_to || 'L3 Lead Architect / L4 Human Principal',
      supervisor: mission?.meta.supervisor || 'architect',
      approver: mission?.meta.approver || 'L4-Human-Principal',
      org_chart: 'protocol/ORG.md',
    },
    knowledge: {
      constitution: 'DNA.md',
      product_context: 'PRODUCT.md',
      design_standards: 'DESIGN.md',
      memory_index: 'memory/INDEX.md',
      matched_approved_memories: matchedMemories.map((m) => ({
        id: m.id,
        domain: m.domain,
        title: m.title,
        path: m.path,
      })),
    },
    skills: {
      catalog: 'skills/CATALOG.md',
      relevant_skills: skills,
    },
    mission: mission
      ? {
          id: mission.id,
          title: mission.meta.title,
          status: mission.meta.status,
          mission_file: `${mission.relDir}/MISSION.md`,
          deliverables: mission.meta.deliverables || [],
        }
      : null,
    governance: {
      tier: mission?.meta.governance_tier || role.meta.governance_tier || 'T2',
      allowed_paths: mission?.meta.allowed_paths || ['projects/', 'memory/inbox/'],
      protected_paths: PROTECTED_PATHS,
      policy_file: 'protocol/GOVERNANCE.md',
    },
    workspace: {
      products_dir: 'projects/',
      design_systems_dir: 'design-system/',
      missions_dir: 'missions/',
      harvest_inbox_dir: 'memory/inbox/',
    },
    validation: {
      protocol: 'protocol/VALIDATION.md',
      command: mission
        ? `node scripts/falcon.mjs validate --mission ${mission.id}`
        : 'node scripts/falcon.mjs validate',
      mission_checks: mission?.meta.validation_commands || [],
    },
    harvesting: {
      protocol: 'protocol/HARVEST.md',
      quarantine_inbox_count: inbox.length,
      create_cmd: 'node scripts/falcon.mjs harvest:new --help',
    },
    continuity: mission
      ? {
          handover_file: `${mission.relDir}/HANDOVER.md`,
          current_state: extractMarkdownSection(mission.handover, 'Current State'),
          next_instructions: extractMarkdownSection(mission.handover, 'Next Agent Instructions'),
        }
      : null,
  };

  if (flags.json) {
    console.log(JSON.stringify(brief, null, 2));
    return;
  }

  console.log('========================================================================');
  console.log(' FALCON-01 ORIENTATION BRIEF (10-Point Readiness Check)');
  console.log('========================================================================');
  console.log(`[1] IDENTITY      : ${brief.identity.title} (${brief.identity.role}, ${brief.identity.level})`);
  console.log(`                    Profile -> ${brief.identity.profile_path}`);
  console.log(`[2] HIERARCHY     : Supervisor=${brief.hierarchy.supervisor} | Approver=${brief.hierarchy.approver}`);
  console.log(`                    Org Chain -> ${brief.hierarchy.org_chart}`);
  console.log(`[3] KNOWLEDGE     : Read ${brief.knowledge.constitution}, ${brief.knowledge.design_standards}, ${brief.knowledge.product_context}`);
  if (matchedMemories.length > 0) {
    console.log(`                    Approved Memory Matches (${matchedMemories.length}):`);
    for (const m of matchedMemories) {
      console.log(`                      - [${m.domain}] ${m.title} (${m.path})`);
    }
  }
  console.log(`[4] SKILLS        : Read matching SKILL.md files in full before implementation:`);
  for (const s of skills) {
    console.log(`                      - ${s.name.padEnd(24)} -> ${s.path}`);
  }
  if (brief.mission) {
    console.log(`[5] MISSION       : ${brief.mission.id} [${brief.mission.status}] — ${brief.mission.title}`);
    console.log(`                    Contract -> ${brief.mission.mission_file}`);
    console.log(`                    Deliverables (${brief.mission.deliverables.length}):`);
    for (const d of brief.mission.deliverables) {
      console.log(`                      - ${d}`);
    }
  } else {
    console.log(`[5] MISSION       : No active mission in missions/REGISTRY.json (awaiting operator assignment)`);
  }
  console.log(`[6] GOVERNANCE    : Tier ${brief.governance.tier} | Policy -> ${brief.governance.policy_file}`);
  console.log(`                    Allowed Write Scope : ${brief.governance.allowed_paths.join(', ')}`);
  console.log(`                    Protected Paths     : ${brief.governance.protected_paths.join(', ')}`);
  console.log(`[7] WORKSPACE     : Build in projects/<slug>/ | Specs in missions/<id>/ | Harvest to memory/inbox/`);
  console.log(`[8] VALIDATION    : Run -> ${brief.validation.command}`);
  console.log(`[9] HARVESTING    : Quarantined candidates in memory/inbox/: ${inbox.length} (Policy -> protocol/HARVEST.md)`);
  if (brief.continuity) {
    console.log(`[10] CONTINUITY   : Handover -> ${brief.continuity.handover_file}`);
    if (brief.continuity.current_state) {
      console.log(`     State        : ${brief.continuity.current_state.replace(/\n+/g, ' ')}`);
    }
    if (brief.continuity.next_instructions) {
      console.log('     Next Steps   :');
      for (const line of brief.continuity.next_instructions.split('\n')) {
        console.log(`       ${line}`);
      }
    }
  }
  console.log('========================================================================');
}

// ---------------------------------------------------------------------------
// Command: status
// ---------------------------------------------------------------------------
function cmdStatus() {
  const registry = readJson('missions/REGISTRY.json') || { missions: [] };
  const skillsDir = path.join(ROOT, '.agents', 'skills');
  const skillCount = fs.existsSync(skillsDir)
    ? fs.readdirSync(skillsDir).filter((n) => !n.startsWith('.')).length
    : 0;
  const rolesDir = path.join(ROOT, 'protocol', 'roles');
  const roleCount = fs.existsSync(rolesDir)
    ? fs.readdirSync(rolesDir).filter((n) => n.endsWith('.md')).length
    : 0;
  const approved = listApprovedMemories();
  const inbox = listInboxCandidates();

  console.log('FALCON-01 System Status');
  console.log(`  Root              : ${ROOT}`);
  console.log(`  Canonical Skills  : ${skillCount} (.agents/skills/)`);
  console.log(`  Specialist Roles  : ${roleCount} (protocol/roles/)`);
  console.log(`  Approved Memories : ${approved.length} (memory/approved/)`);
  console.log(`  Quarantined Inbox : ${inbox.length} (memory/inbox/)`);
  console.log(`  Registered Missions (${registry.missions.length}):`);
  for (const m of registry.missions) {
    console.log(`    - [${m.status.padEnd(16)}] ${m.id}: ${m.title} (role: ${m.assigned_role})`);
  }
}

// ---------------------------------------------------------------------------
// Command: validate
// ---------------------------------------------------------------------------
function cmdValidate(flags) {
  const mission = resolveMission(flags.mission);
  if (!mission) {
    console.error('Validation FAILED: No mission found to validate.');
    process.exit(1);
  }

  const failures = [];
  console.log(`Validating Mission: ${mission.id} [${mission.meta.status}]`);

  // Gate 1: Deliverables existence & non-triviality ("Products Over Reports")
  const deliverables = Array.isArray(mission.meta.deliverables) ? mission.meta.deliverables : [];
  if (deliverables.length === 0) {
    failures.push('Gate 1 (Deliverables): Mission declares zero deliverables.');
  }
  for (const rel of deliverables) {
    const abs = path.join(ROOT, rel);
    if (!fs.existsSync(abs)) {
      failures.push(`Gate 1 (Deliverables): Missing deliverable on disk: ${rel}`);
      continue;
    }
    const stat = fs.statSync(abs);
    if (!stat.isFile() || stat.size < 20) {
      failures.push(`Gate 1 (Deliverables): Deliverable is empty or trivial (<20 bytes): ${rel}`);
      continue;
    }
    if (mission.meta.status === 'COMPLETED' || mission.meta.status === 'READY_FOR_REVIEW') {
      const text = fs.readFileSync(abs, 'utf8');
      if (/\bTODO:\s*implement\b/i.test(text)) {
        failures.push(`Gate 1 (Deliverables): Unresolved 'TODO: implement' stub inside ${rel}`);
      }
    }
  }
  console.log(`  [Gate 1] Deliverables verified (${deliverables.length} files checked)`);

  // Gate 2: Validation commands
  const commands = Array.isArray(mission.meta.validation_commands) ? mission.meta.validation_commands : [];
  for (const cmd of commands) {
    console.log(`  [Gate 2] Executing: ${cmd}`);
    const res = spawnSync(cmd, { cwd: ROOT, shell: true, encoding: 'utf8' });
    if (res.status !== 0) {
      failures.push(
        `Gate 2 (Validation Command): '${cmd}' exited with ${res.status}\n${(res.stderr || res.stdout || '').trim()}`
      );
    }
  }

  // Gate 3: Secret hygiene & optional governance path check
  const secretRegex = /\b(sk-[A-Za-z0-9]{24,}|ghp_[A-Za-z0-9]{30,}|AKIA[0-9A-Z]{16})\b/;
  for (const rel of deliverables) {
    const abs = path.join(ROOT, rel);
    if (fs.existsSync(abs) && fs.statSync(abs).isFile()) {
      const content = fs.readFileSync(abs, 'utf8');
      if (secretRegex.test(content)) {
        failures.push(`Gate 3 (Governance/Secrets): Potential credential token detected in ${rel}`);
      }
    }
  }

  if (flags['enforce-paths']) {
    const allowed = Array.isArray(mission.meta.allowed_paths) ? mission.meta.allowed_paths : [];
    const diffRes = spawnSync('git diff --name-only HEAD', { cwd: ROOT, shell: true, encoding: 'utf8' });
    if (diffRes.status === 0) {
      const changed = diffRes.stdout
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean);
      for (const file of changed) {
        if (PROTECTED_PATHS.includes(file)) {
          failures.push(`Gate 3 (Governance): Protected path modified without L4 override: ${file}`);
        } else if (allowed.length > 0 && !allowed.some((prefix) => file.startsWith(prefix))) {
          failures.push(`Gate 3 (Governance): Modified file '${file}' is outside allowed_paths (${allowed.join(', ')})`);
        }
      }
    }
  }
  console.log('  [Gate 3] Governance & secret hygiene checked');

  // Gate 4: UI anti-slop coverage
  const uiDeliverables = deliverables.filter((d) => /\.(html|jsx|tsx|vue|svelte)$/i.test(d));
  const coveredByCmd = commands.some((c) => c.includes('impeccable detect'));
  if (uiDeliverables.length > 0 && !coveredByCmd) {
    for (const uiFile of uiDeliverables) {
      if (!fs.existsSync(path.join(ROOT, uiFile))) continue;
      console.log(`  [Gate 4] Running impeccable detect on UI deliverable: ${uiFile}`);
      const det = spawnSync(`npx --yes impeccable detect "${uiFile}"`, {
        cwd: ROOT,
        shell: true,
        encoding: 'utf8',
      });
      if (det.status !== 0) {
        failures.push(`Gate 4 (UI Anti-Slop): impeccable detect reported findings on ${uiFile}:\n${det.stdout || det.stderr}`);
      }
    }
  } else {
    console.log('  [Gate 4] UI craft & anti-slop gate checked');
  }

  // Gate 5: Continuity (HANDOVER.md)
  const requiredHandoverHeadings = [
    '## Current State',
    '## Verified Deliverables',
    '## Decisions & Trade-offs',
    '## Next Agent Instructions',
  ];
  if (!mission.handover.trim()) {
    failures.push(`Gate 5 (Continuity): Missing or empty ${mission.relDir}/HANDOVER.md`);
  } else {
    for (const h of requiredHandoverHeadings) {
      if (!mission.handover.includes(h)) {
        failures.push(`Gate 5 (Continuity): HANDOVER.md missing required section '${h}'`);
      }
    }
    if (/<MISSION-ID>|<role-slug>|YYYY-MM-DD/.test(mission.handover)) {
      failures.push(`Gate 5 (Continuity): HANDOVER.md still contains unfilled template placeholders`);
    }
  }
  console.log('  [Gate 5] Continuity HANDOVER.md checked');

  if (failures.length > 0) {
    console.error(`\nVALIDATION FAILED for ${mission.id} (${failures.length} issue(s)):`);
    for (const f of failures) {
      console.error(`  - ${f}`);
    }
    process.exit(1);
  }

  console.log(`\nVALIDATION PASSED: Mission '${mission.id}' satisfies all 5 FALCON-01 gates.`);
}

// ---------------------------------------------------------------------------
// Command: mission:new
// ---------------------------------------------------------------------------
function cmdMissionNew(flags) {
  const id = flags.id;
  const title = flags.title;
  if (!id || !title) {
    console.error('Usage: node scripts/falcon.mjs mission:new --id <FALCON-MXXX-slug> --title "<Title>" [--role <role>] [--domains <a,b>] [--skills <a,b>]');
    process.exit(1);
  }
  const role = flags.role || 'fullstack-builder';
  const domains = String(flags.domains || 'architecture')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const skills = String(flags.skills || 'frontend-design,impeccable')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const slug = id.toLowerCase().replace(/^falcon-m\d+-/, '');
  const today = new Date().toISOString().slice(0, 10);

  const missionDir = path.join(ROOT, 'missions', id);
  if (fs.existsSync(missionDir)) {
    console.error(`Mission directory already exists: missions/${id}`);
    process.exit(1);
  }
  fs.mkdirSync(missionDir, { recursive: true });

  const missionMd = `---
id: ${id}
title: ${title}
status: PENDING
assigned_role: ${role}
supervisor: architect
approver: L4-Human-Principal
governance_tier: T2
domains:
${domains.map((d) => `  - ${d}`).join('\n')}
skills:
${skills.map((s) => `  - ${s}`).join('\n')}
allowed_paths:
  - projects/${slug}/
  - missions/${id}/
  - memory/inbox/
deliverables:
  - projects/${slug}/README.md
validation_commands:
  - node scripts/verify-dna.mjs
---

# Mission \`${id}\`: ${title}

## 1. Objective & Success Definition

Deliver working, tested artifacts inside \`projects/${slug}/\` fulfilling: ${title}.

## 2. Requirements & Constraints

1. Read \`DNA.md\`, \`DESIGN.md\`, and assigned \`SKILL.md\` files before coding.
2. Include automated verification tests alongside deliverables.

## 3. Acceptance Criteria

- [ ] All \`deliverables\` exist on disk with complete implementation.
- [ ] All \`validation_commands\` exit \`0\`.
- [ ] \`HANDOVER.md\` updated for zero-context agent continuity.
`;

  const handoverMd = `# Handover: \`${id}\`

- **Last Updated**: ${today}
- **Last Agent Role**: \`architect\`
- **Current Status**: \`PENDING\`

## Current State

Mission packet initialized and queued for execution.

## Verified Deliverables

- Pending initial implementation in \`projects/${slug}/\`.

## Decisions & Trade-offs

- Initialized with role \`${role}\` and skills: ${skills.join(', ')}.

## Next Agent Instructions

1. Run \`node scripts/falcon.mjs orient --mission ${id}\`.
2. Build deliverables in \`projects/${slug}/\` and run \`node scripts/falcon.mjs validate --mission ${id}\`.
`;

  fs.writeFileSync(path.join(missionDir, 'MISSION.md'), missionMd);
  fs.writeFileSync(path.join(missionDir, 'HANDOVER.md'), handoverMd);

  const regPath = path.join(ROOT, 'missions', 'REGISTRY.json');
  const registry = fs.existsSync(regPath)
    ? JSON.parse(fs.readFileSync(regPath, 'utf8'))
    : { schema_version: 1, organization: 'FALCON-01', default_mission: id, missions: [] };

  registry.missions.push({
    id,
    title,
    status: 'PENDING',
    assigned_role: role,
    domains,
    path: `missions/${id}`,
  });
  fs.writeFileSync(regPath, `${JSON.stringify(registry, null, 2)}\n`);
  console.log(`Created mission '${id}' at missions/${id}/ and registered in missions/REGISTRY.json.`);
}

// ---------------------------------------------------------------------------
// Knowledge Harvesting Commands: harvest:new, harvest:validate, harvest:promote, memory:index
// ---------------------------------------------------------------------------
function validateCandidateEntry({ relPath, meta, body }, runCommand = false) {
  const errs = [];
  const requiredMeta = ['id', 'title', 'domain', 'status', 'source_mission', 'date', 'evidence_path'];
  for (const key of requiredMeta) {
    if (!meta[key]) errs.push(`${relPath}: missing frontmatter field '${key}'`);
  }
  if (meta.domain && !VALID_DOMAINS.has(meta.domain)) {
    errs.push(`${relPath}: invalid domain '${meta.domain}' (expected one of: ${[...VALID_DOMAINS].join(', ')})`);
  }
  if (meta.evidence_path && !fs.existsSync(path.join(ROOT, meta.evidence_path))) {
    errs.push(`${relPath}: evidence_path '${meta.evidence_path}' does not exist on disk`);
  }
  for (const sec of ['## Rule / Pattern', '## Why', '## Verification Evidence']) {
    if (!body.includes(sec)) {
      errs.push(`${relPath}: missing required section '${sec}'`);
    }
  }
  if (runCommand && meta.evidence_command) {
    const res = spawnSync(meta.evidence_command, { cwd: ROOT, shell: true, encoding: 'utf8' });
    if (res.status !== 0) {
      errs.push(
        `${relPath}: evidence_command '${meta.evidence_command}' failed (exit ${res.status}): ${(res.stderr || res.stdout || '').trim()}`
      );
    }
  }
  return errs;
}

function rebuildMemoryIndex() {
  const approved = listApprovedMemories();
  const inbox = listInboxCandidates();

  const byDomain = new Map();
  for (const entry of approved) {
    if (!byDomain.has(entry.domain)) byDomain.set(entry.domain, []);
    byDomain.get(entry.domain).push(entry);
  }

  let md = `# Institutional Memory Index (\`memory/INDEX.md\`)\n\n`;
  md += `> Auto-generated single source of truth for **validated** institutional knowledge (\`memory/approved/\`).\n`;
  md += `> Quarantined candidates in \`memory/inbox/\` (${inbox.length} pending) are **excluded** until promoted via \`node scripts/falcon.mjs harvest:promote\`.\n\n`;

  if (approved.length === 0) {
    md += `_No approved entries yet._\n`;
  } else {
    for (const domain of [...byDomain.keys()].sort()) {
      md += `## Domain: \`${domain}\`\n\n`;
      md += `| ID | Title | Source Mission | Path |\n`;
      md += `|---|---|---|---|\n`;
      for (const item of byDomain.get(domain)) {
        md += `| \`${item.id}\` | ${item.title} | \`${item.source_mission}\` | [\`${item.path}\`](../${item.path}) |\n`;
      }
      md += `\n`;
    }
  }

  md += `---\n\n`;
  md += `## Quarantined Candidates (\`memory/inbox/\`: ${inbox.length})\n\n`;
  if (inbox.length === 0) {
    md += `_Inbox is empty._\n`;
  } else {
    for (const c of inbox) {
      md += `- \`${c.meta.id || c.file}\` (${c.meta.domain || 'untyped'}): ${c.meta.title || c.file} — *awaiting validation/promotion*\n`;
    }
  }

  const indexPath = path.join(ROOT, 'memory', 'INDEX.md');
  fs.mkdirSync(path.dirname(indexPath), { recursive: true });
  fs.writeFileSync(indexPath, md);
  return { approvedCount: approved.length, inboxCount: inbox.length };
}

function cmdHarvestNew(flags) {
  if (flags.help || !flags.slug || !flags.domain || !flags.title || !flags['evidence-path']) {
    console.log(
      'Usage: node scripts/falcon.mjs harvest:new --slug <kebab-slug> --domain <architecture|ui|motion|tooling|testing|security> --title "<Title>" --mission <MISSION-ID> --evidence-path <repo-path> [--evidence-cmd "<cmd>"]'
    );
    process.exit(flags.help ? 0 : 1);
  }
  const today = new Date().toISOString().slice(0, 10);
  const id = `${today}-${flags.slug}`;
  const outPath = path.join(ROOT, 'memory', 'inbox', `${id}.md`);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });

  const content = `---
id: ${id}
title: "${flags.title.replace(/"/g, '\\"')}"
domain: ${flags.domain}
status: candidate
source_mission: ${flags.mission || 'AD-HOC'}
date: ${today}
evidence_path: ${flags['evidence-path']}
${flags['evidence-cmd'] ? `evidence_command: "${flags['evidence-cmd'].replace(/"/g, '\\"')}"\n` : ''}---

# ${flags.title}

## Rule / Pattern

${flags.rule || 'Document the concrete rule, configuration, or pattern here.'}

## Why

${flags.why || 'Document the root cause and why future agents must follow this pattern.'}

## Verification Evidence

Verified via \`${flags['evidence-path']}\`${flags['evidence-cmd'] ? ` and \`${flags['evidence-cmd']}\`` : ''}.
`;
  fs.writeFileSync(outPath, content);
  rebuildMemoryIndex();
  console.log(`Created quarantined harvest candidate: memory/inbox/${id}.md`);
}

function cmdHarvestValidate() {
  const candidates = listInboxCandidates();
  const errors = [];
  for (const c of candidates) {
    errors.push(...validateCandidateEntry(c, false));
  }
  if (errors.length > 0) {
    console.error('Harvest Inbox Validation FAILED:');
    for (const e of errors) console.error(`  - ${e}`);
    process.exit(1);
  }
  console.log(`Harvest Inbox Validation PASSED (${candidates.length} candidate(s) schema & evidence-path verified).`);
}

function cmdHarvestPromote(positional, flags) {
  const target = positional[0];
  if (!target) {
    console.error('Usage: node scripts/falcon.mjs harvest:promote <id-or-filename> [--reviewer <name>]');
    process.exit(1);
  }
  const candidates = listInboxCandidates();
  const match = candidates.find(
    (c) => c.file === target || c.file === `${target}.md` || c.meta.id === target
  );
  if (!match) {
    console.error(`Candidate '${target}' not found in memory/inbox/.`);
    process.exit(1);
  }

  const errors = validateCandidateEntry(match, true);
  if (errors.length > 0) {
    console.error(`Cannot promote '${target}' — validation failed:`);
    for (const e of errors) console.error(`  - ${e}`);
    process.exit(1);
  }

  const reviewer = flags.reviewer || 'knowledge-curator';
  const raw = fs.readFileSync(path.join(ROOT, match.relPath), 'utf8').replace(/\r\n/g, '\n');
  const updatedRaw = raw.replace(
    /^status:\s*candidate$/m,
    `status: approved\napproved_by: ${reviewer}`
  );

  const destDir = path.join(ROOT, 'memory', 'approved', match.meta.domain);
  fs.mkdirSync(destDir, { recursive: true });
  const destFile = path.join(destDir, `${match.meta.id}.md`);
  fs.writeFileSync(destFile, updatedRaw);
  fs.rmSync(path.join(ROOT, match.relPath));

  const counts = rebuildMemoryIndex();
  console.log(
    `Promoted '${match.meta.id}' -> memory/approved/${match.meta.domain}/${match.meta.id}.md ` +
      `(memory/INDEX.md updated: ${counts.approvedCount} approved, ${counts.inboxCount} inbox).`
  );
}

// ---------------------------------------------------------------------------
// Command: init <target-dir> (Reusable Multi-Repo Bootstrapper)
// ---------------------------------------------------------------------------
function cmdInit(positional, flags) {
  const targetArg = positional[0];
  if (!targetArg) {
    console.error('Usage: node scripts/falcon.mjs init <target-dir> [--org "<Org Name>"] [--link-skills | --copy-skills]');
    process.exit(1);
  }
  const targetRoot = path.resolve(process.cwd(), targetArg);
  const orgName = flags.org || 'FALCON-01 Shared Organization';
  fs.mkdirSync(targetRoot, { recursive: true });

  // Copy core constitutional & protocol files
  const filesToCopy = [
    'AGENTS.md',
    'DNA.md',
    'CLAUDE.md',
    'GEMINI.md',
    'PRODUCT.md',
    'DESIGN.md',
    '.cursor/rules/dna-shared.mdc',
    '.github/copilot-instructions.md',
    '.windsurfrules',
    '.clinerules',
    '.aider.conf.yml',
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
    'missions/_template/MISSION.template.md',
    'missions/_template/HANDOVER.template.md',
    'memory/inbox/_template.md',
    'skills/CATALOG.md',
    'skills/_template/SKILL.template.md',
    'scripts/falcon.mjs',
    'scripts/sync-skills.mjs',
  ];

  for (const rel of filesToCopy) {
    const src = path.join(ROOT, rel);
    const dst = path.join(targetRoot, rel);
    if (!fs.existsSync(src)) continue;
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    if (!fs.existsSync(dst) || flags.force) {
      fs.copyFileSync(src, dst);
    }
  }

  for (const dir of ['projects', 'design-system', 'memory/approved/architecture', 'memory/inbox', '.agents/skills']) {
    fs.mkdirSync(path.join(targetRoot, dir), { recursive: true });
  }

  const regPath = path.join(targetRoot, 'missions', 'REGISTRY.json');
  if (!fs.existsSync(regPath)) {
    fs.writeFileSync(
      regPath,
      `${JSON.stringify({ schema_version: 1, organization: orgName, default_mission: null, missions: [] }, null, 2)}\n`
    );
  }

  const indexPath = path.join(targetRoot, 'memory', 'INDEX.md');
  if (!fs.existsSync(indexPath)) {
    fs.writeFileSync(
      indexPath,
      '# Institutional Memory Index (`memory/INDEX.md`)\n\n_Initialized cleanly. Promote verified discoveries via `node scripts/falcon.mjs harvest:promote`._\n'
    );
  }

  if (flags['link-skills'] || flags['copy-skills']) {
    const srcSkills = path.join(ROOT, '.agents', 'skills');
    const dstSkills = path.join(targetRoot, '.agents', 'skills');
    for (const skill of fs.readdirSync(srcSkills).filter((n) => !n.startsWith('.'))) {
      const sPath = path.join(srcSkills, skill);
      const dPath = path.join(dstSkills, skill);
      if (fs.existsSync(dPath)) continue;
      if (flags['copy-skills']) {
        fs.cpSync(sPath, dPath, { recursive: true });
      } else {
        fs.symlinkSync(path.relative(dstSkills, sPath).split(path.sep).join('/'), dPath, 'dir');
      }
    }
    spawnSync('node', [path.join(targetRoot, 'scripts', 'sync-skills.mjs')], { cwd: targetRoot, stdio: 'inherit' });
  }

  console.log(`Initialized FALCON-01 Universal Agent Orientation System in: ${targetRoot}`);
}

// ---------------------------------------------------------------------------
// CLI Entrypoint
// ---------------------------------------------------------------------------
const isMain = process.argv[1] && path.resolve(process.argv[1]) === SCRIPT_PATH;
if (isMain) {
  const [subcommand = 'orient', ...rest] = process.argv.slice(2);
  const { positional, flags } = parseFlags(rest);

  switch (subcommand) {
    case 'orient':
      cmdOrient(flags);
      break;
    case 'status':
      cmdStatus();
      break;
    case 'validate':
      cmdValidate(flags);
      break;
    case 'mission:new':
      cmdMissionNew(flags);
      break;
    case 'harvest:new':
      cmdHarvestNew(flags);
      break;
    case 'harvest:validate':
      cmdHarvestValidate();
      break;
    case 'harvest:promote':
      cmdHarvestPromote(positional, flags);
      break;
    case 'memory:index': {
      const counts = rebuildMemoryIndex();
      console.log(`Rebuilt memory/INDEX.md (${counts.approvedCount} approved, ${counts.inboxCount} inbox).`);
      break;
    }
    case 'init':
      cmdInit(positional, flags);
      break;
    default:
      console.log(`Unknown subcommand '${subcommand}'.`);
      console.log(
        'Available commands: orient | status | validate | mission:new | harvest:new | harvest:validate | harvest:promote | memory:index | init'
      );
      process.exit(1);
  }
}

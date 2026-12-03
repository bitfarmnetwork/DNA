#!/usr/bin/env node
// Phase 3 — write per-pack completion sentinels and the Drive sync plan.
//   node phase3_plan.mjs <book-factory-root>
// * 02_THEME_PACKS/{slug}/theme-pack.complete.json  (theme_hash + tree hash + file list)
// * 02_ARTWORK_BANK/artwork-bank.complete.json
// * .drive-sync-plan.json -> "phase3" block (preserves the historical keys).
//   Order inside every group: assets -> manifests -> sentinel (sentinels last).
//   Statuses already "done" in an existing phase3 block are preserved (resumable).
import { readFileSync, writeFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, relative, dirname } from 'node:path';
import { createHash } from 'node:crypto';
import { themeHash, treeHash } from '../lib/bus-protocol/src/hash.mjs';

const root = process.argv[2];
const PACKS = ['mechanical-bee-v1', 'windup-monkey-v1', 'diving-otter-v1', 'sheep-inventor-v1', 'shroom-scholar-v1', 'squirrel-aviator-v1'];
const COPY_FROM_TEMPLATE = {
  // Drive server-side copies (byte-identical; no upload quota)
  'layouts/layout.html': '1Kf7Sk8XjrNnlkELeGGNmLyFIV1k75Wsv',
  'layouts/README.md': '1akihHH3Iu_KSys2FTys03ruZCY0e0Pj0',
  'layouts/cover.json': '1EDBIgsK3uwPWNLBxYys1TRQEmcXBGJ5y',
  'layouts/paged.css': '16OGd6fQD4zewye_sxi7OaRRTo1LBiFAs',
  'layouts/editorial-v1.1.css': '1jo74tcUrB2Aax7p1Tx5ktbX8CTr0MebM',
  'fonts/Inter-400.woff2': '1HOQAjCQr2JfNVM9dbAE0HP21X6i8IDsZ',
  'fonts/Inter-700.woff2': '1VFCNltGr_0H8DGnKXsSay7JkFFmvJdwi',
  'fonts/JetBrainsMono-400.woff2': '11ztpygwmbNzUQLfx9OSjfpL1LcySGoYg',
  'fonts/SourceSerif4-400.woff2': '1eVM8HvIWsvzh4LRH5XgBGsyBGlMaJwNZ',
  'fonts/SourceSerif4-700.woff2': '14KbgMA5KRPOVpNia3z2K2ij7q2UFJT0k',
};
const DRIVE_ONLY_MD5 = { 'layouts/paged.css': 'f8b4d922cb543b8a97ba4f4c20fbb457', 'layouts/editorial-v1.1.css': 'd708f9adb4633518140f80e25554a0ec' };

const md5 = (b) => createHash('md5').update(b).digest('hex');
const sha = (b) => createHash('sha256').update(b).digest('hex');
const walk = (d) => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]));
const rank = (rel) => (rel.endsWith('.complete.json') ? 3 : /(^|\/)(theme\.json|character-manifest\.json|elements-index\.json|specimens-index\.json|sheets-index\.json)$/.test(rel) ? 2 : 1);

const planPath = join(root, '.drive-sync-plan.json');
const plan = JSON.parse(readFileSync(planPath, 'utf8'));
const prev = new Map((plan.phase3?.items ?? []).map((i) => [i.rel, i]));
const items = [];
const add = (rel, extra = {}) => {
  const abs = join(root, rel);
  const local = existsSync(abs) ? readFileSync(abs) : null;
  const p = prev.get(rel);
  const it = { rel, method: 'upload', bytes: local?.length ?? null, md5: local ? md5(local) : null, ...extra };
  if (p && p.status === 'done' && p.md5 === it.md5) Object.assign(it, { status: 'done', drive_id: p.drive_id });
  else it.status = 'pending';
  items.push(it);
};

const packSummary = {};
for (const slug of PACKS) {
  const dir = join(root, '02_THEME_PACKS', slug);
  const themeJson = JSON.parse(readFileSync(join(dir, 'theme.json'), 'utf8'));
  const man = readFileSync(join(dir, 'character-manifest.json'));
  const files = walk(dir).map((f) => relative(dir, f)).filter((r) => r !== 'theme-pack.complete.json').sort();
  const tree = files.map((r) => ({ path: r, sha256: sha(readFileSync(join(dir, r))) }));
  const th = themeHash(themeJson, man);
  const ready = JSON.parse(man).cue_assets;
  const status = Object.values(ready).every((c) => c.status === 'READY') ? 'READY' : 'AWAITING_ASSET';
  const sentinel = {
    sentinel: 'theme-pack.complete', theme_id: themeJson.theme_id, version: themeJson.version,
    schema_version: themeJson.schema_version, manifest_version: JSON.parse(man).manifest_version,
    theme_hash: th, tree_hash: treeHash(tree), character_status: status,
    inherits: { template: '_template-theme-pack', drive_server_copies: Object.keys(DRIVE_ONLY_MD5).map((p) => ({ path: p, md5: DRIVE_ONLY_MD5[p] })) },
    files: tree, phase: 'PHASE 3 FULL INGESTION', governance: 'GOV-AMEND-002 v1.0.1',
  };
  writeFileSync(join(dir, 'theme-pack.complete.json'), JSON.stringify(sentinel, null, 2) + '\n');
  packSummary[slug] = { theme_hash: th, character_status: status, files: files.length + 1 + 2 };
  const rels = [...files, 'theme-pack.complete.json'].map((r) => `02_THEME_PACKS/${slug}/${r}`);
  for (const r of Object.keys(DRIVE_ONLY_MD5)) rels.push(`02_THEME_PACKS/${slug}/${r}`);
  rels.sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
  for (const rel of rels) {
    const inPack = rel.split(`${slug}/`)[1];
    if (COPY_FROM_TEMPLATE[inPack]) add(rel, { method: 'copy', source_id: COPY_FROM_TEMPLATE[inPack], ...(DRIVE_ONLY_MD5[inPack] ? { md5: DRIVE_ONLY_MD5[inPack], local: 'drive-only' } : {}) });
    else add(rel);
  }
}

const bank = join(root, '02_ARTWORK_BANK');
const bankFiles = walk(bank).map((f) => relative(root, f)).filter((r) => !r.endsWith('artwork-bank.complete.json')).sort();
writeFileSync(join(bank, 'artwork-bank.complete.json'), JSON.stringify({
  sentinel: 'artwork-bank.complete', phase: 'PHASE 3 FULL INGESTION',
  tree_hash: treeHash(bankFiles.map((r) => ({ path: relative('02_ARTWORK_BANK', r), sha256: sha(readFileSync(join(root, r))) }))),
  counts: Object.fromEntries(['A_MASTER_ELEMENT_PACK', 'B_MASTER_COVER_SPECIMENS', 'C_MASCOT_MASTER_SHEETS'].map((k) => [k, bankFiles.filter((r) => r.includes(`/${k}/`)).length])),
}, null, 2) + '\n');
[...bankFiles, '02_ARTWORK_BANK/artwork-bank.complete.json'].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b)).forEach((r) => add(r));

const done = items.filter((i) => i.status === 'done').length;
plan.phase3 = {
  directive: 'SYSTEM DIRECTIVE: MASTER AGENT — PHASE 3 FULL INGESTION',
  updated_at: new Date().toISOString(),
  drive_root: '1Ck60KiBphFIUYijXvnI5SdvVycKxDXlK',
  batch_size: 15,
  folders: plan.phase3?.folders ?? {},
  packs: packSummary,
  totals: { items: items.length, uploads: items.filter((i) => i.method === 'upload').length, copies: items.filter((i) => i.method === 'copy').length, done, pending: items.length - done },
  items,
};
writeFileSync(planPath, JSON.stringify(plan, null, 2) + '\n');
console.log(JSON.stringify({ packs: packSummary, totals: plan.phase3.totals }, null, 1));

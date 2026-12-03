// 01_INBOX_RAW intake: sealed-folder detection, MIME sniffing by magic bytes, ingest-hints
// validation, job_id minting and provisional-folder canonicalisation.
//
// ARCHITECTURE §4.5 forbids renaming inbox folders, while the 01_INBOX_RAW stage contract lets
// uploaders use provisional names. Resolution: the folder is never renamed; the folder -> job_id
// mapping is recorded in tray3-orchestrator/intake/index.json, which AGENT_01 implementations use
// to locate a job's sources.
import { randomBytes } from 'node:crypto';
import { BUS, ORCH, JOB_ID_RE, join, isoSeconds } from '@book-factory/bus-protocol';

export const HINT_KEYS = Object.freeze(['title_hint', 'language', 'target_group', 'trim_hint', 'theme_pack_hint', 'priority']);
const PRIORITIES = ['low', 'normal', 'high', 'rush'];
const GROUPS = ['preschool', 'primary-lower', 'primary-upper', 'general'];
const TRIMS = ['A4', 'A5', 'Letter', 'Custom'];

export function sniffMime(name, bytes) {
  const lower = name.toLowerCase();
  const head = bytes.subarray(0, 8);
  const text = () => !bytes.subarray(0, 4096).includes(0);
  if (head.subarray(0, 5).toString('latin1') === '%PDF-') return { mime: 'application/pdf', accepted: true };
  if (head[0] === 0x50 && head[1] === 0x4b && head[2] === 0x03 && head[3] === 0x04) {
    const s = bytes.toString('latin1');
    if (s.includes('word/document.xml')) return { mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', accepted: true };
    if (s.includes('xl/workbook.xml')) return { mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', accepted: true };
    return { mime: 'application/zip', accepted: false, reason: 'ZIP container is neither DOCX nor XLSX' };
  }
  if (lower.endsWith('.json')) { try { JSON.parse(bytes.toString('utf8')); return { mime: 'application/json', accepted: true }; } catch { return { mime: 'application/octet-stream', accepted: false, reason: 'invalid JSON' }; } }
  if (lower.endsWith('.csv') && text()) return { mime: 'text/csv', accepted: true };
  if (lower.endsWith('.md') && text()) return { mime: 'text/markdown', accepted: true };
  if (head[0] === 0x89 && head.subarray(1, 4).toString('latin1') === 'PNG') return { mime: 'image/png', accepted: false, reason: 'images are accepted only inside DOCX/PDF/XLSX containers' };
  return { mime: 'application/octet-stream', accepted: false, reason: 'unsupported format' };
}

export function validateHints(hints) {
  const errors = [];
  if (hints === null || typeof hints !== 'object' || Array.isArray(hints)) return { ok: false, errors: ['ingest-hints.json must be an object'], hints: {} };
  for (const k of Object.keys(hints)) if (!HINT_KEYS.includes(k)) errors.push(`unknown key ${k}`);
  if (hints.priority !== undefined && !PRIORITIES.includes(hints.priority)) errors.push(`priority must be one of ${PRIORITIES.join('/')}`);
  if (hints.target_group !== undefined && !GROUPS.includes(hints.target_group)) errors.push(`target_group must be one of ${GROUPS.join('/')}`);
  if (hints.trim_hint !== undefined && !TRIMS.includes(hints.trim_hint)) errors.push(`trim_hint must be one of ${TRIMS.join('/')}`);
  if (hints.language !== undefined && !/^[a-z]{2}(-[A-Z]{2})?$/.test(hints.language)) errors.push('language must be BCP-47 (e.g. en-GB)');
  if (hints.theme_pack_hint !== undefined && !/^theme-[a-z0-9-]+$/.test(hints.theme_pack_hint)) errors.push('theme_pack_hint must match ^theme-[a-z0-9-]+$');
  return { ok: errors.length === 0, errors, hints };
}

export function mintJobId(clock, random = () => randomBytes(6)) {
  const day = isoSeconds(clock.now()).slice(0, 10).replace(/-/g, '');
  const alphabet = '0123456789abcdefghijklmnopqrstuvwxyz';
  const suffix = [...random()].slice(0, 6).map((b) => alphabet[b % 36]).join('');
  return `job-${day}-${suffix}`;
}

export async function scanInbox(storage) {
  const out = [];
  for (const dir of await storage.list(BUS.inbox)) {
    if (!dir.isDir) continue;
    const files = [];
    let hints = null; let hintsCheck = null;
    for (const f of await storage.list(dir.path)) {
      if (f.isDir || f.name.endsWith('.partial')) continue;
      const bytes = await storage.readBytes(f.path);
      const sniff = sniffMime(f.name, bytes);
      files.push({ name: f.name, path: f.path, size: bytes.length, ...sniff });
      if (f.name === 'ingest-hints.json') {
        try { hints = JSON.parse(bytes.toString('utf8')); hintsCheck = validateHints(hints); } catch { hintsCheck = { ok: false, errors: ['unparseable ingest-hints.json'], hints: {} }; }
      }
    }
    const sources = files.filter((f) => f.accepted && f.name !== 'ingest-hints.json');
    out.push({ folder: dir.name, path: dir.path, files, sources, hints: hintsCheck?.ok ? hints : null, hintsCheck, sealed: sources.length >= 1 });
  }
  return out;
}

export class IntakeRegistry {
  constructor(storage) { this.storage = storage; this.indexPath = join(ORCH.intake, 'index.json'); }
  recordPath(folder) { return join(ORCH.intake, `${folder.replace(/[^A-Za-z0-9._-]/g, '_')}.intake.json`); }

  async index() { return (await this.storage.exists(this.indexPath)) ? this.storage.readJson(this.indexPath) : { index_version: '1.0.0', jobs: {}, folders: {} }; }

  async lookupFolder(folder) { return (await this.storage.exists(this.recordPath(folder))) ? this.storage.readJson(this.recordPath(folder)) : null; }

  async folderForJob(jobId) {
    const idx = await this.index();
    return idx.jobs[jobId] ?? null;
  }

  async record(entry) {
    await this.storage.writeAtomic(this.recordPath(entry.inbox_folder), JSON.stringify(entry, null, 2) + '\n');
    const idx = await this.index();
    if (entry.job_id && entry.decision !== 'REJECTED') idx.jobs[entry.job_id] = { inbox_folder: entry.inbox_folder, inbox_path: entry.inbox_path };
    idx.folders[entry.inbox_folder] = { job_id: entry.job_id, decision: entry.decision, decided_at: entry.decided_at };
    await this.storage.writeAtomic(this.indexPath, JSON.stringify(idx, null, 2) + '\n');
    return entry;
  }
}

export function canonicalJobId(folder, takenIds, clock) {
  if (JOB_ID_RE.test(folder) && !takenIds.has(folder)) return folder;
  let id;
  do { id = mintJobId(clock); } while (takenIds.has(id));
  return id;
}

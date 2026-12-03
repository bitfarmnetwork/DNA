// LocalFsAdapter — a filesystem mirror of the /book-factory/ Drive root.
// Implements the ARCHITECTURE.md §4.2 atomic write protocol literally:
// write {final}.partial -> fsync -> rename (atomicity boundary) -> fsync dir.
import fs from 'node:fs/promises';
import fss from 'node:fs';
import path from 'node:path';
import { sha256Hex } from '../hash.mjs';

const PARTIAL = '.partial';

export class LocalFsAdapter {
  constructor({ root, idMap = null }) {
    if (!root) throw new Error('LocalFsAdapter requires root');
    this.root = path.resolve(root);
    this.kind = 'localfs';
    // Optional mirror -> Drive identity map ({ "<root-relative path>": "<drive file id>" }), e.g. for
    // inbox files that genuinely originate on Drive. Loaded from <root>/.drive-ids.json when present.
    this.idMap = idMap ?? (() => { try { return JSON.parse(fss.readFileSync(path.join(this.root, '.drive-ids.json'), 'utf8')); } catch { return {}; } })();
  }

  describe() { return { kind: this.kind, root: this.root }; }

  abs(p) {
    const rel = String(p).replace(/^\/+/, '');
    const full = path.resolve(this.root, rel);
    if (full !== this.root && !full.startsWith(this.root + path.sep)) throw new Error(`path escapes storage root: ${p}`);
    return full;
  }

  // Stable storage-scoped file identifier. Drive mode returns real Drive file IDs;
  // local mode returns "localfs:" + a path digest (>= 10 chars per job-manifest schema).
  async fileId(p) {
    const rel = String(p).replace(/^\/+/, '');
    return this.idMap[rel] ?? `localfs:${sha256Hex(rel).slice(0, 24)}`;
  }

  async exists(p) { try { await fs.access(this.abs(p)); return true; } catch { return false; } }

  async stat(p) {
    try {
      const s = await fs.stat(this.abs(p));
      return { path: p, size: s.size, mtime: s.mtime.toISOString(), isDir: s.isDirectory(), id: await this.fileId(p) };
    } catch { return null; }
  }

  async list(dir, { recursive = false } = {}) {
    const base = this.abs(dir);
    const out = [];
    const walk = async (absDir, relDir) => {
      let entries;
      try { entries = await fs.readdir(absDir, { withFileTypes: true }); } catch { return; }
      entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
      for (const e of entries) {
        const rel = relDir ? `${relDir}/${e.name}` : e.name;
        const p = `${String(dir).replace(/\/+$/, '')}/${rel}`.replace(/^\/+/, '');
        if (e.isDirectory()) {
          out.push({ name: e.name, rel, path: p, isDir: true });
          if (recursive) await walk(path.join(absDir, e.name), rel);
        } else {
          const s = await fs.stat(path.join(absDir, e.name));
          out.push({ name: e.name, rel, path: p, isDir: false, size: s.size });
        }
      }
    };
    await walk(base, '');
    return out;
  }

  async readBytes(p) { return fs.readFile(this.abs(p)); }
  async readText(p) { return fs.readFile(this.abs(p), 'utf8'); }
  async readJson(p) { return JSON.parse(await this.readText(p)); }

  async mkdirp(dir) { await fs.mkdir(this.abs(dir), { recursive: true }); }

  async writeAtomic(p, data) {
    if (String(p).endsWith(PARTIAL)) throw new Error('refusing to write a final artifact named *.partial');
    const full = this.abs(p);
    const bytes = typeof data === 'string' ? Buffer.from(data, 'utf8') : Buffer.from(data);
    await fs.mkdir(path.dirname(full), { recursive: true });
    const tmp = full + PARTIAL;
    const fh = await fs.open(tmp, 'w');
    try {
      await fh.writeFile(bytes);
      await fh.sync(); // Flush: byte stream durable before promotion
    } finally { await fh.close(); }
    const check = await fs.stat(tmp);
    if (check.size !== bytes.length) throw new Error(`partial write incomplete for ${p}`);
    await fs.rename(tmp, full); // Promote: the atomicity boundary
    try { const d = await fs.open(path.dirname(full), 'r'); await d.sync(); await d.close(); } catch { /* dir fsync best-effort */ }
    return { path: p, id: await this.fileId(p), size: bytes.length, sha256: sha256Hex(bytes) };
  }

  // Exclusive create (O_EXCL) — the primitive behind manifest mutexes.
  async createExclusive(p, data) {
    const full = this.abs(p);
    await fs.mkdir(path.dirname(full), { recursive: true });
    try {
      await fs.writeFile(full, typeof data === 'string' ? data : Buffer.from(data), { flag: 'wx' });
    } catch (err) {
      if (err.code === 'EEXIST') { const e = new Error(`exists: ${p}`); e.code = 'EEXIST'; throw e; }
      throw err;
    }
    return { path: p, id: await this.fileId(p) };
  }

  async append(p, text) {
    const full = this.abs(p);
    await fs.mkdir(path.dirname(full), { recursive: true });
    await fs.appendFile(full, text);
  }

  async delete(p) { await fs.rm(this.abs(p), { recursive: true, force: true }); }

  async copy(src, dst) { return this.writeAtomic(dst, await this.readBytes(src)); }

  // Local path for tools (Chromium, pdf.js) that need a real file. Drive adapter downloads to a cache.
  async localPath(p) { return this.abs(p); }

  existsSync(p) { return fss.existsSync(this.abs(p)); }
}

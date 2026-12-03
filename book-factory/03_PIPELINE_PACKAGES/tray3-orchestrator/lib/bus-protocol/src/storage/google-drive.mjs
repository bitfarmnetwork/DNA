// GoogleDriveAdapter — the /book-factory/ root on Google Drive (Drive API v3).
//
// Paths are root-relative POSIX paths resolved segment-by-segment from the root
// folder ID. Atomic replacement follows ARCHITECTURE.md §4.2 on Drive semantics:
//   1. upload bytes as "{name}.partial" (new file id)
//   2. verify uploaded size + md5Checksum
//   3. rename the previous "{name}" (if any) -> "{name}.superseded-{ts}"
//   4. rename "{name}.partial" -> "{name}"   (metadata rename = atomicity boundary)
//   5. delete the superseded file
// Readers that list a folder therefore only ever see complete final-named files.
// Every API call is wrapped in exponential backoff for 429/5xx/rate-limit 403s.
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { withBackoff, isTransientError } from '../retry.mjs';
import { sha256Hex } from '../hash.mjs';

const FOLDER_MIME = 'application/vnd.google-apps.folder';
const PARTIAL = '.partial';

const escapeQ = (s) => String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'");

export class GoogleDriveAdapter {
  /**
   * @param {object} o
   * @param {string} o.rootFolderId  Drive folder ID of /book-factory/
   * @param {object} [o.drive]       Pre-built drive client ({files:{list,create,update,get,delete}}); injected in tests
   * @param {string} [o.credentials] Path to a service-account / OAuth JSON (else GOOGLE_APPLICATION_CREDENTIALS / ADC)
   * @param {object} [o.knownFolderIds] { "04_DRIVE_IO_BUS/01_INBOX_RAW": "<id>", ... } seeds the path cache
   */
  constructor({ rootFolderId, drive = null, credentials = null, knownFolderIds = {}, backoff = {}, cacheDir = null, logger = null }) {
    if (!rootFolderId) throw new Error('GoogleDriveAdapter requires rootFolderId');
    this.kind = 'gdrive';
    this.rootFolderId = rootFolderId;
    this._drive = drive;
    this._credentials = credentials;
    this.backoff = { retries: 6, baseMs: 1000, maxMs: 32_000, ...backoff };
    this.folderCache = new Map([['', rootFolderId], ...Object.entries(knownFolderIds).map(([k, v]) => [k.replace(/^\/+|\/+$/g, ''), v])]);
    this.cacheDir = cacheDir ?? path.join(os.tmpdir(), 'bookfactory-drive-cache');
    this.logger = logger;
  }

  describe() { return { kind: this.kind, root: this.rootFolderId }; }

  async drive() {
    if (this._drive) return this._drive;
    const [{ drive }, { GoogleAuth }] = await Promise.all([import('@googleapis/drive'), import('google-auth-library')]);
    const auth = new GoogleAuth({
      keyFile: this._credentials ?? process.env.GOOGLE_APPLICATION_CREDENTIALS,
      scopes: ['https://www.googleapis.com/auth/drive'],
    });
    this._drive = drive({ version: 'v3', auth });
    return this._drive;
  }

  async call(label, fn) {
    const d = await this.drive();
    return withBackoff(() => fn(d), {
      ...this.backoff,
      isRetryable: isTransientError,
      onRetry: ({ attempt, delayMs, error }) => this.logger?.warn?.('drive_retry', { label, attempt, delayMs, status: error?.status ?? error?.code }),
    });
  }

  norm(p) { return String(p).replace(/^\/+|\/+$/g, ''); }

  async findChild(parentId, name, { folder = null } = {}) {
    let q = `'${escapeQ(parentId)}' in parents and name = '${escapeQ(name)}' and trashed = false`;
    if (folder === true) q += ` and mimeType = '${FOLDER_MIME}'`;
    if (folder === false) q += ` and mimeType != '${FOLDER_MIME}'`;
    const res = await this.call('files.list', (d) => d.files.list({
      q, fields: 'files(id,name,mimeType,size,md5Checksum,createdTime,modifiedTime)', pageSize: 10,
      orderBy: 'createdTime', supportsAllDrives: true, includeItemsFromAllDrives: true,
    }));
    return res.data.files ?? [];
  }

  async folderId(dir, { create = false } = {}) {
    const key = this.norm(dir);
    if (this.folderCache.has(key)) return this.folderCache.get(key);
    const segs = key.split('/');
    let parent = this.rootFolderId;
    let acc = '';
    for (const seg of segs) {
      acc = acc ? `${acc}/${seg}` : seg;
      if (this.folderCache.has(acc)) { parent = this.folderCache.get(acc); continue; }
      const found = await this.findChild(parent, seg, { folder: true });
      if (found.length) parent = found[0].id;
      else if (create) {
        const res = await this.call('files.create(folder)', (d) => d.files.create({
          requestBody: { name: seg, mimeType: FOLDER_MIME, parents: [parent] }, fields: 'id', supportsAllDrives: true,
        }));
        parent = res.data.id;
      } else return null;
      this.folderCache.set(acc, parent);
    }
    return parent;
  }

  split(p) {
    const n = this.norm(p);
    const i = n.lastIndexOf('/');
    return i < 0 ? ['', n] : [n.slice(0, i), n.slice(i + 1)];
  }

  async fileMeta(p) {
    const [dir, name] = this.split(p);
    const parent = await this.folderId(dir);
    if (!parent) return null;
    const found = await this.findChild(parent, name);
    return found[0] ?? null;
  }

  async fileId(p) { return (await this.fileMeta(p))?.id ?? null; }
  async exists(p) { return (await this.fileMeta(p)) !== null || (await this.folderId(p)) !== null; }

  async stat(p) {
    const m = await this.fileMeta(p);
    if (!m) return null;
    return { path: p, size: Number(m.size ?? 0), mtime: m.modifiedTime, isDir: m.mimeType === FOLDER_MIME, id: m.id };
  }

  async list(dir, { recursive = false } = {}) {
    const rootId = await this.folderId(dir);
    if (!rootId) return [];
    const out = [];
    const walk = async (folderId, rel) => {
      let pageToken;
      const items = [];
      do {
        const res = await this.call('files.list', (d) => d.files.list({
          q: `'${escapeQ(folderId)}' in parents and trashed = false`,
          fields: 'nextPageToken, files(id,name,mimeType,size)', pageSize: 1000, pageToken,
          supportsAllDrives: true, includeItemsFromAllDrives: true,
        }));
        items.push(...(res.data.files ?? []));
        pageToken = res.data.nextPageToken;
      } while (pageToken);
      items.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
      for (const f of items) {
        const r = rel ? `${rel}/${f.name}` : f.name;
        const p = `${this.norm(dir)}/${r}`.replace(/^\/+/, '');
        const isDir = f.mimeType === FOLDER_MIME;
        out.push({ name: f.name, rel: r, path: p, isDir, size: Number(f.size ?? 0), id: f.id });
        if (isDir) { this.folderCache.set(this.norm(p), f.id); if (recursive) await walk(f.id, r); }
      }
    };
    await walk(rootId, '');
    return out;
  }

  async readBytes(p) {
    const m = await this.fileMeta(p);
    if (!m) { const e = new Error(`not found: ${p}`); e.code = 'ENOENT'; throw e; }
    const res = await this.call('files.get(media)', (d) => d.files.get({ fileId: m.id, alt: 'media', supportsAllDrives: true }, { responseType: 'arraybuffer' }));
    return Buffer.from(res.data);
  }
  async readText(p) { return (await this.readBytes(p)).toString('utf8'); }
  async readJson(p) { return JSON.parse(await this.readText(p)); }

  async mkdirp(dir) { await this.folderId(dir, { create: true }); }

  async upload(parentId, name, bytes) {
    const res = await this.call('files.create(media)', (d) => d.files.create({
      requestBody: { name, parents: [parentId] },
      media: { mimeType: 'application/octet-stream', body: Readable.from(bytes) },
      fields: 'id,size,md5Checksum', supportsAllDrives: true,
    }));
    return res.data;
  }

  async rename(fileId, name) {
    await this.call('files.update(rename)', (d) => d.files.update({ fileId, requestBody: { name }, fields: 'id,name', supportsAllDrives: true }));
  }

  async deleteId(fileId) {
    await this.call('files.delete', (d) => d.files.delete({ fileId, supportsAllDrives: true })).catch((err) => {
      if (Number(err?.status ?? err?.code) !== 404) throw err;
    });
  }

  async writeAtomic(p, data) {
    const [dir, name] = this.split(p);
    if (name.endsWith(PARTIAL)) throw new Error('refusing to write a final artifact named *.partial');
    const bytes = typeof data === 'string' ? Buffer.from(data, 'utf8') : Buffer.from(data);
    const parent = await this.folderId(dir, { create: true });
    const staged = await this.upload(parent, name + PARTIAL, bytes);
    const md5 = createHash('md5').update(bytes).digest('hex');
    if ((staged.size !== undefined && Number(staged.size) !== bytes.length) || (staged.md5Checksum && staged.md5Checksum !== md5)) {
      await this.deleteId(staged.id);
      throw new Error(`partial upload verification failed for ${p}`);
    }
    const previous = await this.findChild(parent, name, { folder: false });
    const superseded = [];
    for (const prev of previous) {
      const tomb = `${name}.superseded-${Date.now()}`;
      await this.rename(prev.id, tomb);
      superseded.push(prev.id);
    }
    await this.rename(staged.id, name);
    for (const id of superseded) await this.deleteId(id);
    return { path: p, id: staged.id, size: bytes.length, sha256: sha256Hex(bytes) };
  }

  // Drive has no O_EXCL. Create, then list: the oldest file with that name wins
  // (createdTime, then id). Losers delete their own copy and report EEXIST.
  async createExclusive(p, data) {
    const [dir, name] = this.split(p);
    const parent = await this.folderId(dir, { create: true });
    const mine = await this.upload(parent, name, typeof data === 'string' ? Buffer.from(data) : Buffer.from(data));
    const all = await this.findChild(parent, name, { folder: false });
    all.sort((a, b) => (a.createdTime === b.createdTime ? (a.id < b.id ? -1 : 1) : a.createdTime < b.createdTime ? -1 : 1));
    if (all.length && all[0].id !== mine.id) {
      await this.deleteId(mine.id);
      const e = new Error(`exists: ${p}`); e.code = 'EEXIST'; throw e;
    }
    return { path: p, id: mine.id };
  }

  async append(p, text) {
    let prior = Buffer.alloc(0);
    try { prior = await this.readBytes(p); } catch (e) { if (e.code !== 'ENOENT') throw e; }
    await this.writeAtomic(p, Buffer.concat([prior, Buffer.from(text, 'utf8')]));
  }

  async delete(p) {
    const m = await this.fileMeta(p);
    if (m) { await this.deleteId(m.id); return; }
    const fid = await this.folderId(p);
    if (fid) { await this.deleteId(fid); this.folderCache.delete(this.norm(p)); }
  }

  async copy(src, dst) { return this.writeAtomic(dst, await this.readBytes(src)); }

  // Materialise a Drive file into a local cache path for engines that need files.
  async localPath(p) {
    const bytes = await this.readBytes(p);
    const out = path.join(this.cacheDir, this.norm(p));
    await fs.mkdir(path.dirname(out), { recursive: true });
    await fs.writeFile(out, bytes);
    return out;
  }
}

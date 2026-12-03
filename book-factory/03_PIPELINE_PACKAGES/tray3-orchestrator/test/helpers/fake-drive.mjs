// In-memory Google Drive v3 double implementing exactly the client surface GoogleDriveAdapter uses:
// files.list (q parsing for parents/name/mimeType/trashed, pageSize/pageToken, orderBy createdTime),
// files.create (folder or media upload, returns id/size/md5Checksum), files.update (rename),
// files.get (alt=media), files.delete. Fault injection: queue errors per method (429/503/403 rate).
import { createHash } from 'node:crypto';

const FOLDER = 'application/vnd.google-apps.folder';

export class FakeDrive {
  constructor(rootId = 'ROOT_FOLDER_ID_0001') {
    this.rootId = rootId;
    this.items = new Map([[rootId, { id: rootId, name: 'book-factory', mimeType: FOLDER, parents: [], trashed: false, createdTime: '2026-01-01T00:00:00.000Z', bytes: null }]]);
    this.seq = 0; this.clockMs = Date.parse('2026-12-01T09:00:00Z');
    this.faults = { list: [], create: [], update: [], get: [], delete: [] };
    this.calls = { list: 0, create: 0, update: 0, get: 0, delete: 0 };
    const self = this;
    this.files = {
      list: async (p) => self.call('list', () => self.list(p)),
      create: async (p) => self.call('create', () => self.create(p)),
      update: async (p) => self.call('update', () => self.update(p)),
      get: async (p) => self.call('get', () => self.get(p)),
      delete: async (p) => self.call('delete', () => self.del(p)),
    };
  }

  inject(method, ...statuses) { for (const s of statuses) this.faults[method].push(s); }

  async call(method, fn) {
    this.calls[method]++;
    const f = this.faults[method].shift();
    if (f) {
      const err = new Error(`fake ${method} failure ${f}`);
      if (f === '403rate') { err.status = 403; err.errors = [{ reason: 'userRateLimitExceeded' }]; } else err.status = f;
      throw err;
    }
    return fn();
  }

  newId() { return `fake${String(++this.seq).padStart(6, '0')}xyz`; }

  matches(it, q) {
    const clauses = q.split(/\s+and\s+/);
    return clauses.every((c) => {
      let m;
      if ((m = /^'(.+)' in parents$/.exec(c))) return it.parents.includes(m[1].replace(/\\'/g, "'"));
      if ((m = /^name = '(.*)'$/.exec(c))) return it.name === m[1].replace(/\\'/g, "'").replace(/\\\\/g, '\\');
      if ((m = /^mimeType = '(.+)'$/.exec(c))) return it.mimeType === m[1];
      if ((m = /^mimeType != '(.+)'$/.exec(c))) return it.mimeType !== m[1];
      if (c === 'trashed = false') return !it.trashed;
      throw new Error(`fake drive: unsupported query clause ${c}`);
    });
  }

  list({ q, pageSize = 100, pageToken, orderBy }) {
    let hits = [...this.items.values()].filter((it) => this.matches(it, q));
    if (orderBy === 'createdTime') hits.sort((a, b) => (a.createdTime < b.createdTime ? -1 : a.createdTime > b.createdTime ? 1 : a.id < b.id ? -1 : 1));
    const start = pageToken ? Number(pageToken) : 0;
    const page = hits.slice(start, start + pageSize);
    const next = start + pageSize < hits.length ? String(start + pageSize) : undefined;
    return { data: { files: page.map((it) => this.meta(it)), nextPageToken: next } };
  }

  meta(it) { return { id: it.id, name: it.name, mimeType: it.mimeType, size: it.bytes ? String(it.bytes.length) : undefined, md5Checksum: it.bytes ? createHash('md5').update(it.bytes).digest('hex') : undefined, createdTime: it.createdTime, modifiedTime: it.createdTime }; }

  async create({ requestBody, media }) {
    const id = this.newId();
    let bytes = null;
    if (media) { const chunks = []; for await (const c of media.body) chunks.push(Buffer.from(c)); bytes = Buffer.concat(chunks); }
    const it = { id, name: requestBody.name, mimeType: requestBody.mimeType ?? 'application/octet-stream', parents: requestBody.parents ?? [this.rootId], trashed: false, createdTime: new Date(this.clockMs += 1000).toISOString(), bytes };
    this.items.set(id, it);
    return { data: this.meta(it) };
  }

  update({ fileId, requestBody }) {
    const it = this.items.get(fileId);
    if (!it) { const e = new Error('not found'); e.status = 404; throw e; }
    if (requestBody?.name) it.name = requestBody.name;
    return { data: { id: it.id, name: it.name } };
  }

  get({ fileId }) {
    const it = this.items.get(fileId);
    if (!it) { const e = new Error('not found'); e.status = 404; throw e; }
    return { data: it.bytes.buffer.slice(it.bytes.byteOffset, it.bytes.byteOffset + it.bytes.length) };
  }

  del({ fileId }) {
    if (!this.items.has(fileId)) { const e = new Error('not found'); e.status = 404; throw e; }
    const kill = (id) => { for (const c of [...this.items.values()].filter((x) => x.parents.includes(id))) kill(c.id); this.items.delete(id); };
    kill(fileId);
    return { data: {} };
  }

  // test helpers
  pathOf(id) { const it = this.items.get(id); if (!it || id === this.rootId) return ''; const p = this.pathOf(it.parents[0]); return p ? `${p}/${it.name}` : it.name; }
  tree() { return [...this.items.values()].filter((i) => i.id !== this.rootId).map((i) => this.pathOf(i.id) + (i.mimeType === FOLDER ? '/' : '')).sort(); }
}

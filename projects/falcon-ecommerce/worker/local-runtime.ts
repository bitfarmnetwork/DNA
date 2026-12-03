import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { randomId, sha256Hex } from './crypto.js';
import type {
  D1Database,
  D1PreparedStatement,
  D1Result,
  Env,
  R2Bucket,
  R2GetOptions,
  R2MultipartUpload,
  R2Object,
  R2ObjectBody,
  R2ObjectsList,
  R2PutOptions,
  R2UploadedPart,
} from './types.js';
import { buildDemoPdfBytes } from './utils.js';

/**
 * Wraps Node 22's built-in `DatabaseSync` (`node:sqlite`) in a spec-accurate Cloudflare `D1Database`
 * interface (including `prepare().bind().first/all/run` and transactional `db.batch()`).
 */
export class SqliteD1Database implements D1Database {
  readonly raw: DatabaseSync;

  constructor(dbFilePath = ':memory:') {
    if (dbFilePath !== ':memory:') {
      fs.mkdirSync(path.dirname(dbFilePath), { recursive: true });
    }
    this.raw = new DatabaseSync(dbFilePath);
    this.raw.exec('PRAGMA foreign_keys = ON;');
  }

  prepare(query: string): D1PreparedStatement {
    return new SqliteD1Statement(this.raw, query, []);
  }

  async batch<T = Record<string, unknown>>(
    statements: D1PreparedStatement[]
  ): Promise<D1Result<T>[]> {
    this.raw.exec('BEGIN IMMEDIATE');
    try {
      const out: D1Result<T>[] = [];
      for (const stmt of statements) {
        const internal = stmt as SqliteD1Statement;
        out.push(internal.executeSync<T>());
      }
      this.raw.exec('COMMIT');
      return out;
    } catch (err) {
      try {
        this.raw.exec('ROLLBACK');
      } catch {
        // ignore rollback error
      }
      throw err;
    }
  }

  async exec(query: string): Promise<{ count: number; duration: number }> {
    const start = performance.now();
    this.raw.exec(query);
    return { count: 1, duration: performance.now() - start };
  }

  close(): void {
    this.raw.close();
  }
}

class SqliteD1Statement implements D1PreparedStatement {
  constructor(
    private readonly db: DatabaseSync,
    private readonly sql: string,
    private readonly params: unknown[]
  ) {}

  bind(...values: unknown[]): D1PreparedStatement {
    return new SqliteD1Statement(this.db, this.sql, values);
  }

  executeSync<T = Record<string, unknown>>(): D1Result<T> {
    const start = performance.now();
    const stmt = this.db.prepare(this.sql);
    const normalizedParams = this.params.map((v) =>
      v === undefined ? null : typeof v === 'boolean' ? (v ? 1 : 0) : v
    ) as Array<string | number | bigint | Uint8Array | null>;

    const trimmed = this.sql.trimStart().toUpperCase();
    if (trimmed.startsWith('SELECT') || trimmed.startsWith('WITH') || trimmed.includes('RETURNING')) {
      const rows = stmt.all(...normalizedParams) as unknown as T[];
      // Normalize null-prototype objects from node:sqlite into plain objects
      const plainRows = rows.map((r) => ({ ...(r as Record<string, unknown>) })) as unknown as T[];
      return {
        results: plainRows,
        success: true,
        meta: {
          changes: 0,
          duration: performance.now() - start,
          rows_read: plainRows.length,
          rows_written: 0,
        },
      };
    }

    const res = stmt.run(...normalizedParams);
    return {
      results: [],
      success: true,
      meta: {
        changes: Number(res.changes ?? 0),
        last_row_id: Number(res.lastInsertRowid ?? 0),
        duration: performance.now() - start,
        rows_read: 0,
        rows_written: Number(res.changes ?? 0),
      },
    };
  }

  async first<T = Record<string, unknown>>(colName?: string): Promise<T | null> {
    const res = this.executeSync<Record<string, unknown>>();
    const row = res.results[0];
    if (!row) return null;
    if (colName) return ((row[colName] as T) ?? null);
    return row as unknown as T;
  }

  async all<T = Record<string, unknown>>(): Promise<D1Result<T>> {
    return this.executeSync<T>();
  }

  async run(): Promise<D1Result> {
    return this.executeSync();
  }
}

interface StoredObjectEntry {
  key: string;
  bytes: Uint8Array;
  etag: string;
  uploaded: Date;
  httpMetadata?: R2PutOptions['httpMetadata'];
  customMetadata?: Record<string, string>;
}

interface InFlightMultipart {
  key: string;
  uploadId: string;
  options?: R2PutOptions;
  parts: Map<number, { bytes: Uint8Array; etag: string }>;
  aborted: boolean;
}

/**
 * Spec-accurate in-memory / optional disk-synced Cloudflare `R2Bucket` simulator
 * supporting HTTP `Range` slicing, ETag generation, and chunked Multipart Uploads.
 */
export class MemoryR2Bucket implements R2Bucket {
  private readonly store = new Map<string, StoredObjectEntry>();
  private readonly multiparts = new Map<string, InFlightMultipart>();

  async head(key: string): Promise<R2Object | null> {
    const entry = this.store.get(key);
    if (!entry) return null;
    return {
      key: entry.key,
      size: entry.bytes.byteLength,
      etag: entry.etag,
      uploaded: entry.uploaded,
      httpMetadata: entry.httpMetadata,
      customMetadata: entry.customMetadata,
    };
  }

  async get(key: string, options?: R2GetOptions): Promise<R2ObjectBody | null> {
    const entry = this.store.get(key);
    if (!entry) return null;

    let slice = entry.bytes;
    let rangeMeta: { offset: number; length: number } | undefined;

    if (options?.range) {
      const total = entry.bytes.byteLength;
      let offset = 0;
      let length = total;
      if (options.range.suffix !== undefined) {
        offset = Math.max(0, total - options.range.suffix);
        length = total - offset;
      } else {
        offset = options.range.offset ?? 0;
        length =
          options.range.length !== undefined
            ? Math.min(options.range.length, total - offset)
            : total - offset;
      }
      slice = entry.bytes.slice(offset, offset + length);
      rangeMeta = { offset, length: slice.byteLength };
    }

    const copy = new Uint8Array(slice);
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(copy);
        controller.close();
      },
    });

    return {
      key: entry.key,
      size: entry.bytes.byteLength,
      etag: entry.etag,
      uploaded: entry.uploaded,
      httpMetadata: entry.httpMetadata,
      customMetadata: entry.customMetadata,
      range: rangeMeta,
      body,
      async arrayBuffer() {
        return copy.buffer.slice(copy.byteOffset, copy.byteOffset + copy.byteLength);
      },
      async text() {
        return new TextDecoder().decode(copy);
      },
    };
  }

  async put(
    key: string,
    value: Uint8Array | ArrayBuffer | ReadableStream<Uint8Array> | string,
    options?: R2PutOptions
  ): Promise<R2Object> {
    let bytes: Uint8Array;
    if (typeof value === 'string') {
      bytes = new TextEncoder().encode(value);
    } else if (value instanceof Uint8Array) {
      bytes = new Uint8Array(value);
    } else if (value instanceof ArrayBuffer) {
      bytes = new Uint8Array(value);
    } else {
      const reader = value.getReader();
      const chunks: Uint8Array[] = [];
      let total = 0;
      while (true) {
        const { done, value: chunk } = await reader.read();
        if (done) break;
        if (chunk) {
          chunks.push(chunk);
          total += chunk.byteLength;
        }
      }
      bytes = new Uint8Array(total);
      let pos = 0;
      for (const c of chunks) {
        bytes.set(c, pos);
        pos += c.byteLength;
      }
    }

    const hash = await sha256Hex(bytes);
    const etag = `"${hash.slice(0, 32)}"`;
    const uploaded = new Date();
    this.store.set(key, {
      key,
      bytes,
      etag,
      uploaded,
      httpMetadata: options?.httpMetadata,
      customMetadata: options?.customMetadata,
    });

    return {
      key,
      size: bytes.byteLength,
      etag,
      uploaded,
      httpMetadata: options?.httpMetadata,
      customMetadata: options?.customMetadata,
    };
  }

  async delete(keys: string | string[]): Promise<void> {
    const list = Array.isArray(keys) ? keys : [keys];
    for (const k of list) {
      this.store.delete(k);
    }
  }

  async list(options?: { prefix?: string; limit?: number; cursor?: string }): Promise<R2ObjectsList> {
    const prefix = options?.prefix || '';
    const all = [...this.store.values()]
      .filter((e) => e.key.startsWith(prefix))
      .sort((a, b) => a.key.localeCompare(b.key))
      .map((e) => ({
        key: e.key,
        size: e.bytes.byteLength,
        etag: e.etag,
        uploaded: e.uploaded,
        httpMetadata: e.httpMetadata,
        customMetadata: e.customMetadata,
      }));
    const limit = options?.limit ?? 1000;
    return {
      objects: all.slice(0, limit),
      truncated: all.length > limit,
    };
  }

  async createMultipartUpload(key: string, options?: R2PutOptions): Promise<R2MultipartUpload> {
    const uploadId = randomId('mpu');
    this.multiparts.set(uploadId, {
      key,
      uploadId,
      options,
      parts: new Map(),
      aborted: false,
    });
    return this.resumeMultipartUpload(key, uploadId);
  }

  resumeMultipartUpload(key: string, uploadId: string): R2MultipartUpload {
    const self = this;
    return {
      key,
      uploadId,
      async uploadPart(partNumber: number, value: Uint8Array | ArrayBuffer): Promise<R2UploadedPart> {
        const mp = self.multiparts.get(uploadId);
        if (!mp || mp.aborted || mp.key !== key) {
          throw new Error('Multipart upload not found or aborted.');
        }
        const bytes = value instanceof Uint8Array ? new Uint8Array(value) : new Uint8Array(value);
        const etag = `"part-${partNumber}-${(await sha256Hex(bytes)).slice(0, 16)}"`;
        mp.parts.set(partNumber, { bytes, etag });
        return { partNumber, etag };
      },
      async abort(): Promise<void> {
        const mp = self.multiparts.get(uploadId);
        if (mp) {
          mp.aborted = true;
          self.multiparts.delete(uploadId);
        }
      },
      async complete(uploadedParts: R2UploadedPart[]): Promise<R2Object> {
        const mp = self.multiparts.get(uploadId);
        if (!mp || mp.aborted || mp.key !== key) {
          throw new Error('Multipart upload not found or aborted.');
        }
        const ordered = [...uploadedParts].sort((a, b) => a.partNumber - b.partNumber);
        let total = 0;
        const buffers: Uint8Array[] = [];
        for (const p of ordered) {
          const stored = mp.parts.get(p.partNumber);
          if (!stored) throw new Error(`Missing uploaded part ${p.partNumber}`);
          buffers.push(stored.bytes);
          total += stored.bytes.byteLength;
        }
        const merged = new Uint8Array(total);
        let offset = 0;
        for (const b of buffers) {
          merged.set(b, offset);
          offset += b.byteLength;
        }
        self.multiparts.delete(uploadId);
        return self.put(key, merged, mp.options);
      },
    };
  }
}

export async function createBootstrappedLocalEnv(options: {
  projectRoot: string;
  dbPath?: string;
  adminPassphrase?: string;
  seedDemo?: boolean;
}): Promise<{ env: Env; db: SqliteD1Database; bucket: MemoryR2Bucket }> {
  const db = new SqliteD1Database(options.dbPath || ':memory:');
  const bucket = new MemoryR2Bucket();

  const migrationSql = fs.readFileSync(
    path.join(options.projectRoot, 'migrations', '0001_init.sql'),
    'utf8'
  );
  await db.exec(migrationSql);

  if (options.seedDemo !== false) {
    const seedSql = fs.readFileSync(
      path.join(options.projectRoot, 'seeds', 'demo-seed.sql'),
      'utf8'
    );
    await db.exec(seedSql);

    // Populate real valid PDF binaries into private R2 for the seeded demo product
    const demoAssets: Array<{ id: string; key: string; edition: string }> = [
      {
        id: 'asset_demo_mars_color_v1',
        key: 'products/mission-mars-demo/v1/full-color.pdf',
        edition: 'Full Color Edition',
      },
      {
        id: 'asset_demo_mars_lowink_v1',
        key: 'products/mission-mars-demo/v1/low-ink.pdf',
        edition: 'Low Ink Home-Printing Edition',
      },
      {
        id: 'asset_demo_mars_bonus_v1',
        key: 'products/mission-mars-demo/v1/bonus-parent-guide.pdf',
        edition: 'Parent Answer Guide Bonus',
      },
    ];

    for (const da of demoAssets) {
      const pdfBytes = buildDemoPdfBytes('Mission Mars DEMO', da.edition, 1);
      const sha = await sha256Hex(pdfBytes);
      await bucket.put(da.key, pdfBytes, {
        httpMetadata: { contentType: 'application/pdf' },
        customMetadata: { sha256: sha },
      });
      await db
        .prepare('UPDATE product_assets SET checksum = ?, size_bytes = ? WHERE id = ?')
        .bind(sha, pdfBytes.byteLength, da.id)
        .run();
    }
  }

  const adminPass = options.adminPassphrase || 'falconx-local-dev-passphrase';
  const adminPassHash = await sha256Hex(adminPass);

  const env: Env = {
    DB: db,
    BUCKET: bucket,
    ENVIRONMENT: 'local',
    PUBLIC_TURNSTILE_SITE_KEY: '1x00000000000000000000AA',
    PUBLIC_DEFAULT_LOCALE: 'bm',
    ORDER_TOKEN_PEPPER: 'local-test-pepper-do-not-use-in-prod-0123456789abcdef',
    ADMIN_SESSION_SECRET: 'local-test-admin-secret-do-not-use-in-prod-0123456789',
    ADMIN_PASSPHRASE_SHA256: adminPassHash,
    TURNSTILE_SECRET_KEY: '1x0000000000000000000000000000000AA',
    TELEGRAM_BOT_TOKEN: '',
  };

  return { env, db, bucket };
}

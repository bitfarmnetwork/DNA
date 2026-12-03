// GoogleDriveAdapter against the in-memory Drive v3 double: path resolution, atomic .partial->rename
// replacement, exclusive create (mutex) arbitration, pagination, and exponential backoff on 429/503.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GoogleDriveAdapter, sha256Hex } from '@book-factory/bus-protocol';
import { FakeDrive } from '../helpers/fake-drive.mjs';

const mk = (drive, extra = {}) => new GoogleDriveAdapter({ rootFolderId: drive.rootId, drive, backoff: { retries: 6, baseMs: 1, maxMs: 4, jitter: false, sleep: async () => {} }, ...extra });

test('writeAtomic creates folders, stages .partial, renames, and leaves no .partial behind', async () => {
  const d = new FakeDrive(); const a = mk(d);
  const r = await a.writeAtomic('04_DRIVE_IO_BUS/06_STAGE_QA_REPORTS/job-20261201-abc123.qa-report.json', '{"ok":true}');
  assert.equal(r.sha256, sha256Hex('{"ok":true}'));
  assert.deepEqual(d.tree(), ['04_DRIVE_IO_BUS/', '04_DRIVE_IO_BUS/06_STAGE_QA_REPORTS/', '04_DRIVE_IO_BUS/06_STAGE_QA_REPORTS/job-20261201-abc123.qa-report.json']);
  assert.equal((await a.readText('04_DRIVE_IO_BUS/06_STAGE_QA_REPORTS/job-20261201-abc123.qa-report.json')), '{"ok":true}');
});

test('replacement supersedes the previous file atomically (single final-named file, new id, new bytes)', async () => {
  const d = new FakeDrive(); const a = mk(d);
  const p = 'jobs/job-20261201-abc123.job-manifest.json';
  const v1 = await a.writeAtomic(p, 'v1');
  const v2 = await a.writeAtomic(p, 'v2');
  assert.notEqual(v1.id, v2.id);
  assert.deepEqual(d.tree(), ['jobs/', 'jobs/job-20261201-abc123.job-manifest.json']);
  assert.equal(await a.readText(p), 'v2');
});

test('known folder IDs seed the path cache (no lookups for bus folders)', async () => {
  const d = new FakeDrive();
  const inbox = (await d.create({ requestBody: { name: '01_INBOX_RAW', mimeType: 'application/vnd.google-apps.folder', parents: [d.rootId] } })).data.id;
  const a = mk(d, { knownFolderIds: { '04_DRIVE_IO_BUS/01_INBOX_RAW': inbox } });
  const before = d.calls.list;
  assert.equal(await a.folderId('04_DRIVE_IO_BUS/01_INBOX_RAW'), inbox);
  assert.equal(d.calls.list, before);
});

test('transient 429/503/rate-limit 403 are retried with backoff; the call ultimately succeeds', async () => {
  const d = new FakeDrive(); const a = mk(d);
  d.inject('list', 429, 503); d.inject('create', '403rate', 500);
  const r = await a.writeAtomic('x/y.txt', 'hello');
  assert.equal(r.size, 5);
  assert.equal(await a.readText('x/y.txt'), 'hello');
});

test('non-transient errors are not retried', async () => {
  const d = new FakeDrive(); const a = mk(d);
  d.inject('list', 400);
  await assert.rejects(() => a.writeAtomic('x/y.txt', 'hello'), (e) => e.status === 400);
  assert.equal(d.calls.list, 1);
});

test('createExclusive: oldest file wins; the loser deletes its copy and gets EEXIST', async () => {
  const d = new FakeDrive(); const a = mk(d); const b = mk(d);
  await a.createExclusive('jobs/j.mutex', 'A');
  await assert.rejects(() => b.createExclusive('jobs/j.mutex', 'B'), (e) => e.code === 'EEXIST');
  assert.deepEqual(d.tree(), ['jobs/', 'jobs/j.mutex']);
  assert.equal(await a.readText('jobs/j.mutex'), 'A');
});

test('list paginates and recurses; delete removes folders recursively', async () => {
  const d = new FakeDrive(); const a = mk(d);
  for (let i = 0; i < 1203; i++) await d.create({ requestBody: { name: `f${String(i).padStart(4, '0')}.txt`, parents: [await a.folderId('big', { create: true })] }, media: { body: [Buffer.from('x')] } });
  await a.writeAtomic('big/sub/inner.txt', 'z');
  const flat = await a.list('big');
  assert.equal(flat.length, 1204);
  const deep = await a.list('big', { recursive: true });
  assert.ok(deep.some((e) => e.path === 'big/sub/inner.txt'));
  await a.delete('big');
  assert.deepEqual(d.tree(), []);
});

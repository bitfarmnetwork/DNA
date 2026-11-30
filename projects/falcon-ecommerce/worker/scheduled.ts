import { randomId, sha256Hex } from './crypto.js';
import { notifyMerchantTelegram } from './telegram.js';
import type { D1Database, Env, ScheduledControllerLike } from './types.js';
import { formatSenToRm } from './utils.js';

export interface ScheduledRunSummary {
  ran_at: string;
  cron: string;
  expired_orders: number;
  flagged_stale_proofs: number;
  cleaned_sessions: number;
  aborted_uploads: number;
  digest_sent: boolean;
  backup_key?: string;
}

/**
 * Cloudflare Cron Trigger Handler (`scheduled()`):
 * 1. Expires overdue `pending_payment` orders (`expires_at <= now` -> `expired`).
 *    CRITICAL RULE (Section 32): NEVER silently expires `proof_submitted` orders or discards payment proof!
 * 2. Flags stale `proof_submitted` orders (> 4 hours unreviewed) into `needs_review` with audit log & Telegram alert.
 * 3. Cleans expired `admin_sessions`, expired `rate_limits`, and aborts abandoned `multipart_uploads` (> 24h).
 * 4. Sends daily pending-order digest (`0 1 * * *` = 09:00 MYT) and creates weekly private R2 backup + asset checksum inventory.
 */
export async function handleScheduledTasks(
  controller: ScheduledControllerLike,
  env: Env,
  options: { now?: Date; forceBackup?: boolean } = {}
): Promise<ScheduledRunSummary> {
  const now = options.now || new Date(controller.scheduledTime || Date.now());
  const nowIso = now.toISOString();

  // 1. Expire strictly `pending_payment` orders past `expires_at` (preserving any order with submitted proof)
  const dueToExpire = await env.DB.prepare(
    `SELECT id, customer_name, payable_sen FROM orders
     WHERE status = 'pending_payment' AND expires_at <= ?
     LIMIT 100`
  )
    .bind(nowIso)
    .all<{ id: string; customer_name: string; payable_sen: number }>();

  let expiredCount = 0;
  for (const ord of dueToExpire.results) {
    const [upd] = await env.DB.batch([
      env.DB.prepare(
        `UPDATE orders SET status = 'expired', updated_at = ?
         WHERE id = ? AND status = 'pending_payment'`
      ).bind(nowIso, ord.id),
      env.DB.prepare(
        `INSERT INTO audit_log (id, at, actor, action, order_id, before, after)
         SELECT ?, ?, 'system:cron', 'order.expired', ?, '{"status":"pending_payment"}', '{"status":"expired"}'
         WHERE (SELECT changes()) = 1`
      ).bind(randomId('aud'), nowIso, ord.id),
    ]);
    if ((upd?.meta?.changes ?? 0) === 1) {
      expiredCount++;
      await notifyMerchantTelegram(env, {
        eventType: 'order_expired',
        orderId: ord.id,
        lines: [`Pesanan tamat tempoh tanpa bayaran: ${ord.id} (${formatSenToRm(ord.payable_sen)})`],
      });
    }
  }

  // 2. Flag stale `proof_submitted` orders older than 4 hours into `needs_review` without discarding proof
  const staleCutoffIso = new Date(now.getTime() - 4 * 3_600_000).toISOString();
  const staleProofs = await env.DB.prepare(
    `SELECT id, customer_name, payable_sen, customer_submitted_reference
     FROM orders
     WHERE status = 'proof_submitted' AND COALESCE(proof_submitted_at, updated_at) <= ?
     LIMIT 100`
  )
    .bind(staleCutoffIso)
    .all<{
      id: string;
      customer_name: string;
      payable_sen: number;
      customer_submitted_reference: string | null;
    }>();

  let staleFlaggedCount = 0;
  for (const sp of staleProofs.results) {
    const [upd] = await env.DB.batch([
      env.DB.prepare(
        `UPDATE orders SET status = 'needs_review', updated_at = ?
         WHERE id = ? AND status = 'proof_submitted'`
      ).bind(nowIso, sp.id),
      env.DB.prepare(
        `INSERT INTO audit_log (id, at, actor, action, order_id, before, after)
         SELECT ?, ?, 'system:cron', 'order.stale_proof_flagged', ?, '{"status":"proof_submitted"}', '{"status":"needs_review"}'
         WHERE (SELECT changes()) = 1`
      ).bind(randomId('aud'), nowIso, sp.id),
    ]);
    if ((upd?.meta?.changes ?? 0) === 1) {
      staleFlaggedCount++;
    }
  }

  // 3. Clean expired sessions, expired rate limits, and abandoned multipart uploads (>24h)
  const delAdmin = await env.DB.prepare('DELETE FROM admin_sessions WHERE expires_at <= ?')
    .bind(nowIso)
    .run();
  await env.DB.prepare('DELETE FROM rate_limits WHERE expires_at <= ?').bind(nowIso).run();

  const abandonedCutoffIso = new Date(now.getTime() - 24 * 3_600_000).toISOString();
  const abandonedUploads = await env.DB.prepare(
    `SELECT upload_id, r2_key FROM multipart_uploads
     WHERE status = 'in_progress' AND updated_at <= ? LIMIT 50`
  )
    .bind(abandonedCutoffIso)
    .all<{ upload_id: string; r2_key: string }>();

  let abortedUploads = 0;
  for (const u of abandonedUploads.results) {
    try {
      await env.BUCKET.resumeMultipartUpload(u.r2_key, u.upload_id).abort();
    } catch {
      // Ignore already-aborted R2 upload
    }
    await env.DB.prepare(
      `UPDATE multipart_uploads SET status = 'aborted', updated_at = ? WHERE upload_id = ?`
    )
      .bind(nowIso, u.upload_id)
      .run();
    abortedUploads++;
  }

  // 4. Daily digest & weekly private R2 backup
  let digestSent = false;
  let backupKey: string | undefined;

  if (controller.cron === '0 1 * * *' || options.forceBackup) {
    const pendingSummary = await env.DB.prepare(
      `SELECT status, COUNT(*) AS cnt, COALESCE(SUM(payable_sen), 0) AS sum_sen
       FROM orders
       WHERE status IN ('pending_payment', 'proof_submitted', 'needs_review', 'paid_after_expiry')
       GROUP BY status`
    ).all<{ status: string; cnt: number; sum_sen: number }>();

    if (pendingSummary.results.length > 0) {
      const digestRes = await notifyMerchantTelegram(env, {
        eventType: 'daily_pending_digest',
        lines: [
          `Ringkasan Harian FalconX (${nowIso.slice(0, 10)}):`,
          ...pendingSummary.results.map(
            (r) => `- ${r.status}: ${r.cnt} pesanan (${formatSenToRm(Number(r.sum_sen))})`
          ),
        ],
      });
      digestSent = digestRes.sent;
    }

    // Run weekly backup on Sundays (`getUTCDay() === 0`) or when explicitly requested
    if (now.getUTCDay() === 0 || options.forceBackup) {
      const backupRes = await createPrivateWeeklyBackup(env, now);
      backupKey = backupRes.backupR2Key;
    }
  }

  return {
    ran_at: nowIso,
    cron: controller.cron,
    expired_orders: expiredCount,
    flagged_stale_proofs: staleFlaggedCount,
    cleaned_sessions: Number(delAdmin.meta?.changes ?? 0),
    aborted_uploads: abortedUploads,
    digest_sent: digestSent,
    backup_key: backupKey,
  };
}

export interface BackupSnapshotPayload {
  schema_version: 1;
  created_at: string;
  tables: {
    settings: unknown[];
    products: unknown[];
    product_assets: unknown[];
    orders: unknown[];
    order_items: unknown[];
    refunds: unknown[];
    downloads: unknown[];
    download_sessions: unknown[];
    audit_log: unknown[];
  };
}

/**
 * Exports all 8+ business-critical D1 tables into a private R2 JSON backup snapshot
 * (`backups/d1-snapshot-<timestamp>.json`) alongside an R2 asset checksum inventory
 * (`backups/r2-inventory-<timestamp>.json`), with bounded retention (latest 12 backups).
 */
export async function createPrivateWeeklyBackup(
  env: Env,
  now: Date = new Date()
): Promise<{
  backupR2Key: string;
  inventoryR2Key: string;
  checksumSha256: string;
  sizeBytes: number;
  rowCounts: Record<string, number>;
}> {
  const stamp = now.toISOString().replace(/[:.]/g, '-');
  const [
    settings,
    products,
    product_assets,
    orders,
    order_items,
    refunds,
    downloads,
    download_sessions,
    audit_log,
  ] = await Promise.all([
    env.DB.prepare('SELECT * FROM settings ORDER BY key ASC').all(),
    env.DB.prepare('SELECT * FROM products ORDER BY id ASC').all(),
    env.DB.prepare('SELECT * FROM product_assets ORDER BY id ASC').all(),
    env.DB.prepare('SELECT * FROM orders ORDER BY created_at ASC').all(),
    env.DB.prepare('SELECT * FROM order_items ORDER BY id ASC').all(),
    env.DB.prepare('SELECT * FROM refunds ORDER BY recorded_at ASC').all(),
    env.DB.prepare('SELECT * FROM downloads ORDER BY requested_at ASC').all(),
    env.DB.prepare('SELECT * FROM download_sessions ORDER BY created_at ASC').all(),
    env.DB.prepare('SELECT * FROM audit_log ORDER BY at ASC').all(),
  ]);

  const payload: BackupSnapshotPayload = {
    schema_version: 1,
    created_at: now.toISOString(),
    tables: {
      settings: settings.results,
      products: products.results,
      product_assets: product_assets.results,
      orders: orders.results,
      order_items: order_items.results,
      refunds: refunds.results,
      downloads: downloads.results,
      download_sessions: download_sessions.results,
      audit_log: audit_log.results,
    },
  };

  const jsonBytes = new TextEncoder().encode(JSON.stringify(payload, null, 2));
  const checksum = await sha256Hex(jsonBytes);
  const backupR2Key = `backups/d1-snapshot-${stamp}.json`;
  const inventoryR2Key = `backups/r2-inventory-${stamp}.json`;

  // Build R2 asset checksum inventory verifying presence of every referenced digital asset
  const assetInventory = [];
  for (const row of product_assets.results as Array<{
    id: string;
    product_id: string;
    edition: string;
    r2_key: string;
    version: number;
    checksum: string;
    size_bytes: number;
    active: number;
  }>) {
    const head = await env.BUCKET.head(row.r2_key);
    assetInventory.push({
      asset_id: row.id,
      product_id: row.product_id,
      edition: row.edition,
      version: row.version,
      r2_key: row.r2_key,
      expected_sha256: row.checksum,
      expected_size_bytes: row.size_bytes,
      active: Boolean(row.active),
      present_in_r2: Boolean(head),
      actual_r2_size_bytes: head ? head.size : null,
    });
  }

  await env.BUCKET.put(backupR2Key, jsonBytes, {
    httpMetadata: { contentType: 'application/json' },
    customMetadata: { sha256: checksum },
  });
  await env.BUCKET.put(
    inventoryR2Key,
    JSON.stringify({ created_at: now.toISOString(), assets: assetInventory }, null, 2),
    { httpMetadata: { contentType: 'application/json' } }
  );

  const rowCounts = {
    settings: settings.results.length,
    products: products.results.length,
    product_assets: product_assets.results.length,
    orders: orders.results.length,
    order_items: order_items.results.length,
    refunds: refunds.results.length,
    downloads: downloads.results.length,
    download_sessions: download_sessions.results.length,
    audit_log: audit_log.results.length,
  };

  await env.DB.prepare(
    `INSERT INTO backups_manifest (id, backup_r2_key, inventory_r2_key, checksum_sha256, size_bytes, row_counts_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(
      randomId('bkp'),
      backupR2Key,
      inventoryR2Key,
      checksum,
      jsonBytes.byteLength,
      JSON.stringify(rowCounts),
      now.toISOString()
    )
    .run();

  // Bounded retention: retain at most 12 backup manifests, pruning older R2 snapshots
  const oldBackups = await env.DB.prepare(
    `SELECT id, backup_r2_key, inventory_r2_key FROM backups_manifest
     ORDER BY created_at DESC LIMIT 100 OFFSET 12`
  ).all<{ id: string; backup_r2_key: string; inventory_r2_key: string }>();

  for (const old of oldBackups.results) {
    await env.BUCKET.delete([old.backup_r2_key, old.inventory_r2_key]);
    await env.DB.prepare('DELETE FROM backups_manifest WHERE id = ?').bind(old.id).run();
  }

  return {
    backupR2Key,
    inventoryR2Key,
    checksumSha256: checksum,
    sizeBytes: jsonBytes.byteLength,
    rowCounts,
  };
}

/**
 * Restores a backup snapshot into an EMPTY / isolated target D1 database (Section 32, Test #33).
 * Refuses to overwrite non-empty customer order tables unless `allowEmptyTargetOnly` passes,
 * ensuring real customer data is never accidentally overwritten during restore verification!
 */
export async function restoreBackupIntoIsolatedDatabase(
  targetDb: D1Database,
  snapshot: BackupSnapshotPayload
): Promise<{ restoredTables: number; restoredRows: number }> {
  const existingOrders = await targetDb
    .prepare('SELECT COUNT(*) AS cnt FROM orders')
    .first<{ cnt: number }>();
  if (Number(existingOrders?.cnt ?? 0) > 0) {
    throw new Error(
      'Safety guard triggered: refuse to overwrite target database that already contains customer orders. Run restore into a fresh isolated D1 database.'
    );
  }

  // Clear default seeded settings before restoring snapshot rows in FK-safe order
  await targetDb.prepare('DELETE FROM settings').run();

  const orderedTables: Array<keyof BackupSnapshotPayload['tables']> = [
    'settings',
    'products',
    'product_assets',
    'orders',
    'order_items',
    'download_sessions',
    'downloads',
    'refunds',
    'audit_log',
  ];

  let restoredRows = 0;
  for (const table of orderedTables) {
    const rows = snapshot.tables[table] as Array<Record<string, unknown>>;
    if (!rows || rows.length === 0) continue;
    const cols = Object.keys(rows[0]);
    const colList = cols.join(', ');
    const placeholders = cols.map(() => '?').join(', ');
    const stmts = rows.map((r) =>
      targetDb
        .prepare(`INSERT INTO ${table} (${colList}) VALUES (${placeholders})`)
        .bind(...cols.map((c) => r[c] ?? null))
    );
    await targetDb.batch(stmts);
    restoredRows += rows.length;
  }

  return { restoredTables: orderedTables.length, restoredRows };
}

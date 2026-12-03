import { randomId, sha256Hex } from './crypto.js';
import type { D1Database, Env } from './types.js';
import { loadSettings } from './utils.js';

/**
 * Fixed-window edge rate limiter backed by D1 `rate_limits`.
 * Returns `allowed: false` once `maxHits` within `windowSeconds` is exceeded.
 */
export async function checkRateLimit(params: {
  db: D1Database;
  scope: string;
  identifier: string;
  maxHits: number;
  windowSeconds: number;
  now?: Date;
}): Promise<{ allowed: boolean; currentHits: number; retryAfterSeconds: number }> {
  const now = params.now || new Date();
  const windowMs = params.windowSeconds * 1000;
  const bucketSlot = Math.floor(now.getTime() / windowMs);
  const idHash = (await sha256Hex(`${params.scope}:${params.identifier}`)).slice(0, 24);
  const bucketKey = `${params.scope}:${bucketSlot}:${idHash}`;
  const windowStartIso = new Date(bucketSlot * windowMs).toISOString();
  const expiresIso = new Date((bucketSlot + 1) * windowMs).toISOString();

  await params.db
    .prepare(
      `INSERT INTO rate_limits (bucket_key, hit_count, window_start, expires_at)
       VALUES (?, 1, ?, ?)
       ON CONFLICT(bucket_key) DO UPDATE SET hit_count = hit_count + 1`
    )
    .bind(bucketKey, windowStartIso, expiresIso)
    .run();

  const row = await params.db
    .prepare('SELECT hit_count FROM rate_limits WHERE bucket_key = ?')
    .bind(bucketKey)
    .first<{ hit_count: number }>();

  const currentHits = Number(row?.hit_count ?? 1);
  const retryAfterSeconds = Math.max(
    1,
    Math.ceil(((bucketSlot + 1) * windowMs - now.getTime()) / 1000)
  );
  return {
    allowed: currentHits <= params.maxHits,
    currentHits,
    retryAfterSeconds,
  };
}

export type TelegramEventType =
  | 'new_order'
  | 'proof_submitted'
  | 'order_expired'
  | 'late_payment_review'
  | 'suspicious_requests'
  | 'download_cap_reached'
  | 'operational_failure'
  | 'daily_pending_digest';

export interface TelegramNotificationInput {
  eventType: TelegramEventType;
  orderId?: string;
  lines: string[];
}

/**
 * Scrubs any accidental `t=<token>` query string before dispatching to Telegram.
 * Private customer status tokens MUST NEVER appear in Telegram notifications (Section 31).
 */
export function sanitizeTelegramMessage(raw: string): string {
  return raw.replace(/([?&]t=)[A-Za-z0-9_\-]+/gi, '$1[REDACTED]');
}

/**
 * Non-blocking Telegram merchant notification dispatcher with bounded retries (max 2).
 * Never throws: any HTTP/network failure is recorded in `notification_failures` so
 * core checkout, payment confirmation, and digital fulfilment remain 100% unaffected.
 */
export async function notifyMerchantTelegram(
  env: Env,
  input: TelegramNotificationInput
): Promise<{ sent: boolean; skipped?: boolean; error?: string }> {
  const botToken = (env.TELEGRAM_BOT_TOKEN || '').trim();
  const settings = await loadSettings(env.DB);
  const chatId = (settings.telegram_chat_id || '').trim();

  if (!botToken || !chatId) {
    return { sent: false, skipped: true };
  }

  const text = sanitizeTelegramMessage(
    [`[FalconX Commerce · ${input.eventType}]`, ...input.lines].join('\n')
  );
  const fetchImpl = env.CUSTOM_FETCH || fetch;
  const endpoint = `https://api.telegram.org/bot${botToken}/sendMessage`;

  let lastError = 'Unknown Telegram error';
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const res = await fetchImpl(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          text,
          disable_web_page_preview: true,
        }),
      });
      if (res.ok) {
        return { sent: true };
      }
      const errBody = await res.text().catch(() => '');
      lastError = `HTTP ${res.status}: ${errBody.slice(0, 180)}`;
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
    }
  }

  try {
    await env.DB.prepare(
      `INSERT INTO notification_failures (id, channel, event_type, order_id, error_message, resolved, created_at)
       VALUES (?, 'telegram', ?, ?, ?, 0, ?)`
    )
      .bind(
        randomId('ntf'),
        input.eventType,
        input.orderId || null,
        lastError.slice(0, 400),
        new Date().toISOString()
      )
      .run();
  } catch {
    // Even logging failure must never disrupt customer fulfilment
  }

  return { sent: false, error: lastError };
}

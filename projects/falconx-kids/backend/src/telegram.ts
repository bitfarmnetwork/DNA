import { Env } from './env';
import { rm } from './util';

/**
 * Telegram Bot API notifications for the merchant.
 * A notification failure must NEVER break a customer-facing request —
 * every send is wrapped in try/catch and recorded in `notifications`.
 */

export type TgKind = 'new_order' | 'payment_submitted' | 'under_review' | 'expired' | 'approved' | 'issue' | 'error';

async function send(env: Env, kind: TgKind, text: string): Promise<{ ok: boolean; detail?: string }> {
  const token = env.TELEGRAM_BOT_TOKEN;
  const chatId = env.TELEGRAM_CHAT_ID;
  const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  if (!token || !chatId) {
    await record(env, id, kind, false, 'not configured');
    return { ok: false, detail: 'not configured' };
  }
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text }),
    });
    const data = (await res.json()) as { ok: boolean; description?: string };
    await record(env, id, kind, !!data.ok, data.ok ? undefined : data.description);
    return { ok: !!data.ok, detail: data.description };
  } catch (e: any) {
    await record(env, id, kind, false, String(e?.message ?? e));
    return { ok: false };
  }
}

async function record(env: Env, id: string, kind: string, ok: boolean, detail?: string) {
  try {
    await env.DB.prepare('INSERT INTO notifications (id, kind, ok, detail, created_at) VALUES (?1, ?2, ?3, ?4, ?5)')
      .bind(id, kind, ok ? 1 : 0, detail ?? null, Date.now())
      .run();
  } catch {
    /* logging must not throw */
  }
}

const ADMIN_URL = 'https://falconx-kids.bitfarm-network.workers.dev/admin'; // informational only

export function orderText(kind: TgKind, order: { id: string; customerName: string; totalSen: number; status: string; itemCount: number }): string {
  const statusLabel: Record<string, string> = {
    pending_payment: 'Menunggu Bayaran',
    payment_submitted: 'Payment Submitted',
    under_review: 'Under Review',
    paid: 'Paid',
    paid_after_expiry: 'Paid After Expiry',
    expired: 'Tamat Tempoh',
    cancelled: 'Dibatalkan',
    refunded: 'Dipulangkan',
  };
  return [
    'FALCONX KIDS',
    `Order: ${order.id}`,
    `Products: ${order.itemCount}`,
    `Total: ${rm(order.totalSen)}`,
    `Status: ${statusLabel[order.status] ?? order.status}`,
    kind === 'new_order' || kind === 'payment_submitted' ? `Pelanggan: ${order.customerName}` : '',
    '',
    `Panel: ${ADMIN_URL}/admin/orders/${order.id}`,
  ]
    .filter(Boolean)
    .join('\n');
}

export async function notifyOrder(env: Env, kind: TgKind, order: { id: string; customerName: string; totalSen: number; status: string; itemCount: number }) {
  return send(env, kind, orderText(kind, order));
}

export async function notifyExpired(env: Env, expiredIds: string[]): Promise<void> {
  if (expiredIds.length === 0) return;
  const list = expiredIds.slice(0, 10).join(', ');
  const more = expiredIds.length > 10 ? ` (+${expiredIds.length - 10} lagi)` : '';
  await send(env, 'expired', `FALCONX KIDS — PESANAN TAMAT TEMPOH\n\n${expiredIds.length} pesanan luput tanpa bayaran:\n${list}${more}`);
}

export async function notifyIssue(env: Env, orderId: string, message: string): Promise<void> {
  await send(env, 'issue', `FALCONX KIDS — LAPORAN ISU\n\nOrder: ${orderId}\nMesej pelanggan:\n${message.slice(0, 400)}`);
}

export async function notifyError(env: Env, where: string, err: string): Promise<void> {
  await send(env, 'error', `FALCONX KIDS — RALAT OPERASI\n\n${where}\n${String(err).slice(0, 400)}`);
}

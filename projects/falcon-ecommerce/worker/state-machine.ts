import { randomId } from './crypto.js';
import type { D1Database, OrderRow, OrderStatus } from './types.js';

export const PERMITTED_ORDER_TRANSITIONS: Record<OrderStatus, readonly OrderStatus[]> = {
  pending_payment: ['proof_submitted', 'needs_review', 'paid', 'cancelled', 'expired'],
  proof_submitted: ['needs_review', 'paid', 'cancelled'],
  needs_review: ['paid', 'cancelled'],
  expired: ['paid_after_expiry', 'needs_review', 'paid', 'cancelled'],
  paid_after_expiry: ['needs_review', 'paid', 'cancelled', 'refunded'],
  paid: ['refunded'],
  cancelled: ['needs_review'],
  refunded: [],
};

export function canTransitionOrder(from: OrderStatus, to: OrderStatus): boolean {
  return PERMITTED_ORDER_TRANSITIONS[from]?.includes(to) ?? false;
}

export interface ConfirmPaidInput {
  db: D1Database;
  orderId: string;
  verifiedReference: string;
  actor: string;
  accessDays: number;
  notes?: string;
  now?: Date;
}

export interface TransitionResult {
  ok: boolean;
  code:
    | 'UPDATED'
    | 'NOT_FOUND'
    | 'INVALID_TRANSITION'
    | 'CONCURRENT_MODIFICATION'
    | 'DUPLICATE_REFERENCE'
    | 'VALIDATION_ERROR';
  message: string;
  order?: OrderRow;
}

/**
 * Centralized atomic payment confirmation:
 * - Validates permitted transition (`pending_payment`, `proof_submitted`, `needs_review`, `expired`, `paid_after_expiry` -> `paid`).
 * - Enforces non-empty verified `payment_reference` and DB-level uniqueness.
 * - Uses conditional `WHERE id = ? AND status = ?` inside an atomic `db.batch([...])` with `audit_log`
 *   so concurrent merchant clicks update state at most once and audit + state never diverge.
 */
export async function confirmOrderPaid(input: ConfirmPaidInput): Promise<TransitionResult> {
  const cleanRef = (input.verifiedReference || '').trim();
  if (cleanRef.length < 3) {
    return {
      ok: false,
      code: 'VALIDATION_ERROR',
      message: 'Verified TNG transaction reference is required (minimum 3 characters).',
    };
  }

  const current = await input.db
    .prepare('SELECT * FROM orders WHERE id = ?')
    .bind(input.orderId)
    .first<OrderRow>();
  if (!current) {
    return { ok: false, code: 'NOT_FOUND', message: 'Order not found.' };
  }

  if (!canTransitionOrder(current.status, 'paid')) {
    return {
      ok: false,
      code: 'INVALID_TRANSITION',
      message: `Cannot transition order from '${current.status}' to 'paid'.`,
    };
  }

  // Pre-check duplicate reference for clean error reporting (backed up by unique DB index)
  const existingRef = await input.db
    .prepare('SELECT id FROM orders WHERE payment_reference = ? AND id <> ?')
    .bind(cleanRef, current.id)
    .first<{ id: string }>();
  if (existingRef) {
    return {
      ok: false,
      code: 'DUPLICATE_REFERENCE',
      message: `Verified payment reference '${cleanRef}' is already used on order ${existingRef.id}.`,
    };
  }

  const now = input.now || new Date();
  const nowIso = now.toISOString();
  const accessDays = Math.max(1, Math.min(3650, Math.floor(input.accessDays || 30)));
  const accessExpiresIso = new Date(now.getTime() + accessDays * 86_400_000).toISOString();
  const nextNotes = input.notes !== undefined ? input.notes : current.notes;

  const afterSnapshot = {
    status: 'paid',
    payment_reference: cleanRef,
    paid_at: nowIso,
    access_expires_at: accessExpiresIso,
    notes: nextNotes,
  };

  try {
    const [updateRes] = await input.db.batch([
      input.db
        .prepare(
          `UPDATE orders
           SET status = 'paid',
               payment_reference = ?,
               paid_at = ?,
               access_expires_at = ?,
               notes = ?,
               updated_at = ?
           WHERE id = ? AND status = ?`
        )
        .bind(cleanRef, nowIso, accessExpiresIso, nextNotes, nowIso, current.id, current.status),
      input.db
        .prepare(
          `INSERT INTO audit_log (id, at, actor, action, order_id, before, after)
           SELECT ?, ?, ?, 'order.confirm_paid', ?, ?, ?
           WHERE (SELECT changes()) = 1`
        )
        .bind(
          randomId('aud'),
          nowIso,
          input.actor,
          current.id,
          JSON.stringify({
            status: current.status,
            payment_reference: current.payment_reference,
            paid_at: current.paid_at,
          }),
          JSON.stringify(afterSnapshot)
        ),
    ]);

    if ((updateRes?.meta?.changes ?? 0) === 0) {
      return {
        ok: false,
        code: 'CONCURRENT_MODIFICATION',
        message: 'Order state changed concurrently; reload before retrying.',
      };
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (/UNIQUE constraint failed.*payment_reference/i.test(msg)) {
      return {
        ok: false,
        code: 'DUPLICATE_REFERENCE',
        message: `Verified payment reference '${cleanRef}' is already recorded on another order.`,
      };
    }
    throw err;
  }

  const updated = await input.db
    .prepare('SELECT * FROM orders WHERE id = ?')
    .bind(current.id)
    .first<OrderRow>();

  return {
    ok: true,
    code: 'UPDATED',
    message: 'Order marked paid and digital editions unlocked.',
    order: updated || undefined,
  };
}

export async function transitionOrderGeneric(params: {
  db: D1Database;
  orderId: string;
  targetStatus: OrderStatus;
  actor: string;
  actionName: string;
  notes?: string;
  customerSubmittedRef?: string | null;
  proofSubmittedAt?: string | null;
  now?: Date;
}): Promise<TransitionResult> {
  const current = await params.db
    .prepare('SELECT * FROM orders WHERE id = ?')
    .bind(params.orderId)
    .first<OrderRow>();
  if (!current) {
    return { ok: false, code: 'NOT_FOUND', message: 'Order not found.' };
  }

  if (!canTransitionOrder(current.status, params.targetStatus)) {
    return {
      ok: false,
      code: 'INVALID_TRANSITION',
      message: `Transition from '${current.status}' to '${params.targetStatus}' is not permitted.`,
    };
  }

  const nowIso = (params.now || new Date()).toISOString();
  const nextNotes = params.notes !== undefined ? params.notes : current.notes;
  const nextSubRef =
    params.customerSubmittedRef !== undefined
      ? params.customerSubmittedRef
      : current.customer_submitted_reference;
  const nextProofAt =
    params.proofSubmittedAt !== undefined ? params.proofSubmittedAt : current.proof_submitted_at;

  const [updateRes] = await params.db.batch([
    params.db
      .prepare(
        `UPDATE orders
         SET status = ?,
             notes = ?,
             customer_submitted_reference = ?,
             proof_submitted_at = ?,
             updated_at = ?
         WHERE id = ? AND status = ?`
      )
      .bind(
        params.targetStatus,
        nextNotes,
        nextSubRef,
        nextProofAt,
        nowIso,
        current.id,
        current.status
      ),
    params.db
      .prepare(
        `INSERT INTO audit_log (id, at, actor, action, order_id, before, after)
         SELECT ?, ?, ?, ?, ?, ?, ?
         WHERE (SELECT changes()) = 1`
      )
      .bind(
        randomId('aud'),
        nowIso,
        params.actor,
        params.actionName,
        current.id,
        JSON.stringify({ status: current.status, notes: current.notes }),
        JSON.stringify({
          status: params.targetStatus,
          notes: nextNotes,
          customer_submitted_reference: nextSubRef,
        })
      ),
  ]);

  if ((updateRes?.meta?.changes ?? 0) === 0) {
    return {
      ok: false,
      code: 'CONCURRENT_MODIFICATION',
      message: 'Concurrent order modification detected.',
    };
  }

  const updated = await params.db
    .prepare('SELECT * FROM orders WHERE id = ?')
    .bind(current.id)
    .first<OrderRow>();

  return {
    ok: true,
    code: 'UPDATED',
    message: `Order transitioned to ${params.targetStatus}.`,
    order: updated || undefined,
  };
}

/**
 * Records a merchant-processed TNG refund.
 * Semantics:
 * - Does NOT initiate an automated TNG transfer; records actual merchant-completed refund.
 * - Full refund (`cumulativeRefundedSen >= payable_sen`) transitions order to `refunded`,
 *   clears `access_expires_at`, and revokes active download sessions immediately.
 * - Partial refund (`cumulativeRefundedSen < payable_sen`) keeps order `paid` and preserves
 *   download access while deducting the refunded `sen` from net revenue in D1 reports.
 */
export async function recordOrderRefund(params: {
  db: D1Database;
  orderId: string;
  amountSen: number;
  reason: string;
  reference: string;
  actor: string;
  now?: Date;
}): Promise<TransitionResult & { cumulativeRefundedSen?: number; isFullRefund?: boolean }> {
  if (!Number.isInteger(params.amountSen) || params.amountSen <= 0) {
    return { ok: false, code: 'VALIDATION_ERROR', message: 'Refund amount must be a positive integer in sen.' };
  }
  const cleanReason = (params.reason || '').trim();
  const cleanRef = (params.reference || '').trim();
  if (!cleanReason || !cleanRef) {
    return { ok: false, code: 'VALIDATION_ERROR', message: 'Refund reason and reference are required.' };
  }

  const current = await params.db
    .prepare('SELECT * FROM orders WHERE id = ?')
    .bind(params.orderId)
    .first<OrderRow>();
  if (!current) {
    return { ok: false, code: 'NOT_FOUND', message: 'Order not found.' };
  }
  if (current.status !== 'paid' && current.status !== 'paid_after_expiry') {
    return {
      ok: false,
      code: 'INVALID_TRANSITION',
      message: `Refunds can only be recorded on paid or paid_after_expiry orders (current: ${current.status}).`,
    };
  }

  const priorRefundRow = await params.db
    .prepare('SELECT COALESCE(SUM(amount_sen), 0) AS total_refunded FROM refunds WHERE order_id = ?')
    .bind(current.id)
    .first<{ total_refunded: number }>();
  const priorRefunded = Number(priorRefundRow?.total_refunded ?? 0);
  const cumulative = priorRefunded + params.amountSen;
  if (cumulative > current.payable_sen) {
    return {
      ok: false,
      code: 'VALIDATION_ERROR',
      message: `Cumulative refund (${cumulative} sen) exceeds order payable amount (${current.payable_sen} sen).`,
    };
  }

  const isFullRefund = cumulative >= current.payable_sen;
  const targetStatus: OrderStatus = isFullRefund ? 'refunded' : current.status;
  const nowIso = (params.now || new Date()).toISOString();
  const refundId = randomId('ref');

  const stmts = [
    params.db
      .prepare(
        `INSERT INTO refunds (id, order_id, amount_sen, reason, reference, recorded_at, actor)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(refundId, current.id, params.amountSen, cleanReason, cleanRef, nowIso, params.actor),
    params.db
      .prepare(
        `UPDATE orders
         SET status = ?,
             access_expires_at = CASE WHEN ? = 1 THEN ? ELSE access_expires_at END,
             updated_at = ?
         WHERE id = ? AND status = ?`
      )
      .bind(
        targetStatus,
        isFullRefund ? 1 : 0,
        nowIso,
        nowIso,
        current.id,
        current.status
      ),
    params.db
      .prepare(
        `INSERT INTO audit_log (id, at, actor, action, order_id, before, after)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        randomId('aud'),
        nowIso,
        params.actor,
        isFullRefund ? 'order.refund_full' : 'order.refund_partial',
        current.id,
        JSON.stringify({ status: current.status, prior_refunded_sen: priorRefunded }),
        JSON.stringify({
          status: targetStatus,
          refund_id: refundId,
          refund_amount_sen: params.amountSen,
          cumulative_refunded_sen: cumulative,
          reference: cleanRef,
        })
      ),
  ];

  if (isFullRefund) {
    stmts.push(
      params.db
        .prepare('UPDATE download_sessions SET revoked = 1 WHERE order_id = ?')
        .bind(current.id)
    );
  }

  await params.db.batch(stmts);
  const updated = await params.db
    .prepare('SELECT * FROM orders WHERE id = ?')
    .bind(current.id)
    .first<OrderRow>();

  return {
    ok: true,
    code: 'UPDATED',
    message: isFullRefund
      ? 'Full refund recorded; order status set to refunded and digital entitlement revoked.'
      : 'Partial refund recorded; net revenue adjusted while retaining customer access.',
    order: updated || undefined,
    cumulativeRefundedSen: cumulative,
    isFullRefund,
  };
}

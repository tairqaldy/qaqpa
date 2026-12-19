// Data retention: forgets Telegram ids and payout/refund addresses once nothing needs them (privacy.md).
// Runs hourly from the scheduler. Idempotent: a second run changes nothing.
// Never touches amounts, dates, txids, receipts, quotes or events: the ledger and Esep need them.
import type { Ctx } from "./ports.ts";
import { logEvent } from "./common.ts";
import { run, tx } from "./db.ts";

export interface RetentionResult {
  passes: number;     // passes whose Telegram ids were forgotten
  deals: number;      // deals whose Telegram ids were forgotten
  addresses: number;  // deals whose payout and refund addresses (or, expired and cancelled, the payout address) were forgotten
  payouts: number;    // confirmed payout rows whose destination address was forgotten
  outbox: number;     // delivered outbox rows whose payload still held Telegram ids
}

const DAY = 86400;

// Passes with nothing left to deliver: expired, or never paid (awaiting, or a payment seen that never confirmed).
// Partial passes hold credit toward access and stay as they are. Confirmed money not applied yet keeps the pass.
// The window counts from the pass's last activity: a status change, the newest quote, the newest payment seen.
const FORGET_PASSES = `
UPDATE passes SET tg_user_id = NULL, tg_user_chat_id = NULL, join_request_pending = 0
WHERE (tg_user_id IS NOT NULL OR tg_user_chat_id IS NOT NULL OR join_request_pending != 0)
  AND (
    status = 'expired'
    OR (status IN ('awaiting', 'seen')
        AND NOT EXISTS (SELECT 1 FROM receipts r WHERE r.wallet = 'watch' AND r.pass_id = passes.id AND r.confirmations >= 1))
  )
  AND NOT EXISTS (SELECT 1 FROM receipts r WHERE r.wallet = 'watch' AND r.pass_id = passes.id AND r.applied = 0 AND r.confirmations >= 1)
  AND MAX(passes.updated_at,
          COALESCE((SELECT MAX(q.expires_at) FROM quotes q WHERE q.pass_id = passes.id), 0),
          COALESCE((SELECT MAX(r.seen_at) FROM receipts r WHERE r.wallet = 'watch' AND r.pass_id = passes.id), 0)) <= ?`;

// A deal that is over: final status, no payout row other than a confirmed one (pending, sending, sent
// or failed payouts keep the whole deal), and quiet since the cutoff (status change, payout, any payment seen).
const DEAL_OVER = `
  d.status IN ('released', 'refunded', 'cancelled', 'expired')
  AND NOT EXISTS (SELECT 1 FROM deal_payouts p WHERE p.deal_id = d.id AND p.status != 'confirmed')
  AND MAX(d.updated_at,
          COALESCE((SELECT MAX(p.confirmed_at) FROM deal_payouts p WHERE p.deal_id = d.id), 0),
          COALESCE((SELECT MAX(r.seen_at) FROM receipts r WHERE r.wallet = 'escrow' AND r.deal_id = d.id), 0)) <= ?`;

// Paid out for good: released or refunded (DEAL_OVER already requires every payout row to be confirmed), and every
// zat that reached the deal address is accounted for: no late, unconfirmed or unrefunded money that the operator
// may still have to send back to an address on the deal.
// Expired and cancelled deals never qualify: their address stays watched (receipts map to the deal by addr_index,
// which is kept), and a payment that arrives late, even months later, is refunded to buyer_refund_ua (settleDeals).
const DEAL_SETTLED = `
  d.status IN ('released', 'refunded')
  AND COALESCE((SELECT SUM(r.zat) FROM receipts r WHERE r.wallet = 'escrow' AND r.deal_id = d.id), 0) = d.funded_zat`;

const FORGET_DEAL_IDS = `
UPDATE deals AS d SET seller_tg_id = NULL, buyer_tg_id = NULL
WHERE (d.seller_tg_id IS NOT NULL OR d.buyer_tg_id IS NOT NULL) AND ${DEAL_OVER}`;

const FORGET_DEAL_ADDRESSES = `
UPDATE deals AS d SET seller_payout_ua = NULL, buyer_refund_ua = NULL
WHERE (d.seller_payout_ua IS NOT NULL OR d.buyer_refund_ua IS NOT NULL) AND ${DEAL_OVER} AND ${DEAL_SETTLED}`;

// An expired or cancelled deal never pays the seller (money that arrives late goes back to the buyer), so the
// seller's payout address is forgotten after the window; the buyer's refund address is kept for that late refund.
const FORGET_UNUSED_SELLER_ADDRESSES = `
UPDATE deals AS d SET seller_payout_ua = NULL
WHERE d.seller_payout_ua IS NOT NULL AND d.status IN ('cancelled', 'expired') AND ${DEAL_OVER}`;

// The payout row keeps amount, txid, memo and dates; only the destination is forgotten (to_ua is NOT NULL, so '').
const FORGET_PAYOUT_ADDRESSES = `
UPDATE deal_payouts SET to_ua = '', surplus_to_ua = NULL
WHERE status = 'confirmed' AND (to_ua != '' OR surplus_to_ua IS NOT NULL)
  AND deal_id IN (SELECT d.id FROM deals d WHERE ${DEAL_OVER} AND ${DEAL_SETTLED})`;

// Delivered (or given up) messages that still carry Telegram ids. Pending rows are left for the notifier.
const SCRUB_OUTBOX = `
UPDATE outbox SET payload = '{}'
WHERE sent_at IS NOT NULL AND payload != '{}'
  AND (kind = 'pass_removed' OR payload LIKE '%"tgUserId"%' OR payload LIKE '%"tgUserChatId"%')`;

/**
 * Forgets personal data that is DATA_RETENTION_DAYS past its end:
 * - Telegram ids on expired and never-paid passes (active, grace and partial passes are left alone);
 * - both Telegram ids on finished deals (released, refunded, cancelled, expired) without an unfinished payout;
 * - payout and refund addresses (deal and payout row) of released and refunded deals, once their payout is
 *   confirmed and no money on the deal is left to return;
 * - the seller's payout address on expired and cancelled deals; the buyer's refund address stays, so a late
 *   payment to the deal address can still be refunded;
 * - Telegram ids in delivered outbox payloads (no window: they are never needed after delivery).
 * Idempotent; one transaction.
 */
export function runRetention(ctx: Ctx): RetentionResult {
  const days = Math.max(0, Math.floor(ctx.cfg.DATA_RETENTION_DAYS));
  const cutoff = ctx.clock.now() - days * DAY;
  return tx(ctx.db, () => {
    const out: RetentionResult = {
      passes: run(ctx.db, FORGET_PASSES, cutoff).changes,
      deals: run(ctx.db, FORGET_DEAL_IDS, cutoff).changes,
      addresses: run(ctx.db, FORGET_DEAL_ADDRESSES, cutoff).changes + run(ctx.db, FORGET_UNUSED_SELLER_ADDRESSES, cutoff).changes,
      payouts: run(ctx.db, FORGET_PAYOUT_ADDRESSES, cutoff).changes,
      outbox: run(ctx.db, SCRUB_OUTBOX).changes,
    };
    if (out.passes + out.deals + out.addresses + out.payouts + out.outbox > 0) {
      logEvent(ctx, { type: "retention", data: { ...out, days } });
    }
    return out;
  });
}

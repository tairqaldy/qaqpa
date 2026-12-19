// Data retention: forgets Telegram ids, payout/refund addresses and free text once nothing needs them (privacy.md).
// Runs hourly from the scheduler. Idempotent: a second run changes nothing.
// Never deletes a row, and never touches amounts, dates, txids, receipts' values or quotes: the ledger and Esep need
// them. A "delivered" event loses only its note; it keeps its type and time.
import type { Ctx } from "./ports.ts";
import { logEvent } from "./common.ts";
import { all, run, tx } from "./db.ts";

export interface RetentionResult {
  passes: number;     // unpaid passes whose Telegram ids were forgotten (DATA_RETENTION_DAYS)
  partial: number;    // partly paid passes whose Telegram ids were forgotten (RETENTION_PARTIAL_DAYS)
  deals: number;      // deals whose Telegram ids were forgotten
  addresses: number;  // deals whose payout and refund addresses (or, expired and cancelled, the payout address) were forgotten
  payouts: number;    // confirmed payout rows whose destination address was forgotten
  outbox: number;     // delivered outbox rows whose payload still held Telegram ids
  memos: number;      // receipts whose payer-written memo was cleared (RETENTION_TEXT_DAYS)
  notes: number;      // "delivered" deal events whose seller-written note was cleared (RETENTION_TEXT_DAYS)
  disputes: number;   // deals whose dispute text was blanked (RETENTION_TEXT_DAYS)
}

const DAY = 86400;

// The pass's last activity: a status change, the newest quote, the newest payment seen.
const PASS_ACTIVITY = `MAX(passes.updated_at,
          COALESCE((SELECT MAX(q.expires_at) FROM quotes q WHERE q.pass_id = passes.id), 0),
          COALESCE((SELECT MAX(r.seen_at) FROM receipts r WHERE r.wallet = 'watch' AND r.pass_id = passes.id), 0))`;
// Confirmed money that is not applied yet keeps the pass as it is (it may open access in the next settle).
const PASS_NOTHING_PENDING = `NOT EXISTS (SELECT 1 FROM receipts r WHERE r.wallet = 'watch' AND r.pass_id = passes.id AND r.applied = 0 AND r.confirmations >= 1)`;
const PASS_PAID_SOMETHING = `EXISTS (SELECT 1 FROM receipts r WHERE r.wallet = 'watch' AND r.pass_id = passes.id AND r.confirmations >= 1)`;
const PASS_HAS_IDS = `(tg_user_id IS NOT NULL OR tg_user_chat_id IS NOT NULL OR join_request_pending != 0)`;

// Passes with nothing left to deliver: expired, or never paid (awaiting, or a payment seen that never confirmed).
const FORGET_PASSES = `
UPDATE passes SET tg_user_id = NULL, tg_user_chat_id = NULL, join_request_pending = 0
WHERE ${PASS_HAS_IDS}
  AND (status = 'expired' OR (status IN ('awaiting', 'seen') AND NOT ${PASS_PAID_SOMETHING}))
  AND ${PASS_NOTHING_PENDING}
  AND ${PASS_ACTIVITY} <= ?`;

// G20: passes paid in part that went quiet: every partial pass (also one whose payment was later reorged out, which
// stays partial with no confirmed receipt), and awaiting/seen passes with a confirmed payment worth less than a tiyn of
// credit. The credit, the token and the pass link stay: paying the rest through the link still activates the pass, and
// then the pass page's Telegram button (/start <token>, bindTelegram) links an account again. The bot no longer finds
// the pass by Telegram id, so a new join request starts a new pass at full price.
// A join request that reuses the pass must bump passes.updated_at (handleJoinRequest), or it would not count as activity.
const FORGET_PARTIAL_PASSES = `
UPDATE passes SET tg_user_id = NULL, tg_user_chat_id = NULL, join_request_pending = 0
WHERE ${PASS_HAS_IDS}
  AND (status = 'partial' OR (status IN ('awaiting', 'seen') AND ${PASS_PAID_SOMETHING}))
  AND ${PASS_NOTHING_PENDING}
  AND ${PASS_ACTIVITY} <= ?`;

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

// ---------------------------------------------------------------- free text (G20), RETENTION_TEXT_DAYS
// Memos are written by the payer. Nothing reads them: payments are matched by address, and the ledger, the CSV export,
// the dashboard and the AI payload leave them out. The receipt keeps txid, amount, confirmations, dates and rates.

// A pass's payments, once the pass gives no access (expired, unpaid or part paid), has no confirmed money waiting and
// has been quiet for the window. Active and grace passes, lifetime ones included, keep them.
const CLEAR_PASS_MEMOS = `
UPDATE receipts SET memo = NULL
WHERE wallet = 'watch' AND memo IS NOT NULL AND pass_id IN (
  SELECT passes.id FROM passes
  WHERE passes.status NOT IN ('active', 'grace') AND ${PASS_NOTHING_PENDING} AND ${PASS_ACTIVITY} <= ?)`;

// Other income on the watch wallet (no pass): once the payment is valued (applied) or never confirmed, a window after
// it was seen. A confirmed payment still waiting for its rates keeps its memo until it is applied.
const CLEAR_OTHER_INCOME_MEMOS = `
UPDATE receipts SET memo = NULL
WHERE wallet = 'watch' AND pass_id IS NULL AND memo IS NOT NULL AND seen_at <= ?
  AND NOT (applied = 0 AND confirmations >= 1)`;

// A deal's deposits, once the deal is over (DEAL_OVER on the text window).
const CLEAR_DEAL_MEMOS = `
UPDATE receipts SET memo = NULL
WHERE wallet = 'escrow' AND memo IS NOT NULL AND deal_id IN (SELECT d.id FROM deals d WHERE ${DEAL_OVER})`;

// Escrow payments that match no deal (receipts map to a deal only when they are recorded): a window after they were
// seen. The escrow zecd keeps every note with its memo, so the operator can still read it there to send money back.
const CLEAR_STRAY_ESCROW_MEMOS = `
UPDATE receipts SET memo = NULL
WHERE wallet = 'escrow' AND deal_id IS NULL AND memo IS NOT NULL AND seen_at <= ?`;

// The seller's note on "delivered" (markDelivered, up to 200 characters). The event keeps its type and time, so the
// deal's timeline still shows when it was delivered. Notes the code writes itself (other event types) stay.
const NOTE = `CASE WHEN json_valid(events.data) THEN json_extract(events.data, '$.note') END`;
const CLEAR_DELIVERY_NOTES = `
UPDATE events SET data = CASE WHEN json_remove(data, '$.note') = '{}' THEN NULL ELSE json_remove(data, '$.note') END
WHERE type = 'delivered' AND data IS NOT NULL AND ${NOTE} IS NOT NULL
  AND deal_id IN (SELECT d.id FROM deals d WHERE ${DEAL_OVER})`;

// Dispute text: deals.dispute_json holds { buyer: "<text>", at } (openDispute) or { system: "<reason>", at } (toDisputed).
const DISPUTE_KEEP = new Set(["at", "system"]); // the date, and the reason the code wrote itself

/**
 * The dispute record without the people's words: every string except `at` and `system` becomes "" (the key stays, so
 * the record still says which side opened it), nested values go. undefined: nothing to change. null: the stored value is
 * not a JSON object, so all of it goes.
 */
export function blankDispute(json: string): string | null | undefined {
  let o: unknown;
  try { o = JSON.parse(json); } catch { return null; }
  if (o === null || typeof o !== "object" || Array.isArray(o)) return null;
  const out: Record<string, unknown> = {};
  let changed = false;
  for (const [k, v] of Object.entries(o as Record<string, unknown>)) {
    if (DISPUTE_KEEP.has(k) && (v === null || typeof v !== "object")) { out[k] = v; continue; }
    if (typeof v === "string") { out[k] = ""; if (v !== "") changed = true; continue; }
    if (v !== null && typeof v === "object") { changed = true; continue; }
    out[k] = v; // numbers, booleans, null
  }
  return changed ? JSON.stringify(out) : undefined;
}

function clearDisputes(ctx: Ctx, cutoff: number): number {
  const rows = all<{ id: number; dispute_json: string }>(ctx.db,
    `SELECT d.id, d.dispute_json FROM deals d WHERE d.dispute_json IS NOT NULL AND ${DEAL_OVER}`, cutoff);
  let n = 0;
  for (const r of rows) {
    const next = blankDispute(r.dispute_json);
    if (next === undefined) continue;
    n += run(ctx.db, "UPDATE deals SET dispute_json = ? WHERE id = ?", next, r.id).changes; // updated_at stays: it dates the deal's end
  }
  return n;
}

/** Whole days from config.ts (0 or more); a config without the key falls back to the default. */
function days(v: number | undefined, fallback: number): number {
  return Math.max(0, Math.floor(v ?? fallback));
}

/**
 * Forgets personal data:
 * DATA_RETENTION_DAYS (30) after the end
 * - Telegram ids on expired and never-paid passes (active and grace passes are left alone);
 * - both Telegram ids on finished deals (released, refunded, cancelled, expired) without an unfinished payout;
 * - payout and refund addresses (deal and payout row) of released and refunded deals, once their payout is
 *   confirmed and no money on the deal is left to return;
 * - the seller's payout address on expired and cancelled deals; the buyer's refund address stays, so a late
 *   payment to the deal address can still be refunded;
 * RETENTION_PARTIAL_DAYS (30) after the last activity
 * - Telegram ids on partly paid passes (credit, token and link stay);
 * RETENTION_TEXT_DAYS (30) after a pass or deal is closed (a payment to no pass or deal: after it was seen)
 * - payment memos, the seller's delivery note and the dispute text; amounts, dates and txids stay for the books
 *   (only Qaqpa's copy: zecd keeps each note with its memo);
 * and with no window
 * - Telegram ids in delivered outbox payloads (they are never needed after delivery).
 * Idempotent; one transaction.
 */
export function runRetention(ctx: Ctx): RetentionResult {
  // RETENTION_PARTIAL_DAYS and RETENTION_TEXT_DAYS come from the environment through config.ts, like DATA_RETENTION_DAYS.
  // Optional here so a config without them (older config.ts, hand-made test config) falls back to 30 days.
  const cfg = ctx.cfg as Ctx["cfg"] & { RETENTION_PARTIAL_DAYS?: number; RETENTION_TEXT_DAYS?: number };
  const now = ctx.clock.now();
  const dataDays = days(cfg.DATA_RETENTION_DAYS, 30);
  const partialDays = days(cfg.RETENTION_PARTIAL_DAYS, 30);
  const textDays = days(cfg.RETENTION_TEXT_DAYS, 30);
  const cutoff = now - dataDays * DAY;
  const partialCutoff = now - partialDays * DAY;
  const textCutoff = now - textDays * DAY;
  return tx(ctx.db, () => {
    const out: RetentionResult = {
      passes: run(ctx.db, FORGET_PASSES, cutoff).changes,
      partial: run(ctx.db, FORGET_PARTIAL_PASSES, partialCutoff).changes,
      deals: run(ctx.db, FORGET_DEAL_IDS, cutoff).changes,
      addresses: run(ctx.db, FORGET_DEAL_ADDRESSES, cutoff).changes + run(ctx.db, FORGET_UNUSED_SELLER_ADDRESSES, cutoff).changes,
      payouts: run(ctx.db, FORGET_PAYOUT_ADDRESSES, cutoff).changes,
      outbox: run(ctx.db, SCRUB_OUTBOX).changes,
      memos: run(ctx.db, CLEAR_PASS_MEMOS, textCutoff).changes
        + run(ctx.db, CLEAR_OTHER_INCOME_MEMOS, textCutoff).changes
        + run(ctx.db, CLEAR_DEAL_MEMOS, textCutoff).changes
        + run(ctx.db, CLEAR_STRAY_ESCROW_MEMOS, textCutoff).changes,
      notes: run(ctx.db, CLEAR_DELIVERY_NOTES, textCutoff).changes,
      disputes: clearDisputes(ctx, textCutoff),
    };
    if (Object.values(out).some((n) => n > 0)) {
      logEvent(ctx, { type: "retention", data: { ...out, days: dataDays, partialDays, textDays } });
    }
    return out;
  });
}

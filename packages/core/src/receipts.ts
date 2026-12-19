// Receipts: polling zecd and storing what arrived. Spec: architecture.md §7.3, §8.1.
import { randomBytes } from "node:crypto";
import type { Ctx, ZecdClient } from "./ports.ts";
import { all, kvGet, kvSet, one, run, tx } from "./db.ts";

export type Wallet = "watch" | "escrow";

function client(ctx: Ctx, wallet: Wallet): ZecdClient | null {
  return wallet === "watch" ? ctx.watch : ctx.escrow;
}

/** Which pass (watch) or deal (escrow) owns an address index. */
function owner(ctx: Ctx, wallet: Wallet, addrIndex: number | null): { passId: number | null; dealId: number | null } {
  if (addrIndex === null) return { passId: null, dealId: null };
  if (wallet === "watch") {
    const p = one<{ id: number }>(ctx.db, "SELECT id FROM passes WHERE addr_index = ?", addrIndex);
    return { passId: p?.id ?? null, dealId: null };
  }
  const d = one<{ id: number }>(ctx.db, "SELECT id FROM deals WHERE addr_index = ?", addrIndex);
  return { passId: null, dealId: d?.id ?? null };
}

/**
 * One poll: listsinceblock(cursor, 3) on the wallet; upsert receive entries by (wallet, txid, vout);
 * update confirmations; drop confirmations −1 rows that were never applied; map addr_index to
 * pass_id (watch) or deal_id (escrow); store the cursor in kv "cursor:<wallet>". Idempotent.
 */
export async function pollWallet(ctx: Ctx, wallet: Wallet): Promise<{ upserted: number }> {
  const z = client(ctx, wallet);
  if (!z) return { upserted: 0 };
  const key = `cursor:${wallet}`;
  const { receipts, lastblock } = await z.listSinceBlock(kvGet(ctx.db, key), LIST_TARGET_CONFS);
  const now = ctx.clock.now();
  let upserted = 0;
  tx(ctx.db, () => {
    for (const r of receipts) {
      const existing = one<{ confirmations: number; applied: number; pass_id: number | null; deal_id: number | null }>(ctx.db,
        "SELECT confirmations, applied, pass_id, deal_id FROM receipts WHERE wallet = ? AND txid = ? AND vout = ?", wallet, r.txid, r.vout);
      if (r.confirmations < 0) {
        if (existing && !existing.applied) {
          run(ctx.db, "DELETE FROM receipts WHERE wallet = ? AND txid = ? AND vout = ?", wallet, r.txid, r.vout);
          run(ctx.db, "INSERT INTO events(ts, type, pass_id, deal_id, data) VALUES (?, 'receipt.dropped', ?, ?, ?)",
            now, existing.pass_id, existing.deal_id, JSON.stringify({ wallet }));
        } else if (existing && existing.confirmations >= 0) {
          // Already applied, then reorged out: keep the row for the record, but -1 drops it from every
          // "confirmations >= 1" sum (deal funding, ledger). Access already granted stays; the operator sees the event.
          run(ctx.db, "UPDATE receipts SET confirmations = -1 WHERE wallet = ? AND txid = ? AND vout = ?", wallet, r.txid, r.vout);
          run(ctx.db, "INSERT INTO events(ts, type, pass_id, deal_id, data) VALUES (?, 'receipt.reorged', ?, ?, ?)",
            now, existing.pass_id, existing.deal_id, JSON.stringify({ wallet }));
        }
        continue;
      }
      if (existing) {
        if (existing.confirmations !== r.confirmations) {
          run(ctx.db,
            "UPDATE receipts SET confirmations = ?, block_height = COALESCE(?, block_height), mined_at = CASE WHEN ? >= 1 AND mined_at IS NULL THEN ? ELSE mined_at END WHERE wallet = ? AND txid = ? AND vout = ?",
            r.confirmations, r.blockHeight, r.confirmations, now, wallet, r.txid, r.vout);
          // A new count from listsinceblock (mined again after a reorg): refresh it again if it was marked stuck.
          run(ctx.db, "DELETE FROM kv WHERE key = ?", stuckKey(wallet, r.txid, r.vout));
          upserted++;
        }
        continue;
      }
      const o = owner(ctx, wallet, r.addrIndex);
      run(ctx.db,
        "INSERT INTO receipts(wallet, txid, vout, addr_index, pass_id, deal_id, zat, confirmations, block_height, seen_at, mined_at, memo) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
        wallet, r.txid, r.vout, r.addrIndex, o.passId, o.dealId, r.zat, r.confirmations, r.blockHeight, now, r.confirmations >= 1 ? now : null, r.memo);
      upserted++;
    }
    kvSet(ctx.db, key, lastblock);
  });
  upserted += await refreshDeepConfirmations(ctx, wallet, z, receipts);
  return { upserted };
}

/** listsinceblock returns a transaction until it has this many confirmations; then the cursor is past it. */
const LIST_TARGET_CONFS = 3;

/** At most this many gettransaction calls per poll for rows not marked stuck. */
const REFRESH_LIMIT = 20;
/** A stuck row is asked again once its mark is this old, at most STUCK_RETRY_LIMIT of them per poll (on top of REFRESH_LIMIT). */
const STUCK_RETRY_SEC = 3600;
const STUCK_RETRY_LIMIT = 2;
/** kv marker of a receipt whose count stopped rising; value: unix time of the last answer of 0 or less. */
const stuckKey = (wallet: Wallet, txid: string, vout: number) => `deepconf:stuck:${wallet}:${txid}:${vout}`;

/**
 * After LIST_TARGET_CONFS a receipt no longer comes back from listsinceblock, so its count would freeze.
 * Escrow payouts wait for ESCROW_SPEND_CONFS (10), so those receipts are counted on with gettransaction.
 * Seen on the live testnet on 19 Dec 2026: a Kepil deposit stayed at 4 confirmations and its payout never left.
 * Rows are chosen by need, oldest first: receipts of funded deals whose payout has not left yet, so newer rows
 * (a dust burst to a deal address) cannot push an older deposit out. A row that gettransaction reports at 0, -1
 * or not at all (dropped, conflicted, a wallet rescan, a deep reorg) is marked and logged once, then asked again
 * only after STUCK_RETRY_SEC; an answer above 0 clears the mark. Only raises a count; reorgs are still handled
 * by listsinceblock above.
 */
async function refreshDeepConfirmations(ctx: Ctx, wallet: Wallet, z: ZecdClient, batch: { txid: string; vout: number }[]): Promise<number> {
  const need = wallet === "escrow" ? ctx.cfg.ESCROW_SPEND_CONFS : LIST_TARGET_CONFS;
  if (need <= LIST_TARGET_CONFS) return 0;
  const now = ctx.clock.now();
  const inBatch = new Set(batch.map((r) => `${r.txid}:${r.vout}`));
  type Row = { txid: string; vout: number; confirmations: number; deal_id: number; stuck: number };
  const needed = `FROM receipts r
       JOIN deals d ON d.id = r.deal_id
       LEFT JOIN deal_payouts o ON o.deal_id = d.id
       LEFT JOIN kv k ON k.key = 'deepconf:stuck:' || r.wallet || ':' || r.txid || ':' || r.vout
      WHERE r.wallet = ? AND r.simulated = 0 AND r.confirmations >= 1 AND r.confirmations < ?
        AND d.funded_zat > 0 AND d.status NOT IN ('offered', 'awaiting_payment', 'cancelled', 'expired', 'released', 'refunded')
        AND (o.status IS NULL OR o.status IN ('pending', 'sending'))`;
  const fresh = all<Row>(ctx.db,
    `SELECT r.txid, r.vout, r.confirmations, r.deal_id, 0 AS stuck ${needed} AND k.key IS NULL
      ORDER BY r.seen_at, r.txid, r.vout LIMIT ?`,
    wallet, need, REFRESH_LIMIT);
  // Longest-waiting marks first. A mark from an earlier build ("0", "-1", "null") reads as time 0: due at once.
  const retry = all<Row>(ctx.db,
    `SELECT r.txid, r.vout, r.confirmations, r.deal_id, 1 AS stuck ${needed} AND k.key IS NOT NULL AND CAST(k.value AS INTEGER) <= ?
      ORDER BY CAST(k.value AS INTEGER), r.seen_at, r.txid, r.vout LIMIT ?`,
    wallet, need, now - STUCK_RETRY_SEC, STUCK_RETRY_LIMIT);
  let changed = 0;
  for (const r of [...fresh, ...retry]) {
    if (inBatch.has(`${r.txid}:${r.vout}`)) continue;
    const c = await z.txConfirmations(r.txid);
    if (c === null || c <= 0) {
      kvSet(ctx.db, stuckKey(wallet, r.txid, r.vout), String(now));
      if (r.stuck) continue; // logged when first marked
      run(ctx.db, "INSERT INTO events(ts, type, deal_id, data) VALUES (?, 'receipt.stuck', ?, ?)",
        now, r.deal_id, JSON.stringify({ wallet, confirmations: r.confirmations, gettransaction: c }));
      ctx.log.warn("escrow receipt stopped confirming; asked again hourly, check the deal", { dealId: r.deal_id, confirmations: r.confirmations, gettransaction: c });
      continue;
    }
    if (r.stuck) {
      run(ctx.db, "DELETE FROM kv WHERE key = ?", stuckKey(wallet, r.txid, r.vout));
      ctx.log.info("escrow receipt confirming again", { dealId: r.deal_id, confirmations: c });
    }
    if (c <= r.confirmations) continue;
    run(ctx.db, "UPDATE receipts SET confirmations = ? WHERE wallet = ? AND txid = ? AND vout = ? AND confirmations = ?", c, wallet, r.txid, r.vout, r.confirmations);
    changed++;
  }
  return changed;
}

/** DEMO_MODE: insert a simulated receipt (confirmations 0, txid "sim-…", simulated = 1). */
export function insertSimulatedReceipt(ctx: Ctx, p: { wallet: Wallet; addrIndex: number; zat: number; memo?: string | null }): { txid: string } {
  const txid = `sim-${randomBytes(16).toString("hex")}`;
  const o = owner(ctx, p.wallet, p.addrIndex);
  run(ctx.db,
    "INSERT INTO receipts(wallet, txid, vout, addr_index, pass_id, deal_id, zat, confirmations, seen_at, memo, simulated) VALUES (?,?,0,?,?,?,?,0,?,?,1)",
    p.wallet, txid, p.addrIndex, o.passId, o.dealId, p.zat, ctx.clock.now(), p.memo ?? null);
  return { txid };
}

/** DEMO_MODE: simulated receipts gain one confirmation every `everySec` seconds of age, up to 3. */
export function bumpSimulatedConfirmations(ctx: Ctx, everySec = 5): void {
  const now = ctx.clock.now();
  const rows = all<{ wallet: string; txid: string; vout: number; seen_at: number; confirmations: number }>(ctx.db,
    "SELECT wallet, txid, vout, seen_at, confirmations FROM receipts WHERE simulated = 1 AND confirmations < 3");
  for (const r of rows) {
    const want = Math.min(3, Math.floor((now - r.seen_at) / everySec));
    if (want > r.confirmations) {
      run(ctx.db, "UPDATE receipts SET confirmations = ?, mined_at = COALESCE(mined_at, ?) WHERE wallet = ? AND txid = ? AND vout = ?",
        want, now, r.wallet, r.txid, r.vout);
    }
  }
}

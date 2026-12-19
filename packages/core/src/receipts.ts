// Receipts: polling zecd and storing what arrived. Spec: architecture.md §7.3, §8.1.
import { randomBytes } from "node:crypto";
import type { Ctx, ZecdClient } from "./ports.ts";
import { all, dbCreatedAt, kvGet, kvSet, one, recordAddressFloor, run, tx } from "./db.ts";
import { enqueue } from "./common.ts";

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
 * mined_at is the block time when zecd gives it (listsinceblock `blocktime`), else the time of the poll that saw it mined.
 *
 * With no cursor yet the poll reads the wallet's whole history (the first poll of a new or reset database). There:
 * - A mined receipt with no owner here, mined before this database existed (kv "created_at"), is stored with
 *   historical = 1 and applied = 1. When it was mined: its block time, or without one an estimate from its
 *   confirmations at the target spacing of BLOCK_SPACING_SEC. It is kept for the record without its memo (the old
 *   database's payer's text, which nothing here reads), settlePasses never values it at today's rate, and the ledger,
 *   CSV and Esep leave it out: it was income of the database that handed out that address, and its books already hold
 *   it. A payment still in the mempool then, or mined after this database began, is new money and stays ordinary.
 * - recordAddressFloor (db.ts) learns whether the wallet has any history, so a new database on a used wallet starts
 *   above everything that wallet shows; addresses an old database handed out that nobody paid leave no trace.
 */
export async function pollWallet(ctx: Ctx, wallet: Wallet): Promise<{ upserted: number }> {
  const z = client(ctx, wallet);
  if (!z) return { upserted: 0 };
  const key = `cursor:${wallet}`;
  const cursor = kvGet(ctx.db, key);
  const { receipts, lastblock } = await z.listSinceBlock(cursor, LIST_TARGET_CONFS);
  const full = cursor === null;
  const hasHistory = full && (receipts.length > 0 || await hasSentNotes(ctx, wallet, z));
  const createdAt = dbCreatedAt(ctx.db);
  const now = ctx.clock.now();
  let upserted = 0;
  let historical = 0;
  tx(ctx.db, () => {
    for (const r of receipts) {
      const existing = one<{ confirmations: number; applied: number; pass_id: number | null; deal_id: number | null; pool: string | null }>(ctx.db,
        "SELECT confirmations, applied, pass_id, deal_id, pool FROM receipts WHERE wallet = ? AND txid = ? AND vout = ?", wallet, r.txid, r.vout);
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
      const blockTime = validBlockTime(r.blockTime);
      const pool = validPool(r.pool);
      if (existing) {
        if (existing.pool === null && pool !== null) run(ctx.db, "UPDATE receipts SET pool = ? WHERE wallet = ? AND txid = ? AND vout = ?", pool, wallet, r.txid, r.vout);
        if (existing.confirmations !== r.confirmations) {
          run(ctx.db,
            "UPDATE receipts SET confirmations = ?, block_height = COALESCE(?, block_height), mined_at = CASE WHEN ? >= 1 THEN COALESCE(?, mined_at, ?) ELSE mined_at END WHERE wallet = ? AND txid = ? AND vout = ?",
            r.confirmations, r.blockHeight, r.confirmations, blockTime, now, wallet, r.txid, r.vout);
          // A new count from listsinceblock (mined again after a reorg): refresh it again if it was marked stuck.
          run(ctx.db, "DELETE FROM kv WHERE key = ?", stuckKey(wallet, r.txid, r.vout));
          upserted++;
        }
        continue;
      }
      const o = owner(ctx, wallet, r.addrIndex);
      // Estimated from the count when zecd gives no block time: the latest block is taken as mined now.
      const minedAt = blockTime ?? now - (r.confirmations - 1) * BLOCK_SPACING_SEC;
      const old = full && o.passId === null && o.dealId === null && r.confirmations >= 1 && minedAt < createdAt ? 1 : 0;
      run(ctx.db,
        "INSERT INTO receipts(wallet, txid, vout, addr_index, pass_id, deal_id, zat, confirmations, block_height, seen_at, mined_at, memo, applied, historical, pool) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
        wallet, r.txid, r.vout, r.addrIndex, o.passId, o.dealId, r.zat, r.confirmations, r.blockHeight, now, r.confirmations >= 1 ? blockTime ?? now : null, old ? null : r.memo, old, old, pool);
      historical += old;
      upserted++;
    }
    if (full) {
      const floor = recordAddressFloor(ctx.db, wallet, ctx.cfg.ADDRESS_INDEX_OFFSET, hasHistory);
      if (floor !== null) ctx.log.info("wallet has history from another database: new address indexes start above the floor", { wallet, floor });
    }
    kvSet(ctx.db, key, lastblock);
    if (full) kvSet(ctx.db, poolBackfillKey(wallet), "done"); // the whole history was just listed, with its pools
  });
  if (historical > 0) ctx.log.info("first full-history poll: payments from before this database kept as historical, not income", { wallet, count: historical });
  upserted += await refreshDeepConfirmations(ctx, wallet, z, receipts);
  await backfillPools(ctx, wallet, z);
  await checkTransparentInputs(ctx, wallet, z);
  return { upserted };
}

/** A pool name as zecd writes it ("ironwood", "orchard", "sapling", "transparent"), or null. */
function validPool(p: string | null | undefined): string | null {
  return typeof p === "string" && /^[a-z0-9_-]{1,24}$/.test(p) ? p : null;
}

const poolBackfillKey = (wallet: Wallet) => `pool_backfill:${wallet}`;

/**
 * Once per wallet: rows stored before the `pool` column, or past the cursor before zecd listed a pool, get it from one
 * full-history listing. Skipped when there is nothing to fill. A failed listing is tried again at the next poll.
 */
async function backfillPools(ctx: Ctx, wallet: Wallet, z: ZecdClient): Promise<void> {
  if (kvGet(ctx.db, poolBackfillKey(wallet)) !== null) return;
  const todo = one<{ n: number }>(ctx.db, "SELECT COUNT(*) AS n FROM receipts WHERE wallet = ? AND pool IS NULL AND simulated = 0", wallet)?.n ?? 0;
  if (todo > 0) {
    let listed: Awaited<ReturnType<ZecdClient["listSinceBlock"]>>;
    try {
      listed = await z.listSinceBlock(null, 1);
    } catch (e) {
      ctx.log.warn("pool backfill: could not list the wallet; trying again at the next poll", { wallet, error: e instanceof Error ? e.message : String(e) });
      return;
    }
    tx(ctx.db, () => {
      for (const r of listed.receipts) {
        const pool = validPool(r.pool);
        if (pool) run(ctx.db, "UPDATE receipts SET pool = ? WHERE wallet = ? AND txid = ? AND vout = ? AND pool IS NULL", pool, wallet, r.txid, r.vout);
      }
    });
  }
  kvSet(ctx.db, poolBackfillKey(wallet), "done");
}

/** At most this many getrawtransaction calls per poll; the newest unchecked receipts first. */
const TRANSPARENT_CHECK_LIMIT = 10;
/** Only a receipt first seen this recently raises the payer's warning event; older ones (rows stored before the
 * check existed) get their mark in the ledger without a message months later. */
const TRANSPARENT_WARN_SEC = 7 * 86400;

/**
 * G24: whether a receipt was paid from a transparent address. A transaction with transparent inputs shows the
 * paying address and the amount it moved to anyone reading the chain, even though our side is shielded. Asks zecd's
 * getrawtransaction for each mined receipt (mempool ones wait until mined; simulated and historical ones are skipped)
 * and stores the count in `transparent_in` (-1 when zecd says it cannot tell: unknown transaction, method missing).
 * A receipt with inputs, first seen within TRANSPARENT_WARN_SEC, gets a `receipt.transparent` event (pass or deal id
 * only), so the bot and the pass page can warn the payer. zecd answers from its stored copy of the transaction, else
 * asks its chain backend for that txid, as it already does to read the memo. A zecd that does not answer, or a passing
 * upstream failure, leaves the rows unchecked for the next poll.
 */
async function checkTransparentInputs(ctx: Ctx, wallet: Wallet, z: ZecdClient): Promise<void> {
  if (!z.transparentInputs) return;
  const rows = all<{ txid: string; vout: number; pass_id: number | null; deal_id: number | null; seen_at: number }>(ctx.db,
    `SELECT txid, vout, pass_id, deal_id, seen_at FROM receipts
      WHERE wallet = ? AND transparent_in IS NULL AND simulated = 0 AND historical = 0 AND confirmations >= 1
      ORDER BY seen_at DESC, txid, vout LIMIT ?`, wallet, TRANSPARENT_CHECK_LIMIT);
  const warnSince = ctx.clock.now() - TRANSPARENT_WARN_SEC;
  const known = new Map<string, number>(); // one call per transaction, whatever its number of outputs to us
  for (const r of rows) {
    let n = known.get(r.txid);
    if (n === undefined) {
      try {
        const got = await z.transparentInputs(r.txid);
        n = got === null || !Number.isInteger(got) || got < 0 ? -1 : got;
      } catch (e) {
        ctx.log.warn("transparent-input check skipped; trying again at the next poll", { wallet, error: e instanceof Error ? e.message : String(e) });
        return;
      }
      known.set(r.txid, n);
    }
    const changed = run(ctx.db, "UPDATE receipts SET transparent_in = ? WHERE wallet = ? AND txid = ? AND vout = ? AND transparent_in IS NULL",
      n, wallet, r.txid, r.vout).changes;
    if (changed && n > 0 && r.seen_at >= warnSince) {
      run(ctx.db, "INSERT INTO events(ts, type, pass_id, deal_id, data) VALUES (?, 'receipt.transparent', ?, ?, ?)",
        ctx.clock.now(), r.pass_id, r.deal_id, JSON.stringify({ wallet, inputs: n }));
      ctx.log.warn("a payment came from a transparent address: its sender and amount are public on the chain", { wallet, passId: r.pass_id, dealId: r.deal_id });
      // The payer hears it once per pass, in the bot, so the next payment can come from a shielded balance.
      if (wallet === "watch" && r.pass_id !== null && !kvGet(ctx.db, `warned:transparent:${r.pass_id}`)) {
        kvSet(ctx.db, `warned:transparent:${r.pass_id}`, String(ctx.clock.now()));
        enqueue(ctx, { kind: "pass_transparent", passId: r.pass_id });
      }
    }
  }
}

/**
 * How many of a pass's (watch) or deal's (escrow) receipts were paid from a transparent address. For the payer's
 * warning in the bot and on the pass and deal pages.
 */
export function transparentFundedCount(ctx: Ctx, owner: { passId: number } | { dealId: number }): number {
  const [col, wallet, id] = "passId" in owner ? ["pass_id", "watch", owner.passId] : ["deal_id", "escrow", owner.dealId];
  return one<{ n: number }>(ctx.db, `SELECT COUNT(*) AS n FROM receipts WHERE wallet = ? AND ${col} = ? AND transparent_in > 0`, wallet, id)?.n ?? 0;
}

/** Zcash's target block spacing since Blossom, mainnet and testnet: 75 seconds. */
const BLOCK_SPACING_SEC = 75;

/** Block time in Unix seconds, or null when zecd leaves it out or it is not a plausible time (2001 to 2286). */
function validBlockTime(t: number | null | undefined): number | null {
  return typeof t === "number" && Number.isInteger(t) && t > 1_000_000_000 && t < 10_000_000_000 ? t : null;
}

/** Any outgoing note in the wallet's history. Unknown (zecd failed) counts as yes: a gap in the indexes costs nothing. */
async function hasSentNotes(ctx: Ctx, wallet: Wallet, z: ZecdClient): Promise<boolean> {
  try {
    return (await z.sentNotes()).length > 0;
  } catch (e) {
    ctx.log.warn("first poll: could not list sent notes; treating the wallet as used", { wallet, error: e instanceof Error ? e.message : String(e) });
    return true;
  }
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

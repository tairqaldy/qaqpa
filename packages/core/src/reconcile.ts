// Reconcile (G11b): the ledger's income for a period against what the creator's watch-only wallet received.
// The same rule as scripts/verify.ts --month, run by the server so the Esep page can show it. Spec: docs/verify.md §5.
import type { Ctx } from "./ports.ts";
import { AppError } from "./common.ts";
import { incomeItems } from "./ledger.ts";
import { all } from "./db.ts";
import { almatyDate, iso } from "./money.ts";

/** GET /api/admin/reconcile?month=YYYY-MM (or ?from=&to=), Bearer ADMIN_TOKEN. Zatoshi amounts as strings, like the other DTOs. */
export interface ReconcileDTO {
  /** "YYYY-MM" when a month was asked, else null (a range). */
  month: string | null;
  from: string;
  to: string;
  /** Received outputs in the wallet with ≥ 1 confirmation and a block time in the period (Almaty), payments from
   * before this database left out. null when zecd could not be read. */
  walletZat: string | null;
  /** The ledger's income from the watch-only wallet in the period: passes and other income, what Esep's report counts
   * apart from Kepil fees (those stay in the escrow wallet and have no transaction of their own). */
  ledgerZat: string;
  /** true: the same outputs and the same total on both sides; false: they differ; null: unknown or not settled yet (see `reason`). */
  match: boolean | null;
  /** walletZat − ledgerZat; null when walletZat is null. */
  diff: string | null;
  checkedAt: string;
  /** In the wallet for the period, not in the ledger. */
  missing: string[];
  /** In the ledger for the period, not in the wallet. */
  extra: string[];
  /** The part of `missing` the server holds but has not valued yet: the ledger adds them once the day's rate is in. */
  waitingForRate: string[];
  /** The part of `missing` the server has not stored yet, mined in the last PENDING_POLL_CONFS blocks: the next wallet poll adds them. */
  waitingForPoll: string[];
  walletOutputs: number;
  ledgerOutputs: number;
  /** Why `match` is null: zecd did not answer; the period holds simulated demo payments that no wallet has; or the
   * only difference is new payments on their way into the ledger (`waitingForRate`, `waitingForPoll`). */
  reason: "zecd_unreachable" | "simulated" | "pending" | null;
}

export type ReconcileQuery = { month: string } | { from: string; to: string };

/** A real calendar date YYYY-MM-DD (2026-02-30 and 2026-12-32 are not). */
function isDate(s: unknown): s is string {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split("-").map(Number) as [number, number, number];
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
}

/** Bad input is the caller's error (HTTP 400 through AppError), never a 500. */
function bounds(q: ReconcileQuery): { month: string | null; from: string; to: string } {
  if ("month" in q) {
    if (typeof q.month !== "string" || !/^\d{4}-(0[1-9]|1[0-2])$/.test(q.month)) throw new AppError("invalid", "month: must be YYYY-MM");
    return { month: q.month, from: `${q.month}-01`, to: `${q.month}-31` }; // string bounds, as ledger.ts summary
  }
  if (!isDate(q.from) || !isDate(q.to) || q.from > q.to) throw new AppError("invalid", "from, to: must be dates YYYY-MM-DD, from ≤ to");
  return { month: null, from: q.from, to: q.to };
}

/** A wallet output the server has not stored yet counts as on its way (not a mismatch) for this many confirmations
 * (about 12 minutes at 75 s blocks); the poller normally stores a payment while it is still in the mempool. */
const PENDING_POLL_CONFS = 10;

/** Block time in Unix seconds, or null when missing or not a plausible time (as receipts.ts). */
function validTime(t: number | null | undefined): number | null {
  return typeof t === "number" && Number.isInteger(t) && t > 1_000_000_000 && t < 10_000_000_000 ? t : null;
}

const key = (txid: string, vout: number) => `${txid}:${vout}`;
const txids = (keys: Iterable<string>) => [...new Set([...keys].map((k) => k.slice(0, k.lastIndexOf(":"))))].sort();

/**
 * Lists the watch-only wallet's whole history (`listsinceblock "" 1`, read-only) and compares it, output by output
 * (txid and vout), with the ledger rows that came from that wallet. A wallet output counts in the period by its block
 * time in Almaty time; without one, by the time the server stored for it (the ledger's own date). Payments from before
 * this database (receipts.historical) are left out on both sides, as the ledger leaves them out. Unconfirmed and
 * reorged outputs never count. The DTO carries txids: it is for the operator only.
 */
export async function reconcile(ctx: Ctx, q: ReconcileQuery): Promise<ReconcileDTO> {
  const { month, from, to } = bounds(q);
  const items = incomeItems(ctx, from, to).filter((i) => i.source !== "deal_fee" && i.txid !== null && i.vout !== null);
  const ledger = new Map<string, number>();
  for (const i of items) ledger.set(key(i.txid!, i.vout!), (ledger.get(key(i.txid!, i.vout!)) ?? 0) + i.zat);
  const ledgerZat = items.reduce((a, i) => a + i.zat, 0);
  const simulated = items.some((i) => i.simulated);
  const base = {
    month, from, to, ledgerZat: String(ledgerZat), checkedAt: iso(ctx.clock.now()), ledgerOutputs: ledger.size,
  };

  let listed: Awaited<ReturnType<Ctx["watch"]["listSinceBlock"]>>;
  try {
    listed = await ctx.watch.listSinceBlock(null, 1);
  } catch (e) {
    ctx.log.warn("reconcile: zecd did not answer", { error: e instanceof Error ? e.message : String(e) });
    return { ...base, walletZat: null, match: null, diff: null, missing: [], extra: [], waitingForRate: [], waitingForPoll: [], walletOutputs: 0, reason: "zecd_unreachable" };
  }

  // What this database knows of each watch-wallet output: its stored date, whether it is historical, whether valued.
  const stored = new Map<string, { minedAt: number | null; historical: boolean; valued: boolean }>();
  for (const r of all<{ txid: string; vout: number; mined_at: number | null; historical: number; value_tiyn: number | null }>(ctx.db,
    "SELECT txid, vout, mined_at, historical, value_tiyn FROM receipts WHERE wallet = 'watch'")) {
    stored.set(key(r.txid, r.vout), { minedAt: r.mined_at, historical: r.historical === 1, valued: r.value_tiyn !== null });
  }

  const wallet = new Map<string, number>();
  const confs = new Map<string, number>();
  for (const r of listed.receipts) {
    if (r.confirmations < 1) continue;
    const k = key(r.txid, r.vout);
    const s = stored.get(k);
    if (s?.historical) continue;
    const at = validTime(r.blockTime) ?? s?.minedAt ?? null;
    if (at === null) continue; // no block time and never stored: cannot be dated (zecd 0.11.0-rc1 gives block times)
    const date = almatyDate(at);
    if (date < from || date > to) continue;
    wallet.set(k, (wallet.get(k) ?? 0) + r.zat);
    confs.set(k, r.confirmations);
  }

  const walletZat = [...wallet.values()].reduce((a, z) => a + z, 0);
  const missingKeys = [...wallet.keys()].filter((k) => !ledger.has(k));
  const extraKeys = [...ledger.keys()].filter((k) => !wallet.has(k));
  const sameAmounts = [...ledger].every(([k, z]) => !wallet.has(k) || wallet.get(k) === z);
  const agree = walletZat === ledgerZat && missingKeys.length === 0 && extraKeys.length === 0 && sameAmounts;
  // A brand-new payment is missing until the next poll stores it and the day's rate values it: not a mismatch, as long
  // as it is the only difference. Stored but unvalued, or not stored and only just mined.
  const forRate = missingKeys.filter((k) => stored.get(k)?.valued === false);
  const forPoll = missingKeys.filter((k) => !stored.has(k) && (confs.get(k) ?? Infinity) <= PENDING_POLL_CONFS);
  const pending = !simulated && !agree && extraKeys.length === 0 && sameAmounts && missingKeys.length > 0
    && missingKeys.length === forRate.length + forPoll.length;
  return {
    ...base,
    walletZat: String(walletZat),
    match: simulated || pending ? null : agree,
    diff: String(walletZat - ledgerZat),
    missing: txids(missingKeys),
    extra: txids(extraKeys),
    waitingForRate: txids(forRate),
    waitingForPoll: txids(forPoll),
    walletOutputs: wallet.size,
    reason: simulated ? "simulated" : pending ? "pending" : null,
  };
}

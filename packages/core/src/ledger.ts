// Ledger, summary tiles and CSV for the dashboard. Owner: W-AI. Spec: tz.md F-DASH-*, architecture.md §5.5.
import type { Ctx } from "./ports.ts";
import type { LedgerRowDTO, SummaryDTO, HealthDTO } from "./dto.ts";
import { all, one } from "./db.ts";
import { almatyDate, iso, microsToDecimal, tiynToKzt, zatToTiyn, zatToZec } from "./money.ts";

/** One income item with its rate. Internal; esep.ts reuses it so both agree on the numbers. */
export interface IncomeItem {
  at: number;                       // Unix seconds
  date: string;                     // Almaty date
  source: "pass" | "deal_fee" | "other";
  plan: string | null;
  planPriceTiyn: number | null;
  passNumber: number | null;
  dealId: number | null;
  zat: number;
  tiyn: number;
  zecUsdMicros: number;
  usdKztMicros: number;
  rateDate: string;
  stale: boolean;
  confirmations: number;
  simulated: boolean;
  /** The receipt behind a pass or other-income item; null for a deal fee (no transaction of its own). Never sent to the AI. */
  txid: string | null;
  vout: number | null;
  blockHeight: number | null;
  /** Value pool zecd reported ("ironwood"); null when unknown or a deal fee. */
  pool: string | null;
  /** receipts.transparent_in: null not checked, -1 unknown, 0 none, n > 0 paid from a transparent address. */
  transparentIn: number | null;
  /** Pass items: this payment renewed the pass (a "pass.renewed" event); null for deal fees and other income. */
  renewal: boolean | null;
}

/** A ledger row as GET /api/admin/ledger returns it: LedgerRowDTO plus the note's pool and the transparent-funding flag. */
export type LedgerRow = LedgerRowDTO & {
  /** Value pool zecd reported for the payment ("ironwood"); null for a deal fee or when zecd gave none. */
  pool: string | null;
  /** true: paid from a transparent address (its sender and amount are public); false: shielded only; null: not known. */
  transparentFunded: boolean | null;
};

interface ReceiptRow {
  seen_at: number; mined_at: number | null; zat: number; confirmations: number; simulated: number;
  value_tiyn: number; zec_usd_micros: number | null; usd_kzt_micros: number | null; rate_date: string | null; rate_stale: number | null;
  addr_index: number | null; pass_id: number | null; plan_title: string | null; plan_price: number | null;
  txid: string; vout: number; block_height: number | null; pool: string | null; transparent_in: number | null;
  renewal: number | null;
}

/**
 * receipts.renewal is written when a pass payment is applied (passes.ts applyReceipt, next to its "pass.renewed"
 * event). Rows applied before that column existed have NULL there; this estimates them, keyed `${txid}:${vout}`.
 * Per pass, its "pass.renewed" events are paired one to one with its NULL rows, so the ledger never marks more
 * renewals than there are events (the count SummaryDTO.renewals and Esep give). The events those rows own are the
 * pass's first ones (all of them less the rows already marked 1, which were applied later); each, in order, takes the
 * latest unpaired row seen at or before it (its own payment was seen before it was logged). A first payment, a part
 * payment, a re-activation or a credit top-up has no such event and stays false. The count per pass is exact; when two
 * payments were applied in the same run, which of them carries the mark can be off.
 */
function estimatedRenewals(ctx: Ctx, passIds: Set<number>): Set<string> {
  const marked = new Set<string>();
  for (const passId of passIds) {
    const recs = all<{ txid: string; vout: number; seen_at: number; renewal: number | null }>(ctx.db,
      `SELECT txid, vout, seen_at, renewal FROM receipts
        WHERE wallet = 'watch' AND pass_id = ? AND applied = 1 AND historical = 0 ORDER BY seen_at, rowid`, passId);
    const open = recs.filter((x) => x.renewal === null);
    const exact = recs.filter((x) => x.renewal === 1).length;
    const events = all<{ ts: number }>(ctx.db, "SELECT ts FROM events WHERE type = 'pass.renewed' AND pass_id = ? ORDER BY id", passId);
    const taken = new Set<number>();
    for (const e of events.slice(0, Math.max(0, events.length - exact))) {
      for (let i = open.length - 1; i >= 0; i--) {
        if (taken.has(i) || open[i]!.seen_at > e.ts) continue;
        taken.add(i);
        marked.add(`${open[i]!.txid}:${open[i]!.vout}`);
        break;
      }
    }
  }
  return marked;
}

/**
 * Pass receipts (≥ 1 conf, valued), released deal fees and other income whose Almaty date is in [from, to]. Sorted by time.
 * Historical receipts (paid before this database existed, receipts.ts) are left out: they were the old database's income.
 */
export function incomeItems(ctx: Ctx, from: string, to: string): IncomeItem[] {
  const out: IncomeItem[] = [];
  const rows = all<ReceiptRow>(ctx.db,
    `SELECT r.seen_at, r.mined_at, r.zat, r.confirmations, r.simulated, r.value_tiyn, r.zec_usd_micros, r.usd_kzt_micros, r.rate_date, r.rate_stale,
            p.addr_index AS addr_index, r.pass_id, pl.title AS plan_title, pl.price_tiyn AS plan_price,
            r.txid, r.vout, r.block_height, r.pool, r.transparent_in, r.renewal
       FROM receipts r
       LEFT JOIN passes p ON p.id = r.pass_id
       LEFT JOIN plans pl ON pl.id = p.plan_id
      WHERE r.wallet = 'watch' AND r.confirmations >= 1 AND r.value_tiyn IS NOT NULL AND r.historical = 0`);
  const inRange = (r: ReceiptRow) => { const d = almatyDate(r.mined_at ?? r.seen_at); return d >= from && d <= to; };
  const old = estimatedRenewals(ctx, new Set(rows.filter((r) => r.pass_id !== null && r.renewal === null && inRange(r)).map((r) => r.pass_id!)));
  for (const r of rows) {
    const at = r.mined_at ?? r.seen_at;
    const date = almatyDate(at);
    if (date < from || date > to) continue;
    out.push({
      at, date, source: r.pass_id !== null ? "pass" : "other",
      plan: r.plan_title, planPriceTiyn: r.plan_price, passNumber: r.pass_id !== null ? r.addr_index : null, dealId: null,
      zat: r.zat, tiyn: r.value_tiyn,
      zecUsdMicros: r.zec_usd_micros ?? 0, usdKztMicros: r.usd_kzt_micros ?? 0, rateDate: r.rate_date ?? date, stale: !!r.rate_stale,
      confirmations: r.confirmations, simulated: !!r.simulated,
      txid: r.txid, vout: r.vout, blockHeight: r.block_height, pool: r.pool, transparentIn: r.transparent_in,
      renewal: r.pass_id === null ? null : r.renewal !== null ? r.renewal === 1 : old.has(`${r.txid}:${r.vout}`),
    });
  }

  const deals = all<{ id: number; fee_zat: number; created_at: number; confirmed_at: number | null; simulated: number }>(ctx.db,
    `SELECT d.id, d.fee_zat, o.created_at, o.confirmed_at, o.simulated
       FROM deal_payouts o JOIN deals d ON d.id = o.deal_id
      WHERE o.kind = 'release' AND o.status = 'confirmed'`);
  for (const d of deals) {
    const at = d.confirmed_at ?? d.created_at;
    const date = almatyDate(at);
    if (date < from || date > to) continue;
    // Rate: the deal's funding receipts if they carry one, else the stored daily rates for the release day.
    const f = one<{ z: number; u: number; d: string | null; s: number | null }>(ctx.db,
      `SELECT zec_usd_micros AS z, usd_kzt_micros AS u, rate_date AS d, rate_stale AS s FROM receipts
        WHERE deal_id = ? AND zec_usd_micros IS NOT NULL AND usd_kzt_micros IS NOT NULL ORDER BY seen_at LIMIT 1`, d.id);
    let z = f?.z ?? 0, u = f?.u ?? 0, rateDate = f?.d ?? date, stale = !!f?.s;
    if (!f) {
      const zr = one<{ value_micros: number; stale: number }>(ctx.db, "SELECT value_micros, stale FROM rates WHERE pair = 'ZECUSD' AND date <= ? ORDER BY date DESC LIMIT 1", date);
      const ur = one<{ value_micros: number; stale: number }>(ctx.db, "SELECT value_micros, stale FROM rates WHERE pair = 'USDKZT' AND date <= ? ORDER BY date DESC LIMIT 1", date);
      z = zr?.value_micros ?? 0; u = ur?.value_micros ?? 0; stale = !zr || !ur || !!zr.stale || !!ur.stale;
      if (!z || !u) {
        // Last resort: the newest rate any receipt carries, flagged stale.
        const any = one<{ z: number; u: number; d: string | null }>(ctx.db,
          "SELECT zec_usd_micros AS z, usd_kzt_micros AS u, rate_date AS d FROM receipts WHERE zec_usd_micros IS NOT NULL AND usd_kzt_micros IS NOT NULL ORDER BY rate_date DESC LIMIT 1");
        if (any) { z = any.z; u = any.u; rateDate = any.d ?? date; stale = true; }
      }
    }
    out.push({
      at, date, source: "deal_fee", plan: null, planPriceTiyn: null, passNumber: null, dealId: d.id,
      zat: d.fee_zat, tiyn: z && u ? zatToTiyn(d.fee_zat, z, u) : 0,
      zecUsdMicros: z, usdKztMicros: u, rateDate, stale, confirmations: 1, simulated: !!d.simulated,
      txid: null, vout: null, blockHeight: null, pool: null, transparentIn: null, renewal: null,
    });
  }
  return out.sort((a, b) => a.at - b.at);
}

/** Income rows in [from, to] (YYYY-MM-DD, Almaty dates): pass receipts ≥ 1 conf, released deal fees, other income. */
export function ledgerRows(ctx: Ctx, from: string, to: string): LedgerRow[] {
  return incomeItems(ctx, from, to).map((i) => ({
    at: iso(i.at),
    source: i.source,
    plan: i.plan,
    passNumber: i.passNumber,
    dealId: i.dealId,
    zec: zatToZec(i.zat),
    kzt: tiynToKzt(i.tiyn),
    rate: { zecUsd: microsToDecimal(i.zecUsdMicros), usdKzt: microsToDecimal(i.usdKztMicros), date: i.rateDate, stale: i.stale },
    confirmations: i.confirmations,
    simulated: i.simulated,
    renewal: i.renewal,
    pool: i.pool,
    transparentFunded: i.transparentIn === null || i.transparentIn < 0 ? null : i.transparentIn > 0,
  }));
}

function monthBounds(month: string): { from: string; to: string } {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new Error("month must be YYYY-MM");
  return { from: `${month}-01`, to: `${month}-31` };
}

function sum(items: IncomeItem[]): { zat: number; tiyn: number } {
  return items.reduce((a, i) => ({ zat: a.zat + i.zat, tiyn: a.tiyn + i.tiyn }), { zat: 0, tiyn: 0 });
}

/** USD cents of an item: zat × zec_usd / 1e8 / 1e6 × 100, half up, BigInt-safe. */
function usdCents(i: IncomeItem): number {
  const num = BigInt(i.zat) * BigInt(i.zecUsdMicros);
  const den = 10n ** 12n;
  return Number((num + den / 2n) / den);
}

export function summary(ctx: Ctx, month: string): SummaryDTO {
  const { from, to } = monthBounds(month);
  const items = incomeItems(ctx, from, to);
  const rev = sum(items.filter((i) => i.source !== "deal_fee"));
  const fees = sum(items.filter((i) => i.source === "deal_fee"));
  const now = ctx.clock.now();
  const active = one<{ n: number }>(ctx.db,
    "SELECT COUNT(*) AS n FROM passes WHERE status = 'active' AND (expires_at IS NULL OR expires_at > ?) OR status = 'grace'", now)?.n ?? 0;
  const inMonth = (ts: number) => { const d = almatyDate(ts); return d >= from && d <= to; };
  const ev = (type: string) => all<{ ts: number }>(ctx.db, "SELECT ts FROM events WHERE type = ?", type).filter((e) => inMonth(e.ts)).length;
  const aiSpendCents = all<{ created_at: number; cost_cents: number }>(ctx.db, "SELECT created_at, cost_cents FROM ai_runs")
    .filter((r) => inMonth(r.created_at)).reduce((a, r) => a + r.cost_cents, 0);
  const revenueUsdCents = items.reduce((a, i) => a + usdCents(i), 0);
  const aiShareOfRevenuePct = revenueUsdCents > 0 ? Math.round((aiSpendCents / revenueUsdCents) * 1000) / 10 : 0;
  return {
    testnet: ctx.cfg.NETWORK === "testnet", demo: ctx.cfg.DEMO_MODE,
    month,
    activeMembers: active,
    revenue: { zat: String(rev.zat), zec: zatToZec(rev.zat), tiyn: String(rev.tiyn), kzt: tiynToKzt(rev.tiyn) },
    dealFees: { zat: String(fees.zat), zec: zatToZec(fees.zat), tiyn: String(fees.tiyn), kzt: tiynToKzt(fees.tiyn) },
    renewals: ev("pass.renewed"),
    newMembers: ev("pass.activated"),
    aiSpendCents,
    aiShareOfRevenuePct,
  };
}

function csvCell(v: string | number | boolean | null): string {
  const s = v === null ? "" : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Header row plus one row per income item. Almaty dates, no personal data (no addresses, txids, Telegram ids). `pool`: the note's value pool, empty for a deal fee. */
export function ledgerCsv(ctx: Ctx, from: string, to: string): string {
  const head = ["date", "source", "plan", "pass_number", "deal_id", "zec", "zec_usd", "usd_kzt", "rate_date", "rate_stale", "kzt", "confirmations", "simulated", "pool"];
  const lines = [head.join(",")];
  for (const i of incomeItems(ctx, from, to)) {
    lines.push([
      i.date, i.source, i.plan, i.passNumber, i.dealId, zatToZec(i.zat), microsToDecimal(i.zecUsdMicros), microsToDecimal(i.usdKztMicros),
      i.rateDate, i.stale ? 1 : 0, tiynToKzt(i.tiyn), i.confirmations, i.simulated ? 1 : 0, i.pool,
    ].map(csvCell).join(","));
  }
  return lines.join("\r\n") + "\r\n";
}

/**
 * G11d, opt-in: the auditor's CSV, for matching the ledger against the creator's wallet with the viewing key
 * (docs/verify.md §6). One row per payment the watch-only wallet received (passes and other income, the rows of the
 * ledger and Esep): Almaty date, txid, block height, pool and ZEC. Nothing else: no Telegram ids, memos, pass
 * numbers, plans or addresses. Kepil fees are left out (no transaction of their own; they stay in the escrow wallet),
 * and so are simulated demo payments (no wallet holds them). The txids link each row to the chain, so the dashboard
 * asks before it downloads this.
 */
export function auditorCsv(ctx: Ctx, from: string, to: string): string {
  const lines = [["date", "txid", "block_height", "pool", "zec"].join(",")];
  for (const i of incomeItems(ctx, from, to)) {
    if (i.source === "deal_fee" || i.simulated || i.txid === null) continue;
    lines.push([i.date, i.txid, i.blockHeight, i.pool, zatToZec(i.zat)].map(csvCell).join(","));
  }
  return lines.join("\r\n") + "\r\n";
}

const OPEN_DEAL_STATUSES = ["funded", "awaiting_transfer", "in_progress", "delivered", "verified", "disputed", "releasing", "refunding"];

export async function health(ctx: Ctx): Promise<HealthDTO> {
  let height: number | null = null;
  try { height = await ctx.watch.blockCount(); } catch { height = null; }
  // Scan lag in blocks: the chain tip zecd's backend reports minus the height the watch-only wallet has scanned to
  // (getblockchaininfo headers − blocks; getblockcount, the height above, is the scanned height too). null when zecd
  // is down or leaves a field out. Payments newer than the scanned height are not seen yet.
  let lag: number | null = null;
  if (height !== null && ctx.watch.chainInfo) {
    try {
      const c = await ctx.watch.chainInfo();
      if (c.scanned !== null && c.tip !== null) lag = Math.max(0, c.tip - c.scanned);
    } catch { lag = null; }
  }

  let escrow: HealthDTO["escrow"] = null;
  if (ctx.escrow) {
    const marks = OPEN_DEAL_STATUSES.map(() => "?").join(",");
    const open = one<{ n: number }>(ctx.db,
      `SELECT COALESCE(SUM(funded_zat), 0) AS n FROM deals WHERE status IN (${marks})`, ...OPEN_DEAL_STATUSES)?.n ?? 0;
    // spendableZat counts only notes with ESCROW_SPEND_CONFS, so a fresh deposit is not in it for ~10 blocks.
    // Owed now: open deals whose every funding receipt has that many confirmations and whose payout has not left.
    // A payout with an opid has left as far as getbalance knows (z_sendmany took the notes), so it is not owed.
    const owed = one<{ n: number }>(ctx.db,
      `SELECT COALESCE(SUM(d.funded_zat), 0) AS n FROM deals d LEFT JOIN deal_payouts o ON o.deal_id = d.id
        WHERE d.status IN (${marks})
          AND (o.status IS NULL OR o.status = 'failed' OR (o.status IN ('pending', 'sending') AND o.opid IS NULL AND o.txid IS NULL))
          AND (SELECT MIN(r.confirmations) FROM receipts r WHERE r.wallet = 'escrow' AND r.deal_id = d.id AND r.confirmations >= 1) >= ?`,
      ...OPEN_DEAL_STATUSES, ctx.cfg.ESCROW_SPEND_CONFS)?.n ?? 0;
    try {
      const spendable = await ctx.escrow.spendableZat();
      // ok: the wallet covers every deal it could pay out now. openDealsZec stays the total held for open deals.
      escrow = { ok: spendable >= owed, spendableZec: zatToZec(spendable), openDealsZec: zatToZec(open), simulated: ctx.escrow.simulated };
    } catch {
      escrow = { ok: false, spendableZec: "0", openDealsZec: zatToZec(open), simulated: ctx.escrow.simulated };
    }
  }

  let credit: number | null = null;
  let overpayOk = true;
  try { credit = await ctx.ai.creditCents(); } catch { overpayOk = false; }

  return {
    testnet: ctx.cfg.NETWORK === "testnet", demo: ctx.cfg.DEMO_MODE,
    network: ctx.cfg.NETWORK,
    zecd: { ok: height !== null, height, lag, simulated: ctx.watch.simulated },
    escrow,
    overpay: { ok: overpayOk, creditCents: credit, simulated: ctx.ai.simulated },
  };
}

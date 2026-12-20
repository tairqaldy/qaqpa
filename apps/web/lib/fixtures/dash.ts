// Creator dashboard fixtures (.loop/web/flow-spec.md §6.2–§6.6, §6.9, D10; job B0). Plain data and pure helpers: no
// React, no storage, no network. Sample mode (components/dashboard/use-admin.ts) and the preview route
// app/(public)/styleguide/flow/dash/[fixture]/page.tsx read these; lib/fixtures/esep.ts builds its payloads from the
// same ledger.
//
// One sample creator, "Insider KZ", on a testnet server, frozen at DASH_NOW (Sun 20 Dec 2026, 14:00 in Almaty). Every
// figure is derived the way the server derives it (packages/core/src, read only), so the screens agree: a bar on the
// overview, the ledger filtered to that month, the month's Esep payload and the wallet check count the same rows.
//   - LEDGER: pass receipts and Kepil fees from 1 Jul to 20 Dec 2026, oldest first, as GET /api/admin/ledger sends
//     them (ledger.ts ledgerRows). A pass pays quoteZat(price × periods) at its day's rate and is valued with
//     zatToTiyn (money.ts); a Kepil fee is the released deal's fee at the release day's rate. Deal-fee rows carry what
//     the server sends for them: 1 confirmation, pool null, transparentFunded null (a fee has no transaction of its
//     own). Every pass row has pool "ironwood" (zecd's pool for every 19 Dec testnet payment, docs/verify.md) and
//     transparentFunded false, except one row paid from a transparent address (G24).
//   - Rates: ZEC/USD and USD/KZT move a little each day (integer arithmetic, so server and browser agree to the
//     tiyn); the National Bank publishes on weekdays, so a weekend uses Friday's USD/KZT, which is not stale.
//   - 18 to 20 Dec are written out by hand: one stale rate (that day's rate was missing; the last known one, 19 Dec,
//     was used), one payment from a transparent address and two Kepil fees. November has one stale rate too, so its
//     Esep payload carries the stale_rate flag. The one simulated payment (the guide's practice plan in demo mode) is
//     in October: a period holding one has no wallet check (the server answers "simulated"), and the sample opens on
//     December, so December's wallet check must be a match. The ledger preview marks a December row as simulated
//     instead (DASH_LEDGER), to show the chip.
//   - Each pass row carries `renewal` (ledger.ts: the payment is one of the "pass.renewed" events), and fee rows null,
//     so the ledger's renewals, the summaries' `renewals` and Esep's `computed.renewals` count the same rows.
//   - SUMMARIES: ledger.ts summary() over those rows. revenue = passes and other income, dealFees = Kepil fees,
//     newMembers / renewals = the month's activations and renewals, aiSpendCents = the month's AI runs,
//     aiShareOfRevenuePct = AI spend ÷ the month's income in USD cents. activeMembers is the count now, the same in
//     every month, because the server counts it at the moment of the request: here, the passes whose paid time (plus
//     grace) runs past DASH_NOW, worked out from the same payments (passes.ts applyReceipt: a payment extends the
//     pass from max(now, its expiry)). DASH_PLANS carry the same count per plan (activeMembers), so they add up.
//   - Deals carry `payout` (deals.ts adminPayout): released and refunded deals a mined one with its txid, #7 a failed
//     release, #13 a release sent and not mined yet. The txids are "sim-…", never 64 hex characters, so the TxidChip
//     says "Simulated, not on chain" and links nowhere.
//   - The mocks (mocks/*.json) are read, never edited. Where they disagree with the server or with each other (the
//     mock December summary doesn't add up to the mock ledger; a mock deal-fee row has 880 confirmations), the
//     server wins.
// No addresses or Telegram ids anywhere, and no real txids: the admin API sends no address or Telegram id to these
// screens, and the only txids it sends (Kepil's payouts) are simulated here.

import type { AdminPayoutDTO, AdminPlanDTO, HealthDTO, LedgerRowDTO, PlanDTO, SummaryDTO } from "@/lib/dto";
import type { AdminCreditsDTO, AdminDealRow, DealAiCostDTO } from "@/lib/view-types";
import type { ReconcileDTO } from "@/components/dashboard/ledger-reconcile";
import { zatToZec } from "@/lib/format";
import adminCredits from "@/mocks/admin-credits.json";
import plansMock from "@/mocks/plans.json";

// ---------- the clock

/** The frozen clock of every dashboard and Esep fixture: Sun 20 Dec 2026, 09:00 UTC = 14:00 in Almaty. */
export const DASH_NOW = "2026-12-20T09:00:00Z";
/** The current month at DASH_NOW (Asia/Almaty). */
export const DASH_MONTH = "2026-12";
/** The six months of the overview's bars, oldest first; the current month last. */
export const DASH_MONTHS = ["2026-07", "2026-08", "2026-09", "2026-10", "2026-11", "2026-12"] as const;
/** The chain tip at DASH_NOW (the pass fixtures' 4 762 994 at 19 Dec, 15:00 UTC, plus 18 h of 75 s blocks). */
export const DASH_HEIGHT = 4_763_858;

const NOW_MS = Date.parse(DASH_NOW);
const DAY_MS = 86_400_000;
const ALMATY_MS = 5 * 3_600_000;

// ---------- types

/**
 * A ledger row as the server sends it (packages/core/src/ledger.ts LedgerRow): LedgerRowDTO plus the note's value pool
 * and whether it was paid from a transparent address. Assignable to LedgerRowView (components/dashboard/ledger-table.tsx).
 */
export type DashLedgerRow = LedgerRowDTO & {
  /** Pass rows: this payment renewed the pass (counted in the summary's renewals); null for a Kepil fee. */
  renewal: boolean | null;
  /** "ironwood" for a pass; null for a Kepil fee (no transaction of its own) or when zecd gave none. */
  pool: string | null;
  /** true: paid from a transparent address (sender and amount public); false: shielded only; null: not known. */
  transparentFunded: boolean | null;
};

/** A ledger row with what the server also knows about it (ledger.ts IncomeItem): lib/fixtures/esep.ts reads these. */
export interface DashIncomeItem {
  row: DashLedgerRow;
  /** Almaty date, YYYY-MM-DD. */
  date: string;
  zat: number;
  tiyn: number;
  /** The plan's price per period in tiyn; null for a Kepil fee. */
  planPriceTiyn: number | null;
  /** A pass payment that extended an existing pass (pass.renewed); false for a first payment and for fees. */
  renewal: boolean;
}

// ---------- money, as packages/core/src/money.ts does it (integers; BigInt where the product overflows a double)

const big = (n: number) => BigInt(n);
const ZAT_PER_ZEC = 100_000_000;
const TEN_12 = big(1_000_000) * big(1_000_000);

/** zat = ceil(price_tiyn / 100 / (zec_usd × usd_kzt) × 1e8). */
function quoteZat(priceTiyn: number, zecUsdMicros: number, usdKztMicros: number): number {
  const num = big(priceTiyn) * big(ZAT_PER_ZEC) * TEN_12;
  const den = big(100) * big(zecUsdMicros) * big(usdKztMicros);
  return Number((num + den - big(1)) / den);
}

/** Value of zat in tiyn, half up. */
function zatToTiyn(zat: number, zecUsdMicros: number, usdKztMicros: number): number {
  const num = big(zat) * big(zecUsdMicros) * big(usdKztMicros) * big(100);
  const den = big(ZAT_PER_ZEC) * TEN_12;
  return Number((num + den / big(2)) / den);
}

/** zat × ZEC/USD in US cents, half up (ledger.ts usdCents). */
function usdCents(zat: number, zecUsdMicros: number): number {
  return Number((big(zat) * big(zecUsdMicros) + TEN_12 / big(2)) / TEN_12);
}

/** zat × ZEC/USD in US cents to 4 decimals (terms.ts usdCentsOn, credits.ts). */
function usdCents4(zat: number, zecUsdMicros: number): number {
  return Number((big(zat) * big(zecUsdMicros) * big(10_000) + TEN_12 / big(2)) / TEN_12) / 10_000;
}

/** "0.05" → 5 000 000. */
function zat(zec: string): number {
  const [i, f = ""] = zec.split(".");
  return Number(i) * ZAT_PER_ZEC + Number(f.padEnd(8, "0"));
}

const zec = (z: number) => zatToZec(String(z));
/** 200000 → "2000.00" */
const kzt = (tiyn: number) => `${Math.floor(tiyn / 100)}.${String(tiyn % 100).padStart(2, "0")}`;
/** "2.5" → 2500000 */
const micros = (cents: number) => cents * 10_000;
/** micros → "612.92" (money.ts microsToDecimal) */
function decimal(m: number): string {
  const f = String(m % 1_000_000).padStart(6, "0").replace(/0+$/, "");
  return f ? `${Math.floor(m / 1_000_000)}.${f}` : String(Math.floor(m / 1_000_000));
}
const round4 = (n: number) => Math.round(n * 10_000) / 10_000;

// ---------- dates

/** "2026-12-19T20:15:00Z" → "2026-12-20" (Asia/Almaty, UTC+5, no DST). */
export function almatyDate(iso: string): string {
  return new Date(Date.parse(iso) + ALMATY_MS).toISOString().slice(0, 10);
}

/** "2026-12-20" → "2026-12-19" */
function dayBefore(date: string): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) - DAY_MS).toISOString().slice(0, 10);
}

/** "2026-11" → "2026-11-30" */
export function lastDayOf(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return `${month}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, "0")}`;
}

const iso = (ms: number) => new Date(ms).toISOString().replace(/\.000Z$/, "Z");

// ---------- rates

const RATES_FROM = Date.UTC(2026, 6, 1);
const dayIndex = (date: string) => Math.round((Date.parse(`${date}T00:00:00Z`) - RATES_FROM) / DAY_MS);
/** Small daily swings, in units of 1.50 USD and 0.40 ₸. */
const ZEC_SWING = [0, 2, 3, 2, 0, -2, -3, -2, -1];
const KZT_SWING = [0, 1, 2, 1, 0, -1, -2];

/** ZEC/USD (CoinGecko, daily) on an Almaty date, in micros: about 548 in July, 613 by 20 Dec. */
function zecUsdOn(date: string): number {
  const i = dayIndex(date);
  return micros(54_800 + 36 * i + 150 * ZEC_SWING[((i % 9) + 9) % 9]);
}

/** USD/KZT (National Bank of Kazakhstan) in micros: about 506 in July, 516 by December. Weekends take Friday's rate. */
function usdKztOn(date: string): number {
  const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
  const i = dayIndex(date) - (weekday === 6 ? 1 : weekday === 0 ? 2 : 0);
  return micros(50_600 + 6 * i + 40 * KZT_SWING[((i % 7) + 7) % 7]);
}

// ---------- plans

const MOCK_PLANS = plansMock as PlanDTO[];
function mockPlan(slug: string): PlanDTO {
  const p = MOCK_PLANS.find((x) => x.slug === slug);
  if (!p) throw new Error(`mocks/plans.json has no plan "${slug}"`);
  return structuredClone(p);
}

const INSIDER = mockPlan("insider");
const FOREVER = mockPlan("forever");
const PRACTICE = mockPlan("practice");
/**
 * A plan made this week for a second channel where the bot isn't an admin yet, so the bot has no join link for it
 * (joinUrl null: the plans page disables its "Telegram link"). No payments yet.
 */
const STUDY_GROUP: PlanDTO = {
  slug: "study-group",
  title: "Study group",
  price: { tiyn: "500000", kzt: "5000.00" },
  periodDays: 30,
  graceDays: 2,
  maxPeriods: 6,
  joinUrl: null,
};

/** The plans that sell, in creation order: the mock plans without the 10-minute demo plan (demo servers only), plus the study group. */
const PLANS_SOLD: PlanDTO[] = [INSIDER, FOREVER, STUDY_GROUP, PRACTICE];
/** A new server: only the practice plan the guide uses, nobody on it. */
export const DASH_PLANS_PRACTICE_ONLY: AdminPlanDTO[] = [{ ...PRACTICE, activeMembers: 0 }];

type PlanKey = "insider" | "forever" | "practice";
const PLAN_OF: Record<PlanKey, PlanDTO> = { insider: INSIDER, forever: FOREVER, practice: PRACTICE };

// ---------- the payments

interface PassPay {
  at: string;
  plan: PlanKey;
  periods: number;
  renewal: boolean;
  /** Valued with the last known rate (this date's), flagged stale. */
  staleFrom?: string;
  simulated?: true;
  transparent?: true;
}

interface FeePay {
  at: string;
  dealId: number;
  feeZat: number;
}

/** Per month: how many of each kind of pass payment the generator spreads over days 1..lastDay. */
interface MonthMix {
  month: string;
  lastDay: number;
  newMonthly: number;
  renewals: number;
  threeMonths: number;
  lifetime: number;
  /** 1-based position (in time order) of a payment valued with the day before's rate. */
  staleAt?: number;
}

const MIX: MonthMix[] = [
  { month: "2026-07", lastDay: 31, newMonthly: 6, renewals: 0, threeMonths: 0, lifetime: 0 },
  { month: "2026-08", lastDay: 31, newMonthly: 6, renewals: 5, threeMonths: 0, lifetime: 0 },
  { month: "2026-09", lastDay: 30, newMonthly: 7, renewals: 9, threeMonths: 1, lifetime: 0 },
  { month: "2026-10", lastDay: 31, newMonthly: 8, renewals: 13, threeMonths: 0, lifetime: 1 },
  { month: "2026-11", lastDay: 30, newMonthly: 9, renewals: 18, threeMonths: 2, lifetime: 1, staleAt: 14 },
  // 1–17 Dec; 18–20 Dec are HAND_WRITTEN below.
  { month: "2026-12", lastDay: 17, newMonthly: 8, renewals: 18, threeMonths: 0, lifetime: 0 },
];

/** Spreads a month's payments evenly: each kind in its own even steps, merged in time order, 06:00–23:00 Almaty. */
function monthPayments(mix: MonthMix, monthIndex: number): PassPay[] {
  type Kind = Omit<PassPay, "at">;
  const kinds: { kind: Kind; n: number }[] = [
    { kind: { plan: "insider", periods: 1, renewal: false }, n: mix.newMonthly },
    { kind: { plan: "insider", periods: 1, renewal: true }, n: mix.renewals },
    { kind: { plan: "insider", periods: 3, renewal: false }, n: mix.threeMonths },
    { kind: { plan: "forever", periods: 1, renewal: false }, n: mix.lifetime },
  ];
  const slots: { key: number; kind: Kind }[] = [];
  kinds.forEach(({ kind, n }, k) => {
    for (let j = 0; j < n; j++) slots.push({ key: (j + 0.5) / n + k * 1e-3, kind });
  });
  slots.sort((a, b) => a.key - b.key);
  return slots.map(({ key, kind }, i) => {
    const day = Math.min(mix.lastDay, 1 + Math.floor(key * mix.lastDay));
    const minuteUtc = 60 + ((i * 263 + monthIndex * 97) % (17 * 60)); // 01:00–17:59 UTC = 06:00–22:59 Almaty
    const at = iso(Date.parse(`${mix.month}-${String(day).padStart(2, "0")}T00:00:00Z`) + minuteUtc * 60_000);
    const pay: PassPay = { at, ...kind };
    if (mix.staleAt === i + 1) pay.staleFrom = dayBefore(almatyDate(at));
    return pay;
  });
}

/** 18–20 Dec, as the ledger fixture shows them (§6.9 "ledger": 3 days, one stale rate), and October's simulated one. */
const HAND_WRITTEN: PassPay[] = [
  // The guide's practice plan in demo mode: no wallet holds it, so October's wallet check reads "not checked".
  { at: "2026-10-24T09:40:00Z", plan: "practice", periods: 1, renewal: false, simulated: true },
  { at: "2026-12-18T10:40:00Z", plan: "insider", periods: 1, renewal: true },
  { at: "2026-12-18T16:47:00Z", plan: "forever", periods: 1, renewal: false },
  { at: "2026-12-19T04:05:00Z", plan: "insider", periods: 1, renewal: false },
  { at: "2026-12-19T09:02:00Z", plan: "insider", periods: 3, renewal: false, transparent: true },
  { at: "2026-12-19T11:31:00Z", plan: "insider", periods: 1, renewal: true },
  // 01:15 on 20 Dec in Almaty.
  { at: "2026-12-19T20:15:00Z", plan: "insider", periods: 1, renewal: true },
  { at: "2026-12-20T05:30:00Z", plan: "insider", periods: 1, renewal: false, staleFrom: "2026-12-19" },
  { at: "2026-12-20T08:12:00Z", plan: "practice", periods: 1, renewal: false },
];

// ---------- the deals (GET /api/admin/deals), oldest first here; the API sends newest first

interface DealSeed {
  id: number;
  kind: AdminDealRow["kind"];
  status: AdminDealRow["status"];
  priceZec: string;
  createdAt: string;
  deliverBy: string;
  /**
   * Money that came in after the payout was decided (core settleDeals: only on releasing, released, refunding or refunded
   * deals; it "is never sent again; the operator sees it"). An expired or cancelled deal that gets paid is refunded.
   */
  lateZec?: string;
  /** When the release payout confirmed: the ledger's Kepil fee row. */
  releasedAt?: string;
  /** The payout's state when it isn't what the status implies (released or refunded: confirmed; anything else: none). */
  payout?: "failed" | "sent";
}

/**
 * Thirteen deals: one disputed (#10, "Needs you"), one whose release payout failed (#7: the server keeps a deal at
 * `releasing` while its payout is `failed`, and the row says "Payout delayed" with "Retry payout"), one whose release is
 * sent and not mined yet (#13, with its txid), four released and two refunded (each with its mined payout's txid). #4's
 * buyer paid again after the refund: that late payment stays in the escrow wallet for the operator (lateZat).
 */
const DEAL_SEEDS: DealSeed[] = [
  { id: 1, kind: "service", status: "cancelled", priceZec: "0.01", createdAt: "2026-10-20T08:00:00Z", deliverBy: "2026-10-23T12:00:00Z" },
  { id: 2, kind: "tg_channel", status: "released", priceZec: "0.2", createdAt: "2026-11-23T09:30:00Z", deliverBy: "2026-11-25T12:00:00Z", releasedAt: "2026-11-23T10:18:00Z" },
  { id: 3, kind: "service", status: "released", priceZec: "0.03", createdAt: "2026-11-26T11:00:00Z", deliverBy: "2026-11-29T12:00:00Z", releasedAt: "2026-11-28T08:40:00Z" },
  { id: 4, kind: "service", status: "refunded", priceZec: "0.04", createdAt: "2026-12-10T09:00:00Z", deliverBy: "2026-12-14T12:00:00Z", lateZec: "0.04" },
  { id: 5, kind: "tg_channel", status: "released", priceZec: "1", createdAt: "2026-12-17T10:00:00Z", deliverBy: "2026-12-18T12:00:00Z", releasedAt: "2026-12-18T07:15:00Z" },
  { id: 6, kind: "tg_channel", status: "refunded", priceZec: "0.08", createdAt: "2026-12-17T16:00:00Z", deliverBy: "2026-12-18T16:00:00Z" },
  { id: 7, kind: "tg_channel", status: "releasing", priceZec: "0.05", createdAt: "2026-12-18T09:10:00Z", deliverBy: "2026-12-20T15:00:00Z", payout: "failed" },
  { id: 8, kind: "service", status: "in_progress", priceZec: "0.02", createdAt: "2026-12-18T15:30:00Z", deliverBy: "2026-12-22T09:00:00Z" },
  { id: 9, kind: "tg_channel", status: "released", priceZec: "0.05", createdAt: "2026-12-19T11:20:00Z", deliverBy: "2026-12-20T15:00:00Z", releasedAt: "2026-12-19T12:06:00Z" },
  { id: 10, kind: "service", status: "disputed", priceZec: "0.03", createdAt: "2026-12-19T13:00:00Z", deliverBy: "2026-12-21T07:00:00Z" },
  { id: 11, kind: "service", status: "delivered", priceZec: "0.015", createdAt: "2026-12-19T16:40:00Z", deliverBy: "2026-12-21T16:00:00Z" },
  { id: 12, kind: "tg_channel", status: "awaiting_payment", priceZec: "0.12", createdAt: "2026-12-20T07:50:00Z", deliverBy: "2026-12-22T12:00:00Z" },
  // A username sold an hour ago: the bot saw it change hands, and Kepil's release went out a few minutes before DASH_NOW.
  { id: 13, kind: "tg_username", status: "releasing", priceZec: "0.25", createdAt: "2026-12-20T08:05:00Z", deliverBy: "2026-12-20T14:00:00Z", payout: "sent" },
];

/** The deal that waits for the operator (§6.6 "Needs you"), the one whose payout failed and the one whose payout is unmined. */
export const DASH_DISPUTED_DEAL_ID = 10;
export const DASH_FAILED_PAYOUT_DEAL_ID = 7;
export const DASH_SENT_PAYOUT_DEAL_ID = 13;

/** Kepil fee: max(ceil(price × 1%), 0.0001) (money.ts dealFeeZat, 100 bps, 10 000 zat floor). */
const feeOf = (priceZec: string) => Math.max(Math.ceil((zat(priceZec) * 100) / 10_000), 10_000);

const FEES: FeePay[] = DEAL_SEEDS.filter((d) => d.releasedAt).map((d) => ({ at: d.releasedAt as string, dealId: d.id, feeZat: feeOf(d.priceZec) }));

// ---------- AI runs (Overpay): the monthly Esep drafts and three deal-terms cards

interface AiRun { at: string; kind: "esep" | "deal_terms"; cents: number; dealId?: number; tokens?: [number, number, number] }

const AI_RUNS: AiRun[] = [
  { at: "2026-10-01T05:12:00Z", kind: "esep", cents: 0.6431 },
  { at: "2026-11-01T06:03:00Z", kind: "esep", cents: 0.6512 },
  { at: "2026-12-01T05:20:00Z", kind: "esep", cents: 0.662 },
  { at: "2026-12-18T15:27:00Z", kind: "deal_terms", cents: 0.3916, dealId: 8, tokens: [1412, 318, 196] },
  { at: "2026-12-19T12:57:00Z", kind: "deal_terms", cents: 0.412, dealId: 10, tokens: [1436, 341, 214] },
  { at: "2026-12-19T16:38:00Z", kind: "deal_terms", cents: 0.3802, dealId: 11, tokens: [1398, 302, 188] },
];

/** The November Esep run (made on 1 Dec): lib/fixtures/esep.ts shows its cost on the report ("AI cost … via Overpay"). */
export const DASH_ESEP_RUN_CENTS = AI_RUNS[2].cents;

// ---------- the ledger

const blocksSince = (at: string) => Math.floor((NOW_MS - Date.parse(at)) / 75_000) + 1;

function passItem(p: PassPay): DashIncomeItem {
  const plan = PLAN_OF[p.plan];
  const date = almatyDate(p.at);
  const rateDate = p.staleFrom ?? date;
  const z = zecUsdOn(rateDate);
  const u = usdKztOn(rateDate);
  const planPriceTiyn = Number(plan.price.tiyn);
  const paidZat = quoteZat(planPriceTiyn * p.periods, z, u);
  const tiyn = zatToTiyn(paidZat, z, u);
  return {
    date,
    zat: paidZat,
    tiyn,
    planPriceTiyn,
    renewal: p.renewal,
    row: {
      at: p.at,
      source: "pass",
      plan: plan.title,
      passNumber: 0, // numbered below, in time order
      dealId: null,
      zec: zec(paidZat),
      kzt: kzt(tiyn),
      rate: { zecUsd: decimal(z), usdKzt: decimal(u), date: rateDate, stale: !!p.staleFrom },
      confirmations: blocksSince(p.at),
      simulated: !!p.simulated,
      renewal: p.renewal,
      pool: "ironwood",
      transparentFunded: !!p.transparent,
    },
  };
}

function feeItem(f: FeePay): DashIncomeItem {
  const date = almatyDate(f.at);
  const z = zecUsdOn(date);
  const u = usdKztOn(date);
  const tiyn = zatToTiyn(f.feeZat, z, u);
  return {
    date,
    zat: f.feeZat,
    tiyn,
    planPriceTiyn: null,
    renewal: false,
    row: {
      at: f.at,
      source: "deal_fee",
      plan: null,
      passNumber: null,
      dealId: f.dealId,
      zec: zec(f.feeZat),
      kzt: kzt(tiyn),
      rate: { zecUsd: decimal(z), usdKzt: decimal(u), date, stale: false },
      confirmations: 1,
      simulated: false,
      renewal: null,
      pool: null,
      transparentFunded: null,
    },
  };
}

/**
 * Every income item, oldest first. A first payment opens a new pass, numbered from 1001 in time order; a renewal is
 * the same pass paying again, so it keeps that pass's number: the month's j-th renewal is the j-th oldest monthly pass
 * opened at least 20 days before it (loyal members renew every month).
 */
const INCOME: DashIncomeItem[] = (() => {
  const passes = [...MIX.flatMap((m, i) => monthPayments(m, i)), ...HAND_WRITTEN].map(passItem);
  const all = [...passes, ...FEES.map(feeItem)].sort((a, b) => Date.parse(a.row.at) - Date.parse(b.row.at));
  let next = 1000;
  const monthly: { number: number; at: number }[] = [];
  const renewalsInMonth: Record<string, number> = {};
  for (const i of all) {
    if (i.row.source !== "pass") continue;
    if (!i.renewal) {
      i.row.passNumber = ++next;
      if (i.row.plan === INSIDER.title) monthly.push({ number: next, at: Date.parse(i.row.at) });
      continue;
    }
    const month = i.date.slice(0, 7);
    const j = (renewalsInMonth[month] = (renewalsInMonth[month] ?? -1) + 1);
    const due = monthly.filter((p) => p.at <= Date.parse(i.row.at) - 20 * DAY_MS);
    i.row.passNumber = due[j % due.length].number;
  }
  return all;
})();

/** Income items whose Almaty date is in [from, to] (YYYY-MM-DD), oldest first (ledger.ts incomeItems). */
export function incomeBetween(from: string, to: string): DashIncomeItem[] {
  return INCOME.filter((i) => i.date >= from && i.date <= to).map((i) => ({ ...i, row: { ...i.row, rate: { ...i.row.rate } } }));
}

/** GET /api/admin/ledger?from&to in sample mode: the rows of that period, oldest first. Empty outside 1 Jul–20 Dec. */
export function ledgerBetween(from: string, to: string): DashLedgerRow[] {
  return incomeBetween(from, to).map((i) => i.row);
}

/** The whole sample ledger, 1 Jul–20 Dec 2026. */
export const DASH_LEDGER_ALL: DashLedgerRow[] = ledgerBetween("2026-07-01", "2026-12-31");
/** §6.9 `ledger`: 18–20 Dec ("Today", "Yesterday", "18 Dec"): one stale rate, one simulated, one from a transparent address, two Kepil fees. */
export const DASH_LEDGER_RANGE = { from: "2026-12-18", to: "2026-12-20" } as const;
/** The practice payment of 20 Dec, 13:12, which the ledger preview shows as simulated. */
const PREVIEW_SIMULATED_AT = "2026-12-20T08:12:00Z";
/**
 * The ledger preview's rows. The sample's only simulated payment is in October (so December's wallet check matches);
 * this preview marks 20 Dec's practice payment as simulated so the §6.9 fixture still shows the "Simulated" chip.
 * Only the preview: sample mode's ledger, summaries, Esep and wallet check read the rows unchanged.
 */
export const DASH_LEDGER: DashLedgerRow[] = ledgerBetween(DASH_LEDGER_RANGE.from, DASH_LEDGER_RANGE.to).map((r) =>
  r.at === PREVIEW_SIMULATED_AT ? { ...r, simulated: true } : r,
);
/** The current month so far (1–20 Dec): the overview's Latest payments (the 5 newest) and the checklist's "first payment". */
export const DASH_LEDGER_MONTH: DashLedgerRow[] = ledgerBetween(`${DASH_MONTH}-01`, lastDayOf(DASH_MONTH));
/** The ledger-sheet fixture opens this row's receipt: the stale one, so "Rate used" and the stale note both show. */
export const DASH_RECEIPT_AT = "2026-12-20T05:30:00Z";

// ---------- summaries (GET /api/admin/summary?month)

/**
 * Each plan's passes that give access at DASH_NOW (passes.ts listPlansAdmin, summary's activeMembers): active and not
 * past expiry, or in grace. Worked out from the ledger's payments in time order, as applyReceipt grants time: each
 * payment extends its pass by its periods from max(the payment's time, the pass's expiry); a lifetime pass never ends.
 */
const ACTIVE_BY_PLAN: ReadonlyMap<string, number> = (() => {
  const byTitle = new Map(PLANS_SOLD.map((p) => [p.title, p]));
  const passes = new Map<number, { slug: string; end: number; grace: number }>();
  for (const i of INCOME) {
    const plan = i.row.source === "pass" && i.row.plan ? byTitle.get(i.row.plan) : undefined;
    const n = i.row.passNumber;
    if (!plan || n === null) continue;
    if (plan.periodDays === null) {
      passes.set(n, { slug: plan.slug, end: Number.POSITIVE_INFINITY, grace: 0 });
      continue;
    }
    const at = Date.parse(i.row.at);
    const periods = Math.max(1, Math.round(i.tiyn / (i.planPriceTiyn ?? i.tiyn)));
    const prev = passes.get(n);
    const from = prev && prev.end > at ? prev.end : at;
    passes.set(n, { slug: plan.slug, end: from + periods * plan.periodDays * DAY_MS, grace: plan.graceDays * DAY_MS });
  }
  const counts = new Map<string, number>();
  for (const p of passes.values()) if (p.end + p.grace > NOW_MS) counts.set(p.slug, (counts.get(p.slug) ?? 0) + 1);
  return counts;
})();

/** Passes paying for access now (active or in grace), as summary() counts them at the moment of the request. */
const ACTIVE_NOW = [...ACTIVE_BY_PLAN.values()].reduce((a, n) => a + n, 0);

/** GET /api/admin/plans in sample mode: the plans that sell, each with its members now (they add up to ACTIVE_NOW). */
export const DASH_PLANS: AdminPlanDTO[] = PLANS_SOLD.map((p) => ({ ...p, activeMembers: ACTIVE_BY_PLAN.get(p.slug) ?? 0 }));

const sumAi = (from: string, to: string) =>
  round4(AI_RUNS.filter((r) => almatyDate(r.at) >= from && almatyDate(r.at) <= to).reduce((a, r) => a + r.cents, 0));

/** GET /api/admin/summary?month=YYYY-MM in sample mode (ledger.ts summary). A month with no rows is all zeros. */
export function summaryFor(month: string, flags: { testnet: boolean; demo: boolean } = { testnet: true, demo: false }): SummaryDTO {
  const from = `${month}-01`;
  const to = `${month}-31`; // string bounds, as the server's monthBounds
  const items = incomeBetween(from, to);
  const add = (xs: DashIncomeItem[]) => xs.reduce((a, i) => ({ zat: a.zat + i.zat, tiyn: a.tiyn + i.tiyn }), { zat: 0, tiyn: 0 });
  const rev = add(items.filter((i) => i.row.source !== "deal_fee"));
  const fees = add(items.filter((i) => i.row.source === "deal_fee"));
  const passes = items.filter((i) => i.row.source === "pass");
  const aiSpendCents = sumAi(from, to);
  const revenueUsdCents = items.reduce((a, i) => a + usdCents(i.zat, Math.round(Number(i.row.rate.zecUsd) * 1_000_000)), 0);
  return {
    ...flags,
    month,
    activeMembers: ACTIVE_NOW,
    revenue: { zat: String(rev.zat), zec: zec(rev.zat), tiyn: String(rev.tiyn), kzt: kzt(rev.tiyn) },
    dealFees: { zat: String(fees.zat), zec: zec(fees.zat), tiyn: String(fees.tiyn), kzt: kzt(fees.tiyn) },
    renewals: passes.filter((i) => i.renewal).length,
    newMembers: passes.filter((i) => !i.renewal).length,
    aiSpendCents,
    aiShareOfRevenuePct: revenueUsdCents > 0 ? Math.round((aiSpendCents / revenueUsdCents) * 1000) / 10 : 0,
  };
}

/** Pass payments in a month (SummaryDTO has no count; newMembers + renewals equals it here, as every pass payment is one or the other). */
export function paymentsIn(month: string): number {
  return incomeBetween(`${month}-01`, `${month}-31`).filter((i) => i.row.source === "pass").length;
}

/** §6.2: six months, oldest first, income rising every month (12 000 ₸ in July to about 86 500 ₸ by 20 Dec). */
export const DASH_SUMMARIES: SummaryDTO[] = DASH_MONTHS.map((m) => summaryFor(m));
/** The current month's summary (the hero). */
export const DASH_SUMMARY: SummaryDTO = DASH_SUMMARIES[DASH_SUMMARIES.length - 1];

/** §6.2 empty: a server with no payments ever (six zero months, no members). */
export const DASH_SUMMARIES_EMPTY: SummaryDTO[] = DASH_MONTHS.map((month) => ({
  testnet: true,
  demo: false,
  month,
  activeMembers: 0,
  revenue: { zat: "0", zec: "0", tiyn: "0", kzt: "0.00" },
  dealFees: { zat: "0", zec: "0", tiyn: "0", kzt: "0.00" },
  renewals: 0,
  newMembers: 0,
  aiSpendCents: 0,
  aiShareOfRevenuePct: 0,
}));

// ---------- deals

const DEAL_AI: Map<number, AiRun> = new Map(AI_RUNS.filter((r) => r.dealId !== undefined).map((r) => [r.dealId as number, r]));

/** terms.ts dealAiCosts: every deal gets an entry; "none" with 0 runs when no AI draft was used. */
function dealAi(d: DealSeed): DealAiCostDTO {
  const feeZat = feeOf(d.priceZec);
  const feeUsdCents = usdCents4(feeZat, zecUsdOn(almatyDate(d.createdAt)));
  const run = DEAL_AI.get(d.id);
  const costCents = run ? run.cents : 0;
  return {
    dealId: d.id,
    linked: run ? "recorded" : "none",
    runs: run ? 1 : 0,
    costCents,
    promptTokens: run?.tokens?.[0] ?? null,
    completionTokens: run?.tokens?.[1] ?? null,
    reasoningTokens: run?.tokens?.[2] ?? null,
    simulated: false,
    feeZat,
    feeUsdCents,
    aiShareOfFeePct: feeUsdCents ? Math.round((costCents / feeUsdCents) * 1000) / 10 : null,
  };
}

/** A simulated payout txid, the shape a demo server writes ("sim-" and 32 hex digits): never a real 64-hex txid. */
function simTxid(dealId: number, kind: "release" | "refund"): string {
  let h = (2_166_136_261 ^ dealId) >>> 0;
  let out = "";
  for (let i = 0; out.length < 32; i++) {
    h = Math.imul(h ^ (kind.charCodeAt(i % kind.length) + i), 16_777_619) >>> 0;
    out += h.toString(16).padStart(8, "0");
  }
  return `sim-${out.slice(0, 32)}`;
}

/** deals.ts adminPayout for a seed: released and refunded deals were paid out (mined); #7's failed; #13's is unmined. */
function payoutOf(d: DealSeed): AdminPayoutDTO {
  const kind = d.status === "refunded" || d.status === "refunding" ? "refund" : "release";
  if (d.payout === "failed") return { kind, status: "failed", txid: null, abandonable: false };
  if (d.payout === "sent") return { kind, status: "sent", txid: simTxid(d.id, kind), abandonable: false };
  if (d.status === "released" || d.status === "refunded") return { kind, status: "confirmed", txid: simTxid(d.id, kind), abandonable: false };
  return { kind: null, status: "none", txid: null, abandonable: false };
}

/** GET /api/admin/deals in sample mode, newest first: one disputed (#10), one failed payout (#7), one unmined payout (#13), one late payment (#4). */
export const DASH_DEALS: AdminDealRow[] = [...DEAL_SEEDS].reverse().map((d) => ({
  id: d.id,
  status: d.status,
  kind: d.kind,
  priceZec: d.priceZec,
  feeZec: zec(feeOf(d.priceZec)),
  deliverBy: d.deliverBy,
  createdAt: d.createdAt,
  lateZat: d.lateZec ? String(zat(d.lateZec)) : "0",
  payout: payoutOf(d),
  ai: dealAi(d),
}));

// ---------- health (GET /api/admin/health) and Overpay credits (GET /api/admin/credits)

const OPEN_STATUSES: AdminDealRow["status"][] = ["funded", "awaiting_transfer", "in_progress", "delivered", "verified", "disputed", "releasing", "refunding"];
/** Held for open deals: #7 and #13 (releasing), #8, #10, #11. */
const OPEN_DEALS_ZAT = DEAL_SEEDS.filter((d) => OPEN_STATUSES.includes(d.status)).reduce((a, d) => a + zat(d.priceZec), 0);
/** The escrow wallet: open deals, #4's late payment (Kepil never sends it on its own), and the fees Kepil kept, less network fees. */
const ESCROW_SPENDABLE_ZAT = OPEN_DEALS_ZAT + zat("0.04") + FEES.reduce((a, f) => a + f.feeZat, 0) - 6 * 10_000;

const AI_CENTS = round4(AI_RUNS.reduce((a, r) => a + r.cents, 0));
/** Overpay credits: 50 USD loaded, less every AI run so far. */
const CREDIT_CENTS = round4(5000 - AI_CENTS);

/** All good: zecd 0 blocks behind, the escrow covers every open deal, Overpay answers. */
export const DASH_HEALTH: HealthDTO = {
  testnet: true,
  demo: false,
  network: "testnet",
  zecd: { ok: true, height: DASH_HEIGHT, lag: 0 },
  escrow: { ok: true, spendableZec: zec(ESCROW_SPENDABLE_ZAT), openDealsZec: zec(OPEN_DEALS_ZAT) },
  overpay: { ok: true, creditCents: CREDIT_CENTS },
};

/** A new server: zecd fine, an empty escrow, Overpay with its first 50 USD. */
export const DASH_HEALTH_EMPTY: HealthDTO = {
  ...DASH_HEALTH,
  escrow: { ok: true, spendableZec: "0", openDealsZec: "0" },
  overpay: { ok: true, creditCents: 5000 },
};

/** AI spend against Kepil fees: credits.ts creditsAdmin over the same runs and fee rows. */
function credits(runs: AiRun[], fees: DashIncomeItem[], balanceCents: number): AdminCreditsDTO {
  const base = structuredClone(adminCredits) as AdminCreditsDTO;
  const byKind: AdminCreditsDTO["ai"]["byKind"] = {};
  for (const r of runs) {
    const k = (byKind[r.kind] ??= { cents: 0, runs: 0 });
    k.cents = round4(k.cents + r.cents);
    k.runs++;
  }
  const feeZat = fees.reduce((a, i) => a + i.zat, 0);
  const priced = fees.filter((i) => Number(i.row.rate.zecUsd) > 0);
  const usd = priced.length
    ? round4(priced.reduce((a, i) => a + usdCents4(i.zat, Math.round(Number(i.row.rate.zecUsd) * 1_000_000)), 0))
    : null;
  const aiCents = round4(runs.reduce((a, r) => a + r.cents, 0));
  return {
    ...base,
    // Sample data: Overpay is the simulated client here (the tile says "Demo"), and there is no top-up address, so
    // nobody is shown a mainnet address to send real ZEC to.
    simulated: true,
    network: "mainnet",
    balanceCents,
    allowanceLeftCents: 1000,
    resetsAt: "2026-12-21T00:00:00Z",
    topUp: null,
    ai: { cents: aiCents, runs: runs.length, byKind },
    fees: { zat: String(feeZat), zec: zec(feeZat), usdCents: usd, deals: fees.length },
    aiShareOfFeesPct: usd ? Math.round((aiCents / usd) * 1000) / 10 : null,
    fetchedAt: new Date(NOW_MS).toISOString(),
  };
}

/** GET /api/admin/credits in sample mode: six AI runs (3 Esep, 3 deal terms) against four released deals' fees. */
export const DASH_CREDITS: AdminCreditsDTO = credits(AI_RUNS, INCOME.filter((i) => i.row.source === "deal_fee"), CREDIT_CENTS);
/** A new server: no AI runs, no fees (aiShareOfFeesPct null: "No released deals yet"). */
export const DASH_CREDITS_EMPTY: AdminCreditsDTO = credits([], [], 5000);

// ---------- the wallet check (GET /api/admin/reconcile)

/**
 * GET /api/admin/reconcile in sample mode (reconcile.ts): the ledger's pass income in the period against the
 * watch-only wallet. Kepil fees are left out (they stay in the escrow wallet). A period with a simulated payment
 * answers match null with reason "simulated" (no wallet holds it), as the server does; any other period matches.
 */
export function reconcileFor(q: { month: string } | { from: string; to: string }): ReconcileDTO {
  const month = "month" in q ? q.month : null;
  const from = month ? `${month}-01` : (q as { from: string }).from;
  const to = month ? `${month}-31` : (q as { to: string }).to;
  const own = incomeBetween(from, to).filter((i) => i.row.source !== "deal_fee");
  const ledgerZat = own.reduce((a, i) => a + i.zat, 0);
  const real = own.filter((i) => !i.row.simulated);
  const walletZat = real.reduce((a, i) => a + i.zat, 0);
  const simulated = real.length !== own.length;
  return {
    month,
    from,
    to,
    walletZat: String(walletZat),
    ledgerZat: String(ledgerZat),
    match: simulated ? null : true,
    diff: String(walletZat - ledgerZat),
    checkedAt: DASH_NOW,
    missing: [],
    extra: [],
    waitingForRate: [],
    waitingForPoll: [],
    walletOutputs: real.length,
    ledgerOutputs: own.length,
    reason: simulated ? "simulated" : null,
  };
}

/** The Esep page's wallet check for November (the Esep fixtures' month): a match, 30 outputs on both sides. */
export const DASH_RECONCILE_MATCH: ReconcileDTO = reconcileFor({ month: "2026-11" });

// ---------- the §6.9 fixtures

export const DASH_FIXTURE_NAMES = [
  "signin",
  "signin-refused",
  "overview",
  "overview-empty",
  "overview-complete",
  "plans",
  "plan-tray",
  "plan-tray-errors",
  "ledger",
  "ledger-sheet",
  "ledger-empty",
  "deals-needs-you",
  "deals-resolve-tray",
] as const;

export type DashFixtureName = (typeof DASH_FIXTURE_NAMES)[number];

export function isDashFixtureName(name: string): name is DashFixtureName {
  return (DASH_FIXTURE_NAMES as readonly string[]).includes(name);
}

/** The new-plan form's fields (§6.4), as POST /api/admin/plans names them. */
export type PlanField = "title" | "slug" | "priceKzt" | "periodDays" | "graceDays" | "maxPeriods" | "chatId";

export interface DashFixture {
  name: DashFixtureName;
  /** What the fixture shows, for people reading this file (the index has its own words in lib/flow/preview.ts). */
  shows: string;
  /** The frozen clock (ISO). */
  now: string;
  /** DASH_MONTHS' summaries, oldest first. */
  summaries: SummaryDTO[];
  health: HealthDTO;
  plans: AdminPlanDTO[];
  /** The ledger page's period (?from&to) and its rows, oldest first. */
  range: { from: string; to: string };
  ledger: DashLedgerRow[];
  /** The current month's rows: Latest payments and the checklist's "Get your first payment". */
  monthLedger: DashLedgerRow[];
  deals: AdminDealRow[];
  credits: AdminCreditsDTO;
  /** localStorage["qaqpa:esep:drafted"]: the checklist's fifth row. */
  esepDrafted: boolean;
  /** Sign-in: the error under the token input (401 → dashboard.refused). */
  signInError?: "unauthorized";
  /** Open on load: a receipt (the row with this `at`), the new-plan tray, or a resolve tray. */
  open?: { kind: "receipt"; at: string } | { kind: "plan-tray" } | { kind: "resolve"; dealId: number; action: "release" | "refund" };
  /** The new-plan tray's typed values. */
  planDraft?: { title: string; slug: string; priceKzt: string; periodDays: number | null; graceDays: number; maxPeriods: number };
  /** Errors under the tray's fields, worded as the server's 400 answers ("field: message"). */
  planErrors?: Partial<Record<PlanField, string>>;
}

const MONTH_RANGE = { from: `${DASH_MONTH}-01`, to: lastDayOf(DASH_MONTH) };

const BASE: Omit<DashFixture, "name" | "shows"> = {
  now: DASH_NOW,
  summaries: DASH_SUMMARIES,
  health: DASH_HEALTH,
  plans: DASH_PLANS,
  range: MONTH_RANGE,
  ledger: DASH_LEDGER_MONTH,
  monthLedger: DASH_LEDGER_MONTH,
  deals: DASH_DEALS,
  credits: DASH_CREDITS,
  esepDrafted: false,
};

const EMPTY: Omit<DashFixture, "name" | "shows"> = {
  ...BASE,
  summaries: DASH_SUMMARIES_EMPTY,
  health: DASH_HEALTH_EMPTY,
  plans: DASH_PLANS_PRACTICE_ONLY,
  ledger: [],
  monthLedger: [],
  deals: [],
  credits: DASH_CREDITS_EMPTY,
};

/** A slug with capitals and a space (the server's rule: lowercase letters, digits, dashes) and a zero price. */
const BAD_DRAFT = { title: "Insider KZ · weekly", slug: "Insider weekly", priceKzt: "0", periodDays: 7, graceDays: 1, maxPeriods: 12 };

export const DASH_FIXTURES: Record<DashFixtureName, DashFixture> = {
  signin: { ...EMPTY, name: "signin", shows: "Sign-in, with the sample data button" },
  "signin-refused": { ...EMPTY, name: "signin-refused", shows: "Sign-in refused: the token is wrong (401)", signInError: "unauthorized" },
  overview: {
    ...BASE,
    name: "overview",
    shows: "Six months of income, rising; the checklist at 4 of 5 (Esep not drafted yet)",
  },
  "overview-empty": {
    ...EMPTY,
    name: "overview-empty",
    shows: "No income yet: zero bars, the checklist at 1 of 5 (only the server watching the network)",
  },
  "overview-complete": {
    ...BASE,
    name: "overview-complete",
    shows: "Setup complete (Esep drafted): the health card takes the checklist's place",
    esepDrafted: true,
  },
  plans: { ...BASE, name: "plans", shows: "Plans with their Telegram and web links; the study group has no Telegram link yet" },
  "plan-tray": { ...BASE, name: "plan-tray", shows: "The new plan tray", open: { kind: "plan-tray" } },
  "plan-tray-errors": {
    ...BASE,
    name: "plan-tray-errors",
    shows: "The new plan tray, with the slug and price errors under their fields",
    open: { kind: "plan-tray" },
    planDraft: BAD_DRAFT,
    planErrors: { slug: "slug: lowercase letters, digits, dashes", priceKzt: "priceKzt: must be positive" },
  },
  ledger: {
    ...BASE,
    name: "ledger",
    shows: "18–20 Dec: one stale rate, one simulated payment, one from a transparent address, two Kepil fees",
    range: { ...DASH_LEDGER_RANGE },
    ledger: DASH_LEDGER,
  },
  "ledger-sheet": {
    ...BASE,
    name: "ledger-sheet",
    shows: "The receipt of the stale-rate payment, open beside the ledger",
    range: { ...DASH_LEDGER_RANGE },
    ledger: DASH_LEDGER,
    open: { kind: "receipt", at: DASH_RECEIPT_AT },
  },
  "ledger-empty": {
    ...BASE,
    name: "ledger-empty",
    shows: "No payments in June (before the first one)",
    range: { from: "2026-06-01", to: "2026-06-30" },
    ledger: [],
  },
  "deals-needs-you": { ...BASE, name: "deals-needs-you", shows: "Two need you: a dispute (Kepil #10) and a failed payout (#7); #13's payout is sent, not mined yet" },
  "deals-resolve-tray": {
    ...BASE,
    name: "deals-resolve-tray",
    shows: "The release tray for the dispute on Kepil #10",
    open: { kind: "resolve", dealId: DASH_DISPUTED_DEAL_ID, action: "release" },
  },
};

// Esep insights you can check (flow spec §6.7, R30; job E2): two to four facts computed in the browser from the
// payload Esep sent (GET /api/admin/esep/payload, the same object POST /api/admin/esep/report returns), never from
// the AI's text. Each one carries the link to its evidence, so the creator can check the figure in the ledger:
//   1. topPlan   the plan that brought the most pass income: "{plan}: {payments} of {total} payments"
//   2. renewals  "{renewals} of {payments} payments were renewals", linking the ledger filtered to them
//                (&source=pass&renewal=1): ledger rows carry the server's `renewal` flag (GET /api/admin/ledger), so
//                the ledger's totals line counts the same renewals
//   3. bestWeek  the week with the most income (from Monday, clamped to the period, so it matches the ledger)
//   4. limit     "{income} ₸ of the {limit} ₸ monthly limit ({pct}%)": the self-employed regime only
// Pure: no React, no storage, no clock. components/dashboard/esep-insights.tsx draws the cards.
//
// The server's payload is wider than lib/view-types.ts EsepPayload (read only here; see lib/fixtures/esep.ts):
// regime.monthly_limit_kzt is null outside self-employed, by_plan.price_kzt is null for "Kepil fees" and
// "Other income", payments[] has no `renewal` (computed.renewals counts them; the ledger rows carry the flag). So this
// file reads only the fields every payload has and treats the rest as optional.

import { formatKzt } from "@/lib/format";
import type { Lang } from "@/lib/i18n";
import type { EsepPayload } from "@/lib/view-types";

/** by_plan rows that are not a plan (packages/core/src/esep.ts buildEsepPayload names them in English). */
export const ESEP_NOT_PLANS: readonly string[] = ["Kepil fees", "Other income"];

/** The ledger tab; its filters live in the URL (§6.5: ?from&to&source). */
export const LEDGER_PATH = "/dashboard/ledger";
/** Where the regime limits are explained (how-it-works, section "esep"). */
export const LIMIT_HREF = "/how-it-works#esep";

/** The fields the insights read, as the server sends them. Any EsepPayload fits. */
export interface InsightPayload {
  period: { from: string; to: string };
  regime: { id: EsepPayload["regime"]["id"]; rate: number; monthly_limit_kzt?: number | null };
  computed: Pick<EsepPayload["computed"], "income_kzt" | "payments" | "renewals">;
  by_plan: { plan: string; payments: number; income_kzt: number }[];
  by_week: { week: string; income_kzt: number }[];
}

export type EsepInsight =
  | { kind: "topPlan"; plan: string; payments: number; total: number; incomeKzt: number; href: string }
  | { kind: "renewals"; renewals: number; payments: number; pct: number; href: string }
  | { kind: "bestWeek"; week: string; from: string; to: string; incomeKzt: number; href: string }
  | { kind: "limit"; incomeKzt: number; limitKzt: number; pct: number; href: string };

export type EsepInsightKind = EsepInsight["kind"];

/** At most this many cards (§6.7: 2–4). */
export const MAX_INSIGHTS = 4;

const DAY = 86_400_000;

/** "2026-W47" → its Monday and Sunday, "2026-11-16" and "2026-11-22" (ISO 8601 weeks, as esep.ts isoWeek). */
export function isoWeekDays(week: string): { monday: string; sunday: string } {
  const [y, w] = week.split("-W").map(Number);
  const jan4 = Date.UTC(y, 0, 4);
  const monday = jan4 - ((new Date(jan4).getUTCDay() || 7) - 1) * DAY + (w - 1) * 7 * DAY;
  const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);
  return { monday: day(monday), sunday: day(monday + 6 * DAY) };
}

/**
 * The days of an ISO week inside the period. The payload's by_week counts only the period's payments, so a week
 * that starts in the month before is cut at the 1st: the ledger over these days gives the same total.
 */
export function weekInPeriod(week: string, period: { from: string; to: string }): { from: string; to: string } {
  const { monday, sunday } = isoWeekDays(week);
  return { from: monday < period.from ? period.from : monday, to: sunday > period.to ? period.to : sunday };
}

/**
 * "/dashboard/ledger?from=2026-11-01&to=2026-11-30&source=pass&plan=Insider" (dates are Almaty days, inclusive);
 * `renewal` adds "&renewal=1", the ledger's renewals-only filter (components/dashboard/ledger-page.tsx).
 */
export function ledgerHref(q: { from: string; to: string; source?: "pass" | "deal_fee" | "other"; plan?: string; renewal?: boolean }): string {
  const s = new URLSearchParams({ from: q.from, to: q.to });
  if (q.source) s.set("source", q.source);
  if (q.plan) s.set("plan", q.plan);
  if (q.renewal) s.set("renewal", "1");
  return `${LEDGER_PATH}?${s.toString()}`;
}

/** A share in whole percent, never "100%" for less than all and never "0%" for more than none. */
export function sharePct(part: number, whole: number): number {
  if (!(whole > 0) || !(part > 0)) return 0;
  if (part >= whole) return Math.round((part / whole) * 100);
  return Math.min(99, Math.max(1, Math.round((part / whole) * 100)));
}

/** The plan with the most pass income; ties go to more payments, then to the name (stable). Null without one. */
export function topPlan(p: Pick<InsightPayload, "by_plan">): InsightPayload["by_plan"][number] | null {
  let best: InsightPayload["by_plan"][number] | null = null;
  for (const r of p.by_plan) {
    if (ESEP_NOT_PLANS.includes(r.plan) || !(r.payments > 0)) continue;
    if (!best || r.income_kzt > best.income_kzt || (r.income_kzt === best.income_kzt && (r.payments > best.payments || (r.payments === best.payments && r.plan < best.plan)))) best = r;
  }
  return best;
}

/** The week with the most income (the earlier one on a tie). Null when no week has income. */
export function bestWeek(p: Pick<InsightPayload, "by_week">): InsightPayload["by_week"][number] | null {
  let best: InsightPayload["by_week"][number] | null = null;
  for (const w of p.by_week) if (w.income_kzt > 0 && (!best || w.income_kzt > best.income_kzt)) best = w;
  return best;
}

/**
 * The insights for one payload, in the §6.7 order. Each is shown only when it says something:
 *   topPlan   a plan with at least one pass payment;
 *   renewals  at least one pass payment (0 renewals is a fact worth seeing too);
 *   bestWeek  income in two or more weeks (with one week, "best" says nothing);
 *   limit     a regime with a monthly limit (self-employed).
 * A period with no income gives none (the page has nothing to draft then).
 */
export function esepInsights(p: InsightPayload): EsepInsight[] {
  const out: EsepInsight[] = [];
  const { from, to } = p.period;
  const c = p.computed;

  const top = topPlan(p);
  if (top) {
    out.push({
      kind: "topPlan",
      plan: top.plan,
      payments: top.payments,
      total: Math.max(c.payments, top.payments),
      incomeKzt: top.income_kzt,
      href: ledgerHref({ from, to, source: "pass", plan: top.plan }),
    });
  }

  if (c.payments > 0) {
    const renewals = Math.min(Math.max(0, c.renewals), c.payments);
    out.push({
      kind: "renewals",
      renewals,
      payments: c.payments,
      pct: sharePct(renewals, c.payments),
      href: ledgerHref({ from, to, source: "pass", renewal: true }),
    });
  }

  const weeksWithIncome = p.by_week.filter((w) => w.income_kzt > 0).length;
  const best = weeksWithIncome >= 2 ? bestWeek(p) : null;
  if (best) {
    const days = weekInPeriod(best.week, p.period);
    out.push({ kind: "bestWeek", week: best.week, from: days.from, to: days.to, incomeKzt: best.income_kzt, href: ledgerHref(days) });
  }

  const limit = p.regime.monthly_limit_kzt;
  if (typeof limit === "number" && limit > 0) {
    out.push({ kind: "limit", incomeKzt: c.income_kzt, limitKzt: limit, pct: sharePct(c.income_kzt, limit), href: LIMIT_HREF });
  }

  return out.slice(0, MAX_INSIGHTS);
}

// ---------- tenge in the reader's language

/**
 * formatKzt with the decimal mark of the reader's language: English writes tiyn after a dot ("86 499.38 ₸", so
 * "157.57 ₸" is never read as 15 757), Russian and Kazakh after a comma ("86 499,38 ₸"). Digits are grouped by a
 * narrow no-break space in every language, as formatKzt does; whole tenge are the same everywhere.
 */
export function formatKztIn(lang: Lang, kzt: string | number | null | undefined, opts: { tiyn?: boolean } = {}): string {
  return formatKzt(kzt, { ...opts, lang });
}

// ---------- tenge amounts in the AI's text

/** Spaces a writer may group digits with: plain, no-break, narrow no-break, thin. */
const GROUP = "[ \\u00A0\\u202F\\u2009]";
/**
 * A tenge amount with its unit, as the AI (or the server's template) may write it in each language. English groups
 * with commas (or spaces) and has a decimal dot; Russian and Kazakh group with spaces and have a decimal comma (a dot
 * is read as decimal too, never as grouping). English text may still carry the server's Russian-style "1 046 869,09 ₸":
 * a comma and exactly two digits right before the unit are tiyn there. The amount must not follow a digit, a dot or a
 * comma, so a figure is never split in the middle, and anything that doesn't parse whole is left exactly as written.
 */
const KZT_IN_TEXT: Record<"en" | "other", RegExp> = {
  en: new RegExp(`(?<![\\d.,])(\\d{1,3}(?:(?:,|${GROUP})\\d{3})+|\\d+)(?:\\.(\\d{1,2})|,(\\d{2}))?${GROUP}?(?:₸|KZT\\b)`, "g"),
  other: new RegExp(`(?<![\\d.,])(\\d{1,3}(?:${GROUP}\\d{3})+|\\d+)(?:[.,](\\d{1,2}))?${GROUP}?(?:₸|KZT\\b)`, "g"),
};

/**
 * Every tenge amount in a text written the way the screen writes tenge (formatKztIn: "81 712,90 ₸" in RU and KK,
 * "81 712.90 ₸" in EN, "66 000 ₸"), so the AI's sentences and the figures, formula and tree around them read alike:
 * EN "81,712.90 ₸" and "81712.9 KZT" both become "81 712.90 ₸". Only the format changes, never the value (the server has already checked every tenge amount
 * against the payload). Whole tenge stay whole; tiyn show when there are any.
 */
export function kztInText(text: string, lang: Lang): string {
  return text.replace(KZT_IN_TEXT[lang === "en" ? "en" : "other"], (all, int: string, frac: string | undefined, comma: unknown) => {
    // English has a third group (tiyn after a comma); in RU and KK the fourth argument is the match's offset.
    const n = Number(`${int.replace(/[^\d]/g, "")}.${frac ?? (typeof comma === "string" ? comma : "0")}`);
    if (!Number.isFinite(n)) return all;
    return formatKztIn(lang, n, { tiyn: !Number.isInteger(n) });
  });
}

/**
 * The tax line as code computed it, for the formula under the tax amount: "{base} ₸ × {rate}% = {tax} ₸".
 * Base and tax are the payload's own numbers (the server's computeTax, rounded half up to the tiyn); the rate is
 * regime.rate (0.04 → 4). Null in "Ledger only" (rate 0): the tax box says no tax is computed instead.
 */
export function taxFormula(p: Pick<EsepPayload, "computed"> & { regime: { rate: number } }): { baseKzt: number; ratePct: number; taxKzt: number } | null {
  if (!(p.regime.rate > 0)) return null;
  return { baseKzt: p.computed.income_kzt, ratePct: Math.round(p.regime.rate * 10_000) / 100, taxKzt: p.computed.tax_kzt };
}

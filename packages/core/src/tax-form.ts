// Draft of Kazakhstan's form 910.00 (simplified declaration, sole proprietors) from the ledger. Code only: no AI call.
// Layout: the form in force for 2026 (Order of the Minister of Finance no. 695 of 12 Nov 2025, appendix 27, read through
// an accounting publisher's copy of the rules; docs/spec/ai-and-tax.md §2a). Lines 910.00.001 to 004 and appendix 910.01
// come from the ledger. Lines 005 to 010 are the proprietor's own social payments: the ledger knows nothing about them,
// so they stay empty and say so. Nothing is filed anywhere: the person copies the figures into the tax office's portal.
import type { Ctx } from "./ports.ts";
import { AppError } from "./common.ts";
import { almatyDate } from "./money.ts";
import { incomeItems } from "./ledger.ts";
import { computeTax, REGIMES, type TaxFlag } from "./tax-kz.ts";

/** The first year this layout applies to; earlier years used another form. */
export const FORM_910_FIRST_YEAR = 2026;
/** The local council may move the 4% base rate by up to half either way. */
export const FORM_910_RATE_BPS = { min: 200, max: 600 } as const;

export type Form910LineCode =
  | "910.00.001" | "910.00.002" | "910.00.003" | "910.00.004" | "910.00.005"
  | "910.00.006" | "910.00.007" | "910.00.008" | "910.00.009" | "910.00.010";

/** valueKzt null: the ledger cannot know it, the person fills it in. Whole tenge. */
export interface Form910Line { code: Form910LineCode; valueKzt: number | null; source: "ledger" | "computed" | "you" }

export interface Form910 {
  form: "910.00";
  year: number;
  half: 1 | 2;
  from: string; to: string;
  /** False while the half-year still runs: the figures will grow. */
  closed: boolean;
  testnet: boolean;
  rate: number;                                   // 0.04
  payments: number;
  months: { month: string; incomeKzt: number }[]; // all six, zeros included; sums to line 001
  lines: Form910Line[];
  /** Appendix 910.01 for one place of business: columns G to L. */
  appendix: { rate: number; incomeKzt: number; sharePct: number; reductionKzt: number; baseKzt: number; taxKzt: number };
  /** Filing and payment days, moved to Monday from a weekend (public holidays are not checked). */
  due: { file: string; pay: string };
  flags: TaxFlag[];
}

/** "YYYY-MM-DD", or the Monday after it when it falls on a weekend. */
function workday(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  const add = d.getUTCDay() === 6 ? 2 : d.getUTCDay() === 0 ? 1 : 0;
  d.setUTCDate(d.getUTCDate() + add);
  return d.toISOString().slice(0, 10);
}

/** The half-year a date falls in. */
export function halfOf(date: string): { year: number; half: 1 | 2 } {
  return { year: Number(date.slice(0, 4)), half: Number(date.slice(5, 7)) <= 6 ? 1 : 2 };
}

/** Round half up to whole tenge. */
const whole = (tiyn: number) => Math.floor((tiyn + 50) / 100);

export function buildForm910(ctx: Ctx, p: { year: number; half: 1 | 2; rateBps?: number }): Form910 {
  if (!Number.isInteger(p.year) || p.year < FORM_910_FIRST_YEAR || p.year > 2100 || (p.half !== 1 && p.half !== 2)) {
    throw new AppError("invalid", `Form 910.00 is drafted for half-years from ${FORM_910_FIRST_YEAR}`);
  }
  const rateBps = p.rateBps ?? REGIMES.simplified.rateBps;
  if (!Number.isInteger(rateBps) || rateBps < FORM_910_RATE_BPS.min || rateBps > FORM_910_RATE_BPS.max) {
    throw new AppError("invalid", "The rate must be between 2% and 6%");
  }
  const today = almatyDate(ctx.clock.now());
  const first = p.half === 1 ? 1 : 7;
  const monthIds = Array.from({ length: 6 }, (_, i) => `${p.year}-${String(first + i).padStart(2, "0")}`);
  const from = `${monthIds[0]}-01`, to = p.half === 1 ? `${p.year}-06-30` : `${p.year}-12-31`;
  if (from > today) throw new AppError("invalid", "This half-year has not started yet");

  const items = incomeItems(ctx, from, to);
  const perMonth = new Map(monthIds.map((m) => [m, 0]));
  for (const i of items) perMonth.set(i.date.slice(0, 7), (perMonth.get(i.date.slice(0, 7)) ?? 0) + i.tiyn);
  // The declaration is in whole tenge. Months are rounded first and added up, so the sheet's own column sums to line 001.
  const months = [...perMonth].map(([month, tiyn]) => ({ month, incomeKzt: whole(tiyn) }));
  const income = months.reduce((a, m) => a + m.incomeKzt, 0);
  const yearToDateTiyn = p.half === 1 ? undefined : incomeItems(ctx, `${p.year}-01-01`, to).reduce((a, i) => a + i.tiyn, 0);
  const tax = computeTax("simplified", income * 100, {
    rateBps, yearToDateTiyn, anyStaleRate: items.some((i) => i.stale), testnet: ctx.cfg.NETWORK === "testnet",
  });
  const taxKzt = whole(tax.taxTiyn);
  const you = (code: Form910LineCode): Form910Line => ({ code, valueKzt: null, source: "you" });

  return {
    form: "910.00", year: p.year, half: p.half, from, to,
    closed: today > to,
    testnet: ctx.cfg.NETWORK === "testnet",
    rate: rateBps / 10_000,
    payments: items.length,
    months,
    lines: [
      { code: "910.00.001", valueKzt: income, source: "ledger" },
      // Pay of employees above the yearly threshold: the ledger has no employees, so 0 until the person says otherwise.
      { code: "910.00.002", valueKzt: 0, source: "you" },
      { code: "910.00.003", valueKzt: income, source: "computed" },
      { code: "910.00.004", valueKzt: taxKzt, source: "computed" },
      you("910.00.005"), you("910.00.006"), you("910.00.007"), you("910.00.008"), you("910.00.009"), you("910.00.010"),
    ],
    appendix: { rate: rateBps / 10_000, incomeKzt: income, sharePct: 100, reductionKzt: 0, baseKzt: income, taxKzt },
    due: p.half === 1
      ? { file: workday(`${p.year}-08-15`), pay: workday(`${p.year}-08-25`) }
      : { file: workday(`${p.year + 1}-02-15`), pay: workday(`${p.year + 1}-02-25`) },
    flags: tax.flags,
  };
}

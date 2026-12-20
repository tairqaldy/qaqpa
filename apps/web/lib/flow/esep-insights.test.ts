import { describe, expect, it } from "vitest";
import { ESEP_FIXTURES, esepParams, esepPayloadFor } from "@/lib/fixtures/esep";
import {
  bestWeek,
  esepInsights,
  isoWeekDays,
  formatKztIn,
  kztInText,
  LEDGER_PATH,
  LIMIT_HREF,
  ledgerHref,
  MAX_INSIGHTS,
  sharePct,
  taxFormula,
  topPlan,
  weekInPeriod,
  type EsepInsight,
  type InsightPayload,
} from "./esep-insights";

const NOV = { from: "2026-11-01", to: "2026-11-30" };

/** November 2026 on the simplified declaration (the §6.9 esep-report fixture). */
const november = ESEP_FIXTURES["esep-report"].payload as unknown as InsightPayload;
/** The same month as self-employed: the regime with a monthly limit. */
const selfEmployed = esepPayloadFor(esepParams("en", NOV, "self_employed")) as unknown as InsightPayload;

const byKind = <K extends EsepInsight["kind"]>(list: EsepInsight[], kind: K) => list.find((i): i is Extract<EsepInsight, { kind: K }> => i.kind === kind);

function payload(over: Omit<Partial<InsightPayload>, "computed"> & { computed?: Partial<InsightPayload["computed"]> } = {}): InsightPayload {
  return {
    period: over.period ?? NOV,
    regime: over.regime ?? { id: "simplified", rate: 0.04, monthly_limit_kzt: null },
    computed: { income_kzt: 10_000, payments: 5, renewals: 2, ...over.computed },
    by_plan: over.by_plan ?? [
      { plan: "Insider", payments: 4, income_kzt: 8_000 },
      { plan: "Kepil fees", payments: 1, income_kzt: 2_000 },
    ],
    by_week: over.by_week ?? [
      { week: "2026-W45", income_kzt: 6_000 },
      { week: "2026-W46", income_kzt: 4_000 },
    ],
  };
}

/** Every ledger link names the period it covers. */
function expectLedgerRange(href: string, from: string, to: string) {
  expect(href.startsWith(`${LEDGER_PATH}?`)).toBe(true);
  const q = new URL(href, "http://x").searchParams;
  expect(q.get("from")).toBe(from);
  expect(q.get("to")).toBe(to);
  expect(href).toContain("from=");
  expect(href).toContain("to=");
}

describe("esepInsights on the November fixture", () => {
  const list = esepInsights(november);

  it("lists top plan, renewals and best week in the §6.7 order, and no limit on the simplified declaration", () => {
    expect(list.map((i) => i.kind)).toEqual(["topPlan", "renewals", "bestWeek"]);
  });

  it("top plan: the plan with the most pass income, its payments of all pass payments, with the plan in the link", () => {
    const top = byKind(list, "topPlan")!;
    expect(top).toMatchObject({ plan: "Insider KZ", payments: 29, total: 30, incomeKzt: 66_000 });
    expectLedgerRange(top.href, NOV.from, NOV.to);
    const q = new URL(top.href, "http://x").searchParams;
    expect(q.get("source")).toBe("pass");
    expect(q.get("plan")).toBe("Insider KZ");
  });

  it("renewals: computed.renewals of computed.payments, with the share, linked to the ledger's renewals", () => {
    const r = byKind(list, "renewals")!;
    expect(r).toMatchObject({ renewals: 18, payments: 30, pct: 60 });
    expectLedgerRange(r.href, NOV.from, NOV.to);
    const q = new URL(r.href, "http://x").searchParams;
    expect(q.get("source")).toBe("pass");
    expect(q.get("renewal")).toBe("1");
    expect(q.get("plan")).toBeNull();
  });

  it("best week: the week with the most income, linked to its Monday–Sunday", () => {
    const w = byKind(list, "bestWeek")!;
    expect(w).toMatchObject({ week: "2026-W47", from: "2026-11-16", to: "2026-11-22", incomeKzt: 29_000 });
    expectLedgerRange(w.href, "2026-11-16", "2026-11-22");
  });

  it("the payload's own numbers add up the way the cards say", () => {
    const pass = november.by_plan.filter((r) => r.plan !== "Kepil fees" && r.plan !== "Other income");
    expect(pass.reduce((a, r) => a + r.payments, 0)).toBe(november.computed.payments);
  });
});

describe("the limit card", () => {
  it("shows for self-employed: income of the monthly limit, linked to how it works", () => {
    const list = esepInsights(selfEmployed);
    expect(list.map((i) => i.kind)).toEqual(["topPlan", "renewals", "bestWeek", "limit"]);
    const l = byKind(list, "limit")!;
    expect(l).toMatchObject({ incomeKzt: 81_712.9, limitKzt: 1_297_500, pct: 6, href: LIMIT_HREF });
    expect(LIMIT_HREF).toBe("/how-it-works#esep");
  });

  it("does not show without a limit (null or absent)", () => {
    expect(byKind(esepInsights(payload({ regime: { id: "simplified", rate: 0.04, monthly_limit_kzt: null } })), "limit")).toBeUndefined();
    expect(byKind(esepInsights(payload({ regime: { id: "general", rate: 0 } })), "limit")).toBeUndefined();
  });

  it("says 100% and more when the limit is passed", () => {
    const l = byKind(esepInsights(payload({ regime: { id: "self_employed", rate: 0.04, monthly_limit_kzt: 1000 }, computed: { income_kzt: 1500 } })), "limit")!;
    expect(l.pct).toBe(150);
  });
});

describe("when an insight has nothing to say", () => {
  it("a period with no income gives no insight", () => {
    const empty = ESEP_FIXTURES["esep-no-income"].payload as unknown as InsightPayload;
    expect(esepInsights(empty)).toEqual([]);
  });

  it("Kepil fees and other income are never the top plan", () => {
    const p = payload({
      computed: { payments: 0, renewals: 0, income_kzt: 5000 },
      by_plan: [
        { plan: "Kepil fees", payments: 3, income_kzt: 4000 },
        { plan: "Other income", payments: 1, income_kzt: 1000 },
      ],
    });
    expect(topPlan(p)).toBeNull();
    expect(esepInsights(p).map((i) => i.kind)).toEqual(["bestWeek"]);
  });

  it("one week with income is not a 'best' week", () => {
    const p = payload({ by_week: [{ week: "2026-W45", income_kzt: 10_000 }, { week: "2026-W46", income_kzt: 0 }] });
    expect(byKind(esepInsights(p), "bestWeek")).toBeUndefined();
  });

  it("no pass payment: no renewals card", () => {
    expect(byKind(esepInsights(payload({ computed: { payments: 0, renewals: 0 } })), "renewals")).toBeUndefined();
  });

  it("zero renewals still shows, as 0%", () => {
    const r = byKind(esepInsights(payload({ computed: { payments: 5, renewals: 0 } })), "renewals")!;
    expect(r).toMatchObject({ renewals: 0, payments: 5, pct: 0 });
  });

  it("never more than four", () => {
    expect(esepInsights(selfEmployed).length).toBeLessThanOrEqual(MAX_INSIGHTS);
  });
});

describe("ties and edges", () => {
  it("top plan: a tie on income goes to more payments", () => {
    const p = payload({
      by_plan: [
        { plan: "A", payments: 2, income_kzt: 4000 },
        { plan: "B", payments: 4, income_kzt: 4000 },
      ],
    });
    expect(topPlan(p)?.plan).toBe("B");
  });

  it("best week: a tie goes to the earlier week", () => {
    expect(bestWeek({ by_week: [{ week: "2026-W45", income_kzt: 5 }, { week: "2026-W46", income_kzt: 5 }] })?.week).toBe("2026-W45");
  });

  it("a week that starts in the month before is cut at the 1st, so the ledger total matches by_week", () => {
    expect(isoWeekDays("2026-W44")).toEqual({ monday: "2026-10-26", sunday: "2026-11-01" });
    expect(weekInPeriod("2026-W44", NOV)).toEqual({ from: "2026-11-01", to: "2026-11-01" });
    expect(weekInPeriod("2026-W49", NOV)).toEqual({ from: "2026-11-30", to: "2026-11-30" });
    const p = payload({ by_week: [{ week: "2026-W44", income_kzt: 9000 }, { week: "2026-W46", income_kzt: 1000 }] });
    const w = byKind(esepInsights(p), "bestWeek")!;
    expectLedgerRange(w.href, "2026-11-01", "2026-11-01");
  });

  it("ISO weeks across a year end", () => {
    expect(isoWeekDays("2026-W53")).toEqual({ monday: "2026-12-28", sunday: "2027-01-03" });
    expect(isoWeekDays("2027-W01")).toEqual({ monday: "2027-01-04", sunday: "2027-01-10" });
  });

  it("ledgerHref encodes the plan's title", () => {
    const href = ledgerHref({ from: "2026-11-01", to: "2026-11-30", source: "pass", plan: "Insider KZ · forever & more" });
    expect(new URL(href, "http://x").searchParams.get("plan")).toBe("Insider KZ · forever & more");
    expect(href).not.toContain(" ");
  });

  it("sharePct never rounds a part to 0% or to 100%", () => {
    expect(sharePct(1, 1000)).toBe(1);
    expect(sharePct(999, 1000)).toBe(99);
    expect(sharePct(1000, 1000)).toBe(100);
    expect(sharePct(0, 1000)).toBe(0);
    expect(sharePct(5, 0)).toBe(0);
  });
});

describe("taxFormula", () => {
  it("reads base, rate and tax from the payload: base × rate% = tax", () => {
    const f = taxFormula(ESEP_FIXTURES["esep-report"].payload)!;
    expect(f).toEqual({ baseKzt: 81_712.9, ratePct: 4, taxKzt: 3268.52 });
    // the server's computeTax: tiyn, rounded half up
    expect(Math.floor((Math.round(f.baseKzt * 100) * f.ratePct * 100 + 5000) / 10_000) / 100).toBe(f.taxKzt);
  });

  it("is null in 'Ledger only'", () => {
    const general = esepPayloadFor(esepParams("en", NOV, "general"));
    expect(taxFormula(general)).toBeNull();
  });
});

describe("formatKztIn", () => {
  it("puts tiyn after a dot in English and after a comma in Russian and Kazakh; whole tenge are the same", () => {
    expect(formatKztIn("en", 86499.38, { tiyn: true })).toBe("86\u202F499.38\u00A0₸");
    expect(formatKztIn("ru", 86499.38, { tiyn: true })).toBe("86\u202F499,38\u00A0₸");
    expect(formatKztIn("kk", "157.57", { tiyn: true })).toBe("157,57\u00A0₸");
    expect(formatKztIn("en", 2000)).toBe("2\u202F000\u00A0₸");
  });
});

describe("kztInText", () => {
  // formatKzt's spaces: narrow no-break (U+202F) between digit groups, no-break (U+00A0) before the unit
  const k = (s: string) => s.replace(/(\d) (?=\d)/g, "$1\u202F").replace(/ ₸/g, "\u00A0₸");

  it("writes English amounts the way the screen does (a decimal dot, so 157.57 ₸ is never read as 15 757)", () => {
    expect(kztInText("November 2026: 81,712.90 ₸ of income", "en")).toBe(k("November 2026: 81 712.90 ₸ of income"));
    expect(kztInText("set aside 3,268.52 ₸ for tax", "en")).toBe(k("set aside 3 268.52 ₸ for tax"));
    expect(kztInText("Insider KZ: 66,000 ₸ from 29 payments", "en")).toBe(k("Insider KZ: 66 000 ₸ from 29 payments"));
    expect(kztInText("Other: 712.90 ₸; limit 1,297,500 ₸", "en")).toBe(k("Other: 712.90 ₸; limit 1 297 500 ₸"));
    expect(kztInText("Income for the period: 81712.9 KZT", "en")).toBe(k("Income for the period: 81 712.90 ₸"));
    expect(kztInText("66,000.00 ₸", "en")).toBe(k("66 000 ₸"));
  });

  it("reads the server's Russian-style tiyn in English text (a comma and two digits before the unit)", () => {
    expect(kztInText("income 1 046 869,09 ₸", "en")).toBe(k("income 1 046 869.09 ₸"));
    expect(kztInText("81 712,90 ₸", "en")).toBe(k("81 712.90 ₸"));
    expect(kztInText("41,874.76 ₸", "en")).toBe(k("41 874.76 ₸"));
    expect(kztInText("1,046 ₸", "en")).toBe(k("1 046 ₸"));
    expect(kztInText("66 000 ₸", "en")).toBe(k("66 000 ₸"));
    expect(kztInText("12,5 ₸", "en")).toBe("12,5 ₸");
  });

  it("keeps Russian and Kazakh amounts (and normalises their spaces)", () => {
    expect(kztInText("Ноябрь 2026: доход 81\u00A0712,90 ₸", "ru")).toBe(k("Ноябрь 2026: доход 81 712,90 ₸"));
    expect(kztInText("табыс 81 712.9 ₸", "kk")).toBe(k("табыс 81 712,90 ₸"));
    expect(kztInText("в 2026 году 29 000 ₸", "ru")).toBe(k("в 2026 году 29 000 ₸"));
    // Whole tenge stay whole (the match's offset is never read as tiyn).
    expect(kztInText("итого: 66 000 ₸ и 2000 ₸", "ru")).toBe(k("итого: 66 000 ₸ и 2 000 ₸"));
  });

  it("leaves everything that isn't a whole tenge amount alone", () => {
    for (const [text, lang] of [
      ["4% of the base; form 910.00 twice a year; 30 / 12 / 18", "en"],
      ["3268.515 ₸", "en"],
      ["0.2657 TAZ", "ru"],
      ["", "kk"],
    ] as const) {
      expect(kztInText(text, lang)).toBe(text);
    }
  });

  it("never changes a value", () => {
    const value = (s: string) => Number(s.replace(/[^\d,.]/g, "").replace(",", "."));
    for (const n of [0, 5, 712.9, 2000, 66_000, 81_712.9, 1_297_500, 3268.52]) {
      const en = n.toLocaleString("en-US", { minimumFractionDigits: Number.isInteger(n) ? 0 : 2 });
      expect(value(kztInText(`${en} ₸`, "en"))).toBe(n);
    }
  });
});

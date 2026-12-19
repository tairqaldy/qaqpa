import { describe, expect, it } from "vitest";
import { checkEsepNumbers, type EsepReportT } from "../src/esep.ts";

// The numbers the model was given: 12500.5 income, 500.02 tax, a 2000 plan, a 1297500 monthly limit, 3 payments.
const payload: Record<string, unknown> = {
  computed: { income_kzt: 12500.5, income_zec: 0.0632762, tax_kzt: 500.02, payments: 3, new_passes: 2, renewals: 1,
    active_members_end: 2, other_income_kzt: 0, deal_fees_kzt: 500, flags: [] },
  regime: { id: "self_employed", label: "Self-employed (4%)", rate: 0.04, monthly_limit_kzt: 1297500, filing: "app" },
  by_plan: [{ plan: "Gold", price_kzt: 2000, payments: 3, income_kzt: 6000 }],
  by_week: [{ week: "2026-W49", income_kzt: 12500.5 }],
};

const report = (text: string, where: "summary" | "headline" | "highlights" | "explanation" = "summary"): EsepReportT => ({
  headline: where === "headline" ? text : "Report",
  summary: where === "summary" ? text : "",
  highlights: where === "highlights" ? [text] : [],
  tax: { base_kzt: 12500.5, tax_kzt: 500.02, regime_label: "Self-employed (4%)", explanation: where === "explanation" ? text : "" },
  flags: [], next_steps: [], disclaimer: "Draft for your accountant.",
});
const check = (text: string, where?: Parameters<typeof report>[1]) => checkEsepNumbers(report(text, where), payload);

describe("checkEsepNumbers: tenge amounts in the text", () => {
  it.each([
    // English
    ["You earned 12,500.50 KZT this month.", "en: comma groups, dot decimal"],
    ["Gold costs 2,000 KZT a month.", "en: 2,000 is two thousand, not 2.0"],
    ["Gold brought in KZT 6,000.", "en: KZT before the number"],
    ["Gold brought in KZT6000.", "en: KZT before, no space"],
    ["The plan price is ₸2,000.", "en: ₸ before, no space"],
    ["Tax is 500.02 tenge.", "en: tenge after"],
    ["Gold: 2,000 Tenge.", "en: capital Tenge"],
    ["Income 2000KZT.", "en: KZT after, no space"],
    ["The monthly limit is 1,297,500 KZT.", "en: several groups"],
    ["About 12,501 KZT after rounding.", "en: rounded payload number"],
    // Russian
    ["За период получено 12 500,50 ₸.", "ru: space groups, comma decimal"],
    ["Получено 12\u00a0500,5 тенге.", "ru: NBSP group"],
    ["Налог: 500,02 тг.", "ru: тг followed by a dot"],
    ["Цена плана 2\u202f000 ₸ в месяц.", "ru: narrow NBSP group"],
    ["Gold принёс 6000 Тенге.", "ru: capital Тенге"],
    ["Лимит 1 297 500 ₸ в месяц.", "ru: several space groups"],
    // Kazakh
    ["Кезеңде 12 500,5 теңге алынды.", "kk: теңге after"],
    ["Gold 6\u2009000 теңгеден түсті.", "kk: thin space group, inflected теңгеден"],
    ["Жоспар бағасы ₸ 2 000.", "kk: ₸ before, with a space"],
    ["Салық 500,02 ₸ құрады.", "kk: ₸ after, comma decimal"],
  ])("accepts %s (%s)", (text) => {
    expect(check(text)).toBeNull();
  });

  it.each([
    // English
    ["You earned 999999 tenge.", 999999, "en: tenge after"],
    ["You earned KZT 999999.", 999999, "en: KZT before"],
    ["You earned KZT999999.", 999999, "en: KZT before, no space"],
    ["You earned ₸999,999.", 999999, "en: ₸ before, comma group"],
    ["You earned 999,999.99 KZT.", 999999.99, "en: group and decimal"],
    ["You earned 2,001 Tenge.", 2001, "en: capital Tenge"],
    // Russian
    ["Получено 999 999 ₸.", 999999, "ru: space group"],
    ["Получено 999\u00a0999 тенге.", 999999, "ru: NBSP group"],
    ["Налог 777 тг.", 777, "ru: тг followed by a dot"],
    ["Получено 999 999,99 ₸.", 999999.99, "ru: comma decimal"],
    // Kazakh
    ["Кезеңде 999 999 теңге алынды.", 999999, "kk: теңге after"],
    ["Кезеңде 999\u202f999 теңгеге жетті.", 999999, "kk: narrow NBSP, inflected теңгеге"],
    ["Табыс ₸ 999 999.", 999999, "kk: ₸ before, with a space"],
  ])("rejects %s", (text, n) => {
    expect(check(text)).toBe(`number ${n} not in payload`);
  });

  it("checks the headline, highlights and tax explanation too", () => {
    expect(check("Income: KZT 999,999", "headline")).toBe("number 999999 not in payload");
    expect(check("Gold: 7 000 ₸", "highlights")).toBe("number 7000 not in payload");
    expect(check("Салық 600 теңге.", "explanation")).toBe("number 600 not in payload");
    expect(check("Gold: 6,000 KZT", "highlights")).toBeNull();
  });

  it.each([
    "Tax is 4% of income in 2026; 3 payments, 2 new and 1 renewal.",
    "Period 2026-12-01 to 2026-12-31, week 2026-W49, 0.0632762 ZEC received.",
    "В 2026 году ставка 4 %, 3 платежа; суммы в тенге условные.",
    "2026 жылы 3 төлем, салық 4%; теңге сомалары шартты.",
    "You received 6,000 KZT in 2026 from 3 payments (4% tax).",
    "Получено 6 000 ₸ 2026-12-05, 3 платежа.",
    "Кезеңде 6 000  ₸ 2026 жылы.",   // two spaces before ₸: it still belongs to 6 000, not to 2026
  ])("does not reject numbers that carry no currency: %s", (text) => {
    expect(check(text)).toBeNull();
  });

  it("still compares tax.base_kzt and tax.tax_kzt exactly", () => {
    expect(checkEsepNumbers({ ...report(""), tax: { ...report("").tax, base_kzt: 12501 } }, payload)).toBe("base_kzt differs");
    expect(checkEsepNumbers({ ...report(""), tax: { ...report("").tax, tax_kzt: 500 } }, payload)).toBe("tax_kzt differs");
  });
});

describe("checkEsepNumbers: an amount it cannot read fails closed", () => {
  it.each([
    ["You earned 999.999 KZT.", "999.999", "en: 3 decimals"],
    ["You earned 9.999.999 ₸.", "9.999.999", "en: dot groups"],
    ["You earned 12,500.567 KZT.", "12,500.567", "en: group and 3 decimals"],
    ["Gold brought in 6.000 KZT.", "6.000", "en: dot group, even though 6000 is in the payload"],
    ["Получено 999999,999 ₸.", "999999,999", "ru: comma and 3 decimals"],
    ["Получено 999 999.999 ₸.", "999 999.999", "ru: space group and 3 decimals"],
    ["Кезеңде 9.999.999 теңге алынды.", "9.999.999", "kk: dot groups"],
    ["Табыс ₸ 12 500,505.", "12 500,505", "kk: ₸ before, 3 decimals"],
  ])("rejects %s", (text, a) => {
    expect(check(text)).toBe(`unparseable amount "${a}"`);
  });
});

describe("checkEsepNumbers: a currency before the number", () => {
  it.each([
    ["Income (KZT): 12,500.50", "en: marker in brackets and a colon"],
    ["KZT: 6,000 from Gold.", "en: colon"],
    ["KZT  6000 from Gold.", "en: two spaces"],
    ["Tenge 2,000 per month.", "en: Tenge before"],
    ["Доход в тенге: 12 500,5.", "ru: тенге before"],
    ["Табыс, теңге: 6 000.", "kk: теңге before"],
    ["Gold: KZT 6,000, 3 payments, 2 new.", "en: the count after the comma is not an amount"],
  ])("accepts %s (%s)", (text) => {
    expect(check(text)).toBeNull();
  });

  it.each([
    ["KZT: 999,999", 999999, "en: colon"],
    ["Income (KZT): 999,999", 999999, "en: marker in brackets"],
    ["KZT  999999", 999999, "en: two spaces"],
    ["Tenge 999999", 999999, "en: Tenge before"],
    ["Доход, тенге: 999 999", 999999, "ru: тенге before"],
    ["Табыс, теңге 999 999", 999999, "kk: теңге before"],
  ])("rejects %s", (text, n) => {
    expect(check(text)).toBe(`number ${n} not in payload`);
  });
});

describe("checkEsepNumbers: ranges", () => {
  it.each([
    ["Payments ranged from KZT 2,000 to 6,000.", "en: marker first"],
    ["Payments ranged from 2,000 KZT to 6,000.", "en: marker after the first number"],
    ["Payments ranged from 2,000 to 6,000 KZT.", "en: marker last"],
    ["Платежи от 2 000 до 6 000 ₸.", "ru: marker last"],
    ["Налог 500,02 ₸ до 25.01.2027.", "ru: a deadline after an amount is not a range"],
    ["Салық 500,02 теңге, 25.01.2027 дейін.", "kk: a deadline is not an amount"],
  ])("accepts %s (%s)", (text) => {
    expect(check(text)).toBeNull();
  });

  it.each([
    ["Payments ranged from KZT 2,000 to 999,999.", 999999, "en: marker first"],
    ["Payments ranged from 2,000 KZT to 999,999.", 999999, "en: marker after the first number"],
    ["Payments ranged from 999,999 to 6,000 KZT.", 999999, "en: marker last"],
    ["Платежи от 999 999 до 6 000 ₸.", 999999, "ru: marker last"],
    ["Платежи от ₸2 000 до 999 999.", 999999, "ru: marker first"],
  ])("rejects %s", (text, n) => {
    expect(check(text)).toBe(`number ${n} not in payload`);
  });
});

describe("checkEsepNumbers: labels and counts before an amount", () => {
  it.each([
    ["2026-W49 500 KZT", "en: week label"],
    ["W49 500 ₸", "short week label"],
    ["Gold ×3 500 ₸", "a count with ×"],
    ["Неделя 2026-W49 12 500,5 ₸", "ru: week label, then a grouped amount"],
    ["2026-W49 аптасы 12 500,5 теңге", "kk: week label"],
    ["В 2026 500 ₸ комиссии Kepil.", "ru: a 4-digit year does not start a thousands group"],
  ])("accepts %s (%s)", (text) => {
    expect(check(text)).toBeNull();
  });

  it("still checks the amount after a label", () => {
    expect(check("2026-W49 700 ₸")).toBe("number 700 not in payload");
  });

  it("reads a bare number and a 3-digit group as one amount (known limit: 'Week 49 600' is 49 600)", () => {
    expect(check("Week 49 600 KZT")).toBe("number 49600 not in payload");
    expect(check("Week 49: 600 KZT")).toBe("number 600 not in payload");
  });
});

import { describe, expect, it } from "vitest";
import { checkEsepNumbers, type EsepReportT } from "../src/esep.ts";

// The numbers the model was given: 12500.5 income, 500.02 tax, a 2000 plan, 6000 from it, 500 in Kepil fees,
// a 1297500 monthly limit, and the counts 3, 2, 1. The counts matter: "₸ 3 млн" must not pass because 3 is known.
const payload: Record<string, unknown> = {
  computed: { income_kzt: 12500.5, income_zec: 0.0632762, tax_kzt: 500.02, payments: 3, new_passes: 2, renewals: 1,
    active_members_end: 2, other_income_kzt: 0, deal_fees_kzt: 500, flags: [] },
  regime: { id: "self_employed", label: "Self-employed (4%)", rate: 0.04, monthly_limit_kzt: 1297500, filing: "app" },
  by_plan: [{ plan: "Gold", price_kzt: 2000, payments: 3, income_kzt: 6000 }],
  by_week: [{ week: "2026-W49", income_kzt: 12500.5 }],
};

const check = (summary: string) => checkEsepNumbers({
  headline: "Report", summary, highlights: [],
  tax: { base_kzt: 12500.5, tax_kzt: 500.02, regime_label: "Self-employed (4%)", explanation: "" },
  flags: [], next_steps: [], disclaimer: "Draft for your accountant.",
} satisfies EsepReportT, payload);

describe("checkEsepNumbers: a scale word or brackets between the number and the marker", () => {
  it.each([
    // the strings the review found
    ["5 млн ₸", 5_000_000, "ru: млн"],
    ["Около 7 тыс. ₸", 7000, "ru: тыс."],
    ["Табыс 9 мың теңге", 9000, "kk: мың"],
    ["Income 5 million tenge", 5_000_000, "en: million"],
    ["about 7k KZT", 7000, "en: glued k"],
    ["77 777 (KZT)", 77777, "en: marker in brackets"],
    ["5 000 000 т.", 5_000_000, "ru: т. for тенге"],
    // the same in the other languages and forms
    ["Income 7 thousand KZT", 7000, "en: thousand"],
    ["Income 2bn KZT", 2_000_000_000, "en: glued bn"],
    ["Income 1.5 thousand KZT", 1500, "en: decimal and scale"],
    ["KZT 3 million", 3_000_000, "en: marker first, scale after a known count"],
    ["Income 7M KZT", 7_000_000, "en: glued M"],
    ["Income: KZT 3 m", 3_000_000, "en: spaced m after a known count"],
    ["Доход 7 тысяч тенге", 7000, "ru: тысяч"],
    ["Доход 2 миллиона тенге", 2_000_000, "ru: миллиона"],
    ["Доход 3 млрд ₸", 3_000_000_000, "ru: млрд"],
    ["Получено 5 000 000 т. за месяц", 5_000_000, "ru: т. mid-sentence"],
    ["Доход 77 777 [тенге]", 77777, "ru: square brackets"],
    ["Табыс 5 млн теңге", 5_000_000, "kk: млн"],
    ["Табыс 3 миллиард теңге", 3_000_000_000, "kk: миллиард"],
    ["Табыс ₸ 3 млн", 3_000_000, "kk: marker first, scale after a known count"],
    ["Табыс 77 777 (теңге)", 77777, "kk: marker in brackets"],
  ])("rejects %s", (text, n) => {
    expect(check(text)).toBe(`number ${n} not in payload`);
  });

  it.each([
    ["Gold brought in 6 thousand tenge.", "en: 6000"],
    ["about 6k KZT from Gold", "en: glued k, 6000"],
    ["KZT 2 thousand per month", "en: marker first, 2000"],
    ["6 000 (KZT) from Gold", "en: marker in brackets"],
    ["Income 12.5 thousand KZT", "en: 12500, the floor of 12500.5"],
    ["The monthly limit is 1.3 million KZT.", "en: 1297500 rounded to 1.3 million"],
    ["Gold: 6 тыс. ₸", "ru: 6000"],
    ["Около 2 тысяч тенге за план", "ru: 2000"],
    ["Доход около 13 тыс. ₸", "ru: 12500.5 rounded to 13 thousand"],
    ["Лимит 1,3 млн ₸ в месяц", "ru: 1297500 rounded to 1,3 million"],
    ["Gold: 6 000 т.", "ru: т. for тенге"],
    ["Получено 3 т.е. три платежа.", "ru: т.е. is not a marker"],
    ["Тенге: 500 к оплате до 25.01.", "ru: a spaced к is a word, not a thousand"],
    ["5 млн пользователей в 2026", "ru: a scale with no marker is not an amount"],
    ["Жоспар бағасы 2 мың теңге", "kk: 2000"],
    ["Айлық шек 1,3 млн теңге", "kk: 1297500 rounded to 1,3 million"],
    ["Табыс 12 500 (теңге)", "kk: brackets, the floor of 12500.5"],
  ])("accepts %s (%s)", (text) => {
    expect(check(text)).toBeNull();
  });

  it.each([
    ["Kepil fees: about 1 thousand KZT", 1000, "en: 500 is not one thousand"],
    ["Лимит 1 млн ₸", 1_000_000, "ru: one significant digit is not a rounding of 1297500"],
    ["Табыс 12,6 мың теңге", 12600, "kk: 12500.5 is 12,5 thousand, not 12,6"],
  ])("rejects a rounding that is too far: %s", (text, n) => {
    expect(check(text)).toBe(`number ${n} not in payload`);
  });
});

describe("checkEsepNumbers: dash ranges check both ends", () => {
  it.each([
    // the strings the review found
    ["9 999–12 500,50 ₸", 9999, "ru: en dash"],
    ["9 999 - 12 500,50 ₸", 9999, "ru: spaced hyphen"],
    ["от 9 999–12 500 ₸", 9999, "ru: от and a dash"],
    // more
    ["9 999-12 500 ₸", 9999, "ru: tight hyphen"],
    ["9 999—12 500 ₸", 9999, "ru: tight em dash"],
    ["Payments ranged 9,999–12,500.50 KZT.", 9999, "en: en dash"],
    ["Payments: 9,999 - 12,500.50 KZT.", 9999, "en: spaced hyphen"],
    ["Payments: 9999-12500 KZT.", 9999, "en: plain digits, tight hyphen"],
    ["Payments: KZT 2,000–9,999.", 9999, "en: marker first"],
    ["Payments: 2,000 KZT–9,999.", 9999, "en: marker after the near end, tight dash"],
    ["Payments: 3–7 thousand KZT.", 3000, "en: the near end takes the scale, though 3 is a known count"],
    ["Payments: KZT 2,000 - 9,999.", 9999, "en: marker first, spaced hyphen"],
    ["Платежи: ₸ 2 000 — 9 999.", 9999, "ru: marker first, spaced em dash"],
    ["5–7 млн ₸", 5_000_000, "ru: the near end takes the scale"],
    ["от 3 до 7 тыс. ₸", 3000, "ru: до range with a scale"],
    ["Төлемдер 9 999–12 500 теңге", 9999, "kk: en dash"],
    ["Төлемдер 9 999 - 12 500,5 теңге", 9999, "kk: spaced hyphen"],
    ["9 999-нан 12 500 теңгеге дейін", 9999, "kk: -нан ... дейін"],
  ])("rejects %s", (text, n) => {
    expect(check(text)).toBe(`number ${n} not in payload`);
  });

  it.each([
    ["Payments ranged 2,000–6,000 KZT.", "en: en dash"],
    ["Payments: 2,000 - 12,500.50 KZT.", "en: spaced hyphen"],
    ["Payments: KZT 2,000–6,000.", "en: marker first"],
    ["Payments: 2–6 thousand KZT.", "en: the near end takes the scale"],
    ["Payment 2026-12-25 – 6,000 KZT", "en: an ISO date before a spaced dash is not a range end"],
    ["Tax: KZT 500.02 – 4% of income.", "en: a percentage after a dash is not an amount"],
    ["Налог ₸500,02 — 4% от дохода.", "ru: a percentage after a dash is not an amount"],
    ["Салық ₸ 500,02 — 4% табыстан.", "kk: a percentage after a dash is not an amount"],
    ["6 000–12 500,50 ₸", "ru: en dash"],
    ["2 000 - 6 000 ₸", "ru: spaced hyphen"],
    ["от 2 000–6 000 ₸", "ru: от and a dash"],
    ["от 2 до 6 тыс. ₸", "ru: до range with a scale"],
    ["Платёж 2026-12-05 - 6 000 ₸", "ru: a date, a spaced hyphen, an amount"],
    ["2026-12 500 ₸ комиссии", "ru: 2026-12 is a month: 500, not 2026–12 500"],
    ["25-01 500 ₸", "ru: 25-01 is a day: 500, not 25–01 500"],
    ["Декабрь 2026 — 12 500 ₸", "ru: a year before a spaced dash is not a range end"],
    ["Неделя 2026-W49 — 12 500,5 ₸", "ru: a week label is not a range end"],
    ["25.01 — 500 ₸", "ru: a dd.mm date is not a range end"],
    ["2 000–6 000 теңге", "kk: en dash"],
    ["2–6 мың теңге", "kk: the near end takes the scale"],
    ["2 000-нан 6 000 теңгеге дейін", "kk: -нан ... дейін"],
    ["Желтоқсан 2026 — 12 500 теңге", "kk: a year before a spaced dash"],
    ["2026-12-05 — 6 000 теңге", "kk: an ISO date"],
  ])("accepts %s (%s)", (text) => {
    expect(check(text)).toBeNull();
  });

  it("still checks the amount after a date", () => {
    expect(check("2026-12 700 ₸")).toBe("number 700 not in payload");
    expect(check("25-01 999 теңге")).toBe("number 999 not in payload");
    expect(check("2026-12-05: 999 KZT")).toBe("number 999 not in payload");
  });

  it("known limit: a year-like near end after a spaced dash is not checked", () => {
    expect(check("2050 - 6 000 ₸")).toBeNull();
    expect(check("2050–6 000 ₸")).toBe("number 2050 not in payload");   // a tight dash is a range
  });
});

describe("checkEsepNumbers: payload numbers rounded down", () => {
  it.each([
    ["Income 12,500 KZT.", "en"],
    ["Доход 12 500 ₸", "ru"],
    ["Табыс 12 500 теңге", "kk"],
    ["Налог 500 ₸", "ru: 500.02 floored"],
  ])("accepts the floor of 12500.5 or 500.02: %s (%s)", (text) => {
    expect(check(text)).toBeNull();
  });

  it.each([
    ["Income 12,499 KZT.", 12499, "en"],
    ["Доход 12 502 ₸", 12502, "ru"],
    ["Салық 499 теңге", 499, "kk"],
  ])("rejects a number one off: %s", (text, n) => {
    expect(check(text)).toBe(`number ${n} not in payload`);
  });
});

describe("checkEsepNumbers: any Unicode space separates thousands", () => {
  it.each([
    ["Income 12\u2002500.50 KZT", "en: en space"],
    ["Получено 12\u2007500,5 ₸", "ru: figure space"],
    ["Лимит 1\u00a0297 500 ₸", "ru: NBSP and a space in one number"],
    ["Табыс 6\u200a000 теңге", "kk: hair space"],
    ["Табыс 12\u3000500,5 теңге", "kk: ideographic space"],
  ])("accepts %s (%s)", (text) => {
    expect(check(text)).toBeNull();
  });

  it.each([
    ["You earned 999\u2008999 KZT", "en: punctuation space"],
    ["Получено 999\u2007999 ₸", "ru: figure space"],
    ["Табыс 999\u205f999 теңге", "kk: medium mathematical space"],
  ])("rejects %s as one number (%s)", (text) => {
    expect(check(text)).toBe("number 999999 not in payload");
  });
});

describe("checkEsepNumbers: second review", () => {
  it.each([
    ["Gold earned 10-20 000 KZT", "en: 20 is read as a date part, so 000 is left"],
    ["Доход 10-20 000 ₸", "ru"],
    ["Доход 2026-12 000 ₸", "ru: a month, then 000"],
    ["Gold×12 000 ₸", "ru: a label, then 000"],
    ["Табыс 12-15 000 теңге", "kk"],
  ])("fails closed on a leading-zero amount: %s (%s)", (text) => {
    expect(check(text)).toBe('unparseable amount "000"');
  });

  it.each([["Income 0 KZT", "en"], ["Доход 0,00 ₸", "ru"], ["Басқа табыс 0 теңге", "kk"]])("accepts zero: %s (%s)", (text) => {
    expect(check(text)).toBeNull();
  });

  it.each([
    ["Week 49 – 12,500.50 KZT", "en: a week before a spaced dash"],
    ["Week 49 — KZT 12,500.50", "en: the marker after the dash"],
    ["Week 49–12,500.50 KZT", "en: a week before a tight dash"],
    ["Day 15 – 6,000 KZT", "en: a day"],
    ["Gold: KZT 6,000 – 4 payments", "en: a count after the amount"],
    ["Tax: KZT 500.02 – 4 percent of income", "en: a percentage in words"],
    ["Week 49 and 12,500.50 KZT", "en: a week before and"],
    ["Неделя 49 — 12 500,5 ₸", "ru: a week"],
    ["Налог ₸ 500,02 – 25 января", "ru: a day after the amount"],
    ["Оплатите ₸ 500,02 до 25 января", "ru: до a day"],
    ["Новых подписок 5 — 6 000 ₸", "ru: a count"],
    ["Подписок 3 и 6 000 ₸", "ru: a count before и"],
    ["Лимит на декабрь 2026 — 1,3 млн ₸", "ru: a year before a scaled amount"],
    ["Апта 49 — 12 500,5 теңге", "kk: a week"],
    ["Апта 49 және 12 500 теңге", "kk: a week before және"],
    ["Салық ₸ 500,02 — 25 қаңтар", "kk: a day after the amount"],
  ])("accepts a short count, week or day next to a range: %s (%s)", (text) => {
    expect(check(text)).toBeNull();
  });

  it.each([
    ["KZT 3 - 99,999", 99999, "en: a short near end still passes the marker on"],
    ["99,999 - 3 KZT", 99999, "en: a short far end still passes the marker back"],
    ["Платежи ₸ 2 — 99 999", 99999, "ru"],
    ["Төлемдер 99 999 - 3 теңге", 99999, "kk"],
  ])("still checks the long end of a range with a short end: %s", (text, n) => {
    expect(check(text)).toBe(`number ${n} not in payload`);
  });

  it.each([
    ["Payments from 2,000 to 6 thousand KZT", "en"],
    ["от 2 000 до 6 тыс. ₸", "ru"],
    ["от 500 до 6 тыс. ₸", "ru"],
    ["2 000-нан 6 мың теңгеге дейін", "kk"],
  ])("does not give a larger near end the far end's scale: %s (%s)", (text) => {
    expect(check(text)).toBeNull();
  });

  it.each([
    ["Payments from 9 to 12 thousand KZT", 9000, "en"],
    ["от 9 до 12 тыс. ₸", 9000, "ru"],
    ["9-нан 12 мың теңгеге дейін", 9000, "kk"],
  ])("still gives a smaller near end the scale: %s", (text, n) => {
    expect(check(text)).toBe(`number ${n} not in payload`);
  });

  it.each([
    ["5,000,000 Kazakhstani tenge", 5_000_000, "en"],
    ["Income 5 million Kazakhstani tenge", 5_000_000, "en: scale and adjective"],
    ["Income 5,000,000 Kazakh tenge", 5_000_000, "en: Kazakh"],
    ["Доход 5 000 000 казахстанских тенге", 5_000_000, "ru"],
    ["Табыс 5 000 000 қазақстандық теңге", 5_000_000, "kk"],
    ["9 мыңнан астам теңге", 9000, "kk: астам, more than"],
  ])("rejects a currency adjective before the marker: %s", (text, n) => {
    expect(check(text)).toBe(`number ${n} not in payload`);
  });

  it.each([
    ["6,000 Kazakhstani tenge from Gold", "en"],
    ["Gold: 6 000 казахстанских тенге", "ru"],
    ["Gold: 6 000 қазақстандық теңге", "kk"],
    ["12 мыңнан астам теңге", "kk: more than 12 thousand, true for 12 500,5"],
  ])("accepts a currency adjective before the marker: %s (%s)", (text) => {
    expect(check(text)).toBeNull();
  });

  it.each([
    ["Income 5mn KZT", 5_000_000, "en: mn"],
    ["Income KZT 3mn", 3_000_000, "en: mn after a known count"],
    ["Income 5MM KZT", 5_000_000, "en: MM"],
    ["2 bln KZT", 2_000_000_000, "en: bln"],
    ["Income 2B KZT", 2_000_000_000, "en: B"],
    ["Income 5 trillion tenge", 5_000_000_000_000, "en: trillion"],
    ["Доход 5 трлн ₸", 5_000_000_000_000, "ru: трлн"],
    ["7 тыс.тенге", 7000, "ru: no space after the dot"],
    ["Доход 7 к ₸", 7000, "ru: a spaced к right before the marker"],
    ["Табыс 5 трлн теңге", 5_000_000_000_000, "kk: трлн"],
    ["Табыс 7 млн.теңге", 7_000_000, "kk: no space after the dot"],
  ])("rejects more scale words: %s", (text, n) => {
    expect(check(text)).toBe(`number ${n} not in payload`);
  });

  it.each([
    ["KZT 12,500.50 m-o-m", "en: m-o-m is not millions"],
    ["6 тыс.тенге", "ru"],
    ["Доход 6 к ₸", "ru: a spaced к before the marker"],
    ["Тенге: 500 к оплате до 25.01.", "ru: a spaced к before a word is still a word"],
    ["Табыс 6 мың теңге", "kk"],
  ])("accepts %s (%s)", (text) => {
    expect(check(text)).toBeNull();
  });

  it.each([
    ["Income for 12.2026 – 12,500.50 KZT", "en"],
    ["Доход за 12.2026 — 12 500,5 ₸", "ru"],
    ["12.2026 табысы — 12 500,5 теңге", "kk: not next to the dash"],
    ["Табыс 12.2026 — 12 500,5 теңге", "kk"],
  ])("accepts a month.year before a spaced dash: %s (%s)", (text) => {
    expect(check(text)).toBeNull();
  });

  it.each([
    ["Payments between 9,999 and 6,000 KZT", 9999, "en: and"],
    ["9,999 or 6,000 KZT", 9999, "en: or"],
    ["KZT 2,000 and 9,999", 9999, "en: marker first"],
    ["Планы принесли 99 999 и 6 000 ₸", 99999, "ru: и"],
    ["Платежи 9 999 или 6 000 ₸", 9999, "ru: или"],
    ["9 999 бен 12 500 теңге арасында", 9999, "kk: бен"],
    ["9 999 және 6 000 теңге", 9999, "kk: және"],
  ])("checks both items of a list: %s", (text, n) => {
    expect(check(text)).toBe(`number ${n} not in payload`);
  });

  it.each([
    ["Payments between 2,000 and 6,000 KZT", "en"],
    ["KZT 6,000 and 3 payments", "en: a count after and"],
    ["Планы принесли 2 000 и 6 000 ₸", "ru"],
    ["В 2026 и 6 000 ₸", "ru: a year before и"],
    ["2 000 және 6 000 теңге", "kk"],
  ])("accepts a list of known amounts: %s (%s)", (text) => {
    expect(check(text)).toBeNull();
  });

  it.each([
    ["You earned 999\u200b500 KZT", "number 999500 not in payload", "en: zero-width space"],
    ["Доход 999’500 ₸", "number 999500 not in payload", "ru: apostrophe group"],
    ["Табыс 999\u2060500 теңге", "number 999500 not in payload", "kk: word joiner"],
    ["Income ９９９ ９９９ KZT", 'unparseable digit "９"', "en: fullwidth digits"],
    ["Доход ٩٩٩ ₸", 'unparseable digit "٩"', "ru: Arabic-Indic digits"],
  ])("rejects hidden characters and other digits: %s", (text, reason) => {
    expect(check(text)).toBe(reason);
  });

  it.each([
    ["Income 6\u200b000 KZT", "en"],
    ["Доход 6’000 ₸", "ru"],
    ["Табыс 12\u00ad500 теңге", "kk: soft hyphen"],
  ])("accepts %s (%s)", (text) => {
    expect(check(text)).toBeNull();
  });

  it.each([
    ["KZT = 999,999", 999999, "en: ="],
    ["Income, KZT — 999,999", 999999, "en: a dash after the marker"],
    ["Income ( KZT ) 99,999", 99999, "en: spaces in the brackets"],
    ["Income: 77,777 (in KZT)", 77777, "en: (in KZT)"],
    ["Доход 77 777 (в тенге)", 77777, "ru: (в тенге)"],
    ["Доход, тенге — 999 999", 999999, "ru"],
    ["Табыс, теңге = 999 999", 999999, "kk"],
  ])("rejects more prefix and bracket forms: %s", (text, n) => {
    expect(check(text)).toBe(`number ${n} not in payload`);
  });

  it.each([
    ["KZT = 6,000", "en"],
    ["Income, KZT — 12,500.50", "en"],
    ["Income for 2026 in KZT: 12,500.50", "en: a bare 'in KZT' does not take the year"],
    ["Gold 6 000 ₸ — 3 платежа", "ru: the marker after 6 000 is not a prefix of 3"],
    ["Доход 6 000 (в тенге)", "ru"],
    ["Табыс, теңге — 6 000", "kk"],
  ])("accepts %s (%s)", (text) => {
    expect(check(text)).toBeNull();
  });

  it.each([
    ["Income −6,000 KZT", -6000, "en: minus sign"],
    ["KZT -6,000", -6000, "en: hyphen after the marker"],
    ["Доход: -500 ₸", -500, "ru"],
    ["Табыс −2 000 теңге", -2000, "kk"],
  ])("rejects a negative amount: %s", (text, n) => {
    expect(check(text)).toBe(`number ${n} not in payload`);
  });

  it.each([
    ["- 6 000 KZT from Gold", "en: a bullet"],
    ["2 000-6 000 ₸", "ru: a tight range"],
    ["Апта 2026-W49-500 теңге", "kk: a label, then a dash"],
  ])("accepts %s (%s)", (text) => {
    expect(check(text)).toBeNull();
  });

  it("known limits: a short end of a range and a date-like near end are not checked", () => {
    expect(check("KZT 2,000 – 99")).toBeNull();        // at most 99 ₸
    expect(check("Доход 10-20 500 ₸")).toBeNull();     // "10-20" reads as a date, so only 500 is checked
  });
});

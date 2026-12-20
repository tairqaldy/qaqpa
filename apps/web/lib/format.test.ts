import { describe, expect, it } from "vitest";
import {
  durationLabel,
  formatCountdown,
  formatDate,
  formatDateTime,
  formatKzt,
  formatKztApprox,
  formatTime,
  formatZec,
  periodLabel,
  periodOptions,
  secondsUntil,
  shortAddress,
  zatToZec,
  zecForWallet,
  groupAddress,
  addressGroups,
} from "./format";

// Intl uses no-break spaces for grouping; compare with plain spaces.
const plain = (s: string) => s.replace(/[  ]/g, " ");

describe("formatKzt with a language", () => {
  it("uses a decimal dot in English and a comma in Russian and Kazakh", () => {
    expect(plain(formatKzt("15803.65", { tiyn: true, lang: "en" }))).toBe("15 803.65 ₸");
    expect(plain(formatKzt("15803.65", { tiyn: true, lang: "ru" }))).toBe("15 803,65 ₸");
    expect(plain(formatKzt("15803.65", { tiyn: true, lang: "kk" }))).toBe("15 803,65 ₸");
    expect(plain(formatKzt("15803.65", { tiyn: true }))).toBe("15 803,65 ₸");
  });
  it("keeps whole tenge, zero, negatives, large amounts and junk the same in every language", () => {
    expect(plain(formatKzt("2000", { lang: "en" }))).toBe("2 000 ₸");
    expect(plain(formatKzt(0, { tiyn: true, lang: "en" }))).toBe("0.00 ₸");
    expect(plain(formatKzt(-157.57, { tiyn: true, lang: "en" }))).toBe("−157.57 ₸");
    expect(plain(formatKzt(1234567.8, { tiyn: true, lang: "ru" }))).toBe("1 234 567,80 ₸");
    expect(plain(formatKzt("abc", { lang: "en" }))).toBe("— ₸");
  });
});

describe("formatKzt", () => {
  it("groups thousands ru-KZ style with the tenge sign", () => {
    expect(plain(formatKzt("2000.00"))).toBe("2 000 ₸");
    expect(plain(formatKzt("96000"))).toBe("96 000 ₸");
    expect(plain(formatKzt(15803.65))).toBe("15 804 ₸");
  });
  it("can show tiyn", () => {
    expect(plain(formatKzt("15803.65", { tiyn: true }))).toBe("15 803,65 ₸");
  });
  it("never prints NaN", () => {
    expect(plain(formatKzt("oops"))).toBe("— ₸");
    expect(plain(formatKzt(undefined))).toBe("— ₸");
    expect(plain(formatKzt(""))).toBe("— ₸");
  });
  it("groups with thin no-break spaces, so a number never wraps", () => {
    expect(formatKzt("12450")).toBe("12\u202F450\u00A0₸");
  });
});

describe("formatKztApprox", () => {
  it("shows ≈ with the converted tenge", () => {
    expect(plain(formatKztApprox("6238.27") ?? "")).toBe("≈ 6 238 ₸");
  });
  it("hides a missing rate instead of printing ≈ 0 ₸ (W14)", () => {
    expect(formatKztApprox("")).toBeNull();
    expect(formatKztApprox("0")).toBeNull();
    expect(formatKztApprox(0)).toBeNull();
    expect(formatKztApprox(undefined)).toBeNull();
    expect(formatKztApprox("abc")).toBeNull();
  });
});

describe("formatZec", () => {
  it("keeps every digit of the string and uses a decimal dot, like wallets", () => {
    expect(formatZec("0.00632766")).toBe("0.00632766");
    expect(plain(formatZec("0.05", { unit: true }))).toBe("0.05 ZEC");
  });
  it("trims trailing zeros but respects minDecimals", () => {
    expect(formatZec("0.0500")).toBe("0.05");
    expect(formatZec("1", { minDecimals: 2 })).toBe("1.00");
    expect(formatZec("0.0495", { minDecimals: 4 })).toBe("0.0495");
  });
  it("groups large integer parts", () => {
    expect(plain(formatZec("12345.5"))).toBe("12 345.5");
  });
  it("is tolerant of missing values (W1: never throws on a public health payload)", () => {
    expect(formatZec(undefined)).toBe("—");
    expect(formatZec(null)).toBe("—");
    expect(plain(formatZec(undefined, { unit: true }))).toBe("— ZEC");
    expect(formatZec(0.05)).toBe("0.05");
  });
  it("takes a unit name for testnet", () => {
    expect(plain(formatZec("0.001", { unit: "TAZ" }))).toBe("0.001 TAZ");
  });
  it("cuts at 8 decimals", () => {
    expect(formatZec("0.123456789")).toBe("0.12345678");
  });
  it("does not go through floats", () => {
    expect(formatZec("0.30372768")).toBe("0.30372768");
    expect(formatZec("123456789.12345678").endsWith(".12345678")).toBe(true);
  });
});

describe("wallet values and addresses", () => {
  it("gives wallets a plain decimal", () => {
    expect(zecForWallet("0.05000")).toBe("0.05");
    expect(zecForWallet("12345.5")).toBe("12345.5");
  });
  it("groups an address for reading: the network prefix, then fours", () => {
    expect(groupAddress("utest1abcdefgh").split("\u2009")).toEqual(["utest1", "abcd", "efgh"]);
    expect(addressGroups("u1qpzry9x8g")).toEqual(["u1", "qpzr", "y9x8", "g"]);
    expect(addressGroups("tmBsTi2xWT")).toEqual(["tmBs", "Ti2x", "WT"]);
    expect(addressGroups("ztestsapling1qqqq")).toEqual(["ztestsapling1", "qqqq"]);
    expect(addressGroups("textest1abcd")).toEqual(["textest1", "abcd"]);
  });
  it("never takes a transparent address's lowercase run and its 1 for a prefix", () => {
    expect(addressGroups("tmgf1Xq2Uab")).toEqual(["tmgf", "1Xq2", "Uab"]);
    expect(addressGroups("tm1Wqo9z")).toEqual(["tm1W", "qo9z"]);
  });
});

describe("zatToZec", () => {
  it("converts zatoshi exactly", () => {
    expect(zatToZec("632766")).toBe("0.00632766");
    expect(zatToZec("5000000")).toBe("0.05");
    expect(zatToZec("100000000")).toBe("1");
    expect(zatToZec("0")).toBe("0");
    expect(zatToZec("1898298")).toBe("0.01898298");
  });
});

describe("dates in Almaty time (UTC+5)", () => {
  it("formats times and dates", () => {
    expect(formatTime("2026-12-19T11:30:00Z")).toBe("16:30");
    expect(formatDateTime("2026-12-19T11:30:00Z")).toBe("19 Dec, 16:30");
    expect(formatDateTime("2026-12-19T11:30:00Z", "ru")).toBe("19 дек., 16:30");
    expect(formatDateTime("2026-12-19T11:30:00Z", "kk")).toBe("19 жел., 16:30");
    expect(formatDate("2027-01-18T11:31:00Z")).toBe("18.01.2027");
  });
  it("rolls over midnight correctly", () => {
    expect(formatDate("2026-12-31T20:00:00Z")).toBe("01.01.2027");
    // Kazakh months come from our own list (Chrome has none), in Almaty time
    expect(formatDateTime("2026-12-31T20:00:00Z", "kk")).toBe("1 қаң., 01:00");
    expect(formatDateTime("2026-05-04T03:05:00Z", "kk")).toBe("4 мам., 08:05");
  });
});

describe("countdown helpers", () => {
  it("formats mm:ss", () => {
    expect(formatCountdown(1799)).toBe("29:59");
    expect(formatCountdown(0)).toBe("00:00");
    expect(formatCountdown(-5)).toBe("00:00");
  });
  it("never goes negative", () => {
    const now = Date.parse("2026-12-19T12:00:00Z");
    expect(secondsUntil("2026-12-19T12:00:30Z", now)).toBe(30);
    expect(secondsUntil("2026-12-19T11:00:00Z", now)).toBe(0);
  });
});

describe("periods (F-PASS-7, F-PASS-9)", () => {
  it("offers 1, 3, 12 up to maxPeriods", () => {
    expect(periodOptions(12)).toEqual([1, 3, 12]);
    expect(periodOptions(3)).toEqual([1, 3]);
    expect(periodOptions(1)).toEqual([1]);
    expect(periodOptions(0)).toEqual([1]);
  });
  it("labels periods and lifetime", () => {
    const n = (s: string) => s.replace(/\u00A0/g, " ");
    expect(n(periodLabel(1, 30))).toBe("1 month");
    expect(n(periodLabel(12, 30))).toBe("12 months");
    expect(periodLabel(1, null)).toBe("Forever");
    expect(n(periodLabel(2, 7))).toBe("14 days");
    // the server's demo plan: 600 s periods
    expect(n(periodLabel(1, 600 / 86400))).toBe("10 minutes");
    expect(n(periodLabel(3, 600 / 86400))).toBe("30 minutes");
    expect(n(periodLabel(1, 0.5))).toBe("12 hours");
    // the number never breaks from its unit
    expect(periodLabel(3, 30)).toBe("3\u00A0months");
  });
  it("says None for a zero grace period", () => {
    expect(durationLabel(0)).toBe("None");
    expect(durationLabel(120 / 86400).replace(/\u00A0/g, " ")).toBe("2 minutes");
  });
  it("speaks Russian and Kazakh with the right plural forms", () => {
    const n = (s: string) => s.replace(/\u00A0/g, " ");
    expect(n(periodLabel(1, 30, "ru"))).toBe("1 месяц");
    expect(n(periodLabel(3, 30, "ru"))).toBe("3 месяца");
    expect(n(periodLabel(12, 30, "ru"))).toBe("12 месяцев");
    expect(n(durationLabel(1, "ru"))).toBe("1 день");
    expect(n(durationLabel(21, "ru"))).toBe("21 день");
    expect(n(durationLabel(1.5, "ru"))).toBe("1,5 дня");
    expect(n(periodLabel(1, 600 / 86400, "ru"))).toBe("10 минут");
    expect(n(periodLabel(3, 30, "kk"))).toBe("3 ай");
    expect(n(durationLabel(5, "kk"))).toBe("5 күн");
    expect(periodLabel(1, null, "ru")).toBe("Навсегда");
    expect(periodLabel(1, null, "kk")).toBe("Мәңгілік");
    expect(durationLabel(0, "kk")).toBe("Жоқ");
  });
});

describe("shortAddress", () => {
  it("keeps short values and shortens long ones", () => {
    expect(shortAddress("utest1abc")).toBe("utest1abc");
    expect(shortAddress("utest1PLACEHOLDERpassaddress")).toBe("utest1PLAC…ddress");
  });
});

import { describe, expect, it } from "vitest";
import { almatyParts, clockDate, clockDateTime, clockRelative, clockSpan, clockTickMs, clockTime, clockTimer } from "./time";

// The functions join a number and its unit with a no-break space; compare with plain spaces.
const plain = (s: string) => s.replace(/\u00A0/g, " ");

// 2026-12-20 21:00 in Almaty is 16:00 UTC (UTC+5 since 1 March 2024).
const AT = "2026-12-20T16:00:00Z";
const NOW = Date.parse("2026-12-19T15:00:00Z");
const sec = (s: number) => NOW + s * 1000;

describe("time.ts (§1.2, Asia/Almaty)", () => {
  it("reads the wall clock in Almaty, UTC+5", () => {
    expect(almatyParts(AT)).toEqual({ y: 2026, mo: 12, d: 20, h: 21, mi: 0 });
    expect(clockTime(AT)).toBe("21:00");
    // past midnight in Almaty while still the previous day in UTC
    expect(almatyParts("2026-12-31T20:30:00Z")).toEqual({ y: 2027, mo: 1, d: 1, h: 1, mi: 30 });
  });

  it("date + time: 20 Dec, 21:00 · 20 дек., 21:00 · 20 жел., 21:00", () => {
    expect(plain(clockDateTime(AT, "en", NOW))).toBe("20 Dec, 21:00");
    expect(plain(clockDateTime(AT, "ru", NOW))).toBe("20 дек., 21:00");
    expect(plain(clockDateTime(AT, "kk", NOW))).toBe("20 жел., 21:00");
  });

  it("date in another year: 18 Jan 2027 · 18 янв. 2027 · 18 қаң. 2027", () => {
    const jan = "2027-01-18T06:31:00Z";
    expect(plain(clockDate(jan, "en", NOW))).toBe("18 Jan 2027");
    expect(plain(clockDate(jan, "ru", NOW))).toBe("18 янв. 2027");
    expect(plain(clockDate(jan, "kk", NOW))).toBe("18 қаң. 2027");
    // the same year leaves the year out
    expect(plain(clockDate(AT, "en", NOW))).toBe("20 Dec");
    // and never dd.mm.yyyy
    expect(clockDateTime(jan, "ru", NOW)).not.toMatch(/\d{2}\.\d{2}\.\d{4}/);
  });

  it("relative future: in 1 d 23 h · in 14 min · in 40 s, in EN, RU and KK", () => {
    const ahead = [sec(86_400 + 23 * 3600), sec(14 * 60), sec(40)];
    expect(ahead.map((to) => plain(clockRelative(to, "en", NOW)))).toEqual(["in 1 d 23 h", "in 14 min", "in 40 s"]);
    expect(ahead.map((to) => plain(clockRelative(to, "ru", NOW)))).toEqual(["через 1 д 23 ч", "через 14 мин", "через 40 с"]);
    expect(ahead.map((to) => plain(clockRelative(to, "kk", NOW)))).toEqual(["1 к 23 сағ кейін", "14 мин кейін", "40 с кейін"]);
  });

  it("relative past: 3 min ago · 3 мин назад · 3 мин бұрын", () => {
    expect(plain(clockRelative(sec(-180), "en", NOW))).toBe("3 min ago");
    expect(plain(clockRelative(sec(-180), "ru", NOW))).toBe("3 мин назад");
    expect(plain(clockRelative(sec(-180), "kk", NOW))).toBe("3 мин бұрын");
    expect(clockRelative(sec(-4), "en", NOW)).toBe("just now");
    expect(clockRelative(sec(0), "ru", NOW)).toBe("сейчас");
  });

  it("spans round down and drop a zero smaller unit; a number and its unit never split", () => {
    expect(plain(clockSpan(29 * 86_400 + 60, "en"))).toBe("29 d");
    expect(plain(clockSpan(3 * 3600 + 20 * 60 + 59, "en"))).toBe("3 h 20 min");
    expect(plain(clockSpan(2 * 3600, "ru"))).toBe("2 ч");
    expect(plain(clockSpan(119, "kk"))).toBe("1 мин");
    expect(clockSpan(14 * 60, "en")).toBe("14\u00A0min");
  });

  it("timer: 29:41, and h:mm:ss from an hour", () => {
    expect(clockTimer(29 * 60 + 41)).toBe("29:41");
    expect(clockTimer(0)).toBe("00:00");
    expect(clockTimer(-5)).toBe("00:00");
    expect(clockTimer(3723)).toBe("1:02:03");
  });

  it("ticks once a second under 2 minutes, else once a minute", () => {
    expect(clockTickMs(sec(90), NOW)).toBe(1000);
    expect(clockTickMs(sec(-90), NOW)).toBe(1000);
    expect(clockTickMs(sec(600), NOW)).toBe(60_000);
  });
});

import { describe, expect, it } from "vitest";
import { almatyDate, dealFeeZat, iso, quoteZat, tiynToKzt, zatToTiyn, zatToZec, zecToZat } from "../src/money.ts";
import { zip321 } from "../src/zip321.ts";

describe("money", () => {
  it("formats and parses ZEC exactly", () => {
    expect(zatToZec(632766)).toBe("0.00632766");
    expect(zatToZec(5_000_000)).toBe("0.05");
    expect(zatToZec(100_000_000)).toBe("1");
    expect(zecToZat("0.05")).toBe(5_000_000);
    expect(zecToZat("1")).toBe(100_000_000);
    expect(() => zecToZat("0.000000001")).toThrow();
    expect(() => zecToZat("-1")).toThrow();
    expect(() => zecToZat("1e3")).toThrow();
  });

  it("quotes with a ceiling, matching the contract example", () => {
    // 2000 ₸ at 316 073 ₸/ZEC: 2000/316073 = 0.0063276578… → 632766 zat
    expect(quoteZat(200_000, 316_073_000_000, 1_000_000)).toBe(632_766);
    expect(quoteZat(200_000, 678_870_000, 465_590_000)).toBe(632_762);
  });

  it("values zat in tiyn and back within a tiyn", () => {
    const zat = quoteZat(200_000, 678_870_000, 465_590_000);
    const back = zatToTiyn(zat, 678_870_000, 465_590_000);
    expect(back).toBeGreaterThanOrEqual(200_000);
    expect(back - 200_000).toBeLessThanOrEqual(1);
    expect(tiynToKzt(200_000)).toBe("2000.00");
  });

  it("computes the Kepil fee", () => {
    expect(dealFeeZat(5_000_000, 100, 10_000)).toBe(50_000);
    expect(dealFeeZat(100_000, 100, 10_000)).toBe(10_000); // minimum
    expect(dealFeeZat(1_000_001, 100, 0)).toBe(10_001); // ceiling
  });

  it("formats times", () => {
    expect(iso(1797674400)).toBe("2026-12-19T10:00:00Z");
    expect(almatyDate(1797674400 + 14 * 3600)).toBe("2026-12-20"); // 00:00 Astana next day
  });

  it("builds ZIP-321 URIs with base64url memos", () => {
    expect(zip321({ address: "utest1abc", zat: 632766, memo: "This is a simple memo." }))
      .toBe("zcash:utest1abc?amount=0.00632766&memo=VGhpcyBpcyBhIHNpbXBsZSBtZW1vLg");
  });
});

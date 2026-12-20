import { describe, expect, it } from "vitest";
import { makeTestKit } from "../src/testing.ts";
import { buildForm910, halfOf } from "../src/tax-form.ts";
import { seedPass, seedPlan, seedReceipt, T0 } from "./ledger-seed.ts";

const DAY = 86400;
function world() {
  const k = makeTestKit();
  const pass = seedPass(k.ctx, seedPlan(k.ctx), 1001);
  return { k, pass };
}
const line = (f: ReturnType<typeof buildForm910>, n: string) => f.lines.find((l) => l.code === `910.00.${n}`)!;

describe("form 910.00 draft", () => {
  it("fills lines 001 to 004 and the appendix from the ledger, in whole tenge", () => {
    const { k, pass } = world();
    seedReceipt(k.ctx, { passId: pass, zat: 632_762 });                    // December
    seedReceipt(k.ctx, { passId: pass, zat: 63_276_200, at: T0 - 40 * DAY }); // November
    const f = buildForm910(k.ctx, { year: 2026, half: 2 });
    expect([f.from, f.to, f.payments]).toEqual(["2026-07-01", "2026-12-31", 2]);
    expect(f.months.map((m) => m.month)).toEqual(["2026-07", "2026-08", "2026-09", "2026-10", "2026-11", "2026-12"]);
    const income = line(f, "001").valueKzt!;
    expect(income).toBeGreaterThan(200_000);
    expect(f.months.reduce((a, m) => a + m.incomeKzt, 0)).toBe(income);
    expect(line(f, "003").valueKzt).toBe(income - line(f, "002").valueKzt!);
    expect(line(f, "004").valueKzt).toBe(Math.round(income * 0.04));
    expect(f.appendix).toEqual({ rate: 0.04, incomeKzt: income, sharePct: 100, reductionKzt: 0, baseKzt: income, taxKzt: line(f, "004").valueKzt });
    for (const l of f.lines) if (l.valueKzt !== null) expect(Number.isInteger(l.valueKzt)).toBe(true);
  });

  it("leaves the person's own social payments empty instead of guessing", () => {
    const { k } = world();
    const f = buildForm910(k.ctx, { year: 2026, half: 2 });
    for (const n of ["005", "006", "007", "008", "009", "010"]) expect(line(f, n)).toMatchObject({ valueKzt: null, source: "you" });
  });

  it("counts only its own half-year and says whether it is over", () => {
    const { k, pass } = world();
    seedReceipt(k.ctx, { passId: pass, zat: 632_762 });
    const first = buildForm910(k.ctx, { year: 2026, half: 1 });
    expect([first.payments, line(first, "001").valueKzt, line(first, "004").valueKzt, first.closed]).toEqual([0, 0, 0, true]);
    expect(buildForm910(k.ctx, { year: 2026, half: 2 }).closed).toBe(false);
  });

  it("moves a weekend deadline to Monday", () => {
    const { k } = world();
    expect(buildForm910(k.ctx, { year: 2026, half: 1 }).due).toEqual({ file: "2026-08-17", pay: "2026-08-25" }); // 15 Aug 2026 is a Saturday
    expect(buildForm910(k.ctx, { year: 2026, half: 2 }).due).toEqual({ file: "2027-02-15", pay: "2027-02-25" });
  });

  it("takes the local council's rate within 2 to 6%, and flags testnet", () => {
    const { k, pass } = world();
    seedReceipt(k.ctx, { passId: pass, zat: 63_276_200 });
    const f = buildForm910(k.ctx, { year: 2026, half: 2, rateBps: 200 });
    expect(line(f, "004").valueKzt).toBe(Math.round(line(f, "001").valueKzt! * 0.02));
    expect(f.flags).toContain("testnet_valuation");
    expect(() => buildForm910(k.ctx, { year: 2026, half: 2, rateBps: 700 })).toThrow(/2% and 6%/);
  });

  it("refuses years with another form and half-years that have not started", () => {
    const { k } = world();
    expect(() => buildForm910(k.ctx, { year: 2025, half: 2 })).toThrow(/from 2026/);
    expect(() => buildForm910(k.ctx, { year: 2027, half: 1 })).toThrow(/not started/);
  });

  it("holds no ids, addresses or txids", () => {
    const { k, pass } = world();
    seedReceipt(k.ctx, { passId: pass, zat: 632_762, txid: "abcdef-secret-txid", memo: "private memo" });
    expect(JSON.stringify(buildForm910(k.ctx, { year: 2026, half: 2 }))).not.toMatch(/secret|private|utest1|tok1001|Design club/);
  });

  it("finds the half-year of a date", () => {
    expect(halfOf("2026-06-30")).toEqual({ year: 2026, half: 1 });
    expect(halfOf("2026-07-01")).toEqual({ year: 2026, half: 2 });
  });
});

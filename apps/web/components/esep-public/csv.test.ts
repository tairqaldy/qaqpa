import { describe, expect, it } from "vitest";
import { MAX_ROWS, monthRange, monthsOf, normalizedCsv, parsePayments, readDate, zatToZec, zecToZat } from "./csv";

const TODAY = "2026-12-19";
const problems = (text: string) => parsePayments(text, TODAY).problems.map((p) => `${p.line}:${p.problem}`);

describe("parsePayments (browser)", () => {
  it("reads a plain two-column list and normalizes it", () => {
    const r = parsePayments("date,zec\n2026-12-03,0,25\n05.12.2026;1\n", TODAY);
    // A comma list: line 2 has three cells, line 3 one; both are reported, nothing is guessed.
    expect(r.problems.map((p) => p.problem)).toEqual(["columns", "columns"]);
    const ok = parsePayments("Дата;Сумма\n2026-12-03;0,25\n05.12.2026;1 ZEC\n", TODAY);
    expect(ok.problems).toEqual([]);
    expect(normalizedCsv(ok.rows)).toBe("2026-12-03,0.25\n2026-12-05,1");
  });

  it("takes only the date and amount columns of a wallet export; txids, addresses and memos stay out", () => {
    const text = [
      "txid,time,amount,memo,address",
      "a1b2c3,2026-12-01T20:30:00Z,0.5,thanks for the course,utest1xyz",
      "d4e5f6,2026-12-02 10:00:00,0.25,,utest1abc",
    ].join("\n");
    const r = parsePayments(text, TODAY);
    expect(r.problems).toEqual([]);
    expect(r.columns).toEqual({ date: 1, amount: 2, header: true, total: 5 });
    const out = normalizedCsv(r.rows);
    expect(out).toBe("2026-12-02,0.5\n2026-12-02,0.25"); // 20:30 UTC is 01:30 next day in Almaty
    expect(out).not.toMatch(/a1b2|utest|thanks/);
  });

  it("refuses formulas, negatives, bad and future dates", () => {
    expect(problems("2026-12-01,=CMD|' /C calc'!A0")).toEqual(["1:formula"]);
    expect(problems('2026-12-01,"@SUM(A1)"')).toEqual(["1:formula"]);
    expect(problems("=HYPERLINK(1),0.5")).toEqual(["1:formula"]);
    expect(problems("2026-12-01,-0.5")).toEqual(["1:negative"]);
    expect(problems("2026-02-30,0.5")).toEqual(["1:date"]);
    expect(problems("2026-12-20,0.5")).toEqual(["1:future_date"]);
    expect(problems("2015-01-01,0.5")).toEqual(["1:old_date"]);
    expect(problems("2025-12-19,0.5")).toEqual(["1:old_date"]); // older than 365 days, today included
    expect(problems("2025-12-20,0.5")).toEqual([]);
    expect(problems("2026-12-01,0")).toEqual(["1:zero"]);
    expect(problems("2026-12-01,0.123456789")).toEqual(["1:amount"]);
    expect(problems("")).toEqual(["0:empty"]);
    // Plain text: no date column and no amount column, said as such (not as a column-count mismatch).
    expect(problems("hello world\nthis is not a list")).toEqual(["0:no_columns"]);
  });

  it("stops at 500 rows", () => {
    const text = Array.from({ length: MAX_ROWS + 3 }, () => "2026-12-01,0.001").join("\n");
    const r = parsePayments(text, TODAY);
    expect(r.rows).toHaveLength(MAX_ROWS);
    expect(r.problems).toEqual([{ line: MAX_ROWS + 1, problem: "too_many_rows" }]);
  });

  it("helpers: dates, amounts, months", () => {
    expect(readDate("1797674400")).toBe("2026-12-19");
    expect(readDate("2026-12-31T23:30:00+05:00")).toBe("2026-12-31");
    expect(readDate("31.12.2026 10:00")).toBe("2026-12-31");
    expect(zecToZat("0.00000001")).toBe(1);
    expect(zecToZat("99999.99999999")).toBe(9_999_999_999_999);
    expect(zatToZec(150_000_000)).toBe("1.5");
    expect(monthsOf([{ line: 1, date: "2026-11-30", zat: 1 }, { line: 2, date: "2026-12-01", zat: 1 }])).toEqual(["2026-12", "2026-11"]);
    expect(monthRange("2026-02", TODAY)).toEqual({ from: "2026-02-01", to: "2026-02-28" });
    expect(monthRange("2026-12", TODAY)).toEqual({ from: "2026-12-01", to: TODAY }); // the month is still running
    expect(monthRange("2025-12", TODAY)).toEqual({ from: "2025-12-20", to: "2025-12-31" }); // the oldest day with a rate
  });
});

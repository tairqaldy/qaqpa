import { describe, expect, it } from "vitest";
import { form910For } from "@/lib/fixtures/esep";
import { day, form910Csv, form910Halves } from "./form910";

describe("form 910.00 on the web", () => {
  it("the sample form adds up the way the server's does", () => {
    const f = form910For({ year: 2026, half: 2 });
    const v = (c: string) => f.lines.find((l) => l.code === c)?.valueKzt;
    expect(v("910.00.001")).toBeGreaterThan(0);
    expect(f.months.reduce((a, m) => a + m.incomeKzt, 0)).toBe(v("910.00.001"));
    expect(v("910.00.004")).toBe(Math.round(v("910.00.001")! * 0.04));
    expect(v("910.00.010")).toBeNull();
    expect(form910For({ year: 2026, half: 1 }).payments).toBe(0);
  });

  it("offers this half-year and the last, none before 2026", () => {
    expect(form910Halves(Date.UTC(2026, 11, 20))).toEqual([{ year: 2026, half: 2 }, { year: 2026, half: 1 }]);
    expect(form910Halves(Date.UTC(2027, 1, 1))).toEqual([{ year: 2027, half: 1 }, { year: 2026, half: 2 }]);
    expect(form910Halves(Date.UTC(2026, 5, 30, 20))[0]).toEqual({ year: 2026, half: 2 }); // already 1 July in Almaty
    expect(form910Halves(Date.UTC(2026, 2, 1))).toEqual([{ year: 2026, half: 1 }]);
  });

  it("writes Kazakh dates in words whatever the browser knows", () => {
    expect(day("2027-02-15", "kk")).toBe("2027 ж. 15 ақпан");
  });

  it("the CSV leaves the person's own lines empty", () => {
    const csv = form910Csv(form910For({ year: 2026, half: 2 }), (c) => `name "${c}"`);
    expect(csv).toContain('910.00.005,"name ""910.00.005""",\r\n');
    expect(csv.split("\r\n").filter((l) => l.startsWith("2026-"))).toHaveLength(6);
  });
});

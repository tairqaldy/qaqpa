import { describe, expect, it } from "vitest";
import { periodOptions } from "./esep";

describe("Esep periods", () => {
  it("gives the month, its quarter and its half-year", () => {
    const [m, q, h] = periodOptions("2026-12");
    expect(m).toMatchObject({ label: "December 2026", from: "2026-12-01", to: "2026-12-31" });
    expect(q).toMatchObject({ label: "Q4 2026", from: "2026-10-01", to: "2026-12-31" });
    expect(h).toMatchObject({ from: "2026-07-01", to: "2026-12-31" });
  });
  it("handles February and the first half", () => {
    const [m, q, h] = periodOptions("2028-02");
    expect(m.to).toBe("2028-02-29");
    expect(q).toMatchObject({ from: "2028-01-01", to: "2028-03-31" });
    expect(h).toMatchObject({ from: "2028-01-01", to: "2028-06-30" });
  });
});

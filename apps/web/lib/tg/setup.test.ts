import { afterEach, describe, expect, it } from "vitest";
import { mockApi } from "./mock";
import { markLinkShared, parseMockPlan, readLinkShared, setMockPlanOverride, setupProgress, sharedKey, takeHint, requestHint } from "./setup";

afterEach(() => setMockPlanOverride(null));

describe("setupProgress", () => {
  it("is 0 of 4 before the creator data exists", () => {
    const p = setupProgress(null, false);
    expect([p.done, p.next, p.complete]).toEqual([0, "connected", false]);
  });

  it("newcreator: connected and priced, the link is next", () => {
    const view = mockApi("newcreator").creator();
    const p = setupProgress(view, false);
    expect(p.steps.map((s) => s.done)).toEqual([true, true, false, false]);
    expect(p.next).toBe("link");
    expect(p.done).toBe(2);
  });

  it("a shared link moves on to the first member", () => {
    const view = mockApi("newcreator").creator();
    expect(setupProgress(view, true).next).toBe("member");
  });

  it("no plan yet: price is next", () => {
    const view = { ...mockApi("newcreator").creator(), plans: [] as never[] };
    expect(setupProgress(view, false).next).toBe("price");
  });

  it("the fully set up creator has nothing left (members prove the link was shared)", () => {
    const p = setupProgress(mockApi("creator").creator(), false);
    expect(p.complete).toBe(true);
    expect(p.done).toBe(4);
  });
});

describe("link shared store", () => {
  it("remembers per channel, in memory when not persisting", () => {
    const k = sharedKey(null);
    expect(readLinkShared(k, false)).toBe(false);
    markLinkShared(k, false);
    expect(readLinkShared(k, false)).toBe(true);
  });
  it("hints are one-shot", () => {
    requestHint("link");
    expect(takeHint("link")).toBe(true);
    expect(takeHint("link")).toBe(false);
  });
});

describe("price and period params", () => {
  it("parses whole tenge within the bot's limits and the two periods", () => {
    expect(parseMockPlan("3500", "lifetime")).toEqual({ priceKzt: 3500, period: "lifetime" });
    expect(parseMockPlan("3500", null)).toEqual({ priceKzt: 3500 });
    expect(parseMockPlan(null, "monthly")).toEqual({ period: "monthly" });
  });
  it("ignores anything else", () => {
    expect(parseMockPlan("99", "weekly")).toBeNull();
    expect(parseMockPlan("1000001", null)).toBeNull();
    expect(parseMockPlan("12.5", "")).toBeNull();
    expect(parseMockPlan("abc", undefined)).toBeNull();
  });
  it("overrides the mock plan of newcreator and creator", () => {
    setMockPlanOverride({ priceKzt: 3500, period: "lifetime" });
    for (const persona of ["newcreator", "creator"] as const) {
      const plan = mockApi(persona).creator().plans[0]!;
      expect(plan.price.kzt).toBe("3500.00");
      expect(plan.periodDays).toBeNull();
    }
    setMockPlanOverride({ period: "monthly" });
    expect(mockApi("newcreator").creator().plans[0]!.periodDays).toBe(30);
  });
});

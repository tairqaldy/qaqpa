import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as mock from "./mock-server";
import { underpayZec } from "./api";
import type { PassStatus } from "./dto";

beforeEach(() => {
  mock.resetMocks();
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-19T11:30:00Z"));
});
afterEach(() => vi.useRealTimers());

describe("fixtures (api-contract §3)", () => {
  it("cover every PassStatus", () => {
    const statuses = new Set(Object.keys(mock.MOCK_PASSES).map((t) => mock.getPass(t).status));
    const all: PassStatus[] = ["awaiting", "seen", "partial", "active", "grace", "expired"];
    for (const s of all) expect(statuses.has(s), s).toBe(true);
  });
  it("include a lifetime pass and an underpaid pass", () => {
    const lifetime = mock.getPass("demo-lifetime");
    expect(lifetime.lifetime).toBe(true);
    expect(lifetime.plan.periodDays).toBeNull();
    expect(lifetime.expiresAt).toBeNull();
    expect(mock.getPass("demo-partial").remaining?.zec).toBe("0.00232766");
  });
  it("cover the deal states the contract lists", () => {
    const statuses = new Set(Object.keys(mock.MOCK_DEALS).map((t) => mock.getDeal(t).status));
    for (const s of ["awaiting_payment", "funded", "awaiting_transfer", "delivered", "released", "refunded", "disputed"]) {
      expect(statuses.has(s as never), s).toBe(true);
    }
  });
  it("only give the buyer a pay-to address, and only while awaiting payment", () => {
    for (const t of Object.keys(mock.MOCK_DEALS)) {
      const d = mock.getDeal(t);
      if (d.payTo) {
        expect(d.role).toBe("buyer");
        expect(d.status).toBe("awaiting_payment");
      }
    }
  });
  it("load the dashboard data", () => {
    expect(mock.getLedger()).toHaveLength(10);
    expect(mock.getSummary().month).toBe("2026-12");
    expect(mock.getSummary("2026-11")).toMatchObject({ month: "2026-11", revenue: { zat: "0", kzt: "0.00" }, newMembers: 0 });
    expect(mock.getHealth().network).toBe("testnet");
  });
  it("keep balances out of the public health shape (docs/api-examples/health.json)", () => {
    expect(JSON.stringify(mock.getHealth())).not.toMatch(/spendableZec|openDealsZec|creditCents/);
    const admin = mock.getAdminHealth();
    expect(admin.escrow?.spendableZec).toBeDefined();
    expect(admin.overpay.creditCents).not.toBeUndefined();
  });
  it("carry the 20 Dec admin fields: payouts, renewal flags and members now, consistent with the other mocks", () => {
    // Payouts: a released or refunded deal was paid out and mined, with a simulated txid (never a real 64-hex one).
    for (const d of mock.getAdminDeals()) {
      const p = d.payout!;
      if (d.status === "released" || d.status === "refunded") {
        expect(p).toMatchObject({ kind: d.status === "released" ? "release" : "refund", status: "confirmed", abandonable: false });
        expect(p.txid).toMatch(/^sim-/);
      } else {
        expect(p).toEqual({ kind: null, status: "none", txid: null, abandonable: false });
      }
    }
    // Renewals: pass rows say false or true, fee rows null; as many renewals as the Esep mock counts.
    const rows = mock.getLedger();
    for (const r of rows) {
      if (r.source === "pass") expect(typeof r.renewal).toBe("boolean");
      else expect(r.renewal).toBeNull();
    }
    const esep = mock.getEsepPayload({ from: "2026-12-01", to: "2026-12-31", regime: "simplified", lang: "en" });
    expect(rows.filter((r) => r.renewal === true)).toHaveLength(esep.computed.renewals);
    // Members now: the admin plans add up to the summary's activeMembers; the public list doesn't carry them.
    const admin = mock.getAdminPlans();
    expect(admin.map((p) => p.slug)).toEqual(mock.getPlans().map((p) => p.slug));
    expect(admin.reduce((a, p) => a + p.activeMembers, 0)).toBe(mock.getSummary().activeMembers);
    for (const p of mock.getPlans()) expect(p).not.toHaveProperty("activeMembers");
  });
  it("answer a new plan with activeMembers 0, as POST /api/admin/plans does", () => {
    const made = mock.createPlan({ slug: "mock-test-members", title: "Members test", priceKzt: "1000", periodDays: 30, graceDays: 0, maxPeriods: 12 });
    expect(made.activeMembers).toBe(0);
    expect(mock.getAdminPlans().find((p) => p.slug === "mock-test-members")?.activeMembers).toBe(0);
  });
  it("sort the ledger oldest first, like the server (W12)", () => {
    const at = mock.getLedger().map((r) => r.at);
    expect([...at].sort()).toEqual(at);
  });
  it("forget a pass in the server's order: access, Telegram, confirming, then 204 and a dead link (PRIV-6)", () => {
    const refusal = (token: string) => {
      try {
        mock.forgetPass(token);
      } catch (e) {
        return e instanceof mock.MockRefused ? [e.status, e.message] : e;
      }
      return "ok";
    };
    expect(refusal("demo-active")).toEqual([409, expect.stringContaining("still gives access")]);
    expect(refusal("demo-lifetime")).toEqual([409, expect.stringContaining("lifetime")]);
    expect(refusal("demo-telegram")).toEqual([401, expect.stringContaining("/forget")]);
    expect(refusal("demo-seen")).toEqual([409, expect.stringContaining("confirming")]);
    expect(refusal("demo-expired")).toBe("ok");
    expect(() => mock.getPass("demo-expired")).toThrowError(mock.MockNotFound);
    expect(refusal("demo-expired")).toBe("ok"); // again: 204
    expect(() => mock.forgetPass("nope")).toThrowError(mock.MockNotFound);
  });
  it("forget one side of a finished deal; refuse an open one (PRIV-6)", () => {
    expect(() => mock.forgetDeal("demo-buyer-awaiting-payment")).toThrowError(/not over yet/);
    const first = mock.forgetDeal("demo-seller-released");
    expect(first).toMatchObject({ role: "seller", already: false, refundAddressKept: false });
    expect(() => mock.getDeal("demo-seller-released")).toThrowError(mock.MockNotFound);
    expect(mock.forgetDeal("demo-seller-released")).toMatchObject({ dealId: first.dealId, already: true });
    // A repeat gives the first answer's refund-address flag, as the server reads it from the row.
    const buyer = mock.forgetDeal("demo-buyer-refunded");
    expect(mock.forgetDeal("demo-buyer-refunded")).toEqual({ ...buyer, already: true });
  });
  it("underpayZec: a share of what is owed in whole zatoshi, as the demo route's ZEC string", () => {
    expect(underpayZec("632766", 0.5)).toBe("0.00316383");
    expect(underpayZec("250000000", 0.5)).toBe("1.25");
    expect(underpayZec("200000000", 0.5)).toBe("1");
    expect(underpayZec("1", 0.5)).toBeNull();
    expect(underpayZec("632766", 1)).toBeNull();
    expect(underpayZec("oops", 0.5)).toBeNull();
  });
  it("refuse a renewal quote for a paused plan (BOT-10)", () => {
    expect(() => mock.quotePass("demo-paused", 1)).toThrowError(/no longer sells passes/);
    expect(() => mock.quotePass("demo-paused-pay", 2)).toThrowError(/no longer sells passes/);
  });
  it("create a practice pass from the public plan list", () => {
    expect(mock.getPlans().some((p) => p.slug === "practice")).toBe(true);
    expect(mock.createPass("practice").url).toBe("/p/demo");
    expect(() => mock.createPass("nope")).toThrowError(mock.MockNotFound);
  });
  it("never put addresses or Telegram ids in the AI payload", () => {
    const json = JSON.stringify(mock.getEsepPayload({ from: "2026-12-01", to: "2026-12-31", regime: "self_employed", lang: "ru" }));
    expect(json).not.toMatch(/utest1|zs1|u1[a-z0-9]{20}|t\.me|txid/i);
  });
});

describe("quotes (F-PASS-7)", () => {
  it("multiplies the per-period amount exactly and refreshes the expiry", () => {
    const q = mock.quotePass("demo", 3);
    expect(q.periods).toBe(3);
    expect(q.zat).toBe("1898298");
    expect(q.zec).toBe("0.01898298");
    expect(q.kzt).toBe("6000.00");
    expect(q.uri).toContain("amount=0.01898298");
    expect(q.expiresAt).toBe("2026-12-19T12:00:00Z");
  });
  it("caps periods at maxPeriods and lifetime at one", () => {
    expect(mock.quotePass("demo", 99).periods).toBe(12);
    expect(mock.quotePass("demo-lifetime", 3).periods).toBe(1);
  });
});

describe("simulated pass flow", () => {
  it("goes awaiting → seen → active", () => {
    expect(mock.getPass("demo").status).toBe("awaiting");
    const seen = mock.simulatePass("demo");
    expect(seen.status).toBe("seen");
    expect(seen.payments[0].simulated).toBe(true);
    expect(seen.payments[0].confirmations).toBe(0);
    vi.advanceTimersByTime(7000);
    const active = mock.getPass("demo");
    expect(active.status).toBe("active");
    expect(active.telegramUrl).not.toBeNull();
    expect(active.expiresAt).not.toBeNull();
  });
  it("handles an underpayment, then the rest", () => {
    const partial = mock.simulatePass("demo", 0.5);
    expect(partial.status).toBe("partial");
    expect(partial.remaining?.zat).toBe("316383");
    const seen = mock.simulatePass("demo");
    expect(seen.status).toBe("seen");
    expect(seen.remaining).toBeNull();
  });
});

describe("simulated deal flow", () => {
  it("goes awaiting_payment → funded → awaiting_transfer → released", () => {
    const funded = mock.simulateDeal("demo-buyer", "payment");
    expect(funded.status).toBe("funded");
    expect(funded.payTo).toBeNull();
    vi.advanceTimersByTime(4000);
    expect(mock.getDeal("demo-buyer").status).toBe("awaiting_transfer");
    expect(mock.simulateDeal("demo-buyer", "transfer").status).toBe("verified");
    vi.advanceTimersByTime(4000);
    expect(mock.getDeal("demo-buyer").status).toBe("releasing");
    vi.advanceTimersByTime(4000);
    const released = mock.getDeal("demo-buyer");
    expect(released.status).toBe("released");
    expect(released.payout?.zec).toBe("0.0495");
    expect(released.timeline.at(-1)?.type).toBe("released");
  });
  it("ignores steps that don't fit the status", () => {
    expect(mock.simulateDeal("demo-seller-released", "payment").status).toBe("released");
  });
});

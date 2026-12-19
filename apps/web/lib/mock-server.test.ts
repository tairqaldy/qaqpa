import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as mock from "./mock-server";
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
    expect(mock.getHealth().network).toBe("testnet");
  });
  it("keep balances out of the public health shape (docs/api-examples/health.json)", () => {
    expect(JSON.stringify(mock.getHealth())).not.toMatch(/spendableZec|openDealsZec|creditCents/);
    const admin = mock.getAdminHealth();
    expect(admin.escrow?.spendableZec).toBeDefined();
    expect(admin.overpay.creditCents).not.toBeUndefined();
  });
  it("sort the ledger oldest first, like the server (W12)", () => {
    const at = mock.getLedger().map((r) => r.at);
    expect([...at].sort()).toEqual(at);
  });
  it("fail where the server has no route: forget answers not found (W4)", () => {
    expect(() => mock.forgetPass("demo-active")).toThrowError(mock.MockNotFound);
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

import { describe, expect, it } from "vitest";
import { blocksToMinutes, daysLeft, monthTitle, nextStep, paidZec, passMainAction, roundZec, tgDealKey } from "./view";

describe("view helpers", () => {
  it("names the month in each language", () => {
    expect(monthTitle("2026-12", "en")).toBe("December 2026");
    expect(monthTitle("2026-12", "ru")).toBe("Декабрь 2026");
    expect(monthTitle("2026-01", "kk")).toBe("Қаңтар 2026");
    expect(monthTitle("bad", "kk")).toBe("bad");
  });

  it("adds payments exactly", () => {
    expect(paidZec([{ zec: "0.00632766" }, { zec: "0.00641309" }])).toBe("0.01274075");
    expect(paidZec([])).toBe("0");
  });

  it("offers pay while waiting for money, the invite while access is safe, renew near the end", () => {
    const now = Date.parse("2026-12-20T09:00:00Z");
    const day = 86_400_000;
    const p = (status: "active" | "grace" | "partial" | "awaiting" | "seen", o: { lifetime?: boolean; days?: number | null; invite?: boolean } = {}) => ({
      status,
      lifetime: o.lifetime ?? false,
      expiresAt: o.days === null || o.days === undefined ? null : new Date(now + o.days * day).toISOString(),
      channelUrl: o.invite === false ? null : "https://t.me/atd_zcash_bot?start=x",
    });
    expect(passMainAction(p("partial"), now)).toBe("pay");
    expect(passMainAction(p("awaiting", { lifetime: true }), now)).toBe("pay");
    expect(passMainAction(p("grace", { days: -1 }), now)).toBe("renew");
    expect(passMainAction(p("active", { days: 12 }), now)).toBe("invite");
    expect(passMainAction(p("active", { days: 3 }), now)).toBe("renew");
    expect(passMainAction(p("active", { days: 12, invite: false }), now)).toBe("renew");
    expect(passMainAction(p("active", { lifetime: true }), now)).toBe("invite");
    expect(passMainAction(p("active", { lifetime: true, invite: false }), now)).toBeNull();
    expect(passMainAction(p("seen"), now)).toBeNull();
  });

  it("counts days, minutes and rounds amounts for lists", () => {
    const now = Date.parse("2026-12-20T09:00:00Z");
    expect(daysLeft("2027-01-01T09:00:00Z", now)).toBe(12);
    expect(daysLeft("2026-12-20T20:00:00Z", now)).toBeNull();
    expect(blocksToMinutes(4)).toBe(5);
    expect(blocksToMinutes(0)).toBe(1);
    expect(roundZec("0.00641309")).toBe("0.0064");
    expect(roundZec("0.00635")).toBe("0.0064");
    expect(roundZec("0.0474")).toBe("0.0474");
  });

  it("says what happens next on every open deal, from the viewer's side", () => {
    const base = {
      role: "buyer" as const,
      actions: [],
      awaitingYourPayment: false,
      payBy: null,
      acceptBy: null,
      terms: { kind: "service" as const, assetRef: null, what: "Logo", deliverBy: "2026-12-21T07:00:00Z", acceptance: "buyer_confirms" as const, lang: "en" as const },
      timeline: [],
      funded: { zat: "0", zec: "0" },
      price: { zat: "3000000", zec: "0.03", kztInfo: "9482.19" },
      payout: null,
    };
    expect(nextStep({ ...base, status: "offered", actions: [{ id: "accept", via: "bot" }] })).toMatchObject({ parts: [{ key: "acceptInBot" }], strong: true });
    expect(nextStep({ ...base, status: "awaiting_payment", awaitingYourPayment: true, payBy: "2026-12-20T15:00:00Z" })?.parts[0]).toEqual({ key: "payBy", date: "2026-12-20T15:00:00Z" });
    expect(nextStep({ ...base, status: "in_progress", role: "seller", actions: [{ id: "delivered", via: "api" }] })).toMatchObject({ parts: [{ key: "deliverBy" }], strong: true });
    const username = { ...base, status: "awaiting_transfer" as const, terms: { ...base.terms, kind: "tg_username" as const } };
    expect(nextStep({ ...username, role: "seller" })?.parts[0].key).toBe("usernameSeller");
    expect(nextStep({ ...username, role: "buyer" })?.parts[0].key).toBe("usernameBuyer");
    const delivered = nextStep({
      ...base,
      status: "delivered",
      acceptBy: "2026-12-21T07:00:00Z",
      timeline: [{ at: "2026-12-20T05:00:00Z", type: "delivered", note: "Files sent in the bot chat" }],
    });
    expect(delivered?.parts).toEqual([
      { key: "deliveredBuyerNote", note: "Files sent in the bot chat" },
      { key: "autoAccept", date: "2026-12-21T07:00:00Z" },
    ]);
    expect(nextStep({ ...base, status: "verified" })?.parts[0].key).toBe("verifiedBuyer");
    expect(nextStep({ ...base, status: "released" })).toBeNull();
  });

  it("reads a short payment from funded, a seen one from the timeline", () => {
    const base = { status: "awaiting_payment" as const, payout: null, price: { zat: "2000000", zec: "0.02", kztInfo: "6321.00" }, timeline: [] };
    expect(tgDealKey({ ...base, funded: { zat: "0", zec: "0" } })).toBe("awaitingPayment");
    expect(tgDealKey({ ...base, funded: { zat: "500000", zec: "0.005" } })).toBe("partial");
    expect(tgDealKey({ ...base, funded: { zat: "0", zec: "0" }, timeline: [{ at: "2026-12-20T09:00:00Z", type: "payment_seen" }] })).toBe("seen");
  });
});

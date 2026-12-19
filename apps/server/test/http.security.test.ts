// Regression tests for the HTTP layer's security findings: AUTH-2 (IPv6 /64 rate-limit key), AUTH-3 (bounded limiter),
// AUTH-4 (the admin lockout never refuses the right token), PRIV-6 (deal "Delete my data" route), WEB-1 (no image optimizer).
import { describe, it, expect } from "vitest";
import { makeTestKit, type TestKit } from "@qaqpa/core/testing";
import { createDeal, dealById, declineDeal, type DealTerms } from "@qaqpa/core/deals";
import { createApp, Limiter, LIMITER_MAX_KEYS, limitKey } from "../src/http/app.ts";
import { fileURLToPath } from "node:url";

const AUTH = { Authorization: "Bearer test-admin-token-123456" };
const BAD = { Authorization: "Bearer wrong-token-xxxxxxxxxx" };
const viaProxy = (app: ReturnType<typeof createApp>, xff: string, path = "/api/passes") =>
  app.request(path, { method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": xff }, body: "{}" },
    { incoming: { socket: { remoteAddress: "127.0.0.1" } } });
const getFrom = (app: ReturnType<typeof createApp>, addr: string, path: string, headers: Record<string, string> = {}) =>
  app.request(path, { headers }, { incoming: { socket: { remoteAddress: addr } } });

describe("AUTH-2: an IPv6 client is limited per /64, not per address", () => {
  it("limitKey: IPv6 to its /64, IPv4-mapped and NAT64 to IPv4, everything else unchanged", () => {
    expect(limitKey("2001:db8:1:2:3:4:5:6")).toBe("2001:db8:1:2::/64");
    expect(limitKey("2001:DB8:1::1")).toBe("2001:db8:1:0::/64");
    expect(limitKey("2001:0db8:0001:0000:ffff:ffff:ffff:ffff")).toBe("2001:db8:1:0::/64");
    expect(limitKey("[2001:db8::1]")).toBe("2001:db8:0:0::/64");
    expect(limitKey("fe80::1%eth0")).toBe("fe80:0:0:0::/64");
    expect(limitKey("::")).toBe("0:0:0:0::/64");
    expect(limitKey("::ffff:1.2.3.4")).toBe("1.2.3.4");
    expect(limitKey("::ffff:102:304")).toBe("1.2.3.4");
    expect(limitKey("64:ff9b::9.8.7.6")).toBe("9.8.7.6");
    expect(limitKey("1.2.3.4")).toBe("1.2.3.4");
    expect(limitKey("unknown")).toBe("unknown");
    expect(limitKey("not:an:address")).toBe("not:an:address");
  });

  it("50 POST /api/passes from 50 addresses in one /64 get 10 through, as one address does; another /64 has its own budget", async () => {
    const app = createApp(makeTestKit({ TRUST_PROXY: true }).ctx);
    const codes: number[] = [];
    for (let i = 1; i <= 50; i++) codes.push((await viaProxy(app, `2001:db8:1:0::${i.toString(16)}`)).status);
    expect(codes.filter((c) => c !== 429)).toHaveLength(10);
    expect(codes.slice(10).every((c) => c === 429)).toBe(true);
    expect((await viaProxy(app, "2001:db8:1:0:ffff:ffff:ffff:ffff")).status).toBe(429); // the far end of the same /64
    expect((await viaProxy(app, "2001:db8:1:1::1")).status).toBe(400);                  // the next /64: its own bucket
    expect((await viaProxy(app, "198.51.100.7")).status).toBe(400);
  });

  it("the admin failure limit counts per /64 too", async () => {
    const app = createApp(makeTestKit().ctx);
    for (let i = 1; i <= 30; i++) expect((await getFrom(app, `2001:db8:7::${i.toString(16)}`, "/api/admin/plans", BAD)).status).toBe(401);
    expect((await getFrom(app, "2001:db8:7::abcd", "/api/admin/plans", BAD)).status).toBe(429);
  });
});

describe("AUTH-3: the limiter stays bounded and cheap under a flood of new keys", () => {
  it("holds at most LIMITER_MAX_KEYS keys, drops the oldest window first, and new keys stay O(1)", () => {
    const clock = { t: 1_000_000, now() { return this.t; } };
    const l = new Limiter(() => clock.now(), 10);
    for (let i = 0; i < 60_000; i++) l.hit(`k${i}`);
    expect(l.size).toBeLessThanOrEqual(LIMITER_MAX_KEYS);
    expect(l.size).toBe(LIMITER_MAX_KEYS);
    const t0 = performance.now();
    for (let i = 0; i < 10_000; i++) l.hit(`n${i}`); // at the cap, every key in its window: no full sweep per key
    expect(performance.now() - t0).toBeLessThan(500);
    expect(l.size).toBe(LIMITER_MAX_KEYS);
    // a live key keeps counting (its first hit was in the loop above); the oldest ones were the ones dropped
    for (let i = 0; i < 9; i++) expect(l.hit("n9999")).toBe(true);
    expect(l.hit("n9999")).toBe(false);
    expect(l.full("n9999")).toBe(true);
    expect(l.full("k0")).toBe(false);
  });

  it("sweeps expired windows once the window has passed", () => {
    const clock = { t: 1_000_000, now() { return this.t; } };
    const l = new Limiter(() => clock.now(), 10);
    for (let i = 0; i < 1000; i++) l.hit(`k${i}`);
    expect(l.size).toBe(1000);
    clock.t += 61;
    l.hit("fresh");
    expect(l.size).toBe(1);
  });
});

describe("AUTH-4: a visitor who shares the admin's key cannot lock the admin out", () => {
  it("TRUST_PROXY=0 behind a proxy: 31 wrong tokens through the proxy, then the right token through it still gets 200", async () => {
    const kit = makeTestKit({ TRUST_PROXY: false });
    const app = createApp(kit.ctx);
    const PROXY = "127.0.0.1"; // every visitor and the admin arrive from the proxy
    for (let i = 0; i < 30; i++) expect((await getFrom(app, PROXY, "/api/admin/plans", BAD)).status).toBe(401);
    expect((await getFrom(app, PROXY, "/api/admin/plans", BAD)).status).toBe(429);
    expect((await getFrom(app, PROXY, "/api/admin/plans")).status).toBe(429); // no token is a wrong token
    const ok = await getFrom(app, PROXY, "/api/admin/plans", AUTH);
    expect(ok.status).toBe(200);
    expect(Array.isArray(await ok.json())).toBe(true);
    expect((await getFrom(app, PROXY, "/api/admin/health", AUTH)).status).toBe(200);
  });

  it("30 anonymous POSTs through the proxy use up the shared POST bucket, and admin POSTs with the right token still work", async () => {
    const kit = makeTestKit({ TRUST_PROXY: false });
    const app = createApp(kit.ctx);
    const post = (path: string, headers: Record<string, string> = {}, body = "{}") =>
      app.request(path, { method: "POST", headers: { "content-type": "application/json", ...headers }, body }, { incoming: { socket: { remoteAddress: "127.0.0.1" } } });
    for (let i = 0; i < 30; i++) expect((await post(`/api/passes/${"x".repeat(22)}/forget`)).status).not.toBe(429);
    expect((await post(`/api/passes/${"x".repeat(22)}/forget`)).status).toBe(429);
    // a wrong token is not the admin: still in the shared bucket
    expect((await post("/api/admin/deals/1/resolve", BAD, JSON.stringify({ action: "retry_payout" }))).status).toBe(429);
    // the right token: past the bucket, to the route (deal 1 does not exist: 404, not 429)
    expect((await post("/api/admin/deals/1/resolve", AUTH, JSON.stringify({ action: "retry_payout" }))).status).toBe(404);
    // MONEY-3: abandon_payout is an action the route takes (404 for the missing deal, not 400 for an unknown action)
    expect((await post("/api/admin/deals/1/resolve", AUTH, JSON.stringify({ action: "abandon_payout" }))).status).toBe(404);
    const plan = await post("/api/admin/plans", AUTH, JSON.stringify({ slug: "after-lockout", title: "T", chatId: "-1001", priceKzt: "1000.00", periodDays: 30, graceDays: 0, maxPeriods: 1 }));
    expect(plan.status).toBeLessThan(300);
  });
});

describe("PRIV-6: POST /api/deals/:token/forget deletes one side of a finished deal", () => {
  const H = 3600;
  const terms = (k: TestKit): DealTerms => ({ kind: "service", assetRef: null, what: "Logo design", priceZat: 5_000_000, deliverBy: k.clock.now() + 24 * H, acceptance: "buyer_confirms", lang: "en" });
  const forget = (app: ReturnType<typeof createApp>, token: string) =>
    app.request(`/api/deals/${token}/forget`, { method: "POST" }, { incoming: { socket: { remoteAddress: "1.2.3.4" } } });

  it("a side no Telegram account holds: 200 with its role, again 200 already; the page link then 404s", async () => {
    const k = makeTestKit({ DEMO_MODE: false });
    const d = await createDeal(k.ctx, { role: "seller", tgUserId: null, terms: terms(k), address: await k.watch.addressAt(9001) });
    const app = createApp(k.ctx);
    const open = await forget(app, d.sellerToken);
    expect(open.status).toBe(409); // still offered
    expect((await open.json()).error.code).toBe("conflict");
    declineDeal(k.ctx, d.buyerToken);
    expect(dealById(k.ctx, d.dealId)!.status).toBe("cancelled");
    const r = await forget(app, d.sellerToken);
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ dealId: d.dealId, role: "seller", already: false, refundAddressKept: false });
    expect(dealById(k.ctx, d.dealId)).toMatchObject({ seller_tg_id: null, seller_payout_ua: null, status: "cancelled" });
    expect(await (await forget(app, d.sellerToken)).json()).toMatchObject({ dealId: d.dealId, already: true });
    expect((await app.request(`/api/deals/${d.sellerToken}`)).status).toBe(404);
    expect((await forget(app, "x".repeat(40))).status).toBe(404);
  });

  it("a side a Telegram account holds: 401 over HTTP and nothing changes", async () => {
    const k = makeTestKit({ DEMO_MODE: false });
    const d = await createDeal(k.ctx, { role: "seller", tgUserId: "1001", terms: terms(k), address: await k.watch.addressAt(9001) });
    declineDeal(k.ctx, d.buyerToken);
    const before = dealById(k.ctx, d.dealId)!;
    const r = await forget(createApp(k.ctx), d.sellerToken);
    expect(r.status).toBe(401);
    expect((await r.json()).error.code).toBe("unauthorized");
    expect(dealById(k.ctx, d.dealId)).toEqual(before);
  });
});

describe("WEB-1: the Next image optimizer is off, so /_next/image cannot replay requests to /api", () => {
  it("next.config.ts sets images.unoptimized", async () => {
    // Loaded at run time by path, so the server's type check does not pull in Next's types.
    const path = fileURLToPath(new URL("../../web/next.config.ts", import.meta.url));
    const cfg = ((await import(path)) as { default: { images?: { unoptimized?: boolean } } }).default;
    expect(cfg.images?.unoptimized).toBe(true);
  });
});

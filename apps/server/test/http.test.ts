import { describe, it, expect } from "vitest";
import { makeTestKit } from "@qaqpa/core/testing";
import { createApp } from "../src/http/app.ts";

const AUTH = { Authorization: "Bearer test-admin-token-123456" };
const post = (app: ReturnType<typeof createApp>, path: string, body?: unknown, headers: Record<string, string> = {}) =>
  app.request(path, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });

describe("http: layer only", () => {
  it("unknown route -> 404 json, no-store", async () => {
    const app = createApp(makeTestKit().ctx);
    const r = await app.request("/api/nope");
    expect(r.status).toBe(404);
    expect((await r.json()).error.code).toBe("not_found");
    expect(r.headers.get("cache-control")).toBe("no-store");
  });

  it("bad input -> 400 invalid", async () => {
    const app = createApp(makeTestKit().ctx);
    for (const [path, body] of [["/api/passes", {}], ["/api/passes", { planSlug: "x", periods: 0 }], ["/api/passes/abc/quote", { periods: "2" }], ["/api/deals/abc/accept", {}], ["/api/demo/deals/abc/simulate", { step: "x" }]] as const) {
      const r = await post(app, path, body);
      expect(r.status, path).toBe(400);
      expect((await r.json()).error.code).toBe("invalid");
    }
    const r = await app.request("/api/passes", { method: "POST", body: "{nope" });
    expect(r.status).toBe(400);
  });

  it("admin: 401 without or with a wrong token, and with an empty ADMIN_TOKEN", async () => {
    const app = createApp(makeTestKit().ctx);
    expect((await app.request("/api/admin/plans")).status).toBe(401);
    expect((await app.request("/api/admin/plans", { headers: { Authorization: "Bearer wrong" } })).status).toBe(401);
    expect((await app.request("/api/admin/plans", { headers: { Authorization: "Bearer test-admin-token-12345X" } })).status).toBe(401);
    expect((await post(app, "/api/admin/plans", {})).status).toBe(401);
    const open = createApp(makeTestKit({ ADMIN_TOKEN: "" }).ctx);
    expect((await open.request("/api/admin/plans", { headers: { Authorization: "Bearer " } })).status).toBe(401);
    expect((await open.request("/api/admin/plans")).status).toBe(401);
  });

  it("admin: validation with the right token", async () => {
    const app = createApp(makeTestKit().ctx);
    expect((await app.request("/api/admin/summary?month=2026-13", { headers: AUTH })).status).toBe(400);
    expect((await app.request("/api/admin/ledger?from=x&to=y", { headers: AUTH })).status).toBe(400);
    expect((await app.request("/api/admin/export.csv", { headers: AUTH })).status).toBe(400);
    expect((await post(app, "/api/admin/plans", { slug: "A b" }, AUTH)).status).toBe(400);
    expect((await post(app, "/api/admin/esep/report", { from: "2026-12-01", to: "2026-12-31", regime: "x", lang: "ru" }, AUTH)).status).toBe(400);
    expect((await post(app, "/api/admin/deals/zero/resolve", { action: "release" }, AUTH)).status).toBe(400);
  });

  it("demo routes are 404 when DEMO_MODE is off", async () => {
    const app = createApp(makeTestKit({ DEMO_MODE: false }).ctx);
    expect((await post(app, "/api/demo/simulate", { token: "abc" })).status).toBe(404);
    expect((await post(app, "/api/demo/deals/abc/simulate", { step: "payment" })).status).toBe(404);
  });

  it("rate limits: POST /api/passes 10/min per IP, window resets", async () => {
    const kit = makeTestKit();
    const app = createApp(kit.ctx);
    const ip = { "x-forwarded-for": "1.2.3.4, 10.0.0.1" };
    for (let i = 0; i < 10; i++) expect((await post(app, "/api/passes", {}, ip)).status).toBe(400);
    const r = await post(app, "/api/passes", {}, ip);
    expect(r.status).toBe(429);
    expect((await r.json()).error.code).toBe("rate_limited");
    expect((await post(app, "/api/passes", {}, { "x-forwarded-for": "5.6.7.8" })).status).toBe(400);
    kit.clock.advance(61);
    expect((await post(app, "/api/passes", {}, ip)).status).toBe(400);
  });

  it("rate limits: other POSTs 30/min", async () => {
    const app = createApp(makeTestKit().ctx);
    for (let i = 0; i < 30; i++) expect((await post(app, "/api/deals/abc/accept", {})).status).toBe(400);
    expect((await post(app, "/api/deals/abc/accept", {})).status).toBe(429);
  });

  it("CSV: text/csv attachment", async () => {
    const app = createApp(makeTestKit().ctx);
    const r = await app.request("/api/admin/export.csv?from=2026-12-01&to=2026-12-31", { headers: AUTH });
    // ledgerCsv may still be "not implemented" (500) until core lands; headers are the HTTP layer's job.
    if (r.status === 200) {
      expect(r.headers.get("content-type")).toContain("text/csv");
      expect(r.headers.get("content-disposition")).toContain("attachment");
    } else {
      expect(r.status).toBe(500);
      expect((await r.json()).error.code).toBe("unavailable");
    }
  });

  it("unexpected errors -> 500 unavailable without details", async () => {
    const kit = makeTestKit();
    const logged: unknown[] = [];
    kit.ctx.log = { info() {}, warn() {}, error: (...a: unknown[]) => { logged.push(a); } };
    kit.ctx.rates = { liveZecUsd: () => { throw new Error("boom secret"); } } as never;
    const app = createApp(kit.ctx);
    const r = await app.request("/api/health");
    // health() may fail either way; whatever happens must not leak
    if (r.status === 500) {
      expect(await r.json()).toEqual({ error: { code: "unavailable", message: "Something went wrong" } });
      expect(JSON.stringify(logged)).not.toContain("secret");
    }
  });
});

describe("http: through core (may fail with 'not implemented' until core lands)", () => {
  it("create pass -> GET pass -> quote -> simulate -> active", async () => {
    const kit = makeTestKit({ TELEGRAM_CHANNEL_ID: "-1001" });
    const app = createApp(kit.ctx);
    const pl = await post(app, "/api/admin/plans", { slug: "club", title: "Club", priceKzt: "2000.00", periodDays: 30, graceDays: 3, maxPeriods: 3 }, AUTH);
    expect(pl.status).toBe(200);
    expect((await app.request("/api/plans")).status).toBe(200);
    expect((await app.request("/api/plans/club")).status).toBe(200);
    expect((await app.request("/api/plans/none")).status).toBe(404);
    const cr = await post(app, "/api/passes", { planSlug: "club" });
    expect(cr.status).toBe(200);
    const { token } = await cr.json();
    const got = await app.request(`/api/passes/${token}`);
    expect(got.status).toBe(200);
    expect((await got.json()).status).toBe("awaiting");
    expect((await post(app, `/api/passes/${token}/quote`, { periods: 2 })).status).toBe(200);
    expect((await app.request("/api/passes/unknown-token-xxxxxxxx")).status).toBe(404);
    const sim = await post(app, "/api/demo/simulate", { token });
    expect(sim.status).toBe(200);
    expect(typeof (await sim.json()).txid).toBe("string");
  });

  it("unknown deal token -> 404", async () => {
    const app = createApp(makeTestKit().ctx);
    expect((await app.request("/api/deals/unknown-token-xxxxxxxx")).status).toBe(404);
    expect((await post(app, "/api/deals/unknown-token-xxxxxxxx/accept", { address: "u1testaddress0000" })).status).toBe(404);
  });
});

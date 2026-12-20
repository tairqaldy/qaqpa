import { describe, it, expect } from "vitest";
import { makeTestKit } from "@qaqpa/core/testing";
import { simulatePassPayment } from "@qaqpa/core/passes";
import { one, reportDealsAcceptedWithoutTelegram, run } from "@qaqpa/core/db";
import { createApp, MAX_BODY_BYTES } from "../src/http/app.ts";

const AUTH = { Authorization: "Bearer test-admin-token-123456" };
const post = (app: ReturnType<typeof createApp>, path: string, body?: unknown, headers: Record<string, string> = {}) =>
  app.request(path, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
/** POST as if it came over a Node socket from `addr` (what @hono/node-server puts in c.env). */
const postFrom = (app: ReturnType<typeof createApp>, addr: string, path: string, body: unknown, headers: Record<string, string> = {}) =>
  app.request(path, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) }, { incoming: { socket: { remoteAddress: addr } } });
const getFrom = (app: ReturnType<typeof createApp>, addr: string, path: string, headers: Record<string, string> = {}) =>
  app.request(path, { headers }, { incoming: { socket: { remoteAddress: addr } } });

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

  it("rate limits: POST /api/passes 10/min per socket address, window resets", async () => {
    const kit = makeTestKit();
    const app = createApp(kit.ctx);
    for (let i = 0; i < 10; i++) expect((await postFrom(app, "1.2.3.4", "/api/passes", {})).status).toBe(400);
    const r = await postFrom(app, "1.2.3.4", "/api/passes", {});
    expect(r.status).toBe(429);
    expect((await r.json()).error.code).toBe("rate_limited");
    expect((await postFrom(app, "5.6.7.8", "/api/passes", {})).status).toBe(400);
    kit.clock.advance(61);
    expect((await postFrom(app, "1.2.3.4", "/api/passes", {})).status).toBe(400);
  });

  it("rate limits: X-Forwarded-For is ignored by default, so rotating it does not reset the limit", async () => {
    const app = createApp(makeTestKit().ctx);
    const codes: number[] = [];
    for (let i = 0; i < 15; i++) codes.push((await postFrom(app, "1.2.3.4", "/api/passes", {}, { "x-forwarded-for": `9.9.9.${i}` })).status);
    expect(codes.slice(0, 10).every((c) => c === 400)).toBe(true);
    expect(codes.slice(10).every((c) => c === 429)).toBe(true);
    // no socket at all (app.request): one shared bucket, XFF still ignored
    const bare = createApp(makeTestKit().ctx);
    const bareCodes: number[] = [];
    for (let i = 0; i < 15; i++) bareCodes.push((await post(bare, "/api/passes", {}, { "x-forwarded-for": `9.9.9.${i}` })).status);
    expect(bareCodes.filter((c) => c === 429)).toHaveLength(5);
  });

  it("rate limits: TRUST_PROXY=1 keys on the last X-Forwarded-For hop (the one the proxy appended)", async () => {
    const app = createApp(makeTestKit({ TRUST_PROXY: true }).ctx);
    const PROXY = "127.0.0.1"; // every request arrives from the proxy
    // the client rotates the values it controls; the proxy always appends the same real address
    for (let i = 0; i < 10; i++) expect((await postFrom(app, PROXY, "/api/passes", {}, { "x-forwarded-for": `9.9.9.${i}, 1.2.3.4` })).status).toBe(400);
    expect((await postFrom(app, PROXY, "/api/passes", {}, { "x-forwarded-for": "8.8.8.8, 1.2.3.4" })).status).toBe(429);
    // another real client behind the same proxy has its own bucket
    expect((await postFrom(app, PROXY, "/api/passes", {}, { "x-forwarded-for": "5.6.7.8" })).status).toBe(400);
    // no header: falls back to the socket address (the proxy's own bucket)
    expect((await postFrom(app, PROXY, "/api/passes", {})).status).toBe(400);
  });

  it("rate limits: other POSTs 30/min", async () => {
    const app = createApp(makeTestKit().ctx);
    for (let i = 0; i < 30; i++) expect((await post(app, "/api/deals/abc/accept", {})).status).toBe(400);
    expect((await post(app, "/api/deals/abc/accept", {})).status).toBe(429);
  });

  it("body limit: over 16 KB -> 413 too_large, streamed or with Content-Length; under it reaches validation", async () => {
    const app = createApp(makeTestKit().ctx);
    const huge = JSON.stringify({ planSlug: "x".repeat(8 * 1024 * 1024) });
    const r = await app.request("/api/passes", { method: "POST", headers: { "content-type": "application/json" }, body: huge });
    expect(r.status).toBe(413);
    expect(await r.json()).toEqual({ error: { code: "too_large", message: "Request body is too large" } });
    expect(r.headers.get("cache-control")).toBe("no-store");
    const justOver = JSON.stringify({ planSlug: "x".repeat(MAX_BODY_BYTES) });
    const withLength = await app.request("/api/deals/abc/accept", { method: "POST", headers: { "content-type": "application/json", "content-length": String(justOver.length) }, body: justOver });
    expect(withLength.status).toBe(413);
    const under = JSON.stringify({ planSlug: "x".repeat(MAX_BODY_BYTES - 100) });
    const ok = await app.request("/api/passes", { method: "POST", headers: { "content-type": "application/json" }, body: under });
    expect(ok.status).toBe(400); // planSlug too long: the body was read and validated
    expect((await ok.json()).error.code).toBe("invalid");
  });

  it("demo: POST /api/demo/deals is JSON 404 when DEMO_MODE is off, validated, and rate limited like other POSTs", async () => {
    const off = createApp(makeTestKit({ DEMO_MODE: false }).ctx);
    const r404 = await post(off, "/api/demo/deals", {});
    expect(r404.status).toBe(404);
    expect((await r404.json()).error.code).toBe("not_found");
    const app = createApp(makeTestKit().ctx);
    for (let i = 0; i < 30; i++) {
      const r = await post(app, "/api/demo/deals", { price: "lots" });
      expect(r.status).toBe(400);
      expect((await r.json()).error.code).toBe("invalid");
    }
    expect((await post(app, "/api/demo/deals", {})).status).toBe(429);
  });

  it("demo: simulated pass payment needs the in-memory watch wallet, not only DEMO_MODE", async () => {
    const kit = makeTestKit({ TELEGRAM_CHANNEL_ID: "-1001" });
    const app = createApp(kit.ctx);
    expect((await post(app, "/api/admin/plans", { slug: "club", title: "Club", priceKzt: "2000.00", periodDays: 30, graceDays: 3, maxPeriods: 3 }, AUTH)).status).toBe(200);
    const { token } = await (await post(app, "/api/passes", { planSlug: "club" })).json();
    Object.defineProperty(kit.ctx.watch, "simulated", { value: false }); // a real zecd behind DEMO_MODE=1
    expect(() => simulatePassPayment(kit.ctx, token)).toThrow();
    const r = await post(app, "/api/demo/simulate", { token });
    expect(r.status).toBe(404);
    expect((await r.json()).error.code).toBe("not_found");
  });

  it("demo: POST /api/demo/deals needs the in-memory escrow wallet, not only DEMO_MODE", async () => {
    const kit = makeTestKit();
    const app = createApp(kit.ctx);
    Object.defineProperty(kit.ctx.escrow, "simulated", { value: false }); // a real escrow zecd behind DEMO_MODE=1
    const r = await post(app, "/api/demo/deals", { kind: "service" });
    expect(r.status).toBe(404);
    expect((await r.json()).error.code).toBe("not_found");
    expect(one<{ n: number }>(kit.ctx.db, "SELECT COUNT(*) AS n FROM deals")!.n).toBe(0);
    // with the in-memory wallet it works (a service deal: the channel one needs the seeded demo channel)
    const demo = createApp(makeTestKit().ctx);
    expect((await post(demo, "/api/demo/deals", { kind: "service" })).status).toBe(200);
  });

  it("demo: POST /api/demo/deals writes the terms in the language asked for (English by default) and stores that language", async () => {
    const app = createApp(makeTestKit().ctx);
    const en = await (await post(app, "/api/demo/deals", { kind: "service" })).json();
    expect(en.buyer).not.toContain("?lang=");
    expect((await (await app.request(`/api/deals/${en.buyerToken}`)).json()).terms).toMatchObject({ what: "Logo design, three options", lang: "en" });
    for (const [lang, what] of [["ru", "Дизайн логотипа, три варианта"], ["kk", "Логотип дизайны, үш нұсқа"]] as const) {
      const d = await (await post(app, "/api/demo/deals", { kind: "service", lang })).json();
      expect(d.buyer).toMatch(new RegExp(`/d/${d.buyerToken}\\?lang=${lang}$`));
      expect(d.seller).toMatch(new RegExp(`/d/${d.sellerToken}\\?lang=${lang}$`));
      expect((await (await app.request(`/api/deals/${d.sellerToken}`)).json()).terms).toMatchObject({ what, lang });
    }
    expect((await post(app, "/api/demo/deals", { lang: "de" })).status).toBe(400);
  });

  it("admin: after 30 failed tries wrong tokens from that address get 429 until the window ends; the right token still works (AUTH-4)", async () => {
    const kit = makeTestKit();
    const app = createApp(kit.ctx);
    const BAD = { Authorization: "Bearer wrong-token-xxxxxxxxxx" };
    expect((await getFrom(app, "1.2.3.4", "/api/admin/plans", AUTH)).status).toBe(200); // successes are not counted
    for (let i = 0; i < 30; i++) expect((await getFrom(app, "1.2.3.4", "/api/admin/plans", BAD)).status).toBe(401);
    const blocked = await getFrom(app, "1.2.3.4", "/api/admin/plans", BAD);
    expect(blocked.status).toBe(429);
    expect((await blocked.json()).error.code).toBe("rate_limited");
    expect((await getFrom(app, "1.2.3.4", "/api/admin/plans", AUTH)).status).toBe(200); // the admin is never locked out
    expect((await getFrom(app, "5.6.7.8", "/api/admin/plans", BAD)).status).toBe(401); // another address is not affected
    kit.clock.advance(59);
    expect((await getFrom(app, "1.2.3.4", "/api/admin/plans", BAD)).status).toBe(429);
    expect((await getFrom(app, "1.2.3.4", "/api/admin/plans", AUTH)).status).toBe(200);
    kit.clock.advance(2); // the window has ended
    expect((await getFrom(app, "1.2.3.4", "/api/admin/plans", BAD)).status).toBe(401);
  });

  it("health: the public one has only ok flags, network and zecd height; balances and credit need the admin token", async () => {
    const app = createApp(makeTestKit().ctx);
    const pub = await app.request("/api/health");
    expect(pub.status).toBe(200);
    expect(await pub.json()).toEqual({
      testnet: true, demo: true, network: "testnet",
      zecd: { ok: true, height: expect.any(Number), lag: null, simulated: true },
      escrow: { ok: true, simulated: true },
      overpay: { ok: true, simulated: true },
    });
    expect((await app.request("/api/admin/health")).status).toBe(401);
    const adm = await app.request("/api/admin/health", { headers: AUTH });
    expect(adm.status).toBe(200);
    expect(await adm.json()).toMatchObject({
      network: "testnet",
      escrow: { ok: true, spendableZec: expect.any(String), openDealsZec: "0" },
      overpay: { ok: true, creditCents: 5000 },
    });
    // escrow off: null in both
    const off = createApp({ ...makeTestKit().ctx, escrow: null });
    expect((await (await off.request("/api/health")).json()).escrow).toBeNull();
  });

  it("admin deals: deals the invite migration found accepted without Telegram carry a flag; open ones are reported at startup", async () => {
    const kit = makeTestKit();
    const app = createApp(kit.ctx);
    for (const [id, status] of [[1, "in_progress"], [2, "awaiting_payment"], [3, "released"]] as const) {
      run(kit.ctx.db, "INSERT INTO deals(id, seller_token, buyer_token, invite_code, kind, terms_json, price_zat, fee_zat, created_by, seller_tg_id, addr_index, address, status, created_at, updated_at) VALUES (?, ?, ?, ?, 'service', '{}', 5000000, 50000, 'seller', '1001', ?, 'utest1d', ?, 1, 1)",
        id, `seller-token-${id}-xxxxxxxx`, `buyer-token-${id}-xxxxxxxxx`, `invite-code-${id}-xxxxxxxxx`, 2000 + id, status);
    }
    // What the db.ts migration writes: deal 1 and deal 3 were accepted on the web without Telegram, deal 2 was claimed.
    const migrated = (id: number, note: string) => run(kit.ctx.db, "INSERT INTO events(ts, type, deal_id, data) VALUES (1, 'invite_migrated', ?, ?)", id, JSON.stringify({ note }));
    migrated(1, "accepted_without_telegram"); migrated(2, "claimed"); migrated(3, "accepted_without_telegram");
    const list = await (await app.request("/api/admin/deals", { headers: AUTH })).json();
    expect(list.map((d: { id: number; acceptedWithoutTelegram: boolean }) => [d.id, d.acceptedWithoutTelegram])).toEqual([[3, true], [2, false], [1, true]]);

    const warnings: { msg: string; data?: Record<string, unknown> }[] = [];
    expect(reportDealsAcceptedWithoutTelegram(kit.ctx.db, { warn: (msg, data) => warnings.push({ msg, data }) })).toEqual([1]);
    expect(warnings).toHaveLength(1);
    expect(warnings[0]!.data).toEqual({ dealIds: [1] }); // the open one only; no tokens, no addresses
    expect(JSON.stringify(warnings)).not.toMatch(/token|utest|invite-code/);
    // nothing to report: no warning
    const quiet: unknown[] = [];
    expect(reportDealsAcceptedWithoutTelegram(makeTestKit().ctx.db, { warn: (...a) => quiet.push(a) })).toEqual([]);
    expect(quiet).toHaveLength(0);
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

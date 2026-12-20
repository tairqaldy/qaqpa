// /api/tg/* (miniapp-routes.ts): the security grill of .loop/web/miniapp-spec.md §6.3, plus each route's happy path.
// A bare Hono app with only the Mini App mounted, as createApp mounts it (plus tests through createApp). Fake bot token, never a real one.
import { afterAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { Hono } from "hono";
import { makeTestKit, type TestKit } from "@qaqpa/core/testing";
import type { Logger, ZecdClient } from "@qaqpa/core/ports";
import { createPass, createPlan, passById, settlePasses } from "@qaqpa/core/passes";
import { acceptDeal, claimInvite, createDeal, dealById, markDelivered, settleDeals, type DealTerms } from "@qaqpa/core/deals";
import { pollWallet } from "@qaqpa/core/receipts";
import { kvSet } from "@qaqpa/core/db";
import { quoteZat } from "@qaqpa/core/money";
import { DEMO_TG_KEY, signInitData } from "@qaqpa/core/tg-webapp";
import { DEMO_CREATOR_TG_ID } from "@qaqpa/core/miniapp";
import { ConfigSchema } from "@qaqpa/core/config";
import { liveEntry, liveKey } from "../src/bot/live-message.ts";
import { DEMO_SELLER } from "../src/demo.ts";
import { mountMiniApp } from "../src/http/miniapp-routes.ts";
import { createApp } from "../src/http/app.ts";
import { checkCommand, main, parseSignArgs, signCommand } from "../../../scripts/tg-initdata.ts";

const TOKEN = "123:fake-bot-token-for-qaqpa-tests";
const SELLER = "100001", BUYER = "100002", NOBODY = "100003";
const DAY = 86400, H = 3600;
const PRICE = 200_000;
const ZAT = quoteZat(PRICE, 678_870_000, 465_590_000);

// One spy logger for the whole file: nothing any test does may log initData, a hash, a user id or a name.
const logged: string[] = [];
const spy: Logger = {
  info: (m, d) => { logged.push(JSON.stringify({ m, d })); },
  warn: (m, d) => { logged.push(JSON.stringify({ m, d })); },
  error: (m, d) => { logged.push(JSON.stringify({ m, d })); },
};
const sentHeaders: string[] = [];

interface World { k: TestKit; app: Hono }
function world(over: Parameters<typeof makeTestKit>[0] = { TELEGRAM_BOT_TOKEN: TOKEN }, opts: { maxAgeSec?: number; ip?: string } = {}): World {
  const k = makeTestKit(over);
  k.ctx.log = spy;
  const app = new Hono();
  mountMiniApp(app, k.ctx, { ipOf: (c) => opts.ip ?? c.req.header("x-test-ip") ?? "1.2.3.4", maxAgeSec: opts.maxAgeSec });
  return { k, app };
}
/** A forged header: well formed, wrong hash. Counts as a failed sign-in. */
const FORGED = "auth_date=1&hash=" + "0".repeat(64);
async function withPlan(w: World) {
  await createPlan(w.k.ctx, { slug: "insider", title: "Insider KZ", chatId: "-1001", priceTiyn: PRICE, periodSec: 30 * DAY, graceSec: 2 * DAY, maxPeriods: 12 });
  return w;
}

/** initData for `id`, signed with the fake token (or `key`), `age` seconds old. */
function sign(w: World, id = BUYER, o: { age?: number; key?: string; name?: string; extra?: Record<string, string> } = {}): string {
  const raw = signInitData({
    auth_date: String(w.k.clock.now() - (o.age ?? 0)), query_id: "AAHtestQueryId0001",
    user: JSON.stringify({ id: Number(id), first_name: o.name ?? "Aru", language_code: "kk" }), ...o.extra,
  }, o.key ?? TOKEN);
  sentHeaders.push(raw);
  return raw;
}
const H_INIT = "x-telegram-init-data";
const get = (w: World, path: string, init?: string | null, headers: Record<string, string> = {}) =>
  w.app.request(path, { headers: { ...(init ? { [H_INIT]: init } : {}), ...headers } });
const post = (w: World, path: string, init?: string | null, body?: unknown, headers: Record<string, string> = {}) =>
  w.app.request(path, {
    method: "POST",
    headers: { "content-type": "application/json", ...(init ? { [H_INIT]: init } : {}), ...headers },
    body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
  });
const json = async (r: Response) => (await r.json()) as { error: { code: string; message: string; reason?: string } } & Record<string, unknown>;
async function expectAuth(r: Response, status: number, reason: string) {
  expect(r.status).toBe(status);
  const b = await json(r);
  expect(b.error.code).toBe("unauthorized");
  expect(b.error.reason).toBe(reason);
}

// ---------------------------------------------------------------- deals
const PRICE_ZAT = 5_000_000;
const svc = (k: TestKit): DealTerms => ({ kind: "service", assetRef: null, what: "Logo, three options", priceZat: PRICE_ZAT, deliverBy: k.clock.now() + 24 * H, acceptance: "buyer_confirms", lang: "en" });
const addr = (k: TestKit, i: number) => k.escrow.addressAt(900_000 + i);
async function offered(k: TestKit) {
  const d = await createDeal(k.ctx, { role: "seller", tgUserId: SELLER, terms: svc(k), address: await addr(k, 1) });
  claimInvite(k.ctx, d.inviteCode, BUYER);
  return d;
}
async function inProgress(k: TestKit) {
  const d = await offered(k);
  await acceptDeal(k.ctx, d.buyerToken, { address: await addr(k, 2), tgUserId: BUYER });
  k.escrow.receive(dealById(k.ctx, d.dealId)!.addr_index, PRICE_ZAT);
  k.escrow.mine(1);
  await pollWallet(k.ctx, "escrow");
  await settleDeals(k.ctx);
  expect(dealById(k.ctx, d.dealId)!.status).toBe("in_progress");
  return d;
}
async function delivered(k: TestKit) {
  const d = await inProgress(k);
  markDelivered(k.ctx, d.sellerToken, undefined, { tgUserId: SELLER });
  return d;
}

afterAll(() => {
  // The spy saw every log line of every test in this file.
  const all = logged.join("\n");
  for (const raw of sentHeaders) expect(all).not.toContain(raw);
  for (const bad of ["hash=", "x-telegram-init-data", BUYER, SELLER, NOBODY, "Aru", "auth_date"]) expect(all, bad).not.toContain(bad);
});

describe("miniapp routes: signing in", () => {
  it("GET /bot needs no initData and says whether the Mini App is on", async () => {
    const w = world();
    const r = await get(w, "/api/tg/bot");
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ username: "qaqpa_demo_bot", url: "https://t.me/qaqpa_demo_bot", enabled: true });
    expect(r.headers.get("cache-control")).toBe("no-store");
  });

  it("GET /me with valid initData: the account, nothing stored", async () => {
    const w = world();
    const r = await get(w, "/api/tg/me", sign(w));
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ user: { id: BUYER, firstName: "Aru", lang: "kk" }, isCreator: false, counts: { passes: 0, deals: 0 } });
  });

  it("forged hash, missing hash, missing header", async () => {
    const w = world();
    const good = sign(w);
    await expectAuth(await get(w, "/api/tg/me", good.replace(/hash=[0-9a-f]{64}/, `hash=${"ab".repeat(32)}`)), 401, "invalid");
    await expectAuth(await get(w, "/api/tg/me", good.replace(/&hash=[0-9a-f]{64}/, "")), 401, "invalid");
    await expectAuth(await get(w, "/api/tg/me"), 401, "missing");
    await expectAuth(await get(w, "/api/tg/me", ""), 401, "missing");
  });

  it("reordered pairs pass; an edited or moved field does not", async () => {
    const w = world();
    const good = sign(w);
    expect((await get(w, "/api/tg/me", good.split("&").reverse().join("&"))).status).toBe(200);
    await expectAuth(await get(w, "/api/tg/me", good.replace(encodeURIComponent('"id":100002'), encodeURIComponent('"id":100001'))), 401, "invalid");
    await expectAuth(await get(w, "/api/tg/me", good.replace("Aru", "Arv")), 401, "invalid");
  });

  it("duplicate key, uppercase hash, broken user JSON", async () => {
    const w = world();
    const good = sign(w);
    await expectAuth(await get(w, "/api/tg/me", `${good}&query_id=again`), 401, "invalid");
    await expectAuth(await get(w, "/api/tg/me", good.replace(/hash=([0-9a-f]{64})/, (_m, h: string) => `hash=${h.toUpperCase()}`)), 401, "invalid");
    const broken = signInitData({ auth_date: String(w.k.clock.now()), user: "{nope" }, TOKEN);
    await expectAuth(await get(w, "/api/tg/me", broken), 401, "invalid");
  });

  it("signed pairs merged into one value with a line break: 401 invalid, not a session without start_param (MA-6)", async () => {
    const w = world();
    const raw = sign(w, BUYER, { extra: { signature: "c2ln", start_param: "p_1042" } });
    expect((await get(w, "/api/tg/me", raw)).status).toBe(200);
    const merged = new URLSearchParams(raw);
    merged.set("signature", "c2ln\nstart_param=p_1042");
    merged.delete("start_param");
    await expectAuth(await get(w, "/api/tg/me", merged.toString()), 401, "invalid");
  });

  it("stale: older than a day is expired; a POST on initData older than an hour is stale_for_action", async () => {
    const w = await withPlan(world());
    await expectAuth(await get(w, "/api/tg/me", sign(w, BUYER, { age: DAY + 1 })), 401, "expired");
    expect((await get(w, "/api/tg/me", sign(w, BUYER, { age: DAY }))).status).toBe(200);
    expect((await get(w, "/api/tg/me", sign(w, BUYER, { age: H + 1 }))).status).toBe(200);
    const p = await createPass(w.k.ctx, { planSlug: "insider", tgUserId: BUYER, tgUserChatId: BUYER });
    await expectAuth(await post(w, `/api/tg/passes/${p.number}/forget`, sign(w, BUYER, { age: H + 1 })), 401, "stale_for_action");
    expect(passById(w.k.ctx, p.passId)!.tg_user_id).toBe(BUYER);
    expect((await post(w, `/api/tg/passes/${p.number}/forget`, sign(w, BUYER, { age: H }))).status).toBe(204);
  });

  it("future auth_date beyond 60 s is invalid", async () => {
    const w = world();
    expect((await get(w, "/api/tg/me", sign(w, BUYER, { age: -60 }))).status).toBe(200);
    await expectAuth(await get(w, "/api/tg/me", sign(w, BUYER, { age: -61 })), 401, "invalid");
  });

  it("MINIAPP_MAX_AGE_SEC (config) sets the age limit; a bad value refuses to start", async () => {
    const w = world({ TELEGRAM_BOT_TOKEN: TOKEN, MINIAPP_MAX_AGE_SEC: 600 });
    await expectAuth(await get(w, "/api/tg/me", sign(w, BUYER, { age: 601 })), 401, "expired");
    expect((await get(w, "/api/tg/me", sign(w, BUYER, { age: 600 }))).status).toBe(200);
    const opt = world(undefined, { maxAgeSec: 300 }); // the option wins over the config
    await expectAuth(await get(opt, "/api/tg/me", sign(opt, BUYER, { age: 301 })), 401, "expired");
    const read = (v?: string) => ConfigSchema.parse(v === undefined ? {} : { MINIAPP_MAX_AGE_SEC: v }).MINIAPP_MAX_AGE_SEC;
    expect(read()).toBe(86400);
    expect(read("")).toBe(86400);
    expect(read("3600")).toBe(3600);
    for (const bad of ["59", "604801", "1.5", "abc"]) expect(() => read(bad), bad).toThrow();
  });

  it("demo-signed data with a bot token set is invalid; no token and a real zecd is 503", async () => {
    const w = world();
    await expectAuth(await get(w, "/api/tg/me", sign(w, BUYER, { key: DEMO_TG_KEY })), 401, "invalid");

    const real = world({});
    real.k.ctx.watch = { simulated: false, blockCount: async () => 1 } as unknown as ZecdClient;
    const r = await get(real, "/api/tg/me", sign(real, BUYER, { key: DEMO_TG_KEY }));
    expect(r.status).toBe(503);
    expect((await json(r)).error.code).toBe("unavailable");
    expect(await (await get(real, "/api/tg/bot")).json()).toMatchObject({ enabled: false });

    const demo = world({});
    expect((await get(demo, "/api/tg/me", sign(demo, BUYER, { key: DEMO_TG_KEY }))).status).toBe(200);
    await expectAuth(await get(demo, "/api/tg/me", sign(demo, BUYER)), 401, "invalid"); // a real-looking token is not the demo key
  });

  it("a header of 5,000 or 20,000 characters is too_long", async () => {
    const w = world();
    for (const n of [5000, 20000]) await expectAuth(await get(w, "/api/tg/me", `${sign(w)}&x=${"a".repeat(n)}`), 401, "too_long");
  });

  it("initData anywhere but the header is ignored: query, fragment, body", async () => {
    const w = await withPlan(world());
    const good = sign(w);
    await expectAuth(await get(w, `/api/tg/me?initData=${encodeURIComponent(good)}`), 401, "missing");
    await expectAuth(await get(w, `/api/tg/me?tgWebAppData=${encodeURIComponent(good)}`), 401, "missing");
    await expectAuth(await get(w, `/api/tg/me#tgWebAppData=${encodeURIComponent(good)}`), 401, "missing");
    await expectAuth(await post(w, "/api/tg/passes/1001/forget", null, { initData: good }), 401, "missing");
    await expectAuth(await post(w, "/api/tg/passes/1001/forget", null, good), 401, "missing");
  });

  it("an unknown path is 401 without initData and a JSON 404 with it", async () => {
    const w = world();
    expect((await get(w, "/api/tg/nope")).status).toBe(401);
    const r = await get(w, "/api/tg/nope", sign(w));
    expect(r.status).toBe(404);
    expect((await json(r)).error.code).toBe("not_found");
  });

  it("an unexpected error is 500 unavailable and logs only the method and the error name", async () => {
    const w = world();
    const before = logged.length;
    w.k.ctx.tg.botUsername = () => { throw new TypeError(`boom ${BUYER} Aru hash=`); };
    const r = await get(w, "/api/tg/me", sign(w));
    expect(r.status).toBe(500);
    expect((await json(r)).error).toEqual({ code: "unavailable", message: "Something went wrong" });
    expect(logged.slice(before)).toEqual([JSON.stringify({ m: "tg: unhandled error", d: { method: "GET", name: "TypeError" } })]);
  });
});

describe("miniapp routes: limits", () => {
  it("31 failed sign-ins from one address: failures get 429 for 60 s; valid initData still gets in (MA-1)", async () => {
    const w = world();
    for (let i = 0; i < 30; i++) await expectAuth(await get(w, "/api/tg/me", FORGED), 401, "invalid");
    const r = await get(w, "/api/tg/me", FORGED);
    expect(r.status).toBe(429);
    expect((await json(r)).error).toEqual({ code: "rate_limited", message: "Too many requests, try again in a minute" });
    expect((await get(w, "/api/tg/me", "x".repeat(5000))).status).toBe(429); // too_long is a failure too
    expect((await get(w, "/api/tg/me", sign(w))).status).toBe(200);
    expect((await post(w, "/api/tg/passes/999/forget", sign(w))).status).toBe(404); // and POSTs
    expect((await get(w, "/api/tg/bot")).status).toBe(200);
    await expectAuth(await get(w, "/api/tg/me", FORGED, { "x-test-ip": "5.6.7.8" }), 401, "invalid"); // another address
    w.k.clock.advance(61);
    await expectAuth(await get(w, "/api/tg/me", FORGED), 401, "invalid");
  });

  it("one shared client address (TRUST_PROXY=0 behind the web proxy, a NAT): nobody can lock the others out (MA-1)", async () => {
    const w = world(undefined, { ip: "127.0.0.1" });
    expect((await get(w, "/api/tg/me", sign(w, SELLER))).status).toBe(200);
    // A missing header proves nothing and is never counted: 100 of them, then everyone still gets in.
    for (let i = 0; i < 100; i++) await expectAuth(await get(w, "/api/tg/me"), 401, "missing");
    expect((await get(w, "/api/tg/me", sign(w, SELLER))).status).toBe(200);
    // Forged headers fill the failure window, but only further failures are refused.
    for (let i = 0; i < 60; i++) await get(w, "/api/tg/me", FORGED);
    expect((await get(w, "/api/tg/me", FORGED)).status).toBe(429);
    expect((await get(w, "/api/tg/me", sign(w, SELLER))).status).toBe(200);
    expect((await get(w, "/api/tg/me", sign(w, BUYER))).status).toBe(200);
    expect((await post(w, "/api/tg/passes/999/forget", sign(w, BUYER))).status).toBe(404);
  });

  it("expired sessions never count toward the failure limit", async () => {
    const w = world();
    for (let i = 0; i < 40; i++) await expectAuth(await get(w, "/api/tg/me", sign(w, BUYER, { age: DAY + 5 })), 401, "expired");
    await expectAuth(await get(w, "/api/tg/me", FORGED), 401, "invalid");
  });

  it("121 requests a minute from one account: 429; other accounts on the same address are not slowed (MA-2)", async () => {
    const w = world(undefined, { ip: "127.0.0.1" });
    const seller = sign(w, SELLER);
    for (let i = 0; i < 120; i++) expect((await get(w, "/api/tg/me", seller)).status, String(i)).toBe(200);
    const r = await get(w, "/api/tg/me", seller);
    expect(r.status).toBe(429);
    expect((await json(r)).error.code).toBe("rate_limited");
    expect((await get(w, "/api/tg/me", sign(w, SELLER), { "x-test-ip": "5.6.7.8" })).status).toBe(429); // per account, any address
    expect((await get(w, "/api/tg/me", sign(w, BUYER))).status).toBe(200);
    w.k.clock.advance(61);
    expect((await get(w, "/api/tg/me", seller)).status).toBe(200);
  });

  it("the Mini App uses app.ts's bounded Limiter, not a copy of its own (MA-3)", () => {
    const src = readFileSync(new URL("../src/http/miniapp-routes.ts", import.meta.url), "utf8");
    expect(src).not.toMatch(/class\s+Limiter/);
    expect(src).toMatch(/import \{ Limiter \} from "\.\/app\.ts"/);
  });

  it("21 POSTs a minute from one account: 429, whatever the IP", async () => {
    const w = world();
    for (let i = 0; i < 20; i++) expect((await post(w, "/api/tg/passes/999/forget", sign(w), undefined, { "x-test-ip": `9.9.9.${i}` })).status).toBe(404);
    expect((await post(w, "/api/tg/passes/999/forget", sign(w), undefined, { "x-test-ip": "9.9.9.99" })).status).toBe(429);
    expect((await post(w, "/api/tg/passes/999/forget", sign(w, NOBODY))).status).toBe(404);
    w.k.clock.advance(61);
    expect((await post(w, "/api/tg/passes/999/forget", sign(w))).status).toBe(404);
  });

  it("a body over 4 KB is 413; bad ids and bad bodies are 400", async () => {
    const w = world();
    const r = await post(w, "/api/tg/deals/1/problem", sign(w), { text: "x".repeat(5000) });
    expect(r.status).toBe(413);
    expect((await json(r)).error.code).toBe("too_large");
    for (const path of ["/api/tg/passes/abc", "/api/tg/passes/1234567890123", "/api/tg/deals/-1", "/api/tg/deals/1.5"]) {
      const g = await get(w, path, sign(w));
      expect(g.status, path).toBe(400);
      expect((await json(g)).error.code).toBe("invalid");
    }
    expect((await post(w, "/api/tg/deals/1/problem", sign(w), "{nope")).status).toBe(400);
    expect((await post(w, "/api/tg/deals/1/problem", sign(w), { text: "x".repeat(1001) })).status).toBe(400);
    expect((await post(w, "/api/tg/deals/1/delivered", sign(w), { note: "x".repeat(201) })).status).toBe(400);
    expect((await post(w, "/api/tg/deals/1/delivered", sign(w), { note: 7 })).status).toBe(400);
  });
});

describe("miniapp routes: passes", () => {
  it("another account's pass: 404 on GET and forget, the same body as an unknown number, nothing changes", async () => {
    const w = await withPlan(world());
    const p = await createPass(w.k.ctx, { planSlug: "insider", tgUserId: BUYER, tgUserChatId: BUYER });
    const before = JSON.stringify(passById(w.k.ctx, p.passId));
    const unknown = await (await get(w, "/api/tg/passes/999999", sign(w, NOBODY))).json();
    const r1 = await get(w, `/api/tg/passes/${p.number}`, sign(w, NOBODY));
    expect(r1.status).toBe(404);
    expect(await r1.json()).toEqual(unknown);
    const r2 = await post(w, `/api/tg/passes/${p.number}/forget`, sign(w, NOBODY));
    expect(r2.status).toBe(404);
    expect(await r2.json()).toEqual(unknown);
    expect(JSON.stringify(passById(w.k.ctx, p.passId))).toBe(before);
  });

  it("the owner: list without tokens, detail with its own links, forget 204 then 404", async () => {
    const w = await withPlan(world());
    const p = await createPass(w.k.ctx, { planSlug: "insider", tgUserId: BUYER, tgUserChatId: BUYER });
    const list = await get(w, "/api/tg/passes", sign(w));
    expect(list.status).toBe(200);
    const items = await list.json();
    expect(items).toMatchObject([{ number: p.number, status: "awaiting", planTitle: "Insider KZ" }]);
    expect(JSON.stringify(items)).not.toContain(p.token);

    const detail = await get(w, `/api/tg/passes/${p.number}`, sign(w));
    const d = await detail.json();
    expect(d).toMatchObject({ number: p.number, pageUrl: `http://localhost:3100/p/${p.token}`, forget: { allowed: true, reason: null } });
    expect(JSON.stringify(d)).not.toContain("utest1");

    const f = await post(w, `/api/tg/passes/${p.number}/forget`, sign(w));
    expect(f.status).toBe(204);
    expect(f.headers.get("cache-control")).toBe("no-store");
    expect(passById(w.k.ctx, p.passId)!.tg_user_id).toBeNull();
    expect((await get(w, `/api/tg/passes/${p.number}`, sign(w))).status).toBe(404);
    expect((await post(w, `/api/tg/passes/${p.number}/forget`, sign(w))).status).toBe(404);
  });

  it("forget while the pass gives access: 409 with core's reason", async () => {
    const w = await withPlan(world());
    const p = await createPass(w.k.ctx, { planSlug: "insider", tgUserId: BUYER, tgUserChatId: BUYER });
    w.k.watch.receive(p.number, ZAT);
    w.k.watch.mine(1);
    await pollWallet(w.k.ctx, "watch");
    await settlePasses(w.k.ctx);
    const r = await post(w, `/api/tg/passes/${p.number}/forget`, sign(w));
    expect(r.status).toBe(409);
    expect((await json(r)).error.code).toBe("conflict");
    expect(passById(w.k.ctx, p.passId)!.tg_user_id).toBe(BUYER);
  });
});

describe("miniapp routes: deals", () => {
  it("a deal the account is not a side of: 404 on GET and on every POST, nothing changes", async () => {
    const w = world();
    const d = await delivered(w.k);
    const before = JSON.stringify(dealById(w.k.ctx, d.dealId));
    const unknown = await (await get(w, "/api/tg/deals/999999", sign(w, NOBODY))).json();
    const r = await get(w, `/api/tg/deals/${d.dealId}`, sign(w, NOBODY));
    expect(r.status).toBe(404);
    expect(await r.json()).toEqual(unknown);
    for (const step of ["delivered", "received", "problem", "decline"]) {
      const p = await post(w, `/api/tg/deals/${d.dealId}/${step}`, sign(w, NOBODY));
      expect(p.status, step).toBe(404);
      expect(await p.json()).toEqual(unknown);
    }
    expect(JSON.stringify(dealById(w.k.ctx, d.dealId))).toBe(before);
  });

  it("the right side, the wrong step: 409, nothing changes", async () => {
    const w = world();
    const d = await inProgress(w.k);
    for (const [who, step] of [[BUYER, "delivered"], [BUYER, "received"], [SELLER, "received"], [SELLER, "problem"], [BUYER, "decline"]] as const) {
      const r = await post(w, `/api/tg/deals/${d.dealId}/${step}`, sign(w, who));
      expect(r.status, `${who} ${step}`).toBe(409);
      expect(await r.json()).toEqual({ error: { code: "conflict", message: "This step is not yours now" } });
    }
    expect(dealById(w.k.ctx, d.dealId)!.status).toBe("in_progress");
  });

  it("delivered by the seller, then received by the buyer: verified, both live messages marked for a refresh", async () => {
    const w = world();
    const d = await inProgress(w.k);
    const r1 = await post(w, `/api/tg/deals/${d.dealId}/delivered`, sign(w, SELLER), { note: "Files sent" });
    expect(r1.status).toBe(200);
    expect(await r1.json()).toMatchObject({ id: d.dealId, role: "seller", status: "delivered", actions: [] });

    for (const role of ["seller", "buyer"] as const) {
      kvSet(w.k.ctx.db, liveKey({ kind: "deal", dealId: d.dealId, role }), JSON.stringify({ chat: "1", msg: 5, lang: "en", at: 0, edit: 0, hash: "h" }));
    }
    const r2 = await post(w, `/api/tg/deals/${d.dealId}/received`, sign(w, BUYER));
    expect(r2.status).toBe(200);
    const b = await r2.json();
    expect(b).toMatchObject({ role: "buyer", status: "verified", actions: [], awaitingYourPayment: false });
    expect(dealById(w.k.ctx, d.dealId)!.status).toBe("verified");
    for (const role of ["seller", "buyer"] as const) expect(liveEntry(w.k.ctx, { kind: "deal", dealId: d.dealId, role })!.dirty).toBe(true);

    expect((await post(w, `/api/tg/deals/${d.dealId}/received`, sign(w, BUYER))).status).toBe(409); // already done
  });

  it("problem by the buyer: disputed; decline of an open offer: cancelled", async () => {
    const w = world();
    const d = await delivered(w.k);
    const r = await post(w, `/api/tg/deals/${d.dealId}/problem`, sign(w, BUYER), { text: "Only one option arrived" });
    expect(r.status).toBe(200);
    expect(dealById(w.k.ctx, d.dealId)!.status).toBe("disputed");

    const o = await offered(w.k);
    const d1 = await (await get(w, `/api/tg/deals/${o.dealId}`, sign(w, BUYER))).json();
    expect(d1.actions).toEqual([{ id: "accept", via: "bot" }, { id: "decline", via: "api" }]);
    const c = await post(w, `/api/tg/deals/${o.dealId}/decline`, sign(w, BUYER));
    expect(c.status).toBe(200);
    expect(await c.json()).toMatchObject({ status: "cancelled", actions: [] });
  });

  it("tokens: lists carry none; a detail carries only the viewer's own token, no invite code or payTo", async () => {
    const w = world();
    const d = await offered(w.k);
    await acceptDeal(w.k.ctx, d.buyerToken, { address: await addr(w.k, 2), tgUserId: BUYER });
    const row = dealById(w.k.ctx, d.dealId)!;

    const list = JSON.stringify(await (await get(w, "/api/tg/deals", sign(w, BUYER))).json());
    expect(list).toContain(`"id":${d.dealId}`);
    for (const t of [d.sellerToken, d.buyerToken, d.inviteCode]) expect(list).not.toContain(t);

    const detail = await (await get(w, `/api/tg/deals/${d.dealId}`, sign(w, BUYER))).json();
    expect(detail).toMatchObject({ status: "awaiting_payment", awaitingYourPayment: true, actions: [{ id: "pay", via: "web" }] });
    expect(detail).not.toHaveProperty("payTo");
    const s = JSON.stringify(detail);
    expect(s).toContain(d.buyerToken);
    for (const t of [d.sellerToken, d.inviteCode, row.address, SELLER]) expect(s).not.toContain(t);
  });
});

describe("miniapp routes: creator and demo", () => {
  it("/creator: 403 for anyone but the creator, the month for the creator", async () => {
    const w = await withPlan(world({ TELEGRAM_BOT_TOKEN: TOKEN, CREATOR_TG_ID: SELLER }));
    const r = await get(w, "/api/tg/creator", sign(w, BUYER));
    expect(r.status).toBe(403);
    expect(await r.json()).toEqual({ error: { code: "forbidden", message: "Only the creator of this Qaqpa sees this" } });
    const ok = await get(w, "/api/tg/creator", sign(w, SELLER));
    expect(ok.status).toBe(200);
    expect(await ok.json()).toMatchObject({ month: "2026-12", plans: [{ slug: "insider", members: 0 }], dashboardUrl: "http://localhost:3100/dashboard" });
    expect((await (await get(w, "/api/tg/me", sign(w, SELLER))).json()).isCreator).toBe(true);
  });

  it("/creator with nobody configured and a real token: 403 for everyone", async () => {
    const w = world();
    expect((await get(w, "/api/tg/creator", sign(w, SELLER))).status).toBe(403);
  });

  it("/creator ignores the bot's first-owner claim: without CREATOR_TG_ID it is 403 even for that account (MA-5)", async () => {
    const w = await withPlan(world());
    kvSet(w.k.ctx.db, "creator_tg_id", NOBODY); // what the bot's setup writes for the first channel owner
    const r = await get(w, "/api/tg/creator", sign(w, NOBODY));
    expect(r.status).toBe(403);
    expect(JSON.stringify(await r.json())).not.toContain("insider");
    expect((await (await get(w, "/api/tg/me", sign(w, NOBODY))).json()).isCreator).toBe(false);
  });

  it("/demo/seed: demo-key mode only; gives the buyer persona a pass and a paid deal, once", async () => {
    const tokenMode = await withPlan(world());
    expect((await post(tokenMode, "/api/tg/demo/seed", sign(tokenMode))).status).toBe(404);

    const w = await withPlan(world({}));
    expect(DEMO_CREATOR_TG_ID).toBe(DEMO_SELLER);
    const key = { key: DEMO_TG_KEY };
    const r = await post(w, "/api/tg/demo/seed", sign(w, BUYER, key));
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ user: { id: BUYER }, counts: { passes: 1, deals: 1 } });
    // The seeded deal is written in the persona's Telegram language (kk here), the language the Mini App adopts.
    expect(JSON.parse(dealById(w.k.ctx, 1)!.terms_json)).toMatchObject({ what: "Логотип дизайны, үш нұсқа", lang: "kk" });
    expect((await (await post(w, "/api/tg/demo/seed", sign(w, BUYER, key))).json()).counts).toMatchObject({ passes: 1, deals: 1 });
    const other = await (await post(w, "/api/tg/demo/seed", sign(w, NOBODY, key))).json();
    expect(other.counts).toMatchObject({ passes: 1, deals: 0 });
  });

  it("scripts/tg-initdata.ts: sign output opens the demo; check tells the two readings of the docs apart", async () => {
    const w = await withPlan(world({}));
    const s = signCommand(parseSignArgs(["--user", BUYER, "--lang", "kk", "--start", "p_1042"]), {}, w.k.clock.now());
    sentHeaders.push(s.raw);
    expect(s.key).toBe("demo");
    expect(s.url.startsWith(`http://127.0.0.1:3100/tg#tgWebAppData=${encodeURIComponent(s.raw)}&tgWebAppVersion=8.0`)).toBe(true);
    expect((await get(w, "/api/tg/me", s.raw)).status).toBe(200);
    expect(signCommand(parseSignArgs(["--user", BUYER]), { TELEGRAM_BOT_TOKEN: TOKEN }, w.k.clock.now()).key).toBe("token");

    const env = { TELEGRAM_BOT_TOKEN: TOKEN };
    const withSig = signInitData({ auth_date: "1797674400", user: '{"id":100002,"first_name":"Aru"}', signature: "c2ln" }, TOKEN);
    expect(checkCommand(withSig, env, 1_900_000_000)).toBe("valid"); // the age is not checked
    const sigOutside = `${signInitData({ auth_date: "1797674400", user: '{"id":100002,"first_name":"Aru"}' }, TOKEN)}&signature=c2ln`;
    expect(checkCommand(sigOutside, env, 1_797_674_400)).toBe("valid only without signature");
    expect(checkCommand(withSig.replace("Aru", "Arv"), env, 1_797_674_400)).toBe("invalid: bad_hash");
    expect(checkCommand("", env, 1_797_674_400)).toBe("invalid: missing");
    expect(() => parseSignArgs(["--user", "abc"])).toThrow();
    expect(() => parseSignArgs(["--user", BUYER, "--start", "a b"])).toThrow();
    const out: string[] = [];
    expect(await main(["sign", "--user", BUYER], { TELEGRAM_BOT_TOKEN: TOKEN }, (l) => out.push(l))).toBe(0);
    expect(out.join("\n")).not.toContain(TOKEN);
    sentHeaders.push(out[0]!);
  });

  it("mounted by createApp: same answers, and the app's own limits apply too (MA-4)", async () => {
    const k = makeTestKit({ TELEGRAM_BOT_TOKEN: TOKEN });
    k.ctx.log = spy;
    const app = createApp(k.ctx);
    const w: World = { k, app };
    expect((await get(w, "/api/tg/bot")).status).toBe(200);
    const me = await get(w, "/api/tg/me", sign(w));
    expect(me.status).toBe(200);
    expect(me.headers.get("cache-control")).toBe("no-store");
    await expectAuth(await get(w, "/api/tg/me"), 401, "missing");
    const bad = await get(w, "/api/tg/passes/abc", sign(w));
    expect(bad.status).toBe(400);
    expect((await json(bad)).error.code).toBe("invalid");
    expect((await get(w, "/api/tg/nope", sign(w))).status).toBe(404);
    expect((await get(w, "/api/health")).status).toBe(200); // the rest of the API is untouched
    // createApp's shared POST limit is per client key (30 a minute); the test client has no socket, so all share
    // "unknown". Mini App POSTs are limited per Telegram account instead, so 30 anonymous POSTs elsewhere on the API
    // use up the shared bucket without blocking a signed-in Mini App action.
    for (let i = 0; i < 30; i++) await post(w, "/api/passes/nope/forget", null);
    expect((await post(w, "/api/passes/nope/forget", null)).status).toBe(429);
    const action = await post(w, "/api/tg/passes/999/forget", sign(w, NOBODY));
    expect(action.status).not.toBe(429);
    expect(action.status).toBe(404);
    // ...and Mini App POSTs never count toward the shared bucket: 40 of them from 40 accounts, none is 429.
    const k2 = makeTestKit({ TELEGRAM_BOT_TOKEN: TOKEN });
    k2.ctx.log = spy;
    const w2: World = { k: k2, app: createApp(k2.ctx) };
    for (let i = 0; i < 40; i++) expect((await post(w2, "/api/tg/passes/999/forget", sign(w2, String(200000 + i)))).status).toBe(404);
    expect((await post(w2, "/api/passes/nope/forget", null)).status).not.toBe(429);
  });

  it("createApp with TRUST_PROXY=0: every client shares one key, and forged headers still cannot lock a valid user out (MA-1)", async () => {
    const k = makeTestKit({ TELEGRAM_BOT_TOKEN: TOKEN, TRUST_PROXY: false });
    k.ctx.log = spy;
    const w: World = { k, app: createApp(k.ctx) };
    // X-Forwarded-For is ignored without TRUST_PROXY: all of these share one rate-limit key.
    for (let i = 0; i < 30; i++) await get(w, "/api/tg/me", FORGED, { "x-forwarded-for": `203.0.113.${i}` });
    for (let i = 0; i < 30; i++) await get(w, "/api/tg/me", null, { "x-forwarded-for": `203.0.113.${i}` });
    expect((await get(w, "/api/tg/me", FORGED, { "x-forwarded-for": "203.0.113.99" })).status).toBe(429);
    expect((await get(w, "/api/tg/me", sign(w, SELLER), { "x-forwarded-for": "198.51.100.7" })).status).toBe(200);
    expect((await get(w, "/api/tg/bot")).status).toBe(200);
  });

  it("no-store on every answer", async () => {
    const w = world();
    const answers = [
      await get(w, "/api/tg/bot"), await get(w, "/api/tg/me"), await get(w, "/api/tg/me", sign(w)), await get(w, "/api/tg/passes/x", sign(w)),
      await get(w, "/api/tg/creator", sign(w)), await post(w, "/api/tg/passes/1/forget", sign(w)), await get(w, "/api/tg/nope", sign(w)),
    ];
    for (const a of answers) expect(a.headers.get("cache-control"), String(a.status)).toBe("no-store");
  });
});

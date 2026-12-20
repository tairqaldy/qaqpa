// Mini App reads (miniapp.ts): one Telegram account sees only its own passes and deal sides, tokens only in its own
// details, and the creator's month carries no ids, tokens, addresses or txids.
import { describe, expect, it } from "vitest";
import { makeTestKit, type TestKit } from "../src/testing.ts";
import { createPass, createPlan, forgetPass, FORGET_IN_FLIGHT_SEC, listPlansAdmin, runPassLifecycle, settlePasses } from "../src/passes.ts";
import { acceptDeal, claimInvite, createDeal, dealById, getDealDTO, markDelivered, settleDeals, type DealRow, type DealTerms } from "../src/deals.ts";
import { pollWallet } from "../src/receipts.ts";
import { all, kvSet } from "../src/db.ts";
import { summary } from "../src/ledger.ts";
import { quoteZat } from "../src/money.ts";
import type { ZecdClient } from "../src/ports.ts";
import {
  creatorTgId, creatorView, dealActions, dealDetail, dealSide, DEMO_CREATOR_TG_ID, listDeals, listPasses, me, miniAppKey,
  passDetail, passTokenFor,
} from "../src/miniapp.ts";
import { DEMO_TG_KEY } from "../src/tg-webapp.ts";

const DAY = 86400, H = 3600;
const PRICE = 200_000; // 2000 ₸
const ZAT = quoteZat(PRICE, 678_870_000, 465_590_000);
const SELLER = "100001", BUYER = "100002", NOBODY = "100003";
const user = (id: string, languageCode?: string) => ({ id, firstName: "Aru", ...(languageCode ? { languageCode } : {}) });

async function world(over: Parameters<typeof makeTestKit>[0] = {}): Promise<TestKit> {
  const k = makeTestKit(over);
  await createPlan(k.ctx, { slug: "insider", title: "Insider KZ", chatId: "-1001", priceTiyn: PRICE, periodSec: 30 * DAY, graceSec: 2 * DAY, maxPeriods: 12 });
  await createPlan(k.ctx, { slug: "forever", title: "Forever", chatId: "-1001", priceTiyn: PRICE, periodSec: null, graceSec: 0, maxPeriods: 1 });
  return k;
}
const pass = (k: TestKit, tgUserId?: string, planSlug = "insider") =>
  createPass(k.ctx, { planSlug, ...(tgUserId ? { tgUserId, tgUserChatId: tgUserId, joinRequest: true } : {}) });
async function tick(k: TestKit) { await pollWallet(k.ctx, "watch"); await settlePasses(k.ctx); }
async function paid(k: TestKit, number: number, zat = ZAT) { k.watch.receive(number, zat); k.watch.mine(1); await tick(k); }

describe("miniapp: passes", () => {
  it("lists only the account's own passes, without tokens; me counts them", async () => {
    const k = await world();
    const a = await pass(k, BUYER);
    const b = await pass(k, BUYER);
    await pass(k, NOBODY);
    await pass(k); // made on the web, never bound
    k.clock.advance(60);
    await paid(k, a.number);

    const list = listPasses(k.ctx, BUYER);
    expect(list.map((p) => p.number).sort()).toEqual([a.number, b.number].sort());
    expect(list[0]).toMatchObject({ number: a.number, status: "active", planTitle: "Insider KZ", lifetime: false, graceEndsAt: null }); // newest activity first
    const json = JSON.stringify(list);
    expect(json).not.toContain(a.token);
    expect(json).not.toContain(b.token);
    expect(json).not.toContain("utest1");

    expect(me(k.ctx, user(BUYER, "kk")).counts).toEqual({ passes: 2, activePasses: 1, deals: 0, openDeals: 0 });
    expect(listPasses(k.ctx, "999")).toEqual([]);
  });

  it("detail: null for another account, an unknown number or a forgotten pass; the owner gets its own links", async () => {
    const k = await world();
    const a = await pass(k, BUYER);
    expect(passDetail(k.ctx, NOBODY, a.number)).toBeNull();
    expect(passDetail(k.ctx, BUYER, a.number + 100)).toBeNull();
    expect(passTokenFor(k.ctx, NOBODY, a.number)).toBeNull();
    expect(passTokenFor(k.ctx, BUYER, a.number)).toBe(a.token);

    const d = passDetail(k.ctx, BUYER, a.number)!;
    expect(d).toMatchObject({ number: a.number, status: "awaiting", pageUrl: `http://localhost:3100/p/${a.token}`, channelUrl: null, partial: null, payments: [] });
    expect(d.plan).toEqual({ title: "Insider KZ", price: { tiyn: "200000", kzt: "2000.00" }, periodDays: 30, graceDays: 2, maxPeriods: 12 });
    expect(JSON.stringify(d)).not.toContain("utest1"); // no payment address in the Mini App

    forgetPass(k.ctx, a.token);
    expect(passDetail(k.ctx, BUYER, a.number)).toBeNull();
    expect(listPasses(k.ctx, BUYER)).toEqual([]);
  });

  it("active: channelUrl is the bot's /start link; grace shows its end; expired leaves the list", async () => {
    const k = await world();
    const a = await pass(k, BUYER);
    await paid(k, a.number);
    const active = passDetail(k.ctx, BUYER, a.number)!;
    expect(active.status).toBe("active");
    expect(active.channelUrl).toBe(`https://t.me/qaqpa_demo_bot?start=${a.token}`);
    expect(active.expiresAt).toBe(new Date((k.clock.now() + 30 * DAY) * 1000).toISOString().replace(".000Z", "Z"));

    k.clock.advance(30 * DAY + 1);
    runPassLifecycle(k.ctx);
    const grace = passDetail(k.ctx, BUYER, a.number)!;
    expect(grace.status).toBe("grace");
    expect(Date.parse(grace.graceEndsAt!) - Date.parse(grace.expiresAt!)).toBe(2 * DAY * 1000);

    k.clock.advance(2 * DAY + 1);
    runPassLifecycle(k.ctx);
    expect(listPasses(k.ctx, BUYER)).toEqual([]);
    expect(passDetail(k.ctx, BUYER, a.number)).toBeNull();
  });

  it("payments: kzt is empty while a 0-conf payment is not valued, the transparent flag passes through", async () => {
    const k = await world();
    const a = await pass(k, BUYER);
    k.watch.receive(a.number, ZAT, null, { transparentInputs: 1 });
    await tick(k);
    const seen = passDetail(k.ctx, BUYER, a.number)!;
    expect(seen.status).toBe("seen");
    expect(seen.payments).toHaveLength(1);
    expect(seen.payments[0]).toMatchObject({ kzt: "", confirmations: 0, simulated: false });
    expect(seen.payments[0]).not.toHaveProperty("transparent"); // not checked yet

    k.watch.mine(1);
    await tick(k);
    const p = passDetail(k.ctx, BUYER, a.number)!.payments[0]!;
    expect(p).toMatchObject({ confirmations: 1, transparent: true });
    expect(p.kzt).toMatch(/^\d+\.\d{2}$/);
    const txids = all<{ txid: string }>(k.ctx.db, "SELECT txid FROM receipts").map((r) => r.txid);
    for (const t of txids) expect(JSON.stringify(passDetail(k.ctx, BUYER, a.number))).not.toContain(t);
  });

  it("partial: paid and price in tenge", async () => {
    const k = await world();
    const a = await pass(k, BUYER);
    await paid(k, a.number, Math.floor(ZAT / 2));
    const d = passDetail(k.ctx, BUYER, a.number)!;
    expect(d.status).toBe("partial");
    expect(d.partial!.priceKzt).toBe("2000.00");
    expect(Number(d.partial!.paidKzt)).toBeGreaterThan(900);
    expect(Number(d.partial!.paidKzt)).toBeLessThan(1100);
  });

  it("forget: allowed, refused for access, for a lifetime pass, and while a payment confirms", async () => {
    const k = await world();
    const free = await pass(k, BUYER);
    const access = await pass(k, BUYER);
    const life = await pass(k, BUYER, "forever");
    const flight = await pass(k, BUYER);
    await paid(k, access.number);
    await paid(k, life.number);
    k.watch.receive(flight.number, ZAT);
    await tick(k);

    expect(passDetail(k.ctx, BUYER, free.number)!.forget).toEqual({ allowed: true, reason: null });
    expect(passDetail(k.ctx, BUYER, access.number)!.forget).toEqual({ allowed: false, reason: "access" });
    expect(passDetail(k.ctx, BUYER, life.number)!.forget).toEqual({ allowed: false, reason: "lifetime" });
    expect(passDetail(k.ctx, BUYER, life.number)!.lifetime).toBe(true);
    expect(passDetail(k.ctx, BUYER, flight.number)!.forget).toEqual({ allowed: false, reason: "confirming" });
    // The rule matches forgetPass: refused now, allowed once the 0-conf payment is older than the window.
    expect(() => forgetPass(k.ctx, flight.token)).toThrow();
    k.clock.advance(FORGET_IN_FLIGHT_SEC + 1);
    expect(passDetail(k.ctx, BUYER, flight.number)!.forget).toEqual({ allowed: true, reason: null });
    expect(() => forgetPass(k.ctx, flight.token)).not.toThrow();
  });
});

// ---------------------------------------------------------------- deals
const PRICE_ZAT = 5_000_000;
const svc = (k: TestKit, o: Partial<DealTerms> = {}): DealTerms =>
  ({ kind: "service", assetRef: null, what: "Logo, three options", priceZat: PRICE_ZAT, deliverBy: k.clock.now() + 24 * H, acceptance: "buyer_confirms", lang: "en", ...o });
const addr = (k: TestKit, i: number) => k.escrow.addressAt(900_000 + i);
async function offered(k: TestKit) {
  const d = await createDeal(k.ctx, { role: "seller", tgUserId: SELLER, terms: svc(k), address: await addr(k, 1) });
  expect(claimInvite(k.ctx, d.inviteCode, BUYER)).toMatchObject({ status: "claimed" });
  return d;
}
async function awaitingPayment(k: TestKit) {
  const d = await offered(k);
  await acceptDeal(k.ctx, d.buyerToken, { address: await addr(k, 2), tgUserId: BUYER });
  return d;
}
async function inProgress(k: TestKit) {
  const d = await awaitingPayment(k);
  k.escrow.receive(dealById(k.ctx, d.dealId)!.addr_index, PRICE_ZAT);
  k.escrow.mine(1);
  await pollWallet(k.ctx, "escrow");
  await settleDeals(k.ctx);
  expect(dealById(k.ctx, d.dealId)!.status).toBe("in_progress");
  return d;
}

describe("miniapp: deals", () => {
  it("dealActions, row by row", () => {
    const row = (status: string, kind = "service", seller_accepted = 0, buyer_accepted = 0) => ({ status, kind, seller_accepted, buyer_accepted }) as Pick<DealRow, "status" | "kind" | "seller_accepted" | "buyer_accepted">;
    expect(dealActions(row("offered"), "buyer", false)).toEqual([{ id: "accept", via: "bot" }, { id: "decline", via: "api" }]);
    expect(dealActions(row("offered", "service", 1, 0), "seller", false)).toEqual([{ id: "decline", via: "api" }]);
    expect(dealActions(row("offered", "service", 1, 0), "buyer", false)).toEqual([{ id: "accept", via: "bot" }, { id: "decline", via: "api" }]);
    expect(dealActions(row("awaiting_payment"), "buyer", true)).toEqual([{ id: "pay", via: "web" }]);
    expect(dealActions(row("awaiting_payment"), "buyer", false)).toEqual([]);
    expect(dealActions(row("awaiting_payment"), "seller", true)).toEqual([]);
    expect(dealActions(row("in_progress"), "seller", false)).toEqual([{ id: "delivered", via: "api" }]);
    expect(dealActions(row("in_progress", "tg_channel"), "seller", false)).toEqual([]);
    expect(dealActions(row("in_progress"), "buyer", false)).toEqual([]);
    expect(dealActions(row("delivered"), "buyer", false)).toEqual([{ id: "received", via: "api" }, { id: "problem", via: "api" }]);
    expect(dealActions(row("delivered"), "seller", false)).toEqual([]);
    for (const s of ["cancelled", "expired", "funded", "awaiting_transfer", "verified", "disputed", "releasing", "released", "refunding", "refunded"]) {
      expect(dealActions(row(s), "buyer", true), s).toEqual([]);
      expect(dealActions(row(s), "seller", true), s).toEqual([]);
    }
  });

  it("detail: null for an account that is not a side; each side sees its own token only, never payTo or the invite", async () => {
    const k = await world();
    const d = await awaitingPayment(k);
    const row = dealById(k.ctx, d.dealId)!;
    expect(await dealDetail(k.ctx, NOBODY, d.dealId)).toBeNull();
    expect(dealSide(k.ctx, NOBODY, d.dealId)).toBeNull();
    expect(await dealDetail(k.ctx, BUYER, d.dealId + 1)).toBeNull();

    const buyer = (await dealDetail(k.ctx, BUYER, d.dealId))!;
    expect(buyer).toMatchObject({ id: d.dealId, role: "buyer", status: "awaiting_payment", awaitingYourPayment: true, actions: [{ id: "pay", via: "web" }] });
    expect(buyer).not.toHaveProperty("payTo");
    expect(buyer.pageUrl).toBe(`http://localhost:3100/d/${d.buyerToken}`);
    expect(buyer.botUrl).toBe(`https://t.me/qaqpa_demo_bot?start=d_${d.buyerToken}`);
    const bj = JSON.stringify(buyer);
    expect(bj).toContain(d.buyerToken);
    expect(bj).not.toContain(d.sellerToken);
    expect(bj).not.toContain(d.inviteCode);
    expect(bj).not.toContain(row.address); // the escrow deposit address
    expect(bj).not.toContain("zcash:");
    expect(bj).not.toContain(SELLER);
    expect((await getDealDTO(k.ctx, d.buyerToken))!.payTo).not.toBeNull(); // the web page still has it

    const seller = (await dealDetail(k.ctx, SELLER, d.dealId))!;
    expect(seller).toMatchObject({ role: "seller", awaitingYourPayment: false, actions: [] });
    const sj = JSON.stringify(seller);
    expect(sj).toContain(d.sellerToken);
    expect(sj).not.toContain(d.buyerToken);
    expect(sj).not.toContain(d.inviteCode);
    expect(sj).not.toContain(BUYER);
  });

  it("list: newest first, needsYou per side, no tokens; me counts open deals", async () => {
    const k = await world();
    const a = await inProgress(k);
    markDelivered(k.ctx, a.sellerToken, "done", { tgUserId: SELLER });
    const b = await offered(k);
    const c = await awaitingPayment(k);

    const buyer = await listDeals(k.ctx, BUYER);
    expect(buyer.map((x) => [x.id, x.status, x.role, x.needsYou])).toEqual([
      [c.dealId, "awaiting_payment", "buyer", true],
      [b.dealId, "offered", "buyer", true],
      [a.dealId, "delivered", "buyer", true],
    ]);
    expect(buyer[0]).toMatchObject({ kind: "service", what: "Logo, three options", price: { zat: "5000000", zec: "0.05" } });
    const seller = await listDeals(k.ctx, SELLER);
    expect(seller.map((x) => x.needsYou)).toEqual([false, false, false]); // offered, accepted: only decline is left
    const json = JSON.stringify([buyer, seller]);
    for (const t of [a, b, c].flatMap((x) => [x.sellerToken, x.buyerToken, x.inviteCode])) expect(json).not.toContain(t);
    expect(await listDeals(k.ctx, NOBODY)).toEqual([]);
    expect(me(k.ctx, user(BUYER)).counts).toMatchObject({ deals: 3, openDeals: 3 });
  });
});

// ---------------------------------------------------------------- creator and keys
describe("miniapp: creator", () => {
  it("creatorView: the summary's numbers, recent payments and plans, with no ids, tokens, addresses or txids", async () => {
    const k = await world();
    const a = await pass(k, BUYER);
    const b = await pass(k, NOBODY);
    k.watch.receive(a.number, ZAT, "Pass memo", { transparentInputs: 1 });
    k.watch.receive(b.number, ZAT);
    k.watch.mine(1);
    await tick(k);
    const d = await inProgress(k);

    const v = creatorView(k.ctx);
    const s = summary(k.ctx, v.month);
    expect(v.month).toBe("2026-12");
    expect(v.revenue).toEqual(s.revenue);
    expect(v.dealFees).toEqual(s.dealFees);
    expect(v).toMatchObject({ activeMembers: 2, newMembers: 2, renewals: 0, dashboardUrl: "http://localhost:3100/dashboard", testnet: true, demo: true });
    expect(v.recent).toHaveLength(2);
    expect(v.recent.map((r) => r.transparentFunded).sort()).toEqual([false, true]);
    expect(v.plans.map((p) => [p.slug, p.members])).toEqual([["insider", 2], ["forever", 0]]);
    // The same count as GET /api/admin/plans (passes.ts listPlansAdmin), under the Mini App's own field name only.
    expect(listPlansAdmin(k.ctx).map((p) => p.activeMembers)).toEqual(v.plans.map((p) => p.members));
    expect(v.plans[0]).not.toHaveProperty("activeMembers");

    const json = JSON.stringify(v);
    const secrets = [
      BUYER, NOBODY, SELLER, a.token, b.token, d.sellerToken, d.buyerToken, d.inviteCode, "utest1", "Pass memo", "tg_",
      ...all<{ txid: string }>(k.ctx.db, "SELECT txid FROM receipts").map((r) => r.txid),
    ];
    for (const x of secrets) expect(json, x).not.toContain(x);
  });

  it("creatorTgId: CREATOR_TG_ID, then the demo owner in demo-key mode, else nobody; the bot's claim never counts", async () => {
    const pinned = makeTestKit({ CREATOR_TG_ID: " 555 " });
    kvSet(pinned.ctx.db, "creator_tg_id", "777");
    expect(creatorTgId(pinned.ctx)).toBe("555");

    const claimed = makeTestKit({ TELEGRAM_BOT_TOKEN: "123:x" });
    expect(creatorTgId(claimed.ctx)).toBeNull(); // a real token and nobody configured: fail closed
    // MA-5: the first channel owner to finish bot setup (kv creator_tg_id) does not get the instance's income.
    kvSet(claimed.ctx.db, "creator_tg_id", "777");
    expect(creatorTgId(claimed.ctx)).toBeNull();
    expect(me(claimed.ctx, user("777")).isCreator).toBe(false);
    const demoClaimed = makeTestKit();
    kvSet(demoClaimed.ctx.db, "creator_tg_id", "777");
    expect(creatorTgId(demoClaimed.ctx)).toBe(DEMO_CREATOR_TG_ID);

    const demo = makeTestKit();
    expect(creatorTgId(demo.ctx)).toBe(DEMO_CREATOR_TG_ID);
    expect(DEMO_CREATOR_TG_ID).toBe(SELLER);
    expect(me(demo.ctx, user(SELLER)).isCreator).toBe(true);
    expect(me(demo.ctx, user(BUYER)).isCreator).toBe(false);

    const realWallet = makeTestKit();
    realWallet.ctx.watch = { simulated: false } as ZecdClient;
    expect(creatorTgId(realWallet.ctx)).toBeNull();
  });

  it("miniAppKey: the bot token wins; the demo key only in demo mode with in-memory wallets", () => {
    expect(miniAppKey(makeTestKit({ TELEGRAM_BOT_TOKEN: "123:x" }).ctx)).toEqual({ key: "123:x", demo: false });
    expect(miniAppKey(makeTestKit({ TELEGRAM_BOT_TOKEN: "123:x", DEMO_MODE: false }).ctx)).toEqual({ key: "123:x", demo: false });
    expect(miniAppKey(makeTestKit().ctx)).toEqual({ key: DEMO_TG_KEY, demo: true });
    const noEscrow = makeTestKit();
    noEscrow.ctx.escrow = null;
    expect(miniAppKey(noEscrow.ctx)).toEqual({ key: DEMO_TG_KEY, demo: true });
    expect(miniAppKey(makeTestKit({ DEMO_MODE: false }).ctx)).toBeNull();
    const realWatch = makeTestKit();
    realWatch.ctx.watch = { simulated: false } as ZecdClient;
    expect(miniAppKey(realWatch.ctx)).toBeNull();
    const realEscrow = makeTestKit();
    realEscrow.ctx.escrow = { simulated: false } as ZecdClient;
    expect(miniAppKey(realEscrow.ctx)).toBeNull();
  });

  it("me: language from language_code, links and the bot", () => {
    const k = makeTestKit();
    expect(me(k.ctx, user(BUYER, "kk")).user).toEqual({ id: BUYER, firstName: "Aru", lang: "kk" });
    expect(me(k.ctx, user(BUYER, "en-US")).user.lang).toBe("en");
    expect(me(k.ctx, user(BUYER, "ru")).user.lang).toBe("ru");
    expect(me(k.ctx, user(BUYER, "de")).user.lang).toBeNull();
    expect(me(k.ctx, user(BUYER)).user.lang).toBeNull();
    expect(me(k.ctx, user(NOBODY))).toMatchObject({
      isCreator: false, counts: { passes: 0, activePasses: 0, deals: 0, openDeals: 0 },
      bot: { username: "qaqpa_demo_bot", url: "https://t.me/qaqpa_demo_bot" },
      links: { esep: "http://localhost:3100/esep", howItWorks: "http://localhost:3100/how-it-works", privacy: "http://localhost:3100/privacy" },
      testnet: true, demo: true,
    });
  });
});

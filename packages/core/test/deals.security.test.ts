// Deal security (gap plan G16, G18, G19): who may act on a side, when a channel seller is told to hand over, and
// what a channel sale needs before it is released.
import { describe, expect, it } from "vitest";
import { makeTestKit, type TestKit } from "../src/testing.ts";
import { ConfigSchema } from "../src/config.ts";
import { acceptDeal, claimInvite, confirmReceived, createDeal, dealById, dealDeadlines, declineDeal, getDealDTO, markDelivered, openDispute, runPayouts, settleDeals, verifyDeals, type DealTerms } from "../src/deals.ts";
import { pollWallet } from "../src/receipts.ts";
import { all, kvGet, one } from "../src/db.ts";
import { chatHandedOverKey, createPlan } from "../src/passes.ts";

const H = 3600, PRICE = 5_000_000, SELLER = "1001", BUYER = "2002", OTHER = "3003", CHAT = "-100500";
const addr = (k: TestKit, i: number) => k.watch.addressAt(9000 + i);
const chan = (k: TestKit, ownerId: string, admins: string[] = []) =>
  k.tg.addChat({ id: CHAT, title: "Demo", username: "demo_channel", members: 10, ownerId, botIsAdmin: true, admins });
const terms = (k: TestKit, o: Partial<DealTerms> = {}): DealTerms => ({ kind: "tg_channel", assetRef: "@demo_channel", what: "x", priceZat: PRICE, deliverBy: k.clock.now() + 24 * H, acceptance: "bot_owner_check", lang: "en", ...o });
const svc = (k: TestKit) => terms(k, { kind: "service", assetRef: null, acceptance: "buyer_confirms" });
const st = (k: TestKit, id: number) => dealById(k.ctx, id)!.status;
const outbox = (k: TestKit, kind: string) => all<{ payload: string }>(k.ctx.db, "SELECT payload FROM outbox WHERE kind = ?", kind).length;
async function tick(k: TestKit) { await pollWallet(k.ctx, "escrow"); await settleDeals(k.ctx); await verifyDeals(k.ctx); dealDeadlines(k.ctx); await runPayouts(k.ctx); }
const pay = (k: TestKit, id: number) => k.escrow.receive(dealById(k.ctx, id)!.addr_index, PRICE);

/** The seller makes the offer in the bot, the buyer opens the invite and accepts in the bot: both sides are bound. */
async function bound(k: TestKit, t: DealTerms) {
  const d = await createDeal(k.ctx, { role: "seller", tgUserId: SELLER, terms: t, address: await addr(k, 1) });
  expect(claimInvite(k.ctx, d.inviteCode, BUYER)).toMatchObject({ status: "claimed" });
  await acceptDeal(k.ctx, d.buyerToken, { address: await addr(k, 2), tgUserId: BUYER });
  return d;
}
async function inProgress(k: TestKit) {
  const d = await bound(k, svc(k));
  pay(k, d.dealId); k.escrow.mine(1); await tick(k);
  expect(st(k, d.dealId)).toBe("in_progress");
  return d;
}
const unauthorized = expect.objectContaining({ code: "unauthorized", status: 401 });

// ---------------------------------------------------------------- G16
describe("G16: a leaked page token cannot act for a side bound to Telegram", () => {
  it("accept: a bare token cannot accept for a side its Telegram account already holds", async () => {
    const k = makeTestKit({ DEMO_MODE: false });
    const d = await createDeal(k.ctx, { role: "seller", tgUserId: SELLER, terms: svc(k), address: await addr(k, 1) });
    claimInvite(k.ctx, d.inviteCode, BUYER);
    // What POST /api/deals/:token/accept does: no Telegram account.
    await expect(acceptDeal(k.ctx, d.buyerToken, { address: await addr(k, 3) })).rejects.toMatchObject({ code: "unauthorized", status: 401 });
    expect(dealById(k.ctx, d.dealId)!.buyer_accepted).toBe(0);
    await acceptDeal(k.ctx, d.buyerToken, { address: await addr(k, 2), tgUserId: BUYER });
    expect(st(k, d.dealId)).toBe("awaiting_payment");
  });

  it("decline: a bare token, or another account, cannot cancel a bound side's offer", async () => {
    const k = makeTestKit({ DEMO_MODE: false });
    const d = await createDeal(k.ctx, { role: "seller", tgUserId: SELLER, terms: svc(k), address: await addr(k, 1) });
    expect(() => declineDeal(k.ctx, d.sellerToken)).toThrow(unauthorized);
    expect(() => declineDeal(k.ctx, d.sellerToken, { tgUserId: OTHER })).toThrow(unauthorized);
    expect(st(k, d.dealId)).toBe("offered");
    declineDeal(k.ctx, d.sellerToken, { tgUserId: SELLER });
    expect(st(k, d.dealId)).toBe("cancelled");
  });

  it("delivered, confirm and dispute: refused without the side's account, done with it, never by the other side", async () => {
    const k = makeTestKit({ DEMO_MODE: false });
    const d = await inProgress(k);
    expect(() => markDelivered(k.ctx, d.sellerToken)).toThrow(unauthorized);
    expect(() => markDelivered(k.ctx, d.sellerToken, "done", { tgUserId: BUYER })).toThrow(unauthorized);
    expect(st(k, d.dealId)).toBe("in_progress");
    markDelivered(k.ctx, d.sellerToken, "done", { tgUserId: SELLER });
    expect(st(k, d.dealId)).toBe("delivered");

    // The buyer's page link leaked (or the seller holds it): confirm would release the money, dispute would freeze it.
    expect(() => confirmReceived(k.ctx, d.buyerToken)).toThrow(unauthorized);
    expect(() => openDispute(k.ctx, d.buyerToken, "x")).toThrow(unauthorized);
    expect(() => confirmReceived(k.ctx, d.buyerToken, { tgUserId: SELLER })).toThrow(unauthorized);
    expect(() => confirmReceived(k.ctx, d.buyerToken, { tgUserId: "not-a-number" })).toThrow(expect.objectContaining({ code: "invalid" }));
    await tick(k);
    expect(st(k, d.dealId)).toBe("delivered");
    expect(one(k.ctx.db, "SELECT 1 AS x FROM deal_payouts WHERE deal_id = ?", d.dealId)).toBeUndefined();

    confirmReceived(k.ctx, d.buyerToken, { tgUserId: BUYER });
    expect(st(k, d.dealId)).toBe("verified");
  });

  it("dispute with the buyer's own account still works", async () => {
    const k = makeTestKit({ DEMO_MODE: false });
    const d = await inProgress(k);
    markDelivered(k.ctx, d.sellerToken, undefined, { tgUserId: SELLER });
    openDispute(k.ctx, d.buyerToken, "not delivered", { tgUserId: BUYER });
    expect(st(k, d.dealId)).toBe("disputed");
  });

  it("a side no Telegram account holds (made without Telegram) still acts with its token", async () => {
    const k = makeTestKit({ DEMO_MODE: false });
    const d = await createDeal(k.ctx, { role: "seller", tgUserId: null, terms: svc(k), address: await addr(k, 1) });
    claimInvite(k.ctx, d.inviteCode, BUYER);
    await acceptDeal(k.ctx, d.buyerToken, { address: await addr(k, 2), tgUserId: BUYER });
    pay(k, d.dealId); k.escrow.mine(1); await tick(k);
    markDelivered(k.ctx, d.sellerToken);
    expect(st(k, d.dealId)).toBe("delivered");
    expect(() => confirmReceived(k.ctx, d.buyerToken)).toThrow(unauthorized); // the buyer is bound
  });

  it("demo mode with the in-memory wallet keeps bare tokens working; a real wallet behind DEMO_MODE=1 does not", async () => {
    const demo = makeTestKit();
    const d = await inProgress(demo);
    markDelivered(demo.ctx, d.sellerToken);
    expect(st(demo, d.dealId)).toBe("delivered");

    const real = makeTestKit();
    const r = await inProgress(real);
    Object.defineProperty(real.ctx.escrow, "simulated", { value: false });
    expect(() => markDelivered(real.ctx, r.sellerToken)).toThrow(unauthorized);
  });
});

// ---------------------------------------------------------------- G18
describe("G18: a channel seller hears 'funded, hand over' only at FUND_NOTIFY_CONFS confirmations", () => {
  it("defaults to 3 and is capped at 3 (listsinceblock stops counting there)", () => {
    expect(ConfigSchema.parse({}).FUND_NOTIFY_CONFS).toBe(3);
    expect(() => ConfigSchema.parse({ FUND_NOTIFY_CONFS: "4" })).toThrow();
    expect(() => ConfigSchema.parse({ FUND_NOTIFY_CONFS: "0" })).toThrow();
  });

  it("channel sale: 1 and 2 confirmations keep it waiting; the third moves it and tells the seller once", async () => {
    const k = makeTestKit({ FUND_NOTIFY_CONFS: 3 });
    chan(k, SELLER);
    const d = await bound(k, terms(k));
    pay(k, d.dealId); k.escrow.mine(1); await tick(k);
    expect(st(k, d.dealId)).toBe("awaiting_payment");
    expect(outbox(k, "deal_payment_seen")).toBe(1);
    expect(outbox(k, "deal_funded")).toBe(0);
    const seller = await getDealDTO(k.ctx, d.sellerToken);
    expect(seller!.status).toBe("awaiting_payment"); // the seller's page still says "don't hand anything over yet"
    expect((await getDealDTO(k.ctx, d.buyerToken))!.payTo).toBeNull(); // the whole price is on chain: no second pay prompt

    k.escrow.mine(1); await tick(k);
    expect(st(k, d.dealId)).toBe("awaiting_payment");
    k.escrow.mine(1); await tick(k);
    expect(st(k, d.dealId)).toBe("awaiting_transfer");
    expect(dealById(k.ctx, d.dealId)!.funded_zat).toBe(PRICE);
    await tick(k);
    expect(outbox(k, "deal_funded")).toBe(1);
  });

  it("service deals keep the 1-confirmation rule", async () => {
    const k = makeTestKit({ FUND_NOTIFY_CONFS: 3 });
    const d = await bound(k, svc(k));
    pay(k, d.dealId); k.escrow.mine(1); await tick(k);
    expect(st(k, d.dealId)).toBe("in_progress");
  });

  it("the pay window does not refund a channel payment that is still gaining confirmations", async () => {
    const k = makeTestKit({ FUND_NOTIFY_CONFS: 3 });
    chan(k, SELLER);
    const d = await bound(k, terms(k));
    k.clock.advance(k.ctx.cfg.ESCROW_PAY_WINDOW_SEC - 60);
    pay(k, d.dealId); k.escrow.mine(1); await tick(k);
    k.clock.advance(120); await tick(k); // past pay_by with 1 confirmation
    expect(st(k, d.dealId)).toBe("awaiting_payment");
    expect(one(k.ctx.db, "SELECT 1 AS x FROM deal_payouts WHERE deal_id = ?", d.dealId)).toBeUndefined();
    k.escrow.mine(2); await tick(k);
    expect(st(k, d.dealId)).toBe("awaiting_transfer");
  });
});

// ---------------------------------------------------------------- G19
async function channelFunded(k: TestKit) {
  chan(k, SELLER);
  const d = await bound(k, terms(k));
  pay(k, d.dealId); k.escrow.mine(1); await tick(k);
  expect(st(k, d.dealId)).toBe("awaiting_transfer");
  return d;
}

describe("G19: a channel sale is released only once the seller is no longer an admin", () => {
  it("the former owner kept as an admin holds the release; removing them releases it", async () => {
    const k = makeTestKit();
    const d = await channelFunded(k);
    chan(k, BUYER, [SELLER]); // ownership moved, the seller stayed an admin
    await verifyDeals(k.ctx); await verifyDeals(k.ctx);
    expect(st(k, d.dealId)).toBe("awaiting_transfer");
    expect(all(k.ctx.db, "SELECT 1 AS x FROM events WHERE deal_id = ? AND type = 'owner_moved_seller_admin'", d.dealId)).toHaveLength(1);
    expect(outbox(k, "deal_seller_still_admin")).toBe(1); // the seller is told once
    chan(k, BUYER, []);
    await verifyDeals(k.ctx);
    expect(st(k, d.dealId)).toBe("verified");
  });

  it("an admin list the port cannot give counts as not verified, never as passed", async () => {
    const k = makeTestKit();
    const d = await channelFunded(k);
    chan(k, BUYER);
    (k.tg as { getChatAdminIds?: unknown }).getChatAdminIds = undefined; // a port without the method
    await verifyDeals(k.ctx);
    expect(st(k, d.dealId)).toBe("awaiting_transfer");
    (k.tg as { getChatAdminIds?: unknown }).getChatAdminIds = async () => { throw new Error("telegram down"); };
    await verifyDeals(k.ctx);
    expect(st(k, d.dealId)).toBe("awaiting_transfer");
    (k.tg as { getChatAdminIds?: unknown }).getChatAdminIds = async () => null; // Telegram refused
    await verifyDeals(k.ctx);
    expect(st(k, d.dealId)).toBe("awaiting_transfer");
    k.clock.advance(25 * H);
    await tick(k);
    expect(st(k, d.dealId)).toBe("disputed");
    expect(JSON.parse(dealById(k.ctx, d.dealId)!.dispute_json!).system).toBe("admin list unavailable at the deadline");
    expect(one(k.ctx.db, "SELECT 1 AS x FROM deal_payouts WHERE deal_id = ?", d.dealId)).toBeUndefined();
  });

  it("an admin list without the new owner (an empty one too) is not the real list: unknown, never passed", async () => {
    const k = makeTestKit();
    const d = await channelFunded(k);
    chan(k, BUYER);
    for (const list of [[], [OTHER], ["777", OTHER]]) {
      (k.tg as { getChatAdminIds?: unknown }).getChatAdminIds = async () => list;
      await verifyDeals(k.ctx);
      expect(st(k, d.dealId)).toBe("awaiting_transfer");
    }
    expect(all(k.ctx.db, "SELECT 1 AS x FROM events WHERE deal_id = ? AND type = 'owner_moved_admins_unknown'", d.dealId)).toHaveLength(1);
    (k.tg as { getChatAdminIds?: unknown }).getChatAdminIds = async () => [Number(BUYER)]; // ids as numbers are read too
    await verifyDeals(k.ctx);
    expect(st(k, d.dealId)).toBe("verified");
  });

  it("the seller still an admin at the deadline: disputed, neither released nor refunded", async () => {
    const k = makeTestKit();
    const d = await channelFunded(k);
    chan(k, BUYER, [SELLER]);
    k.clock.advance(25 * H);
    await tick(k);
    expect(st(k, d.dealId)).toBe("disputed");
    expect(JSON.parse(dealById(k.ctx, d.dealId)!.dispute_json!).system).toBe("seller still an admin at the deadline");
    expect(one(k.ctx.db, "SELECT 1 AS x FROM deal_payouts WHERE deal_id = ?", d.dealId)).toBeUndefined();
  });
});

// ---------------------------------------------------------------- BOT-6
describe("BOT-6: a second admin account the seller kept holds the release", () => {
  it("owner = buyer, seller gone, another admin left: waits, both sides told; dismissing it releases", async () => {
    const k = makeTestKit();
    const d = await channelFunded(k);
    chan(k, BUYER, ["9999"]); // the seller's second account, promoted before the sale
    await verifyDeals(k.ctx); await verifyDeals(k.ctx);
    expect(st(k, d.dealId)).toBe("awaiting_transfer");
    expect(one(k.ctx.db, "SELECT 1 AS x FROM deal_payouts WHERE deal_id = ?", d.dealId)).toBeUndefined();
    expect(all(k.ctx.db, "SELECT 1 AS x FROM events WHERE deal_id = ? AND type = 'owner_moved_other_admins'", d.dealId)).toHaveLength(1);
    const msgs = all<{ payload: string }>(k.ctx.db, "SELECT payload FROM outbox WHERE kind = 'deal_seller_still_admin'");
    expect(msgs).toHaveLength(1); // told once
    expect(JSON.parse(msgs[0]!.payload)).toMatchObject({ dealId: d.dealId, others: 1 });
    chan(k, BUYER, []);
    await verifyDeals(k.ctx);
    expect(st(k, d.dealId)).toBe("verified");
  });

  it("this bot's own admin entry (the id in its token) is not another admin; any other id is", async () => {
    const k = makeTestKit({ TELEGRAM_BOT_TOKEN: "777000:test-token" });
    const d = await channelFunded(k);
    chan(k, BUYER);
    (k.tg as { getChatAdminIds?: unknown }).getChatAdminIds = async () => [BUYER, "777001"];
    await verifyDeals(k.ctx);
    expect(st(k, d.dealId)).toBe("awaiting_transfer");
    (k.tg as { getChatAdminIds?: unknown }).getChatAdminIds = async () => [BUYER, 777000]; // getChatAdministrators lists the bot itself
    await verifyDeals(k.ctx);
    expect(st(k, d.dealId)).toBe("verified");
  });

  it("another admin still there at the deadline: disputed, neither released nor refunded", async () => {
    const k = makeTestKit();
    const d = await channelFunded(k);
    chan(k, BUYER, ["9999"]);
    k.clock.advance(25 * H);
    await tick(k);
    expect(st(k, d.dealId)).toBe("disputed");
    expect(JSON.parse(dealById(k.ctx, d.dealId)!.dispute_json!).system).toBe("other admins remain at the deadline");
    expect(one(k.ctx.db, "SELECT 1 AS x FROM deal_payouts WHERE deal_id = ?", d.dealId)).toBeUndefined();
    expect(k.escrow.sent).toHaveLength(0);
  });
});

// ---------------------------------------------------------------- BOT-10 follow-up
describe("BOT-10: a channel sold through Kepil stops selling Qaqpa passes", () => {
  it("verifying the sale pauses the channel's plans and marks it handed over; a pending sale does not", async () => {
    const k = makeTestKit();
    chan(k, SELLER);
    await createPlan(k.ctx, { slug: "club", title: "Club", chatId: CHAT, priceTiyn: 200_000, periodSec: 30 * 86400, graceSec: 0, maxPeriods: 12 });
    const d = await channelFunded(k);
    chan(k, BUYER, [SELLER]); // moved, the seller still an admin: not verified yet
    await verifyDeals(k.ctx);
    expect(all<{ active: number }>(k.ctx.db, "SELECT active FROM plans")).toEqual([{ active: 1 }]);
    chan(k, BUYER, []);
    await verifyDeals(k.ctx);
    expect(st(k, d.dealId)).toBe("verified");
    expect(all<{ active: number }>(k.ctx.db, "SELECT active FROM plans")).toEqual([{ active: 0 }]);
    expect(kvGet(k.ctx.db, chatHandedOverKey(CHAT))).not.toBeNull();
    expect(all(k.ctx.db, "SELECT type FROM events WHERE type = 'plans.paused_kepil_sale'")).toHaveLength(1);
  });
});

// Retention (privacy.md): Telegram ids and addresses are forgotten DATA_RETENTION_DAYS after a pass or deal ends.
// Partly paid passes and free text (G20): retention.partial.test.ts, retention.text.test.ts.
import { describe, expect, it } from "vitest";
import { makeTestKit, type TestKit } from "../src/testing.ts";
import { createPlan, createPass, passById, settlePasses, bindTelegram, runPassLifecycle } from "../src/passes.ts";
import { createDeal, acceptDeal, dealById, settleDeals, verifyDeals, dealDeadlines, runPayouts, markDelivered } from "../src/deals.ts";
import { pollWallet } from "../src/receipts.ts";
import { enqueue } from "../src/common.ts";
import { all, one, run } from "../src/db.ts";
import { runRetention } from "../src/retention.ts";
import type { DealTerms } from "../src/deals.ts";

const DAY = 86400, H = 3600, PRICE = 5_000_000, SELLER = "1001", BUYER = "2002", SUB = "555666777";
const NOTHING = { passes: 0, partial: 0, deals: 0, addresses: 0, payouts: 0, outbox: 0, memos: 0, notes: 0, disputes: 0 };

// ---------------------------------------------------------------- passes
async function plan(k: TestKit, periodSec: number | null = 30 * DAY) {
  await createPlan(k.ctx, { slug: "club", title: "Club", chatId: "-100500", priceTiyn: 200_000, periodSec, graceSec: 0, maxPeriods: 12 });
}
const joinRequest = (k: TestKit) => createPass(k.ctx, { planSlug: "club", tgUserId: SUB, tgUserChatId: SUB, joinRequest: true });
async function pay(k: TestKit, passId: number, zat?: number) {
  const p = passById(k.ctx, passId)!;
  const q = one<{ zat: number }>(k.ctx.db, "SELECT zat FROM quotes WHERE pass_id = ? ORDER BY id DESC LIMIT 1", passId)!;
  k.watch.receive(p.addr_index, zat ?? q.zat); k.watch.mine(1);
  await pollWallet(k.ctx, "watch"); await settlePasses(k.ctx);
}
const ids = (k: TestKit, passId: number) => {
  const p = passById(k.ctx, passId)!;
  return [p.tg_user_id, p.tg_user_chat_id, p.join_request_pending];
};

describe("passes", () => {
  it("an unpaid pass keeps its Telegram ids inside the window and forgets them after it, once", async () => {
    const k = makeTestKit();
    await plan(k);
    const { passId } = await joinRequest(k);
    k.clock.advance(29 * DAY);
    expect(runRetention(k.ctx)).toEqual(NOTHING);
    expect(ids(k, passId)).toEqual([SUB, SUB, 1]);

    k.clock.advance(2 * DAY);
    expect(runRetention(k.ctx)).toMatchObject({ passes: 1 });
    expect(ids(k, passId)).toEqual([null, null, 0]);
    expect(passById(k.ctx, passId)!.status).toBe("awaiting"); // only the ids go
    expect(one<{ n: number }>(k.ctx.db, "SELECT COUNT(*) AS n FROM quotes WHERE pass_id = ?", passId)!.n).toBe(1);
    expect(runRetention(k.ctx)).toEqual(NOTHING);
  });

  it("the window follows the newest quote: a pass whose page was opened recently is kept", async () => {
    const k = makeTestKit({ DATA_RETENTION_DAYS: 10 });
    await plan(k);
    const { passId } = await joinRequest(k);
    k.clock.advance(8 * DAY);
    run(k.ctx.db, "INSERT INTO quotes(pass_id, periods, zat, price_tiyn, zec_usd_micros, usd_kzt_micros, created_at, expires_at) VALUES (?,1,1,1,1,1,?,?)", passId, k.clock.now(), k.clock.now() + 1800);
    k.clock.advance(5 * DAY);
    runRetention(k.ctx);
    expect(ids(k, passId)).toEqual([SUB, SUB, 1]);
    k.clock.advance(6 * DAY);
    runRetention(k.ctx);
    expect(ids(k, passId)).toEqual([null, null, 0]);
  });

  it("active and lifetime passes are never touched; a partial pass waits for RETENTION_PARTIAL_DAYS", async () => {
    const k = makeTestKit();
    await plan(k, null); // lifetime: active forever
    const lifetime = await joinRequest(k);
    await pay(k, lifetime.passId);
    const partial = await createPass(k.ctx, { planSlug: "club", tgUserId: "777888999", tgUserChatId: "777888999" });
    await pay(k, partial.passId, 1000);
    expect(passById(k.ctx, lifetime.passId)!.status).toBe("active");
    expect(passById(k.ctx, partial.passId)!.status).toBe("partial");
    k.clock.advance(29 * DAY);
    expect(runRetention(k.ctx)).toEqual(NOTHING);
    k.clock.advance(400 * DAY);
    expect(runRetention(k.ctx)).toEqual({ ...NOTHING, partial: 1 }); // the partial pass's ids (G20); its credit stays
    expect(passById(k.ctx, lifetime.passId)!.tg_user_id).toBe(SUB);
    expect(passById(k.ctx, partial.passId)!.tg_user_id).toBeNull();
    expect(passById(k.ctx, partial.passId)!.credit_tiyn).toBeGreaterThan(0);
    expect(runRetention(k.ctx)).toEqual(NOTHING);
  });

  it("a paid pass that expired and was linked again forgets the ids a window after the link", async () => {
    const k = makeTestKit();
    await plan(k);
    const p = await joinRequest(k);
    await pay(k, p.passId);
    k.clock.advance(31 * DAY);
    runPassLifecycle(k.ctx);
    expect(passById(k.ctx, p.passId)!.status).toBe("expired");
    expect(ids(k, p.passId)).toEqual([null, null, 0]); // the lifecycle forgets at expiry
    await bindTelegram(k.ctx, p.token, { userId: SUB, chatId: SUB }); // opened the bot again to renew
    k.clock.advance(29 * DAY);
    runRetention(k.ctx);
    expect(passById(k.ctx, p.passId)!.tg_user_id).toBe(SUB);
    k.clock.advance(2 * DAY);
    expect(runRetention(k.ctx)).toMatchObject({ passes: 1 });
    expect(ids(k, p.passId)).toEqual([null, null, 0]);
    // the receipt and its tenge value stay for the ledger
    expect(one<{ n: number }>(k.ctx.db, "SELECT COUNT(*) AS n FROM receipts WHERE pass_id = ? AND settle_tiyn > 0 AND value_tiyn > 0", p.passId)!.n).toBe(1);
  });
});

// ---------------------------------------------------------------- deals
const addr = (k: TestKit, i: number) => k.watch.addressAt(9000 + i);
const svc = (k: TestKit): DealTerms => ({ kind: "service", assetRef: null, what: "Logo", priceZat: PRICE, deliverBy: k.clock.now() + 24 * H, acceptance: "buyer_confirms", lang: "en" });
async function tick(k: TestKit) { await pollWallet(k.ctx, "escrow"); await settleDeals(k.ctx); await verifyDeals(k.ctx); dealDeadlines(k.ctx); await runPayouts(k.ctx); }
async function live(k: TestKit) {
  const d = await createDeal(k.ctx, { role: "seller", tgUserId: SELLER, terms: svc(k), address: await addr(k, 1) });
  await acceptDeal(k.ctx, d.buyerToken, { address: await addr(k, 2), tgUserId: BUYER });
  return d;
}
async function inProgress(k: TestKit) {
  const d = await live(k);
  k.escrow.receive(dealById(k.ctx, d.dealId)!.addr_index, PRICE); k.escrow.mine(1);
  await tick(k);
  expect(dealById(k.ctx, d.dealId)!.status).toBe("in_progress");
  return d;
}
async function released(k: TestKit) {
  const d = await inProgress(k);
  markDelivered(k.ctx, d.sellerToken);
  k.clock.advance(3 * DAY); // accept window passes: auto-accepted
  for (let i = 0; i < 3; i++) { k.escrow.mine(1); await tick(k); }
  expect(dealById(k.ctx, d.dealId)!.status).toBe("released");
  return d;
}
const personal = (k: TestKit, id: number) => {
  const d = dealById(k.ctx, id)!;
  return [d.seller_tg_id, d.buyer_tg_id, d.seller_payout_ua, d.buyer_refund_ua];
};
const payoutRow = (k: TestKit, id: number) => one<{ to_ua: string; zat: number; txid: string | null; status: string; confirmed_at: number | null }>(k.ctx.db, "SELECT * FROM deal_payouts WHERE deal_id = ?", id)!;

describe("deals", () => {
  it("a released deal forgets both ids and both addresses after the window; amounts, txid and dates stay", async () => {
    const k = makeTestKit();
    const d = await released(k);
    const before = { deal: dealById(k.ctx, d.dealId)!, payout: payoutRow(k, d.dealId) };
    const receiptsBefore = all(k.ctx.db, "SELECT * FROM receipts ORDER BY rowid");
    k.clock.advance(29 * DAY);
    expect(runRetention(k.ctx)).toEqual(NOTHING);
    expect(personal(k, d.dealId)).toEqual([SELLER, BUYER, await addr(k, 1), await addr(k, 2)]);

    k.clock.advance(2 * DAY);
    expect(runRetention(k.ctx)).toMatchObject({ deals: 1, addresses: 1, payouts: 1 });
    expect(personal(k, d.dealId)).toEqual([null, null, null, null]);
    const after = { deal: dealById(k.ctx, d.dealId)!, payout: payoutRow(k, d.dealId) };
    expect(after.payout.to_ua).toBe("");
    expect(after.payout).toMatchObject({ zat: before.payout.zat, txid: before.payout.txid, status: "confirmed", confirmed_at: before.payout.confirmed_at });
    expect(after.deal).toMatchObject({ status: "released", price_zat: before.deal.price_zat, fee_zat: before.deal.fee_zat, funded_zat: before.deal.funded_zat, updated_at: before.deal.updated_at, created_at: before.deal.created_at });
    expect(all(k.ctx.db, "SELECT * FROM receipts ORDER BY rowid")).toEqual(receiptsBefore);
    expect(runRetention(k.ctx)).toEqual(NOTHING); // idempotent
  });

  it("an open deal is never touched, however old", async () => {
    const k = makeTestKit();
    const offered = await createDeal(k.ctx, { role: "buyer", tgUserId: BUYER, terms: svc(k), address: await addr(k, 3) });
    const working = await inProgress(k);
    k.clock.advance(365 * DAY); // deadlines not run: both stay open
    expect(runRetention(k.ctx)).toEqual(NOTHING);
    expect(dealById(k.ctx, offered.dealId)!.buyer_tg_id).toBe(BUYER);
    expect(personal(k, working.dealId)).toEqual([SELLER, BUYER, await addr(k, 1), await addr(k, 2)]);
  });

  it("a deal with a failed payout is never touched, even in a final status", async () => {
    const k = makeTestKit();
    const d = await inProgress(k);
    markDelivered(k.ctx, d.sellerToken);
    k.clock.advance(3 * DAY);
    k.escrow.sendMany = async () => { throw new Error("zecd z_sendmany timeout"); }; // outcome unknown
    await tick(k);
    expect(payoutRow(k, d.dealId).status).toBe("failed");
    expect(dealById(k.ctx, d.dealId)!.status).toBe("releasing");
    k.clock.advance(365 * DAY);
    expect(runRetention(k.ctx)).toEqual(NOTHING);
    // even if the deal were marked final by hand, an unfinished payout keeps everything
    run(k.ctx.db, "UPDATE deals SET status = 'released' WHERE id = ?", d.dealId);
    expect(runRetention(k.ctx)).toEqual(NOTHING);
    expect(personal(k, d.dealId)).toEqual([SELLER, BUYER, await addr(k, 1), await addr(k, 2)]);
    expect(payoutRow(k, d.dealId).to_ua).toBe(await addr(k, 1));
  });

  it("an expired deal forgets the ids and the seller's address, never the buyer's refund address", async () => {
    const k = makeTestKit();
    const quiet = await live(k);
    const late = await live(k);
    k.clock.advance(2 * H);
    dealDeadlines(k.ctx);
    expect(dealById(k.ctx, quiet.dealId)!.status).toBe("expired");
    expect(dealById(k.ctx, late.dealId)!.status).toBe("expired");
    k.escrow.receive(dealById(k.ctx, late.dealId)!.addr_index, PRICE); // in the mempool, never confirmed yet
    await pollWallet(k.ctx, "escrow");
    k.clock.advance(31 * DAY);
    expect(runRetention(k.ctx)).toMatchObject({ deals: 2, addresses: 2 });
    expect(personal(k, quiet.dealId)).toEqual([null, null, null, await addr(k, 2)]);
    expect(personal(k, late.dealId)).toEqual([null, null, null, await addr(k, 2)]);
    expect(runRetention(k.ctx)).toEqual(NOTHING);
    // the late payment confirms: the refund still goes out to the kept address
    k.escrow.mine(1);
    await tick(k);
    expect(dealById(k.ctx, late.dealId)!.status).toBe("refunding");
    expect(payoutRow(k, late.dealId).to_ua).toBe(await addr(k, 2));
  });

  it("an expired deal 31 days after retention: a payment that arrives late is refunded to the kept address", async () => {
    const k = makeTestKit();
    const d = await live(k);
    k.clock.advance(2 * H);
    dealDeadlines(k.ctx);
    expect(dealById(k.ctx, d.dealId)!.status).toBe("expired");
    k.clock.advance(31 * DAY);
    expect(runRetention(k.ctx)).toMatchObject({ deals: 1, addresses: 1 });
    expect(personal(k, d.dealId)).toEqual([null, null, null, await addr(k, 2)]);
    // Old bug: funded_zat 0 counted as settled, so buyer_refund_ua was forgotten here and this refund could not start.
    k.clock.advance(5 * DAY);
    expect(runRetention(k.ctx)).toEqual(NOTHING);
    k.escrow.receive(dealById(k.ctx, d.dealId)!.addr_index, PRICE); k.escrow.mine(1);
    await tick(k); // pollWallet maps the receipt to the deal by its address index, settleDeals starts the refund
    expect(dealById(k.ctx, d.dealId)!.status).toBe("refunding");
    expect(payoutRow(k, d.dealId)).toMatchObject({ to_ua: await addr(k, 2), zat: PRICE - k.ctx.cfg.ESCROW_NETWORK_FEE_ZAT });
    // Once that refund is confirmed and a window has passed, the refund address goes too.
    for (let i = 0; i < 3; i++) { k.escrow.mine(1); await tick(k); }
    expect(dealById(k.ctx, d.dealId)!.status).toBe("refunded");
    expect(runRetention(k.ctx)).toEqual(NOTHING);
    k.clock.advance(31 * DAY);
    expect(runRetention(k.ctx)).toMatchObject({ addresses: 1, payouts: 1 });
    expect(personal(k, d.dealId)).toEqual([null, null, null, null]);
    expect(payoutRow(k, d.dealId).to_ua).toBe("");
  });

  it("a cancelled offer keeps the buyer's refund address for a late payment", async () => {
    const k = makeTestKit();
    const d = await createDeal(k.ctx, { role: "buyer", tgUserId: BUYER, terms: svc(k), address: await addr(k, 3) });
    k.clock.advance(25 * H); // deliverBy passes with the offer still open
    dealDeadlines(k.ctx);
    expect(dealById(k.ctx, d.dealId)!.status).toBe("cancelled");
    k.clock.advance(31 * DAY);
    expect(runRetention(k.ctx)).toMatchObject({ deals: 1, addresses: 0 });
    expect(personal(k, d.dealId)).toEqual([null, null, null, await addr(k, 3)]);
    k.escrow.receive(dealById(k.ctx, d.dealId)!.addr_index, PRICE); k.escrow.mine(1);
    await tick(k);
    expect(dealById(k.ctx, d.dealId)!.status).toBe("refunding");
    expect(payoutRow(k, d.dealId).to_ua).toBe(await addr(k, 3));
  });
});

// ---------------------------------------------------------------- outbox
describe("outbox", () => {
  it("scrubs Telegram ids from delivered rows only", async () => {
    const k = makeTestKit();
    enqueue(k.ctx, { kind: "pass_removed", passId: 1, chatId: "-100500", tgUserId: SUB, tgUserChatId: SUB });
    enqueue(k.ctx, { kind: "pass_removed", passId: 2, chatId: "-100500", tgUserId: "123456789", tgUserChatId: null });
    enqueue(k.ctx, { kind: "deal_released", dealId: 7, txid: "ab" });
    run(k.ctx.db, "UPDATE outbox SET sent_at = ? WHERE id IN (1, 3)", k.clock.now()); // row 1: delivered before scrubbing existed
    expect(runRetention(k.ctx)).toEqual({ ...NOTHING, outbox: 1 });
    const rows = all<{ id: number; payload: string }>(k.ctx.db, "SELECT id, payload FROM outbox ORDER BY id");
    expect(rows[0]!.payload).toBe("{}");
    expect(JSON.parse(rows[1]!.payload)).toMatchObject({ tgUserId: "123456789" }); // not delivered yet: the notifier needs it
    expect(JSON.parse(rows[2]!.payload)).toEqual({ dealId: 7, txid: "ab" });
    expect(runRetention(k.ctx)).toEqual(NOTHING);
  });
});

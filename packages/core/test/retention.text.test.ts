// G20: free text (payment memos, the seller's delivery note, dispute text) is cleared RETENTION_TEXT_DAYS (30) after a
// pass or deal is closed. Amounts, dates and txids stay for the books; nothing open or inside the window is touched.
import { describe, expect, it } from "vitest";
import { makeTestKit, type TestKit } from "../src/testing.ts";
import { createPlan, createPass, passById, settlePasses, runPassLifecycle } from "../src/passes.ts";
import { createDeal, acceptDeal, dealById, settleDeals, verifyDeals, dealDeadlines, runPayouts, markDelivered, openDispute, resolveDispute, getDealDTO } from "../src/deals.ts";
import { pollWallet } from "../src/receipts.ts";
import { all, one, run } from "../src/db.ts";
import { blankDispute, runRetention } from "../src/retention.ts";
import type { DealTerms } from "../src/deals.ts";

const DAY = 86400, H = 3600, PRICE = 5_000_000, SELLER = "1001", BUYER = "2002", SUB = "555666777";
const MEMO = "from Aigerim, flat 12";

function kit(days: { data?: number; text?: number } = {}): TestKit {
  const k = makeTestKit(days.data === undefined ? {} : { DATA_RETENTION_DAYS: days.data });
  if (days.text !== undefined) Object.assign(k.ctx.cfg, { RETENTION_TEXT_DAYS: days.text }); // config.ts key (G20)
  return k;
}
const memos = (k: TestKit) => all<{ memo: string | null }>(k.ctx.db, "SELECT memo FROM receipts ORDER BY rowid").map((r) => r.memo);
/** Every receipt column but the memo: what the books use. */
const books = (k: TestKit) => all<Record<string, unknown>>(k.ctx.db, "SELECT * FROM receipts ORDER BY rowid").map(({ memo: _m, ...rest }) => rest);

// ---------------------------------------------------------------- passes
async function plan(k: TestKit, periodSec: number | null = 30 * DAY) {
  await createPlan(k.ctx, { slug: "club", title: "Club", chatId: "-100500", priceTiyn: 200_000, periodSec, graceSec: 0, maxPeriods: 12 });
}
async function paidPass(k: TestKit) {
  const p = await createPass(k.ctx, { planSlug: "club", tgUserId: SUB, tgUserChatId: SUB, joinRequest: true });
  const q = one<{ zat: number }>(k.ctx.db, "SELECT zat FROM quotes WHERE pass_id = ? ORDER BY id DESC LIMIT 1", p.passId)!;
  k.watch.receive(passById(k.ctx, p.passId)!.addr_index, q.zat, MEMO); k.watch.mine(1);
  await pollWallet(k.ctx, "watch"); await settlePasses(k.ctx);
  expect(passById(k.ctx, p.passId)!.status).toBe("active");
  return p;
}

describe("payment memos on passes", () => {
  it("an expired pass keeps its memos for 30 days after it ends, then loses only the memos", async () => {
    const k = kit();
    await plan(k);
    const p = await paidPass(k);
    k.clock.advance(31 * DAY); // the 30-day period ends
    runPassLifecycle(k.ctx);
    expect(passById(k.ctx, p.passId)!.status).toBe("expired");
    const kept = books(k);
    k.clock.advance(29 * DAY);
    expect(runRetention(k.ctx).memos).toBe(0);
    expect(memos(k)).toEqual([MEMO]);
    k.clock.advance(2 * DAY);
    expect(runRetention(k.ctx).memos).toBe(1);
    expect(memos(k)).toEqual([null]);
    expect(books(k)).toEqual(kept); // txid, zat, dates, rates, tenge value
    expect(runRetention(k.ctx).memos).toBe(0);
  });

  it("an active pass keeps its memos however old (a lifetime pass never closes)", async () => {
    const k = kit();
    await plan(k, null);
    await paidPass(k);
    k.clock.advance(400 * DAY);
    expect(runRetention(k.ctx).memos).toBe(0);
    expect(memos(k)).toEqual([MEMO]);
  });

  it("other income loses its memo once valued, 30 days after it was seen; a payment waiting to be applied keeps it", async () => {
    const k = kit({ text: 10 });
    await pollWallet(k.ctx, "watch"); // the first poll: what it finds counts as from before this database
    k.clock.advance(60);
    k.watch.receive(7, 123_456, "gift"); k.watch.mine(1); // index 7: below ADDRESS_INDEX_OFFSET, no pass
    await pollWallet(k.ctx, "watch");
    expect(memos(k)).toEqual(["gift"]);
    k.clock.advance(9 * DAY);
    await settlePasses(k.ctx);
    expect(runRetention(k.ctx).memos).toBe(0); // valued, inside the window
    run(k.ctx.db, "UPDATE receipts SET applied = 0"); // as if the rates were still missing
    k.clock.advance(2 * DAY);
    expect(runRetention(k.ctx).memos).toBe(0); // confirmed, not applied yet
    await settlePasses(k.ctx); // values it
    expect(one<{ applied: number; pass_id: number | null }>(k.ctx.db, "SELECT applied, pass_id FROM receipts")).toEqual({ applied: 1, pass_id: null });
    expect(runRetention(k.ctx).memos).toBe(1);
    expect(memos(k)).toEqual([null]);
  });
});

// ---------------------------------------------------------------- deals
const addr = (k: TestKit, i: number) => k.watch.addressAt(9000 + i);
const svc = (k: TestKit): DealTerms => ({ kind: "service", assetRef: null, what: "Logo", priceZat: PRICE, deliverBy: k.clock.now() + 24 * H, acceptance: "buyer_confirms", lang: "en" });
async function tick(k: TestKit) { await pollWallet(k.ctx, "escrow"); await settleDeals(k.ctx); await verifyDeals(k.ctx); dealDeadlines(k.ctx); await runPayouts(k.ctx); }
async function inProgress(k: TestKit) {
  const d = await createDeal(k.ctx, { role: "seller", tgUserId: SELLER, terms: svc(k), address: await addr(k, 1) });
  await acceptDeal(k.ctx, d.buyerToken, { address: await addr(k, 2), tgUserId: BUYER });
  k.escrow.receive(dealById(k.ctx, d.dealId)!.addr_index, PRICE, MEMO); k.escrow.mine(1);
  await tick(k);
  expect(dealById(k.ctx, d.dealId)!.status).toBe("in_progress");
  return d;
}
async function settle(k: TestKit) { for (let i = 0; i < 3; i++) { k.escrow.mine(1); await tick(k); } }
const deliveredNotes = (k: TestKit, dealId: number) =>
  all<{ ts: number; data: string | null }>(k.ctx.db, "SELECT ts, data FROM events WHERE deal_id = ? AND type = 'delivered'", dealId);
const payout = (k: TestKit, id: number) => one<Record<string, unknown>>(k.ctx.db, "SELECT zat, txid, memo, status, created_at, confirmed_at, kind FROM deal_payouts WHERE deal_id = ?", id);

describe("deal text", () => {
  it("a released deal keeps the deposit memo and the delivery note for 30 days, then clears both; amounts and txids stay", async () => {
    const k = kit();
    const d = await inProgress(k);
    markDelivered(k.ctx, d.sellerToken, "Files are in the shared folder, password 1234");
    k.clock.advance(3 * DAY); // accept window passes: auto-accepted
    await settle(k);
    expect(dealById(k.ctx, d.dealId)!.status).toBe("released");
    const before = { deal: dealById(k.ctx, d.dealId)!, payout: payout(k, d.dealId), books: books(k), events: deliveredNotes(k, d.dealId) };
    expect(JSON.parse(before.events[0]!.data!)).toEqual({ note: "Files are in the shared folder, password 1234" });

    k.clock.advance(29 * DAY);
    expect(runRetention(k.ctx)).toMatchObject({ memos: 0, notes: 0, disputes: 0 });
    expect(memos(k)).toEqual([MEMO]);

    k.clock.advance(2 * DAY);
    expect(runRetention(k.ctx)).toMatchObject({ memos: 1, notes: 1, disputes: 0 });
    expect(memos(k)).toEqual([null]);
    expect(deliveredNotes(k, d.dealId)).toEqual([{ ts: before.events[0]!.ts, data: null }]); // when it was delivered stays
    expect(books(k)).toEqual(before.books);
    expect(payout(k, d.dealId)).toEqual(before.payout); // amount, txid, our own memo ("Kepil N release #tag"), dates
    expect(dealById(k.ctx, d.dealId)!).toMatchObject({ price_zat: before.deal.price_zat, fee_zat: before.deal.fee_zat, funded_zat: before.deal.funded_zat, delivered_at: before.deal.delivered_at, updated_at: before.deal.updated_at, terms_json: before.deal.terms_json });
    const dto = await getDealDTO(k.ctx, d.sellerToken);
    const delivered = dto!.timeline.find((e) => e.type === "delivered")!;
    expect(delivered.note).toBeUndefined();
    expect(delivered.at).toBeTruthy();
    expect(runRetention(k.ctx)).toMatchObject({ memos: 0, notes: 0, disputes: 0 }); // idempotent
  });

  it("a dispute's text is blanked 30 days after the refund; the date, the side that opened it and the refund stay", async () => {
    const k = kit();
    const d = await inProgress(k);
    markDelivered(k.ctx, d.sellerToken);
    openDispute(k.ctx, d.buyerToken, "The logo is not what we agreed, my phone is +7 700 000 00 00");
    const at = JSON.parse(dealById(k.ctx, d.dealId)!.dispute_json!).at as number;

    k.clock.advance(400 * DAY); // open dispute: never touched, however old
    expect(runRetention(k.ctx)).toMatchObject({ memos: 0, notes: 0, disputes: 0 });
    expect(JSON.parse(dealById(k.ctx, d.dealId)!.dispute_json!).buyer).toMatch(/not what we agreed/);

    resolveDispute(k.ctx, d.dealId, "refund");
    await settle(k);
    expect(dealById(k.ctx, d.dealId)!.status).toBe("refunded");
    k.clock.advance(29 * DAY);
    expect(runRetention(k.ctx)).toMatchObject({ memos: 0, disputes: 0 });
    k.clock.advance(2 * DAY);
    expect(runRetention(k.ctx)).toMatchObject({ memos: 1, disputes: 1 });
    expect(JSON.parse(dealById(k.ctx, d.dealId)!.dispute_json!)).toEqual({ buyer: "", at });
    expect(payout(k, d.dealId)).toMatchObject({ kind: "refund", status: "confirmed" });
    expect(runRetention(k.ctx)).toMatchObject({ disputes: 0 });
  });

  it("an open deal, or one with a failed payout, keeps its text however old", async () => {
    const k = kit();
    const open = await inProgress(k); // money held, work going on
    const stuck = await inProgress(k);
    markDelivered(k.ctx, open.sellerToken, "open note");
    markDelivered(k.ctx, stuck.sellerToken, "stuck note");
    k.clock.advance(3 * DAY);
    run(k.ctx.db, "UPDATE deals SET status = 'delivered', accept_by = ? WHERE id = ?", k.clock.now() + 1000 * DAY, open.dealId); // keep it open
    k.escrow.sendMany = async () => { throw new Error("zecd z_sendmany timeout"); }; // outcome unknown
    await tick(k);
    expect(payout(k, stuck.dealId)!.status).toBe("failed");
    run(k.ctx.db, "UPDATE deals SET status = 'released' WHERE id = ?", stuck.dealId); // even marked final by hand
    k.clock.advance(400 * DAY);
    expect(runRetention(k.ctx)).toMatchObject({ memos: 0, notes: 0, disputes: 0 });
    expect(memos(k)).toEqual([MEMO, MEMO]);
    expect(deliveredNotes(k, open.dealId)[0]!.data).toContain("open note");
    expect(deliveredNotes(k, stuck.dealId)[0]!.data).toContain("stuck note");
  });

  it("an escrow payment that matches no deal loses its memo 30 days after it was seen", async () => {
    const k = kit();
    await pollWallet(k.ctx, "escrow"); // the first poll: what it finds counts as from before this database
    k.clock.advance(60);
    k.escrow.receive(3, 123_456, "send it back to me"); k.escrow.mine(1); // index 3: no deal
    await pollWallet(k.ctx, "escrow");
    expect(one(k.ctx.db, "SELECT deal_id, memo FROM receipts")).toEqual({ deal_id: null, memo: "send it back to me" });
    const kept = books(k);
    k.clock.advance(29 * DAY);
    expect(runRetention(k.ctx).memos).toBe(0);
    k.clock.advance(2 * DAY);
    expect(runRetention(k.ctx).memos).toBe(1);
    expect(memos(k)).toEqual([null]);
    expect(books(k)).toEqual(kept);
    expect(runRetention(k.ctx).memos).toBe(0);
  });

  it("an expired deal: a system dispute reason is not people's text; a late deposit's memo waits for its own window", async () => {
    const k = kit({ text: 7 });
    const d = await createDeal(k.ctx, { role: "seller", tgUserId: SELLER, terms: svc(k), address: await addr(k, 1) });
    await acceptDeal(k.ctx, d.buyerToken, { address: await addr(k, 2), tgUserId: BUYER });
    run(k.ctx.db, "UPDATE deals SET dispute_json = ? WHERE id = ?", JSON.stringify({ system: "ownership unclear at the deadline", at: 1 }), d.dealId);
    k.clock.advance(2 * H);
    dealDeadlines(k.ctx);
    expect(dealById(k.ctx, d.dealId)!.status).toBe("expired");
    k.clock.advance(8 * DAY);
    k.escrow.receive(dealById(k.ctx, d.dealId)!.addr_index, PRICE, "late"); // in the mempool: the deal is active again
    await pollWallet(k.ctx, "escrow");
    expect(runRetention(k.ctx)).toMatchObject({ memos: 0, disputes: 0, deals: 0 });
    k.clock.advance(8 * DAY);
    expect(runRetention(k.ctx)).toMatchObject({ memos: 1, disputes: 0 }); // the Telegram ids wait for DATA_RETENTION_DAYS
    expect(dealById(k.ctx, d.dealId)!.dispute_json).toBe(JSON.stringify({ system: "ownership unclear at the deadline", at: 1 }));
    expect(dealById(k.ctx, d.dealId)!.seller_tg_id).toBe(SELLER);
  });
});

describe("blankDispute", () => {
  it("blanks people's strings, drops nested values, keeps at and system, and changes nothing twice", () => {
    expect(blankDispute(JSON.stringify({ buyer: "text", seller: "reply", summary: { a: 1 }, at: 5, system: "x" }))).toBe(JSON.stringify({ buyer: "", seller: "", at: 5, system: "x" }));
    expect(blankDispute(JSON.stringify({ buyer: "", at: 5 }))).toBeUndefined();
    expect(blankDispute(JSON.stringify({ system: "bot removed", at: 5 }))).toBeUndefined();
    expect(blankDispute("not json")).toBeNull();
    expect(blankDispute("\"a string\"")).toBeNull();
  });
});

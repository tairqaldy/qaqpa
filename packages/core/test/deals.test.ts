import { describe, expect, it } from "vitest";
import { makeTestKit, type TestKit } from "../src/testing.ts";
import { createDeal, acceptDeal, declineDeal, dealById, settleDeals, verifyDeals, dealDeadlines, runPayouts, simulateDeal, getDealDTO, openDispute, resolveDispute, listDealsAdmin } from "../src/deals.ts";
import { pollWallet, bumpSimulatedConfirmations } from "../src/receipts.ts";
import { all, one, run } from "../src/db.ts";
import type { DealTerms } from "../src/deals.ts";

const H = 3600, PRICE = 5_000_000, SELLER = "1001", BUYER = "2002";
const addr = (k: TestKit, i: number) => k.watch.addressAt(9000 + i);
const chan = (k: TestKit, ownerId: string | null = SELLER, extra: Partial<{ username: string | null; botIsAdmin: boolean }> = {}) =>
  k.tg.addChat({ id: "-100500", title: "Demo", username: "demo_channel", members: 10, ownerId, botIsAdmin: true, ...extra });
const terms = (k: TestKit, o: Partial<DealTerms> = {}): DealTerms => ({ kind: "tg_channel", assetRef: "@demo_channel", what: "x", priceZat: PRICE, deliverBy: k.clock.now() + 24 * H, acceptance: "bot_owner_check", lang: "ru", ...o });
const svc = (k: TestKit, o: Partial<DealTerms> = {}) => terms(k, { kind: "service", assetRef: null, acceptance: "buyer_confirms", ...o });
async function tick(k: TestKit) { await pollWallet(k.ctx, "escrow"); await settleDeals(k.ctx); await verifyDeals(k.ctx); dealDeadlines(k.ctx); await runPayouts(k.ctx); }
const st = (k: TestKit, id: number) => dealById(k.ctx, id)!.status;
const payout = (k: TestKit, id: number) => one<{ kind: string; zat: number; status: string; txid: string | null; error: string | null }>(k.ctx.db, "SELECT * FROM deal_payouts WHERE deal_id = ?", id);
async function live(k: TestKit, o: Partial<DealTerms> = {}) {
  chan(k);
  const d = await createDeal(k.ctx, { role: "seller", tgUserId: SELLER, terms: terms(k, o), address: await addr(k, 1) });
  await acceptDeal(k.ctx, d.buyerToken, { address: await addr(k, 2), tgUserId: BUYER });
  return d;
}
async function funded(k: TestKit, o: Partial<DealTerms> = {}) {
  const d = await live(k, o);
  k.escrow.receive(dealById(k.ctx, d.dealId)!.addr_index, PRICE); k.escrow.mine(1);
  await tick(k);
  expect(st(k, d.dealId)).toBe("awaiting_transfer");
  return d;
}
async function verified(k: TestKit) {
  const d = await funded(k);
  chan(k, BUYER);
  await verifyDeals(k.ctx);
  expect(st(k, d.dealId)).toBe("verified");
  return d;
}

describe("accept and cap rules", () => {
  it("refuses a second accept, a stolen side, and an expired offer", async () => {
    const k = makeTestKit();
    const d = await createDeal(k.ctx, { role: "buyer", tgUserId: BUYER, terms: svc(k), address: await addr(k, 1) });
    await expect(acceptDeal(k.ctx, d.buyerToken, { address: await addr(k, 3), tgUserId: "9" })).rejects.toMatchObject({ code: "conflict" });
    await expect(acceptDeal(k.ctx, d.sellerToken, { address: await addr(k, 3), tgUserId: BUYER })).rejects.toMatchObject({ code: "conflict" });
    k.clock.advance(25 * H);
    await expect(acceptDeal(k.ctx, d.sellerToken, { address: await addr(k, 3), tgUserId: SELLER })).rejects.toMatchObject({ code: "conflict" });
    dealDeadlines(k.ctx);
    expect(st(k, d.dealId)).toBe("cancelled");
    const d2 = await createDeal(k.ctx, { role: "buyer", tgUserId: BUYER, terms: svc(k) });
    declineDeal(k.ctx, d2.sellerToken);
    expect(() => declineDeal(k.ctx, d2.sellerToken)).toThrow();
  });

  it("8: deadline over 14 days is refused; offers do not use the cap; the cap bites at acceptance", async () => {
    const k = makeTestKit({ ESCROW_MAX_OPEN_ZAT: 7_000_000 });
    await expect(createDeal(k.ctx, { role: "buyer", tgUserId: BUYER, terms: svc(k, { deliverBy: 4102444800 }) })).rejects.toMatchObject({ code: "invalid" });
    const ds = [];
    for (let i = 0; i < 4; i++) ds.push(await createDeal(k.ctx, { role: "buyer", tgUserId: BUYER, terms: svc(k), address: await addr(k, 1) }));
    await acceptDeal(k.ctx, ds[0]!.sellerToken, { address: await addr(k, 2), tgUserId: SELLER });
    await expect(acceptDeal(k.ctx, ds[1]!.sellerToken, { address: await addr(k, 2), tgUserId: "3003" })).rejects.toMatchObject({ code: "conflict" });
    expect(st(k, ds[1]!.dealId)).toBe("offered");
  });

  it("6: Sapling-only addresses are refused", async () => {
    const k = makeTestKit();
    chan(k);
    const sap = "ztestsapling1" + "q".repeat(70);
    await expect(createDeal(k.ctx, { role: "seller", tgUserId: SELLER, terms: terms(k), address: sap })).rejects.toMatchObject({ code: "invalid", message: expect.stringContaining("unified") });
    const d = await createDeal(k.ctx, { role: "seller", tgUserId: SELLER, terms: terms(k), address: await addr(k, 1) });
    await expect(acceptDeal(k.ctx, d.buyerToken, { address: sap, tgUserId: BUYER })).rejects.toMatchObject({ code: "invalid" });
  });

  it("9: a dispute opens only from delivered", async () => {
    const k = makeTestKit();
    const d = await funded(k);
    expect(() => openDispute(k.ctx, d.buyerToken, "x")).toThrow(expect.objectContaining({ code: "conflict" }));
    const s = await createDeal(k.ctx, { role: "buyer", tgUserId: BUYER, terms: svc(k), address: await addr(k, 1) });
    await acceptDeal(k.ctx, s.sellerToken, { address: await addr(k, 2), tgUserId: SELLER });
    k.escrow.receive(dealById(k.ctx, s.dealId)!.addr_index, PRICE); k.escrow.mine(1);
    await tick(k);
    expect(st(k, s.dealId)).toBe("in_progress");
    expect(() => openDispute(k.ctx, s.buyerToken, "x")).toThrow(expect.objectContaining({ code: "conflict" }));
  });
});

describe("channel verification (fix 1)", () => {
  it("1a: the deadline job never refunds a channel deal; a late transfer still releases", async () => {
    const k = makeTestKit();
    const d = await funded(k);
    k.clock.advance(24 * H + 5);
    chan(k, BUYER);
    dealDeadlines(k.ctx);
    expect(st(k, d.dealId)).toBe("awaiting_transfer");
    expect(payout(k, d.dealId)).toBeUndefined();
    await verifyDeals(k.ctx);
    expect(st(k, d.dealId)).toBe("verified");
  });

  it("1b: buyer owns it but renamed it or removed the bot -> disputed, no refund", async () => {
    for (const extra of [{ username: "demo_channel_x" }, { username: null }, { botIsAdmin: false }]) {
      const k = makeTestKit();
      const d = await funded(k);
      chan(k, BUYER, extra);
      await verifyDeals(k.ctx);
      expect(st(k, d.dealId)).toBe("disputed");
      k.clock.advance(30 * H);
      await tick(k); await tick(k);
      expect(st(k, d.dealId)).toBe("disputed");
      expect(k.escrow.sent).toHaveLength(0);
      expect((await getDealDTO(k.ctx, d.buyerToken))!.timeline.map((e) => e.type)).toContain("disputed");
    }
  });

  it("1c: past deliver_by it refunds only if the seller still owns it and the bot is admin", async () => {
    const k = makeTestKit();
    const d = await funded(k);
    k.clock.advance(25 * H);
    await tick(k);
    expect(k.escrow.sent).toHaveLength(1);
    expect(payout(k, d.dealId)!.kind).toBe("refund");
    for (const setup of [(k: TestKit) => chan(k, "7777"), (k: TestKit) => chan(k, SELLER, { botIsAdmin: false }), (k: TestKit) => k.tg.chats.clear(),
      (k: TestKit) => { k.tg.getChatOwner = async () => { throw new Error("telegram down"); }; }]) {
      const k2 = makeTestKit();
      const d2 = await funded(k2);
      setup(k2);
      k2.clock.advance(25 * H);
      await tick(k2);
      expect(st(k2, d2.dealId)).toBe("disputed");
      expect(k2.escrow.sent).toHaveLength(0);
    }
  });
});

describe("payout safety (fixes 2, 3, 4)", () => {
  it("2: two overlapping runs send once", async () => {
    const k = makeTestKit();
    const d = await verified(k);
    await Promise.all([runPayouts(k.ctx), runPayouts(k.ctx), runPayouts(k.ctx)]);
    expect(k.escrow.sent).toHaveLength(1);
    expect(payout(k, d.dealId)!.status).toBe("sent");
  });

  it("2: a send that times out after zecd queued it is never resent; retry_payout recovers it", async () => {
    const k = makeTestKit();
    const d = await verified(k);
    const real = k.escrow.sendMany.bind(k.escrow);
    k.escrow.sendMany = async (o) => { await real(o); throw new Error("zecd z_sendmany timeout"); };
    const hide = k.escrow.sentTxWithMemo.bind(k.escrow);
    k.escrow.sentTxWithMemo = async () => null;
    await runPayouts(k.ctx);
    expect(payout(k, d.dealId)).toMatchObject({ status: "failed", error: expect.stringContaining("outcome unknown") });
    k.clock.advance(1000);
    await runPayouts(k.ctx); await runPayouts(k.ctx);
    expect(k.escrow.sent).toHaveLength(1);
    // operator checks the wallet, sees the tx, retries: it is found by memo and adopted, not resent
    k.escrow.sentTxWithMemo = hide;
    resolveDispute(k.ctx, d.dealId, "retry_payout");
    expect(payout(k, d.dealId)!.status).toBe("pending");
    await runPayouts(k.ctx);
    expect(k.escrow.sent).toHaveLength(1);
    expect(payout(k, d.dealId)).toMatchObject({ status: "sent", txid: k.escrow.sent[0]!.txid });
    expect(() => resolveDispute(k.ctx, d.dealId, "retry_payout")).toThrow(expect.objectContaining({ code: "conflict" }));
  });

  it("2: a definite rejection goes back to pending and is retried after the delay", async () => {
    const k = makeTestKit();
    const d = await verified(k);
    k.escrow.failNextSend = "insufficient funds";
    await runPayouts(k.ctx);
    expect(payout(k, d.dealId)!.status).toBe("pending");
    await runPayouts(k.ctx);
    expect(k.escrow.sent).toHaveLength(0);
    k.clock.advance(121);
    await runPayouts(k.ctx);
    expect(k.escrow.sent).toHaveLength(1);
  });

  it("2: an operation that fails with 'Insufficient funds' moved nothing: back to pending, retried later", async () => {
    const k = makeTestKit();
    const d = await verified(k);
    k.escrow.failNextOperation = "Insufficient funds: 0 zatoshis spendable, 1010000 required (including fee)";
    await runPayouts(k.ctx); // send → opid
    await runPayouts(k.ctx); // opid → failed operation → pending again
    expect(payout(k, d.dealId)).toMatchObject({ status: "pending" });
    expect(k.escrow.sent).toHaveLength(0);
    await runPayouts(k.ctx);
    expect(k.escrow.sent).toHaveLength(0); // still inside the retry delay
    k.clock.advance(121);
    await runPayouts(k.ctx); await runPayouts(k.ctx);
    expect(k.escrow.sent).toHaveLength(1);
    expect(payout(k, d.dealId)).toMatchObject({ status: "sent", txid: k.escrow.sent[0]!.txid });
  });

  it("2: a row left in 'sending' by a crash is never resent; it fails after 10 minutes", async () => {
    const k = makeTestKit();
    const d = await verified(k);
    await runPayouts(k.ctx);
    k.escrow.sent.length = 0; // the wallet shows nothing
    run(k.ctx.db, "UPDATE deal_payouts SET status = 'sending', opid = NULL, txid = NULL WHERE deal_id = ?", d.dealId);
    await runPayouts(k.ctx);
    expect(payout(k, d.dealId)!.status).toBe("sending");
    k.clock.advance(601);
    await runPayouts(k.ctx);
    expect(payout(k, d.dealId)).toMatchObject({ status: "failed", error: expect.stringContaining("outcome unknown") });
    expect(k.escrow.sent).toHaveLength(0);
  });

  it("2: a 'sending' row whose tx is in the wallet is adopted", async () => {
    const k = makeTestKit();
    const d = await verified(k);
    await runPayouts(k.ctx);
    run(k.ctx.db, "UPDATE deal_payouts SET status = 'sending', opid = NULL, txid = NULL WHERE deal_id = ?", d.dealId);
    await runPayouts(k.ctx);
    expect(payout(k, d.dealId)).toMatchObject({ status: "sent", txid: k.escrow.sent[0]!.txid });
    expect(k.escrow.sent).toHaveLength(1);
  });

  it("3: an opid zecd forgot is looked up by memo, and failed only after 10 minutes", async () => {
    const k = makeTestKit();
    const d = await verified(k);
    const real = k.escrow.sentTxWithMemo.bind(k.escrow);
    let hidden = true;
    k.escrow.sentTxWithMemo = async (m) => (hidden ? null : real(m));
    k.escrow.operationResult = async () => ({ status: "failed", txid: null, error: "unknown operation" });
    await runPayouts(k.ctx);
    expect(k.escrow.sent).toHaveLength(1);
    expect(payout(k, d.dealId)!.status).toBe("sending");
    k.clock.advance(300);
    await runPayouts(k.ctx);
    expect(payout(k, d.dealId)!.status).toBe("sending");
    hidden = false; // the tx shows up
    await runPayouts(k.ctx);
    expect(payout(k, d.dealId)).toMatchObject({ status: "sent", txid: k.escrow.sent[0]!.txid });
    // and the other branch
    const k2 = makeTestKit();
    const d2 = await verified(k2);
    k2.escrow.sentTxWithMemo = async () => null;
    k2.escrow.operationResult = async () => ({ status: "failed", txid: null, error: "unknown operation" });
    await runPayouts(k2.ctx);
    k2.clock.advance(601);
    await runPayouts(k2.ctx);
    expect(payout(k2, d2.dealId)!.status).toBe("failed");
    expect(k2.escrow.sent).toHaveLength(1);
  });

  it("4: retry_payout only works on a failed payout", async () => {
    const k = makeTestKit();
    const d = await verified(k);
    expect(() => resolveDispute(k.ctx, d.dealId, "retry_payout")).toThrow(expect.objectContaining({ code: "conflict" }));
    expect(() => resolveDispute(k.ctx, 999, "retry_payout")).toThrow(expect.objectContaining({ code: "not_found" }));
  });
});

describe("demo guards (fix 5)", () => {
  it("5: simulate is not_found with a real wallet or outside demo mode, for both steps", async () => {
    const k = makeTestKit();
    const d = await funded(k);
    Object.defineProperty(k.escrow, "simulated", { value: false });
    await expect(simulateDeal(k.ctx, d.sellerToken, "transfer")).rejects.toMatchObject({ code: "not_found" });
    await expect(simulateDeal(k.ctx, d.buyerToken, "payment")).rejects.toMatchObject({ code: "not_found" });
    const off = makeTestKit({ DEMO_MODE: false });
    const d2 = await createDeal(off.ctx, { role: "buyer", tgUserId: BUYER, terms: svc(off) });
    await expect(simulateDeal(off.ctx, d2.buyerToken, "payment")).rejects.toMatchObject({ code: "not_found" });
  });

  it("5: payout rows from a simulated wallet are marked simulated", async () => {
    const k = makeTestKit();
    const d = await verified(k);
    await runPayouts(k.ctx);
    expect(one<{ simulated: number }>(k.ctx.db, "SELECT simulated FROM deal_payouts WHERE deal_id = ?", d.dealId)!.simulated).toBe(1);
  });
});

describe("pay window and late money (fix 7)", () => {
  it("7: full payment still in the mempool at pay_by is waited for, then funded", async () => {
    const k = makeTestKit();
    const d = await live(k);
    k.escrow.receive(dealById(k.ctx, d.dealId)!.addr_index, PRICE);
    await tick(k);
    k.clock.advance(H + 1);
    await tick(k);
    expect(st(k, d.dealId)).toBe("awaiting_payment");
    k.escrow.mine(1);
    await tick(k);
    expect(st(k, d.dealId)).toBe("awaiting_transfer");
    expect(payout(k, d.dealId)).toBeUndefined();
  });

  it("7: confirmed part + unmined rest: waits; if the rest never confirms, the confirmed part is refunded", async () => {
    const k = makeTestKit();
    const d = await live(k);
    const idx = dealById(k.ctx, d.dealId)!.addr_index;
    k.escrow.receive(idx, 2_000_000); k.escrow.mine(1);
    await tick(k);
    k.escrow.receive(idx, 3_000_000);
    k.clock.advance(H + 1);
    await tick(k);
    expect(st(k, d.dealId)).toBe("awaiting_payment");
    k.clock.advance(2 * H);
    await tick(k);
    expect(st(k, d.dealId)).toBe("refunding");
    expect(k.escrow.sent[0]!.outputs[0]!.zat).toBe(2_000_000 - 10_000);
    // the rest finally confirms: logged as late, not paid out again
    k.escrow.mine(1);
    await tick(k); await tick(k);
    expect(k.escrow.sent).toHaveLength(1);
    expect(all<{ type: string }>(k.ctx.db, "SELECT type FROM events WHERE deal_id = ?", d.dealId).map((e) => e.type)).toContain("late_payment");
    expect(listDealsAdmin(k.ctx).find((x) => x.id === d.dealId)!.lateZat).toBe("3000000");
  });

  it("7: nothing paid -> expired; money after the release row is logged and never sent again", async () => {
    const k = makeTestKit();
    const e = await live(k);
    k.clock.advance(H + 1);
    await tick(k);
    expect(st(k, e.dealId)).toBe("expired");
    const k2 = makeTestKit();
    const d = await verified(k2);
    await runPayouts(k2.ctx);
    k2.escrow.receive(dealById(k2.ctx, d.dealId)!.addr_index, 1_000_000); k2.escrow.mine(1);
    await tick(k2); await tick(k2);
    expect(k2.escrow.sent).toHaveLength(1);
    expect(listDealsAdmin(k2.ctx).find((x) => x.id === d.dealId)!.lateZat).toBe("1000000");
  });
});

describe("service deals and demo flow", () => {
  it("dispute from delivered then operator refund", async () => {
    const k = makeTestKit();
    const d = await createDeal(k.ctx, { role: "buyer", tgUserId: BUYER, terms: svc(k), address: await addr(k, 1) });
    await acceptDeal(k.ctx, d.sellerToken, { address: await addr(k, 2), tgUserId: SELLER });
    await simulateDeal(k.ctx, d.buyerToken, "payment");
    k.clock.advance(20); bumpSimulatedConfirmations(k.ctx, 5);
    await tick(k);
    const { markDelivered } = await import("../src/deals.ts");
    markDelivered(k.ctx, d.sellerToken);
    openDispute(k.ctx, d.buyerToken, "nothing came");
    resolveDispute(k.ctx, d.dealId, "refund");
    await runPayouts(k.ctx);
    expect(k.escrow.sent).toHaveLength(1);
    expect((await getDealDTO(k.ctx, d.buyerToken))!.payout!.kind).toBe("refund");
  });
});

describe("confirmations past the listsinceblock window", () => {
  it("a deposit keeps counting after listsinceblock stops returning it, so the payout leaves at 10", async () => {
    const k = makeTestKit();
    k.ctx.cfg.ESCROW_SPEND_CONFS = 10;
    // Like zecd with target_confirmations 3: a transaction comes back only until it has 3 confirmations.
    const list = k.escrow.listSinceBlock.bind(k.escrow);
    k.escrow.listSinceBlock = async (c, t) => {
      const r = await list(c, t);
      return { ...r, receipts: r.receipts.filter((x) => x.confirmations <= t) };
    };
    const d = await verified(k);
    k.escrow.mine(3); await tick(k);
    const conf = () => one<{ c: number }>(k.ctx.db, "SELECT confirmations AS c FROM receipts WHERE deal_id = ?", d.dealId)!.c;
    expect(conf()).toBe(4);
    expect(k.escrow.sent).toHaveLength(0);
    k.escrow.mine(5); await tick(k);
    expect(conf()).toBe(9);
    expect(k.escrow.sent).toHaveLength(0);
    k.escrow.mine(1); await tick(k);
    expect(conf()).toBe(10);
    expect(k.escrow.sent).toHaveLength(1);
    expect(payout(k, d.dealId)).toMatchObject({ kind: "release", txid: k.escrow.sent[0]!.txid });
  });
});

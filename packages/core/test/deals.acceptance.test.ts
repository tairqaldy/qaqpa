// Acceptance checks for Kepil deals (written by the herder; workers may add tests but not change these).
import { describe, expect, it } from "vitest";
import { makeTestKit, type TestKit } from "../src/testing.ts";
import { createDeal, acceptDeal, getDealDTO, settleDeals, verifyDeals, dealDeadlines, runPayouts, markDelivered, confirmReceived, simulateDeal, dealById } from "../src/deals.ts";
import { pollWallet, bumpSimulatedConfirmations } from "../src/receipts.ts";
import { all, one, run } from "../src/db.ts";
import type { DealTerms } from "../src/deals.ts";

const H = 3600;
const PRICE = 5_000_000; // 0.05 TAZ
const SELLER = "1001", BUYER = "2002";

function channel(k: TestKit, ownerId = SELLER) {
  k.tg.addChat({ id: "-100500", title: "Demo Channel", username: "demo_channel", members: 1240, ownerId, botIsAdmin: true });
}
async function addr(k: TestKit, i: number) { return k.watch.addressAt(9000 + i); } // any valid-looking testnet UA
function terms(k: TestKit, over: Partial<DealTerms> = {}): DealTerms {
  return { kind: "tg_channel", assetRef: "@demo_channel", what: "Channel @demo_channel with its username", priceZat: PRICE,
    deliverBy: k.clock.now() + 24 * H, acceptance: "bot_owner_check", lang: "ru", ...over };
}
async function tick(k: TestKit) {
  await pollWallet(k.ctx, "escrow"); await settleDeals(k.ctx); await verifyDeals(k.ctx); dealDeadlines(k.ctx); await runPayouts(k.ctx);
}
const outbox = (k: TestKit) => all<{ kind: string }>(k.ctx.db, "SELECT kind FROM outbox ORDER BY id").map((o) => o.kind);

async function liveChannelDeal(k: TestKit) {
  channel(k);
  const d = await createDeal(k.ctx, { role: "seller", tgUserId: SELLER, terms: terms(k), address: await addr(k, 1) });
  await acceptDeal(k.ctx, d.buyerToken, { address: await addr(k, 2), tgUserId: BUYER });
  return d;
}

describe("deals", () => {
  it("creates an offer with the fee and a pre-check snapshot", async () => {
    const k = makeTestKit();
    channel(k);
    const d = await createDeal(k.ctx, { role: "seller", tgUserId: SELLER, terms: terms(k), address: await addr(k, 1) });
    const seller = (await getDealDTO(k.ctx, d.sellerToken))!;
    expect(seller.status).toBe("offered");
    expect(seller.role).toBe("seller");
    expect(seller.fee.zat).toBe("50000");
    expect(seller.sellerGets.zat).toBe("4950000");
    expect(seller.asset).toMatchObject({ ref: "@demo_channel", title: "Demo Channel", members: 1240, ownerIsSeller: true, botIsAdmin: true });
    expect(seller.myAddress).toBe(await addr(k, 1));
    expect(seller.payTo).toBeNull();
  });

  it("refuses deals over the caps, bad addresses, and a channel the seller doesn't own", async () => {
    const k = makeTestKit();
    channel(k);
    await expect(createDeal(k.ctx, { role: "seller", tgUserId: SELLER, terms: terms(k, { priceZat: 200_000_000 }), address: await addr(k, 1) }))
      .rejects.toMatchObject({ code: "invalid" });
    await expect(createDeal(k.ctx, { role: "seller", tgUserId: SELLER, terms: terms(k), address: "t1notashieldedaddress" }))
      .rejects.toMatchObject({ code: "invalid" });
    await expect(createDeal(k.ctx, { role: "seller", tgUserId: "3003", terms: terms(k), address: await addr(k, 1) }))
      .rejects.toMatchObject({ code: "invalid" });
  });

  it("goes live when the other side accepts; only the buyer sees where to pay", async () => {
    const k = makeTestKit();
    const d = await liveChannelDeal(k);
    const buyer = (await getDealDTO(k.ctx, d.buyerToken))!;
    expect(buyer.status).toBe("awaiting_payment");
    expect(buyer.payTo).not.toBeNull();
    expect(buyer.payTo!.memo).toMatch(/^Kepil \d+$/);
    expect(buyer.payTo!.uri).toContain("amount=0.05");
    expect(buyer.myAddress).toBe(await addr(k, 2));
    expect(buyer.payBy).not.toBeNull();
    const seller = (await getDealDTO(k.ctx, d.sellerToken))!;
    expect(seller.payTo).toBeNull();
    expect(seller.myAddress).toBe(await addr(k, 1));
    expect(JSON.stringify(seller)).not.toContain(await addr(k, 2)); // the seller never sees the refund address
    expect(outbox(k)).toContain("deal_accepted");
  });

  it("channel sale: funded → owner moves → released to the seller minus 1%", async () => {
    const k = makeTestKit();
    const d = await liveChannelDeal(k);
    const deal = dealById(k.ctx, d.dealId)!;
    k.escrow.receive(deal.addr_index, PRICE, `Kepil ${d.dealId}`);
    await tick(k);
    expect((await getDealDTO(k.ctx, d.buyerToken))!.timeline.map((e) => e.type)).toContain("payment_seen");
    k.escrow.mine(1);
    await tick(k);
    expect((await getDealDTO(k.ctx, d.sellerToken))!.status).toBe("awaiting_transfer");
    expect(outbox(k)).toContain("deal_funded");
    await tick(k);
    expect(k.escrow.sent).toHaveLength(0); // nothing leaves before the owner changes

    k.tg.addChat({ id: "-100500", title: "Demo Channel", username: "demo_channel", members: 1240, ownerId: BUYER, botIsAdmin: true });
    await tick(k);
    expect(k.escrow.sent).toHaveLength(1);
    expect(k.escrow.sent[0]!.outputs).toEqual([{ address: await addr(k, 1), zat: 4_950_000, memo: expect.stringMatching(new RegExp(`^Kepil ${d.dealId} release #[0-9a-f]{6}$`)) }]);
    await tick(k);
    expect(k.escrow.sent).toHaveLength(1); // exactly one payout
    k.escrow.mine(1);
    await tick(k);
    const done = (await getDealDTO(k.ctx, d.sellerToken))!;
    expect(done.status).toBe("released");
    expect(done.payout).toMatchObject({ kind: "release", status: "confirmed", zec: "0.0495" });
    expect(done.payout!.txid).toBe(k.escrow.sent[0]!.txid);
    expect(done.timeline.map((e) => e.type)).toEqual(expect.arrayContaining(["funded", "owner_checked", "release_sent", "released"]));
    expect(outbox(k)).toContain("deal_released");
  });

  it("returns an overpayment to the buyer together with the release, less the 5,000 zat its output costs (MONEY-7)", async () => {
    const k = makeTestKit();
    const d = await liveChannelDeal(k);
    k.escrow.receive(dealById(k.ctx, d.dealId)!.addr_index, PRICE + 1_000_000); k.escrow.mine(1);
    await tick(k);
    k.tg.addChat({ id: "-100500", title: "Demo Channel", username: "demo_channel", ownerId: BUYER });
    await tick(k);
    expect(k.escrow.sent[0]!.outputs).toEqual(expect.arrayContaining([
      { address: await addr(k, 1), zat: 4_950_000, memo: expect.stringMatching(new RegExp(`^Kepil ${d.dealId} release #[0-9a-f]{6}$`)) },
      { address: await addr(k, 2), zat: 995_000, memo: expect.stringMatching(new RegExp(`^Kepil ${d.dealId} surplus #[0-9a-f]{6}$`)) },
    ]));
  });

  it("MONEY-7: a surplus no bigger than one output's fee stays as fee: one output, no dust note", async () => {
    for (const extra of [1, 5_000]) {
      const k = makeTestKit();
      const d = await liveChannelDeal(k);
      k.escrow.receive(dealById(k.ctx, d.dealId)!.addr_index, PRICE + extra); k.escrow.mine(1);
      await tick(k);
      k.tg.addChat({ id: "-100500", title: "Demo Channel", username: "demo_channel", ownerId: BUYER });
      await tick(k);
      expect(k.escrow.sent[0]!.outputs, String(extra)).toEqual([
        { address: await addr(k, 1), zat: 4_950_000, memo: expect.stringMatching(new RegExp(`^Kepil ${d.dealId} release #[0-9a-f]{6}$`)) },
      ]);
    }
  });

  it("refunds the buyer when deliver_by passes, minus the network fee", async () => {
    const k = makeTestKit();
    const d = await liveChannelDeal(k);
    k.escrow.receive(dealById(k.ctx, d.dealId)!.addr_index, PRICE); k.escrow.mine(1);
    await tick(k);
    k.clock.advance(25 * H);
    await tick(k);
    expect(k.escrow.sent[0]!.outputs).toEqual([{ address: await addr(k, 2), zat: PRICE - 10_000, memo: expect.stringMatching(new RegExp(`^Kepil ${d.dealId} refund #[0-9a-f]{6}$`)) }]);
    k.escrow.mine(1);
    await tick(k);
    expect((await getDealDTO(k.ctx, d.buyerToken))!.status).toBe("refunded");
    expect(outbox(k)).toContain("deal_refunded");
  });

  it("expires an unpaid deal after the pay window", async () => {
    const k = makeTestKit();
    const d = await liveChannelDeal(k);
    k.clock.advance(k.ctx.cfg.ESCROW_PAY_WINDOW_SEC + 10);
    await tick(k);
    expect((await getDealDTO(k.ctx, d.buyerToken))!.status).toBe("expired");
  });

  it("service deal: delivered, then accepted by silence, then released", async () => {
    const k = makeTestKit({ ESCROW_ACCEPT_WINDOW_SEC: 120 });
    const d = await createDeal(k.ctx, { role: "buyer", tgUserId: BUYER, address: await addr(k, 2),
      terms: terms(k, { kind: "service", assetRef: null, what: "Logo design, 3 options", acceptance: "buyer_confirms" }) });
    await acceptDeal(k.ctx, d.sellerToken, { address: await addr(k, 1), tgUserId: SELLER });
    k.escrow.receive(dealById(k.ctx, d.dealId)!.addr_index, PRICE); k.escrow.mine(1);
    await tick(k);
    expect((await getDealDTO(k.ctx, d.sellerToken))!.status).toBe("in_progress");
    expect(() => markDelivered(k.ctx, d.buyerToken)).toThrow(); // only the seller delivers
    markDelivered(k.ctx, d.sellerToken, "sent the files");
    expect((await getDealDTO(k.ctx, d.buyerToken))!.acceptBy).not.toBeNull();
    k.clock.advance(121);
    await tick(k);
    expect(k.escrow.sent).toHaveLength(1);
    expect((await getDealDTO(k.ctx, d.buyerToken))!.timeline.map((e) => e.type)).toContain("auto_accepted");
  });

  it("service deal: the buyer confirms receipt", async () => {
    const k = makeTestKit();
    const d = await createDeal(k.ctx, { role: "buyer", tgUserId: BUYER, address: await addr(k, 2),
      terms: terms(k, { kind: "service", assetRef: null, what: "Logo", acceptance: "buyer_confirms" }) });
    await acceptDeal(k.ctx, d.sellerToken, { address: await addr(k, 1), tgUserId: SELLER });
    k.escrow.receive(dealById(k.ctx, d.dealId)!.addr_index, PRICE); k.escrow.mine(1);
    await tick(k);
    markDelivered(k.ctx, d.sellerToken);
    expect(() => confirmReceived(k.ctx, d.sellerToken)).toThrow(); // only the buyer confirms
    confirmReceived(k.ctx, d.buyerToken);
    await tick(k);
    expect(k.escrow.sent).toHaveLength(1);
  });

  it("waits when the escrow wallet can't cover the payout", async () => {
    const k = makeTestKit();
    const d = await liveChannelDeal(k);
    k.escrow.receive(dealById(k.ctx, d.dealId)!.addr_index, PRICE); k.escrow.mine(1);
    await tick(k);
    k.escrow.balanceZat = 0;
    k.tg.addChat({ id: "-100500", title: "Demo Channel", username: "demo_channel", ownerId: BUYER });
    await tick(k);
    expect(k.escrow.sent).toHaveLength(0);
    k.escrow.balanceZat = PRICE;
    await tick(k);
    expect(k.escrow.sent).toHaveLength(1);
  });

  it("after a crash between the payout row and the send, never pays twice", async () => {
    const k = makeTestKit();
    const d = await liveChannelDeal(k);
    k.escrow.receive(dealById(k.ctx, d.dealId)!.addr_index, PRICE); k.escrow.mine(1);
    await tick(k);
    k.tg.addChat({ id: "-100500", title: "Demo Channel", username: "demo_channel", ownerId: BUYER });
    await tick(k);
    expect(k.escrow.sent).toHaveLength(1);
    // simulate the crash: the row lost its opid/txid, but the transaction went out
    run(k.ctx.db, "UPDATE deal_payouts SET opid = NULL, txid = NULL, status = 'pending' WHERE deal_id = ?", d.dealId);
    await tick(k);
    expect(k.escrow.sent).toHaveLength(1);
    expect(one<{ txid: string }>(k.ctx.db, "SELECT txid FROM deal_payouts WHERE deal_id = ?", d.dealId)!.txid).toBe(k.escrow.sent[0]!.txid);
  });

  it("DEMO_MODE simulates the payment and the transfer", async () => {
    const k = makeTestKit();
    const d = await liveChannelDeal(k);
    await simulateDeal(k.ctx, d.buyerToken, "payment");
    k.clock.advance(6); bumpSimulatedConfirmations(k.ctx, 5);
    await tick(k);
    expect((await getDealDTO(k.ctx, d.buyerToken))!.status).toBe("awaiting_transfer");
    await simulateDeal(k.ctx, d.buyerToken, "transfer");
    await tick(k);
    expect(k.escrow.sent).toHaveLength(1);
  });
});

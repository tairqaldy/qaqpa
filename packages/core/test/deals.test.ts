import { describe, expect, it } from "vitest";
import { makeTestKit } from "../src/testing.ts";
import { createDeal, acceptDeal, declineDeal, dealById, settleDeals, dealDeadlines, runPayouts, simulateDeal, getDealDTO, openDispute, resolveDispute } from "../src/deals.ts";
import { pollWallet } from "../src/receipts.ts";
import { one } from "../src/db.ts";
import type { DealTerms } from "../src/deals.ts";

const H = 3600, PRICE = 5_000_000;
const terms = (k: ReturnType<typeof makeTestKit>, over: Partial<DealTerms> = {}): DealTerms =>
  ({ kind: "service", assetRef: null, what: "Logo", priceZat: PRICE, deliverBy: k.clock.now() + 24 * H, acceptance: "buyer_confirms", lang: "en", ...over });

async function live(k: ReturnType<typeof makeTestKit>) {
  const d = await createDeal(k.ctx, { role: "buyer", tgUserId: "2002", terms: terms(k), address: await k.watch.addressAt(1) });
  await acceptDeal(k.ctx, d.sellerToken, { address: await k.watch.addressAt(2), tgUserId: "1001" });
  return d;
}

describe("deals extra", () => {
  it("refuses a second accept, a stolen side, and an expired offer", async () => {
    const k = makeTestKit();
    const d = await createDeal(k.ctx, { role: "buyer", tgUserId: "2002", terms: terms(k), address: await k.watch.addressAt(1) });
    await expect(acceptDeal(k.ctx, d.buyerToken, { address: await k.watch.addressAt(3), tgUserId: "9" })).rejects.toMatchObject({ code: "conflict" });
    await expect(acceptDeal(k.ctx, d.sellerToken, { address: await k.watch.addressAt(3), tgUserId: "2002" })).rejects.toMatchObject({ code: "conflict" });
    k.clock.advance(25 * H);
    await expect(acceptDeal(k.ctx, d.sellerToken, { address: await k.watch.addressAt(3), tgUserId: "1001" })).rejects.toMatchObject({ code: "conflict" });
    dealDeadlines(k.ctx);
    expect(dealById(k.ctx, d.dealId)!.status).toBe("cancelled");
  });

  it("enforces the open cap and declines", async () => {
    const k = makeTestKit({ ESCROW_MAX_OPEN_ZAT: 7_000_000 });
    const a = await createDeal(k.ctx, { role: "buyer", tgUserId: "2002", terms: terms(k) });
    await expect(createDeal(k.ctx, { role: "buyer", tgUserId: "2002", terms: terms(k) })).rejects.toMatchObject({ code: "invalid" });
    declineDeal(k.ctx, a.sellerToken);
    expect(() => declineDeal(k.ctx, a.sellerToken)).toThrow();
    await createDeal(k.ctx, { role: "buyer", tgUserId: "2002", terms: terms(k) });
  });

  it("refunds late money on an expired deal and pays once", async () => {
    const k = makeTestKit();
    const d = await live(k);
    k.clock.advance(k.ctx.cfg.ESCROW_PAY_WINDOW_SEC + 1);
    dealDeadlines(k.ctx);
    expect(dealById(k.ctx, d.dealId)!.status).toBe("expired");
    k.escrow.receive(dealById(k.ctx, d.dealId)!.addr_index, PRICE); k.escrow.mine(1);
    for (let i = 0; i < 3; i++) { await pollWallet(k.ctx, "escrow"); await settleDeals(k.ctx); await runPayouts(k.ctx); }
    expect(k.escrow.sent).toHaveLength(1);
    expect(k.escrow.sent[0]!.outputs[0]!.zat).toBe(PRICE - 10_000);
  });

  it("dispute then operator refund; simulate is off outside demo", async () => {
    const k = makeTestKit();
    const d = await live(k);
    await simulateDeal(k.ctx, d.buyerToken, "payment");
    k.clock.advance(20);
    const { bumpSimulatedConfirmations } = await import("../src/receipts.ts");
    bumpSimulatedConfirmations(k.ctx, 5);
    await settleDeals(k.ctx);
    openDispute(k.ctx, d.buyerToken, "nothing came");
    resolveDispute(k.ctx, d.dealId, "refund");
    await runPayouts(k.ctx);
    expect(k.escrow.sent).toHaveLength(1);
    expect((await getDealDTO(k.ctx, d.buyerToken))!.payout!.kind).toBe("refund");
    const off = makeTestKit({ DEMO_MODE: false });
    const d2 = await createDeal(off.ctx, { role: "buyer", tgUserId: "2002", terms: terms(off) });
    await expect(simulateDeal(off.ctx, d2.buyerToken, "payment")).rejects.toMatchObject({ code: "not_found" });
    expect(one(k.ctx.db, "SELECT 1 AS x FROM deal_payouts WHERE deal_id = ?", d.dealId)).toBeTruthy();
  });
});

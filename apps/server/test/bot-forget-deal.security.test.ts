// PRIV-6, bot side: /forget also deletes this account's side of a finished Kepil deal, so nobody has to ask for it in a
// public GitHub issue. The deal number is in the button; the side's token never leaves the server.
import { describe, expect, it } from "vitest";
import { makeTestKit, type TestKit } from "@qaqpa/core/testing";
import { claimInvite, createDeal, dealById, declineDeal, type DealTerms } from "@qaqpa/core/deals";
import { handleForget, handleForgetCallback } from "../src/bot/handlers.ts";

const SELLER = { userId: "1001", chatId: "1001", langCode: "en" };
const BUYER = { userId: "2002", chatId: "2002", langCode: "en" };
const OTHER = { userId: "3003", chatId: "3003", langCode: "en" };
const terms = (k: TestKit): DealTerms => ({ kind: "service", assetRef: null, what: "Logo design", priceZat: 5_000_000, deliverBy: k.clock.now() + 24 * 3600, acceptance: "buyer_confirms", lang: "en" });
const lastText = (k: TestKit, chat: string) => k.tg.sentTo(chat).at(-1) ?? "";
const buttonsTo = (k: TestKit, chat: string) => {
  const c = k.tg.calls.filter((x) => x.op === "send" && x.chatId === chat).at(-1);
  return c && c.op === "send" ? (c.buttons ?? []).flat().map((b) => b.data) : [];
};

async function boundDeal(k: TestKit) {
  const d = await createDeal(k.ctx, { role: "seller", tgUserId: SELLER.userId, terms: terms(k), address: await k.watch.addressAt(9001) });
  claimInvite(k.ctx, d.inviteCode, BUYER.userId);
  return d;
}

describe("PRIV-6: /forget lists this account's finished deals and deletes its side", () => {
  it("lists only finished deals of this account; deletes its own side only; another account gets 'not found'", async () => {
    const k = makeTestKit({ DEMO_MODE: false });
    const open = await boundDeal(k);                               // still offered: not listed
    const d = await boundDeal(k);
    declineDeal(k.ctx, d.buyerToken, { tgUserId: BUYER.userId });   // cancelled: final, no payout
    expect(dealById(k.ctx, d.dealId)!.status).toBe("cancelled");

    await handleForget(k.ctx, OTHER);
    expect(lastText(k, OTHER.chatId)).toContain("no pass or finished Kepil deal");

    await handleForget(k.ctx, SELLER);
    expect(lastText(k, SELLER.chatId)).toContain("finished Kepil deal: pick a deal");
    expect(buttonsTo(k, SELLER.chatId)).toEqual([`f:dask:${d.dealId}`]);

    await handleForgetCallback(k.ctx, { ...OTHER, data: `f:dyes:${d.dealId}` });
    expect(lastText(k, OTHER.chatId)).toContain("not found");
    expect(dealById(k.ctx, d.dealId)!.seller_tg_id).toBe(SELLER.userId);

    await handleForgetCallback(k.ctx, { ...SELLER, data: `f:dask:${d.dealId}` });
    expect(lastText(k, SELLER.chatId)).toContain(`Delete your data on Kepil deal no. ${d.dealId}?`);
    expect(buttonsTo(k, SELLER.chatId)).toEqual([`f:dyes:${d.dealId}`]);
    await handleForgetCallback(k.ctx, { ...SELLER, data: `f:dyes:${d.dealId}` });
    expect(lastText(k, SELLER.chatId)).toContain(`your data on Kepil deal no. ${d.dealId} is deleted`);
    expect(dealById(k.ctx, d.dealId)).toMatchObject({ seller_tg_id: null, seller_payout_ua: null, buyer_tg_id: BUYER.userId });
    expect(dealById(k.ctx, d.dealId)!.seller_token).toMatch(/^forgotten:/);

    // the buyer deletes its own side the same way; then neither side lists it
    await handleForget(k.ctx, BUYER);
    expect(buttonsTo(k, BUYER.chatId)).toEqual([`f:dask:${d.dealId}`]);
    await handleForgetCallback(k.ctx, { ...BUYER, data: `f:dyes:${d.dealId}` });
    expect(dealById(k.ctx, d.dealId)!.buyer_tg_id).toBeNull();
    await handleForget(k.ctx, SELLER);
    expect(lastText(k, SELLER.chatId)).toContain("no pass or finished Kepil deal");

    // a deal that is not over: a stale or crafted button gets the plain reason, nothing changes
    await handleForgetCallback(k.ctx, { ...SELLER, data: `f:dyes:${open.dealId}` });
    expect(lastText(k, SELLER.chatId)).toContain(`Kepil deal no. ${open.dealId} is not over yet`);
    expect(dealById(k.ctx, open.dealId)!.seller_tg_id).toBe(SELLER.userId);
  });
});

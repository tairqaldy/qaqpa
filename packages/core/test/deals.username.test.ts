// Sales of a personal @username (tg_username, F-DEAL-16): the proof before, the buyer's message after, and who gets the
// money when nobody writes. The buyer must never end up with both the name and the refund.
import { describe, expect, it } from "vitest";
import { makeTestKit, type TestKit } from "../src/testing.ts";
import {
  acceptDeal, confirmUsername, createDeal, dealById, dealDeadlines, getDealDTO, resolveDispute, runPayouts, settleDeals, simulateDeal, USERNAME_MOVED,
  USERNAME_NOT_YOURS, verifyDeals, type DealTerms,
} from "../src/deals.ts";
import { draftDealTerms } from "../src/terms.ts";
import { createFakeOverpay } from "../src/overpay.ts";
import { pollWallet } from "../src/receipts.ts";
import { all, one } from "../src/db.ts";

const H = 3600, PRICE = 5_000_000, SELLER = "1001", BUYER = "2002", NAME = "good_name";
const addr = (k: TestKit, i: number) => k.watch.addressAt(9000 + i);
const terms = (k: TestKit, o: Partial<DealTerms> = {}): DealTerms => ({
  kind: "tg_username", assetRef: `@${NAME}`, what: "The username @good_name", priceZat: PRICE, deliverBy: k.clock.now() + 24 * H, acceptance: "bot_username_check", lang: "en", ...o,
});
/** What getChat answers for an account now. */
const account = (k: TestKit, id: string, username: string | null) => k.tg.addChat({ id, title: "", username, ownerId: null, botIsAdmin: false, type: "private" });
const st = (k: TestKit, id: number) => dealById(k.ctx, id)!.status;
const note = (k: TestKit, id: number) => JSON.parse(dealById(k.ctx, id)!.dispute_json ?? "{}").system as string | undefined;
const payout = (k: TestKit, id: number) => one<{ kind: string; status: string }>(k.ctx.db, "SELECT kind, status FROM deal_payouts WHERE deal_id = ?", id);
async function tick(k: TestKit) { await pollWallet(k.ctx, "escrow"); await settleDeals(k.ctx); await verifyDeals(k.ctx); dealDeadlines(k.ctx); await runPayouts(k.ctx); }

async function funded(k: TestKit) {
  account(k, SELLER, NAME); account(k, BUYER, "someone");
  const d = await createDeal(k.ctx, { role: "seller", tgUserId: SELLER, tgUsername: NAME, terms: terms(k), address: await addr(k, 1) });
  await acceptDeal(k.ctx, d.buyerToken, { address: await addr(k, 2), tgUserId: BUYER });
  k.escrow.receive(dealById(k.ctx, d.dealId)!.addr_index, PRICE);
  k.escrow.mine(k.ctx.cfg.FUND_NOTIFY_CONFS);
  await tick(k);
  expect(st(k, d.dealId)).toBe("awaiting_transfer");
  return d.dealId;
}

describe("the seller proves the username before the deal", () => {
  it("a seller who creates the deal must carry the name; letter case does not matter", async () => {
    const k = makeTestKit();
    const make = (tgUsername?: string | null) => createDeal(k.ctx, { role: "seller", tgUserId: SELLER, tgUsername, terms: terms(k) });
    for (const u of [undefined, null, "", "other_name", "good_name2"]) await expect(make(u), String(u)).rejects.toMatchObject({ code: "invalid", message: USERNAME_NOT_YOURS });
    expect(all(k.ctx.db, "SELECT id FROM deals")).toHaveLength(0);
    expect((await make("Good_Name")).dealId).toBe(1);
  });

  it("a seller who accepts a buyer's offer must carry it too, and only through Telegram", async () => {
    const k = makeTestKit({ DEMO_MODE: true });
    const d = await createDeal(k.ctx, { role: "buyer", tgUserId: BUYER, terms: terms(k), address: await addr(k, 1) });
    const address = await addr(k, 2);
    await expect(acceptDeal(k.ctx, d.sellerToken, { address, tgUserId: SELLER, tgUsername: "other_name" })).rejects.toMatchObject({ message: USERNAME_NOT_YOURS });
    await expect(acceptDeal(k.ctx, d.sellerToken, { address, tgUsername: NAME })).rejects.toMatchObject({ code: expect.stringMatching(/invalid|unauthorized/) });
    expect(st(k, d.dealId)).toBe("offered");
    await acceptDeal(k.ctx, d.sellerToken, { address, tgUserId: SELLER, tgUsername: NAME });
    expect(st(k, d.dealId)).toBe("awaiting_payment");
  });

  it("the buyer cannot accept once the seller has let the name go", async () => {
    const k = makeTestKit();
    const d = await createDeal(k.ctx, { role: "seller", tgUserId: SELLER, tgUsername: NAME, terms: terms(k), address: await addr(k, 1) });
    account(k, SELLER, null);
    await expect(acceptDeal(k.ctx, d.buyerToken, { address: await addr(k, 2), tgUserId: BUYER })).rejects.toMatchObject({ code: "conflict", message: USERNAME_MOVED });
    account(k, SELLER, NAME);
    await acceptDeal(k.ctx, d.buyerToken, { address: await addr(k, 2), tgUserId: BUYER });
    expect(st(k, d.dealId)).toBe("awaiting_payment");
  });

  it("refuses a bad name, a wrong check and a deal with no Telegram account", async () => {
    const k = makeTestKit();
    const make = (o: Partial<DealTerms>, tgUserId: string | null = SELLER) => createDeal(k.ctx, { role: "seller", tgUserId, tgUsername: NAME, terms: terms(k, o) });
    await expect(make({ assetRef: "good_name" })).rejects.toMatchObject({ code: "invalid" });
    await expect(make({ assetRef: null })).rejects.toMatchObject({ code: "invalid" });
    await expect(make({ acceptance: "buyer_confirms" })).rejects.toMatchObject({ code: "invalid" });
    await expect(make({}, null)).rejects.toMatchObject({ code: "invalid" });
  });
});

describe("the buyer's own message confirms the sale", () => {
  it("only the buyer's account, only with that name, only once; then Kepil pays the seller", async () => {
    const k = makeTestKit();
    const id = await funded(k);
    expect(confirmUsername(k.ctx, { tgUserId: BUYER, username: "someone" })).toEqual([]);
    expect(confirmUsername(k.ctx, { tgUserId: BUYER })).toEqual([]);
    expect(confirmUsername(k.ctx, { tgUserId: SELLER, username: NAME })).toEqual([]); // the seller still has it
    expect(confirmUsername(k.ctx, { tgUserId: "3003", username: NAME })).toEqual([]); // a third account took it
    expect(st(k, id)).toBe("awaiting_transfer");

    expect(confirmUsername(k.ctx, { tgUserId: BUYER, username: "GOOD_name" })).toEqual([{ dealId: id, ref: `@${NAME}` }]);
    expect(confirmUsername(k.ctx, { tgUserId: BUYER, username: NAME })).toEqual([]);
    expect(st(k, id)).toBe("verified");
    expect(one<{ n: number }>(k.ctx.db, "SELECT COUNT(*) AS n FROM outbox WHERE payload LIKE '%deal_owner_confirmed%' OR kind = 'deal_owner_confirmed'")!.n).toBe(1);

    k.escrow.mine(k.ctx.cfg.ESCROW_SPEND_CONFS);
    await tick(k); k.escrow.mine(1); await tick(k);
    expect(st(k, id)).toBe("released");
    expect(payout(k, id)).toMatchObject({ kind: "release" });
  });

  it("does nothing before the money is held", async () => {
    const k = makeTestKit();
    const d = await createDeal(k.ctx, { role: "seller", tgUserId: SELLER, tgUsername: NAME, terms: terms(k), address: await addr(k, 1) });
    await acceptDeal(k.ctx, d.buyerToken, { address: await addr(k, 2), tgUserId: BUYER });
    expect(confirmUsername(k.ctx, { tgUserId: BUYER, username: NAME })).toEqual([]);
    expect(st(k, d.dealId)).toBe("awaiting_payment");
  });
});

describe("the deadline of a username sale", () => {
  it("the seller still has the name: refund", async () => {
    const k = makeTestKit();
    const id = await funded(k);
    k.clock.advance(25 * H);
    await tick(k);
    expect(payout(k, id)).toMatchObject({ kind: "refund" });
    expect(["refunding", "refunded"]).toContain(st(k, id));
  });

  it("the buyer took the name and said nothing: the seller is paid, not the buyer", async () => {
    const k = makeTestKit();
    const id = await funded(k);
    account(k, SELLER, null); account(k, BUYER, NAME);
    k.clock.advance(25 * H);
    await tick(k);
    expect(payout(k, id)).toMatchObject({ kind: "release" });
  });

  it("someone else took it, or Telegram does not say: a dispute, no money moves", async () => {
    for (const set of [
      (k: TestKit) => { account(k, SELLER, null); account(k, BUYER, null); },
      (k: TestKit) => { account(k, SELLER, null); k.tg.chats.delete(BUYER); },
      (k: TestKit) => { k.tg.chats.delete(BUYER); },   // the seller reads as holder, the buyer cannot be read
      (k: TestKit) => { k.tg.getChatInfo = async () => { throw new Error("network"); }; },
    ]) {
      const k = makeTestKit();
      const id = await funded(k);
      set(k);
      k.clock.advance(25 * H);
      await tick(k);
      expect(st(k, id)).toBe("disputed");
      expect(note(k, id)).toBe("username holder unclear at the deadline");
      expect(payout(k, id)).toBeUndefined();
    }
  });

  it("dealDeadlines alone never refunds it", async () => {
    const k = makeTestKit();
    const id = await funded(k);
    k.clock.advance(25 * H);
    dealDeadlines(k.ctx);
    expect(st(k, id)).toBe("awaiting_transfer");
  });

  it("the name moves between the refund decision and the send: the refund stops, the operator decides", async () => {
    const k = makeTestKit();
    const id = await funded(k);
    k.clock.advance(25 * H);
    await verifyDeals(k.ctx);
    expect(st(k, id)).toBe("refunding");
    account(k, SELLER, null); account(k, BUYER, NAME);
    await runPayouts(k.ctx);
    expect(st(k, id)).toBe("disputed");
    expect(note(k, id)).toBe("username not with the seller before the refund");
    expect(payout(k, id)).toBeUndefined();
    resolveDispute(k.ctx, id, "release");
    expect(st(k, id)).toBe("verified");
  });
});

describe("terms and demo", () => {
  it("the AI card takes tg_username with the typed name, and asks for a missing one", async () => {
    const k = makeTestKit();
    const answer = (o: object) => JSON.stringify({ kind: "tg_username", asset_ref: `@${NAME}`, what: "Username @good_name", price_zec: "0.05", deliver_by: "2026-12-20T20:00:00+05:00", acceptance: "x", missing: [], ...o });
    k.ai.answers.push(answer({}));
    expect(await draftDealTerms(k.ctx, { text: "selling my username @good_name for 0.05 ZEC by tomorrow 20:00", role: "seller", lang: "en" }))
      .toMatchObject({ kind: "tg_username", assetRef: `@${NAME}`, acceptance: "bot_username_check", missing: [] });
    k.ai.answers.push(answer({ asset_ref: "@invented" }));
    expect((await draftDealTerms(k.ctx, { text: "selling my username for 0.05 ZEC by tomorrow 20:00", role: "seller", lang: "en" })).missing).toEqual(["Which username (@name)?"]);
  });

  it("the demo AI tells a username from a channel that comes with its username", async () => {
    const k = makeTestKit();
    k.ctx.ai = createFakeOverpay();
    const kind = async (text: string, lang: "en" | "ru") => (await draftDealTerms(k.ctx, { text, role: "seller", lang })).kind;
    expect(await kind("selling my username @good_name for 0.05 ZEC, tomorrow 20:00", "en")).toBe("tg_username");
    expect(await kind("продаю юзернейм @good_name за 0.05 ZEC, завтра до 20:00", "ru")).toBe("tg_username");
    expect(await kind("selling channel @good_name with its username for 0.05 ZEC, tomorrow 20:00", "en")).toBe("tg_channel");
    expect(await kind("продаю @good_name за 0.05 ZEC, завтра до 20:00", "ru")).toBe("tg_channel");
  });

  it("the demo step confirms the sale, labelled simulated", async () => {
    const k = makeTestKit({ DEMO_MODE: true });
    const id = await funded(k);
    const token = dealById(k.ctx, id)!.buyer_token;
    await simulateDeal(k.ctx, token, "transfer");
    const dto = (await getDealDTO(k.ctx, token))!;
    expect(dto).toMatchObject({ status: "verified", terms: { kind: "tg_username", assetRef: `@${NAME}`, acceptance: "bot_username_check" } });
    expect(dto.timeline.at(-1)).toMatchObject({ type: "owner_checked", note: "simulated" });
  });
});

// A personal @username sold from start to finish in the bot, by two accounts (F-DEAL-16).
import { beforeEach, describe, expect, it } from "vitest";
import { makeTestKit, type TestKit } from "@qaqpa/core/testing";
import { one } from "@qaqpa/core/db";
import { pollWallet } from "@qaqpa/core/receipts";
import { runPayouts, settleDeals, verifyDeals } from "@qaqpa/core/deals";
import { handleConvCallback, handleDealCallback, handleDealCommand, handleStart, handleText } from "../src/bot/handlers.ts";
import { deliverOutbox } from "../src/bot/notifier.ts";
import { openDemoDeal, seedDemo } from "../src/demo.ts";

const T0 = 1797674400;
const SELLER = { userId: "1001", chatId: "1001", langCode: "en", username: "good_name" };
const BUYER = { userId: "2002", chatId: "2002", langCode: "en", username: "someone" };
interface Row { id: number; status: string; addr_index: number; invite_code: string; buyer_token: string; seller_token: string }

let k: TestKit;
beforeEach(() => { k = makeTestKit({ DEFAULT_LANG: "en" }); });
const deal = () => one<Row>(k.ctx.db, "SELECT * FROM deals ORDER BY id DESC LIMIT 1")!;
const sends = (chatId: string) => k.tg.calls.flatMap((c) => (c.op === "send" && c.chatId === chatId ? [c] : []));
const last = (chatId: string) => sends(chatId).at(-1)!;
const data = (chatId: string, prefix: string) => sends(chatId).flatMap((c) => c.buttons?.flat() ?? []).map((b) => b.data).filter((d) => d?.startsWith(prefix)).at(-1)!;

async function toCard(seller: typeof SELLER) {
  await handleDealCommand(k.ctx, seller);
  await handleConvCallback(k.ctx, { ...seller, data: "n:role:seller" });
  k.ai.answers.push(JSON.stringify({ kind: "tg_username", asset_ref: "@good_name", what: "Username @good_name", price_zec: "0.05", deliver_by: new Date((T0 + 86400) * 1000).toISOString(), acceptance: "bot_username_check", missing: [] }));
  await handleText(k.ctx, { ...seller, text: "selling my username @good_name for 0.05 ZEC by tomorrow" });
}

async function toFunded() {
  await toCard(SELLER);
  await handleConvCallback(k.ctx, { ...SELLER, data: data("1001", "n:ok:") });
  await handleText(k.ctx, { ...SELLER, text: await k.escrow.addressAt(9001) });
  await handleStart(k.ctx, { ...BUYER, param: `d_${deal().invite_code}` });
  const offer = last("2002").text;
  await handleDealCallback(k.ctx, { ...BUYER, data: data("2002", "d:acc:") });
  await handleText(k.ctx, { ...BUYER, text: await k.escrow.addressAt(9002) });
  k.escrow.receive(deal().addr_index, 5_000_000);
  k.escrow.mine(k.ctx.cfg.FUND_NOTIFY_CONFS);
  await pollWallet(k.ctx, "escrow"); await settleDeals(k.ctx); await deliverOutbox(k.ctx);
  expect(deal().status).toBe("awaiting_transfer");
  return offer;
}

describe("a username sale in the bot", () => {
  it("runs from /deal to the payout; both sides are warned about the gap", async () => {
    await toCard(SELLER);
    expect(last("1001").text).toContain("the bot checks the username");
    expect(last("1001").text).toContain("anyone can take the name");
    k = makeTestKit({ DEFAULT_LANG: "en" });
    const offer = await toFunded();
    expect(offer).toContain("anyone can take the name");
    expect(offer).toContain("public channel");
    expect(last("1001").text).toContain("How to hand over @good_name");
    expect(last("2002").text).toContain("message this bot from the same account");

    // Tapped too early: the name is not there yet.
    const check = data("2002", "d:usr:");
    await handleDealCallback(k.ctx, { ...BUYER, data: check });
    expect(last("2002").text).toContain("does not have @good_name yet");
    expect(deal().status).toBe("awaiting_transfer");

    await handleDealCallback(k.ctx, { ...BUYER, username: "good_name", data: check });
    expect(last("2002").text).toContain("I can see @good_name on your account");
    expect(deal().status).toBe("verified");
    await deliverOutbox(k.ctx);
    expect(last("1001").text).toContain("the buyer has the username @good_name now");

    k.escrow.mine(k.ctx.cfg.ESCROW_SPEND_CONFS);
    for (let n = 0; n < 2; n++) { await pollWallet(k.ctx, "escrow"); await settleDeals(k.ctx); await verifyDeals(k.ctx); await runPayouts(k.ctx); k.escrow.mine(1); }
    await runPayouts(k.ctx);
    expect(deal().status).toBe("released");
  });

  it("any message from the buyer with the name set is enough, with no help text after it", async () => {
    await toFunded();
    await handleText(k.ctx, { ...BUYER, text: "hi" });
    expect(deal().status).toBe("awaiting_transfer");
    const before = sends("2002").length;
    await handleText(k.ctx, { ...BUYER, username: "good_name", text: "done" });
    expect(deal().status).toBe("verified");
    expect(sends("2002").slice(before).map((s) => s.text)).toEqual([expect.stringContaining("I can see @good_name")]);
  });

  it("the check button works for the buyer only, and is stale once the deal moved on", async () => {
    await toFunded();
    const check = data("2002", "d:usr:");
    await handleDealCallback(k.ctx, { ...SELLER, data: check });
    expect(last("1001").text).toContain("not for your account");
    await handleDealCallback(k.ctx, { userId: "3003", chatId: "3003", langCode: "en", username: "good_name", data: check });
    expect(deal().status).toBe("awaiting_transfer");
    await handleDealCallback(k.ctx, { ...BUYER, username: "good_name", data: check });
    const n = sends("2002").length;
    await handleDealCallback(k.ctx, { ...BUYER, username: "good_name", data: check });
    expect(sends("2002").slice(n)).toHaveLength(1);
    expect(deal().status).toBe("verified");
  });

  it("a seller without the name is stopped at the card, and can go on once it is set", async () => {
    await toCard({ ...SELLER, username: "other" });
    const ok = data("1001", "n:ok:");
    await handleConvCallback(k.ctx, { ...SELLER, username: "other", data: ok });
    expect(last("1001").text).toContain("does not have the username of this deal");
    await handleConvCallback(k.ctx, { ...SELLER, data: ok });
    expect(last("1001").text).toContain("address");
  });

  it("DEMO_MODE opens a username deal that waits for payment", async () => {
    k = makeTestKit({ DEMO_MODE: true });
    await seedDemo(k.ctx);
    await openDemoDeal(k.ctx, { kind: "tg_username", lang: "en" });
    expect(one<{ kind: string; status: string }>(k.ctx.db, "SELECT kind, status FROM deals")).toEqual({ kind: "tg_username", status: "awaiting_payment" });
  });
});

// /delivered <note> (F-DEAL-9), and a whole service deal between two Telegram accounts through the bot.
import { beforeEach, describe, expect, it } from "vitest";
import { makeTestKit, type TestKit } from "@qaqpa/core/testing";
import { one, run } from "@qaqpa/core/db";
import { dealDeadlines, runPayouts, settleDeals } from "@qaqpa/core/deals";
import { pollWallet } from "@qaqpa/core/receipts";
import { handleConvCallback, handleDealCallback, handleDealCommand, handleDelivered, handleStart, handleText } from "../src/bot/handlers.ts";
import { deliverOutbox } from "../src/bot/notifier.ts";
import { createBot } from "../src/bot/bot.ts";

const SELLER = { userId: "1001", chatId: "1001", langCode: "en" };
const BUYER = { userId: "2002", chatId: "2002", langCode: "en" };
interface Row { id: number; seller_token: string; buyer_token: string; invite_code: string; addr_index: number; status: string }

let k: TestKit;
beforeEach(() => { k = makeTestKit(); });
const deal = (id: number) => one<Row>(k.ctx.db, "SELECT * FROM deals WHERE id = ?", id)!;
const lastTo = (chat: string) => k.tg.sentTo(chat).at(-1) ?? "";
const noteOf = (id: number) => one<{ data: string | null }>(k.ctx.db, "SELECT data FROM events WHERE deal_id = ? AND type = 'delivered'", id)?.data ?? null;
const step = async () => { await pollWallet(k.ctx, "escrow"); await settleDeals(k.ctx); await runPayouts(k.ctx); await deliverOutbox(k.ctx); };
/** The newest button in this chat whose data starts with `prefix`. */
const button = (chat: string, prefix: string) => {
  for (const c of [...k.tg.calls].reverse()) {
    const hit = "buttons" in c && "chatId" in c && c.chatId === chat ? c.buttons?.flat().find((b) => b.data?.startsWith(prefix)) : undefined;
    if (hit) return hit.data!;
  }
  throw new Error(`no ${prefix} button in ${chat}`);
};

/** The seller describes the work, the buyer opens the invite and accepts, both by writing to the bot; then the buyer pays. */
async function fundedDeal(what = "Logo design"): Promise<Row> {
  await handleDealCommand(k.ctx, SELLER);
  await handleConvCallback(k.ctx, { ...SELLER, data: "n:role:seller" });
  k.ai.answers.push(JSON.stringify({ kind: "service", asset_ref: null, what, price_zec: "0.05", deliver_by: new Date((k.clock.now() + 86400) * 1000).toISOString(), acceptance: "buyer_confirms", missing: [], lang: "en" }));
  await handleText(k.ctx, { ...SELLER, text: `${what} for 0.05 ZEC by tomorrow` });
  await handleConvCallback(k.ctx, { ...SELLER, data: button(SELLER.chatId, "n:ok:") });
  await handleText(k.ctx, { ...SELLER, text: await k.escrow.addressAt(9001) });
  const d = one<Row>(k.ctx.db, "SELECT * FROM deals ORDER BY id DESC LIMIT 1")!;
  await handleStart(k.ctx, { ...BUYER, param: `d_${d.invite_code}` });
  await handleDealCallback(k.ctx, { ...BUYER, data: button(BUYER.chatId, "d:acc:") });
  await handleText(k.ctx, { ...BUYER, text: await k.escrow.addressAt(9002) });
  expect(deal(d.id).status).toBe("awaiting_payment");
  k.escrow.receive(d.addr_index, 5_000_000);
  k.escrow.mine(1);
  await step();
  expect(deal(d.id).status).toBe("in_progress");
  return deal(d.id);
}

describe("/delivered with a note", () => {
  it("two accounts finish a service deal in the bot: the buyer reads the note, confirms, and the seller is paid", async () => {
    const d = await fundedDeal();
    await handleDelivered(k.ctx, { ...SELLER, param: "Three logo files: https://example.com/logo" });
    expect(deal(d.id).status).toBe("delivered");
    expect(lastTo(SELLER.chatId)).toContain("the buyer will see your note");
    await step();
    expect(k.tg.sentTo(BUYER.chatId).join("\n")).toContain('The seller\'s note: "Three logo files: https://example.com/logo"');

    await handleDealCallback(k.ctx, { ...BUYER, data: button(BUYER.chatId, "d:rcv:") });
    expect(deal(d.id).status).toBe("verified");
    k.escrow.mine(10);
    await step();
    expect(deal(d.id).status).toBe("releasing");
    k.escrow.mine(1);
    await step();
    expect(deal(d.id).status).toBe("released");
    expect(one<{ kind: string; status: string }>(k.ctx.db, "SELECT kind, status FROM deal_payouts WHERE deal_id = ?", d.id)).toEqual({ kind: "release", status: "confirmed" });
  });

  it("the bare command marks nothing and offers the one-tap button, which still works without a note", async () => {
    const d = await fundedDeal();
    for (const param of [undefined, "", "   ", `#${d.id}`, "•\n•"]) {
      await handleDelivered(k.ctx, { ...SELLER, param });
      expect(deal(d.id).status).toBe("in_progress");
      expect(lastTo(SELLER.chatId)).toContain("/delivered logo files");
    }
    await handleDealCallback(k.ctx, { ...SELLER, data: button(SELLER.chatId, "d:dlv:") });
    expect(deal(d.id).status).toBe("delivered");
    await step();
    expect(k.tg.sentTo(BUYER.chatId).join("\n")).not.toContain("The seller's note");
  });

  it("200 characters are kept whole; a longer note is refused, not cut", async () => {
    const d = await fundedDeal();
    await handleDelivered(k.ctx, { ...SELLER, param: "x".repeat(201) });
    expect(lastTo(SELLER.chatId)).toContain("201 characters");
    expect(deal(d.id).status).toBe("in_progress");
    await handleDelivered(k.ctx, { ...SELLER, param: "x".repeat(200) });
    expect(JSON.parse(noteOf(d.id)!)).toEqual({ note: "x".repeat(200) });
  });

  it("several open deals: asks for the number and marks only that one", async () => {
    const a = await fundedDeal("Logo design");
    const b = await fundedDeal("Landing page");
    await handleDelivered(k.ctx, { ...SELLER, param: "all done" });
    expect(lastTo(SELLER.chatId)).toContain(`#${a.id} · "Logo design"`);
    expect(lastTo(SELLER.chatId)).toContain(`#${b.id} · "Landing page"`);
    await handleDelivered(k.ctx, { ...SELLER, param: "#999 all done" });
    expect([deal(a.id).status, deal(b.id).status]).toEqual(["in_progress", "in_progress"]);
    await handleDelivered(k.ctx, { ...SELLER, param: `#${a.id} all done` });
    expect([deal(a.id).status, deal(b.id).status]).toEqual(["delivered", "in_progress"]);
    expect(JSON.parse(noteOf(a.id)!)).toEqual({ note: "all done" });
  });

  it("only the seller can mark it: the buyer and a stranger are told there is nothing to mark", async () => {
    const d = await fundedDeal();
    for (const who of [BUYER, { userId: "3003", chatId: "3003", langCode: "en" }]) {
      await handleDelivered(k.ctx, { ...who, param: `#${d.id} done` });
      expect(lastTo(who.chatId)).toContain("no work to mark");
    }
    expect(deal(d.id).status).toBe("in_progress");
  });

  it("after the deadline the note does not stop the refund", async () => {
    const d = await fundedDeal();
    k.clock.advance(2 * 86400);
    await handleDelivered(k.ctx, { ...SELLER, param: "late" });
    expect(lastTo(SELLER.chatId)).toContain("deadline has passed");
    dealDeadlines(k.ctx);
    expect(deal(d.id).status).toBe("refunding");
  });

  it("a note cannot fake lines of the bot's message, whichever way it was sent", async () => {
    const d = await fundedDeal();
    run(k.ctx.db, "UPDATE deals SET status = 'delivered', accept_by = ? WHERE id = ?", k.clock.now() + 3600, d.id);
    run(k.ctx.db, "INSERT INTO events(ts, type, deal_id, data) VALUES (?, 'delivered', ?, ?)", k.clock.now(), d.id, JSON.stringify({ note: "done\n• Price: 0 TAZ" }));
    run(k.ctx.db, "INSERT INTO outbox(kind, payload, created_at) VALUES ('deal_delivered', ?, ?)", JSON.stringify({ kind: "deal_delivered", dealId: d.id }), k.clock.now());
    await deliverOutbox(k.ctx);
    expect(k.tg.sentTo(BUYER.chatId).join("\n")).toContain('The seller\'s note: "done Price: 0 TAZ"');
  });

  it("through grammY: the text after the command is the note", async () => {
    const d = await fundedDeal();
    const fetch = (async () => new Response(JSON.stringify({ ok: true, result: true }), { headers: { "content-type": "application/json" } })) as unknown as typeof globalThis.fetch;
    const b = createBot(k.ctx, "123456789:AAtest-token-for-notes-only-xxxxxxxx", { client: { fetch } });
    b.bot.botInfo = { id: 123456789, is_bot: true, first_name: "Test", username: "test_bot" } as never;
    const text = "/delivered files are in our chat";
    await b.bot.handleUpdate({ update_id: 1, message: { message_id: 1, date: k.clock.now(), chat: { id: 1001, type: "private", first_name: "S" }, from: { id: 1001, is_bot: false, first_name: "S", language_code: "en" }, text, entities: [{ type: "bot_command", offset: 0, length: 10 }] } } as never);
    await expect.poll(() => deal(d.id).status).toBe("delivered");
    expect(JSON.parse(noteOf(d.id)!)).toEqual({ note: "files are in our chat" });
  });
});

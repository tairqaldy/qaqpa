// A channel sale checked on whole Bot API answers (getChatAdministrators, getChat), through grammY's own client and the
// real adapter (telegram.ts) into verifyDeals. The JSON follows the shape the Bot API documents; it is written by hand
// with made-up ids, not recorded from a live channel.
import { beforeEach, describe, expect, it } from "vitest";
import { Api } from "grammy";
import type { Ctx } from "@qaqpa/core/ports";
import { makeTestKit, type TestKit } from "@qaqpa/core/testing";
import { all, one } from "@qaqpa/core/db";
import { acceptDeal, createDeal, settleDeals, verifyDeals } from "@qaqpa/core/deals";
import { pollWallet } from "@qaqpa/core/receipts";
import { createGrammyTelegram } from "../src/bot/telegram.ts";

// Ids above 32 bits, as Telegram gives them now: they must survive the trip through numbers and strings.
const CHANNEL = -1002233445566, SELLER = 7000000001, BUYER = 7000000002, THIRD = 7000000003, BOT = 7000000009;
/** Made up. Its first part is the bot's id, as in a real token: that is how deals.ts tells the bot from other admins. */
const TOKEN = `${BOT}:AAtest-token-for-admin-lists-xxxxxxxxx`;
const H = 3600, PRICE = 5_000_000;

const person = (id: number, first_name: string) => ({ id, is_bot: false, first_name, username: `${first_name.toLowerCase()}_test`, language_code: "ru" });
const botUser = { id: BOT, is_bot: true, first_name: "Qaqpa", username: "qaqpa_test_bot" };
const owner = (id: number, name: string) => ({ user: person(id, name), status: "creator", is_anonymous: false });
const rights = (all: boolean) => ({
  can_manage_chat: true, can_change_info: all, can_post_messages: all, can_edit_messages: all, can_delete_messages: all, can_invite_users: true,
  can_restrict_members: true, can_promote_members: all, can_manage_video_chats: all, can_post_stories: all, can_edit_stories: all, can_delete_stories: all, is_anonymous: false,
});
/** Telegram keeps the former owner as an admin with every right. */
const admin = (id: number, name: string) => ({ user: person(id, name), status: "administrator", can_be_edited: false, ...rights(true) });
const botAdmin = { user: botUser, status: "administrator", can_be_edited: false, ...rights(false) };

const BEFORE = [owner(SELLER, "Seller"), botAdmin];
const AFTER = [botAdmin, admin(SELLER, "Seller"), owner(BUYER, "Buyer")];
const SELLER_REMOVED = [owner(BUYER, "Buyer"), botAdmin];
const fullChat = (username?: string) => ({
  id: CHANNEL, title: "Demo channel", type: "channel", ...(username ? { username, active_usernames: [username] } : {}),
  description: "Test channel", invite_link: "https://t.me/+AAAAAAAAAAAAAAAA", accent_color_id: 3, max_reaction_count: 11,
  has_visible_history: true, can_send_paid_media: true, accepted_gift_types: { unlimited_gifts: true, limited_gifts: true, unique_gifts: true, premium_subscription: true },
});
const refusal = (error_code: number, description: string, extra = {}) => ({ ok: false, error_code, description, ...extra });

let k: TestKit, ctx: Ctx, calls: string[];
let admins: unknown, chat: unknown; // what Telegram answers now: a result, or a whole `ok: false` body

beforeEach(() => {
  k = makeTestKit({ TELEGRAM_BOT_TOKEN: TOKEN });
  calls = []; admins = BEFORE; chat = fullChat("demo_channel");
  const fetch = (async (url: unknown) => {
    const method = String(url).split("/").at(-1)!;
    calls.push(method);
    const answers: Record<string, unknown> = { getMe: botUser, getChatAdministrators: admins, getChat: chat, getChatMemberCount: 120 };
    if (!(method in answers)) throw new Error(`unexpected Bot API call: ${method}`);
    const a = answers[method] as { ok?: boolean; error_code?: number };
    const body = a.ok === false ? a : { ok: true, result: a };
    return new Response(JSON.stringify(body), { status: a.ok === false ? a.error_code! : 200, headers: { "content-type": "application/json" } });
  }) as unknown as typeof globalThis.fetch;
  ctx = { ...k.ctx, tg: createGrammyTelegram(new Api(TOKEN, { fetch }), "qaqpa_test_bot") };
});

const create = async () => createDeal(ctx, {
  role: "seller", tgUserId: String(SELLER), address: await k.escrow.addressAt(9001),
  terms: { kind: "tg_channel", assetRef: "@demo_channel", what: "Demo channel", priceZat: PRICE, deliverBy: k.clock.now() + 24 * H, acceptance: "bot_owner_check", lang: "ru" },
});
/** Created, accepted and paid, with the checks before payment answered by the same adapter. */
async function funded(): Promise<number> {
  const d = await create();
  await acceptDeal(ctx, d.buyerToken, { address: await k.escrow.addressAt(9002), tgUserId: String(BUYER) });
  k.escrow.receive(one<{ i: number }>(ctx.db, "SELECT addr_index AS i FROM deals WHERE id = ?", d.dealId)!.i, PRICE);
  k.escrow.mine(3);
  await pollWallet(ctx, "escrow"); await settleDeals(ctx);
  expect(status(d.dealId)).toBe("awaiting_transfer");
  calls.length = 0;
  return d.dealId;
}
const status = (id: number) => one<{ s: string }>(ctx.db, "SELECT status AS s FROM deals WHERE id = ?", id)!.s;
const events = (id: number) => all<{ type: string; data: string | null }>(ctx.db, "SELECT type, data FROM events WHERE deal_id = ? ORDER BY id", id);
const disputeNote = (id: number) => JSON.parse(events(id).find((e) => e.type === "disputed")?.data ?? "{}").note;

describe("before payment", () => {
  it("the owner on Telegram's list can offer the channel, and the chat id is kept exactly", async () => {
    const d = await create();
    expect(one(ctx.db, "SELECT asset_chat_id AS id FROM deals WHERE id = ?", d.dealId)).toEqual({ id: String(CHANNEL) });
  });

  it("an admin who is not the owner is refused, and so is a channel without the bot", async () => {
    admins = [owner(THIRD, "Third"), admin(SELLER, "Seller"), botAdmin];
    await expect(create()).rejects.toThrow();
    admins = [owner(SELLER, "Seller")];
    await expect(create()).rejects.toThrow();
    expect(one(ctx.db, "SELECT COUNT(*) AS n FROM deals")).toEqual({ n: 0 });
  });
});

describe("after payment", () => {
  it("before the transfer it waits; with the old owner still an admin it waits and says so once; without them it is verified", async () => {
    const id = await funded();
    await verifyDeals(ctx);
    expect(status(id)).toBe("awaiting_transfer");

    admins = AFTER;
    await verifyDeals(ctx); await verifyDeals(ctx);
    expect(status(id)).toBe("awaiting_transfer");
    expect(events(id).filter((e) => e.type === "owner_moved_seller_admin")).toHaveLength(1);

    admins = SELLER_REMOVED;
    await verifyDeals(ctx);
    expect(status(id)).toBe("verified");
    expect(JSON.parse(events(id).find((e) => e.type === "owner_checked")!.data!)).toEqual({ note: "new owner: buyer" });
  });

  it("one admin list answers both the owner check and the other-admins check", async () => {
    const id = await funded();
    admins = SELLER_REMOVED;
    await verifyDeals(ctx);
    expect(status(id)).toBe("verified");
    expect(calls.filter((c) => c === "getChatAdministrators")).toHaveLength(1);
  });

  it("another person left as an admin holds the deal, and it is disputed at the deadline", async () => {
    const id = await funded();
    admins = [...SELLER_REMOVED, admin(THIRD, "Third")];
    await verifyDeals(ctx);
    expect(status(id)).toBe("awaiting_transfer");
    k.clock.advance(25 * H);
    await verifyDeals(ctx);
    expect(status(id)).toBe("disputed");
    expect(disputeNote(id)).toBe("other admins remain at the deadline");
  });

  it("the channel without its username, or with another one, is disputed", async () => {
    for (const name of [undefined, "other_channel"]) {
      chat = fullChat("demo_channel"); admins = BEFORE;
      const id = await funded();
      admins = SELLER_REMOVED; chat = fullChat(name);
      await verifyDeals(ctx);
      expect(status(id)).toBe("disputed");
      expect(disputeNote(id)).toBe("username changed");
    }
  });

  it("the bot missing from the new owner's list is disputed", async () => {
    const id = await funded();
    admins = [owner(BUYER, "Buyer")];
    await verifyDeals(ctx);
    expect(status(id)).toBe("disputed");
    expect(disputeNote(id)).toBe("bot removed");
  });
});

describe("Telegram refuses or fails", () => {
  const KICKED = refusal(403, "Forbidden: bot is not a member of the channel chat");
  const FLOOD = refusal(429, "Too Many Requests: retry after 5", { parameters: { retry_after: 5 } });

  it.each([["403, the bot was removed", KICKED], ["429, too many requests", FLOOD]])("%s: waits, and at the deadline disputes instead of refunding", async (_name, answer) => {
    const id = await funded();
    admins = answer; chat = answer;
    await verifyDeals(ctx);
    expect(status(id)).toBe("awaiting_transfer");
    k.clock.advance(25 * H);
    await verifyDeals(ctx);
    expect(status(id)).toBe("disputed");
    expect(one(ctx.db, "SELECT COUNT(*) AS n FROM deal_payouts WHERE deal_id = ?", id)).toEqual({ n: 0 });
  });

  it("after a 429 the next check reads the new owner", async () => {
    const id = await funded();
    admins = FLOOD;
    await verifyDeals(ctx);
    expect(status(id)).toBe("awaiting_transfer");
    admins = SELLER_REMOVED;
    await verifyDeals(ctx);
    expect(status(id)).toBe("verified");
  });

  it("a deadline with the seller still on the list as the owner refunds the buyer", async () => {
    const id = await funded();
    k.clock.advance(25 * H);
    await verifyDeals(ctx);
    expect(status(id)).toBe("refunding");
    expect(one(ctx.db, "SELECT kind FROM deal_payouts WHERE deal_id = ?", id)).toEqual({ kind: "refund" });
  });
});

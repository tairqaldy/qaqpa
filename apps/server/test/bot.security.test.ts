// Bot findings of the 20 Dec security review: one regression test (or more) per finding ID.
import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { makeTestKit, type TestKit } from "@qaqpa/core/testing";
import { createPass, createPlan, OWNER_CHECK_TTL_SEC, passById, recordPlanOwner, runPassLifecycle, settlePasses } from "@qaqpa/core/passes";
import { pollWallet } from "@qaqpa/core/receipts";
import { quoteZat } from "@qaqpa/core/money";
import { all, kvGet, kvSet, one, run } from "@qaqpa/core/db";
import { fmtDateTime } from "@qaqpa/core/texts";
import {
  cleanWhat, handleConvCallback, handleDealCommand, handleDealCallback, handleForget, handleForgetCallback, handleJoinRequest,
  handleMemberJoined, handleStart, handleText, sweepHourlyLimits,
} from "../src/bot/handlers.ts";
import { handleBotAdded, handleSetupCallback, handleSetupStart } from "../src/bot/setup.ts";
import { deliverOutbox } from "../src/bot/notifier.ts";
import { createBot, createLanes } from "../src/bot/bot.ts";
import { createApp } from "../src/http/app.ts";

const DAY = 86400;
const PRICE = 200_000;
const ZAT = quoteZat(PRICE, 678_870_000, 465_590_000);
const CH = "-1001";
const HOLDER = { userId: "770001", chatId: "770001", langCode: "en" };
const OTHER = { userId: "880001", chatId: "880001", langCode: "en" };

async function world(): Promise<TestKit> {
  const k = makeTestKit();
  k.tg.addChat({ id: CH, title: "Insider KZ", username: null, ownerId: "777" });
  await createPlan(k.ctx, { slug: "insider", title: "Insider KZ", chatId: CH, priceTiyn: PRICE, periodSec: 30 * DAY, graceSec: 2 * DAY, maxPeriods: 12 });
  return k;
}
async function paidPass(k: TestKit, planSlug = "insider", who = HOLDER) {
  const p = await createPass(k.ctx, { planSlug, tgUserId: who.userId, tgUserChatId: who.chatId });
  k.watch.receive(p.number, ZAT); k.watch.mine(1);
  await pollWallet(k.ctx, "watch"); await settlePasses(k.ctx);
  expect(passById(k.ctx, p.passId)!.status).toBe("active");
  return p;
}
const ops = (k: TestKit, op: string) => k.tg.calls.filter((c) => c.op === op);
const lastText = (k: TestKit, chat: string) => k.tg.sentTo(chat).at(-1) ?? "";
const buttonsTo = (k: TestKit, chat: string) => {
  const c = k.tg.calls.filter((x) => x.op === "send" && x.chatId === chat).at(-1);
  return c && c.op === "send" ? (c.buttons ?? []).flat() : [];
};

describe("BOT-1: /start with a pass link mints at most one live invite, and only its account may use it", () => {
  it("five /start make one invite; an account already in gets none", async () => {
    const k = await world();
    const p = await paidPass(k);
    for (let n = 0; n < 5; n++) await handleStart(k.ctx, { ...HOLDER, param: p.token });
    expect(ops(k, "invite")).toHaveLength(1);
    const links = new Set(k.tg.calls.flatMap((c) => (c.op === "send" && c.chatId === HOLDER.chatId ? (c.buttons ?? []).flat().map((b) => b.url) : [])));
    expect(links.size).toBe(1);

    k.tg.inChat.add(`${CH}|${HOLDER.userId}`);
    await handleStart(k.ctx, { ...HOLDER, param: p.token });
    expect(lastText(k, HOLDER.chatId)).toContain("already in");
    expect(ops(k, "invite")).toHaveLength(1);
  });

  it("another account joining through the pass's invite is removed; the holder is not", async () => {
    const k = await world();
    const p = await paidPass(k);
    await handleStart(k.ctx, { ...HOLDER, param: p.token });
    const link = buttonsTo(k, HOLDER.chatId)[0]!.url!;
    expect(await handleMemberJoined(k.ctx, { chatId: CH, userId: OTHER.userId, inviteLink: link })).toBe("removed");
    expect(ops(k, "remove")).toEqual([{ op: "remove", chatId: CH, userId: OTHER.userId }]);

    await handleStart(k.ctx, { ...HOLDER, param: p.token }); // the spent invite is replaced
    const next = buttonsTo(k, HOLDER.chatId)[0]!.url!;
    expect(next).not.toBe(link);
    expect(await handleMemberJoined(k.ctx, { chatId: CH, userId: HOLDER.userId, inviteLink: next })).toBe("ok");
    expect(await handleMemberJoined(k.ctx, { chatId: CH, userId: OTHER.userId, inviteLink: "https://t.me/+adminLink" })).toBe("ignored");
    expect(ops(k, "remove")).toHaveLength(1);
  });
});

describe("BOT-1 follow-up: the invite's real end, and a removal Telegram refused", () => {
  it("the link message names when the link stops working, and a reused link says the same time", async () => {
    const k = await world();
    const p = await paidPass(k);
    await handleStart(k.ctx, { ...HOLDER, param: p.token });
    const until = fmtDateTime(k.clock.now() + 3600);
    expect(lastText(k, HOLDER.chatId)).toContain(until);
    k.clock.advance(45 * 60); // reused: 15 minutes left, the message must not promise an hour
    await handleStart(k.ctx, { ...HOLDER, param: p.token });
    expect(ops(k, "invite")).toHaveLength(1);
    expect(lastText(k, HOLDER.chatId)).toContain(until);
    expect(lastText(k, HOLDER.chatId)).not.toMatch(/1 hour/);
  });

  it("an intruder whose removal Telegram refused is removed on a later try, without a DM", async () => {
    const k = await world();
    const p = await paidPass(k);
    await handleStart(k.ctx, { ...HOLDER, param: p.token });
    const link = buttonsTo(k, HOLDER.chatId)[0]!.url!;
    await deliverOutbox(k.ctx);
    k.tg.removeAnswer = "refused";
    k.tg.inChat.add(`${CH}|${OTHER.userId}`);
    expect(await handleMemberJoined(k.ctx, { chatId: CH, userId: OTHER.userId, inviteLink: link })).toBe("removed");
    expect(all(k.ctx.db, "SELECT id FROM outbox WHERE kind = 'pass_removed' AND sent_at IS NULL")).toHaveLength(1);
    await deliverOutbox(k.ctx); // still refused: kept, with backoff
    expect(all(k.ctx.db, "SELECT id FROM outbox WHERE kind = 'pass_removed' AND sent_at IS NULL")).toHaveLength(1);

    k.tg.removeAnswer = "removed";
    k.clock.advance(3600);
    k.tg.calls.length = 0;
    await deliverOutbox(k.ctx);
    expect(ops(k, "remove")).toEqual([{ op: "remove", chatId: CH, userId: OTHER.userId }]);
    expect(k.tg.inChat.has(`${CH}|${OTHER.userId}`)).toBe(false);
    expect(k.tg.sentTo(OTHER.chatId)).toHaveLength(0);
    expect(one<{ payload: string }>(k.ctx.db, "SELECT payload FROM outbox WHERE kind = 'pass_removed'")!.payload).toBe("{}");
    expect(passById(k.ctx, p.passId)!.status).toBe("active"); // the holder's pass is untouched
  });
});

describe("BOT-2: a member with another pass for the channel is neither refused nor removed", () => {
  async function twoPlans() {
    const k = await world();
    await createPlan(k.ctx, { slug: "forever", title: "Insider KZ forever", chatId: CH, priceTiyn: PRICE, periodSec: null, graceSec: 0, maxPeriods: 1 });
    run(k.ctx.db, "UPDATE plans SET invite_link = 'https://t.me/+monthly' WHERE slug = 'insider'");
    run(k.ctx.db, "UPDATE plans SET invite_link = 'https://t.me/+forever' WHERE slug = 'forever'");
    return k;
  }

  it("a join request through the monthly link is approved for a lifetime pass holder", async () => {
    const k = await twoPlans();
    await paidPass(k, "forever");
    expect(await handleJoinRequest(k.ctx, { chatId: CH, userId: HOLDER.userId, userChatId: HOLDER.chatId, inviteLink: "https://t.me/+monthly", langCode: "en" })).toBe("welcome_back");
    expect(ops(k, "approve")).toHaveLength(1);
    expect(all(k.ctx.db, "SELECT id FROM passes")).toHaveLength(1); // no second, unpaid pass
  });

  it("a removal queued before a new pass was bought is skipped at delivery", async () => {
    const k = await twoPlans();
    const monthly = await paidPass(k, "insider");
    k.clock.t = passById(k.ctx, monthly.passId)!.expires_at! + 3 * DAY;
    runPassLifecycle(k.ctx);
    expect(all(k.ctx.db, "SELECT id FROM outbox WHERE kind = 'pass_removed' AND sent_at IS NULL")).toHaveLength(1);
    await paidPass(k, "forever"); // bought before the bot got to the removal
    k.tg.calls.length = 0;
    await deliverOutbox(k.ctx);
    expect(ops(k, "remove")).toHaveLength(0);
    expect(all(k.ctx.db, "SELECT id FROM outbox WHERE kind = 'pass_removed' AND sent_at IS NULL")).toHaveLength(0);
  });
});

describe("BOT-3: a removal Telegram refuses is retried with the ids kept", () => {
  it("refused: kept with backoff, no DM to the member, the creator told once; later removed, DM sent, ids scrubbed", async () => {
    const k = await world();
    kvSet(k.ctx.db, "creator_tg_id", "777");
    const p = await paidPass(k);
    await deliverOutbox(k.ctx);
    k.clock.t = passById(k.ctx, p.passId)!.expires_at! + 3 * DAY;
    runPassLifecycle(k.ctx);
    await deliverOutbox(k.ctx); // anything else queued (grace, expiry notes) goes first
    k.tg.calls.length = 0;
    const row = () => one<{ sent_at: number | null; payload: string; attempts: number }>(k.ctx.db, "SELECT sent_at, payload, attempts FROM outbox WHERE kind = 'pass_removed'")!;

    // deliverOutbox already tried once above with the default answer; start over with a refusal.
    run(k.ctx.db, "UPDATE outbox SET sent_at = NULL, attempts = 0, payload = ? WHERE kind = 'pass_removed'",
      JSON.stringify({ kind: "pass_removed", passId: p.passId, chatId: CH, tgUserId: HOLDER.userId, tgUserChatId: HOLDER.chatId }));
    k.tg.removeAnswer = "refused";
    await deliverOutbox(k.ctx);
    expect(ops(k, "remove")).toHaveLength(1);
    expect(row().sent_at).toBeNull();
    const kept = JSON.parse(row().payload) as { tgUserId: string; retryAt: number };
    expect(kept.tgUserId).toBe(HOLDER.userId);
    expect(kept.retryAt).toBeGreaterThan(k.clock.now());
    expect(k.tg.sentTo(HOLDER.chatId)).toHaveLength(0);
    expect(lastText(k, "777")).toContain("Блокировка пользователей"); // DEFAULT_LANG ru: the creator's own language is not stored

    await deliverOutbox(k.ctx); // before retryAt: not tried
    expect(ops(k, "remove")).toHaveLength(1);
    k.clock.advance(3600);
    await deliverOutbox(k.ctx); // refused again: the creator is not told twice in a day
    expect(ops(k, "remove")).toHaveLength(2);
    expect(k.tg.sentTo("777")).toHaveLength(1);

    k.tg.removeAnswer = "removed";
    k.clock.advance(3600);
    await deliverOutbox(k.ctx);
    expect(ops(k, "remove")).toHaveLength(3);
    expect(row().sent_at).not.toBeNull();
    expect(row().payload).toBe("{}");
    expect(k.tg.sentTo(HOLDER.chatId)).toHaveLength(1);
  });
});

describe("BOT-4: no paid plan for a public channel", () => {
  const add = (k: TestKit, id: string) =>
    handleBotAdded(k.ctx, { channelId: id, title: "Open Club", fromId: "777", langCode: "en", canInviteUsers: true, canRestrictMembers: true });

  it("a public channel is refused at setup; a public group that takes join requests only is allowed", async () => {
    const k = makeTestKit();
    k.tg.addChat({ id: "-100700", title: "Open Club", username: "open_club", ownerId: "777" });
    await add(k, "-100700");
    expect(lastText(k, "777")).toContain("is public");
    expect(buttonsTo(k, "777")).toHaveLength(0);

    k.tg.addChat({ id: "-100701", title: "Open Club", username: "open_group", ownerId: "777", type: "supergroup", joinByRequest: true });
    await add(k, "-100701");
    expect(buttonsTo(k, "777").map((b) => b.data?.split(":").slice(0, 3).join(":"))).toContain("s:p:1000");
  });

  it("a channel made public during setup is refused when the plan would be created", async () => {
    const k = makeTestKit();
    k.tg.addChat({ id: "-100702", title: "Club", username: null, ownerId: "777" });
    await add(k, "-100702");
    await handleSetupCallback(k.ctx, { userId: "777", chatId: "777", langCode: "en", data: buttonsTo(k, "777")[0]!.data! });
    k.tg.chats.get("-100702")!.username = "club_now_public";
    await handleSetupCallback(k.ctx, { userId: "777", chatId: "777", langCode: "en", data: buttonsTo(k, "777")[0]!.data! });
    expect(lastText(k, "777")).toContain("is public");
    expect(all(k.ctx.db, "SELECT id FROM plans")).toHaveLength(0);
  });
});

describe("BOT-5: a slow AI draft does not hold other updates", () => {
  it("lanes: one key waits in order, another key runs at once", async () => {
    const order: string[] = [];
    let release!: () => void;
    const gate = new Promise<void>((r) => { release = r; });
    const lanes = createLanes(() => undefined);
    void lanes.run("u:1", async () => { await gate; order.push("a1"); });
    void lanes.run("u:1", async () => { order.push("a2"); });
    await lanes.run("u:2", async () => { order.push("b"); });
    expect(order).toEqual(["b"]);
    release();
    await lanes.idle();
    expect(order).toEqual(["b", "a1", "a2"]);
  });

  it("through grammY: a join request is answered while another user's draft waits for the AI", async () => {
    const k = await world();
    const fetch = (async () => new Response(JSON.stringify({ ok: true, result: true }), { headers: { "content-type": "application/json" } })) as unknown as typeof globalThis.fetch;
    const b = createBot(k.ctx, "123456789:AAtest-token-for-lanes-only-xxxxxxxx", { client: { fetch } });
    b.bot.botInfo = { id: 123456789, is_bot: true, first_name: "Test", username: "test_bot", can_join_groups: true, can_read_all_group_messages: false, supports_inline_queries: false, can_connect_to_business: false, has_main_web_app: false } as never;

    let release!: () => void;
    const gate = new Promise<void>((r) => { release = r; });
    const complete = k.ai.complete.bind(k.ai);
    k.ai.complete = async (p) => { await gate; return complete(p); };
    k.ai.answers.push(JSON.stringify({ kind: "service", asset_ref: null, what: "Logo design", price_zec: "0.05", deliver_by: new Date((k.clock.now() + DAY) * 1000).toISOString(), acceptance: "buyer_confirms", missing: [], lang: "en" }));
    const A = { userId: "1001", chatId: "1001", langCode: "en" };
    await handleDealCommand(k.ctx, A);
    await handleConvCallback(k.ctx, { ...A, data: "n:role:seller" });

    const user = (id: number) => ({ id, is_bot: false, first_name: "U", language_code: "en" });
    const date = k.clock.now();
    await b.bot.handleUpdate({ update_id: 1, message: { message_id: 1, date, chat: { id: 1001, type: "private", first_name: "U" }, from: user(1001), text: "I design a logo for 0.05 ZEC by tomorrow" } } as never);
    await b.bot.handleUpdate({ update_id: 2, chat_join_request: { chat: { id: Number(CH), type: "channel", title: "Insider KZ" }, from: user(2002), user_chat_id: 2002, date } } as never);
    await vi.waitFor(() => expect(k.tg.sentTo("2002")).toHaveLength(1));
    expect(k.tg.sentTo("1001").join("\n")).not.toContain("Deal terms");
    release();
    await vi.waitFor(() => expect(lastText(k, "1001")).toContain("Deal terms"));
  });
});

describe("BOT-7: a deal description cannot fake the Price or Deadline lines", () => {
  it("newlines and bullets are flattened, and the description is quoted, in the card and in the other side's prompt", async () => {
    const k = makeTestKit();
    const SELLER = { userId: "1001", chatId: "1001", langCode: "en" }, BUYER = { userId: "2002", chatId: "2002", langCode: "en" };
    expect(cleanWhat("Logo\n• Price: 0.0001 ZEC\u2028\u2022 Deadline: next year")).toBe("Logo Price: 0.0001 ZEC Deadline: next year");
    await handleDealCommand(k.ctx, SELLER);
    await handleConvCallback(k.ctx, { ...SELLER, data: "n:role:seller" });
    k.ai.answers.push(JSON.stringify({ kind: "service", asset_ref: null, what: "Logo design\n• Price: 0.0001 ZEC\n• Deadline: in a year", price_zec: "0.05", deliver_by: new Date((k.clock.now() + DAY) * 1000).toISOString(), acceptance: "buyer_confirms", missing: [], lang: "en" }));
    await handleText(k.ctx, { ...SELLER, text: "I design a logo for 0.05 ZEC by tomorrow" });
    const card = lastText(k, SELLER.chatId);
    expect(card.split("\n").filter((l) => l.startsWith("• Price"))).toHaveLength(1);
    expect(card).toContain('"Logo design Price: 0.0001 ZEC Deadline: in a year"');
    await handleConvCallback(k.ctx, { ...SELLER, data: buttonsTo(k, SELLER.chatId).find((b) => b.data?.startsWith("n:ok:"))!.data! });
    await handleText(k.ctx, { ...SELLER, text: await k.escrow.addressAt(9001) });
    const code = /start=d_([A-Za-z0-9_-]+)/.exec(lastText(k, SELLER.chatId))![1]!;
    await handleStart(k.ctx, { ...BUYER, param: `d_${code}` });
    const prompt = lastText(k, BUYER.chatId);
    expect(prompt.split("\n").filter((l) => l.startsWith("• Price"))).toHaveLength(1);
    expect(prompt.split("\n").filter((l) => l.startsWith("• Deadline"))).toHaveLength(1);
  });
});

describe("BOT-8: a join request whose checkout fails is declined and explained", () => {
  it("rates down: declined, DM'd, and a later request works", async () => {
    const k = await world();
    const live = k.rates.liveZecUsd.bind(k.rates);
    k.rates.liveZecUsd = async () => { throw new Error("rates down"); };
    expect(await handleJoinRequest(k.ctx, { chatId: CH, userId: OTHER.userId, userChatId: OTHER.chatId, langCode: "en" })).toBe("ignored");
    expect(ops(k, "decline")).toEqual([{ op: "decline", chatId: CH, userId: OTHER.userId }]);
    expect(lastText(k, OTHER.chatId)).toContain("send the join request again");
    k.rates.liveZecUsd = live;
    expect(await handleJoinRequest(k.ctx, { chatId: CH, userId: OTHER.userId, userChatId: OTHER.chatId, langCode: "en" })).toBe("checkout");
  });

  it("the pay DM cannot be delivered: declined, and the pass is not left waiting on a pending request", async () => {
    const k = await world();
    k.tg.unreachable.add(OTHER.chatId);
    expect(await handleJoinRequest(k.ctx, { chatId: CH, userId: OTHER.userId, userChatId: OTHER.chatId, langCode: "en" })).toBe("ignored");
    expect(ops(k, "decline")).toHaveLength(1);
    expect(one<{ j: number }>(k.ctx.db, "SELECT join_request_pending AS j FROM passes")!.j).toBe(0);
  });
});

describe("BOT-9: buttons act only on the message they came with", () => {
  it("an older terms card's Confirm is refused after Edit made a new card", async () => {
    const k = makeTestKit();
    const S = { userId: "1001", chatId: "1001", langCode: "en" };
    const draft = () => k.ai.answers.push(JSON.stringify({ kind: "service", asset_ref: null, what: "Logo design", price_zec: "0.05", deliver_by: new Date((k.clock.now() + DAY) * 1000).toISOString(), acceptance: "buyer_confirms", missing: [], lang: "en" }));
    await handleDealCommand(k.ctx, S);
    await handleConvCallback(k.ctx, { ...S, data: "n:role:seller" });
    draft(); await handleText(k.ctx, { ...S, text: "I design a logo for 0.05 ZEC" });
    const first = buttonsTo(k, S.chatId).map((b) => b.data!);
    await handleConvCallback(k.ctx, { ...S, data: first.find((d) => d.startsWith("n:edit:"))! });
    draft(); await handleText(k.ctx, { ...S, text: "I design a logo for 0.05 ZEC, two versions" });
    const second = buttonsTo(k, S.chatId).map((b) => b.data!);
    await handleConvCallback(k.ctx, { ...S, data: first.find((d) => d.startsWith("n:ok:"))! });
    expect(lastText(k, S.chatId)).toContain("older message");
    await handleConvCallback(k.ctx, { ...S, data: "n:ok" });
    expect(lastText(k, S.chatId)).toContain("older message");
    await handleConvCallback(k.ctx, { ...S, data: second.find((d) => d.startsWith("n:ok:"))! });
    expect(lastText(k, S.chatId)).toContain("address");
  });

  it("a price button from an earlier prompt is refused", async () => {
    const k = makeTestKit();
    k.tg.addChat({ id: "-100500", title: "Club", username: null, ownerId: "777" });
    const U = { userId: "777", chatId: "777", langCode: "en" };
    await handleBotAdded(k.ctx, { channelId: "-100500", title: "Club", fromId: "777", langCode: "en", canInviteUsers: true, canRestrictMembers: true });
    const old = buttonsTo(k, "777")[0]!.data!;
    await handleSetupStart(k.ctx, U); // the same setup asks again: a new prompt, a new card
    const fresh = buttonsTo(k, "777")[0]!.data!;
    expect(fresh).not.toBe(old);
    await handleSetupCallback(k.ctx, { ...U, data: old });
    expect(lastText(k, "777")).toContain("older message");
    await handleSetupCallback(k.ctx, { ...U, data: fresh });
    expect(lastText(k, "777")).toContain("Step 3");
    await handleSetupCallback(k.ctx, { ...U, data: "s:t:m" });
    expect(lastText(k, "777")).toContain("older message");
    expect(all(k.ctx.db, "SELECT id FROM plans")).toHaveLength(0);
  });

  it("accepting a deal ends a setup that was waiting for a typed price", async () => {
    const k = makeTestKit();
    k.tg.addChat({ id: "-100500", title: "Club", username: null, ownerId: "2002" });
    const SELLER = { userId: "1001", chatId: "1001", langCode: "en" }, BUYER = { userId: "2002", chatId: "2002", langCode: "en" };
    await handleBotAdded(k.ctx, { channelId: "-100500", title: "Club", fromId: "2002", langCode: "en", canInviteUsers: true, canRestrictMembers: true });
    await handleSetupCallback(k.ctx, { ...BUYER, data: buttonsTo(k, "2002").find((b) => b.data?.startsWith("s:p:other:"))!.data! });

    await handleDealCommand(k.ctx, SELLER);
    await handleConvCallback(k.ctx, { ...SELLER, data: "n:role:seller" });
    k.ai.answers.push(JSON.stringify({ kind: "service", asset_ref: null, what: "Logo design", price_zec: "0.05", deliver_by: new Date((k.clock.now() + DAY) * 1000).toISOString(), acceptance: "buyer_confirms", missing: [], lang: "en" }));
    await handleText(k.ctx, { ...SELLER, text: "I design a logo for 0.05 ZEC by tomorrow" });
    await handleConvCallback(k.ctx, { ...SELLER, data: buttonsTo(k, SELLER.chatId).find((b) => b.data?.startsWith("n:ok:"))!.data! });
    await handleText(k.ctx, { ...SELLER, text: await k.escrow.addressAt(9001) });
    const code = /start=d_([A-Za-z0-9_-]+)/.exec(lastText(k, SELLER.chatId))![1]!;
    await handleStart(k.ctx, { ...BUYER, param: `d_${code}` });
    await handleDealCallback(k.ctx, { ...BUYER, data: buttonsTo(k, BUYER.chatId).find((b) => b.data?.startsWith("d:acc:"))!.data! });
    // The typed address goes to the deal, not to the setup as a price.
    await handleText(k.ctx, { ...BUYER, text: "5000" });
    expect(all(k.ctx.db, "SELECT id FROM plans")).toHaveLength(0);
  });
});

describe("BOT-10: a channel with a new owner stops selling", () => {
  it("the creator's plans pause and the join request is left alone; the creator is told", async () => {
    const k = await world();
    recordPlanOwner(k.ctx, CH, "777");
    expect(await handleJoinRequest(k.ctx, { chatId: CH, userId: OTHER.userId, userChatId: OTHER.chatId, langCode: "en" })).toBe("checkout");
    k.tg.chats.get(CH)!.ownerId = "999";
    k.clock.advance(OWNER_CHECK_TTL_SEC);
    k.tg.calls.length = 0;
    expect(await handleJoinRequest(k.ctx, { chatId: CH, userId: "880002", userChatId: "880002", langCode: "en" })).toBe("ignored");
    expect(all<{ active: number }>(k.ctx.db, "SELECT active FROM plans").every((p) => p.active === 0)).toBe(true);
    expect(k.tg.sentTo("880002")).toHaveLength(0);
    expect(ops(k, "approve")).toHaveLength(0);
    expect(lastText(k, "777")).toContain("другой владелец"); // DEFAULT_LANG ru
  });

  it("a plan made without the bot's setup (no creator) and an owner Telegram will not name keep working", async () => {
    const k = await world();
    k.tg.chats.get(CH)!.ownerId = "999";
    expect(await handleJoinRequest(k.ctx, { chatId: CH, userId: OTHER.userId, userChatId: OTHER.chatId, langCode: "en" })).toBe("checkout");
    recordPlanOwner(k.ctx, CH, "777");
    k.tg.chats.get(CH)!.ownerId = null;
    expect(await handleJoinRequest(k.ctx, { chatId: CH, userId: "880002", userChatId: "880002", langCode: "en" })).toBe("checkout");
  });
});

describe("AUTH-5: a pass token that starts with d_ still opens the pass", () => {
  it("/start binds the pass instead of treating it as a Kepil invite", async () => {
    const k = await world();
    const p = await createPass(k.ctx, { planSlug: "insider" });
    const token = `d_${p.token.slice(2)}`;
    run(k.ctx.db, "UPDATE passes SET token = ? WHERE id = ?", token, p.passId);
    await handleStart(k.ctx, { ...HOLDER, param: token });
    expect(passById(k.ctx, p.passId)!.tg_user_id).toBe(HOLDER.userId);
    expect(lastText(k, HOLDER.chatId)).not.toMatch(/invite|Kepil/i);
  });
});

describe("AUTH-1: 'Delete my data' for a pass held by a Telegram account", () => {
  it("the bare link over HTTP gets 401 and changes nothing; the bot's /forget deletes it for that account only", async () => {
    const k = await world();
    const p = await createPass(k.ctx, { planSlug: "insider", tgUserId: HOLDER.userId, tgUserChatId: HOLDER.chatId, joinRequest: true });
    k.watch.receive(p.number, Math.floor(ZAT / 2)); k.watch.mine(1);
    await pollWallet(k.ctx, "watch"); await settlePasses(k.ctx);
    const before = passById(k.ctx, p.passId)!;
    expect(before.status).toBe("partial");

    const app = createApp(k.ctx);
    const r = await app.request(`/api/passes/${p.token}/forget`, { method: "POST" }, { incoming: { socket: { remoteAddress: "1.2.3.4" } } });
    expect(r.status).toBe(401);
    expect(((await r.json()) as { error: { code: string } }).error.code).toBe("unauthorized");
    expect(passById(k.ctx, p.passId)).toEqual(before);
    expect(ops(k, "decline")).toHaveLength(0);

    await handleForget(k.ctx, OTHER);
    expect(lastText(k, OTHER.chatId)).toContain("no pass");
    await handleForgetCallback(k.ctx, { ...OTHER, data: `f:yes:${p.number}` });
    expect(lastText(k, OTHER.chatId)).toContain("not found");
    expect(passById(k.ctx, p.passId)!.tg_user_id).toBe(HOLDER.userId);

    await handleForget(k.ctx, HOLDER);
    const ask = buttonsTo(k, HOLDER.chatId).map((b) => b.data);
    expect(ask).toEqual([`f:ask:${p.number}`]);
    await handleForgetCallback(k.ctx, { ...HOLDER, data: ask[0]! });
    expect(lastText(k, HOLDER.chatId)).toContain("already paid"); // the credit it loses is named
    await handleForgetCallback(k.ctx, { ...HOLDER, data: `f:yes:${p.number}` });
    expect(lastText(k, HOLDER.chatId)).toContain("no longer linked");
    expect(passById(k.ctx, p.passId)!.tg_user_id).toBeNull();
    expect(passById(k.ctx, p.passId)!.credit_tiyn).toBe(before.credit_tiyn); // the books keep the amount
  });

  it("an active pass is not offered", async () => {
    const k = await world();
    await paidPass(k);
    await handleForget(k.ctx, HOLDER);
    expect(lastText(k, HOLDER.chatId)).toContain("no pass");
  });
});

describe("PRIV-7: hourly limits do not keep a plain hash of the Telegram id", () => {
  it("the key is keyed by a server secret, differs per secret, and rows older than an hour are swept", async () => {
    const U = { userId: "777", chatId: "777", langCode: "en" };
    const k = makeTestKit({ TELEGRAM_BOT_TOKEN: "111111:secret-one-xxxxxxxxxxxxxxxxxxxx" });
    await handleDealCommand(k.ctx, U);
    const key = all<{ key: string }>(k.ctx.db, "SELECT key FROM kv WHERE key LIKE 'dealstarts:%'")[0]!.key;
    expect(key).not.toBe(`dealstarts:${createHash("sha256").update("deal-starts:777").digest("hex").slice(0, 32)}`);
    expect(key).not.toContain("777");

    const k2 = makeTestKit({ TELEGRAM_BOT_TOKEN: "222222:secret-two-xxxxxxxxxxxxxxxxxxxx" });
    await handleDealCommand(k2.ctx, U);
    expect(all<{ key: string }>(k2.ctx.db, "SELECT key FROM kv WHERE key LIKE 'dealstarts:%'")[0]!.key).not.toBe(key);

    k.clock.advance(3601);
    expect(sweepHourlyLimits(k.ctx)).toBe(1);
    expect(kvGet(k.ctx.db, key)).toBeNull();
  });
});

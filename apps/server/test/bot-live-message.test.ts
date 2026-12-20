// The live pay message: one bot message per pass (and per deal side) that follows the payment, with the fake Telegram
// taught to return message ids and to edit. FakeTelegram itself cannot edit, so the older tests keep one message per
// event. Quiet steps are edits; news is a new message (it notifies) and the old one becomes a stub without buttons.
import { beforeEach, describe, expect, it } from "vitest";
import { Api, GrammyError } from "grammy";
import { makeTestKit, type TestKit } from "@qaqpa/core/testing";
import { FakeTelegram } from "@qaqpa/core/fake-telegram";
import type { TgButton } from "@qaqpa/core/ports";
import { all, kvGet, kvSet, one, run } from "@qaqpa/core/db";
import { enqueue } from "@qaqpa/core/common";
import { deliverOutbox } from "../src/bot/notifier.ts";
import { handleDealCallback, handleJoinRequest, handlePassCallback, handleStart } from "../src/bot/handlers.ts";
import { EDIT_SPACING_SEC, RECHECK_SEC, clip, liveEntry, liveTg, type EditResult, type LiveTelegramPort } from "../src/bot/live-message.ts";
import { createGrammyTelegram } from "../src/bot/telegram.ts";
import { LIVE_TEXTS } from "../src/bot/live-texts.ts";

interface Shown { chatId: string; text: string; buttons: TgButton[][] }

/** FakeTelegram plus message ids and edits. Sends still land in `calls`, so sentTo() counts new messages only. */
class LiveFakeTelegram extends FakeTelegram implements LiveTelegramPort {
  private nextId = 500;
  msgs = new Map<number, Shown>();
  edits: (Shown & { messageId: number; at: number })[] = [];
  editCalls = 0;
  /** Message ids Telegram no longer lets the bot edit (deleted by the user, or too old). */
  gone = new Set<number>();
  /** The next n edits (or tracked sends) throw like a 429. */
  failEdits = 0;
  failSends = 0;
  /** Edits answer "invalid" (Telegram refused the content). */
  invalid = false;
  /** approveJoinRequest answers this (false: the request was withdrawn or already handled). */
  approveOk = true;
  constructor(private clock: { now(): number }) { super(); }

  async approveJoinRequest(chatId: string, userId: string) { await super.approveJoinRequest(chatId, userId); return this.approveOk; }
  async sendTracked(chatId: string, text: string, opts?: { buttons?: TgButton[][] }) {
    if (this.failSends > 0) { this.failSends--; throw new Error("Too Many Requests: retry after 3"); }
    if (!(await this.sendMessage(chatId, text, opts))) return null;
    const id = this.nextId++;
    this.msgs.set(id, { chatId, text, buttons: opts?.buttons ?? [] });
    return id;
  }
  async editTracked(chatId: string, messageId: number, text: string, opts?: { buttons?: TgButton[][] }): Promise<EditResult> {
    this.editCalls++;
    if (this.failEdits > 0) { this.failEdits--; throw new Error("Too Many Requests: retry after 3"); }
    const m = this.msgs.get(messageId);
    if (!m || m.chatId !== chatId || this.gone.has(messageId)) return "gone";
    if (this.invalid) return "invalid";
    const buttons = opts?.buttons ?? [];
    if (m.text === text && JSON.stringify(m.buttons) === JSON.stringify(buttons)) return "unchanged";
    this.msgs.set(messageId, { chatId, text, buttons });
    this.edits.push({ chatId, messageId, text, buttons, at: this.clock.now() });
    return "ok";
  }
  /** What a message shows now. */
  shown(id: number): Shown { return this.msgs.get(id)!; }
}

const T0 = 1797674400;
const BUYER_TOK = "buyer-token-0123456789ab";
const SELLER_TOK = "seller-token-0123456789a";
let k: TestKit;
let tg: LiveFakeTelegram;

beforeEach(() => {
  k = makeTestKit({ DEFAULT_LANG: "en" });
  tg = new LiveFakeTelegram(k.clock);
  k.ctx.tg = tg;
});

const urls = (b: TgButton[][]) => b.flat().map((x) => x.url ?? x.data ?? `copy:${x.copy}`);
const sends = (chatId: string) => tg.sentTo(chatId);
const STUB = /^Pass no\. \d+ · "Club"\nUpdated below ↓$/;

function seedPlan(inviteLink: string | null = "https://t.me/+joinClub") {
  run(k.ctx.db, "INSERT INTO plans(id, slug, title, chat_id, invite_link, price_tiyn, period_sec, grace_sec, created_at) VALUES (1, 'club', 'Club', '-100500', ?, 500000, 2592000, 86400, ?)", inviteLink, T0);
}
const passId = () => one<{ id: number }>(k.ctx.db, "SELECT id FROM passes ORDER BY id DESC LIMIT 1")!.id;
const passToken = () => one<{ token: string }>(k.ctx.db, "SELECT token FROM passes ORDER BY id DESC LIMIT 1")!.token;
const passRef = () => ({ kind: "pass" as const, passId: passId() });
function passEvent(kind: "pass_seen" | "pass_activated" | "pass_partial", status: string) {
  run(k.ctx.db, "UPDATE passes SET status = ?, expires_at = ? WHERE id = ?", status, status === "active" ? T0 + 30 * 86400 : null, passId());
  enqueue(k.ctx, { kind, passId: passId() });
}
async function join(langCode = "en") {
  seedPlan();
  await handleJoinRequest(k.ctx, { chatId: "-100500", userId: "777", userChatId: "777", langCode });
  return liveEntry(k.ctx, passRef())!.messageId;
}

describe("live pass message", () => {
  it("waiting → Receiving… (an edit) → Paid · You're in (a new message, which notifies), the old one a stub", async () => {
    const a = await join();
    expect(sends("777")).toHaveLength(1);
    expect(urls(tg.shown(a).buttons)).toEqual([`http://localhost:3100/p/${passToken()}`, `p:chat:${passToken()}`]);

    k.clock.advance(20);
    passEvent("pass_seen", "seen");
    await deliverOutbox(k.ctx);
    let m = tg.shown(a);
    expect(m.text).toContain("Receiving… 0 of 1 block, about 75 s. I will let you in by myself.");
    expect(urls(m.buttons)).toEqual([`http://localhost:3100/p/${passToken()}`]); // no Pay any more
    expect(sends("777")).toHaveLength(1);

    k.clock.advance(60);
    passEvent("pass_activated", "active");
    await deliverOutbox(k.ctx);
    expect(tg.calls.some((c) => c.op === "approve" && c.userId === "777")).toBe(true);
    expect(sends("777")).toHaveLength(2); // the good news notifies
    const b = liveEntry(k.ctx, passRef())!.messageId;
    expect(b).not.toBe(a);
    m = tg.shown(b);
    expect(m.text).toMatch(/^✓ Paid · You're in\n"Club", pass no\. \d+, valid until 18\.01\.2027\.$/);
    expect(m.buttons[0]).toEqual([{ text: "Open channel", url: "https://t.me/+joinClub" }]);
    expect(m.buttons[1]?.[0]?.url).toContain("/p/");
    expect(tg.shown(a).text).toMatch(STUB);
    expect(tg.shown(a).buttons).toEqual([]); // one message with buttons in the chat

    // Once paid, the entry is only a marker against repeats, deleted a day later.
    expect(liveEntry(k.ctx, passRef())!.final).toBe(true);
    enqueue(k.ctx, { kind: "pass_activated", passId: passId() });
    k.clock.advance(10);
    await deliverOutbox(k.ctx);
    expect(sends("777")).toHaveLength(2);
    expect(tg.edits).toHaveLength(2); // Receiving…, the stub
    k.clock.advance(86400);
    await deliverOutbox(k.ctx);
    expect(liveEntry(k.ctx, passRef())).toBeNull();
  });

  it("a burst (seen and activated in one run) sends Paid once; the approval's copy change is an edit, not a second ping", async () => {
    const a = await join();
    k.clock.advance(10);
    passEvent("pass_seen", "seen");
    enqueue(k.ctx, { kind: "pass_activated", passId: passId() });
    run(k.ctx.db, "UPDATE passes SET status = 'active', expires_at = ? WHERE id = ?", T0 + 30 * 86400, passId());
    await deliverOutbox(k.ctx);
    expect(sends("777")).toHaveLength(2);
    const b = liveEntry(k.ctx, passRef())!.messageId;
    // Rendered from the current state: the seen row already says Paid (before the approval: "tap Open channel").
    expect(tg.shown(a).text).toMatch(STUB);
    k.clock.advance(EDIT_SPACING_SEC);
    await deliverOutbox(k.ctx);
    expect(tg.shown(b).text).toContain("✓ Paid · You're in");
    expect(sends("777")).toHaveLength(2);
    expect(all(k.ctx.db, "SELECT 1 FROM outbox WHERE sent_at IS NULL")).toHaveLength(0);
  });

  it("a quiet step inside the 3 s window waits in kv and the next run applies it; news does not wait", async () => {
    const a = await join();
    k.clock.advance(1); // under EDIT_SPACING_SEC after the pay message itself
    passEvent("pass_seen", "seen");
    await deliverOutbox(k.ctx);
    expect(tg.edits).toHaveLength(0);
    expect(liveEntry(k.ctx, passRef())!.dirty).toBe(true);
    k.clock.advance(1);
    await deliverOutbox(k.ctx);
    expect(tg.edits).toHaveLength(0); // still inside the window
    k.clock.advance(EDIT_SPACING_SEC);
    await deliverOutbox(k.ctx); // no rows: only the flush
    expect(tg.edits.map((e) => e.messageId)).toEqual([a]);
    expect(tg.shown(a).text).toContain("Receiving…");
    k.clock.advance(1);
    passEvent("pass_activated", "active");
    await deliverOutbox(k.ctx);
    expect(sends("777")).toHaveLength(2);
    expect(sends("777")[1]).toContain("✓ Paid");
  });

  it("pay-in-chat instructions become the live message; a pass linked with /start gets 'the channel button comes here'", async () => {
    const first = await join();
    await handlePassCallback(k.ctx, { userId: "777", chatId: "777", langCode: "en", data: `p:chat:${passToken()}` });
    const second = liveEntry(k.ctx, passRef())!.messageId;
    expect(second).not.toBe(first);
    expect(tg.shown(second).text).toMatch(/Send exactly/);

    // A pass bought on the web and linked with /start <token>: no join request, so no "I will let you in".
    run(k.ctx.db, "INSERT INTO passes(id, plan_id, addr_index, address, token, status, created_at, updated_at) VALUES (50, 1, 5050, 'u', 'web-pass-token-0123456', 'awaiting', ?, ?)", T0, T0);
    await handleStart(k.ctx, { userId: "888", chatId: "888", langCode: "en", param: "web-pass-token-0123456" });
    const bound = liveEntry(k.ctx, { kind: "pass", passId: 50 })!;
    k.clock.advance(10);
    run(k.ctx.db, "UPDATE passes SET status = 'seen' WHERE id = 50");
    enqueue(k.ctx, { kind: "pass_seen", passId: 50 });
    await deliverOutbox(k.ctx);
    expect(sends("888")).toHaveLength(1);
    expect(tg.shown(bound.messageId).text).toContain("Receiving… 0 of 1 block, about 75 s. The channel button comes here once it lands.");
    k.clock.advance(10);
    run(k.ctx.db, "UPDATE passes SET status = 'active', expires_at = ? WHERE id = 50", T0 + 86400 * 30);
    enqueue(k.ctx, { kind: "pass_activated", passId: 50 });
    await deliverOutbox(k.ctx);
    expect(sends("888")).toHaveLength(2);
    expect(sends("888")[1]).toBe("✓ Paid\n\"Club\", pass no. 5050, valid until 18.01.2027.\nTap \"Open channel\" to join the channel.");
  });

  it("'Pay right here' on a pass whose payment is already seen does not show the address again", async () => {
    const a = await join();
    k.clock.advance(10);
    passEvent("pass_seen", "seen");
    await deliverOutbox(k.ctx);
    await handlePassCallback(k.ctx, { userId: "777", chatId: "777", langCode: "en", data: `p:chat:${passToken()}` });
    expect(sends("777").at(-1)).toMatch(/I can see the payment/);
    expect(sends("777").some((s) => /Send exactly/.test(s))).toBe(false);
    expect(liveEntry(k.ctx, passRef())!.messageId).toBe(a);
  });

  it("no pay message on record: the first event sends one, the paid one comes as news", async () => {
    seedPlan();
    run(k.ctx.db, "INSERT INTO passes(id, plan_id, addr_index, address, token, tg_user_id, tg_user_chat_id, status, created_at, updated_at) VALUES (9, 1, 1009, 'u', 'tok-pass-nine-000000', '999', '999', 'seen', ?, ?)", T0, T0);
    enqueue(k.ctx, { kind: "pass_seen", passId: 9 });
    await deliverOutbox(k.ctx);
    expect(sends("999")).toHaveLength(1);
    expect(sends("999")[0]).toContain("Receiving…");
    const first = liveEntry(k.ctx, { kind: "pass", passId: 9 })!.messageId;
    k.clock.advance(5);
    run(k.ctx.db, "UPDATE passes SET status = 'active', expires_at = ? WHERE id = 9", T0 + 86400 * 30);
    enqueue(k.ctx, { kind: "pass_activated", passId: 9 });
    await deliverOutbox(k.ctx);
    expect(sends("999")).toHaveLength(2);
    expect(sends("999")[1]).toContain("✓ Paid");
    expect(tg.shown(first).text).toBe("Pass no. 1009 · \"Club\"\nUpdated below ↓");
  });

  it("falls back to a new message when the old one cannot be edited (deleted, too old)", async () => {
    const old = await join();
    tg.gone.add(old);
    k.clock.advance(10);
    passEvent("pass_seen", "seen");
    await deliverOutbox(k.ctx);
    expect(sends("777")).toHaveLength(2);
    expect(sends("777")[1]).toContain("Receiving…");
    const now = liveEntry(k.ctx, passRef())!.messageId;
    expect(now).not.toBe(old);
    k.clock.advance(10);
    passEvent("pass_activated", "active");
    await deliverOutbox(k.ctx);
    expect(sends("777")).toHaveLength(3);
    expect(sends("777")[2]).toContain("✓ Paid · You're in");
    expect(tg.shown(now).text).toMatch(STUB);
  });

  it("'message is not modified' is not an error: no new message, no retry", async () => {
    await join();
    k.clock.advance(10);
    passEvent("pass_seen", "seen");
    await deliverOutbox(k.ctx);
    // Lose the hash, so the notifier asks Telegram to edit to what the message already shows.
    const key = `live:p:${passId()}`;
    kvSet(k.ctx.db, key, JSON.stringify({ ...JSON.parse(kvGet(k.ctx.db, key)!), hash: "stale" }));
    k.clock.advance(10);
    enqueue(k.ctx, { kind: "pass_seen", passId: passId() });
    const before = tg.editCalls;
    await deliverOutbox(k.ctx);
    expect(tg.editCalls).toBe(before + 1);
    expect(sends("777")).toHaveLength(1);
    expect(all<{ attempts: number }>(k.ctx.db, "SELECT attempts FROM outbox").every((r) => r.attempts === 0)).toBe(true);
  });

  it("a failing edit (429, network) is never dropped: it waits in kv with backoff and lands later", async () => {
    const a = await join();
    k.clock.advance(10);
    passEvent("pass_seen", "seen");
    tg.failEdits = 7; // longer than the outbox's 5 attempts
    for (let n = 0; n < 7; n++) {
      await deliverOutbox(k.ctx);
      expect(liveEntry(k.ctx, passRef())).not.toBeNull();
      k.clock.advance(601);
    }
    expect(liveEntry(k.ctx, passRef())!.fails).toBe(7);
    await deliverOutbox(k.ctx);
    expect(tg.shown(a).text).toContain("Receiving…");
    expect(liveEntry(k.ctx, passRef())!.dirty).toBe(false);
    expect(sends("777")).toHaveLength(1);
  });

  it("a paid state whose send fails keeps trying, so the Pay button never stays on a paid pass", async () => {
    const a = await join();
    k.clock.advance(10);
    passEvent("pass_activated", "active");
    tg.failSends = 6;
    for (let n = 0; n < 6; n++) { await deliverOutbox(k.ctx); k.clock.advance(601); }
    expect(sends("777")).toHaveLength(1);
    expect(liveEntry(k.ctx, passRef())!.dirty).toBe(true);
    await deliverOutbox(k.ctx);
    expect(sends("777")).toHaveLength(2);
    expect(sends("777")[1]).toContain("✓ Paid · You're in");
    expect(tg.shown(a).buttons).toEqual([]);
  });

  it("an edit Telegram refuses for its content ('invalid') keeps the message and is not resent or retried", async () => {
    await join();
    tg.invalid = true;
    k.clock.advance(10);
    passEvent("pass_seen", "seen");
    await deliverOutbox(k.ctx);
    const calls = tg.editCalls;
    k.clock.advance(RECHECK_SEC);
    await deliverOutbox(k.ctx);
    expect(tg.editCalls).toBe(calls);
    expect(sends("777")).toHaveLength(1);
    expect(liveEntry(k.ctx, passRef())).not.toBeNull();
  });

  it("an approval Telegram refuses still shows Paid, with 'tap Open channel' copy, and the outbox does not retry", async () => {
    await join();
    tg.approveOk = false;
    k.clock.advance(10);
    passEvent("pass_activated", "active");
    await deliverOutbox(k.ctx);
    expect(sends("777")[1]).toBe("✓ Paid\n\"Club\", pass no. " + one<{ n: number }>(k.ctx.db, "SELECT addr_index AS n FROM passes")!.n + ", valid until 18.01.2027.\nTap \"Open channel\" to join the channel.");
    expect(one<{ p: number }>(k.ctx.db, "SELECT join_request_pending AS p FROM passes")!.p).toBe(0);
    expect(one<{ attempts: number; sent_at: number | null }>(k.ctx.db, "SELECT attempts, sent_at FROM outbox")).toMatchObject({ attempts: 0 });
  });

  it("partial: a new message in the payer's language that points at the buttons, not 'the same address'", async () => {
    const a = await join("ru"); // the bot's default is English here
    k.clock.advance(10);
    passEvent("pass_partial", "partial");
    await deliverOutbox(k.ctx);
    expect(sends("777")).toHaveLength(2);
    const b = liveEntry(k.ctx, passRef())!.messageId;
    expect(tg.shown(b).text).toMatch(/^Пропуск №\d+ · «Club»\nПришла часть платежа\. Нажмите «Доплатить» или «/);
    expect(tg.shown(b).text).not.toMatch(/тот же адрес/);
    expect(tg.shown(b).buttons.flat().map((x) => x.text)[0]).toBe("Доплатить");
    expect(tg.shown(a).text).toMatch(/Обновление ниже ↓$/);
    // Moved on before delivery: no "pay the rest" at all.
    k.clock.advance(10);
    run(k.ctx.db, "UPDATE passes SET status = 'seen' WHERE id = ?", passId());
    enqueue(k.ctx, { kind: "pass_partial", passId: passId() });
    await deliverOutbox(k.ctx);
    expect(sends("777")).toHaveLength(2);
    expect(tg.shown(b).text).toContain("Платёж идёт…");
  });

  it("the pass's live entry is forgotten when the pass is removed, even when the row is already gone", async () => {
    await join();
    const id = passId();
    enqueue(k.ctx, { kind: "pass_removed", passId: id, chatId: "-100500", tgUserId: "777", tgUserChatId: "777" });
    await deliverOutbox(k.ctx);
    expect(kvGet(k.ctx.db, `live:p:${id}`)).toBeNull();

    kvSet(k.ctx.db, "live:p:4242", JSON.stringify({ chat: "777", msg: 1, lang: "en", at: T0, edit: T0, hash: "x" }));
    enqueue(k.ctx, { kind: "pass_removed", passId: 4242, chatId: "-100500", tgUserId: "777", tgUserChatId: "777" });
    await deliverOutbox(k.ctx);
    expect(kvGet(k.ctx.db, "live:p:4242")).toBeNull();
  });

  it("an entry goes once its pass has no Telegram id (forgotten on the web, expired)", async () => {
    await join();
    run(k.ctx.db, "UPDATE passes SET tg_user_id = NULL, tg_user_chat_id = NULL WHERE id = ?", passId());
    await deliverOutbox(k.ctx);
    expect(kvGet(k.ctx.db, `live:p:${passId()}`)).toBeNull();
  });
});

// ---------------------------------------------------------------- deals
function seedDeal(kind: "service" | "tg_channel" = "service") {
  const terms = JSON.stringify({ kind, assetRef: kind === "tg_channel" ? "@demo_channel" : null, what: "Logo design, 3 files", priceZat: 5000000, deliverBy: T0 + 86400, acceptance: "buyer_confirms", lang: "en" });
  run(k.ctx.db, `INSERT INTO deals(id, seller_token, buyer_token, kind, terms_json, price_zat, fee_zat, created_by, seller_tg_id, buyer_tg_id, seller_accepted, buyer_accepted,
    seller_payout_ua, buyer_refund_ua, addr_index, address, status, pay_by, deliver_by, created_at, updated_at)
    VALUES (7, ?, ?, ?, ?, 5000000, 50000, 'seller', '1001', '2002', 1, 1, 'utest1seller', 'utest1buyer', 2001, 'utest1escrowaddr', 'awaiting_payment', ?, ?, ?, ?)`,
    SELLER_TOK, BUYER_TOK, kind, terms, T0 + 3600, T0 + 86400, T0, T0);
}
const S = { kind: "deal" as const, dealId: 7, role: "seller" as const };
const B = { kind: "deal" as const, dealId: 7, role: "buyer" as const };
async function step(status: string, kind: Parameters<typeof enqueue>[1]["kind"] | null, extra = "") {
  k.clock.advance(5);
  run(k.ctx.db, `UPDATE deals SET status = ?${extra} WHERE id = 7`, status);
  if (kind) enqueue(k.ctx, { kind, dealId: 7, txid: "" } as Parameters<typeof enqueue>[1]);
  await deliverOutbox(k.ctx);
}
async function accepted() {
  seedDeal();
  enqueue(k.ctx, { kind: "deal_accepted", dealId: 7 });
  await deliverOutbox(k.ctx);
}
const shownS = () => tg.shown(liveEntry(k.ctx, S)!.messageId);
const shownB = () => tg.shown(liveEntry(k.ctx, B)!.messageId);
function receipt(txid: string, zat: number, confirmations: number) {
  run(k.ctx.db, "INSERT INTO receipts(wallet, txid, vout, deal_id, zat, confirmations, seen_at) VALUES ('escrow', ?, 0, 7, ?, ?, ?)", txid, zat, confirmations, T0);
}

describe("live deal messages", () => {
  it("awaiting → receiving → held → delivered → payout sending → released: quiet steps edit, news is a new message", async () => {
    await accepted();
    const b1 = liveEntry(k.ctx, B)!.messageId;
    expect(shownB().text).toMatch(/^Kepil no\. 7 · Logo design, 3 files\nPay 0\.05 TAZ by \d\d\.\d\d\.\d{4} \d\d:\d\d\. Kepil holds the money until the deal is done\.$/);
    expect(shownB().text).not.toContain("utest1escrowaddr"); // the address only when asked
    expect(urls(shownB().buttons)).toEqual([`http://localhost:3100/d/${BUYER_TOK}`, `d:pay:${BUYER_TOK}`]);
    expect(shownB().buttons[0]![0]!.text).toBe("Pay 0.05 TAZ");
    expect(shownS().text).toContain("Waiting for the buyer to pay 0.05 TAZ");

    run(k.ctx.db, "INSERT INTO events(ts, type, deal_id) VALUES (?, 'payment_seen', 7)", T0);
    await step("awaiting_payment", "deal_payment_seen");
    expect(shownB().text).toContain("Receiving… 0 of 1 block, about 75 s.");
    expect(liveEntry(k.ctx, B)!.messageId).toBe(b1);
    expect(shownS().text).toContain("Receiving…");

    await step("in_progress", "deal_funded");
    expect(shownB().text).toContain("Held by Kepil: 0.05 TAZ");
    expect(shownS().text).toContain("Do the work by");
    expect(shownS().buttons[0]).toEqual([{ text: "Delivered", data: `d:dlv:${SELLER_TOK}` }]);
    expect(sends("1001")).toHaveLength(2); // news for both: the money is held
    expect(sends("2002")).toHaveLength(2);
    expect(tg.shown(b1).text).toBe("Kepil no. 7 · Logo design, 3 files\nUpdated below ↓");

    await step("delivered", "deal_delivered", `, accept_by = ${T0 + 7200}`);
    expect(shownB().buttons[0]!.map((x) => x.data)).toEqual([`d:rcv:${BUYER_TOK}`, `d:prb:${BUYER_TOK}`]);
    expect(shownS().text).toContain("Marked as delivered");
    expect(shownS().buttons.flat().some((x) => x.data?.startsWith("d:dlv"))).toBe(false); // Delivered button gone
    expect(sends("2002")).toHaveLength(3); // the buyer must confirm: news
    expect(sends("1001")).toHaveLength(2); // the seller did it: an edit

    k.clock.advance(5);
    await handleDealCallback(k.ctx, { userId: "2002", chatId: "2002", langCode: "en", data: `d:rcv:${BUYER_TOK}` });
    await deliverOutbox(k.ctx); // no outbox row for "verified": the handler marked both messages
    expect(shownB().text).toContain("Confirmed. Payout sending…");
    expect(shownB().buttons.flat().some((x) => x.data?.startsWith("d:rcv"))).toBe(false);
    expect(shownS().text).toContain("Payout sending…");
    expect(sends("1001")).toHaveLength(3); // news for the seller
    expect(sends("2002")).toHaveLength(4); // the handler's own reply only

    run(k.ctx.db, "INSERT INTO deal_payouts(deal_id, kind, to_ua, zat, memo, status, txid, created_at) VALUES (7, 'release', 'utest1seller', 4950000, 'Kepil 7 release', 'confirmed', 'ab12cd34', ?)", T0);
    await step("released", "deal_released");
    expect(shownS().text).toMatch(/Released · Payout sent\nTransaction ID: ab12cd34$/);
    expect(shownB().text).toContain("Transaction ID: ab12cd34");
    expect(sends("1001")).toHaveLength(4);
    expect(sends("2002")).toHaveLength(5);
    expect(liveEntry(k.ctx, S)!.final).toBe(true);
    k.clock.advance(RECHECK_SEC * 4);
    const edits = tg.edits.length;
    enqueue(k.ctx, { kind: "deal_released", dealId: 7, txid: "" } as Parameters<typeof enqueue>[1]);
    await deliverOutbox(k.ctx); // a repeated event and the re-check: nothing new
    expect(tg.edits).toHaveLength(edits);
    expect(sends("1001")).toHaveLength(4);
  });

  it("refund: a refund starting is news for both sides, the seller told to hand nothing over (MONEY-1); Refunded is news", async () => {
    await accepted();
    expect(sends("2002")).toHaveLength(1);
    expect(sends("1001")).toHaveLength(1);
    await step("refunding", "deal_refund_started");
    expect(shownB().text).toContain("Refund sending…");
    expect(shownS().text).toContain("Refund sending…");
    expect(shownS().text).toContain("do not hand anything over");
    expect(shownB().text).not.toContain("do not hand anything over");
    expect(sends("2002")).toHaveLength(2); // a new message, not a silent edit
    expect(sends("1001")).toHaveLength(2);
    k.clock.advance(RECHECK_SEC);
    await deliverOutbox(k.ctx); // the re-check: nothing new
    expect(sends("2002")).toHaveLength(2);
    run(k.ctx.db, "INSERT INTO deal_payouts(deal_id, kind, to_ua, zat, memo, status, txid, created_at) VALUES (7, 'refund', 'utest1buyer', 4990000, 'Kepil 7 refund', 'confirmed', 'feed99', ?)", T0);
    await step("refunded", "deal_refunded");
    expect(shownB().text).toMatch(/Your money is back: 0\.0499 TAZ sent to your refund address \(utest1buyer\)/);
    expect(shownB().text).toMatch(/Nothing else to do\.\nTransaction ID: feed99$/);
    expect(shownS().text).toMatch(/Refunded to the buyer: 0\.0499 TAZ\nTransaction ID: feed99$/);
    expect(sends("2002")).toHaveLength(3);
    expect(sends("1001")).toHaveLength(3);
  });

  it("BOT-6: other admins left after the hand-over: both sides hear it once, with how many remain", async () => {
    seedDeal("tg_channel");
    run(k.ctx.db, "UPDATE deals SET status = 'awaiting_transfer' WHERE id = 7");
    enqueue(k.ctx, { kind: "deal_seller_still_admin", dealId: 7, others: 2 });
    await deliverOutbox(k.ctx);
    expect(sends("1001").at(-1)).toContain("besides the buyer and the bot (2)");
    expect(sends("2002").at(-1)).toContain("you own the channel now");
    expect(sends("2002").at(-1)).toContain("(2)");
  });

  it("expiry is news for both sides", async () => {
    await accepted();
    await step("expired", "deal_expired");
    expect(sends("1001").at(-1)).toContain("Time ran out");
    expect(sends("2002").at(-1)).toContain("Time ran out");
  });

  it("a dispute the buyer opens is news for the seller only; both messages say it is disputed", async () => {
    await accepted();
    await step("disputed", "deal_disputed", `, dispute_json = '{"buyer":"files missing","at":1}'`);
    expect(shownS().text).toContain("Disputed");
    expect(shownB().text).toContain("Disputed");
    expect(sends("1001")).toHaveLength(2);
    expect(sends("2002")).toHaveLength(1);
  });

  it("the channel seller's held message carries the transfer steps", async () => {
    seedDeal("tg_channel");
    enqueue(k.ctx, { kind: "deal_accepted", dealId: 7 });
    await deliverOutbox(k.ctx);
    await step("awaiting_transfer", "deal_funded");
    expect(shownS().text).toContain("Hand the channel to the buyer by");
    expect(shownS().text).toContain("Transfer ownership");
    expect(sends("1001")).toHaveLength(2);
  });

  it("an underpaid deal shows what is left and tells the buyer; more money on its way shows Receiving…", async () => {
    await accepted();
    receipt("tx-part", 2000000, 1);
    run(k.ctx.db, "UPDATE deals SET funded_zat = 2000000 WHERE id = 7");
    k.clock.advance(RECHECK_SEC);
    await deliverOutbox(k.ctx);
    expect(shownB().text).toContain("Part of the payment arrived: 0.02 TAZ of 0.05 TAZ. Send the remaining 0.03 TAZ by");
    expect(shownB().buttons[0]![0]!.text).toBe("Pay the rest");
    expect(sends("2002")).toHaveLength(2);
    expect(sends("1001")).toHaveLength(1);
    receipt("tx-rest", 3000000, 0);
    k.clock.advance(RECHECK_SEC);
    await deliverOutbox(k.ctx);
    expect(shownB().text).toContain("Receiving…");
    expect(sends("2002")).toHaveLength(2);
  });

  it("'Pay right here' shows the amount left and the address, to the buyer only, and not once money is on its way", async () => {
    await accepted();
    await handleDealCallback(k.ctx, { userId: "2002", chatId: "2002", langCode: "en", data: `d:pay:${BUYER_TOK}` });
    const pay = tg.calls.at(-1) as { text: string; buttons: TgButton[][] };
    expect(pay.text).toContain("Send exactly 0.05 TAZ by");
    expect(pay.text).toContain("utest1escrowaddr");
    expect(urls(pay.buttons)).toEqual(["copy:0.05", "copy:utest1escrowaddr", `http://localhost:3100/d/${BUYER_TOK}`]);

    await handleDealCallback(k.ctx, { userId: "1001", chatId: "1001", langCode: "en", data: `d:pay:${SELLER_TOK}` });
    expect(sends("1001").at(-1)).not.toContain("utest1escrowaddr");
    await handleDealCallback(k.ctx, { userId: "1001", chatId: "1001", langCode: "en", data: `d:pay:${BUYER_TOK}` });
    expect(sends("1001").at(-1)).not.toContain("utest1escrowaddr");

    receipt("tx-all", 5000000, 0);
    await handleDealCallback(k.ctx, { userId: "2002", chatId: "2002", langCode: "en", data: `d:pay:${BUYER_TOK}` });
    expect(sends("2002").at(-1)).toContain("the payment is on its way");
  });

  it("a side whose message is gone gets a new one", async () => {
    await accepted();
    tg.gone.add(liveEntry(k.ctx, B)!.messageId);
    run(k.ctx.db, "INSERT INTO events(ts, type, deal_id) VALUES (?, 'payment_seen', 7)", T0);
    await step("awaiting_payment", "deal_payment_seen");
    expect(sends("2002")).toHaveLength(2);
    expect(sends("2002")[1]).toContain("Receiving…");
    expect(sends("1001")).toHaveLength(1);
  });

  it("a side that loses its Telegram id loses its entry; the other side keeps its own", async () => {
    await accepted();
    run(k.ctx.db, "UPDATE deals SET buyer_tg_id = NULL WHERE id = 7");
    await deliverOutbox(k.ctx);
    expect(liveEntry(k.ctx, B)).toBeNull();
    expect(liveEntry(k.ctx, S)).not.toBeNull();
  });

  it("long 'what' is cut by characters, never inside an emoji", () => {
    const lone = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;
    for (let n = 70; n < 85; n++) expect(lone.test(clip("a".repeat(n) + "😀".repeat(10), 80))).toBe(false);
    expect(Array.from(clip("😀".repeat(100), 80))).toHaveLength(80);
  });

  it("Russian and Kazakh copy exists for every live text", () => {
    const keys = Object.keys(LIVE_TEXTS.en);
    for (const lang of ["ru", "kk"] as const) {
      expect(Object.keys(LIVE_TEXTS[lang]).sort()).toEqual([...keys].sort());
      for (const key of keys) {
        const vars = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
        expect(vars(LIVE_TEXTS[lang][key as keyof typeof LIVE_TEXTS.en]), `${lang} ${key}`).toEqual(vars(LIVE_TEXTS.en[key as keyof typeof LIVE_TEXTS.en]));
      }
    }
  });
});

describe("a port without edits keeps one message per event", () => {
  it("FakeTelegram is not live; the notifier sends as before", async () => {
    const plain = makeTestKit({ DEFAULT_LANG: "en" });
    expect(liveTg(plain.ctx.tg)).toBeNull();
    expect(liveTg(tg)).not.toBeNull();
  });
});

// ---------------------------------------------------------------- the grammY adapter
describe("grammY port: tracked send and edit", () => {
  type Call = { m: string; chat: number | string; id?: number; text: string; other: { reply_markup?: { inline_keyboard: unknown[][] } } };
  function fakeApi(onEdit: () => void = () => {}) {
    const calls: Call[] = [];
    const api = {
      sendMessage: async (chat: number | string, text: string, other: Call["other"]) => { calls.push({ m: "send", chat, text, other }); return { message_id: 42 }; },
      editMessageText: async (chat: number | string, id: number, text: string, other: Call["other"]) => { calls.push({ m: "edit", chat, id, text, other }); onEdit(); return true; },
    } as unknown as Api;
    return { api, calls };
  }
  const err = (code: number, description: string) => new GrammyError("call failed", { ok: false, error_code: code, description }, "editMessageText", {});

  it("returns the message id, and local links go into the text on send and on edit", async () => {
    const { api, calls } = fakeApi();
    const port = createGrammyTelegram(api, "qaqpa_bot");
    const buttons = [[{ text: "Pass page", url: "http://localhost:3100/p/tok" }], [{ text: "Open channel", url: "https://t.me/+abc" }]];
    expect(await port.sendTracked("777", "Waiting", { buttons })).toBe(42);
    expect(calls[0]!.text).toBe("Waiting\n\nPass page: http://localhost:3100/p/tok");
    expect(calls[0]!.other.reply_markup!.inline_keyboard).toEqual([[{ text: "Open channel", url: "https://t.me/+abc" }]]);
    expect(await port.editTracked("777", 42, "Paid", { buttons })).toBe("ok");
    expect(calls[1]).toMatchObject({ m: "edit", chat: 777, id: 42, text: "Paid\n\nPass page: http://localhost:3100/p/tok" });
    expect(calls[1]!.other.reply_markup!.inline_keyboard).toEqual([[{ text: "Open channel", url: "https://t.me/+abc" }]]);
  });

  it("an edit with no buttons sends an empty keyboard, which removes the old one", async () => {
    const { api, calls } = fakeApi();
    await createGrammyTelegram(api, "qaqpa_bot").editTracked("777", 42, "Receiving…");
    expect(calls[0]!.other.reply_markup).toEqual({ inline_keyboard: [] });
  });

  it("'not modified' → unchanged; deleted, blocked or chat gone → gone; a bad button → invalid; 429 throws", async () => {
    const edit = async (e: Error) => createGrammyTelegram(fakeApi(() => { throw e; }).api, "qaqpa_bot").editTracked("777", 42, "x");
    expect(await edit(err(400, "Bad Request: message is not modified: specified new message content and reply markup are exactly the same"))).toBe("unchanged");
    expect(await edit(err(400, "Bad Request: message to edit not found"))).toBe("gone");
    expect(await edit(err(400, "Bad Request: message can't be edited"))).toBe("gone");
    expect(await edit(err(400, "Bad Request: chat not found"))).toBe("gone");
    expect(await edit(err(403, "Forbidden: bot was blocked by the user"))).toBe("gone");
    expect(await edit(err(400, "Bad Request: BUTTON_URL_INVALID"))).toBe("invalid");
    await expect(edit(err(429, "Too Many Requests: retry after 5"))).rejects.toThrow(/429/);
  });

  it("a refused tracked send returns null", async () => {
    const api = { sendMessage: async () => { throw err(403, "Forbidden: bot was blocked by the user"); } } as unknown as Api;
    expect(await createGrammyTelegram(api, "qaqpa_bot").sendTracked("777", "x")).toBeNull();
  });
});

describe("grammY port: channel admins (G19)", () => {
  const err = (code: number, description: string) => new GrammyError("call failed", { ok: false, error_code: code, description }, "getChatAdministrators", {});
  const member = (id: number, status = "administrator") => ({ status, user: { id } });
  function adminsApi(answer: () => unknown[]) {
    const calls: (number | string)[] = [];
    const api = {
      getMe: async () => ({ id: 1 }),
      getChatAdministrators: async (chat: number | string) => { calls.push(chat); return answer(); },
    } as unknown as Api;
    return { api, calls };
  }

  it("lists every admin's id as text", async () => {
    const { api, calls } = adminsApi(() => [member(2002, "creator"), member(1001), member(1)]);
    expect(await createGrammyTelegram(api, "qaqpa_bot").getChatAdminIds("-100500")).toEqual(["2002", "1001", "1"]);
    expect(calls).toEqual([-100500]);
  });

  it("refused (bot removed, chat gone) is null, 'unknown'; 429 or a network error throws", async () => {
    const port = (e: Error) => createGrammyTelegram(adminsApi(() => { throw e; }).api, "qaqpa_bot");
    expect(await port(err(400, "Bad Request: chat not found")).getChatAdminIds("-100500")).toBeNull();
    expect(await port(err(403, "Forbidden: bot was kicked from the channel chat")).getChatAdminIds("-100500")).toBeNull();
    await expect(port(err(429, "Too Many Requests: retry after 5")).getChatAdminIds("-100500")).rejects.toThrow(/429/);
    await expect(port(new Error("socket hang up")).getChatAdminIds("-100500")).rejects.toThrow(/socket/);
  });

  it("the owner check's list answers the admin check that follows it, once, for the same channel only", async () => {
    let admins = [member(2002, "creator"), member(1001), member(1)];
    const { api, calls } = adminsApi(() => admins);
    const port = createGrammyTelegram(api, "qaqpa_bot");
    expect(await port.getChatOwner("-100500")).toEqual({ ownerId: "2002", botIsAdmin: true });
    admins = [member(2002, "creator"), member(1)];
    expect(await port.getChatAdminIds("-100500")).toEqual(["2002", "1001", "1"]); // the same moment as the owner check
    expect(calls).toHaveLength(1);
    expect(await port.getChatAdminIds("-100500")).toEqual(["2002", "1"]); // used once: the next call asks Telegram
    await port.getChatOwner("-100500");
    expect(await port.getChatAdminIds("-100777")).toEqual(["2002", "1"]); // another channel: asked afresh
    expect(calls).toEqual([-100500, -100500, -100500, -100777]);
  });
});

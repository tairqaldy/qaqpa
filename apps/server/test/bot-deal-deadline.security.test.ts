// Follow-ups of the 20 Dec security review in the bot's deal flow: MONEY-1 (a deadline that became too close by the
// address step goes back to the deadline question), offers too close to their deadline to accept (no Accept button,
// cancelled with a reason), and core refusals shown in the user's language.
import { describe, expect, it } from "vitest";
import { makeTestKit, type TestKit } from "@qaqpa/core/testing";
import { all, one } from "@qaqpa/core/db";
import { dealById, dealDeadlines } from "@qaqpa/core/deals";
import { createPass, createPlan } from "@qaqpa/core/passes";
import { pollWallet } from "@qaqpa/core/receipts";
import { quoteZat } from "@qaqpa/core/money";
import { t } from "@qaqpa/core/texts";
import { handleConvCallback, handleDealCallback, handleDealCommand, handleForgetCallback, handleStart, handleText } from "../src/bot/handlers.ts";
import { deliverOutbox } from "../src/bot/notifier.ts";

const H = 3600;
const S = { userId: "1001", chatId: "1001", langCode: "ru" };
const B = { userId: "2002", chatId: "2002", langCode: "ru" };
const lastSend = (k: TestKit, chat: string) => {
  const c = k.tg.calls.filter((x) => x.op === "send" && x.chatId === chat).at(-1);
  return c && c.op === "send" ? c : undefined;
};
const lastText = (k: TestKit, chat: string) => lastSend(k, chat)?.text ?? "";
const buttons = (k: TestKit, chat: string) => (lastSend(k, chat)?.buttons ?? []).flat().map((b) => b.data ?? b.url ?? "");
const draft = (k: TestKit, deliverBy: number) =>
  k.ai.answers.push(JSON.stringify({ kind: "service", asset_ref: null, what: "Logo", price_zec: "0.05", deliver_by: new Date(deliverBy * 1000).toISOString(), acceptance: "buyer_confirms", missing: [] }));
const okButton = (k: TestKit) => buttons(k, S.chatId).find((d) => d.startsWith("n:ok:"))!;

/** The seller's /deal up to the terms card. */
async function toCard(k: TestKit, deliverBy: number) {
  await handleDealCommand(k.ctx, S);
  await handleConvCallback(k.ctx, { ...S, data: "n:role:seller" });
  draft(k, deliverBy);
  await handleText(k.ctx, { ...S, text: "Логотип за 0.05 ZEC" });
}
/** The seller's /deal to the share link; returns the invite code. */
async function offer(k: TestKit, deliverBy: number): Promise<string> {
  await toCard(k, deliverBy);
  await handleConvCallback(k.ctx, { ...S, data: okButton(k) });
  await handleText(k.ctx, { ...S, text: await k.escrow.addressAt(9001) });
  const code = /start=d_([A-Za-z0-9_-]+)/.exec(lastText(k, S.chatId))?.[1];
  expect(code).toBeTruthy();
  return code!;
}

describe("MONEY-1: the bot's /deal flow around the minimum deadline", () => {
  it("the card asks for a deadline 4 hours out (3 plus a margin for the address step), in the user's language", async () => {
    const k = makeTestKit();
    await toCard(k, k.clock.now() + 3 * H); // createDeal's own minimum: no time left for the next two steps
    expect(lastText(k, S.chatId)).toContain("Не раньше чем через 4 ч");
    expect(okButton(k)).toBeUndefined();
  });

  it("a deadline that became too close by the address goes back to the deadline question, and a new one makes the deal", async () => {
    const k = makeTestKit({ ESCROW_PAY_WINDOW_SEC: 1800 }); // createDeal: 2.5 h; the card: 3 h
    await toCard(k, k.clock.now() + 3 * H);
    k.clock.advance(29 * 60);
    await handleConvCallback(k.ctx, { ...S, data: okButton(k) });
    k.clock.advance(29 * 60); // 2 h 2 min left: createDeal refuses it
    await handleText(k.ctx, { ...S, text: await k.escrow.addressAt(9001) });
    expect(all(k.ctx.db, "SELECT id FROM deals")).toHaveLength(0);
    expect(lastText(k, S.chatId)).toBe(t("ru", "deal.deadline_retry", { h: 3 }));

    draft(k, k.clock.now() + 24 * H);
    await handleText(k.ctx, { ...S, text: "завтра в это же время" }); // a new card, no new /deal
    await handleConvCallback(k.ctx, { ...S, data: okButton(k) });
    await handleText(k.ctx, { ...S, text: await k.escrow.addressAt(9001) });
    expect(all(k.ctx.db, "SELECT id FROM deals")).toHaveLength(1);
  });
});

describe("an offer too close to its deadline to pay and then deliver", () => {
  it("the invitee gets no Accept button; the deadline job cancels it and both sides hear why, in Russian", async () => {
    const k = makeTestKit();
    const code = await offer(k, k.clock.now() + 4 * H + 10 * 60);
    k.clock.advance(H + 45 * 60); // 2 h 25 min left: under 30 min to pay plus the 2 h hand-over reserve
    await handleStart(k.ctx, { ...B, param: `d_${code}` });
    expect(lastText(k, B.chatId)).toContain("уже нельзя принять");
    expect(buttons(k, B.chatId).some((d) => d.startsWith("d:acc:"))).toBe(false);

    dealDeadlines(k.ctx);
    const d = one<{ id: number }>(k.ctx.db, "SELECT id FROM deals")!;
    expect(dealById(k.ctx, d.id)!.status).toBe("cancelled");
    expect(JSON.parse(one<{ payload: string }>(k.ctx.db, "SELECT payload FROM outbox WHERE kind = 'deal_cancelled'")!.payload)).toMatchObject({ reason: "too_late" });
    await deliverOutbox(k.ctx);
    expect(k.tg.sentTo(S.chatId).some((m) => m === t("ru", "deal.cancelled_too_late", { id: d.id }))).toBe(true);
  });

  it("an Accept button shown while there was time is refused in the user's language once there is not", async () => {
    const k = makeTestKit();
    const code = await offer(k, k.clock.now() + 4 * H + 10 * 60);
    k.clock.advance(30 * 60);
    await handleStart(k.ctx, { ...B, param: `d_${code}` });
    const acc = buttons(k, B.chatId).find((d) => d.startsWith("d:acc:"))!;
    expect(acc).toBeTruthy();
    k.clock.advance(H + 15 * 60);
    await handleDealCallback(k.ctx, { ...B, data: acc });
    expect(lastText(k, B.chatId)).toContain("уже нельзя принять");
    await handleText(k.ctx, { ...B, text: await k.escrow.addressAt(9002) }); // no address step was opened
    expect(dealById(k.ctx, one<{ id: number }>(k.ctx.db, "SELECT id FROM deals")!.id)!.status).toBe("offered");
  });

  it("an offer with time left still shows Accept (the demo's deliverBy now + 6 h too)", async () => {
    const k = makeTestKit();
    const code = await offer(k, k.clock.now() + 6 * H);
    k.clock.advance(H);
    await handleStart(k.ctx, { ...B, param: `d_${code}` });
    expect(buttons(k, B.chatId).some((d) => d.startsWith("d:acc:"))).toBe(true);
    dealDeadlines(k.ctx);
    expect(all(k.ctx.db, "SELECT id FROM deals WHERE status = 'offered'")).toHaveLength(1);
  });
});

describe("core refusals reach bot users in their language", () => {
  it("/forget on a pass whose payment is confirming answers in Russian, not with the English core text", async () => {
    const k = makeTestKit();
    k.tg.addChat({ id: "-1001", title: "Insider KZ", username: null, ownerId: "777" });
    await createPlan(k.ctx, { slug: "insider", title: "Insider KZ", chatId: "-1001", priceTiyn: 200_000, periodSec: 30 * 86400, graceSec: 0, maxPeriods: 12 });
    const p = await createPass(k.ctx, { planSlug: "insider", tgUserId: B.userId, tgUserChatId: B.chatId });
    k.watch.receive(p.number, quoteZat(200_000, 678_870_000, 465_590_000)); // seen, not mined
    await pollWallet(k.ctx, "watch");
    await handleForgetCallback(k.ctx, { ...B, data: `f:yes:${p.number}` });
    expect(lastText(k, B.chatId)).toBe(t("ru", "forget.err_confirming"));
  });
});

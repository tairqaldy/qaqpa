// Pass findings of the 20 Dec security review, at the core: BOT-1 (one paid pass, one way in), BOT-2 (another pass for
// the same channel keeps the member), AUTH-1 (who may delete a pass held by a Telegram account) and AUTH-5 (a pass token
// never looks like a Kepil invite), BOT-10 (a channel with a new owner stops charging).
import { describe, expect, it, vi } from "vitest";
import * as common from "../src/common.ts";
import { makeTestKit, type TestKit } from "../src/testing.ts";
import {
  bindTelegram, checkPassInviteJoin, createPass, createPlan, FORGET_REFUSED_TELEGRAM, forgetPass, getPassDTO, holdsOtherAccess, newQuote,
  OWNER_CHECK_TTL_SEC, PASS_INVITE_CAP, PASS_INVITE_LATE_JOIN_SEC, PASS_INVITE_REUSE_MIN_SEC, PASS_INVITE_TTL_SEC, PLAN_PAUSED, passById, passInviteKey,
  pauseHandedOverChannel, recordPlanOwner, runPassLifecycle, settlePasses,
} from "../src/passes.ts";
import { pollWallet } from "../src/receipts.ts";
import { all, kvGet, kvSet, run } from "../src/db.ts";
import { quoteZat } from "../src/money.ts";

const DAY = 86400;
const PRICE = 200_000;
const ZAT = quoteZat(PRICE, 678_870_000, 465_590_000);
const CH = "-1001";
const HOLDER = { userId: "770001", chatId: "770001" };

async function world(): Promise<TestKit> {
  const k = makeTestKit();
  await createPlan(k.ctx, { slug: "insider", title: "Insider KZ", chatId: CH, priceTiyn: PRICE, periodSec: 30 * DAY, graceSec: 2 * DAY, maxPeriods: 12 });
  return k;
}
async function paid(k: TestKit, planSlug = "insider", tg: { tgUserId?: string; tgUserChatId?: string } = {}) {
  const p = await createPass(k.ctx, { planSlug, ...tg });
  k.watch.receive(p.number, ZAT); k.watch.mine(1);
  await pollWallet(k.ctx, "watch"); await settlePasses(k.ctx);
  expect(passById(k.ctx, p.passId)!.status).toBe("active");
  return p;
}
const invites = (k: TestKit) => k.tg.calls.filter((c) => c.op === "invite").length;

describe("BOT-1: /start <pass link> lets one account in, not many", () => {
  it("five /start in a row make one invite and hand out the same link", async () => {
    const k = await world();
    const p = await paid(k);
    const links = new Set<string>();
    for (let i = 0; i < 5; i++) {
      const r = await bindTelegram(k.ctx, p.token, HOLDER);
      expect(r.via).toBe("invite");
      links.add(r.inviteLink!);
    }
    expect(invites(k)).toBe(1);
    expect(links.size).toBe(1);
    expect(JSON.parse(kvGet(k.ctx.db, passInviteKey(p.passId))!)).toMatchObject({ n: 1 });
    expect(kvGet(k.ctx.db, passInviteKey(p.passId))).not.toContain(HOLDER.userId); // no Telegram id in the kv row
  });

  it("an expired or spent invite is replaced, at most PASS_INVITE_CAP times; then the plan's join-request link", async () => {
    const k = await world();
    const p = await paid(k);
    const plan = all<{ invite_link: string }>(k.ctx.db, "SELECT invite_link FROM plans")[0]!;
    const seen = new Set<string>();
    for (let i = 0; i < PASS_INVITE_CAP; i++) {
      const r = await bindTelegram(k.ctx, p.token, HOLDER);
      expect(r.via).toBe("invite");
      seen.add(r.inviteLink!);
      k.clock.advance(PASS_INVITE_TTL_SEC); // the invite ran out unused
    }
    expect(seen.size).toBe(PASS_INVITE_CAP);
    const after = await bindTelegram(k.ctx, p.token, HOLDER);
    expect(after).toMatchObject({ via: "join_request", inviteLink: plan.invite_link });
    expect(invites(k)).toBe(PASS_INVITE_CAP);
  });

  it("an account already in the channel gets no invite", async () => {
    const k = await world();
    const p = await paid(k);
    k.tg.inChat.add(`${CH}|${HOLDER.userId}`);
    const r = await bindTelegram(k.ctx, p.token, HOLDER);
    expect(r.via).toBe("member");
    expect(invites(k)).toBe(0);
  });

  it("a pass's invite used by another account is an intruder; the bound account is ok; the invite is spent either way", async () => {
    const k = await world();
    const p = await paid(k);
    const { inviteLink } = await bindTelegram(k.ctx, p.token, HOLDER);
    expect(checkPassInviteJoin(k.ctx, { chatId: CH, userId: "999", inviteLink: inviteLink! })).toEqual({ verdict: "intruder", passId: p.passId });
    expect(JSON.parse(kvGet(k.ctx.db, passInviteKey(p.passId))!).exp).toBe(0);
    // The next /start makes a new invite (the old one is spent), and the holder may use it.
    const again = await bindTelegram(k.ctx, p.token, HOLDER);
    expect(again.inviteLink).not.toBe(inviteLink);
    expect(checkPassInviteJoin(k.ctx, { chatId: CH, userId: HOLDER.userId, inviteLink: again.inviteLink! }).verdict).toBe("ok");
    expect(checkPassInviteJoin(k.ctx, { chatId: CH, userId: "999", inviteLink: "https://t.me/+someAdminLink" }).verdict).toBe("unknown");
    expect(all(k.ctx.db, "SELECT pass_id FROM events WHERE type = 'pass.invite_misused'")).toEqual([{ pass_id: p.passId }]);
  });

  it("expiry drops the pass's invite", async () => {
    const k = await world();
    const p = await paid(k);
    await bindTelegram(k.ctx, p.token, HOLDER);
    k.clock.t = passById(k.ctx, p.passId)!.expires_at! + 3 * DAY;
    runPassLifecycle(k.ctx);
    expect(passById(k.ctx, p.passId)!.status).toBe("expired");
    expect(kvGet(k.ctx.db, passInviteKey(p.passId))).toBeNull();
  });

  it("an invite made in grace ends with the pass's access, and the link is still known after expiry", async () => {
    const k = await world();
    const p = await paid(k);
    const end = passById(k.ctx, p.passId)!.expires_at! + 2 * DAY; // expires_at + grace
    k.clock.t = end - 20 * 60; // 20 minutes of grace left
    runPassLifecycle(k.ctx);
    expect(passById(k.ctx, p.passId)!.status).toBe("grace");
    const r = await bindTelegram(k.ctx, p.token, HOLDER);
    expect(r.via).toBe("invite");
    expect(r.inviteExpiresAt).toBe(end); // not now + 1 h
    expect(k.tg.calls.filter((c) => c.op === "invite").at(-1)).toMatchObject({ expireAt: end });

    k.clock.t = end + 1; // the pass expires while Telegram could still have taken the link a moment ago
    runPassLifecycle(k.ctx);
    expect(passById(k.ctx, p.passId)!.status).toBe("expired");
    // A join through it that the bot hears about now is still recognised as this pass's invite, so the account is removed.
    expect(checkPassInviteJoin(k.ctx, { chatId: CH, userId: HOLDER.userId, inviteLink: r.inviteLink! }).verdict).toBe("intruder");
  });

  it("an expired pass's invite stays on record until Telegram stops taking it, then the sweep drops it", async () => {
    const k = await world();
    const p = await paid(k);
    const { inviteLink, inviteExpiresAt } = await bindTelegram(k.ctx, p.token, HOLDER);
    // Expire the pass while its invite is live (an operator could shorten it; here the clock moves to the expiry run).
    run(k.ctx.db, "UPDATE passes SET expires_at = ? WHERE id = ?", k.clock.now() - 3 * DAY, p.passId);
    runPassLifecycle(k.ctx);
    expect(passById(k.ctx, p.passId)!.status).toBe("expired");
    expect(JSON.parse(kvGet(k.ctx.db, passInviteKey(p.passId))!).link).toBe(inviteLink);
    k.clock.t = inviteExpiresAt! + 1;
    runPassLifecycle(k.ctx);
    expect(kvGet(k.ctx.db, passInviteKey(p.passId))).not.toBeNull(); // a late update may still come
    expect(checkPassInviteJoin(k.ctx, { chatId: CH, userId: HOLDER.userId, inviteLink: inviteLink! }).verdict).toBe("intruder");
    k.clock.t = inviteExpiresAt! + PASS_INVITE_LATE_JOIN_SEC;
    runPassLifecycle(k.ctx);
    expect(kvGet(k.ctx.db, passInviteKey(p.passId))).toBeNull();
  });

  it("with minutes of access left there is no new direct invite: the join-request link instead", async () => {
    const k = await world();
    const p = await paid(k);
    k.clock.t = passById(k.ctx, p.passId)!.expires_at! + 2 * DAY - (PASS_INVITE_REUSE_MIN_SEC - 60);
    runPassLifecycle(k.ctx);
    const r = await bindTelegram(k.ctx, p.token, HOLDER);
    expect(r.via).toBe("join_request");
    expect(invites(k)).toBe(0);
  });
});

describe("BOT-2: another pass for the same channel keeps the member", () => {
  it("a monthly pass that ends next to an active lifetime pass enqueues no removal", async () => {
    const k = await world();
    await createPlan(k.ctx, { slug: "forever", title: "Insider KZ forever", chatId: CH, priceTiyn: PRICE, periodSec: null, graceSec: 0, maxPeriods: 1 });
    const tg = { tgUserId: HOLDER.userId, tgUserChatId: HOLDER.chatId };
    const monthly = await paid(k, "insider", tg);
    const life = await paid(k, "forever", tg);
    expect(holdsOtherAccess(k.ctx, CH, HOLDER.userId, monthly.passId)).toBe(true);
    expect(holdsOtherAccess(k.ctx, CH, "999", monthly.passId)).toBe(false);
    expect(life.passId).not.toBe(monthly.passId);
    k.clock.t = passById(k.ctx, monthly.passId)!.expires_at! + 3 * DAY;
    runPassLifecycle(k.ctx);
    expect(passById(k.ctx, monthly.passId)!.status).toBe("expired");
    expect(all(k.ctx.db, "SELECT id FROM outbox WHERE kind = 'pass_removed'")).toHaveLength(0);
  });

  it("without another pass the removal is enqueued as before", async () => {
    const k = await world();
    const monthly = await paid(k, "insider", { tgUserId: HOLDER.userId, tgUserChatId: HOLDER.chatId });
    k.clock.t = passById(k.ctx, monthly.passId)!.expires_at! + 3 * DAY;
    runPassLifecycle(k.ctx);
    expect(all(k.ctx.db, "SELECT id FROM outbox WHERE kind = 'pass_removed'")).toHaveLength(1);
  });
});

describe("AUTH-1: a pass held by a Telegram account is deleted only by that account", () => {
  const TG = { tgUserId: "770001", tgUserChatId: "770002", joinRequest: true };

  it("the bare link (HTTP) and another account are refused with unauthorized, and nothing changes", async () => {
    const k = await world();
    const p = await createPass(k.ctx, { planSlug: "insider", ...TG });
    const before = passById(k.ctx, p.passId);
    expect(() => forgetPass(k.ctx, p.token, "link")).toThrowError(expect.objectContaining({ code: "unauthorized", message: FORGET_REFUSED_TELEGRAM }));
    expect(() => forgetPass(k.ctx, p.token, { tgUserId: "999" })).toThrowError(expect.objectContaining({ code: "unauthorized" }));
    expect(passById(k.ctx, p.passId)).toEqual(before);
    expect(k.tg.calls.filter((c) => c.op === "decline")).toHaveLength(0);
  });

  it("the pass page data says when a Telegram account holds the pass, so the web can send people to /forget", async () => {
    const k = await world();
    const held = await createPass(k.ctx, { planSlug: "insider", ...TG });
    const free = await createPass(k.ctx, { planSlug: "insider" });
    expect((await getPassDTO(k.ctx, held.token))!.heldByTelegram).toBe(true);
    expect((await getPassDTO(k.ctx, free.token))!.heldByTelegram).toBe(false);
  });

  it("the account that holds it can; the bare link still deletes a pass no account holds", async () => {
    const k = await world();
    const bound = await createPass(k.ctx, { planSlug: "insider", ...TG });
    expect(forgetPass(k.ctx, bound.token, { tgUserId: TG.tgUserId })).toMatchObject({ already: false });
    const web = await createPass(k.ctx, { planSlug: "insider" });
    expect(forgetPass(k.ctx, web.token, "link")).toMatchObject({ already: false });
  });
});

describe("AUTH-5: a pass token never starts with d_", () => {
  it("createPass draws again when the token would look like a Kepil invite", async () => {
    const k = await world();
    const spy = vi.spyOn(common, "newToken").mockReturnValueOnce("d_AAAAAAAAAAAAAAAAAAAA");
    try {
      const p = await createPass(k.ctx, { planSlug: "insider" });
      expect(spy).toHaveBeenCalled();
      expect(p.token.startsWith("d_")).toBe(false);
    } finally { spy.mockRestore(); }
  });
});

describe("BOT-10: a channel with another owner than its creator stops charging", () => {
  it("new passes and renewals are refused once Telegram names a new owner, and the plans are paused", async () => {
    const k = await world();
    k.tg.addChat({ id: CH, title: "Insider KZ", username: null, ownerId: "777" });
    recordPlanOwner(k.ctx, CH, "777"); // setup.ts records who set the channel's plans up
    const p = await createPass(k.ctx, { planSlug: "insider" });
    await expect(newQuote(k.ctx, p.token, 1)).resolves.toBeTruthy();

    k.tg.chats.get(CH)!.ownerId = "999"; // sold
    k.clock.advance(OWNER_CHECK_TTL_SEC); // the last check that found the owner is reused for a minute
    await expect(newQuote(k.ctx, p.token, 1)).rejects.toMatchObject({ code: "conflict", message: PLAN_PAUSED });
    expect(all<{ active: number }>(k.ctx.db, "SELECT active FROM plans")).toEqual([{ active: 0 }]);
    await expect(createPass(k.ctx, { planSlug: "insider" })).rejects.toMatchObject({ code: "not_found" });
    expect(all(k.ctx.db, "SELECT type FROM events WHERE type = 'plans.paused_new_owner'")).toHaveLength(1);
  });

  it("no owner on record for the channel (API or demo plans) or no owner from Telegram: unchanged", async () => {
    const k = await world();
    k.tg.addChat({ id: CH, title: "Insider KZ", username: null, ownerId: "999" });
    await expect(createPass(k.ctx, { planSlug: "insider" })).resolves.toBeTruthy();
    recordPlanOwner(k.ctx, CH, "777");
    k.tg.chats.get(CH)!.ownerId = null;
    await expect(createPass(k.ctx, { planSlug: "insider" })).resolves.toBeTruthy();
  });

  it("the instance's creator set up another channel: demo plans on a channel they do not own keep selling", async () => {
    const k = await world(); // plans on CH made by the demo seed or the API, no setup record
    k.tg.addChat({ id: CH, title: "Insider KZ", username: null, ownerId: "555" });
    kvSet(k.ctx.db, "creator_tg_id", "777"); // the creator's own channel is another one
    recordPlanOwner(k.ctx, "-1002", "777");
    await expect(createPass(k.ctx, { planSlug: "insider" })).resolves.toBeTruthy();
    expect(all<{ active: number }>(k.ctx.db, "SELECT active FROM plans")).toEqual([{ active: 1 }]);
  });

  it("asks Telegram at most once a minute while the owner is unchanged", async () => {
    const k = await world();
    k.tg.addChat({ id: CH, title: "Insider KZ", username: null, ownerId: "777" });
    recordPlanOwner(k.ctx, CH, "777");
    const spy = vi.spyOn(k.tg, "getChatOwner");
    for (let i = 0; i < 5; i++) await createPass(k.ctx, { planSlug: "insider" });
    expect(spy).toHaveBeenCalledTimes(1);
    k.clock.advance(OWNER_CHECK_TTL_SEC);
    await createPass(k.ctx, { planSlug: "insider" });
    expect(spy).toHaveBeenCalledTimes(2);
  });

  it("a channel that changed hands keeps its members: expiry removes nobody", async () => {
    const k = await world();
    const p = await paid(k, "insider", { tgUserId: HOLDER.userId, tgUserChatId: HOLDER.chatId });
    pauseHandedOverChannel(k.ctx, CH, "kepil_sale");
    expect(all<{ active: number }>(k.ctx.db, "SELECT active FROM plans")).toEqual([{ active: 0 }]);
    k.clock.t = passById(k.ctx, p.passId)!.expires_at! + 3 * DAY;
    runPassLifecycle(k.ctx);
    expect(passById(k.ctx, p.passId)!.status).toBe("expired");
    expect(all(k.ctx.db, "SELECT id FROM outbox WHERE kind = 'pass_removed'")).toHaveLength(0);
    expect(all(k.ctx.db, "SELECT type FROM events WHERE type = 'plans.paused_kepil_sale'")).toHaveLength(1);
  });
});

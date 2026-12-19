// Creator onboarding inside Telegram: add the bot to a channel, pick a price and a period, get the join link.
// Plain functions over (ctx, plain input), like handlers.ts. Nothing here logs Telegram ids, tokens or addresses.
// Who may create plans: only the verified owner of the channel, and only one creator per instance (kv creator_tg_id).
import type { Ctx, TgButton } from "@qaqpa/core/ports";
import { AppError, newToken } from "@qaqpa/core/common";
import { kvGet, kvSet, one, run } from "@qaqpa/core/db";
import { createPlan, getPlan, recordPlanOwner } from "@qaqpa/core/passes";
import { fmtKzt, isDecimalPrice, parsePriceKzt, uniqueSlug } from "@qaqpa/core/onboarding";
import { langFromCode, t, type Lang, type TextKey } from "@qaqpa/core/texts";

const CONV_TTL_SEC = 30 * 60;
const PENDING_TTL_SEC = 24 * 3600; // the creator added the bot but never opened this chat
const DAY = 86400;
const PRICE_PRESETS = [1000, 2000, 5000];

export interface SetupInput { userId: string; chatId: string; langCode?: string }

// card: the id in the buttons of the prompt this step answers ("s:p:2000:<card>", "s:t:m:<card>"), so a button on an
// older prompt (another channel, an earlier price) cannot act on the current setup (BOT-9).
type SetupConv =
  | { step: "pending"; channelId: string; title: string; at: number }
  | { step: "price"; channelId: string; title: string; at: number; card: string }
  | { step: "price_typed"; channelId: string; title: string; at: number; card: string }
  | { step: "period"; channelId: string; title: string; priceKzt: number; at: number; card: string };
const newCard = () => newToken().slice(0, 8);

const states = new WeakMap<object, Map<string, SetupConv>>();
function convs(ctx: Ctx): Map<string, SetupConv> {
  let m = states.get(ctx.db);
  if (!m) { m = new Map(); states.set(ctx.db, m); }
  return m;
}
function liveConv(ctx: Ctx, userId: string): SetupConv | undefined {
  const c = convs(ctx).get(userId);
  if (!c) return undefined;
  if (c.at + (c.step === "pending" ? PENDING_TTL_SEC : CONV_TTL_SEC) < ctx.clock.now()) { convs(ctx).delete(userId); return undefined; }
  return c;
}
export function clearSetup(ctx: Ctx, userId: string): void { convs(ctx).delete(userId); }
export function hasSetup(ctx: Ctx, userId: string): boolean { return liveConv(ctx, userId) !== undefined; }

const lg = (ctx: Ctx, i: { langCode?: string }): Lang => langFromCode(i.langCode, ctx.cfg.DEFAULT_LANG);
const say = (ctx: Ctx, chatId: string, text: string, buttons?: TgButton[][]) =>
  ctx.tg.sendMessage(chatId, text, buttons ? { buttons } : undefined);
const btn = (text: string, data: string): TgButton => ({ text, data });

const creatorId = (ctx: Ctx) => kvGet(ctx.db, "creator_tg_id");
/** May this Telegram user be (or stay) the creator? CREATOR_TG_ID pins it; otherwise the first creator wins. */
function mayCreate(ctx: Ctx, userId: string): boolean {
  const pinned = ctx.cfg.CREATOR_TG_ID.trim();
  if (pinned && pinned !== userId) return false;
  const owner = creatorId(ctx);
  return !owner || owner === userId;
}
const hasActivePlan = (ctx: Ctx, channelId: string) => !!one(ctx.db, "SELECT 1 AS x FROM plans WHERE chat_id = ? AND active = 1", channelId);

/** The "add the bot as admin" deep link, with the rights this bot needs pre-ticked. */
export function startChannelLink(ctx: Ctx): string {
  return `https://t.me/${ctx.tg.botUsername()}?startchannel=setup&admin=invite_users+restrict_members+ban_users`;
}

function priceButtons(lang: Lang, card: string): TgButton[][] {
  return [PRICE_PRESETS.map((p) => btn(fmtKzt(p), `s:p:${p}:${card}`)), [btn(t(lang, "btn.price_other"), `s:p:other:${card}`)]];
}

/**
 * BOT-4: a paid plan only for a chat nobody can join without the bot: a channel with no public @username, or a public
 * group that routes every newcomer through a join request. A public channel lets anyone in for free. null: Telegram
 * would not say, which is refused too.
 */
async function isOpenToAll(ctx: Ctx, channelId: string): Promise<boolean> {
  const chat = await ctx.tg.getChatInfo(channelId).catch(() => null);
  if (!chat) return true;
  if (!chat.username) return false;
  return !(chat.type === "supergroup" && chat.joinByRequest === true);
}

// ---------------------------------------------------------------- step 1: the link
export async function handleSetupStart(ctx: Ctx, i: SetupInput): Promise<void> {
  const lang = lg(ctx, i);
  if (!mayCreate(ctx, i.userId)) { await say(ctx, i.chatId, t(lang, "setup.instance_taken")); return; }
  const pending = liveConv(ctx, i.userId);
  if (pending && (pending.step === "pending" || pending.step === "price")) {
    const card = newCard();
    convs(ctx).set(i.userId, { step: "price", channelId: pending.channelId, title: pending.title, at: ctx.clock.now(), card });
    await say(ctx, i.chatId, t(lang, "setup.ask_price", { title: pending.title }), priceButtons(lang, card));
    return;
  }
  await say(ctx, i.chatId, t(lang, "setup.intro"), [[{ text: t(lang, "btn.add_bot"), url: startChannelLink(ctx) }]]);
}

// ---------------------------------------------------------------- step 2: my_chat_member (the bot became an admin)
export interface BotAddedInput {
  channelId: string; title: string;
  fromId: string;               // who added the bot; the DM goes to this id (a private chat id equals the user id)
  langCode?: string;
  canInviteUsers: boolean; canRestrictMembers: boolean;
  wasAdmin?: boolean;           // the bot already was an admin: this is a rights edit
}

export async function handleBotAdded(ctx: Ctx, i: BotAddedInput): Promise<void> {
  const lang = lg(ctx, i);
  const dm = i.fromId;
  const info = await ctx.tg.getChatOwner(i.channelId);
  const isOwner = !!info.ownerId && info.ownerId === i.fromId;
  if (i.wasAdmin && !isOwner) return; // a non-owner admin edited the bot's rights: nothing to say
  if (!mayCreate(ctx, i.fromId)) { await say(ctx, dm, t(lang, "setup.instance_taken")); return; }
  if (!isOwner) { await say(ctx, dm, t(lang, "setup.not_owner")); return; }

  const missing: TextKey[] = [];
  if (!i.canInviteUsers) missing.push("setup.toggle.invite");
  if (!i.canRestrictMembers) missing.push("setup.toggle.restrict");
  if (missing.length) {
    await say(ctx, dm, t(lang, "setup.missing_rights", { toggle: missing.map((k) => t(lang, k)).join(", ") }));
    return;
  }

  const title = i.title.trim().slice(0, 120);
  if (await isOpenToAll(ctx, i.channelId)) { await say(ctx, dm, t(lang, "setup.make_private", { title })); return; }

  if (hasActivePlan(ctx, i.channelId)) {
    await say(ctx, dm, t(lang, "setup.already", { title: i.title }), [[btn(t(lang, "btn.add_plan"), `s:add:${i.channelId}`)]]);
    return;
  }

  const card = newCard();
  convs(ctx).set(i.fromId, { step: "price", channelId: i.channelId, title, at: ctx.clock.now(), card });
  const delivered = await say(ctx, dm, t(lang, "setup.ask_price", { title }), priceButtons(lang, card));
  if (!delivered) {
    // The creator never opened this chat: keep the setup for a day; /start resumes it.
    convs(ctx).set(i.fromId, { step: "pending", channelId: i.channelId, title, at: ctx.clock.now() });
    ctx.log.warn("setup prompt not delivered; waiting for the creator to open the bot");
  }
}

// ---------------------------------------------------------------- steps 3 and 4: price and period
async function askPeriod(ctx: Ctx, i: SetupInput, conv: { channelId: string; title: string }, priceKzt: number): Promise<void> {
  const lang = lg(ctx, i);
  const card = newCard();
  convs(ctx).set(i.userId, { step: "period", channelId: conv.channelId, title: conv.title, priceKzt, at: ctx.clock.now(), card });
  await say(ctx, i.chatId, t(lang, "setup.ask_period", { price: fmtKzt(priceKzt) }),
    [[btn(t(lang, "btn.monthly"), `s:t:m:${card}`), btn(t(lang, "btn.forever"), `s:t:f:${card}`)]]);
}

/** Typed text during setup. Returns true when the message was consumed (so the deal flow ignores it). */
export async function handleSetupText(ctx: Ctx, i: SetupInput & { text: string }): Promise<boolean> {
  const conv = liveConv(ctx, i.userId);
  if (!conv || conv.step !== "price_typed") return false;
  const lang = lg(ctx, i);
  const price = parsePriceKzt(i.text);
  if (price === null) { await say(ctx, i.chatId, t(lang, isDecimalPrice(i.text) ? "setup.bad_price_decimal" : "setup.bad_price")); return true; }
  await askPeriod(ctx, i, conv, price);
  return true;
}

/** Buttons "s:p:<kzt|other>:<card>", "s:t:<m|f>:<card>", "s:add:<channelId>", "s:prev:<slug>". */
export async function handleSetupCallback(ctx: Ctx, i: SetupInput & { data: string }): Promise<void> {
  const lang = lg(ctx, i);
  try {
    const [, action, arg, card] = i.data.split(":");
    if (action === "p") {
      const conv = liveConv(ctx, i.userId);
      if (!conv || conv.step === "period" || conv.step === "pending") { await say(ctx, i.chatId, t(lang, "setup.expired")); return; }
      if (!card || card !== conv.card) { await say(ctx, i.chatId, t(lang, "errors.stale_button")); return; }
      if (arg === "other") {
        convs(ctx).set(i.userId, { step: "price_typed", channelId: conv.channelId, title: conv.title, at: ctx.clock.now(), card: conv.card });
        await say(ctx, i.chatId, t(lang, "setup.ask_price_typed"));
        return;
      }
      const price = PRICE_PRESETS.includes(Number(arg)) ? Number(arg) : null;
      if (price === null) return;
      await askPeriod(ctx, i, conv, price);
    } else if (action === "t") {
      const conv = liveConv(ctx, i.userId);
      if (!conv || conv.step !== "period") { await say(ctx, i.chatId, t(lang, "setup.expired")); return; }
      if (!card || card !== conv.card) { await say(ctx, i.chatId, t(lang, "errors.stale_button")); return; }
      if (arg !== "m" && arg !== "f") return;
      await finishPlan(ctx, i, conv, arg === "f");
    } else if (action === "add") {
      if (creatorId(ctx) !== i.userId || !mayCreate(ctx, i.userId)) { await say(ctx, i.chatId, t(lang, "errors.not_yours")); return; }
      const row = one<{ title: string }>(ctx.db, "SELECT title FROM plans WHERE chat_id = ? ORDER BY id LIMIT 1", arg ?? "");
      if (!row) { await say(ctx, i.chatId, t(lang, "setup.expired")); return; }
      const next = newCard();
      convs(ctx).set(i.userId, { step: "price", channelId: arg!, title: row.title, at: ctx.clock.now(), card: next });
      await say(ctx, i.chatId, t(lang, "setup.add_prompt", { title: row.title }), priceButtons(lang, next));
    } else if (action === "prev") {
      if (creatorId(ctx) !== i.userId) { await say(ctx, i.chatId, t(lang, "errors.not_yours")); return; }
      const plan = getPlan(ctx, arg ?? "");
      if (!plan) { await say(ctx, i.chatId, t(lang, "setup.expired")); return; }
      const subscriberText = t(lang, "pass.join_dm", { title: plan.title, price: fmtKzt(Math.round(Number(plan.price.tiyn) / 100)) });
      await say(ctx, i.chatId, t(lang, "setup.preview", { text: subscriberText }));
    }
  } catch (e) {
    const text = e instanceof AppError ? t(lang, "errors.app", { message: e.message }) : t(lang, "errors.generic");
    if (!(e instanceof AppError)) ctx.log.error("bot setup failed", { error: e instanceof Error ? e.message.slice(0, 120) : "unknown" });
    await say(ctx, i.chatId, text).catch(() => false);
  }
}

// ---------------------------------------------------------------- step 5: create the plan and show the card
async function finishPlan(ctx: Ctx, i: SetupInput, conv: { channelId: string; title: string; priceKzt: number }, lifetime: boolean): Promise<void> {
  const lang = lg(ctx, i);
  // Every path ends here, so the channel is verified here: the caller owns it and the bot is still an admin.
  const info = await ctx.tg.getChatOwner(conv.channelId);
  if (!mayCreate(ctx, i.userId)) { convs(ctx).delete(i.userId); await say(ctx, i.chatId, t(lang, "setup.instance_taken")); return; }
  if (!info.ownerId || info.ownerId !== i.userId) { convs(ctx).delete(i.userId); await say(ctx, i.chatId, t(lang, "setup.not_owner")); return; }
  if (!info.botIsAdmin) {
    convs(ctx).delete(i.userId);
    await say(ctx, i.chatId, t(lang, "setup.missing_rights", { toggle: `${t(lang, "setup.toggle.invite")}, ${t(lang, "setup.toggle.restrict")}` }));
    return;
  }
  // Checked again here, where every path ends: the channel may have gone public since the bot was added (BOT-4).
  if (await isOpenToAll(ctx, conv.channelId)) {
    convs(ctx).delete(i.userId);
    await say(ctx, i.chatId, t(lang, "setup.make_private", { title: conv.title }));
    return;
  }
  // One creator per instance: claim it synchronously (no await between the check and the write).
  const claimed = !creatorId(ctx);
  if (claimed) kvSet(ctx.db, "creator_tg_id", i.userId);
  const rollback = () => { if (claimed) run(ctx.db, "DELETE FROM kv WHERE key = 'creator_tg_id'"); };

  let plan;
  try {
    const title = conv.title.trim().slice(0, 120);
    const slug = uniqueSlug(title, (s) => !!one(ctx.db, "SELECT 1 AS x FROM plans WHERE slug = ?", s));
    plan = await createPlan(ctx, {
      slug, title, chatId: conv.channelId, priceTiyn: conv.priceKzt * 100,
      periodSec: lifetime ? null : 30 * DAY, graceSec: lifetime ? 0 : 2 * DAY, maxPeriods: lifetime ? 1 : 12,
    });
  } catch (e) { rollback(); throw e; }
  convs(ctx).delete(i.userId);
  if (!plan.joinUrl) {
    // No join link (the bot lost its rights meanwhile): a plan nobody can use must not stay.
    run(ctx.db, "UPDATE plans SET active = 0 WHERE slug = ?", plan.slug);
    rollback();
    await say(ctx, i.chatId, t(lang, "setup.link_failed"));
    return;
  }
  // BOT-10: the channel's owner at setup; pausePlansIfOwnerChanged pauses its plans once Telegram names someone else.
  recordPlanOwner(ctx, conv.channelId, i.userId);
  await say(ctx, i.chatId,
    t(lang, "setup.card", {
      title: plan.title, price: fmtKzt(conv.priceKzt),
      period: t(lang, lifetime ? "setup.period.lifetime" : "setup.period.monthly"),
      link: plan.joinUrl,
    }),
    [[btn(t(lang, "btn.preview"), `s:prev:${plan.slug}`)], [btn(t(lang, "btn.add_plan"), `s:add:${conv.channelId}`)]]);
}

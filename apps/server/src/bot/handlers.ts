// Telegram update handlers as plain functions: (ctx, plain input). bot.ts wires grammY to them; tests call them with FakeTelegram.
// Replies go through ctx.tg. Nothing here logs Telegram ids, addresses or tokens.
import { createHash, createHmac } from "node:crypto";
import type { Ctx, TgButton } from "@qaqpa/core/ports";
import { AppError, enqueue, links, newToken } from "@qaqpa/core/common";
import { all, kvGet, kvSet, one, run, tx } from "@qaqpa/core/db";
import { dealFeeZat, tiynToKzt, zatToZec } from "@qaqpa/core/money";
import {
  bindTelegram, checkPassInviteJoin, createPass, forgetPass, FORGET_REFUSED_ACCESS, FORGET_REFUSED_CONFIRMING, FORGET_REFUSED_LIFETIME,
  FORGOTTEN_PREFIX, getPassDTO, passByToken, pausePlansIfOwnerChanged, PLAN_PAUSED, planOwnerKey,
} from "@qaqpa/core/passes";
import {
  acceptDeal, claimInvite, createDeal, DEAL_AT_LIMIT, DEAL_DEADLINE_PASSED, DEAL_NOT_OPEN, dealByToken, dealsForTelegramUser, declineDeal, confirmReceived,
  DEADLINE_TOO_CLOSE, DEAL_FORGET_REFUSED_OPEN, DEAL_FORGET_REFUSED_PAYOUT, DELIVERED_TOO_LATE, DEPOSIT_ADDRESS_REFUSED, forgetDealSide, isDeadlineTooCloseNew,
  confirmUsername, markDelivered, minDeadlineSec, openDispute, sameUsername, tooLateToAccept, USERNAME_MOVED, USERNAME_NOT_YOURS, type DealTerms,
} from "@qaqpa/core/deals";
import { secretKind } from "@qaqpa/core/seed-phrase";
import { draftDealTerms, draftMinDeadlineSec, recordDealAiRuns } from "@qaqpa/core/terms";
import type { DealRole } from "@qaqpa/core/dto";
import { fmtDateTime, langFromCode, t, type Lang, type TextKey } from "@qaqpa/core/texts";
import { ASSISTANT_PER_HOUR, assistantHint, forgetTalk, handleAssistant, handleAssistantChoice } from "./assistant.ts";
import { handleEsepCommand } from "./report-flow.ts";
import { oneLine } from "./clean.ts";
import { clearSetup, handleSetupStart, handleSetupText } from "./setup.ts";
import { markLiveDirty, renderDealPayInChat, sendLive } from "./live-message.ts";

const CONV_TTL_SEC = 30 * 60;
/** New /deal conversations per Telegram user in any hour, kept in kv so a restart does not reset it. */
const DEAL_LIMIT = 5;
const DEAL_WINDOW_SEC = 3600;
const DEAL_STARTS = { prefix: "dealstarts:", tag: "deal-starts:" };
/** Each message in the "text" step is one paid AI draft: at most this many per /deal conversation… */
const AI_DRAFTS_PER_CONV = 3;
/** …and per Telegram user in any hour, kept in kv so a restart does not reset it. */
const AI_DRAFTS_PER_HOUR = 6;
const AI_DRAFTS = { prefix: "aidrafts:", tag: "deal-drafts:" };
/** Messages to the assistant, per Telegram user in any hour (ASSISTANT_PER_HOUR). */
const AI_CHAT = { prefix: "aichat:", tag: "assistant:" };

/** username: from.username of this very update, without the "@"; what a username sale is proved with (F-DEAL-16). */
export interface Input { userId: string; chatId: string; langCode?: string; username?: string }

type Conv =
  | { step: "role"; at: number }
  | { step: "text"; role: DealRole; text: string; drafts: number; at: number; runIds?: number[] }
  // card: the id in the terms card's buttons ("n:ok:<card>"), so an older card's button cannot confirm a newer one (BOT-9).
  // text and drafts ride along, so a deadline that became too close by the address step goes back to the text step.
  | { step: "confirm"; role: DealRole; terms: DealTerms; drafts: number; at: number; runIds?: number[]; card: string; text?: string }
  | { step: "address"; role: DealRole; terms: DealTerms; at: number; runIds?: number[]; text?: string; drafts?: number }
  | { step: "accept_address"; token: string; at: number };

interface State { convs: Map<string, Conv> }
const states = new WeakMap<object, State>();
function state(ctx: Ctx): State {
  let s = states.get(ctx.db);
  if (!s) { s = { convs: new Map() }; states.set(ctx.db, s); }
  return s;
}

const lg = (ctx: Ctx, i: { langCode?: string }): Lang => langFromCode(i.langCode, ctx.cfg.DEFAULT_LANG);
const say = (ctx: Ctx, chatId: string, text: string, buttons?: TgButton[][]) =>
  ctx.tg.sendMessage(chatId, text, buttons ? { buttons } : undefined);
const btn = (text: string, data: string): TgButton => ({ text, data });

/**
 * Core refusals a bot user can meet, in the user's language. Core writes them in English for the HTTP API; anything not
 * listed here is shown as written (errors.app).
 */
function coreErrorText(ctx: Ctx, lang: Lang, e: AppError): string | null {
  if (isDeadlineTooCloseNew(e)) return t(lang, "deal.err_deadline_new", { h: Math.ceil(minDeadlineSec(ctx) / 3600) });
  const keys: Record<string, TextKey> = {
    [DEADLINE_TOO_CLOSE]: "deal.err_too_late",
    [DEAL_NOT_OPEN]: "deal.err_not_open",
    [DEAL_DEADLINE_PASSED]: "deal.err_deadline_passed",
    [DEAL_AT_LIMIT]: "deal.err_at_limit",
    [DEPOSIT_ADDRESS_REFUSED]: "deal.err_deposit_address",
    [DELIVERED_TOO_LATE]: "deal.err_delivered_too_late",
    [USERNAME_NOT_YOURS]: "deal.err_username_not_yours",
    [USERNAME_MOVED]: "deal.err_username_moved",
    [FORGET_REFUSED_CONFIRMING]: "forget.err_confirming",
    [FORGET_REFUSED_ACCESS]: "forget.err_access",
    [FORGET_REFUSED_LIFETIME]: "forget.err_lifetime",
    [PLAN_PAUSED]: "pass.err_paused",
  };
  const key = Object.hasOwn(keys, e.message) ? keys[e.message] : undefined;
  return key ? t(lang, key) : null;
}

/** Runs a handler and turns errors into a short reply. AppError messages are safe to show. */
async function guarded(ctx: Ctx, i: Input, fn: () => Promise<void>): Promise<void> {
  const lang = lg(ctx, i);
  try { await fn(); } catch (e) {
    let text: string;
    if (e instanceof AppError) {
      text = e.code === "unauthorized" ? t(lang, "errors.not_yours")
        : e.code === "not_found" ? t(lang, "errors.not_found")
        : coreErrorText(ctx, lang, e) ?? t(lang, "errors.app", { message: e.message });
    } else {
      ctx.log.error("bot handler failed", { error: e instanceof Error ? e.message.slice(0, 120) : "unknown" });
      text = t(lang, "errors.generic");
    }
    await say(ctx, i.chatId, text).catch(() => false);
  }
}

/**
 * The buyer of a funded username sale writes to the bot with the name set: the deal is confirmed and they are told.
 * Returns whether that happened, so a message sent only for this is not answered with the help text.
 */
async function usernameSeen(ctx: Ctx, i: Input): Promise<boolean> {
  const done = confirmUsername(ctx, { tgUserId: i.userId, username: i.username });
  for (const d of done) await say(ctx, i.chatId, t(lg(ctx, i), "deal.username_confirmed", { id: d.dealId, name: d.ref }));
  return done.length > 0;
}

/** The gap warning under the terms of a username sale, for whoever is about to agree to them; "" for other deals. */
const gapWarning = (lang: Lang, terms: Pick<DealTerms, "kind" | "assetRef">) =>
  (terms.kind === "tg_username" ? `\n\n${t(lang, "deal.username_gap", { name: terms.assetRef ?? "" })}` : "");

// ---------------------------------------------------------------- 1. join requests on a paid channel
interface PlanRow { id: number; slug: string; title: string; chat_id: string; invite_link: string | null; price_tiyn: number; active: number }
interface PassLite { id: number; token: string; status: string; addr_index: number; expires_at: number | null; title?: string }

const short = (e: unknown) => (e instanceof Error ? e.message.slice(0, 120) : "unknown");

/**
 * BOT-10 (passes.ts pausePlansIfOwnerChanged): false once the channel has another owner than the one who set its plans up
 * (or was sold through Kepil); its plans are then paused, and that person is told the first time.
 */
async function channelStillCreators(ctx: Ctx, chatId: string): Promise<boolean> {
  const r = await pausePlansIfOwnerChanged(ctx, chatId);
  if (!r) return true;
  if (r.paused) {
    ctx.log.warn("the channel has a new owner: its plans are paused", { plans: r.paused });
    const creator = kvGet(ctx.db, planOwnerKey(chatId)) ?? kvGet(ctx.db, "creator_tg_id"); // who set the plans up
    if (creator) await say(ctx, creator, t(ctx.cfg.DEFAULT_LANG, "setup.paused_new_owner", { title: r.title ?? "" })).catch(() => false);
  }
  return false;
}

/** This account's newest pass that gives access to the channel, on any of its plans (BOT-2). */
function accessPass(ctx: Ctx, chatId: string, userId: string): PassLite | undefined {
  return one<PassLite>(ctx.db,
    `SELECT p.id, p.token, p.status, p.addr_index, p.expires_at, pl.title FROM passes p JOIN plans pl ON pl.id = p.plan_id
      WHERE pl.chat_id = ? AND p.tg_user_id = ? AND p.status IN ('active', 'grace') ORDER BY p.id DESC LIMIT 1`, chatId, userId);
}

/**
 * chat_join_request: DM the checkout link. Returns "ignored" when the chat has no active plan (the request stays pending
 * for the creator), when the channel changed hands (BOT-10), and when the checkout could not be made or sent (BOT-8: the
 * request is then declined, so the person can ask again, and told why when a DM gets through).
 */
export async function handleJoinRequest(ctx: Ctx, i: { chatId: string; userId: string; userChatId: string; inviteLink?: string | null; langCode?: string }): Promise<"checkout" | "welcome_back" | "ignored"> {
  const plans = all<PlanRow>(ctx.db, "SELECT * FROM plans WHERE chat_id = ? AND active = 1 ORDER BY id", i.chatId);
  const plan = (plans.length > 1 && i.inviteLink ? plans.find((p) => p.invite_link === i.inviteLink) : undefined) ?? plans[0];
  if (!plan) return "ignored";
  if (!(await channelStillCreators(ctx, i.chatId))) return "ignored";
  const lang = lg(ctx, i);
  const dm = i.userChatId;

  // A pass that gives access to this channel, on any plan, whichever link the request came through: approve at once.
  const access = accessPass(ctx, i.chatId, i.userId);
  if (access) {
    // updated_at: a join request is activity, so retention keeps the Telegram ids (runRetention, RETENTION_PARTIAL_DAYS).
    run(ctx.db, "UPDATE passes SET tg_user_chat_id = ?, join_request_pending = 1, updated_at = ? WHERE id = ?", dm, ctx.clock.now(), access.id);
    const approved = await ctx.tg.approveJoinRequest(i.chatId, i.userId);
    run(ctx.db, "UPDATE passes SET join_request_pending = 0 WHERE id = ?", access.id);
    if (!approved) return "ignored"; // the request is gone (withdrawn, or already answered)
    await say(ctx, dm, t(lang, "pass.rejoin", { title: access.title ?? plan.title, number: access.addr_index }),
      [[{ text: t(lang, "btn.pass_page"), url: links.pass(ctx, access.token) }]]);
    return "welcome_back";
  }

  // The same person asking again (request expired, left and came back): reuse their unpaid or part-paid pass.
  const existing = one<PassLite>(ctx.db,
    "SELECT id, token, status, addr_index, expires_at FROM passes WHERE plan_id = ? AND tg_user_id = ? AND status != 'expired' ORDER BY id DESC LIMIT 1", plan.id, i.userId);
  let passId: number | undefined;
  let ok = false;
  try {
    let token: string;
    if (existing) {
      token = existing.token;
      passId = existing.id;
      run(ctx.db, "UPDATE passes SET tg_user_chat_id = ?, join_request_pending = 1, updated_at = ? WHERE id = ?", dm, ctx.clock.now(), existing.id);
    } else {
      ({ token, passId } = await createPass(ctx, { planSlug: plan.slug, tgUserId: i.userId, tgUserChatId: dm, joinRequest: true }));
    }
    // The pay message is the pass's live message: the notifier edits it to "Receiving…" and then "Paid · You're in".
    ok = await sendLive(ctx, { kind: "pass", passId }, dm, t(lang, "pass.join_dm", { title: plan.title, price: `${tiynToKzt(plan.price_tiyn)} ₸` }),
      [[{ text: t(lang, "btn.pay"), url: links.pass(ctx, token) }], [btn(t(lang, "btn.pay_in_chat"), `p:chat:${token}`)]], lang);
  } catch (e) {
    ctx.log.warn("join request checkout failed", { error: short(e) });
  }
  if (!ok) {
    // BOT-8: a request left pending stops this account from asking again through the channel's link.
    if (passId !== undefined) run(ctx.db, "UPDATE passes SET join_request_pending = 0 WHERE id = ?", passId);
    if (!(await ctx.tg.declineJoinRequest(i.chatId, i.userId).catch(() => false))) ctx.log.warn("join request: decline after a failed checkout failed");
    await say(ctx, dm, t(lang, "pass.join_failed", { title: plan.title })).catch(() => false);
    return "ignored";
  }
  return "checkout";
}

/**
 * chat_member: someone joined. Through a pass's direct invite (passes.ts bindTelegram), only the account bound to that
 * pass may come in; anyone else is removed at once, unless they hold their own pass for the channel (BOT-1).
 */
export async function handleMemberJoined(ctx: Ctx, i: { chatId: string; userId: string; inviteLink: string | null }): Promise<"ok" | "removed" | "ignored"> {
  if (!i.inviteLink) return "ignored";
  const r = checkPassInviteJoin(ctx, { chatId: i.chatId, userId: i.userId, inviteLink: i.inviteLink });
  if (r.verdict === "unknown") return "ignored";
  if (r.verdict === "ok" || accessPass(ctx, i.chatId, i.userId)) return "ok";
  const res = await ctx.tg.removeMember(i.chatId, i.userId).catch(() => "refused" as const);
  ctx.log.warn("a pass invite was used by another account", { passId: r.passId, removal: res });
  // A refusal (or a 429, a network error) is not a removal: the outbox tries again with backoff, as for an expired pass
  // (notifier.ts, BOT-3), without the "your pass ended" DM. The id is held in the outbox row only until it is done.
  if (res === "refused" && r.passId !== null) {
    enqueue(ctx, { kind: "pass_removed", passId: r.passId, chatId: i.chatId, tgUserId: i.userId, tgUserChatId: null, intruder: true });
  }
  return "removed";
}

// ---------------------------------------------------------------- pay inside Telegram
/** "p:chat:<token>": the exact amount and the pass address in the chat, with copy buttons. Only for the pass's own user. */
export async function handlePassCallback(ctx: Ctx, i: Input & { data: string }): Promise<void> {
  await guarded(ctx, i, async () => {
    const lang = lg(ctx, i);
    const [, action, token] = i.data.split(":");
    if (action !== "chat" || !token) return;
    const row = passByToken(ctx, token);
    if (!row || row.tg_user_id !== i.userId) throw new AppError("unauthorized", "Not your pass.");
    const pass = await getPassDTO(ctx, token);
    if (!pass) throw new AppError("not_found", "Pass not found.");
    if (pass.status === "active" || pass.status === "grace") {
      await say(ctx, i.chatId, t(lang, "pass.already_paid", { number: pass.number }));
      return;
    }
    if (pass.status === "seen") {
      // The money is on its way: the address again would invite a second payment.
      await say(ctx, i.chatId, t(lang, "pass.seen", { number: pass.number }));
      return;
    }
    const zec = pass.remaining?.zec ?? pass.quote.zec;
    const until = Date.parse(pass.quote.expiresAt) / 1000;
    // The newest pay instructions become the pass's live message.
    await sendLive(ctx, { kind: "pass", passId: row.id }, i.chatId,
      t(lang, pass.remaining ? "pass.pay_in_chat_rest" : "pass.pay_in_chat", {
        zec, kzt: pass.quote.kzt, number: pass.number, address: pass.address, until: fmtDateTime(until).slice(11),
      }) + (pass.testnet ? "\n\n" + t(lang, "pass.testnet_note") : ""),
      [[{ text: t(lang, "btn.copy_amount"), copy: zec }, { text: t(lang, "btn.copy_address"), copy: pass.address }],
       [{ text: t(lang, "btn.pass_page"), url: links.pass(ctx, token) }]], lang);
  });
}

// ---------------------------------------------------------------- /start
export async function handleStart(ctx: Ctx, i: Input & { param?: string }): Promise<void> {
  await guarded(ctx, i, async () => {
    const lang = lg(ctx, i);
    const param = (i.param ?? "").trim();
    if ((await usernameSeen(ctx, i)) && !param) return;
    if (!/^[A-Za-z0-9_-]{8,64}$/.test(param)) {
      await ctx.tg.sendMessage(i.chatId, t(lang, "welcome.text") + escHtml(assistantHint(ctx, lang)), { buttons: mainMenu(ctx, lang), html: true });
      return;
    }
    // A Kepil invite is "d_" + 22 characters, a pass token 22: a pass token that happens to start with "d_" is still a pass (AUTH-5).
    if (param.startsWith("d_") && !passByToken(ctx, param)) { await openDealLink(ctx, i, param.slice(2)); return; }

    const bound = await bindTelegram(ctx, param, { userId: i.userId, chatId: i.chatId });
    const row = one<{ title: string }>(ctx.db, "SELECT plans.title AS title FROM passes JOIN plans ON plans.id = passes.plan_id WHERE passes.id = ?", bound.passId);
    const title = row?.title ?? "";
    const join = (link: string | null) => (link ? [[{ text: t(lang, "btn.join"), url: link }]] : undefined);
    if (bound.via === "member") {
      await say(ctx, i.chatId, t(lang, "pass.bind_member", { title }), join(bound.inviteLink));
    } else if (bound.via === "join_request") {
      await say(ctx, i.chatId, t(lang, "pass.bind_join_request", { title }), join(bound.inviteLink));
    } else if (bound.inviteLink) {
      // The link's own end (an hour at most, never past the pass's access): a reused link can have less left (BOT-1).
      await say(ctx, i.chatId, t(lang, "pass.bind_active", { title, until: fmtDateTime(bound.inviteExpiresAt ?? ctx.clock.now()) }), join(bound.inviteLink));
    } else {
      // Not paid yet: this message is the pass's live message, edited when the payment is seen and confirmed.
      await sendLive(ctx, { kind: "pass", passId: bound.passId }, i.chatId, t(lang, "pass.bind_pending", { title }),
        [[{ text: t(lang, "btn.pass_page"), url: links.pass(ctx, param) }]], lang);
    }
  });
}

// ---------------------------------------------------------------- deals: opening a link
/**
 * Checks that this Telegram user holds the side the token belongs to. Every side is bound to one account: the
 * creator's when the deal is made, the other side's when it opens the invite. Throws AppError("unauthorized").
 */
function side(ctx: Ctx, token: string, userId: string, role?: DealRole) {
  const r = dealByToken(ctx, token);
  if (!r) throw new AppError("not_found", "Deal not found");
  if (role && r.role !== role) throw new AppError("unauthorized", "Wrong side");
  const mine = r.role === "seller" ? r.deal.seller_tg_id : r.deal.buyer_tg_id;
  if (mine === null || mine !== userId) throw new AppError("unauthorized", "Not your side");
  return r;
}

/**
 * "d_<code>" from a share link. The code is the deal's single-use invite: the first account other than the creator
 * takes the side and is sent its own page and buttons here, in its private chat. The creator, a second account and
 * a closed offer are refused. A code that is not an invite is treated as the user's own side token.
 */
async function openDealLink(ctx: Ctx, i: Input, code: string): Promise<void> {
  const lang = lg(ctx, i);
  const c = claimInvite(ctx, code, i.userId);
  if (!c) { await showDealOffer(ctx, i, code); return; }
  if ("token" in c) { await showDealOffer(ctx, i, c.token); return; } // claimed now, or already this account's side
  const key: TextKey = c.status === "own_deal" ? "deal.invite_own" : c.status === "used" ? "deal.invite_used" : "deal.invite_closed";
  await say(ctx, i.chatId, t(lang, key, { id: c.dealId }));
}

async function showDealOffer(ctx: Ctx, i: Input, token: string): Promise<void> {
  const lang = lg(ctx, i);
  const { deal, role } = side(ctx, token, i.userId);
  const page = links.deal(ctx, token);
  const accepted = role === "seller" ? deal.seller_accepted : deal.buyer_accepted;
  if (deal.status !== "offered" || accepted) {
    await say(ctx, i.chatId, t(lang, "deal.accepted_you", { id: deal.id, pageLink: page }), [[{ text: t(lang, "btn.deal_page"), url: page }]]);
    return;
  }
  if (tooLateToAccept(ctx, deal)) {
    // No Accept button: acceptDeal would refuse it, and dealDeadlines cancels the offer and tells the creator.
    await say(ctx, i.chatId, t(lang, "deal.too_late_to_accept", { id: deal.id }), [[{ text: t(lang, "btn.deal_page"), url: page }]]);
    return;
  }
  const terms = JSON.parse(deal.terms_json) as DealTerms;
  await say(ctx, i.chatId,
    t(lang, "deal.accept_prompt", { id: deal.id, what: quotedWhat(terms.what, lang), price: zatToZec(deal.price_zat), deliverBy: fmtDateTime(terms.deliverBy), role: t(lang, `deal.role.${role}`) }) + gapWarning(lang, terms) + `\n\n${t(lang, "deal.custody_warning")}`,
    [[btn(t(lang, "btn.accept"), `d:acc:${token}`), btn(t(lang, "btn.decline"), `d:dec:${token}`)], [{ text: t(lang, "btn.deal_page"), url: page }]]);
}

/** A deal description on one line, without list bullets: what the bot stores and shows. */
export function cleanWhat(what: string): string {
  return oneLine(what).slice(0, 200);
}
/** cleanWhat in quotes, for the terms card and the other side's accept prompt. */
function quotedWhat(what: string, lang: Lang): string {
  const w = cleanWhat(what);
  return lang === "en" ? `"${w}"` : `«${w}»`;
}

// ---------------------------------------------------------------- deals: /deal conversation
const escHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/**
 * The main menu under /start and /help: the three things Qaqpa does, the deals that may need you, and the Mini App
 * (an https site only: Telegram opens nothing else as an app).
 */
function mainMenu(ctx: Ctx, lang: Lang): TgButton[][] {
  const rows: TgButton[][] = [
    [btn(t(lang, "btn.monetize"), "w:setup")],
    [btn(t(lang, "btn.make_deal"), "w:deal"), btn(t(lang, "btn.my_deals"), "w:deals")],
    [btn(t(lang, "btn.esep"), "w:esep"), btn(t(lang, "btn.how"), "w:how")],
  ];
  const base = ctx.cfg.PUBLIC_BASE_URL;
  // Mini App buttons need https. "Get a wallet" opens its three-step walkthrough (?open=start, lib/tg/nav.ts).
  if (base.startsWith("https://"))
    rows.push([
      { text: t(lang, "btn.wallet_start"), webApp: `${base}/tg?open=start` },
      { text: t(lang, "btn.open_app"), webApp: `${base}/tg` },
    ]);
  return rows;
}

/** /setup and the welcome's first button. Setup and a deal conversation never run at once: typed text would go to the wrong one (BOT-9). */
export async function handleSetupCommand(ctx: Ctx, i: Input): Promise<void> {
  state(ctx).convs.delete(i.userId);
  await handleSetupStart(ctx, i);
}

/** Main menu buttons: "w:setup", "w:deal", "w:deals", "w:esep", "w:how". */
export async function handleWelcomeCallback(ctx: Ctx, i: Input & { data: string }): Promise<void> {
  const action = i.data.split(":")[1];
  const lang = lg(ctx, i);
  if (action === "setup") await handleSetupCommand(ctx, i);
  else if (action === "deal") await handleDealCommand(ctx, i);
  else if (action === "deals") await handleDeals(ctx, i);
  else if (action === "esep") await handleEsepCommand(ctx, i);
  // After reading how it works, the next step is one tap away.
  else if (action === "how") await say(ctx, i.chatId, t(lang, "how.text"), [[btn(t(lang, "btn.monetize"), "w:setup")], [btn(t(lang, "btn.make_deal"), "w:deal")]]);
}

export async function handleDealCommand(ctx: Ctx, i: Input): Promise<void> {
  clearSetup(ctx, i.userId);
  const lang = lg(ctx, i);
  if (!takeHourlySlot(ctx, DEAL_STARTS, i.userId, DEAL_LIMIT)) { await say(ctx, i.chatId, t(lang, "deal.rate_limited")); return; }
  state(ctx).convs.set(i.userId, { step: "role", at: ctx.clock.now() });
  await say(ctx, i.chatId, t(lang, "deal.ask_role"), [[btn(t(lang, "btn.seller"), "n:role:seller"), btn(t(lang, "btn.buyer"), "n:role:buyer")]]);
}

export async function handleCancel(ctx: Ctx, i: Input): Promise<void> {
  state(ctx).convs.delete(i.userId);
  forgetTalk(ctx, i.userId);
  clearSetup(ctx, i.userId);
  await say(ctx, i.chatId, t(lg(ctx, i), "deal.cancel_ok"));
}

/**
 * The key for a Telegram id in the hourly limits: an HMAC under a server secret that is not in the database (the bot
 * token, else ADMIN_TOKEN). Telegram ids are few enough (about 10^10) to try them all against a plain hash, so a copy of
 * the database must not be enough to tell whose row is whose (PRIV-7).
 */
function rateKey(ctx: Ctx, kind: { prefix: string; tag: string }, userId: string): string {
  const secret = createHash("sha256").update(`qaqpa hourly limits\u0000${ctx.cfg.TELEGRAM_BOT_TOKEN || ctx.cfg.ADMIN_TOKEN}`).digest();
  return kind.prefix + createHmac("sha256", secret).update(`${kind.tag}${userId}`).digest("hex").slice(0, 32);
}

/** Deletes every hourly-limit row whose newest time is over an hour old (all kinds). Run on every use and at bot start. */
export function sweepHourlyLimits(ctx: Ctx): number {
  const since = ctx.clock.now() - DEAL_WINDOW_SEC;
  let n = 0;
  // The digits after the last comma are the newest time.
  for (const prefix of [DEAL_STARTS.prefix, AI_DRAFTS.prefix, AI_CHAT.prefix]) {
    n += run(ctx.db, "DELETE FROM kv WHERE substr(key, 1, ?) = ? AND CAST(substr(value, length(rtrim(value, '0123456789')) + 1) AS INTEGER) <= ?",
      prefix.length, prefix, since).changes;
  }
  return n;
}

/**
 * One use for this user if the last hour holds fewer than `limit` (a refused try is not counted). kv value: the
 * times, oldest first. The key is the prefix plus a keyed hash of the Telegram id (rateKey, never the id itself), and
 * rows whose newest time is over an hour old are removed. Survives a restart.
 */
function takeHourlySlot(ctx: Ctx, kind: { prefix: string; tag: string }, userId: string, limit: number): boolean {
  const now = ctx.clock.now();
  const since = now - DEAL_WINDOW_SEC;
  return tx(ctx.db, () => {
    sweepHourlyLimits(ctx);
    const key = rateKey(ctx, kind, userId);
    const recent = (kvGet(ctx.db, key) ?? "").split(",").map(Number).filter((x) => Number.isSafeInteger(x) && x > since);
    if (recent.length >= limit) return false;
    kvSet(ctx.db, key, [...recent, now].join(","));
    return true;
  });
}

function liveConv(ctx: Ctx, userId: string): Conv | "expired" | undefined {
  const s = state(ctx);
  const c = s.convs.get(userId);
  if (!c) return undefined;
  if (c.at + CONV_TTL_SEC < ctx.clock.now()) { s.convs.delete(userId); return "expired"; }
  return c;
}

/** What the assistant may start (assistant.ts): the same steps the commands and buttons start, with the same limits. */
function assistantHooks(ctx: Ctx, i: Input) {
  return {
    takeSlot: () => takeHourlySlot(ctx, AI_CHAT, i.userId, ASSISTANT_PER_HOUR),
    setupChannel: () => { state(ctx).convs.delete(i.userId); return handleSetupStart(ctx, i); },
    deleteData: () => handleForget(ctx, i),
    /** With a known side the person's own words go straight to the terms card; otherwise the bot asks for the side. */
    async startDeal(role: DealRole | null, words: string) {
      if (!role) { await handleDealCommand(ctx, i); return; }
      clearSetup(ctx, i.userId);
      if (!takeHourlySlot(ctx, DEAL_STARTS, i.userId, DEAL_LIMIT)) { await say(ctx, i.chatId, t(lg(ctx, i), "deal.rate_limited")); return; }
      state(ctx).convs.set(i.userId, { step: "text", role, text: "", drafts: 0, at: ctx.clock.now() });
      await handleText(ctx, { ...i, text: words });
    },
  };
}

/** "a:ok" | "a:no": whether the held message may go to the AI (assistant.ts). Not while a deal step waits for an answer. */
export async function handleAssistantCallback(ctx: Ctx, i: Input & { data: string }): Promise<void> {
  await guarded(ctx, i, async () => {
    const conv = liveConv(ctx, i.userId);
    const busy = conv && conv !== "expired" && conv.step !== "role";
    if (busy || !(await handleAssistantChoice(ctx, i, assistantHooks(ctx, i)))) await say(ctx, i.chatId, t(lg(ctx, i), "errors.stale_button"));
  });
}

/** Any non-command text message in a private chat. */
export async function handleText(ctx: Ctx, i: Input & { text: string }): Promise<void> {
  let seen = false;
  await guarded(ctx, i, async () => { seen = await usernameSeen(ctx, i); });
  if (await handleSetupText(ctx, i).catch(() => false)) return;
  await guarded(ctx, i, async () => {
    const lang = lg(ctx, i);
    const s = state(ctx);
    // Nothing is being asked right now: plain words go to the assistant (or, without a model, to the help text below).
    const step = s.convs.get(i.userId)?.step;
    if ((!step || step === "role") && await handleAssistant(ctx, i, assistantHooks(ctx, i))) return;

    const conv = liveConv(ctx, i.userId);
    if (conv === "expired") { await say(ctx, i.chatId, t(lang, "deal.expired_conversation")); return; }
    if (!conv || conv.step === "role" || conv.step === "confirm") { if (!seen) await say(ctx, i.chatId, t(lang, "start.help")); return; }
    const now = ctx.clock.now();

    if (conv.step === "text") {
      // With what was written before, so a phrase split over two answers is seen when it is joined. Nothing is sent, counted
      // or kept, the earlier words included: the person describes the deal again. draftDealTerms refuses it too.
      const secret = secretKind(`${conv.text}\n${i.text}`);
      if (secret) {
        s.convs.set(i.userId, { ...conv, text: "", at: now });
        await say(ctx, i.chatId, t(lang, secret === "seed" ? "deal.seed" : "deal.key"));
        return;
      }
      // Every draft is a paid AI call: cap them per conversation and per user per hour, counted before the call.
      if (conv.drafts >= AI_DRAFTS_PER_CONV) {
        s.convs.delete(i.userId);
        await say(ctx, i.chatId, t(lang, "deal.ai_cap_conversation", { n: AI_DRAFTS_PER_CONV }));
        return;
      }
      if (!takeHourlySlot(ctx, AI_DRAFTS, i.userId, AI_DRAFTS_PER_HOUR)) {
        s.convs.delete(i.userId);
        await say(ctx, i.chatId, t(lang, "deal.ai_cap_hour"));
        return;
      }
      const drafts = conv.drafts + 1;
      s.convs.set(i.userId, { ...conv, drafts, at: now });
      const text = (conv.text ? `${conv.text}\n` : "") + i.text.slice(0, 1000);
      let d: Awaited<ReturnType<typeof draftDealTerms>>;
      try {
        d = await draftDealTerms(ctx, { text, role: conv.role, lang });
      } catch (e) {
        // The server-wide AI budget for this hour is spent: end the conversation, like the per-user cap.
        if (!(e instanceof AppError && e.code === "rate_limited")) throw e;
        s.convs.delete(i.userId);
        await say(ctx, i.chatId, e.message);
        return;
      }
      // AI runs behind this deal's terms, kept in memory until the deal exists, then linked to it for the cost per deal.
      const runIds = d.aiRunId ? [...(conv.runIds ?? []), d.aiRunId] : (conv.runIds ?? []);
      const ready = d.missing.length === 0 && d.kind && d.what && d.priceZat != null && d.deliverBy != null && d.acceptance;
      if (!ready) {
        s.convs.set(i.userId, { ...conv, text, drafts, at: now, runIds });
        const questions = d.missing.length ? d.missing.map((q) => `• ${q}`).join("\n") : "• ?";
        await say(ctx, i.chatId, (d.offline ? t(lang, "deal.ai_offline") + "\n\n" : "") + t(lang, "deal.missing", { questions }));
        return;
      }
      const terms: DealTerms = { kind: d.kind!, assetRef: d.assetRef, what: cleanWhat(d.what!), priceZat: d.priceZat!, deliverBy: d.deliverBy!, acceptance: d.acceptance!, lang };
      const card = newToken().slice(0, 8);
      s.convs.set(i.userId, { step: "confirm", role: conv.role, terms, drafts, at: now, runIds, card, text });
      const fee = dealFeeZat(terms.priceZat, ctx.cfg.ESCROW_FEE_BPS, ctx.cfg.ESCROW_MIN_FEE_ZAT);
      await say(ctx, i.chatId,
        (d.offline ? t(lang, "deal.ai_offline") + "\n\n" : "") + t(lang, "deal.terms_card", { what: quotedWhat(terms.what, lang), price: zatToZec(terms.priceZat), fee: zatToZec(fee), deliverBy: fmtDateTime(terms.deliverBy), acceptance: t(lang, `deal.acceptance.${terms.acceptance}` as TextKey) }) + gapWarning(lang, terms),
        [[btn(t(lang, "btn.confirm"), `n:ok:${card}`), btn(t(lang, "btn.edit"), `n:edit:${card}`)]]);
      return;
    }

    if (conv.step === "address") {
      const address = i.text.trim();
      let r: Awaited<ReturnType<typeof createDeal>>;
      try {
        r = await createDeal(ctx, { role: conv.role, tgUserId: i.userId, tgUsername: i.username, terms: conv.terms, address });
      } catch (e) {
        if (!isDeadlineTooCloseNew(e)) throw e;
        // The deadline on the card was fine then and is too close now: back to the text step with what was written,
        // so the next message (a new deadline) redoes the terms. Every retry here would fail the same way.
        s.convs.set(i.userId, { step: "text", role: conv.role, text: conv.text ?? "", drafts: conv.drafts ?? 0, at: now, runIds: conv.runIds });
        await say(ctx, i.chatId, t(lang, "deal.deadline_retry", { h: draftMinDeadlineSec(ctx) / 3600 }));
        return;
      }
      s.convs.delete(i.userId);
      recordDealAiRuns(ctx, r.dealId, conv.runIds ?? []);
      // The share link carries the single-use invite, never the other side's token.
      const ownToken = conv.role === "seller" ? r.sellerToken : r.buyerToken;
      await say(ctx, i.chatId,
        t(lang, "deal.created_share", { id: r.dealId, shareLink: links.botStart(ctx, `d_${r.inviteCode}`), pageLink: links.deal(ctx, ownToken) }) + `\n\n${t(lang, "deal.custody_warning")}`,
        [[{ text: t(lang, "btn.deal_page"), url: links.deal(ctx, ownToken) }]]);
      return;
    }

    // accept_address
    const { deal } = side(ctx, conv.token, i.userId);
    await acceptDeal(ctx, conv.token, { address: i.text.trim(), tgUserId: i.userId, tgUsername: i.username });
    s.convs.delete(i.userId);
    const page = links.deal(ctx, conv.token);
    await say(ctx, i.chatId, t(lang, "deal.accepted_you", { id: deal.id, pageLink: page }), [[{ text: t(lang, "btn.deal_page"), url: page }]]);
  });
}

/** Buttons of the /deal conversation: "n:role:<role>", "n:ok:<card>", "n:edit:<card>". A card's buttons act only on that card (BOT-9). */
export async function handleConvCallback(ctx: Ctx, i: Input & { data: string }): Promise<void> {
  await guarded(ctx, i, async () => {
    const lang = lg(ctx, i);
    const s = state(ctx);
    const conv = liveConv(ctx, i.userId);
    if (conv === "expired" || !conv) { await say(ctx, i.chatId, t(lang, "deal.expired_conversation")); return; }
    const now = ctx.clock.now();
    const [, action, arg] = i.data.split(":");
    if ((action === "ok" || action === "edit") && (conv.step !== "confirm" || !arg || arg !== conv.card)) {
      await say(ctx, i.chatId, t(lang, "errors.stale_button"));
      return;
    }
    if (action === "role" && conv.step === "role" && (arg === "buyer" || arg === "seller")) {
      s.convs.set(i.userId, { step: "text", role: arg, text: "", drafts: 0, at: now });
      await say(ctx, i.chatId, t(lang, "deal.ask_text"));
    } else if (action === "edit" && conv.step === "confirm") {
      s.convs.set(i.userId, { step: "text", role: conv.role, text: "", drafts: conv.drafts, at: now, runIds: conv.runIds });
      await say(ctx, i.chatId, t(lang, "deal.ask_text"));
    } else if (action === "ok" && conv.step === "confirm") {
      // Said now rather than after the address; createDeal checks it again. The card stays, so the button can be tapped again.
      if (conv.role === "seller" && conv.terms.kind === "tg_username" && !sameUsername(i.username, conv.terms.assetRef)) throw new AppError("invalid", USERNAME_NOT_YOURS);
      s.convs.set(i.userId, { step: "address", role: conv.role, terms: conv.terms, at: now, runIds: conv.runIds, text: conv.text, drafts: conv.drafts });
      await say(ctx, i.chatId, t(lang, conv.role === "seller" ? "deal.ask_address" : "deal.ask_address_buyer") + (conv.role === "buyer" ? `\n${t(lang, "deal.refund_address_why")}` : ""));
    }
  });
}

// ---------------------------------------------------------------- deals: buttons on a deal
/**
 * "d:<action>:<token>" with action acc | dec | pay | usr | dlv | rcv | prb. The token names the side; the sender must be that
 * side, and core checks it again: the sender's Telegram id goes with every action (deals.ts checkActor, G16).
 */
export async function handleDealCallback(ctx: Ctx, i: Input & { data: string }): Promise<void> {
  await guarded(ctx, i, async () => {
    const lang = lg(ctx, i);
    const [, action, token] = i.data.split(":");
    if (!token) return;
    switch (action) {
      case "acc": {
        const { role, deal } = side(ctx, token, i.userId);
        if (deal.status === "offered" && tooLateToAccept(ctx, deal)) {
          await say(ctx, i.chatId, t(lang, "deal.too_late_to_accept", { id: deal.id }));
          return;
        }
        if (role === "seller" && deal.kind === "tg_username" && deal.status === "offered" && !sameUsername(i.username, deal.asset_ref)) throw new AppError("invalid", USERNAME_NOT_YOURS);
        clearSetup(ctx, i.userId); // the typed address must reach this step, not a setup waiting for a price (BOT-9)
        state(ctx).convs.set(i.userId, { step: "accept_address", token, at: ctx.clock.now() });
        await say(ctx, i.chatId, t(lang, role === "seller" ? "deal.ask_address" : "deal.ask_address_buyer") + (role === "buyer" ? `\n${t(lang, "deal.refund_address_why")}` : ""));
        return;
      }
      case "dec": {
        const { deal } = side(ctx, token, i.userId);
        declineDeal(ctx, token, { tgUserId: i.userId });
        state(ctx).convs.delete(i.userId);
        await say(ctx, i.chatId, t(lang, "deal.declined", { id: deal.id }));
        return;
      }
      case "pay": {
        // "Pay right here" on the buyer's live message: the amount left and the escrow address, only when asked.
        const { deal } = side(ctx, token, i.userId, "buyer");
        const m = renderDealPayInChat(ctx, deal.id, lang);
        if (m) await say(ctx, i.chatId, m.text, m.buttons);
        return;
      }
      case "usr": {
        // "I have the username, check": the tap carries the sender's from.username, like a message does.
        const { deal } = side(ctx, token, i.userId, "buyer");
        if (deal.kind !== "tg_username" || deal.status !== "awaiting_transfer") { await say(ctx, i.chatId, t(lang, "errors.stale_button")); return; }
        if (!(await usernameSeen(ctx, i))) await say(ctx, i.chatId, t(lang, "deal.username_not_yet", { id: deal.id, name: deal.asset_ref ?? "" }));
        return;
      }
      case "dlv": {
        side(ctx, token, i.userId, "seller");
        markDelivered(ctx, token, undefined, { tgUserId: i.userId });
        await say(ctx, i.chatId, t(lang, "deal.delivered_ack"));
        return;
      }
      case "rcv": {
        const { deal } = side(ctx, token, i.userId, "buyer");
        confirmReceived(ctx, token, { tgUserId: i.userId });
        // No outbox event for "verified": both live messages move to "Payout sending…" at the notifier's next run.
        markLiveDirty(ctx, [{ kind: "deal", dealId: deal.id, role: "seller" }, { kind: "deal", dealId: deal.id, role: "buyer" }]);
        await say(ctx, i.chatId, t(lang, "deal.thanks"));
        return;
      }
      case "prb": {
        side(ctx, token, i.userId, "buyer");
        openDispute(ctx, token, undefined, { tgUserId: i.userId });
        await say(ctx, i.chatId, t(lang, "deal.problem_ack"));
        return;
      }
    }
  });
}

/** The longest delivery note markDelivered keeps; a longer one is refused here, so the seller never loses its end unseen. */
const NOTE_MAX = 200;

/**
 * "/delivered <note>" (F-DEAL-9): the seller marks a service deal delivered and tells the buyer where to look. With
 * several open deals the number comes first: "/delivered #12 <note>". Without a note it marks nothing, because a tap
 * on the command menu sends the bare command at once and marking starts the buyer's acceptance window.
 */
export async function handleDelivered(ctx: Ctx, i: Input & { param?: string }): Promise<void> {
  await guarded(ctx, i, async () => {
    const lang = lg(ctx, i);
    const open = dealsForTelegramUser(ctx, i.userId).filter((m) => m.role === "seller" && m.deal.kind === "service" && m.deal.status === "in_progress");
    if (!open.length) { await say(ctx, i.chatId, t(lang, "deal.delivered_none")); return; }
    const param = (i.param ?? "").trim();
    const numbered = /^[#№]\s?(\d{1,9})(?:\s+([\s\S]*))?$/.exec(param);
    const pick = numbered ? open.find((m) => m.deal.id === Number(numbered[1])) : open.length === 1 ? open[0] : undefined;
    if (!pick) {
      const list = open.slice(0, 10).map((m) => `#${m.deal.id} · ${quotedWhat((JSON.parse(m.deal.terms_json) as DealTerms).what, lang)}`).join("\n");
      await say(ctx, i.chatId, t(lang, "deal.delivered_which", { id: open[0]!.deal.id, list }));
      return;
    }
    const note = oneLine(numbered ? numbered[2] ?? "" : param);
    if (!note) {
      await say(ctx, i.chatId, t(lang, "deal.delivered_how", { id: pick.deal.id, button: t(lang, "btn.delivered") }), [[btn(t(lang, "btn.delivered"), `d:dlv:${pick.token}`)]]);
      return;
    }
    if (note.length > NOTE_MAX) { await say(ctx, i.chatId, t(lang, "deal.delivered_note_long", { max: NOTE_MAX, length: note.length })); return; }
    markDelivered(ctx, pick.token, note, { tgUserId: i.userId });
    await say(ctx, i.chatId, t(lang, "deal.delivered_note_ack", { id: pick.deal.id }));
  });
}

/** /deals: the user's deals with their own page links. */
export async function handleDeals(ctx: Ctx, i: Input): Promise<void> {
  await guarded(ctx, i, async () => {
    const lang = lg(ctx, i);
    const mine = dealsForTelegramUser(ctx, i.userId).slice(0, 10);
    if (!mine.length) { await say(ctx, i.chatId, t(lang, "deal.list_empty")); return; }
    const text = mine.map((m) => t(lang, "deal.list_item", { id: m.deal.id, status: m.deal.status, pageLink: links.deal(ctx, m.token) })).join("\n\n");
    await say(ctx, i.chatId, text);
  });
}

// ---------------------------------------------------------------- /forget: "Delete my data" for a pass or a finished deal of this account
interface ForgetRow { id: number; token: string; addr_index: number; status: string; credit_tiyn: number; title: string }
const FORGET_LIST_MAX = 10;
/** This account's sides of deals that are over with no payout or refund still unconfirmed: what forgetDealSide accepts. */
const FORGETTABLE_DEALS = `SELECT id, seller_tg_id, seller_token, buyer_token FROM deals
  WHERE (seller_tg_id = ? OR buyer_tg_id = ?) AND status IN ('released', 'refunded', 'cancelled', 'expired')
    AND id NOT IN (SELECT deal_id FROM deal_payouts WHERE status != 'confirmed')`;
interface DealForgetRow { id: number; seller_tg_id: string | null; seller_token: string; buyer_token: string }

/**
 * /forget (AUTH-1, PRIV-6): a pass or a deal side held by a Telegram account is deleted only by that account, here (or in
 * the Mini App); its bare link cannot (passes.ts forgetPass, deals.ts forgetDealSide). Lists this account's passes that
 * give no access now, then its finished deals, one button each.
 */
export async function handleForget(ctx: Ctx, i: Input): Promise<void> {
  await guarded(ctx, i, async () => {
    const lang = lg(ctx, i);
    const rows = all<ForgetRow>(ctx.db,
      `SELECT p.id, p.token, p.addr_index, p.status, p.credit_tiyn, pl.title FROM passes p JOIN plans pl ON pl.id = p.plan_id
        WHERE p.tg_user_id = ? AND p.status NOT IN ('active', 'grace') AND substr(p.token, 1, ?) != ? ORDER BY p.id DESC LIMIT ?`,
      i.userId, FORGOTTEN_PREFIX.length, FORGOTTEN_PREFIX, FORGET_LIST_MAX);
    const dealRows = all<DealForgetRow>(ctx.db, `${FORGETTABLE_DEALS} ORDER BY id DESC LIMIT ?`, i.userId, i.userId, FORGET_LIST_MAX);
    if (!rows.length && !dealRows.length) { await say(ctx, i.chatId, t(lang, "forget.none")); return; }
    if (rows.length) {
      await say(ctx, i.chatId, t(lang, "forget.list"),
        rows.map((r) => [btn(t(lang, "btn.forget_pass", { number: r.addr_index, title: r.title }), `f:ask:${r.addr_index}`)]));
    }
    if (dealRows.length) {
      await say(ctx, i.chatId, t(lang, "deal.forget_list"), dealRows.map((d) => [btn(t(lang, "deal.forget_button", { id: d.id }), `f:dask:${d.id}`)]));
    }
  });
}

/**
 * "f:dask:<deal number>" asks once more; "f:dyes:<deal number>" deletes this account's side of that deal (PRIV-6). The
 * button carries the deal number only: the side's token is looked up here, for this account's side alone.
 */
async function forgetDealCallback(ctx: Ctx, i: Input, lang: Lang, action: string, id: number): Promise<void> {
  const d = one<DealForgetRow>(ctx.db, "SELECT id, seller_tg_id, seller_token, buyer_token FROM deals WHERE id = ? AND (seller_tg_id = ? OR buyer_tg_id = ?)",
    id, i.userId, i.userId);
  if (!d) throw new AppError("not_found", "Deal not found.");
  if (action === "dask") {
    await say(ctx, i.chatId, t(lang, "deal.forget_confirm", { id }), [[btn(t(lang, "btn.forget_yes"), `f:dyes:${id}`)]]);
    return;
  }
  try {
    const r = forgetDealSide(ctx, d.seller_tg_id === i.userId ? d.seller_token : d.buyer_token, { tgUserId: i.userId });
    await say(ctx, i.chatId, t(lang, r.refundAddressKept ? "deal.forget_done_refund_kept" : "deal.forget_done", { id }));
  } catch (e) {
    if (e instanceof AppError && e.code === "conflict" && (e.message === DEAL_FORGET_REFUSED_OPEN || e.message === DEAL_FORGET_REFUSED_PAYOUT)) {
      await say(ctx, i.chatId, t(lang, e.message === DEAL_FORGET_REFUSED_OPEN ? "deal.forget_open" : "deal.forget_payout", { id }));
      return;
    }
    throw e;
  }
}

/** "f:ask:<pass number>" asks once more (a part already paid is lost); "f:yes:<pass number>" deletes. This account's passes only. */
export async function handleForgetCallback(ctx: Ctx, i: Input & { data: string }): Promise<void> {
  await guarded(ctx, i, async () => {
    const lang = lg(ctx, i);
    const [, action, num] = i.data.split(":");
    const n = Number(num);
    if ((action === "dask" || action === "dyes") && Number.isSafeInteger(n)) { await forgetDealCallback(ctx, i, lang, action, n); return; }
    if ((action !== "ask" && action !== "yes") || !Number.isSafeInteger(n)) return;
    const row = one<ForgetRow>(ctx.db,
      "SELECT p.id, p.token, p.addr_index, p.status, p.credit_tiyn, pl.title FROM passes p JOIN plans pl ON pl.id = p.plan_id WHERE p.addr_index = ? AND p.tg_user_id = ?",
      n, i.userId);
    if (!row) throw new AppError("not_found", "Pass not found.");
    const vars = { number: row.addr_index, title: row.title };
    if (action === "ask") {
      await say(ctx, i.chatId, t(lang, "forget.confirm", vars) + (row.credit_tiyn > 0 || row.status === "partial" ? `\n\n${t(lang, "forget.credit_lost")}` : ""),
        [[btn(t(lang, "btn.forget_yes"), `f:yes:${row.addr_index}`)]]);
      return;
    }
    forgetPass(ctx, row.token, { tgUserId: i.userId });
    await say(ctx, i.chatId, t(lang, "forget.done", vars));
  });
}

export async function handleHelp(ctx: Ctx, i: Input): Promise<void> {
  const lang = lg(ctx, i);
  await say(ctx, i.chatId, t(lang, "start.help") + assistantHint(ctx, lang), mainMenu(ctx, lang));
}

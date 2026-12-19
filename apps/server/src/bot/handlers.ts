// Telegram update handlers as plain functions: (ctx, plain input). bot.ts wires grammY to them; tests call them with FakeTelegram.
// Replies go through ctx.tg. Nothing here logs Telegram ids, addresses or tokens.
import type { Ctx, TgButton } from "@qaqpa/core/ports";
import { AppError, links, sha256 } from "@qaqpa/core/common";
import { all, kvGet, kvSet, one, run, tx } from "@qaqpa/core/db";
import { dealFeeZat, tiynToKzt, zatToZec } from "@qaqpa/core/money";
import { bindTelegram, createPass, getPassDTO, passByToken } from "@qaqpa/core/passes";
import { acceptDeal, claimInvite, createDeal, dealByToken, dealsForTelegramUser, declineDeal, confirmReceived, markDelivered, openDispute, type DealTerms } from "@qaqpa/core/deals";
import { draftDealTerms, recordDealAiRuns } from "@qaqpa/core/terms";
import type { DealRole } from "@qaqpa/core/dto";
import { fmtDateTime, langFromCode, t, type Lang, type TextKey } from "@qaqpa/core/texts";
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

export interface Input { userId: string; chatId: string; langCode?: string }

type Conv =
  | { step: "role"; at: number }
  | { step: "text"; role: DealRole; text: string; drafts: number; at: number; runIds?: number[] }
  | { step: "confirm"; role: DealRole; terms: DealTerms; drafts: number; at: number; runIds?: number[] }
  | { step: "address"; role: DealRole; terms: DealTerms; at: number; runIds?: number[] }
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

/** Runs a handler and turns errors into a short reply. AppError messages are safe to show. */
async function guarded(ctx: Ctx, i: Input, fn: () => Promise<void>): Promise<void> {
  const lang = lg(ctx, i);
  try { await fn(); } catch (e) {
    let text: string;
    if (e instanceof AppError) {
      text = e.code === "unauthorized" ? t(lang, "errors.not_yours")
        : e.code === "not_found" ? t(lang, "errors.not_found")
        : t(lang, "errors.app", { message: e.message });
    } else {
      ctx.log.error("bot handler failed", { error: e instanceof Error ? e.message.slice(0, 120) : "unknown" });
      text = t(lang, "errors.generic");
    }
    await say(ctx, i.chatId, text).catch(() => false);
  }
}

// ---------------------------------------------------------------- 1. join requests on a paid channel
interface PlanRow { id: number; slug: string; title: string; chat_id: string; invite_link: string | null; price_tiyn: number; active: number }
interface PassLite { id: number; token: string; status: string; addr_index: number; expires_at: number | null }

/** chat_join_request: DM the checkout link. Returns "ignored" when the chat has no active plan (the request stays pending for the creator). */
export async function handleJoinRequest(ctx: Ctx, i: { chatId: string; userId: string; userChatId: string; inviteLink?: string | null; langCode?: string }): Promise<"checkout" | "welcome_back" | "ignored"> {
  const plans = all<PlanRow>(ctx.db, "SELECT * FROM plans WHERE chat_id = ? AND active = 1 ORDER BY id", i.chatId);
  const plan = (plans.length > 1 && i.inviteLink ? plans.find((p) => p.invite_link === i.inviteLink) : undefined) ?? plans[0];
  if (!plan) return "ignored";
  const lang = lg(ctx, i);
  const dm = i.userChatId;

  // The same person asking again (request expired, left and came back): reuse their pass.
  const existing = one<PassLite>(ctx.db,
    "SELECT id, token, status, addr_index, expires_at FROM passes WHERE plan_id = ? AND tg_user_id = ? AND status != 'expired' ORDER BY id DESC LIMIT 1", plan.id, i.userId);
  let token: string;
  let passId: number;
  if (existing) {
    token = existing.token;
    passId = existing.id;
    // updated_at: a join request is activity, so retention keeps the Telegram ids (runRetention, RETENTION_PARTIAL_DAYS).
    run(ctx.db, "UPDATE passes SET tg_user_chat_id = ?, join_request_pending = 1, updated_at = ? WHERE id = ?", dm, ctx.clock.now(), existing.id);
    if (existing.status === "active" || existing.status === "grace") {
      if (await ctx.tg.approveJoinRequest(plan.chat_id, i.userId)) {
        run(ctx.db, "UPDATE passes SET join_request_pending = 0 WHERE id = ?", existing.id);
        await say(ctx, dm, t(lang, "pass.rejoin", { title: plan.title, number: existing.addr_index }),
          [[{ text: t(lang, "btn.pass_page"), url: links.pass(ctx, token) }]]);
        return "welcome_back";
      }
    }
  } else {
    ({ token, passId } = await createPass(ctx, { planSlug: plan.slug, tgUserId: i.userId, tgUserChatId: dm, joinRequest: true }));
  }
  // The pay message is the pass's live message: the notifier edits it to "Receiving…" and then "Paid · You're in".
  await sendLive(ctx, { kind: "pass", passId }, dm, t(lang, "pass.join_dm", { title: plan.title, price: `${tiynToKzt(plan.price_tiyn)} ₸` }),
    [[{ text: t(lang, "btn.pay"), url: links.pass(ctx, token) }], [btn(t(lang, "btn.pay_in_chat"), `p:chat:${token}`)]], lang);
  return "checkout";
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
    if (!/^[A-Za-z0-9_-]{8,64}$/.test(param)) {
      await say(ctx, i.chatId, t(lang, "welcome.text"), [
        [btn(t(lang, "btn.monetize"), "w:setup")],
        [btn(t(lang, "btn.make_deal"), "w:deal")],
        [btn(t(lang, "btn.how"), "w:how")],
      ]);
      return;
    }
    if (param.startsWith("d_")) { await openDealLink(ctx, i, param.slice(2)); return; }

    const bound = await bindTelegram(ctx, param, { userId: i.userId, chatId: i.chatId });
    const row = one<{ title: string }>(ctx.db, "SELECT plans.title AS title FROM passes JOIN plans ON plans.id = passes.plan_id WHERE passes.id = ?", bound.passId);
    const title = row?.title ?? "";
    if (bound.inviteLink) {
      await say(ctx, i.chatId, t(lang, "pass.bind_active", { title }), [[{ text: t(lang, "btn.join"), url: bound.inviteLink }]]);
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
  const terms = JSON.parse(deal.terms_json) as DealTerms;
  await say(ctx, i.chatId,
    t(lang, "deal.accept_prompt", { id: deal.id, what: terms.what, price: zatToZec(deal.price_zat), deliverBy: fmtDateTime(terms.deliverBy), role: t(lang, `deal.role.${role}`) }) + `\n\n${t(lang, "deal.custody_warning")}`,
    [[btn(t(lang, "btn.accept"), `d:acc:${token}`), btn(t(lang, "btn.decline"), `d:dec:${token}`)], [{ text: t(lang, "btn.deal_page"), url: page }]]);
}

// ---------------------------------------------------------------- deals: /deal conversation
/** Welcome buttons: "w:setup", "w:deal", "w:how". */
export async function handleWelcomeCallback(ctx: Ctx, i: Input & { data: string }): Promise<void> {
  const action = i.data.split(":")[1];
  if (action === "setup") await handleSetupStart(ctx, i);
  else if (action === "deal") await handleDealCommand(ctx, i);
  else if (action === "how") await say(ctx, i.chatId, t(lg(ctx, i), "how.text"));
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
  clearSetup(ctx, i.userId);
  await say(ctx, i.chatId, t(lg(ctx, i), "deal.cancel_ok"));
}

/**
 * One use for this user if the last hour holds fewer than `limit` (a refused try is not counted). kv value: the
 * times, oldest first. The key is the prefix plus a hash of the Telegram id (never the id itself), and keys of this
 * prefix whose newest time is over an hour old are removed. Survives a restart.
 */
function takeHourlySlot(ctx: Ctx, kind: { prefix: string; tag: string }, userId: string, limit: number): boolean {
  const now = ctx.clock.now();
  const since = now - DEAL_WINDOW_SEC;
  return tx(ctx.db, () => {
    // The digits after the last comma are the newest time.
    run(ctx.db, "DELETE FROM kv WHERE substr(key, 1, ?) = ? AND CAST(substr(value, length(rtrim(value, '0123456789')) + 1) AS INTEGER) <= ?",
      kind.prefix.length, kind.prefix, since);
    const key = kind.prefix + sha256(`${kind.tag}${userId}`).slice(0, 32);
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

/** Any non-command text message in a private chat. */
export async function handleText(ctx: Ctx, i: Input & { text: string }): Promise<void> {
  if (await handleSetupText(ctx, i).catch(() => false)) return;
  await guarded(ctx, i, async () => {
    const lang = lg(ctx, i);
    const s = state(ctx);
    const conv = liveConv(ctx, i.userId);
    if (conv === "expired") { await say(ctx, i.chatId, t(lang, "deal.expired_conversation")); return; }
    if (!conv || conv.step === "role" || conv.step === "confirm") { await say(ctx, i.chatId, t(lang, "start.help")); return; }
    const now = ctx.clock.now();

    if (conv.step === "text") {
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
        await say(ctx, i.chatId, t(lang, "deal.missing", { questions }));
        return;
      }
      const terms: DealTerms = { kind: d.kind!, assetRef: d.assetRef, what: d.what!, priceZat: d.priceZat!, deliverBy: d.deliverBy!, acceptance: d.acceptance!, lang };
      s.convs.set(i.userId, { step: "confirm", role: conv.role, terms, drafts, at: now, runIds });
      const fee = dealFeeZat(terms.priceZat, ctx.cfg.ESCROW_FEE_BPS, ctx.cfg.ESCROW_MIN_FEE_ZAT);
      await say(ctx, i.chatId,
        t(lang, "deal.terms_card", { what: terms.what, price: zatToZec(terms.priceZat), fee: zatToZec(fee), deliverBy: fmtDateTime(terms.deliverBy), acceptance: t(lang, `deal.acceptance.${terms.acceptance}` as TextKey) }),
        [[btn(t(lang, "btn.confirm"), "n:ok"), btn(t(lang, "btn.edit"), "n:edit")]]);
      return;
    }

    if (conv.step === "address") {
      const address = i.text.trim();
      const r = await createDeal(ctx, { role: conv.role, tgUserId: i.userId, terms: conv.terms, address });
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
    await acceptDeal(ctx, conv.token, { address: i.text.trim(), tgUserId: i.userId });
    s.convs.delete(i.userId);
    const page = links.deal(ctx, conv.token);
    await say(ctx, i.chatId, t(lang, "deal.accepted_you", { id: deal.id, pageLink: page }), [[{ text: t(lang, "btn.deal_page"), url: page }]]);
  });
}

/** Buttons of the /deal conversation: "n:role:<role>", "n:ok", "n:edit". */
export async function handleConvCallback(ctx: Ctx, i: Input & { data: string }): Promise<void> {
  await guarded(ctx, i, async () => {
    const lang = lg(ctx, i);
    const s = state(ctx);
    const conv = liveConv(ctx, i.userId);
    if (conv === "expired" || !conv) { await say(ctx, i.chatId, t(lang, "deal.expired_conversation")); return; }
    const now = ctx.clock.now();
    const [, action, arg] = i.data.split(":");
    if (action === "role" && conv.step === "role" && (arg === "buyer" || arg === "seller")) {
      s.convs.set(i.userId, { step: "text", role: arg, text: "", drafts: 0, at: now });
      await say(ctx, i.chatId, t(lang, "deal.ask_text"));
    } else if (action === "edit" && conv.step === "confirm") {
      s.convs.set(i.userId, { step: "text", role: conv.role, text: "", drafts: conv.drafts, at: now, runIds: conv.runIds });
      await say(ctx, i.chatId, t(lang, "deal.ask_text"));
    } else if (action === "ok" && conv.step === "confirm") {
      s.convs.set(i.userId, { step: "address", role: conv.role, terms: conv.terms, at: now, runIds: conv.runIds });
      await say(ctx, i.chatId, t(lang, conv.role === "seller" ? "deal.ask_address" : "deal.ask_address_buyer") + (conv.role === "buyer" ? `\n${t(lang, "deal.refund_address_why")}` : ""));
    }
  });
}

// ---------------------------------------------------------------- deals: buttons on a deal
/**
 * "d:<action>:<token>" with action acc | dec | pay | dlv | rcv | prb. The token names the side; the sender must be that
 * side, and core checks it again: the sender's Telegram id goes with every action (deals.ts checkActor, G16).
 */
export async function handleDealCallback(ctx: Ctx, i: Input & { data: string }): Promise<void> {
  await guarded(ctx, i, async () => {
    const lang = lg(ctx, i);
    const [, action, token] = i.data.split(":");
    if (!token) return;
    switch (action) {
      case "acc": {
        const { role } = side(ctx, token, i.userId);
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

export async function handleHelp(ctx: Ctx, i: Input): Promise<void> {
  await say(ctx, i.chatId, t(lg(ctx, i), "start.help"));
}

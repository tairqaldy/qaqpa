// Delivers the outbox: every queued Telegram side effect once, oldest first.
// Core writes the rows in the same transaction as the state change; this file only reads rows and calls ctx.tg.
import type { Ctx, TgButton } from "@qaqpa/core/ports";
import { all, kvGet, kvSet, one, run } from "@qaqpa/core/db";
import { links, type OutboxMsg } from "@qaqpa/core/common";
import { chatHandedOver, holdsOtherAccess } from "@qaqpa/core/passes";
import { fmtDate, t, type Lang, type TextKey } from "@qaqpa/core/texts";
import { deliveryNote, flushLive, forgetLive, liveTg, markLiveJoined, showLive } from "./live-message.ts";

const MAX_ATTEMPTS = 5;
/**
 * A removal Telegram refused, or could not take (429, network), keeps its ids and is tried again with backoff, up to an
 * hour apart, for about a week (BOT-3). A refusal is not a removal: the member would otherwise stay for free.
 */
const REMOVAL_MAX_ATTEMPTS = 200;
const REMOVAL_RETRY_MAX_SEC = 3600;
/** The creator hears about blocked removals at most this often per plan. */
const REMOVAL_BLOCKED_NOTICE_SEC = 86400;

interface OutboxRow { id: number; kind: string; payload: string; created_at: number; sent_at: number | null; attempts: number; last_error: string | null }
interface PassRow { id: number; plan_id: number; token: string; addr_index: number; tg_user_id: string | null; tg_user_chat_id: string | null; join_request_pending: number; expires_at: number | null }
interface PlanRow { id: number; title: string; chat_id: string; grace_sec: number }
interface DealRow { id: number; seller_token: string; buyer_token: string; invite_code: string | null; created_by: string; status: string; kind: string; asset_ref: string | null; terms_json: string; seller_tg_id: string | null; buyer_tg_id: string | null; seller_accepted: number; buyer_accepted: number; price_zat: number; dispute_json: string | null }

type Role = "seller" | "buyer";
interface Msg { chatId: string; text: string; buttons?: TgButton[][] }
type PassMsg = Extract<OutboxMsg, { kind: `pass_${string}` }>;
type DealMsg = Extract<OutboxMsg, { kind: `deal_${string}` }>;
const isPassMsg = (m: OutboxMsg): m is PassMsg => m.kind.startsWith("pass_");
const isDealMsg = (m: OutboxMsg): m is DealMsg => m.kind.startsWith("deal_");

/**
 * Compile-time check: every switch over an OutboxMsg kind has a case for each member, so a kind added to the union
 * without a delivery here does not build. At run time a row of a kind this build does not know still lands here.
 */
function unknownKind(ctx: Ctx, row: OutboxRow, _msg: never): false {
  run(ctx.db, "UPDATE outbox SET last_error = 'unknown kind' WHERE id = ?", row.id);
  return false;
}

const running = new WeakSet<object>();

/** Strips anything that looks like a bot token or a long id from an error string before it is stored. */
function scrub(e: unknown): string {
  const s = e instanceof Error ? e.message : String(e);
  return s.replace(/\d{6,}:[\w-]{20,}/g, "<token>").replace(/-?\d{7,}/g, "<id>").slice(0, 160);
}

/** Delivers up to `max` pending rows. Returns how many were sent. Safe against overlapping calls. */
export async function deliverOutbox(ctx: Ctx, max = 20): Promise<number> {
  if (running.has(ctx.db)) return 0;
  running.add(ctx.db);
  let sent = 0;
  try {
    // A removal waiting for its next try (payload retryAt) is skipped, so it never holds up the rows behind it.
    const rows = all<OutboxRow>(ctx.db,
      `SELECT * FROM outbox WHERE sent_at IS NULL
         AND NOT (kind = 'pass_removed' AND json_valid(payload) AND COALESCE(json_extract(payload, '$.retryAt'), 0) > ?)
       ORDER BY id LIMIT ?`, ctx.clock.now(), max);
    for (const row of rows) {
      try {
        const done = await deliverOne(ctx, row);
        markSent(ctx, row);
        if (done) sent++;
      } catch (e) {
        if (row.kind === "pass_removed") { failRemoval(ctx, row, e); continue; }
        const attempts = row.attempts + 1;
        const give = attempts >= MAX_ATTEMPTS;
        run(ctx.db, "UPDATE outbox SET attempts = ?, last_error = ?, sent_at = ?, payload = CASE WHEN ? AND kind = 'pass_removed' THEN '{}' ELSE payload END WHERE id = ?",
          attempts, give ? "gave up" : scrub(e), give ? ctx.clock.now() : null, give ? 1 : 0, row.id);
        ctx.log.warn("outbox delivery failed", { id: row.id, kind: row.kind, attempts, error: scrub(e) });
      }
    }
    // Deferred edits of live pay messages (live-message.ts); a no-op for a port that cannot edit.
    await flushLive(ctx).catch((e: unknown) => ctx.log.warn("live flush failed", { error: scrub(e) }));
  } finally {
    running.delete(ctx.db);
  }
  return sent;
}

function retryAfterSec(e: unknown): number {
  const p = (e as { parameters?: { retry_after?: unknown } } | null)?.parameters?.retry_after;
  return typeof p === "number" && p > 0 ? p : 0;
}

/** A removal that did not happen: keep the ids, try again later (BOT-3). Only counts and the row id go to the log. */
function failRemoval(ctx: Ctx, row: OutboxRow, e: unknown): void {
  const attempts = row.attempts + 1;
  const now = ctx.clock.now();
  const give = attempts >= REMOVAL_MAX_ATTEMPTS;
  const wait = Math.min(REMOVAL_RETRY_MAX_SEC, Math.max(retryAfterSec(e), 30 * 2 ** Math.min(attempts, 7)));
  let p: Record<string, unknown> = {};
  try { p = JSON.parse(row.payload) as Record<string, unknown>; } catch { /* closed below if it cannot be read */ }
  run(ctx.db, "UPDATE outbox SET attempts = ?, last_error = ?, sent_at = ?, payload = ? WHERE id = ?",
    attempts, give ? "gave up" : scrub(e), give ? now : null, give ? "{}" : JSON.stringify({ ...p, retryAt: now + wait }), row.id);
  const waiting = one<{ n: number }>(ctx.db, "SELECT COUNT(*) AS n FROM outbox WHERE kind = 'pass_removed' AND sent_at IS NULL")?.n ?? 0;
  ctx.log.warn(give ? "member removal given up" : "member removal failed, will retry", { id: row.id, attempts, retryInSec: give ? null : wait, waiting, error: scrub(e) });
}

/** Tells the creator, at most once a day per plan, that Telegram refuses to remove members (the bot lost Ban users). */
async function tellRemovalBlocked(ctx: Ctx, plan: PlanRow): Promise<void> {
  const creator = kvGet(ctx.db, "creator_tg_id");
  if (!creator) return;
  const key = `removalblocked:${plan.id}`;
  const now = ctx.clock.now();
  if (now - Number(kvGet(ctx.db, key) ?? 0) < REMOVAL_BLOCKED_NOTICE_SEC) return;
  kvSet(ctx.db, key, String(now));
  await ctx.tg.sendMessage(creator, t(ctx.cfg.DEFAULT_LANG, "pass.removal_blocked", { title: plan.title })).catch(() => false);
}

function markSent(ctx: Ctx, row: OutboxRow): void {
  // pass_removed carried Telegram ids: forget them once delivered.
  run(ctx.db, "UPDATE outbox SET sent_at = ?, payload = CASE WHEN kind = 'pass_removed' THEN '{}' ELSE payload END WHERE id = ?", ctx.clock.now(), row.id);
}

/** True when something was sent; false when there was nothing to do (row still gets closed). Throws to retry. */
async function deliverOne(ctx: Ctx, row: OutboxRow): Promise<boolean> {
  // The payload is what enqueue() (or the db.ts migration) stored without the kind; the kind column names the member.
  const p = JSON.parse(row.payload) as Record<string, unknown>;
  const msg = { ...p, kind: row.kind } as OutboxMsg;
  if (isPassMsg(msg)) return deliverPass(ctx, row, msg);
  if (isDealMsg(msg)) return deliverDeal(ctx, row, msg, p);
  return unknownKind(ctx, row, msg);
}

async function send(ctx: Ctx, m: Msg): Promise<void> {
  const ok = await ctx.tg.sendMessage(m.chatId, m.text, m.buttons ? { buttons: m.buttons } : undefined);
  if (!ok) throw new Error("telegram refused the message");
}

// ---------------------------------------------------------------- passes
async function deliverPass(ctx: Ctx, row: OutboxRow, msg: PassMsg): Promise<boolean> {
  // A removed pass's live message entry holds a chat id: it goes even when the pass row is already gone.
  if (msg.kind === "pass_removed" && !msg.intruder) forgetLive(ctx, { kind: "pass", passId: Number(msg.passId) });
  const pass = one<PassRow>(ctx.db, "SELECT * FROM passes WHERE id = ?", Number(msg.passId));
  const plan = pass ? one<PlanRow>(ctx.db, "SELECT * FROM plans WHERE id = ?", pass.plan_id) : undefined;
  if (!pass || !plan) { run(ctx.db, "UPDATE outbox SET last_error = 'missing row' WHERE id = ?", row.id); return false; }
  const lang: Lang = ctx.cfg.DEFAULT_LANG;
  const vars = { title: plan.title, number: pass.addr_index };
  const passUrl = links.pass(ctx, pass.token);
  const pageBtn = (key: TextKey = "btn.pass_page"): TgButton[][] => [[{ text: t(lang, key), url: passUrl }]];

  if (msg.kind === "pass_removed") {
    // The ids may be gone (scrubbed payload): the fields are checked, not trusted.
    const chatId = String(msg.chatId ?? ""); const userId = String(msg.tgUserId ?? "");
    if (!chatId || !userId || userId === "undefined") return false;
    const dmTo = msg.tgUserChatId ? String(msg.tgUserChatId) : userId;
    // Another pass of this account for the channel gives access now (bought or renewed since expiry): they stay (BOT-2).
    if (holdsOtherAccess(ctx, chatId, userId, Number(msg.passId))) return false;
    // The channel changed hands since this was queued (BOT-10): it is not the creator's, so Qaqpa removes nobody.
    if (chatHandedOver(ctx, chatId)) return false;
    // Kicking is idempotent. Nobody to remove (already gone) is done; a refusal is retried with the ids kept (BOT-3).
    const removed = await ctx.tg.removeMember(chatId, userId);
    if (removed === "refused") {
      await tellRemovalBlocked(ctx, plan);
      throw new Error("telegram refused the removal");
    }
    // An intruder (BOT-1: joined through someone else's pass invite) had no pass of their own: no "your pass ended" DM.
    if (msg.intruder) return true;
    // The member is out: the DM is best effort, so a blocked bot never repeats the removal.
    if (!(await ctx.tg.sendMessage(dmTo, t(lang, "pass.removed", vars), { buttons: pageBtn("btn.renew") }))) {
      ctx.log.warn("removed member was not told", { passId: pass.id });
    }
    return true;
  }

  const to = pass.tg_user_chat_id ?? pass.tg_user_id;
  let joined = false;
  if (msg.kind === "pass_activated" && pass.join_request_pending && pass.tg_user_id) {
    // Refused: the request was withdrawn or already handled, or the person is already in. The pass is paid either way:
    // the message goes on, with [Open channel], which files a new request that handleJoinRequest approves at once.
    joined = await ctx.tg.approveJoinRequest(plan.chat_id, pass.tg_user_id);
    if (!joined) ctx.log.warn("approve join request refused", { passId: pass.id });
    run(ctx.db, "UPDATE passes SET join_request_pending = 0 WHERE id = ?", pass.id);
    if (joined) markLiveJoined(ctx, pass.id);
  }
  if (!to) return false; // paid on the web and never opened the bot: nothing to send

  // Live pay message (live-message.ts): "Receiving…" edits the one message the payer has; paid and part paid come as a
  // new message, which notifies, and the old one becomes a stub.
  if (liveTg(ctx.tg) && (msg.kind === "pass_seen" || msg.kind === "pass_partial" || msg.kind === "pass_activated")) {
    const outcome = await showLive(ctx, { kind: "pass", passId: pass.id }, to, lang, { joined });
    if (outcome === "refused") throw new Error("telegram refused the message");
    return true;
  }

  let text: string;
  let buttons: TgButton[][] | undefined = pageBtn();
  switch (msg.kind) {
    case "pass_seen":
      text = t(lang, "pass.seen", vars);
      buttons = undefined;
      break;
    case "pass_activated":
      text = pass.expires_at == null
        ? t(lang, "pass.welcome_lifetime", vars)
        : t(lang, "pass.welcome", { ...vars, date: fmtDate(pass.expires_at) });
      break;
    case "pass_renewed":
      text = t(lang, "pass.renewed", { ...vars, date: pass.expires_at == null ? "∞" : fmtDate(pass.expires_at) });
      break;
    case "pass_partial":
      text = t(lang, "pass.partial", vars);
      break;
    case "pass_transparent":
      text = t(lang, "pass.transparent_warning", vars);
      buttons = undefined;
      break;
    case "pass_reminder":
      text = t(lang, "pass.reminder", { ...vars, days: Math.max(1, Math.round(Number(msg.offsetSec) / 86400)) });
      buttons = pageBtn("btn.renew");
      break;
    case "pass_grace":
      text = t(lang, "pass.grace", { ...vars, date: fmtDate((pass.expires_at ?? ctx.clock.now()) + plan.grace_sec) });
      buttons = pageBtn("btn.renew");
      break;
    default:
      return unknownKind(ctx, row, msg);
  }
  await send(ctx, { chatId: to, text, buttons });
  return true;
}

// ---------------------------------------------------------------- deals
// Deal keyboards with one side's token; the callback data is what handlers.ts handleDealCallback reads.
const dealKeys = {
  answer: (lang: Lang, token: string): TgButton[][] => [[{ text: t(lang, "btn.accept"), data: `d:acc:${token}` }, { text: t(lang, "btn.decline"), data: `d:dec:${token}` }]],
  delivered: (lang: Lang, token: string): TgButton[][] => [[{ text: t(lang, "btn.delivered"), data: `d:dlv:${token}` }]],
  username: (lang: Lang, token: string): TgButton[][] => [[{ text: t(lang, "btn.username_set"), data: `d:usr:${token}` }]],
  received: (lang: Lang, token: string): TgButton[][] => [[{ text: t(lang, "btn.received"), data: `d:rcv:${token}` }, { text: t(lang, "btn.problem"), data: `d:prb:${token}` }]],
};

/** The buttons a side needs at the deal's current step: Accept/Decline, Delivered (service seller), Received/Problem, or none. */
function stepButtons(lang: Lang, d: DealRow, role: Role): TgButton[][] | undefined {
  const token = role === "seller" ? d.seller_token : d.buyer_token;
  const accepted = role === "seller" ? d.seller_accepted : d.buyer_accepted;
  if (d.status === "offered" && !accepted) return dealKeys.answer(lang, token);
  if (d.status === "in_progress" && role === "seller" && d.kind === "service") return dealKeys.delivered(lang, token);
  if (d.status === "awaiting_transfer" && role === "buyer" && d.kind === "tg_username") return dealKeys.username(lang, token);
  if (d.status === "delivered" && role === "buyer") return dealKeys.received(lang, token);
  return undefined;
}

// Each side is sent only its own token, to its own Telegram id. The creator is never sent the other side's token.
// null: a deal_ kind this build does not know (the switch has a case for every member of OutboxMsg).
function dealMessages(ctx: Ctx, msg: DealMsg, d: DealRow, lang: Lang): Partial<Record<Role, { text: string; buttons?: TgButton[][] }>> | null {
  const v = { id: d.id, name: d.asset_ref ?? "", txid: "txid" in msg ? String(msg.txid ?? "") : "" };
  const pl = (token: string) => links.deal(ctx, token);
  const both = (key: TextKey) => ({ seller: { text: t(lang, key, { ...v, pageLink: pl(d.seller_token) }) }, buyer: { text: t(lang, key, { ...v, pageLink: pl(d.buyer_token) }) } });
  switch (msg.kind) {
    // Written by the db.ts migration for deals made before invite codes. Buttons sent earlier carry the old token
    // and no longer work, so the ones for the deal's current step come again with the new token.
    case "deal_relinked": {
      if (msg.role !== "seller" && msg.role !== "buyer") return {}; // stored JSON: checked, not trusted
      const role: Role = msg.role;
      const text = t(lang, "deal.relinked", { ...v, pageLink: pl(role === "seller" ? d.seller_token : d.buyer_token) });
      return { [role]: { text, buttons: stepButtons(lang, d, role) } };
    }
    case "deal_invite": {
      if (d.status !== "offered" || !d.invite_code) return {};
      const creator: Role = d.created_by === "buyer" ? "buyer" : "seller";
      return { [creator]: { text: t(lang, "deal.new_share", { ...v, shareLink: links.botStart(ctx, `d_${d.invite_code}`) }) } };
    }
    case "deal_accepted": return both("deal.accepted");
    case "deal_cancelled": return both("reason" in msg && msg.reason === "too_late" ? "deal.cancelled_too_late" : "deal.cancelled");
    case "deal_payment_seen": return both("deal.payment_seen");
    case "deal_owner_confirmed": return d.kind === "tg_username" ? both("deal.username_owner_confirmed") : both("deal.owner_confirmed");
    case "deal_seller_still_admin": {
      // BOT-6: the buyer owns the channel but other admins remain. Both sides hear it: the buyer is the one who can dismiss them.
      const others = { ...v, others: "others" in msg && typeof msg.others === "number" ? msg.others : "?" };
      return { seller: { text: t(lang, "deal.seller_still_admin", others) }, buyer: { text: t(lang, "deal.other_admins_buyer", others) } };
    }
    case "deal_refund_started": return both("deal.refund_started");
    case "deal_disputed": return both("deal.disputed");
    case "deal_released": return both("deal.released");
    case "deal_refunded": return both(v.txid ? "deal.refunded" : "deal.refunded_dust");
    case "deal_expired": return both("deal.expired");
    case "deal_funded": {
      if (d.kind === "tg_username") {
        const gap = t(lang, "deal.username_gap", v);
        return {
          seller: { text: `${t(lang, "deal.funded_seller_username", v)}\n\n${t(lang, "deal.username_steps_seller", v)}\n\n${gap}` },
          buyer: { text: `${t(lang, "deal.funded_buyer", v)}\n\n${t(lang, "deal.username_steps_buyer", { ...v, button: t(lang, "btn.username_set") })}\n\n${gap}`, buttons: dealKeys.username(lang, d.buyer_token) },
        };
      }
      const sellerKey: TextKey = d.kind === "service" ? "deal.funded_seller_service" : "deal.funded_seller_channel";
      const steps = d.kind === "service" ? "" : `\n\n${t(lang, "deal.transfer_steps")}\n${t(lang, "deal.remove_old_owner_hint")}`;
      return {
        seller: { text: t(lang, sellerKey, v) + steps, buttons: d.kind === "service" ? dealKeys.delivered(lang, d.seller_token) : undefined },
        buyer: { text: t(lang, "deal.funded_buyer", v) },
      };
    }
    case "deal_delivered":
      return { buyer: { text: t(lang, "deal.delivered_prompt", v) + deliveryNote(ctx, d.id, lang), buttons: dealKeys.received(lang, d.buyer_token) } };
    default: {
      const unhandled: never = msg;
      void unhandled;
      return null;
    }
  }
}

async function deliverDeal(ctx: Ctx, row: OutboxRow, msg: DealMsg, p: Record<string, unknown>): Promise<boolean> {
  const d = one<DealRow>(ctx.db, "SELECT * FROM deals WHERE id = ?", Number(msg.dealId));
  if (!d) { run(ctx.db, "UPDATE outbox SET last_error = 'missing row' WHERE id = ?", row.id); return false; }
  let lang: Lang = ctx.cfg.DEFAULT_LANG;
  try { const l = (JSON.parse(d.terms_json) as { lang?: Lang }).lang; if (l === "ru" || l === "en" || l === "kk") lang = l; } catch { /* keep default */ }

  const msgs = dealMessages(ctx, msg, d, lang);
  if (!msgs) { run(ctx.db, "UPDATE outbox SET last_error = 'unknown kind' WHERE id = ?", row.id); return false; }
  if (liveTg(ctx.tg) && LIVE_DEAL_KINDS.has(msg.kind)) return deliverDealLive(ctx, row, d, p, lang);
  const done = new Set<string>(Array.isArray(p.done) ? (p.done as string[]) : []);
  let any = false; let failed = false;
  for (const role of ["seller", "buyer"] as const) {
    const m = msgs[role];
    const chatId = role === "seller" ? d.seller_tg_id : d.buyer_tg_id;
    if (!m || !chatId || done.has(role)) continue;
    const token = role === "seller" ? d.seller_token : d.buyer_token;
    const pageBtn: TgButton = { text: t(lang, "btn.deal_page"), url: links.deal(ctx, token) };
    const buttons = [...(m.buttons ?? []), [pageBtn]];
    const ok = await ctx.tg.sendMessage(chatId, m.text, { buttons });
    if (ok) { done.add(role); any = true; } else failed = true;
    // Remember who already got it so a retry does not message them twice.
    run(ctx.db, "UPDATE outbox SET payload = ? WHERE id = ?", JSON.stringify({ ...p, done: [...done] }), row.id);
  }
  if (failed) throw new Error("telegram refused a deal message");
  return any;
}

// ---------------------------------------------------------------- deals: live messages
/** Deal events that move each side's live message (live-message.ts) instead of sending a new message each. */
const LIVE_DEAL_KINDS: ReadonlySet<string> = new Set(["deal_accepted", "deal_payment_seen", "deal_funded", "deal_owner_confirmed", "deal_delivered", "deal_disputed", "deal_refund_started", "deal_released", "deal_refunded", "deal_expired"]);

/**
 * Each side's live message follows the deal (live-message.ts decides edit or new message: a side hears, as a new
 * message, of money held, delivery to check, a dispute it did not open, the payout or refund, and expiry).
 */
async function deliverDealLive(ctx: Ctx, row: OutboxRow, d: DealRow, p: Record<string, unknown>, lang: Lang): Promise<boolean> {
  const done = new Set<string>(Array.isArray(p.done) ? (p.done as string[]) : []);
  let any = false; let failed = false;
  for (const role of ["seller", "buyer"] as const) {
    const chatId = role === "seller" ? d.seller_tg_id : d.buyer_tg_id;
    if (!chatId || done.has(role)) continue;
    const outcome = await showLive(ctx, { kind: "deal", dealId: d.id, role }, chatId, lang);
    if (outcome !== "refused") { done.add(role); any = true; } else failed = true;
    // Remember who is done so a retry does not message them again.
    run(ctx.db, "UPDATE outbox SET payload = ? WHERE id = ?", JSON.stringify({ ...p, done: [...done] }), row.id);
  }
  if (failed) throw new Error("telegram refused a deal message");
  return any;
}

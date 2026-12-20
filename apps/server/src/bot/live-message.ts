// The live pay message (research R7): one bot message per pass, and one per deal side, that follows the payment.
// Pass: waiting (Pay) → "Receiving… 0 of 1 block" → "Paid · You're in" with [Open channel]. Deal: awaiting payment →
// receiving → held by Kepil → delivered → payout sending → released or refunded with the Transaction ID.
//
// Edit or new message: a step the person only needs to see (Receiving…, Payout sending…) is a silent edit of the
// message they already have. A step they must hear about or act on (paid, part paid, money held, delivered, payout
// sent, refunded, expired, a dispute they did not open) is sent as a new message, which notifies, and the old one is
// edited to a one-line stub without buttons, so the chat keeps a single message with buttons. A new message is sent
// once per state (`tag`); a later change of the same state (a txid filled in) is an edit.
//
// Where it lives: kv "live:p:<passId>" and "live:d:<dealId>:<s|b>" hold the chat, the message_id, the language, the
// last edit time, the state shown and a hash of it. Ids of rows only in the key; the chat id only in the value. Once the
// message shows a final state (paid, released, refunded…) the entry stays a day as a marker, so a repeated or late
// event does not send the same news again. An entry goes at once when its pass or deal side no longer has a Telegram id,
// else after a TTL; nothing else deletes it, so a failed edit is retried (with backoff) until it lands.
//
// What it shows is rendered from the rows' current state, never from the event, so bursts coalesce: at most one edit per
// message every EDIT_SPACING_SEC, a later state waits in kv ("dirty") and flushLive (run by the notifier every 2 s)
// applies the newest one. An edit Telegram refuses because the message is gone (deleted, chat closed) falls back to a
// new message, which becomes the live one. "Message is not modified" is not an error.
import { createHash } from "node:crypto";
import type { Ctx, TelegramPort, TgButton } from "@qaqpa/core/ports";
import { all, kvGet, kvSet, one, run } from "@qaqpa/core/db";
import { links } from "@qaqpa/core/common";
import { zatToZec } from "@qaqpa/core/money";
import { fundingConfs } from "@qaqpa/core/deals";
import { fmtDate, fmtDateTime, t, type Lang } from "@qaqpa/core/texts";
import { blocksWord, etaText, lt, type LiveKey } from "./live-texts.ts";
import { oneLine } from "./clean.ts";

// ---------------------------------------------------------------- the port extension
/**
 * "ok": edited. "unchanged": Telegram said "message is not modified". "gone": the message cannot be edited any more
 * (deleted, can't be edited, chat closed, bot blocked). "invalid": Telegram refused this content (a bad button): the
 * caller keeps the message and does not send it again.
 */
export type EditResult = "ok" | "unchanged" | "gone" | "invalid";

/**
 * What a TelegramPort needs for live messages. Optional on purpose: a port without it (FakeTelegram in the demo and in
 * the older tests) keeps the old behaviour, one new message per event.
 */
export interface LiveTelegramPort {
  /** sendMessage that returns Telegram's message_id; null when Telegram refused (400/403). Throws on 429 or network errors. */
  sendTracked(chatId: string, text: string, opts?: { buttons?: TgButton[][] }): Promise<number | null>;
  /** editMessageText with a new inline keyboard (an empty one removes it). Throws on 429 or network errors. */
  editTracked(chatId: string, messageId: number, text: string, opts?: { buttons?: TgButton[][] }): Promise<EditResult>;
}

type LiveTg = TelegramPort & LiveTelegramPort;

export function liveTg(tg: TelegramPort): LiveTg | null {
  const x = tg as TelegramPort & Partial<LiveTelegramPort>;
  return typeof x.sendTracked === "function" && typeof x.editTracked === "function" ? (x as LiveTg) : null;
}

// ---------------------------------------------------------------- tuning
/** Telegram allows about one message a second per chat; one edit per message every 3 s keeps far below it. */
export const EDIT_SPACING_SEC = 3;
/** Deal states with no outbox event (buyer confirmed on the web, payout sending) reach the message within this. */
export const RECHECK_SEC = 30;
/** A pay message nobody paid is forgotten after a week, a deal side's after 120 days (deals end well before). */
const PASS_TTL_SEC = 7 * 86400;
const DEAL_TTL_SEC = 120 * 86400;
/** How long the marker of a message that reached its final state is kept. */
const FINAL_KEEP_SEC = 86400;
/** Passes (passes.ts) and deals (deals.ts settleDeals) count money as received at one confirmation. */
export const CONFIRMATIONS = 1;
/** Backoff after a failed edit or send: 6 s, 12 s, 24 s … at most 10 min, or longer if Telegram says so (429). */
const RETRY_MAX_SEC = 600;

// ---------------------------------------------------------------- entries
export type LiveRef = { kind: "pass"; passId: number } | { kind: "deal"; dealId: number; role: "seller" | "buyer" };

/**
 * chat, msg: the message. at: when it was sent. edit: last edit or send. hash: what it shows. tag: the state it shows.
 * dirty: a newer state waits. chk: last re-check (deals). fails, retry: failed attempts and the earliest next one.
 * fin: a final state (kept as a marker). j: the bot approved the pass holder's join request ("You're in" is true).
 */
interface Entry { chat: string; msg: number; lang: Lang; at: number; edit: number; hash: string; tag?: string; dirty?: 1; chk?: number; fails?: number; retry?: number; fin?: 1; j?: 1 }

export function liveKey(r: LiveRef): string {
  return r.kind === "pass" ? `live:p:${r.passId}` : `live:d:${r.dealId}:${r.role === "seller" ? "s" : "b"}`;
}

function refOf(key: string): LiveRef | null {
  const p = /^live:p:(\d+)$/.exec(key);
  if (p) return { kind: "pass", passId: Number(p[1]) };
  const d = /^live:d:(\d+):([sb])$/.exec(key);
  if (d) return { kind: "deal", dealId: Number(d[1]), role: d[2] === "s" ? "seller" : "buyer" };
  return null;
}

function parse(raw: string | null): Entry | null {
  if (!raw) return null;
  try {
    const e = JSON.parse(raw) as Entry;
    if (typeof e.chat !== "string" || !Number.isSafeInteger(e.msg) || typeof e.hash !== "string") return null;
    if (e.lang !== "ru" && e.lang !== "en" && e.lang !== "kk") e.lang = "ru";
    return e;
  } catch { return null; }
}

/** The live message currently stored for a pass or a deal side, if any (tests and the notifier read it). */
export function liveEntry(ctx: Ctx, r: LiveRef): { chatId: string; messageId: number; lang: Lang; dirty: boolean; final: boolean; fails: number } | null {
  const e = parse(kvGet(ctx.db, liveKey(r)));
  return e ? { chatId: e.chat, messageId: e.msg, lang: e.lang, dirty: e.dirty === 1, final: e.fin === 1, fails: e.fails ?? 0 } : null;
}

const put = (ctx: Ctx, key: string, e: Entry) => kvSet(ctx.db, key, JSON.stringify(e));
const drop = (ctx: Ctx, key: string) => { run(ctx.db, "DELETE FROM kv WHERE key = ?", key); };

/** Writes after an await only if the entry still names the same message (a handler may have sent a newer one). */
function casPut(ctx: Ctx, key: string, msg: number, next: Entry | null): void {
  const cur = parse(kvGet(ctx.db, key));
  if (!cur || cur.msg !== msg) return;
  if (next) put(ctx, key, next); else drop(ctx, key);
}

/** The entry once the message shows `view`. */
const shownNow = (e: Entry, view: Rendered, hash: string, now: number): Entry =>
  ({ ...e, edit: now, hash, tag: view.tag, dirty: undefined, fails: undefined, retry: undefined, chk: now, fin: view.final ? 1 : undefined });
/** The entry when the message already shows what the state renders to. */
const alreadyShown = (e: Entry, view: Rendered, now: number): Entry =>
  ({ ...e, tag: view.tag, dirty: undefined, fails: undefined, retry: undefined, chk: now, fin: view.final ? 1 : e.fin });

const hashOf = (text: string, buttons: TgButton[][]) => createHash("sha256").update(JSON.stringify([text, buttons])).digest("base64url").slice(0, 16);

/** Forgets the live message of a pass or a deal side (pass removed: its chat id must not outlive the pass's). */
export function forgetLive(ctx: Ctx, r: LiveRef): void { drop(ctx, liveKey(r)); }

/** Asks flushLive to re-render these messages at its next run (state changed without an outbox event). */
export function markLiveDirty(ctx: Ctx, refs: LiveRef[]): void {
  for (const r of refs) {
    const key = liveKey(r);
    const e = parse(kvGet(ctx.db, key));
    if (e && !e.dirty) put(ctx, key, { ...e, dirty: 1 });
  }
}

/** The bot approved the pass holder's join request: the live message may say "You're in". */
export function markLiveJoined(ctx: Ctx, passId: number): void {
  const key = liveKey({ kind: "pass", passId });
  const e = parse(kvGet(ctx.db, key));
  if (e && !e.j) put(ctx, key, { ...e, j: 1 });
}

// ---------------------------------------------------------------- rendering (from the rows' current state)
/** tag: the state shown. notify: a new message (which notifies) rather than a silent edit when this state arrives. */
export interface Rendered { text: string; buttons: TgButton[][]; final: boolean; notify: boolean; tag: string }

const unit = (ctx: Ctx) => (ctx.cfg.NETWORK === "testnet" ? "TAZ" : "ZEC");
const when = (sec: number | null) => (sec == null ? "—" : fmtDateTime(sec));
/** Cuts by code points, so an emoji is never split in half (half a surrogate pair is invalid UTF-8 for Telegram). */
export const clip = (s: string, n: number) => { const a = Array.from(s); return a.length > n ? `${a.slice(0, n - 1).join("")}…` : s; };
const whatOf = (termsJson: string) => {
  let what = "";
  try { what = String((JSON.parse(termsJson) as { what?: unknown }).what ?? ""); } catch { /* keep empty */ }
  return clip(what.replace(/\s+/g, " ").trim(), 80);
};
const progress = (lang: Lang, n = CONFIRMATIONS) => ({ n, blocks: blocksWord(lang, n), eta: etaText(lang, n) });

interface PassLive { id: number; token: string; addr_index: number; status: string; expires_at: number | null; title: string; invite_link: string | null; join_request_pending: number; to_id: string | null }

function renderPass(ctx: Ctx, passId: number, lang: Lang, joined: boolean): Rendered | null {
  const p = one<PassLive>(ctx.db,
    `SELECT p.id, p.token, p.addr_index, p.status, p.expires_at, p.join_request_pending, COALESCE(p.tg_user_chat_id, p.tg_user_id) AS to_id,
       pl.title, pl.invite_link FROM passes p JOIN plans pl ON pl.id = p.plan_id WHERE p.id = ?`, passId);
  if (!p || p.to_id == null) return null; // no Telegram id any more: nothing to show it to
  const v = { number: p.addr_index, title: p.title };
  const page = links.pass(ctx, p.token);
  const pageRow: TgButton[] = [{ text: t(lang, "btn.pass_page"), url: page }];
  const inChat: TgButton[] = [{ text: t(lang, "btn.pay_in_chat"), data: `p:chat:${p.token}` }];
  const show = (key: LiveKey, buttons: TgButton[][], o: { vars?: Record<string, string | number>; final?: boolean; notify?: boolean; tag?: string } = {}): Rendered =>
    ({ text: lt(lang, key, { ...v, ...o.vars }), buttons, final: !!o.final, notify: !!o.notify, tag: o.tag ?? key });
  switch (p.status) {
    case "awaiting":
      return show("pass.waiting", [[{ text: t(lang, "btn.pay"), url: page }], inChat]);
    case "seen":
      // A join request is waiting for the bot to approve it; a pass linked with /start gets the channel button instead.
      return show(p.join_request_pending ? "pass.receiving" : "pass.receiving_link", [pageRow], { vars: progress(lang), tag: "pass.receiving" });
    case "partial":
      return show("pass.partial", [[{ text: lt(lang, "btn.pay_rest"), url: page }], inChat],
        { vars: { rest: lt(lang, "btn.pay_rest"), chat: t(lang, "btn.pay_in_chat") }, notify: true });
    case "active":
    case "grace": {
      // The join-request link: opens the channel for a member, and files a request the bot approves for anyone else.
      const open: TgButton[][] = p.invite_link ? [[{ text: lt(lang, "btn.open_channel"), url: p.invite_link }]] : [];
      const life = p.expires_at == null;
      const date: Record<string, string> = life ? {} : { date: fmtDate(p.expires_at!) };
      const key: LiveKey = joined ? (life ? "pass.paid_lifetime" : "pass.paid") : (life ? "pass.paid_join_lifetime" : "pass.paid_join");
      const button = p.invite_link ? lt(lang, "btn.open_channel") : t(lang, "btn.pass_page");
      // One state, whichever copy: "You're in" once the approval lands is an edit, not a second notification.
      return show(key, [...open, pageRow], { vars: { ...date, button }, final: true, notify: true, tag: "pass.paid" });
    }
    default:
      return show("pass.ended", [[{ text: t(lang, "btn.renew"), url: page }]], { final: true });
  }
}

interface DealLive {
  id: number; kind: string; status: string; terms_json: string; asset_ref: string | null; price_zat: number; funded_zat: number; address: string;
  pay_by: number | null; deliver_by: number | null; accept_by: number | null; seller_token: string; buyer_token: string;
  seller_tg_id: string | null; buyer_tg_id: string | null; dispute_json: string | null;
}
const DEAL_COLS = "id, kind, status, terms_json, asset_ref, price_zat, funded_zat, address, pay_by, deliver_by, accept_by, seller_token, buyer_token, seller_tg_id, buyer_tg_id, dispute_json";

/**
 * Where the buyer's payment stands while the deal awaits it. funded_zat counts confirmed money (deals.ts settleDeals);
 * more seen than confirmed means something is on its way. got and rest in zat.
 */
export function dealPayState(ctx: Ctx, d: { id: number; price_zat: number; funded_zat: number }): { state: "await" | "receiving" | "partial"; got: number; rest: number } {
  const seen = one<{ z: number }>(ctx.db, "SELECT COALESCE(SUM(zat), 0) AS z FROM receipts WHERE wallet = 'escrow' AND deal_id = ? AND confirmations >= 0", d.id)?.z ?? 0;
  const got = d.funded_zat;
  const rest = Math.max(0, d.price_zat - got);
  if (seen > got || (got === 0 && one(ctx.db, "SELECT 1 AS x FROM events WHERE deal_id = ? AND type = 'payment_seen'", d.id))) return { state: "receiving", got, rest };
  return { state: got > 0 ? "partial" : "await", got, rest };
}

/** The seller's delivery note under the buyer's "delivered" message, in quotes and on one line; "" without one. */
export function deliveryNote(ctx: Ctx, dealId: number, lang: Lang): string {
  const data = one<{ data: string | null }>(ctx.db, "SELECT data FROM events WHERE deal_id = ? AND type = 'delivered' ORDER BY id DESC LIMIT 1", dealId)?.data;
  let note = "";
  try { note = oneLine(String((JSON.parse(data ?? "{}") as { note?: unknown }).note ?? "")); } catch { /* no note */ }
  return note ? `\n\n${t(lang, "deal.seller_note", { note })}` : "";
}

/** The deal's refund payout (amount and address), the sent one when `sent`; null before it exists. */
function refundRow(ctx: Ctx, dealId: number, sent: boolean): { zat: number; to_ua: string } | null {
  return one<{ zat: number; to_ua: string }>(ctx.db,
    `SELECT zat, to_ua FROM deal_payouts WHERE deal_id = ? AND kind = 'refund'${sent ? " AND txid IS NOT NULL" : ""} ORDER BY rowid DESC LIMIT 1`, dealId) ?? null;
}

/** "utest1fyx9…v0vxfn7": enough of the address for a person to recognise their own wallet. */
const uaTail = (ua: string): string => (ua.length > 20 ? `${ua.slice(0, 10)}…${ua.slice(-7)}` : ua);

function renderDeal(ctx: Ctx, dealId: number, role: "seller" | "buyer", lang: Lang): Rendered | null {
  const d = one<DealLive>(ctx.db, `SELECT ${DEAL_COLS} FROM deals WHERE id = ?`, dealId);
  if (!d || (role === "seller" ? d.seller_tg_id : d.buyer_tg_id) == null) return null;
  const token = role === "seller" ? d.seller_token : d.buyer_token;
  const page = links.deal(ctx, token);
  const pageRow: TgButton[] = [{ text: t(lang, "btn.deal_page"), url: page }];
  const money = (zat: number) => `${zatToZec(zat)} ${unit(ctx)}`;
  const v = { id: d.id, what: whatOf(d.terms_json), amount: money(d.price_zat), payBy: when(d.pay_by), deliverBy: when(d.deliver_by), acceptBy: when(d.accept_by) };
  const show = (key: LiveKey, o: { buttons?: TgButton[][]; vars?: Record<string, string | number>; final?: boolean; notify?: boolean } = {}): Rendered =>
    ({ text: lt(lang, key, { ...v, ...o.vars }), buttons: o.buttons ?? [pageRow], final: !!o.final, notify: !!o.notify, tag: key });
  const withNote = (m: Rendered): Rendered => ({ ...m, text: m.text + deliveryNote(ctx, d.id, lang) });
  const final = { final: true, notify: true };

  switch (d.status) {
    case "offered":
      return show("deal.offered");
    case "awaiting_payment": {
      const pay = dealPayState(ctx, d);
      // A channel sale counts as paid at FUND_NOTIFY_CONFS confirmations (G18), a service at 1.
      if (pay.state === "receiving") return show("deal.receiving", { vars: progress(lang, fundingConfs(ctx, d.kind)) });
      if (role === "seller") return show("deal.await_seller");
      // The address stays off the chat until the buyer asks for it ("Pay right here"), like a pass.
      const inChat: TgButton[] = [{ text: t(lang, "btn.pay_in_chat"), data: `d:pay:${token}` }];
      if (pay.state === "partial") {
        return show("deal.partial_buyer", { buttons: [[{ text: lt(lang, "btn.pay_rest"), url: page }], inChat], vars: { got: money(pay.got), rest: money(pay.rest) }, notify: true });
      }
      return show("deal.await_buyer", { buttons: [[{ text: lt(lang, "btn.pay_amount", { amount: v.amount }), url: page }], inChat] });
    }
    case "funded":
    case "awaiting_transfer":
    case "in_progress": {
      // Money held: the buyer hears the payment is confirmed, the seller that the work can start.
      if (d.kind === "tg_username") {
        const name = d.asset_ref ?? "";
        const gap = t(lang, "deal.username_gap", { name });
        if (role === "seller") return show("deal.held_seller_username", { vars: { steps: `${t(lang, "deal.username_steps_seller", { name })}\n\n${gap}` }, notify: true });
        const button = t(lang, "btn.username_set");
        return show("deal.held_buyer_username", {
          buttons: [[{ text: button, data: `d:usr:${token}` }], pageRow],
          vars: { steps: `${t(lang, "deal.username_steps_buyer", { name, button })}\n\n${gap}` }, notify: true,
        });
      }
      if (role === "buyer") return show("deal.held_buyer", { notify: true });
      if (d.kind !== "service") {
        return show("deal.held_seller_channel", { vars: { steps: `${t(lang, "deal.transfer_steps")}\n${t(lang, "deal.remove_old_owner_hint")}` }, notify: true });
      }
      const delivered: TgButton[][] = d.status === "in_progress" ? [[{ text: t(lang, "btn.delivered"), data: `d:dlv:${token}` }]] : [];
      return show("deal.held_seller_service", { buttons: [...delivered, pageRow], vars: { button: t(lang, "btn.delivered") }, notify: true });
    }
    case "delivered":
      if (role === "seller") return show("deal.delivered_seller");
      return withNote(show("deal.delivered_buyer", { buttons: [[{ text: t(lang, "btn.received"), data: `d:rcv:${token}` }, { text: t(lang, "btn.problem"), data: `d:prb:${token}` }], pageRow], notify: true }));
    case "verified":
    case "releasing":
      // The buyer confirmed (or the bot saw the new channel owner): news for the seller, the buyer's own doing.
      return show("deal.verified", { notify: role === "seller" });
    case "disputed": {
      let opener: string | null = null;
      try { const j = JSON.parse(d.dispute_json ?? "{}") as Record<string, unknown>; opener = typeof j.buyer === "string" ? "buyer" : typeof j.seller === "string" ? "seller" : null; } catch { /* a system dispute */ }
      return show("deal.disputed", { notify: opener !== role });
    }
    case "refunding": {
      // MONEY-1: news for both sides (a new message, not a silent edit); the seller is told to hand nothing over.
      // Both are told how much goes back and when, the buyer also where, so nobody has to open the page to find out.
      const p = refundRow(ctx, d.id, false);
      const vars = { refund: p ? money(p.zat) : v.amount, ua: p ? uaTail(p.to_ua) : "", n: ctx.cfg.ESCROW_SPEND_CONFS };
      if (role === "buyer") return show("deal.refunding_buyer", { vars, notify: true });
      const r = show("deal.refunding", { vars, notify: true });
      return { ...r, text: `${r.text}\n${t(lang, "deal.refund_seller_note")}` };
    }
    case "released":
    case "refunded": {
      const txid = one<{ txid: string | null }>(ctx.db, "SELECT txid FROM deal_payouts WHERE deal_id = ? AND txid IS NOT NULL ORDER BY rowid DESC LIMIT 1", d.id)?.txid ?? "";
      if (d.status === "released") return show("deal.released", { vars: { txid: txid || "—" }, ...final });
      if (!txid) return show("deal.refunded_dust", final);
      const p = refundRow(ctx, d.id, true);
      const vars = { txid, refund: p ? money(p.zat) : "—", ua: p ? uaTail(p.to_ua) : "" };
      return show(role === "buyer" ? "deal.refunded_buyer" : "deal.refunded", { vars, ...final });
    }
    case "expired":
      return show("deal.expired", final);
    case "cancelled":
      // deal_cancelled sends its own message (notifier), so this edit only takes the buttons away.
      return show("deal.cancelled", { final: true });
    default:
      return null;
  }
}

/** What the live message of a pass or a deal side shows now; null when the row is gone or the state has no message. */
export function renderLive(ctx: Ctx, r: LiveRef, lang: Lang, joined = false): Rendered | null {
  return r.kind === "pass" ? renderPass(ctx, r.passId, lang, joined) : renderDeal(ctx, r.dealId, r.role, lang);
}

/** The one line an older live message is edited to once a newer one replaced it. */
function renderStub(ctx: Ctx, r: LiveRef, lang: Lang): string | null {
  if (r.kind === "pass") {
    const p = one<{ addr_index: number; title: string }>(ctx.db, "SELECT p.addr_index, pl.title FROM passes p JOIN plans pl ON pl.id = p.plan_id WHERE p.id = ?", r.passId);
    return p ? lt(lang, "pass.stub", { number: p.addr_index, title: p.title }) : null;
  }
  const d = one<{ id: number; terms_json: string }>(ctx.db, "SELECT id, terms_json FROM deals WHERE id = ?", r.dealId);
  return d ? lt(lang, "deal.stub", { id: d.id, what: whatOf(d.terms_json) }) : null;
}

/**
 * "Pay right here" on a deal (handlers.ts "d:pay"): the exact amount left and the escrow address with copy buttons, for
 * the buyer only. Not a live message: the live one keeps the address out of the chat until the buyer asks.
 */
export function renderDealPayInChat(ctx: Ctx, dealId: number, lang: Lang): { text: string; buttons?: TgButton[][] } | null {
  const d = one<DealLive>(ctx.db, `SELECT ${DEAL_COLS} FROM deals WHERE id = ?`, dealId);
  if (!d) return null;
  if (d.status !== "awaiting_payment") return { text: lt(lang, "deal.pay_closed", { id: d.id }) };
  const pay = dealPayState(ctx, d);
  if (pay.state === "receiving") return { text: lt(lang, "deal.pay_seen", { id: d.id }) };
  const zec = zatToZec(pay.rest);
  const testnet = ctx.cfg.NETWORK === "testnet" ? `\n\n${t(lang, "pass.testnet_note")}` : "";
  return {
    text: lt(lang, "deal.pay_in_chat", { id: d.id, amount: `${zec} ${unit(ctx)}`, payBy: when(d.pay_by), address: d.address }) + testnet,
    buttons: [[{ text: t(lang, "btn.copy_amount"), copy: zec }, { text: t(lang, "btn.copy_address"), copy: d.address }],
      [{ text: t(lang, "btn.deal_page"), url: links.deal(ctx, d.buyer_token) }]],
  };
}

// ---------------------------------------------------------------- sending and editing
/**
 * Sends a message that becomes the live message of `r` (an older one is left as it is, and no longer edited). Without a
 * port that tracks messages: a plain sendMessage, as before.
 * Returns what sendMessage returns: false when Telegram refused. Throws on 429 and network errors.
 */
export async function sendLive(ctx: Ctx, r: LiveRef, chatId: string, text: string, buttons: TgButton[][], lang: Lang,
  opts: { final?: boolean; tag?: string; joined?: boolean } = {}): Promise<boolean> {
  const tg = liveTg(ctx.tg);
  if (!tg) return ctx.tg.sendMessage(chatId, text, buttons.length ? { buttons } : undefined);
  const id = await tg.sendTracked(chatId, text, buttons.length ? { buttons } : undefined);
  if (id === null) return false;
  const now = ctx.clock.now();
  put(ctx, liveKey(r), {
    chat: chatId, msg: id, lang, at: now, edit: now, hash: hashOf(text, buttons),
    ...(opts.tag ? { tag: opts.tag } : {}), ...(opts.final ? { fin: 1 as const } : {}), ...(opts.joined ? { j: 1 as const } : {}),
  });
  return true;
}

/**
 * "sent": a new message (Telegram notified the user). "edited", "unchanged": the old one, silently. "deferred": waits in
 * kv for flushLive (spacing, or a failed attempt in backoff). "refused": Telegram refused the new message. "none": no row.
 */
export type LiveOutcome = "edited" | "deferred" | "unchanged" | "sent" | "refused" | "none";

function retryAfter(err: unknown): number {
  const p = (err as { parameters?: { retry_after?: unknown } } | null)?.parameters?.retry_after;
  return typeof p === "number" && p > 0 ? p : 0;
}

function scrub(e: unknown): string {
  const s = e instanceof Error ? e.message : String(e);
  return s.replace(/\d{6,}:[\w-]{20,}/g, "<token>").replace(/-?\d{7,}/g, "<id>").slice(0, 160);
}

/** A failed edit or send: keep the entry, mark it for flushLive and back off. Only the TTL deletes it. */
function failLater(ctx: Ctx, key: string, e: Entry, err: unknown, extra: Partial<Entry>): void {
  const fails = (e.fails ?? 0) + 1;
  const now = ctx.clock.now();
  const wait = Math.min(RETRY_MAX_SEC, Math.max(retryAfter(err), 3 * 2 ** Math.min(fails, 8)));
  casPut(ctx, key, e.msg, { ...e, ...extra, dirty: 1, fails, retry: now + wait, chk: now });
  ctx.log.warn("live message update failed", { key, attempts: fails, retryInSec: wait, error: scrub(err) });
}

/** The older message, once a new one replaced it: one line, no buttons. Best effort. */
async function stub(ctx: Ctx, tg: LiveTg, r: LiveRef, old: Entry): Promise<void> {
  const text = renderStub(ctx, r, old.lang);
  if (!text) return;
  try { await tg.editTracked(old.chat, old.msg, text, { buttons: [] }); } catch (err) {
    ctx.log.warn("live message stub failed", { key: liveKey(r), error: scrub(err) });
  }
}

/**
 * Brings the live message of `r` to the current state. `e` is the entry for this chat, or null (then a new message).
 * With an entry, a failed edit or send is recorded for flushLive and "deferred" is returned; without one it throws.
 */
async function bring(ctx: Ctx, tg: LiveTg, r: LiveRef, e: Entry | null, chatId: string, lang: Lang, joined: boolean): Promise<LiveOutcome> {
  const key = liveKey(r);
  const view = renderLive(ctx, r, lang, joined);
  if (!view) { drop(ctx, key); return "none"; }
  const now = ctx.clock.now();
  const j: Partial<Entry> = joined ? { j: 1 } : {};
  const hash = hashOf(view.text, view.buttons);
  let replace = false; // a new message replaces one that still exists, which then becomes a stub
  if (e) {
    if (hash === e.hash) { put(ctx, key, { ...alreadyShown(e, view, now), ...j }); return "unchanged"; }
    if (e.retry && e.retry > now) { put(ctx, key, { ...e, ...j, dirty: 1 }); return "deferred"; }
    // A new state the person must hear about: a new message (below). Anything else: an edit of the one they have.
    replace = view.notify && view.tag !== e.tag;
    if (!replace) {
      if (now - e.edit < EDIT_SPACING_SEC) { put(ctx, key, { ...e, ...j, dirty: 1 }); return "deferred"; }
      let res: EditResult;
      try { res = await tg.editTracked(e.chat, e.msg, view.text, { buttons: view.buttons }); } catch (err) { failLater(ctx, key, e, err, j); return "deferred"; }
      if (res !== "gone") {
        // "invalid": Telegram refused this content; recorded as shown so the same edit is not tried again.
        if (res === "invalid") ctx.log.warn("live message edit refused", { key, tag: view.tag });
        casPut(ctx, key, e.msg, { ...shownNow(e, view, hash, ctx.clock.now()), ...j });
        return res === "ok" ? "edited" : "unchanged";
      }
      // Deleted, or the chat is closed: say it again in a new message, which replaces the entry.
    }
  }
  let sent: boolean;
  try {
    sent = await sendLive(ctx, r, chatId, view.text, view.buttons, lang, { final: view.final, tag: view.tag, joined });
  } catch (err) {
    if (!e) throw err; // nothing in kv to retry from: the outbox retries the event
    failLater(ctx, key, e, err, j);
    return "deferred";
  }
  if (!sent) { if (e) casPut(ctx, key, e.msg, null); return "refused"; } // bot blocked: nothing more to do
  if (replace && e) await stub(ctx, tg, r, e);
  return "sent";
}

/**
 * Brings the live message of `r` in `chatId` to the current state: an edit when there is one (or a deferred edit when
 * the last one was under EDIT_SPACING_SEC ago), a new message for news (and the old one becomes a stub), or a new
 * message when there is none yet. Needs liveTg(ctx.tg). `joined`: the bot has just approved the pass holder's join
 * request. Throws on 429 and network errors only when there was no message yet (the outbox retries); a failed edit of
 * an existing message waits in kv for flushLive instead.
 */
export async function showLive(ctx: Ctx, r: LiveRef, chatId: string, lang: Lang, opts: { joined?: boolean } = {}): Promise<LiveOutcome> {
  const tg = liveTg(ctx.tg);
  if (!tg) throw new Error("showLive needs a port with sendTracked and editTracked");
  const e0 = parse(kvGet(ctx.db, liveKey(r)));
  const e = e0 && e0.chat === chatId ? e0 : null;
  return bring(ctx, tg, r, e, chatId, e?.lang ?? lang, !!opts.joined || e?.j === 1);
}

/**
 * Applies deferred states whose spacing or backoff has passed, re-checks deal messages every RECHECK_SEC, and drops
 * entries past their TTL or whose pass or deal side has no Telegram id any more. Called by deliverOutbox (every 2 s).
 * Never throws; returns how many messages it edited or sent.
 */
export async function flushLive(ctx: Ctx): Promise<number> {
  const tg = liveTg(ctx.tg);
  if (!tg) return 0;
  const now = ctx.clock.now();
  const at = "CASE WHEN json_valid(value) THEN json_extract(value, '$.at') ELSE 0 END";
  run(ctx.db, `DELETE FROM kv WHERE key >= 'live:p:' AND key < 'live:p;' AND ${at} <= ?`, now - PASS_TTL_SEC);
  run(ctx.db, `DELETE FROM kv WHERE key >= 'live:d:' AND key < 'live:d;' AND ${at} <= ?`, now - DEAL_TTL_SEC);
  run(ctx.db, `DELETE FROM kv WHERE key >= 'live:' AND key < 'live;' AND CASE WHEN json_valid(value)
    THEN json_extract(value, '$.fin') = 1 AND json_extract(value, '$.edit') <= ? ELSE 0 END`, now - FINAL_KEEP_SEC);
  // A chat id must not outlive the row's Telegram id (pass forgotten or expired, deal side unbound).
  run(ctx.db, `DELETE FROM kv WHERE key >= 'live:p:' AND key < 'live:p;' AND NOT EXISTS (SELECT 1 FROM passes p
    WHERE p.id = CAST(substr(kv.key, 8) AS INTEGER) AND COALESCE(p.tg_user_chat_id, p.tg_user_id) IS NOT NULL)`);
  run(ctx.db, `DELETE FROM kv WHERE key >= 'live:d:' AND key < 'live:d;' AND NOT EXISTS (SELECT 1 FROM deals d
    WHERE d.id = CAST(substr(kv.key, 8, instr(substr(kv.key, 8), ':') - 1) AS INTEGER)
      AND (CASE substr(kv.key, -1) WHEN 's' THEN d.seller_tg_id ELSE d.buyer_tg_id END) IS NOT NULL)`);
  const rows = all<{ key: string }>(ctx.db,
    `SELECT key FROM kv WHERE key >= 'live:' AND key < 'live;' AND CASE WHEN json_valid(value) THEN
       COALESCE(json_extract(value, '$.retry'), 0) <= ? AND (json_extract(value, '$.dirty') = 1
         OR (key >= 'live:d:' AND key < 'live:d;' AND json_extract(value, '$.fin') IS NULL
           AND COALESCE(json_extract(value, '$.chk'), json_extract(value, '$.at')) <= ?))
     ELSE 1 END ORDER BY key`, now, now - RECHECK_SEC);
  let n = 0;
  for (const row of rows) {
    // Read now, not with the query: an earlier edit in this loop awaited, and a handler may have sent a newer message.
    const r = refOf(row.key);
    const e = parse(kvGet(ctx.db, row.key));
    if (!r || !e) { drop(ctx, row.key); continue; }
    if (e.retry && e.retry > now) continue;
    try {
      const out = await bring(ctx, tg, r, e, e.chat, e.lang, e.j === 1);
      if (out === "edited" || out === "sent") n++;
    } catch (err) {
      ctx.log.warn("live message flush failed", { key: row.key, error: scrub(err) });
    }
  }
  return n;
}

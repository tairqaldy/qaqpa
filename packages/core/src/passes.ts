// Passes: plans, checkout quotes, settling payments, and the pass lifecycle. Owner: W-PASS.
// Spec: architecture.md §3, §4, §5 and tz.md F-PASS-*. Money rules are in architecture.md §5.
import type { Ctx } from "./ports.ts";
import type { PassDTO, PassStatus, PaymentDTO, PlanDTO, QuoteDTO } from "./dto.ts";
import { AppError, enqueue, links, logEvent, newToken, sha256 } from "./common.ts";
import { all, kvGet, nextAddressIndex, one, run, tx } from "./db.ts";
import { almatyDate, iso, quoteZat, tiynToKzt, zatToTiyn, zatToZec, zecToZat } from "./money.ts";
import { reminderOffsets } from "./config.ts";
import { zip321 } from "./zip321.ts";
import { insertSimulatedReceipt, pollWallet } from "./receipts.ts";

export interface NewPlan { slug: string; title: string; chatId: string; priceTiyn: number; periodSec: number | null; graceSec: number; maxPeriods: number }
export interface PlanRow { id: number; slug: string; title: string; chat_id: string; invite_link: string | null; price_tiyn: number; period_sec: number | null; grace_sec: number; max_periods: number; active: number; created_at: number }
export interface PassRow { id: number; plan_id: number; addr_index: number; address: string; token: string; tg_user_id: string | null; tg_user_chat_id: string | null; join_request_pending: number; status: string; expires_at: number | null; credit_tiyn: number; reminders_sent: string; created_at: number; updated_at: number }

interface QuoteRow { id: number; pass_id: number; periods: number; zat: number; price_tiyn: number; zec_usd_micros: number; usd_kzt_micros: number; created_at: number; expires_at: number }
interface ReceiptRow { wallet: string; txid: string; vout: number; pass_id: number | null; zat: number; confirmations: number; seen_at: number; mined_at: number | null; settle_tiyn: number | null; simulated: number; transparent_in?: number | null }

const DAY = 86400;
const QUOTE_TTL = 1800;
const TOLERANCE_PCT = 98;

// ---------------------------------------------------------------- plans
/** Creates a plan; asks Telegram for its join-request link (stored in plans.invite_link). Slug: [a-z0-9-]{2,40}. */
export async function createPlan(ctx: Ctx, p: NewPlan): Promise<PlanDTO> {
  if (!/^[a-z0-9-]{2,40}$/.test(p.slug)) throw new AppError("invalid", "Plan name must be 2-40 characters: a-z, 0-9, dash.");
  if (!p.title.trim() || p.title.length > 120) throw new AppError("invalid", "Plan title is required (up to 120 characters).");
  if (!p.chatId.trim()) throw new AppError("invalid", "Telegram channel is required.");
  if (!Number.isSafeInteger(p.priceTiyn) || p.priceTiyn <= 0) throw new AppError("invalid", "Price must be above zero.");
  if (!Number.isSafeInteger(p.maxPeriods) || p.maxPeriods < 1 || p.maxPeriods > 36) throw new AppError("invalid", "Periods must be between 1 and 36.");
  if (p.periodSec !== null && (!Number.isSafeInteger(p.periodSec) || p.periodSec <= 0)) throw new AppError("invalid", "Period is not valid.");
  if (!Number.isSafeInteger(p.graceSec) || p.graceSec < 0) throw new AppError("invalid", "Grace period is not valid.");
  if (one(ctx.db, "SELECT 1 AS x FROM plans WHERE slug = ?", p.slug)) throw new AppError("conflict", "A plan with this name already exists.");

  let link: string | null = null;
  try {
    link = await ctx.tg.createJoinRequestLink(p.chatId, p.title);
  } catch (e) {
    ctx.log.warn("plan join link failed", { slug: p.slug, error: e instanceof Error ? e.message : String(e) });
  }
  run(ctx.db,
    "INSERT INTO plans(slug, title, chat_id, invite_link, price_tiyn, period_sec, grace_sec, max_periods, active, created_at) VALUES (?,?,?,?,?,?,?,?,1,?)",
    p.slug, p.title.trim(), p.chatId.trim(), link, p.priceTiyn, p.periodSec, p.graceSec, p.maxPeriods, ctx.clock.now());
  return planDTO(ctx, one<PlanRow>(ctx.db, "SELECT * FROM plans WHERE slug = ?", p.slug)!);
}

export function listPlans(ctx: Ctx): PlanDTO[] {
  return all<PlanRow>(ctx.db, "SELECT * FROM plans WHERE active = 1 ORDER BY id").map((r) => planDTO(ctx, r));
}

export function getPlan(ctx: Ctx, slug: string): PlanDTO | null {
  const r = one<PlanRow>(ctx.db, "SELECT * FROM plans WHERE slug = ? AND active = 1", slug);
  return r ? planDTO(ctx, r) : null;
}

export function planDTO(_ctx: Ctx, row: PlanRow): PlanDTO {
  return {
    slug: row.slug,
    title: row.title,
    price: { tiyn: String(row.price_tiyn), kzt: tiynToKzt(row.price_tiyn) },
    periodDays: row.period_sec === null ? null : row.period_sec / DAY,
    graceDays: row.grace_sec / DAY,
    maxPeriods: row.max_periods,
    joinUrl: row.invite_link,
  };
}

function planOf(ctx: Ctx, planId: number): PlanRow {
  return one<PlanRow>(ctx.db, "SELECT * FROM plans WHERE id = ?", planId)!;
}

// ---------------------------------------------------------------- quotes
function checkPeriods(plan: PlanRow, periods: number): number {
  if (plan.period_sec === null) return 1; // lifetime: always one payment
  if (!Number.isInteger(periods) || periods < 1 || periods > plan.max_periods) throw new AppError("invalid", `Choose between 1 and ${plan.max_periods} periods.`);
  return periods;
}

async function liveRates(ctx: Ctx): Promise<{ zec: number; kzt: number }> {
  try {
    const [z, k] = await Promise.all([ctx.rates.liveZecUsd(), ctx.rates.liveUsdKzt()]);
    return { zec: z.micros, kzt: k.micros };
  } catch (e) {
    ctx.log.warn("live rates failed", { error: e instanceof Error ? e.message : String(e) });
    throw new AppError("unavailable", "Exchange rates are not available right now. Try again in a minute.");
  }
}

function insertQuote(ctx: Ctx, passId: number, plan: PlanRow, periods: number, rates: { zec: number; kzt: number }): QuoteRow {
  const now = ctx.clock.now();
  const price = plan.price_tiyn * periods;
  const zat = quoteZat(price, rates.zec, rates.kzt);
  const r = run(ctx.db,
    "INSERT INTO quotes(pass_id, periods, zat, price_tiyn, zec_usd_micros, usd_kzt_micros, created_at, expires_at) VALUES (?,?,?,?,?,?,?,?)",
    passId, periods, zat, price, rates.zec, rates.kzt, now, now + QUOTE_TTL);
  return one<QuoteRow>(ctx.db, "SELECT * FROM quotes WHERE id = ?", r.lastId)!;
}

function latestQuote(ctx: Ctx, passId: number): QuoteRow | undefined {
  return one<QuoteRow>(ctx.db, "SELECT * FROM quotes WHERE pass_id = ? ORDER BY created_at DESC, id DESC LIMIT 1", passId);
}

function quoteDTO(pass: PassRow, q: QuoteRow): QuoteDTO {
  return {
    zat: String(q.zat),
    zec: zatToZec(q.zat),
    kzt: tiynToKzt(q.price_tiyn),
    periods: q.periods,
    uri: zip321({ address: pass.address, zat: q.zat, memo: `Pass ${pass.addr_index}` }),
    expiresAt: iso(q.expires_at),
  };
}

/** New 30-minute quote for `periods` (1..maxPeriods; lifetime plans: always 1). */
export async function newQuote(ctx: Ctx, token: string, periods: number): Promise<QuoteDTO> {
  const pass = passByToken(ctx, token);
  if (!pass) throw new AppError("not_found", "Pass not found.");
  const plan = planOf(ctx, pass.plan_id);
  const n = checkPeriods(plan, periods);
  const rates = await liveRates(ctx);
  const q = insertQuote(ctx, pass.id, plan, n, rates);
  return quoteDTO(pass, q);
}

// ---------------------------------------------------------------- passes
async function nextIndex(ctx: Ctx): Promise<number> {
  // A database with no cursor yet reads the wallet's full history first, so payments made to an earlier database's
  // passes are stored with no owner and lift the floor, instead of landing on a new pass at the same index.
  if (kvGet(ctx.db, "cursor:watch") === null) await pollWallet(ctx, "watch");
  return nextAddressIndex(ctx.db, "watch", ctx.cfg.ADDRESS_INDEX_OFFSET);
}

/**
 * Creates a pass with its own address (next free index ≥ ADDRESS_INDEX_OFFSET + 1) and a quote for `periods`.
 * From the bot (join request): tgUserId, tgUserChatId and joinRequest = true. From the web (/join/<slug>): none.
 * Throws AppError("not_found") for an unknown or inactive plan, ("invalid") for periods outside 1..maxPeriods.
 */
export async function createPass(ctx: Ctx, p: { planSlug: string; periods?: number; tgUserId?: string; tgUserChatId?: string; joinRequest?: boolean }): Promise<{ passId: number; token: string; number: number; url: string }> {
  const plan = one<PlanRow>(ctx.db, "SELECT * FROM plans WHERE slug = ? AND active = 1", p.planSlug);
  if (!plan) throw new AppError("not_found", "Plan not found.");
  const periods = checkPeriods(plan, p.periods ?? 1);
  const rates = await liveRates(ctx);
  const token = newToken();

  for (let attempt = 0; ; attempt++) {
    const index = await nextIndex(ctx);
    const address = await ctx.watch.addressAt(index);
    try {
      const out = tx(ctx.db, () => {
        const now = ctx.clock.now();
        const r = run(ctx.db,
          "INSERT INTO passes(plan_id, addr_index, address, token, tg_user_id, tg_user_chat_id, join_request_pending, status, expires_at, credit_tiyn, reminders_sent, created_at, updated_at) VALUES (?,?,?,?,?,?,?, 'awaiting', NULL, 0, '', ?, ?)",
          plan.id, index, address, token, p.tgUserId ?? null, p.tgUserChatId ?? null, p.joinRequest ? 1 : 0, now, now);
        insertQuote(ctx, r.lastId, plan, periods, rates);
        logEvent(ctx, { type: "pass.created", passId: r.lastId, data: { plan: plan.slug, periods } });
        return r.lastId;
      });
      return { passId: out, token, number: index, url: links.pass(ctx, token) };
    } catch (e) {
      const msg = e instanceof Error ? e.message : "";
      if (attempt === 0 && /UNIQUE/i.test(msg) && /addr_index/.test(msg)) continue;
      throw e;
    }
  }
}

export function passByToken(ctx: Ctx, token: string): PassRow | null {
  if (typeof token !== "string" || token.length < 16 || token.length > 64) return null;
  return one<PassRow>(ctx.db, "SELECT * FROM passes WHERE token = ?", token) ?? null;
}
export function passById(ctx: Ctx, id: number): PassRow | null {
  return one<PassRow>(ctx.db, "SELECT * FROM passes WHERE id = ?", id) ?? null;
}

/** The checkout/pass page. Refreshes an expired quote (same periods) before answering. null = unknown token. */
export async function getPassDTO(ctx: Ctx, token: string): Promise<PassDTO | null> {
  const pass = passByToken(ctx, token);
  if (!pass) return null;
  const planRow = planOf(ctx, pass.plan_id);
  let q = latestQuote(ctx, pass.id);
  if (!q || q.expires_at <= ctx.clock.now()) {
    const rates = await liveRates(ctx);
    q = insertQuote(ctx, pass.id, planRow, q?.periods ?? 1, rates);
  }
  const quote = q;

  const status = pass.status as PassStatus;
  let remaining: PassDTO["remaining"] = null;
  if (status === "partial") {
    const zat = quoteZat(Math.max(0, quote.price_tiyn - pass.credit_tiyn), quote.zec_usd_micros, quote.usd_kzt_micros);
    remaining = { zat: String(zat), zec: zatToZec(zat), uri: zip321({ address: pass.address, zat, memo: `Pass ${pass.addr_index}` }) };
  }

  const receipts = all<ReceiptRow>(ctx.db, "SELECT * FROM receipts WHERE wallet = 'watch' AND pass_id = ? ORDER BY seen_at, rowid", pass.id);
  const payments: PaymentDTO[] = receipts.map((r) => ({
    at: iso(r.seen_at),
    zec: zatToZec(r.zat),
    kzt: tiynToKzt(r.settle_tiyn ?? zatToTiyn(r.zat, quote.zec_usd_micros, quote.usd_kzt_micros)),
    confirmations: r.confirmations,
    simulated: r.simulated === 1,
    ...(r.transparent_in != null && r.transparent_in >= 0 ? { transparent: r.transparent_in > 0 } : {}),
  }));

  const open = status === "active" || status === "grace";
  return {
    testnet: ctx.cfg.NETWORK === "testnet",
    demo: ctx.cfg.DEMO_MODE,
    number: pass.addr_index,
    status,
    plan: planDTO(ctx, planRow),
    lifetime: planRow.period_sec === null,
    expiresAt: iso(pass.expires_at),
    address: pass.address,
    quote: quoteDTO(pass, quote),
    remaining,
    payments,
    telegramUrl: open ? links.botStart(ctx, pass.token) : null,
  };
}

/**
 * /start <token> in the bot: binds the Telegram user to a pass made on the web (F-BOT-6).
 * Returns the pass and, if it is active, a single-use invite link (1 h). A pass already bound to
 * another Telegram user is refused (AppError "conflict").
 */
export async function bindTelegram(ctx: Ctx, token: string, tg: { userId: string; chatId: string }): Promise<{ passId: number; status: string; inviteLink: string | null }> {
  const pass = passByToken(ctx, token);
  if (!pass) throw new AppError("not_found", "Pass not found.");
  if (pass.tg_user_id !== null && pass.tg_user_id !== tg.userId) throw new AppError("conflict", "This pass is already linked to another Telegram account.");
  if (pass.tg_user_id === null) {
    tx(ctx.db, () => {
      run(ctx.db, "UPDATE passes SET tg_user_id = ?, tg_user_chat_id = ?, updated_at = ? WHERE id = ? AND tg_user_id IS NULL", tg.userId, tg.chatId, ctx.clock.now(), pass.id);
      logEvent(ctx, { type: "pass.bound", passId: pass.id });
    });
  } else if (pass.tg_user_chat_id !== tg.chatId) {
    run(ctx.db, "UPDATE passes SET tg_user_chat_id = ? WHERE id = ?", tg.chatId, pass.id);
  }
  const fresh = passById(ctx, pass.id)!;
  if (fresh.tg_user_id !== tg.userId) throw new AppError("conflict", "This pass is already linked to another Telegram account.");
  let inviteLink: string | null = null;
  if (fresh.status === "active" || fresh.status === "grace") {
    const plan = planOf(ctx, fresh.plan_id);
    try {
      inviteLink = await ctx.tg.createSingleUseInvite(plan.chat_id, ctx.clock.now() + 3600);
    } catch (e) {
      ctx.log.warn("single-use invite failed", { passId: fresh.id, error: e instanceof Error ? e.message : String(e) });
      throw new AppError("unavailable", "Could not create the invite link. Try again in a minute.");
    }
  }
  return { passId: fresh.id, status: fresh.status, inviteLink };
}

// ---------------------------------------------------------------- settle
interface Prepared { r: ReceiptRow; value: number; zecUsd: number; usdKzt: number; date: string; sources: string; stale: boolean; settle: number }

function threshold(priceTiyn: number): number {
  return Math.floor((priceTiyn * TOLERANCE_PCT + 99) / 100);
}

/** Applies watch-wallet receipts with ≥ 1 confirmation that are not applied yet (money rules §5); sets "seen" for 0-conf ones. Emits outbox messages. Idempotent. */
export async function settlePasses(ctx: Ctx): Promise<void> {
  // A payment that reaches a forgotten pass is recorded by pollWallet with its memo; clear it at once (forgetPass).
  // The scheduler runs this right after every poll, so payments that never confirm are covered too.
  run(ctx.db,
    `UPDATE receipts SET memo = NULL WHERE wallet = 'watch' AND memo IS NOT NULL
      AND pass_id IN (SELECT id FROM passes WHERE token > ? AND token < ?)`, FORGOTTEN_PREFIX, FORGOTTEN_UPPER);

  // 0 confirmations: awaiting -> seen
  const zero = all<{ pass_id: number }>(ctx.db,
    "SELECT DISTINCT pass_id FROM receipts WHERE wallet = 'watch' AND applied = 0 AND confirmations = 0 AND pass_id IS NOT NULL");
  for (const z of zero) {
    tx(ctx.db, () => {
      // A forgotten pass has nobody to tell: it stays as it is (forgetPass).
      const ch = run(ctx.db, "UPDATE passes SET status = 'seen', updated_at = ? WHERE id = ? AND status = 'awaiting' AND substr(token, 1, ?) != ?",
        ctx.clock.now(), z.pass_id, FORGOTTEN_PREFIX.length, FORGOTTEN_PREFIX).changes;
      if (ch) { logEvent(ctx, { type: "pass.seen", passId: z.pass_id }); enqueue(ctx, { kind: "pass_seen", passId: z.pass_id }); }
    });
  }

  const pending = all<ReceiptRow>(ctx.db,
    "SELECT * FROM receipts WHERE wallet = 'watch' AND applied = 0 AND confirmations >= 1 ORDER BY seen_at, rowid");
  for (const r of pending) {
    let prep: Prepared;
    try {
      prep = await prepare(ctx, r);
    } catch (e) {
      ctx.log.warn("receipt rates failed, will retry", { error: e instanceof Error ? e.message : String(e) });
      continue;
    }
    tx(ctx.db, () => applyReceipt(ctx, prep));
  }
}

async function prepare(ctx: Ctx, r: ReceiptRow): Promise<Prepared> {
  // Value income at the day it was mined (a payment found later, e.g. after a reset, keeps its own day).
  const date = almatyDate(r.mined_at ?? r.seen_at);
  const [z, k] = await Promise.all([ctx.rates.zecUsdOn(date), ctx.rates.usdKztOn(date)]);
  const value = zatToTiyn(r.zat, z.micros, k.micros);
  let settle = value;
  if (r.pass_id !== null) {
    const q = one<QuoteRow>(ctx.db, "SELECT * FROM quotes WHERE pass_id = ? AND created_at <= ? ORDER BY created_at DESC, id DESC LIMIT 1", r.pass_id, r.seen_at);
    if (q && r.seen_at <= q.expires_at) settle = zatToTiyn(r.zat, q.zec_usd_micros, q.usd_kzt_micros);
  }
  return {
    r, value, settle, zecUsd: z.micros, usdKzt: k.micros, date,
    sources: JSON.stringify({ zecUsd: z.source, usdKzt: k.source }),
    stale: z.stale || k.stale,
  };
}

function applyReceipt(ctx: Ctx, x: Prepared): void {
  const { r } = x;
  const cur = one<{ applied: number; confirmations: number; pass_id: number | null }>(ctx.db,
    "SELECT applied, confirmations, pass_id FROM receipts WHERE wallet = 'watch' AND txid = ? AND vout = ?", r.txid, r.vout);
  if (!cur || cur.applied || cur.confirmations < 1) return;

  const upd = (settle: number | null) => run(ctx.db,
    "UPDATE receipts SET settle_tiyn = ?, value_tiyn = ?, zec_usd_micros = ?, usd_kzt_micros = ?, rate_date = ?, rate_sources = ?, rate_stale = ?, applied = 1 WHERE wallet = 'watch' AND txid = ? AND vout = ?",
    settle, x.value, x.zecUsd, x.usdKzt, x.date, x.sources, x.stale ? 1 : 0, r.txid, r.vout);

  if (cur.pass_id === null) { upd(null); return; } // other income: valued, never grants access

  const pass = passById(ctx, cur.pass_id)!;
  if (isForgotten(pass)) {
    // Paid after "Delete my data": income of this pass for the books, but it opens nothing (nobody can use it).
    upd(null);
    logEvent(ctx, { type: "pass.paid_after_forget", passId: pass.id });
    return;
  }
  const plan = planOf(ctx, pass.plan_id);
  const now = ctx.clock.now();
  upd(x.settle);

  let credit = pass.credit_tiyn + x.settle;
  let expires = pass.expires_at;
  let granted = 0;
  const need = threshold(plan.price_tiyn);
  if (plan.period_sec === null) {
    if (pass.status !== "active" && credit >= need) { granted = 1; credit = Math.max(0, credit - plan.price_tiyn); expires = null; }
  } else {
    while (credit >= need) {
      expires = Math.max(now, expires ?? 0) + plan.period_sec;
      credit = Math.max(0, credit - plan.price_tiyn);
      granted++;
    }
  }

  const was = pass.status;
  if (granted > 0) {
    run(ctx.db, "UPDATE passes SET status = 'active', expires_at = ?, credit_tiyn = ?, reminders_sent = '', updated_at = ? WHERE id = ?", expires, credit, now, pass.id);
    if (was === "active" || was === "grace") {
      logEvent(ctx, { type: "pass.renewed", passId: pass.id, data: { periods: granted } });
      enqueue(ctx, { kind: "pass_renewed", passId: pass.id });
    } else {
      logEvent(ctx, { type: "pass.activated", passId: pass.id, data: { periods: granted } });
      enqueue(ctx, { kind: "pass_activated", passId: pass.id });
    }
  } else if (was === "active" || was === "grace") {
    run(ctx.db, "UPDATE passes SET credit_tiyn = ?, updated_at = ? WHERE id = ?", credit, now, pass.id); // credit toward the next period
  } else if (credit > 0) {
    run(ctx.db, "UPDATE passes SET status = 'partial', credit_tiyn = ?, updated_at = ? WHERE id = ?", credit, now, pass.id);
    logEvent(ctx, { type: "pass.partial", passId: pass.id });
    enqueue(ctx, { kind: "pass_partial", passId: pass.id });
  }
}

// ---------------------------------------------------------------- lifecycle
/** active → grace → expired, reminders, removal (forget Telegram ids). Idempotent; run every 30 s. */
export function runPassLifecycle(ctx: Ctx): void {
  const now = ctx.clock.now();
  tx(ctx.db, () => {
    // active -> grace (or straight to expired when the plan has no grace)
    const due = all<PassRow & { grace_sec: number }>(ctx.db,
      "SELECT p.*, pl.grace_sec AS grace_sec FROM passes p JOIN plans pl ON pl.id = p.plan_id WHERE p.status = 'active' AND p.expires_at IS NOT NULL AND p.expires_at < ?", now);
    for (const p of due) {
      if (p.grace_sec > 0) {
        run(ctx.db, "UPDATE passes SET status = 'grace', updated_at = ? WHERE id = ?", now, p.id);
        logEvent(ctx, { type: "pass.grace", passId: p.id });
        enqueue(ctx, { kind: "pass_grace", passId: p.id });
      } else {
        expire(ctx, p, now);
      }
    }
    // grace -> expired
    const over = all<PassRow>(ctx.db,
      "SELECT p.* FROM passes p JOIN plans pl ON pl.id = p.plan_id WHERE p.status = 'grace' AND p.expires_at IS NOT NULL AND p.expires_at + pl.grace_sec < ?", now);
    for (const p of over) expire(ctx, p, now);

    // reminders: only the closest due offset is sent; older ones are marked as sent
    const offsets = reminderOffsets(ctx.cfg);
    const active = all<PassRow & { period_sec: number | null }>(ctx.db,
      "SELECT p.*, pl.period_sec AS period_sec FROM passes p JOIN plans pl ON pl.id = p.plan_id WHERE p.status = 'active' AND p.expires_at IS NOT NULL AND p.expires_at >= ?", now);
    for (const p of active) {
      if (p.period_sec === null) continue;
      const sent = new Set(p.reminders_sent.split(",").filter(Boolean).map(Number));
      const dueOffsets = offsets.filter((o) => o < p.period_sec! && !sent.has(o) && now >= p.expires_at! - o);
      if (dueOffsets.length === 0) continue;
      const closest = Math.min(...dueOffsets);
      for (const o of dueOffsets) sent.add(o);
      run(ctx.db, "UPDATE passes SET reminders_sent = ? WHERE id = ?", [...sent].sort((a, b) => b - a).join(","), p.id);
      logEvent(ctx, { type: "pass.reminder", passId: p.id, data: { offsetSec: closest } });
      enqueue(ctx, { kind: "pass_reminder", passId: p.id, offsetSec: closest });
    }
  });
}

function expire(ctx: Ctx, p: PassRow, now: number): void {
  const plan = planOf(ctx, p.plan_id);
  run(ctx.db, "UPDATE passes SET status = 'expired', tg_user_id = NULL, tg_user_chat_id = NULL, join_request_pending = 0, updated_at = ? WHERE id = ?", now, p.id);
  logEvent(ctx, { type: "pass.expired", passId: p.id });
  if (p.tg_user_id !== null) {
    enqueue(ctx, { kind: "pass_removed", passId: p.id, chatId: plan.chat_id, tgUserId: p.tg_user_id, tgUserChatId: p.tg_user_chat_id });
  }
}

// ---------------------------------------------------------------- forget (F-PASS-8)
/**
 * A forgotten pass keeps, in its token column, this prefix and the SHA-256 of its old token (74 characters).
 * passByToken accepts only 16..64 characters, so neither the old link nor any other opens the pass again. Only
 * someone who still holds the old link can match the hash, which lets a repeated request get the same answer.
 */
export const FORGOTTEN_PREFIX = "forgotten:";
/** Every forgotten token sorts between FORGOTTEN_PREFIX and this (";" follows ":"), so a range query uses the token index. */
const FORGOTTEN_UPPER = "forgotten;";
const forgottenKey = (token: string) => FORGOTTEN_PREFIX + sha256(token);
export const isForgotten = (pass: Pick<PassRow, "token">): boolean => pass.token.startsWith(FORGOTTEN_PREFIX);

/**
 * A payment seen at 0 confirmations this recently still blocks forgetting: a Zcash transaction normally expires 40 blocks,
 * about 50 minutes, after it is made. One built with no expiry height, or seen late by a lagging zecd, can still confirm
 * after the window; it is then recorded as paid after forgetting (applyReceipt) and opens nothing.
 */
export const FORGET_IN_FLIGHT_SEC = 2 * 3600;

/** The two 409 answers share the code "conflict"; the web picks its own translation from the pass status (active or grace = access). */
export const FORGET_REFUSED_ACCESS = "This pass still gives access to the channel. When access ends, Qaqpa forgets your Telegram account on its own.";
export const FORGET_REFUSED_LIFETIME = "A lifetime pass has no end date, so Qaqpa keeps the Telegram account linked to it.";
export const FORGET_REFUSED_CONFIRMING = "A payment to this pass is still confirming. Try again in a few minutes.";

export interface ForgetResult { passId: number; status: PassStatus; already: boolean }

/**
 * "Delete my data" on the pass page (POST /api/passes/:token/forget).
 * Allowed while the pass gives no access: awaiting, seen, partial or expired. Refused with AppError("conflict") while it is
 * active or in grace (the bot needs the Telegram id to remove the member when it ends) and while a payment to it is still
 * confirming (it could open the pass). Unknown token: AppError("not_found").
 * In one transaction:
 * - tg_user_id and tg_user_chat_id become NULL, join_request_pending 0;
 * - the token is replaced by a hash of it: the pass page link and the bot's /start link stop working;
 * - the memos of the pass's payments are cleared (written by the payer; the ledger, CSV and Esep never read them), and
 *   settlePasses clears the memo of any payment that reaches the pass later;
 * - delivered outbox rows of this pass that still hold Telegram ids are scrubbed, and the stored pointer to the bot's live
 *   pay message (kv) goes. Messages already in the person's Telegram chat stay there: Qaqpa cannot delete them;
 * - an event "pass.forgotten" is logged with the pass id and the status it had.
 * After the transaction, a join request the person still has open in the channel is declined (best effort, not retried):
 * left pending, it would stop the same account from asking again through the channel's link. The Telegram id is held only
 * in memory for that call. If Telegram fails, the request stays until the creator answers it in Telegram.
 * Kept for the creator's books: pass number (address index), plan, status, expiry, credit, quotes and payments (amounts,
 * dates, rates, txids). A removal still waiting in the outbox (expired pass) is left for the bot, which removes the member
 * and then scrubs the message. Idempotent: the same token again gives already = true and changes nothing.
 * A payment that reaches the pass later is recorded as its income but opens nothing (applyReceipt).
 */
export function forgetPass(ctx: Ctx, token: string): ForgetResult {
  if (typeof token !== "string" || token.length < 16 || token.length > 64) throw new AppError("not_found", "Pass not found.");
  let decline = null as { chatId: string; userId: string } | null; // set inside the transaction (a cast keeps TS from narrowing it to null)
  const result = tx(ctx.db, (): ForgetResult => {
    const done = one<PassRow>(ctx.db, "SELECT * FROM passes WHERE token = ?", forgottenKey(token));
    if (done) return { passId: done.id, status: done.status as PassStatus, already: true };
    const pass = passByToken(ctx, token);
    if (!pass) throw new AppError("not_found", "Pass not found.");
    if (pass.status === "active" || pass.status === "grace") {
      throw new AppError("conflict", planOf(ctx, pass.plan_id).period_sec === null ? FORGET_REFUSED_LIFETIME : FORGET_REFUSED_ACCESS);
    }
    const now = ctx.clock.now();
    if (pass.join_request_pending && pass.tg_user_id) decline = { chatId: planOf(ctx, pass.plan_id).chat_id, userId: pass.tg_user_id };
    const inFlight = one(ctx.db,
      "SELECT 1 AS x FROM receipts WHERE wallet = 'watch' AND pass_id = ? AND applied = 0 AND (confirmations >= 1 OR (confirmations = 0 AND seen_at > ?))",
      pass.id, now - FORGET_IN_FLIGHT_SEC);
    if (inFlight) throw new AppError("conflict", FORGET_REFUSED_CONFIRMING);

    run(ctx.db, "UPDATE passes SET token = ?, tg_user_id = NULL, tg_user_chat_id = NULL, join_request_pending = 0, updated_at = ? WHERE id = ?",
      forgottenKey(token), now, pass.id);
    run(ctx.db, "UPDATE receipts SET memo = NULL WHERE wallet = 'watch' AND pass_id = ? AND memo IS NOT NULL", pass.id);
    run(ctx.db,
      `UPDATE outbox SET payload = '{}'
        WHERE sent_at IS NOT NULL AND payload != '{}' AND substr(kind, 1, 5) = 'pass_' AND CASE WHEN json_valid(payload) THEN json_extract(payload, '$.passId') END = ?
          AND (payload LIKE '%"tgUserId"%' OR payload LIKE '%"tgUserChatId"%')`, pass.id);
    run(ctx.db, "DELETE FROM kv WHERE key = ?", `live:p:${pass.id}`); // the bot's live pay message (apps/server/src/bot/live-message.ts liveKey)
    logEvent(ctx, { type: "pass.forgotten", passId: pass.id, data: { status: pass.status } });
    return { passId: pass.id, status: pass.status as PassStatus, already: false };
  });
  if (decline && !result.already) void declineForgotten(ctx, result.passId, decline);
  return result;
}

/** Not awaited by forgetPass, so a slow Telegram never holds the HTTP answer. Never rejects. */
async function declineForgotten(ctx: Ctx, passId: number, d: { chatId: string; userId: string }): Promise<void> {
  try {
    if (!(await ctx.tg.declineJoinRequest(d.chatId, d.userId))) ctx.log.warn("forgotten pass: join request already gone", { passId });
  } catch (e) {
    ctx.log.warn("forgotten pass: join request decline failed", { passId, error: e instanceof Error ? e.message : String(e) });
  }
}

// ---------------------------------------------------------------- demo
/** DEMO_MODE: a simulated payment to the pass's index (default: the open quote's amount, or the remaining amount). */
export function simulatePassPayment(ctx: Ctx, token: string, zec?: string): { txid: string } {
  // Same rule as simulateDeal: demo mode AND the in-memory watch wallet. With a real zecd behind DEMO_MODE=1
  // a simulated receipt would grant a pass nobody paid for.
  if (!ctx.cfg.DEMO_MODE || !ctx.watch.simulated) throw new AppError("not_found", "Not found.");
  const pass = passByToken(ctx, token);
  if (!pass) throw new AppError("not_found", "Pass not found.");
  const q = latestQuote(ctx, pass.id);
  let zat: number;
  if (zec !== undefined && zec !== "") {
    try { zat = zecToZat(zec); } catch { throw new AppError("invalid", "Amount is not valid."); }
    if (zat <= 0) throw new AppError("invalid", "Amount must be above zero.");
  } else if (!q) {
    throw new AppError("invalid", "No quote to pay.");
  } else if (pass.status === "partial") {
    zat = quoteZat(Math.max(0, q.price_tiyn - pass.credit_tiyn), q.zec_usd_micros, q.usd_kzt_micros);
  } else {
    zat = q.zat;
  }
  return insertSimulatedReceipt(ctx, { wallet: "watch", addrIndex: pass.addr_index, zat });
}

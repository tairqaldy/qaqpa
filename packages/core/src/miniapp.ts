// Telegram Mini App: what one Telegram account sees of its own passes and deals, and the creator's month.
// Spec: .loop/web/miniapp-spec.md §3. Read-only: every query here is a SELECT with ? placeholders; the only writes come
// from the routes calling the core actions (forgetPass, markDelivered, …). Nothing new is stored: the account is known
// from the signed initData of each request (tg-webapp.ts) and dropped after it.
// Tokens: a pass or deal-side token is a bearer key. It appears only in a detail answer for the account bound to it
// (pageUrl, botUrl, channelUrl); lists carry none. Invite codes, the other side's token, other people's Telegram ids and
// addresses, memos and pass-payment txids never leave this file. A deal detail carries the viewer's own payout or refund
// address and the deal's payout and refund txids (getDealDTO's view of that side).
import type { Ctx } from "./ports.ts";
import type { DealDTO, DealKind, DealRole, DealStatus, KztAmount, PassStatus, PlanDTO, ZecAmount } from "./dto.ts";
import { links } from "./common.ts";
import { all, one } from "./db.ts";
import { almatyDate, iso, tiynToKzt, zatToZec } from "./money.ts";
import { DEMO_TG_KEY, type TgWebAppUser } from "./tg-webapp.ts";
import { FORGET_IN_FLIGHT_SEC, FORGOTTEN_PREFIX, listPlans } from "./passes.ts";
import { dealsForTelegramUser, getDealDTO, type DealRow, type DealTerms } from "./deals.ts";
import { ledgerRows, summary } from "./ledger.ts";

// ---------------------------------------------------------------- DTOs (apps/web/lib/tg/types.ts copies these)
export type TgLang = "en" | "ru" | "kk";
export interface TgMeDTO {
  user: { id: string; firstName: string; lang: TgLang | null };      // lang from language_code; null if unsupported
  isCreator: boolean;
  counts: { passes: number; activePasses: number; deals: number; openDeals: number };
  bot: { username: string; url: string };
  links: { esep: string; howItWorks: string; privacy: string };      // PUBLIC_BASE_URL + /esep, /how-it-works, /privacy
  testnet: boolean; demo: boolean;
}
export interface TgPassItem {
  number: number; status: PassStatus; planTitle: string; lifetime: boolean;
  expiresAt: string | null;
  graceEndsAt: string | null;            // expires_at + plan.grace_sec, only while status is "grace"
  updatedAt: string;
}
export interface TgPaymentDTO { at: string; zec: string; kzt: string; confirmations: number; simulated: boolean; transparent?: boolean }
// kzt: from settle_tiyn ?? value_tiyn; "" while not valued (Tenge approx hides it). transparent: as PaymentDTO
export interface TgPassDetailDTO extends TgPassItem {
  testnet: boolean; demo: boolean;
  plan: { title: string; price: KztAmount; periodDays: number | null; graceDays: number; maxPeriods: number };
  partial: { paidKzt: string; priceKzt: string } | null;              // only while status is "partial"
  payments: TgPaymentDTO[];                                           // oldest first, as getPassDTO
  pageUrl: string;                                                    // links.pass(ctx, token): bearer key, owner only
  channelUrl: string | null;                                          // links.botStart(ctx, token) while active or grace
  forget: { allowed: boolean; reason: "access" | "lifetime" | "confirming" | null };
}
export type TgDealActionId = "accept" | "decline" | "pay" | "delivered" | "received" | "problem";
export interface TgDealAction { id: TgDealActionId; via: "api" | "bot" | "web" }
export interface TgDealItem {
  id: number; role: DealRole; status: DealStatus; kind: DealKind; what: string;
  price: ZecAmount; deliverBy: string; needsYou: boolean; updatedAt: string;
}
export interface TgDealDetailDTO extends Omit<DealDTO, "payTo"> {
  awaitingYourPayment: boolean;          // DealDTO.payTo !== null; address, URI and memo are left out on purpose
  actions: TgDealAction[];               // ordered: the primary first
  pageUrl: string;                       // links.deal(ctx, ownToken)
  botUrl: string;                        // links.botStart(ctx, "d_" + ownToken): the bot shows this side's offer or status
}
export interface TgRecentPayment {
  at: string; plan: string | null; passNumber: number | null; zec: string; kzt: string;
  confirmations: number; simulated: boolean; transparentFunded: boolean | null;
}
export interface TgCreatorDTO {
  testnet: boolean; demo: boolean;
  month: string;                         // Almaty "YYYY-MM" of ctx.clock.now()
  activeMembers: number; newMembers: number; renewals: number;
  revenue: ZecAmount & KztAmount; dealFees: ZecAmount & KztAmount;      // from ledger.summary(ctx, month)
  recent: TgRecentPayment[];             // ledgerRows(month start, today) without deal_fee rows, newest first, ≤ 10
  plans: (PlanDTO & { members: number })[];                             // listPlans + COUNT of active or grace passes per plan
  dashboardUrl: string;                  // PUBLIC_BASE_URL + "/dashboard"
}
export type TgErrorCode = "unauthorized" | "forbidden" | "not_found" | "rate_limited" | "invalid" | "conflict" | "unavailable" | "too_large";
export type TgAuthReason = "missing" | "invalid" | "expired" | "too_long" | "stale_for_action";
export interface TgApiError { error: { code: TgErrorCode; message: string; reason?: TgAuthReason } }

// ---------------------------------------------------------------- keys and roles
/** The owner of the demo channel (apps/server/src/demo.ts DEMO_SELLER): the creator in demo-key mode. */
export const DEMO_CREATOR_TG_ID = "100001";
/** Lists stop here: a person with more passes or deals sees the newest. */
export const LIST_LIMIT = 50;
const RECENT_LIMIT = 10;
const DAY = 86400;
const FINAL_DEALS: readonly string[] = ["cancelled", "expired", "released", "refunded"];

/**
 * The key initData must be signed with, worked out per request.
 * - TELEGRAM_BOT_TOKEN set: that token. Demo-signed data never passes.
 * - Else demo mode with in-memory wallets only (watch simulated, escrow off or simulated): DEMO_TG_KEY, public on
 *   purpose, so anyone can sign as anyone; it exists only where no real money is.
 * - Else null: the Mini App is off.
 */
export function miniAppKey(ctx: Ctx): { key: string; demo: boolean } | null {
  const token = ctx.cfg.TELEGRAM_BOT_TOKEN.trim();
  if (token) return { key: token, demo: false };
  if (ctx.cfg.DEMO_MODE && ctx.watch.simulated && (ctx.escrow === null || ctx.escrow.simulated)) return { key: DEMO_TG_KEY, demo: true };
  return null;
}

/**
 * Who sees the creator screen: CREATOR_TG_ID when set; otherwise, in demo-key mode, the demo channel's owner; otherwise
 * nobody. The bot's own claim (kv creator_tg_id: with CREATOR_TG_ID empty, the first channel owner to finish setup,
 * apps/server/src/bot/setup.ts) does not count here: the screen shows the whole instance's income, recent payments and
 * members, plans made through the API or the seed included, so it needs the operator's explicit setting.
 */
export function creatorTgId(ctx: Ctx): string | null {
  const pinned = ctx.cfg.CREATOR_TG_ID.trim();
  if (pinned) return pinned;
  if (miniAppKey(ctx)?.demo) return DEMO_CREATOR_TG_ID;
  return null;
}

const isCreator = (ctx: Ctx, tgId: string) => { const c = creatorTgId(ctx); return c !== null && c === tgId; };

function langOf(code: string | undefined): TgLang | null {
  const base = (code ?? "").toLowerCase().split(/[-_]/)[0];
  return base === "en" || base === "ru" || base === "kk" ? base : null;
}

const flags = (ctx: Ctx) => ({ testnet: ctx.cfg.NETWORK === "testnet", demo: ctx.cfg.DEMO_MODE });

// ---------------------------------------------------------------- me
export function me(ctx: Ctx, u: TgWebAppUser): TgMeDTO {
  const p = one<{ n: number; a: number | null }>(ctx.db,
    `SELECT COUNT(*) AS n, SUM(CASE WHEN status IN ('active', 'grace') THEN 1 ELSE 0 END) AS a
       FROM passes WHERE tg_user_id = ? AND substr(token, 1, ?) != ?`, u.id, FORGOTTEN_PREFIX.length, FORGOTTEN_PREFIX);
  const ds = dealsForTelegramUser(ctx, u.id);
  const base = ctx.cfg.PUBLIC_BASE_URL;
  const username = ctx.tg.botUsername();
  return {
    user: { id: u.id, firstName: u.firstName, lang: langOf(u.languageCode) },
    isCreator: isCreator(ctx, u.id),
    counts: { passes: p?.n ?? 0, activePasses: p?.a ?? 0, deals: ds.length, openDeals: ds.filter((d) => !FINAL_DEALS.includes(d.deal.status)).length },
    bot: { username, url: `https://t.me/${username}` },
    links: { esep: `${base}/esep`, howItWorks: `${base}/how-it-works`, privacy: `${base}/privacy` },
    ...flags(ctx),
  };
}

// ---------------------------------------------------------------- passes
interface PassJoin {
  id: number; addr_index: number; token: string; status: string; expires_at: number | null; credit_tiyn: number; updated_at: number;
  plan_title: string; price_tiyn: number; period_sec: number | null; grace_sec: number; max_periods: number;
}
const PASS_SELECT =
  `SELECT p.id, p.addr_index, p.token, p.status, p.expires_at, p.credit_tiyn, p.updated_at,
          pl.title AS plan_title, pl.price_tiyn, pl.period_sec, pl.grace_sec, pl.max_periods
     FROM passes p JOIN plans pl ON pl.id = p.plan_id
    WHERE p.tg_user_id = ? AND substr(p.token, 1, ?) != ?`;
/** Parameters of PASS_SELECT: the account, then the forgotten-token prefix (a forgotten pass is never shown). */
const passParams = (tgId: string) => [tgId, FORGOTTEN_PREFIX.length, FORGOTTEN_PREFIX] as const;

function passItem(r: PassJoin): TgPassItem {
  const status = r.status as PassStatus;
  return {
    number: r.addr_index, status, planTitle: r.plan_title, lifetime: r.period_sec === null,
    expiresAt: iso(r.expires_at),
    graceEndsAt: status === "grace" && r.expires_at !== null ? iso(r.expires_at + r.grace_sec) : null,
    updatedAt: iso(r.updated_at),
  };
}

/** The account's passes, newest activity first. Expired and forgotten passes have no Telegram id, so they are not here. */
export function listPasses(ctx: Ctx, tgId: string): TgPassItem[] {
  return all<PassJoin>(ctx.db, `${PASS_SELECT} ORDER BY p.updated_at DESC, p.id DESC LIMIT ?`, ...passParams(tgId), LIST_LIMIT).map(passItem);
}

function ownPass(ctx: Ctx, tgId: string, number: number): PassJoin | null {
  if (!Number.isSafeInteger(number) || number < 0) return null;
  return one<PassJoin>(ctx.db, `${PASS_SELECT} AND p.addr_index = ?`, ...passParams(tgId), number) ?? null;
}

/** The pass page token of this account's pass `number`, or null when it is unknown or not this account's. */
export function passTokenFor(ctx: Ctx, tgId: string, number: number): string | null {
  return ownPass(ctx, tgId, number)?.token ?? null;
}

interface PaymentRow { seen_at: number; zat: number; confirmations: number; simulated: number; settle_tiyn: number | null; value_tiyn: number | null; transparent_in: number | null }

/** passes.forgetPass's rules, read without acting: why "Delete my data" would be refused now, if it would. */
function forgetState(ctx: Ctx, r: PassJoin): TgPassDetailDTO["forget"] {
  if (r.status === "active" || r.status === "grace") return { allowed: false, reason: r.period_sec === null ? "lifetime" : "access" };
  const inFlight = one(ctx.db,
    "SELECT 1 AS x FROM receipts WHERE wallet = 'watch' AND pass_id = ? AND applied = 0 AND (confirmations >= 1 OR (confirmations = 0 AND seen_at > ?))",
    r.id, ctx.clock.now() - FORGET_IN_FLIGHT_SEC);
  return inFlight ? { allowed: false, reason: "confirming" } : { allowed: true, reason: null };
}

/** One pass of this account, or null (unknown number, someone else's, forgotten or expired: the same answer). */
export function passDetail(ctx: Ctx, tgId: string, number: number): TgPassDetailDTO | null {
  const r = ownPass(ctx, tgId, number);
  if (!r) return null;
  const status = r.status as PassStatus;
  // Payments straight from the receipts: no getPassDTO, so no rate lookup and no new quote.
  const payments = all<PaymentRow>(ctx.db,
    "SELECT seen_at, zat, confirmations, simulated, settle_tiyn, value_tiyn, transparent_in FROM receipts WHERE wallet = 'watch' AND pass_id = ? ORDER BY seen_at, rowid",
    r.id).map((x): TgPaymentDTO => {
    const tiyn = x.settle_tiyn ?? x.value_tiyn;
    return {
      at: iso(x.seen_at), zec: zatToZec(x.zat), kzt: tiyn === null ? "" : tiynToKzt(tiyn),
      confirmations: x.confirmations, simulated: x.simulated === 1,
      ...(x.transparent_in != null && x.transparent_in >= 0 ? { transparent: x.transparent_in > 0 } : {}),
    };
  });
  let partial: TgPassDetailDTO["partial"] = null;
  if (status === "partial") {
    const q = one<{ price_tiyn: number }>(ctx.db, "SELECT price_tiyn FROM quotes WHERE pass_id = ? ORDER BY created_at DESC, id DESC LIMIT 1", r.id);
    partial = { paidKzt: tiynToKzt(r.credit_tiyn), priceKzt: tiynToKzt(q?.price_tiyn ?? r.price_tiyn) };
  }
  const open = status === "active" || status === "grace";
  return {
    ...passItem(r),
    ...flags(ctx),
    plan: {
      title: r.plan_title, price: { tiyn: String(r.price_tiyn), kzt: tiynToKzt(r.price_tiyn) },
      periodDays: r.period_sec === null ? null : r.period_sec / DAY, graceDays: r.grace_sec / DAY, maxPeriods: r.max_periods,
    },
    partial,
    payments,
    pageUrl: links.pass(ctx, r.token),
    channelUrl: open ? links.botStart(ctx, r.token) : null,
    forget: forgetState(ctx, r),
  };
}

// ---------------------------------------------------------------- deals
/**
 * What this side can do now, the primary first. `via`: "api" = a Mini App route, "bot" = the bot (accepting needs the
 * payout or refund address, asked in the chat), "web" = the deal page (paying). `payToSet`: DealDTO.payTo !== null.
 */
export function dealActions(row: Pick<DealRow, "status" | "kind" | "seller_accepted" | "buyer_accepted">, role: DealRole, payToSet: boolean): TgDealAction[] {
  switch (row.status) {
    case "offered":
      return (role === "seller" ? row.seller_accepted : row.buyer_accepted) === 1
        ? [{ id: "decline", via: "api" }]
        : [{ id: "accept", via: "bot" }, { id: "decline", via: "api" }];
    case "awaiting_payment":
      return role === "buyer" && payToSet ? [{ id: "pay", via: "web" }] : [];
    case "in_progress":
      return role === "seller" && row.kind === "service" ? [{ id: "delivered", via: "api" }] : [];
    case "delivered":
      return role === "buyer" ? [{ id: "received", via: "api" }, { id: "problem", via: "api" }] : [];
    default:
      return [];
  }
}

/** This account's side of deal `id`: its own token, role and row. Null when it is not a side (never dealById alone). */
export function dealSide(ctx: Ctx, tgId: string, id: number): { token: string; role: DealRole; row: DealRow } | null {
  if (!Number.isSafeInteger(id) || id < 1) return null;
  const f = dealsForTelegramUser(ctx, tgId).find((d) => d.deal.id === id);
  return f ? { token: f.token, role: f.role, row: f.deal } : null;
}

/** The account's deals, newest first. needsYou: an action other than decline is waiting on this side. */
export async function listDeals(ctx: Ctx, tgId: string): Promise<TgDealItem[]> {
  const out: TgDealItem[] = [];
  for (const { deal: d, role, token } of dealsForTelegramUser(ctx, tgId).slice(0, LIST_LIMIT)) {
    const terms = JSON.parse(d.terms_json) as DealTerms;
    // payTo matters only to a buyer waiting to pay; ask the DTO there so the rule stays deals.ts's own.
    const payToSet = role === "buyer" && d.status === "awaiting_payment" ? (await getDealDTO(ctx, token))?.payTo != null : false;
    out.push({
      id: d.id, role, status: d.status as DealStatus, kind: d.kind as DealKind, what: terms.what,
      price: { zat: String(d.price_zat), zec: zatToZec(d.price_zat) },
      deliverBy: iso(d.deliver_by ?? terms.deliverBy),
      needsYou: dealActions(d, role, payToSet).some((a) => a.id !== "decline"),
      updatedAt: iso(d.updated_at),
    });
  }
  return out;
}

/** One deal as this side sees it, without the payment address, URI or memo. Null when the account is not a side. */
export async function dealDetail(ctx: Ctx, tgId: string, id: number): Promise<TgDealDetailDTO | null> {
  const s = dealSide(ctx, tgId, id);
  if (!s) return null;
  const dto = await getDealDTO(ctx, s.token);
  if (!dto || dto.id !== id) return null;
  const { payTo, ...rest } = dto;
  return {
    ...rest,
    awaitingYourPayment: payTo !== null,
    actions: dealActions(s.row, s.role, payTo !== null),
    pageUrl: links.deal(ctx, s.token),
    botUrl: links.botStart(ctx, `d_${s.token}`),
  };
}

// ---------------------------------------------------------------- creator
/** The creator's month: the same numbers as the dashboard summary, the last payments and the plans. No ids, tokens or txids. */
export function creatorView(ctx: Ctx): TgCreatorDTO {
  const now = ctx.clock.now();
  const today = almatyDate(now);
  const month = today.slice(0, 7);
  const s = summary(ctx, month);
  const recent = ledgerRows(ctx, `${month}-01`, today)
    .filter((r) => r.source !== "deal_fee")
    .reverse()
    .slice(0, RECENT_LIMIT)
    .map((r): TgRecentPayment => ({
      at: r.at, plan: r.plan, passNumber: r.passNumber, zec: r.zec, kzt: r.kzt,
      confirmations: r.confirmations, simulated: r.simulated, transparentFunded: r.transparentFunded,
    }));
  const counts = new Map(all<{ plan_id: number; n: number }>(ctx.db,
    "SELECT plan_id, COUNT(*) AS n FROM passes WHERE status IN ('active', 'grace') GROUP BY plan_id").map((r) => [r.plan_id, r.n]));
  const ids = new Map(all<{ id: number; slug: string }>(ctx.db, "SELECT id, slug FROM plans WHERE active = 1").map((r) => [r.slug, r.id]));
  return {
    ...flags(ctx),
    month,
    activeMembers: s.activeMembers, newMembers: s.newMembers, renewals: s.renewals,
    revenue: s.revenue, dealFees: s.dealFees,
    recent,
    plans: listPlans(ctx).map((p) => ({ ...p, members: counts.get(ids.get(p.slug) ?? -1) ?? 0 })),
    dashboardUrl: `${ctx.cfg.PUBLIC_BASE_URL}/dashboard`,
  };
}

// Kepil deals: terms, acceptance, funding, ownership checks, deadlines, DTOs. Owner: W-DEALS.
// Spec: deals.md (state machine §6, money rules §7, data §8, interfaces §9, tests §13).
import type { Ctx } from "./ports.ts";
import type { DealAssetDTO, DealDTO, DealEventDTO, DealEventType, DealKind, DealRole, DealStatus } from "./dto.ts";
import { AppError, enqueue, logEvent, newToken } from "./common.ts";
import { all, kvGet, kvSet, one, run, tx } from "./db.ts";
import { dealFeeZat, iso, tiynToKzt, zatToTiyn, zatToZec } from "./money.ts";
import { zip321 } from "./zip321.ts";
import { insertSimulatedReceipt } from "./receipts.ts";

export interface DealTerms {
  kind: DealKind;
  assetRef: string | null;        // "@channel" for Telegram kinds
  what: string;                   // one line
  priceZat: number;
  deliverBy: number;              // Unix seconds
  acceptance: "bot_owner_check" | "buyer_confirms" | "bot_username_check";
  lang: "ru" | "en" | "kk";
}

export interface DealRow { id: number; seller_token: string; buyer_token: string; kind: string; terms_json: string; asset_ref: string | null; asset_chat_id: string | null; asset_snapshot: string | null; price_zat: number; fee_zat: number; price_tiyn_info: number | null; created_by: string; seller_tg_id: string | null; buyer_tg_id: string | null; seller_accepted: number; buyer_accepted: number; seller_payout_ua: string | null; buyer_refund_ua: string | null; addr_index: number; address: string; status: string; funded_zat: number; pay_by: number | null; deliver_by: number | null; accept_by: number | null; delivered_at: number | null; dispute_json: string | null; created_at: number; updated_at: number }

interface PayoutRow { deal_id: number; kind: string; to_ua: string; zat: number; surplus_to_ua: string | null; surplus_zat: number; memo: string; opid: string | null; txid: string | null; status: string; error: string | null; simulated: number; created_at: number; confirmed_at: number | null }
interface ReceiptRow { txid: string; vout: number; zat: number; confirmations: number; simulated: number }

const FINAL = ["cancelled", "expired", "released", "refunded"] as const;
/** Statuses where a payout row exists (or the deal is over): funded_zat is frozen. */
const PAYOUT_STATES = ["releasing", "released", "refunding", "refunded"] as const;
const EVENT_TYPES: ReadonlySet<string> = new Set<DealEventType>(["offered", "accepted", "payment_seen", "funded", "owner_checked", "delivered", "buyer_accepted", "auto_accepted", "disputed", "release_sent", "released", "refund_sent", "refunded", "expired", "cancelled"]);
const CHANNEL_RE = /^@[A-Za-z0-9_]{5,32}$/;
const LANGS = ["ru", "en", "kk"];
const memo = (id: number, suffix?: string) => (suffix ? `Kepil ${id} ${suffix}` : `Kepil ${id}`);
const marks = (n: number) => Array(n).fill("?").join(",");

// ---------------------------------------------------------------- small helpers
function dealEvent(ctx: Ctx, dealId: number, type: DealEventType, data?: { note?: string; txid?: string }): void {
  logEvent(ctx, { type, dealId, data });
}

/** Status change with a re-check: true only if the deal was in one of the `from` statuses. */
function moveStatus(ctx: Ctx, id: number, from: readonly string[], to: DealStatus): boolean {
  return run(ctx.db, `UPDATE deals SET status = ?, updated_at = ? WHERE id = ? AND status IN (${marks(from.length)})`, to, ctx.clock.now(), id, ...from).changes === 1;
}

function requireEscrow(ctx: Ctx): NonNullable<Ctx["escrow"]> {
  if (!ctx.escrow) throw new AppError("unavailable", "Deals are switched off");
  return ctx.escrow;
}

function sameTgId(a: string | null | undefined, b: string | null | undefined): boolean {
  return a != null && b != null && a === b;
}

function validTgId(v: unknown): v is string {
  return typeof v === "string" && /^[0-9]{1,20}$/.test(v);
}

async function checkAddress(ctx: Ctx, address: unknown): Promise<string> {
  const escrow = requireEscrow(ctx);
  if (typeof address !== "string" || address.length < 20 || address.length > 500 || address !== address.trim()) throw new AppError("invalid", "That is not a valid shielded address");
  let ok = false;
  try { ok = await escrow.validateAddress(address); } catch { ok = false; }
  if (!ok) throw new AppError("invalid", "That is not a valid shielded address");
  return address;
}

/** Channel checks shared by creation and acceptance. Returns the chat facts for the snapshot. */
async function checkChannel(ctx: Ctx, chatRef: string, sellerTg: string | null, buyerTg: string | null): Promise<{ chatId: string; asset: DealAssetDTO }> {
  const info = await ctx.tg.getChatInfo(chatRef);
  if (!info) throw new AppError("invalid", "Add the bot as an admin of the channel first");
  const own = await ctx.tg.getChatOwner(info.id);
  if (!own.botIsAdmin) throw new AppError("invalid", "Add the bot as an admin of the channel first");
  if (sellerTg !== null && own.ownerId !== sellerTg) throw new AppError("invalid", "The seller is not the owner of this channel");
  if (buyerTg !== null && own.ownerId === buyerTg) throw new AppError("invalid", "The buyer already owns this channel");
  return { chatId: info.id, asset: { ref: chatRef, title: info.title, members: info.members, ownerIsSeller: sellerTg !== null && own.ownerId === sellerTg, botIsAdmin: own.botIsAdmin } };
}

function validateTerms(ctx: Ctx, t: DealTerms): DealTerms {
  const bad = (m: string) => new AppError("invalid", m);
  if (!t || typeof t !== "object") throw bad("Missing terms");
  if (t.kind !== "tg_channel" && t.kind !== "service") throw bad("This kind of deal is not supported yet");
  const what = typeof t.what === "string" ? t.what.trim() : "";
  if (what.length < 1 || what.length > 200) throw bad("Describe the deal in 1 to 200 characters");
  if (!Number.isSafeInteger(t.priceZat) || t.priceZat <= 0) throw bad("The price must be greater than zero");
  if (t.priceZat > ctx.cfg.ESCROW_MAX_DEAL_ZAT) throw bad("The price is above the limit for one deal");
  if (!Number.isSafeInteger(t.deliverBy) || t.deliverBy <= ctx.clock.now()) throw bad("The deadline must be in the future");
  if (!LANGS.includes(t.lang)) throw bad("Unknown language");
  if (t.kind === "tg_channel") {
    if (typeof t.assetRef !== "string" || !CHANNEL_RE.test(t.assetRef)) throw bad("Give the channel as @username");
    if (t.acceptance !== "bot_owner_check") throw bad("A channel sale is confirmed by the ownership check");
  } else {
    if (t.assetRef !== null && t.assetRef !== undefined) throw bad("A service deal has no channel");
    if (t.acceptance !== "buyer_confirms") throw bad("A service is confirmed by the buyer");
  }
  const fee = dealFeeZat(t.priceZat, ctx.cfg.ESCROW_FEE_BPS, ctx.cfg.ESCROW_MIN_FEE_ZAT);
  if (t.priceZat - fee < 1) throw bad("The price is too small");
  return { kind: t.kind, assetRef: t.kind === "tg_channel" ? t.assetRef : null, what, priceZat: t.priceZat, deliverBy: t.deliverBy, acceptance: t.acceptance, lang: t.lang };
}

// ---------------------------------------------------------------- create, read
/**
 * Creates a deal in "offered". The creator's side is accepted at once when `address` is given.
 * Checks caps (ESCROW_MAX_DEAL_ZAT, ESCROW_MAX_OPEN_ZAT), computes the fee, takes the next escrow
 * index, and for tg_channel runs the pre-check (bot is admin, owner == seller when the seller is known).
 */
export async function createDeal(ctx: Ctx, p: { role: DealRole; tgUserId: string | null; terms: DealTerms; address?: string }): Promise<{ dealId: number; sellerToken: string; buyerToken: string }> {
  const escrow = requireEscrow(ctx);
  if (p.role !== "buyer" && p.role !== "seller") throw new AppError("invalid", "Unknown role");
  if (p.tgUserId != null && !validTgId(p.tgUserId)) throw new AppError("invalid", "Bad Telegram account");
  const tgId = p.tgUserId ?? null;
  const terms = validateTerms(ctx, p.terms);
  const address = p.address === undefined ? null : await checkAddress(ctx, p.address);
  const sellerTg = p.role === "seller" ? tgId : null;
  const buyerTg = p.role === "buyer" ? tgId : null;

  let chatId: string | null = null;
  let snapshot: DealAssetDTO | null = null;
  if (terms.kind === "tg_channel") {
    if (p.role === "buyer" && buyerTg === null) throw new AppError("invalid", "Open the deal in Telegram to continue");
    const c = await checkChannel(ctx, terms.assetRef!, sellerTg, buyerTg);
    chatId = c.chatId; snapshot = c.asset;
  }

  const fee = dealFeeZat(terms.priceZat, ctx.cfg.ESCROW_FEE_BPS, ctx.cfg.ESCROW_MIN_FEE_ZAT);
  let tiynInfo: number | null = null;
  try {
    const [z, u] = await Promise.all([ctx.rates.liveZecUsd(), ctx.rates.liveUsdKzt()]);
    tiynInfo = zatToTiyn(terms.priceZat, z.micros, u.micros);
  } catch { tiynInfo = null; }

  const now = ctx.clock.now();
  const sellerToken = newToken(), buyerToken = newToken();
  for (let attempt = 0; attempt < 3; attempt++) {
    const idx = nextIndex(ctx);
    const addr = await escrow.addressAt(idx);
    try {
      const id = tx(ctx.db, () => {
        if (one(ctx.db, "SELECT 1 AS x FROM deals WHERE addr_index = ?", idx)) throw new Error("UNIQUE clash");
        const open = one<{ s: number | null }>(ctx.db, `SELECT SUM(price_zat) AS s FROM deals WHERE status NOT IN (${marks(FINAL.length)})`, ...FINAL)?.s ?? 0;
        if (open + terms.priceZat > ctx.cfg.ESCROW_MAX_OPEN_ZAT) throw new AppError("invalid", "Too many open deals right now, try later");
        const sellerSide = p.role === "seller" && address !== null;
        const buyerSide = p.role === "buyer" && address !== null;
        const r = run(ctx.db,
          `INSERT INTO deals(seller_token, buyer_token, kind, terms_json, asset_ref, asset_chat_id, asset_snapshot, price_zat, fee_zat, price_tiyn_info, created_by,
             seller_tg_id, buyer_tg_id, seller_accepted, buyer_accepted, seller_payout_ua, buyer_refund_ua, addr_index, address, status, funded_zat, deliver_by, created_at, updated_at)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'offered',0,?,?,?)`,
          sellerToken, buyerToken, terms.kind, JSON.stringify(terms), terms.assetRef, chatId, snapshot ? JSON.stringify(snapshot) : null,
          terms.priceZat, fee, tiynInfo, p.role, sellerTg, buyerTg, sellerSide ? 1 : 0, buyerSide ? 1 : 0,
          sellerSide ? address : null, buyerSide ? address : null, idx, addr, terms.deliverBy, now, now);
        dealEvent(ctx, r.lastId, "offered");
        return r.lastId;
      });
      return { dealId: id, sellerToken, buyerToken };
    } catch (e) {
      if (e instanceof AppError) throw e;
      if (attempt === 2 || !/UNIQUE/i.test(String((e as Error).message))) throw e;
    }
  }
  throw new AppError("unavailable", "Try again");
}

function nextIndex(ctx: Ctx): number {
  const max = one<{ m: number | null }>(ctx.db, "SELECT MAX(addr_index) AS m FROM deals")?.m ?? 0;
  return Math.max(max + 1, ctx.cfg.ADDRESS_INDEX_OFFSET + 1);
}

export function dealByToken(ctx: Ctx, token: string): { deal: DealRow; role: DealRole } | null {
  if (typeof token !== "string" || token.length < 16 || token.length > 64) return null;
  const d = one<DealRow>(ctx.db, "SELECT * FROM deals WHERE seller_token = ? OR buyer_token = ?", token, token);
  if (!d) return null;
  return { deal: d, role: d.seller_token === token ? "seller" : "buyer" };
}
export function dealById(ctx: Ctx, id: number): DealRow | null {
  return one<DealRow>(ctx.db, "SELECT * FROM deals WHERE id = ?", id) ?? null;
}

const zecAmount = (zat: number) => ({ zat: String(zat), zec: zatToZec(zat) });

function buildDTO(ctx: Ctx, d: DealRow, role: DealRole): DealDTO {
  const terms = JSON.parse(d.terms_json) as DealTerms;
  const payout = one<PayoutRow>(ctx.db, "SELECT * FROM deal_payouts WHERE deal_id = ?", d.id);
  const events = all<{ ts: number; type: string; data: string | null }>(ctx.db, "SELECT ts, type, data FROM events WHERE deal_id = ? ORDER BY id", d.id);
  const timeline: DealEventDTO[] = [];
  for (const e of events) {
    if (!EVENT_TYPES.has(e.type)) continue;
    const data = e.data ? (JSON.parse(e.data) as { note?: string; txid?: string }) : {};
    const ev: DealEventDTO = { at: iso(e.ts), type: e.type as DealEventType };
    if (data.note) ev.note = data.note;
    if (data.txid) ev.txid = data.txid;
    timeline.push(ev);
  }
  let spendableInBlocks: number | null = null;
  if (d.funded_zat > 0 && (!payout || payout.status === "pending") && !["offered", "awaiting_payment", "cancelled", "expired", "released", "refunded"].includes(d.status)) {
    const confs = fundingReceipts(ctx, d.id).map((r) => r.confirmations);
    if (confs.length) spendableInBlocks = Math.max(0, ctx.cfg.ESCROW_SPEND_CONFS - Math.min(...confs));
  }
  const remaining = Math.max(0, d.price_zat - d.funded_zat);
  return {
    id: d.id, role, status: d.status as DealStatus,
    testnet: ctx.cfg.NETWORK === "testnet", demo: ctx.cfg.DEMO_MODE,
    terms: { kind: terms.kind, assetRef: terms.assetRef, what: terms.what, deliverBy: iso(d.deliver_by ?? terms.deliverBy), acceptance: terms.acceptance, lang: terms.lang },
    asset: d.asset_snapshot ? (JSON.parse(d.asset_snapshot) as DealAssetDTO) : null,
    price: { ...zecAmount(d.price_zat), kztInfo: d.price_tiyn_info === null ? "" : tiynToKzt(d.price_tiyn_info) },
    fee: zecAmount(d.fee_zat),
    sellerGets: zecAmount(d.price_zat - d.fee_zat),
    payTo: role === "buyer" && d.status === "awaiting_payment" ? { address: d.address, uri: zip321({ address: d.address, zat: remaining, memo: memo(d.id) }), memo: memo(d.id) } : null,
    funded: zecAmount(d.funded_zat),
    payBy: iso(d.pay_by), acceptBy: iso(d.accept_by),
    myAddress: role === "seller" ? d.seller_payout_ua : d.buyer_refund_ua,
    payout: payout ? { kind: payout.kind as "release" | "refund", status: payout.status as "pending" | "sent" | "confirmed" | "failed", zec: zatToZec(payout.zat), txid: payout.txid } : null,
    timeline, spendableInBlocks,
  };
}

export async function getDealDTO(ctx: Ctx, token: string): Promise<DealDTO | null> {
  const f = dealByToken(ctx, token);
  return f ? buildDTO(ctx, f.deal, f.role) : null;
}

/** Deals where this Telegram user is a side (for /deals in the bot). */
export function dealsForTelegramUser(ctx: Ctx, tgUserId: string): { deal: DealRow; role: DealRole; token: string }[] {
  const rows = all<DealRow>(ctx.db, "SELECT * FROM deals WHERE seller_tg_id = ? OR buyer_tg_id = ? ORDER BY id DESC", tgUserId, tgUserId);
  return rows.map((deal) => deal.seller_tg_id === tgUserId
    ? { deal, role: "seller" as const, token: deal.seller_token }
    : { deal, role: "buyer" as const, token: deal.buyer_token });
}

// ---------------------------------------------------------------- accept, decline, service flow
/** Accept the terms with the payout (seller) or refund (buyer) address. When both sides have accepted: awaiting_payment, pay_by = now + ESCROW_PAY_WINDOW_SEC. */
export async function acceptDeal(ctx: Ctx, token: string, p: { address: string; tgUserId?: string | null }): Promise<DealDTO> {
  const found = dealByToken(ctx, token);
  if (!found) throw new AppError("not_found", "Deal not found");
  const { role } = found;
  const tgId = p.tgUserId ?? null;
  if (tgId !== null && !validTgId(tgId)) throw new AppError("invalid", "Bad Telegram account");
  const address = await checkAddress(ctx, p.address);

  const pre = dealById(ctx, found.deal.id)!;
  precheckAccept(ctx, pre, role, tgId);
  const sellerTg = role === "seller" ? (tgId ?? pre.seller_tg_id) : pre.seller_tg_id;
  const buyerTg = role === "buyer" ? (tgId ?? pre.buyer_tg_id) : pre.buyer_tg_id;
  const other = role === "seller" ? pre.buyer_accepted : pre.seller_accepted;
  let chatCheck: Awaited<ReturnType<typeof checkChannel>> | null = null;
  if (pre.kind === "tg_channel") {
    if (buyerTg === null && role === "buyer") throw new AppError("invalid", "Open the deal in Telegram to accept it");
    if (other) chatCheck = await checkChannel(ctx, pre.asset_chat_id!, sellerTg, buyerTg);
  }

  tx(ctx.db, () => {
    const d = dealById(ctx, pre.id)!;
    precheckAccept(ctx, d, role, tgId);
    const col = role === "seller" ? "seller" : "buyer";
    const addrCol = role === "seller" ? "seller_payout_ua" : "buyer_refund_ua";
    const idCol = role === "seller" ? "seller_tg_id" : "buyer_tg_id";
    const r = run(ctx.db, `UPDATE deals SET ${addrCol} = ?, ${col}_accepted = 1, ${idCol} = COALESCE(${idCol}, ?), updated_at = ? WHERE id = ? AND status = 'offered' AND ${col}_accepted = 0`,
      address, tgId, ctx.clock.now(), d.id);
    if (r.changes !== 1) throw new AppError("conflict", "Already accepted");
    const both = role === "seller" ? d.buyer_accepted === 1 : d.seller_accepted === 1;
    if (!both) return;
    if (d.kind === "tg_channel" && !chatCheck) throw new AppError("conflict", "Try again");
    const now = ctx.clock.now();
    if (run(ctx.db, "UPDATE deals SET status = 'awaiting_payment', pay_by = ?, updated_at = ? WHERE id = ? AND status = 'offered'", now + ctx.cfg.ESCROW_PAY_WINDOW_SEC, now, d.id).changes !== 1) throw new AppError("conflict", "Try again");
    dealEvent(ctx, d.id, "accepted");
    enqueue(ctx, { kind: "deal_accepted", dealId: d.id });
  });
  return buildDTO(ctx, dealById(ctx, pre.id)!, role);
}

function precheckAccept(ctx: Ctx, d: DealRow, role: DealRole, tgId: string | null): void {
  if (d.status !== "offered") throw new AppError("conflict", "This deal is no longer open");
  if ((d.deliver_by ?? 0) <= ctx.clock.now()) throw new AppError("conflict", "The deadline of this deal has passed");
  if ((role === "seller" ? d.seller_accepted : d.buyer_accepted) === 1) throw new AppError("conflict", "Already accepted");
  const mine = role === "seller" ? d.seller_tg_id : d.buyer_tg_id;
  const theirs = role === "seller" ? d.buyer_tg_id : d.seller_tg_id;
  if (tgId !== null && mine !== null && mine !== tgId) throw new AppError("conflict", "This side already belongs to another account");
  if (sameTgId(tgId, theirs)) throw new AppError("conflict", "Both sides of a deal cannot be one account");
}

export function declineDeal(ctx: Ctx, token: string): void {
  const f = dealByToken(ctx, token);
  if (!f) throw new AppError("not_found", "Deal not found");
  tx(ctx.db, () => {
    if (!moveStatus(ctx, f.deal.id, ["offered"], "cancelled")) throw new AppError("conflict", "This deal is no longer open");
    dealEvent(ctx, f.deal.id, "cancelled");
    enqueue(ctx, { kind: "deal_cancelled", dealId: f.deal.id });
  });
}

function roleDeal(ctx: Ctx, token: string, role: DealRole): DealRow {
  const f = dealByToken(ctx, token);
  if (!f) throw new AppError("not_found", "Deal not found");
  if (f.role !== role) throw new AppError("invalid", `Only the ${role} can do this`);
  return f.deal;
}

/** Seller, service deals in in_progress → delivered; accept_by = now + ESCROW_ACCEPT_WINDOW_SEC. */
export function markDelivered(ctx: Ctx, token: string, note?: string): void {
  const d0 = roleDeal(ctx, token, "seller");
  const n = typeof note === "string" && note.trim() ? note.trim().slice(0, 200) : undefined;
  tx(ctx.db, () => {
    const now = ctx.clock.now();
    const r = run(ctx.db, "UPDATE deals SET status = 'delivered', delivered_at = ?, accept_by = ?, updated_at = ? WHERE id = ? AND status = 'in_progress'", now, now + ctx.cfg.ESCROW_ACCEPT_WINDOW_SEC, now, d0.id);
    if (r.changes !== 1) throw new AppError("conflict", "Nothing to mark as delivered");
    dealEvent(ctx, d0.id, "delivered", n ? { note: n } : undefined);
    enqueue(ctx, { kind: "deal_delivered", dealId: d0.id });
  });
}

/** Buyer, delivered → verified ("buyer_accepted"). */
export function confirmReceived(ctx: Ctx, token: string): void {
  const d0 = roleDeal(ctx, token, "buyer");
  tx(ctx.db, () => {
    if (!moveStatus(ctx, d0.id, ["delivered"], "verified")) throw new AppError("conflict", "Nothing to confirm");
    dealEvent(ctx, d0.id, "buyer_accepted");
  });
}

/** Buyer, in_progress | delivered | awaiting_transfer → disputed (P1 resolution by the operator). */
export function openDispute(ctx: Ctx, token: string, text?: string): void {
  const d0 = roleDeal(ctx, token, "buyer");
  const t = typeof text === "string" ? text.trim().slice(0, 1000) : "";
  tx(ctx.db, () => {
    const now = ctx.clock.now();
    const r = run(ctx.db, "UPDATE deals SET status = 'disputed', dispute_json = ?, updated_at = ? WHERE id = ? AND status IN ('in_progress','delivered','awaiting_transfer')",
      JSON.stringify({ buyer: t, at: now }), now, d0.id);
    if (r.changes !== 1) throw new AppError("conflict", "A dispute cannot be opened now");
    dealEvent(ctx, d0.id, "disputed");
    enqueue(ctx, { kind: "deal_disputed", dealId: d0.id });
  });
}

/** Operator (ADMIN_TOKEN checked by the caller): disputed → release or refund. */
export function resolveDispute(ctx: Ctx, dealId: number, action: "release" | "refund"): void {
  if (action !== "release" && action !== "refund") throw new AppError("invalid", "Unknown action");
  tx(ctx.db, () => {
    const d = dealById(ctx, dealId);
    if (!d) throw new AppError("not_found", "Deal not found");
    if (d.status !== "disputed") throw new AppError("conflict", "This deal is not disputed");
    if (action === "release") {
      if (d.funded_zat < d.price_zat) throw new AppError("conflict", "The deal is not fully funded");
      moveStatus(ctx, d.id, ["disputed"], "verified");
    } else if (!startRefund(ctx, d)) {
      throw new AppError("conflict", "No refund address or nothing to refund");
    }
    logEvent(ctx, { type: "dispute_resolved", dealId: d.id, data: { note: action } });
  });
}

// ---------------------------------------------------------------- funding
function fundingReceipts(ctx: Ctx, dealId: number): ReceiptRow[] {
  return all<ReceiptRow>(ctx.db, "SELECT txid, vout, zat, confirmations, simulated FROM receipts WHERE wallet = 'escrow' AND deal_id = ? AND confirmations >= 1", dealId);
}

/**
 * Starts a refund inside the caller's tx: payout row + status refunding (or refunded at once when the
 * amount does not cover the network fee). Returns false when it cannot be created (no refund address, nothing funded).
 */
function startRefund(ctx: Ctx, d: DealRow): boolean {
  const cur = dealById(ctx, d.id);
  if (!cur || !["awaiting_payment", "awaiting_transfer", "in_progress", "delivered", "disputed", "expired", "cancelled", "funded"].includes(cur.status)) return false;
  if (one(ctx.db, "SELECT 1 AS x FROM deal_payouts WHERE deal_id = ?", cur.id)) return false;
  if (!cur.buyer_refund_ua || cur.funded_zat <= 0) return false;
  const amount = cur.funded_zat - ctx.cfg.ESCROW_NETWORK_FEE_ZAT;
  const now = ctx.clock.now();
  if (amount <= 0) {
    if (!moveStatus(ctx, cur.id, [cur.status], "refunded")) return false;
    dealEvent(ctx, cur.id, "refunded", { note: "too small to send" });
    enqueue(ctx, { kind: "deal_refunded", dealId: cur.id, txid: "" });
    return true;
  }
  if (!moveStatus(ctx, cur.id, [cur.status], "refunding")) return false;
  run(ctx.db, "INSERT INTO deal_payouts(deal_id, kind, to_ua, zat, surplus_zat, memo, status, simulated, created_at) VALUES (?, 'refund', ?, ?, 0, ?, 'pending', ?, ?)",
    cur.id, cur.buyer_refund_ua, amount, memo(cur.id, "refund"), fundingReceipts(ctx, cur.id).some((r) => r.simulated) ? 1 : 0, now);
  return true;
}

/** Escrow receipts → payment_seen, funded (→ awaiting_transfer | in_progress), and refunds for money that arrives after expiry/cancel. */
export async function settleDeals(ctx: Ctx): Promise<void> {
  const ids = all<{ id: number }>(ctx.db, `SELECT id FROM deals WHERE status NOT IN (${marks(PAYOUT_STATES.length)}) AND id IN (SELECT deal_id FROM receipts WHERE wallet = 'escrow' AND deal_id IS NOT NULL)`, ...PAYOUT_STATES);
  for (const { id } of ids) {
    tx(ctx.db, () => {
      const d = dealById(ctx, id);
      if (!d || (PAYOUT_STATES as readonly string[]).includes(d.status)) return;
      const recs = all<ReceiptRow>(ctx.db, "SELECT txid, vout, zat, confirmations, simulated FROM receipts WHERE wallet = 'escrow' AND deal_id = ? AND confirmations >= 0", id);
      if (d.status === "awaiting_payment" && recs.length > 0 && !one(ctx.db, "SELECT 1 AS x FROM events WHERE deal_id = ? AND type = 'payment_seen'", id)) {
        dealEvent(ctx, id, "payment_seen");
        enqueue(ctx, { kind: "deal_payment_seen", dealId: id });
      }
      const mined = recs.filter((r) => r.confirmations >= 1);
      for (const r of mined) run(ctx.db, "UPDATE receipts SET applied = 1 WHERE wallet = 'escrow' AND txid = ? AND vout = ?", r.txid, r.vout);
      const funded = mined.reduce((s, r) => s + r.zat, 0);
      const now = ctx.clock.now();
      if (funded !== d.funded_zat) run(ctx.db, "UPDATE deals SET funded_zat = ?, updated_at = ? WHERE id = ?", funded, now, id);
      const cur = dealById(ctx, id)!;
      if (cur.status === "awaiting_payment" && funded >= cur.price_zat) {
        const next: DealStatus = cur.kind === "service" ? "in_progress" : "awaiting_transfer";
        if (moveStatus(ctx, id, ["awaiting_payment"], next)) {
          dealEvent(ctx, id, "funded");
          enqueue(ctx, { kind: "deal_funded", dealId: id });
        }
      } else if ((cur.status === "expired" || cur.status === "cancelled") && funded > 0) {
        startRefund(ctx, cur);
      }
    });
  }
}

// ---------------------------------------------------------------- ownership check
/** tg_channel deals in awaiting_transfer: owner == buyer (and @username unchanged) → verified ("owner_checked"). */
export async function verifyDeals(ctx: Ctx): Promise<void> {
  const rows = all<DealRow>(ctx.db, "SELECT * FROM deals WHERE status = 'awaiting_transfer' AND kind = 'tg_channel'");
  for (const d of rows) {
    let note: string | null = null;
    if (ctx.cfg.DEMO_MODE && kvGet(ctx.db, `demo:transfer:${d.id}`) === "1") {
      note = "simulated";
    } else if (d.buyer_tg_id && d.asset_chat_id) {
      try {
        const own = await ctx.tg.getChatOwner(d.asset_chat_id);
        const info = await ctx.tg.getChatInfo(d.asset_chat_id);
        if (own.botIsAdmin && own.ownerId === d.buyer_tg_id && info && info.username !== null
          && `@${info.username}`.toLowerCase() === (d.asset_ref ?? "").toLowerCase()) note = "new owner: buyer";
      } catch (e) {
        ctx.log.warn("owner check failed", { dealId: d.id, error: String((e as Error).message) });
      }
    }
    if (note === null) continue;
    const n = note;
    tx(ctx.db, () => {
      if (!moveStatus(ctx, d.id, ["awaiting_transfer"], "verified")) return;
      dealEvent(ctx, d.id, "owner_checked", { note: n });
      enqueue(ctx, { kind: "deal_owner_confirmed", dealId: d.id });
    });
  }
}

// ---------------------------------------------------------------- deadlines
/** Pay window → expired; deliver_by passed → refund; accept window passed → verified ("auto_accepted"). */
export function dealDeadlines(ctx: Ctx): void {
  const now = ctx.clock.now();
  tx(ctx.db, () => {
    for (const d of all<DealRow>(ctx.db, "SELECT * FROM deals WHERE status = 'offered' AND deliver_by <= ?", now)) {
      if (moveStatus(ctx, d.id, ["offered"], "cancelled")) {
        dealEvent(ctx, d.id, "cancelled", { note: "deadline passed" });
        enqueue(ctx, { kind: "deal_cancelled", dealId: d.id });
      }
    }
    for (const d of all<DealRow>(ctx.db, "SELECT * FROM deals WHERE status = 'awaiting_payment' AND pay_by IS NOT NULL AND pay_by <= ?", now)) {
      if (d.funded_zat > 0) {
        startRefund(ctx, d);
      } else if (moveStatus(ctx, d.id, ["awaiting_payment"], "expired")) {
        dealEvent(ctx, d.id, "expired");
        enqueue(ctx, { kind: "deal_expired", dealId: d.id });
      }
    }
    for (const d of all<DealRow>(ctx.db, "SELECT * FROM deals WHERE status IN ('awaiting_transfer','in_progress') AND deliver_by IS NOT NULL AND deliver_by <= ?", now)) {
      startRefund(ctx, d);
    }
    for (const d of all<DealRow>(ctx.db, "SELECT * FROM deals WHERE status = 'delivered' AND accept_by IS NOT NULL AND accept_by <= ?", now)) {
      if (moveStatus(ctx, d.id, ["delivered"], "verified")) dealEvent(ctx, d.id, "auto_accepted");
    }
  });
}

// ---------------------------------------------------------------- payouts
const RETRY_DELAY_SEC = 120;

/**
 * Payouts (deals.md §7 rule 5): verified deals get a release row; pending rows are sent once
 * (solvency check first, opid stored at once), opids are resolved to txids, confirmations tracked;
 * at ≥ 1 confirmation the deal becomes released/refunded and both sides are told.
 */
export async function runPayouts(ctx: Ctx): Promise<void> {
  const escrow = ctx.escrow;
  if (!escrow) return;

  // (a) release rows for verified deals (refund rows are made where the refund is decided; this also catches stragglers)
  for (const d of all<DealRow>(ctx.db, "SELECT * FROM deals WHERE status = 'verified' AND id NOT IN (SELECT deal_id FROM deal_payouts)")) {
    tx(ctx.db, () => {
      const cur = dealById(ctx, d.id);
      if (!cur || cur.status !== "verified" || one(ctx.db, "SELECT 1 AS x FROM deal_payouts WHERE deal_id = ?", cur.id)) return;
      if (!cur.seller_payout_ua || cur.funded_zat < cur.price_zat) {
        ctx.log.error("verified deal cannot be released", { dealId: cur.id });
        return;
      }
      const surplus = cur.funded_zat - cur.price_zat;
      if (!moveStatus(ctx, cur.id, ["verified"], "releasing")) return;
      run(ctx.db, "INSERT INTO deal_payouts(deal_id, kind, to_ua, zat, surplus_to_ua, surplus_zat, memo, status, simulated, created_at) VALUES (?, 'release', ?, ?, ?, ?, ?, 'pending', ?, ?)",
        cur.id, cur.seller_payout_ua, cur.price_zat - cur.fee_zat, surplus > 0 ? cur.buyer_refund_ua : null, surplus > 0 ? surplus : 0, memo(cur.id, "release"),
        fundingReceipts(ctx, cur.id).some((r) => r.simulated) ? 1 : 0, ctx.clock.now());
    });
  }
  for (const d of all<DealRow>(ctx.db, "SELECT * FROM deals WHERE status = 'refunding' AND id NOT IN (SELECT deal_id FROM deal_payouts)")) {
    tx(ctx.db, () => {
      const cur = dealById(ctx, d.id);
      if (!cur || cur.status !== "refunding" || one(ctx.db, "SELECT 1 AS x FROM deal_payouts WHERE deal_id = ?", cur.id)) return;
      const amount = cur.funded_zat - ctx.cfg.ESCROW_NETWORK_FEE_ZAT;
      if (!cur.buyer_refund_ua || amount <= 0) { ctx.log.error("refunding deal has nothing to send", { dealId: cur.id }); return; }
      run(ctx.db, "INSERT INTO deal_payouts(deal_id, kind, to_ua, zat, surplus_zat, memo, status, simulated, created_at) VALUES (?, 'refund', ?, ?, 0, ?, 'pending', ?, ?)",
        cur.id, cur.buyer_refund_ua, amount, memo(cur.id, "refund"), fundingReceipts(ctx, cur.id).some((r) => r.simulated) ? 1 : 0, ctx.clock.now());
    });
  }

  // (b) send pending rows that have no opid yet
  let spentThisRun = 0;
  let spendable: number | null = null;
  const unsent = all<PayoutRow>(ctx.db, "SELECT * FROM deal_payouts WHERE status = 'pending' AND opid IS NULL AND txid IS NULL ORDER BY created_at, deal_id");
  for (const r of unsent) {
    try {
      const retryAt = Number(kvGet(ctx.db, `payout:retry:${r.deal_id}`) ?? 0);
      if (retryAt > ctx.clock.now()) continue;
      // Crash safety: the wallet may already hold the transaction.
      const already = await escrow.sentTxWithMemo(r.memo);
      if (already) { markSent(ctx, r, already); continue; }
      const confs = fundingReceipts(ctx, r.deal_id).map((x) => x.confirmations);
      if (confs.length === 0 || Math.min(...confs) < ctx.cfg.ESCROW_SPEND_CONFS) continue;
      const total = r.zat + r.surplus_zat;
      if (spendable === null) spendable = await escrow.spendableZat();
      if (spendable - spentThisRun < total) { ctx.log.warn("escrow wallet cannot cover payout yet", { dealId: r.deal_id }); continue; }
      const outputs = [{ address: r.to_ua, zat: r.zat, memo: r.memo }];
      if (r.surplus_zat > 0 && r.surplus_to_ua) outputs.push({ address: r.surplus_to_ua, zat: r.surplus_zat, memo: memo(r.deal_id, "surplus") });
      // The row is pending and owned by this call; re-check it in one more read just before sending.
      const fresh = one<PayoutRow>(ctx.db, "SELECT * FROM deal_payouts WHERE deal_id = ?", r.deal_id);
      if (!fresh || fresh.status !== "pending" || fresh.opid !== null || fresh.txid !== null) continue;
      let opid: string;
      try {
        opid = (await escrow.sendMany(outputs)).opid;
      } catch (e) {
        // Ambiguous: the wallet may have queued it. Wait before looking again (sentTxWithMemo runs first next time).
        run(ctx.db, "UPDATE deal_payouts SET error = ? WHERE deal_id = ? AND status = 'pending' AND opid IS NULL", String((e as Error).message).slice(0, 200), r.deal_id);
        kvSet(ctx.db, `payout:retry:${r.deal_id}`, String(ctx.clock.now() + RETRY_DELAY_SEC));
        ctx.log.warn("sendMany failed", { dealId: r.deal_id });
        continue;
      }
      spentThisRun += total;
      run(ctx.db, "UPDATE deal_payouts SET opid = ?, error = NULL WHERE deal_id = ? AND status = 'pending' AND opid IS NULL", opid, r.deal_id);
    } catch (e) {
      ctx.log.error("payout step failed", { dealId: r.deal_id, error: String((e as Error).message) });
    }
  }

  // (c) opid → txid
  for (const r of all<PayoutRow>(ctx.db, "SELECT * FROM deal_payouts WHERE status = 'pending' AND opid IS NOT NULL AND txid IS NULL")) {
    try {
      const res = await escrow.operationResult(r.opid!);
      if (res.status === "success" && res.txid) {
        markSent(ctx, r, res.txid);
      } else if (res.status === "failed") {
        tx(ctx.db, () => {
          run(ctx.db, "UPDATE deal_payouts SET status = 'failed', error = ? WHERE deal_id = ? AND status = 'pending' AND txid IS NULL", (res.error ?? "failed").slice(0, 200), r.deal_id);
        });
        ctx.log.error("payout failed, operator action needed", { dealId: r.deal_id });
      }
    } catch (e) {
      ctx.log.error("payout status check failed", { dealId: r.deal_id, error: String((e as Error).message) });
    }
  }

  // (d) confirmations
  for (const r of all<PayoutRow>(ctx.db, "SELECT * FROM deal_payouts WHERE status = 'sent' AND txid IS NOT NULL")) {
    try {
      const c = await escrow.txConfirmations(r.txid!);
      if (c === null || c < 1) continue;
      tx(ctx.db, () => {
        const now = ctx.clock.now();
        if (run(ctx.db, "UPDATE deal_payouts SET status = 'confirmed', confirmed_at = ? WHERE deal_id = ? AND status = 'sent'", now, r.deal_id).changes !== 1) return;
        const rel = r.kind === "release";
        if (!moveStatus(ctx, r.deal_id, [rel ? "releasing" : "refunding"], rel ? "released" : "refunded")) return;
        dealEvent(ctx, r.deal_id, rel ? "released" : "refunded", { txid: r.txid! });
        enqueue(ctx, rel ? { kind: "deal_released", dealId: r.deal_id, txid: r.txid! } : { kind: "deal_refunded", dealId: r.deal_id, txid: r.txid! });
      });
    } catch (e) {
      ctx.log.error("confirmation check failed", { dealId: r.deal_id, error: String((e as Error).message) });
    }
  }
}

function markSent(ctx: Ctx, r: PayoutRow, txid: string): void {
  tx(ctx.db, () => {
    if (run(ctx.db, "UPDATE deal_payouts SET txid = ?, status = 'sent', error = NULL WHERE deal_id = ? AND status = 'pending' AND txid IS NULL", txid, r.deal_id).changes !== 1) return;
    dealEvent(ctx, r.deal_id, r.kind === "release" ? "release_sent" : "refund_sent", { txid });
  });
}

// ---------------------------------------------------------------- demo and admin
/** DEMO_MODE: "payment" = a simulated receipt for the price; "transfer" = the fake Telegram owner becomes the buyer. */
export async function simulateDeal(ctx: Ctx, token: string, step: "payment" | "transfer"): Promise<void> {
  if (!ctx.cfg.DEMO_MODE) throw new AppError("not_found", "Not found");
  const f = dealByToken(ctx, token);
  if (!f) throw new AppError("not_found", "Deal not found");
  const escrow = requireEscrow(ctx);
  const d = f.deal;
  if (step === "payment") {
    // A simulated receipt must never make a real wallet pay out money it does not hold.
    if (!escrow.simulated) throw new AppError("unavailable", "Simulated payments need the simulated wallet");
    tx(ctx.db, () => {
      const cur = dealById(ctx, d.id)!;
      if (cur.status !== "awaiting_payment") throw new AppError("conflict", "The deal is not waiting for payment");
      const seen = one<{ s: number | null }>(ctx.db, "SELECT SUM(zat) AS s FROM receipts WHERE wallet = 'escrow' AND deal_id = ? AND confirmations >= 0", cur.id)?.s ?? 0;
      if (seen >= cur.price_zat) throw new AppError("conflict", "Already paid");
      insertSimulatedReceipt(ctx, { wallet: "escrow", addrIndex: cur.addr_index, zat: cur.price_zat - seen, memo: memo(cur.id) });
    });
  } else if (step === "transfer") {
    if (d.kind !== "tg_channel") throw new AppError("invalid", "Only channel deals have a transfer");
    if (d.status !== "awaiting_transfer") throw new AppError("conflict", "The deal is not waiting for the transfer");
    kvSet(ctx.db, `demo:transfer:${d.id}`, "1");
  } else {
    throw new AppError("invalid", "Unknown step");
  }
}

export function listDealsAdmin(ctx: Ctx): { id: number; status: string; kind: string; priceZec: string; feeZec: string; deliverBy: string | null; createdAt: string }[] {
  return all<DealRow>(ctx.db, "SELECT * FROM deals ORDER BY id DESC").map((d) => ({
    id: d.id, status: d.status, kind: d.kind, priceZec: zatToZec(d.price_zat), feeZec: zatToZec(d.fee_zat),
    deliverBy: iso(d.deliver_by), createdAt: iso(d.created_at),
  }));
}

// Kepil deals: terms, acceptance, funding, ownership checks, deadlines, DTOs. Owner: W-DEALS.
// Spec: deals.md (state machine §6, money rules §7, data §8, interfaces §9, tests §13).
import type { Ctx } from "./ports.ts";
import type { DealDTO, DealKind, DealRole } from "./dto.ts";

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

/**
 * Creates a deal in "offered". The creator's side is accepted at once when `address` is given.
 * Checks caps (ESCROW_MAX_DEAL_ZAT, ESCROW_MAX_OPEN_ZAT), computes the fee, takes the next escrow
 * index, and for tg_channel runs the pre-check (bot is admin, owner == seller when the seller is known).
 */
export async function createDeal(ctx: Ctx, p: { role: DealRole; tgUserId: string | null; terms: DealTerms; address?: string }): Promise<{ dealId: number; sellerToken: string; buyerToken: string }> { throw new Error("not implemented"); }

export function dealByToken(ctx: Ctx, token: string): { deal: DealRow; role: DealRole } | null { throw new Error("not implemented"); }
export function dealById(ctx: Ctx, id: number): DealRow | null { throw new Error("not implemented"); }
export async function getDealDTO(ctx: Ctx, token: string): Promise<DealDTO | null> { throw new Error("not implemented"); }
/** Deals where this Telegram user is a side (for /deals in the bot). */
export function dealsForTelegramUser(ctx: Ctx, tgUserId: string): { deal: DealRow; role: DealRole; token: string }[] { throw new Error("not implemented"); }

/** Accept the terms with the payout (seller) or refund (buyer) address. When both sides have accepted: awaiting_payment, pay_by = now + ESCROW_PAY_WINDOW_SEC. */
export async function acceptDeal(ctx: Ctx, token: string, p: { address: string; tgUserId?: string | null }): Promise<DealDTO> { throw new Error("not implemented"); }
export function declineDeal(ctx: Ctx, token: string): void { throw new Error("not implemented"); }
/** Seller, service deals in in_progress → delivered; accept_by = now + ESCROW_ACCEPT_WINDOW_SEC. */
export function markDelivered(ctx: Ctx, token: string, note?: string): void { throw new Error("not implemented"); }
/** Buyer, delivered → verified ("buyer_accepted"). */
export function confirmReceived(ctx: Ctx, token: string): void { throw new Error("not implemented"); }
/** Buyer, in_progress | delivered | awaiting_transfer → disputed (P1 resolution by the operator). */
export function openDispute(ctx: Ctx, token: string, text?: string): void { throw new Error("not implemented"); }
/** Operator (ADMIN_TOKEN): disputed → release or refund. */
export function resolveDispute(ctx: Ctx, dealId: number, action: "release" | "refund"): void { throw new Error("not implemented"); }

/** Escrow receipts → payment_seen, funded (→ awaiting_transfer | in_progress), and refunds for money that arrives after expiry/cancel. */
export async function settleDeals(ctx: Ctx): Promise<void> { throw new Error("not implemented"); }
/** tg_channel deals in awaiting_transfer: owner == buyer (and @username unchanged) → verified ("owner_checked"). */
export async function verifyDeals(ctx: Ctx): Promise<void> { throw new Error("not implemented"); }
/** Pay window → expired; deliver_by passed → refund; accept window passed → verified ("auto_accepted"). */
export function dealDeadlines(ctx: Ctx): void { throw new Error("not implemented"); }
/**
 * Payouts (deals.md §7 rule 5): verified deals get a release row; pending rows are sent once
 * (solvency check first, opid stored at once), opids are resolved to txids, confirmations tracked;
 * at ≥ 1 confirmation the deal becomes released/refunded and both sides are told.
 */
export async function runPayouts(ctx: Ctx): Promise<void> { throw new Error("not implemented"); }

/** DEMO_MODE: "payment" = a simulated receipt for the price; "transfer" = the fake Telegram owner becomes the buyer. */
export async function simulateDeal(ctx: Ctx, token: string, step: "payment" | "transfer"): Promise<void> { throw new Error("not implemented"); }

export function listDealsAdmin(ctx: Ctx): { id: number; status: string; kind: string; priceZec: string; feeZec: string; deliverBy: string | null; createdAt: string }[] { throw new Error("not implemented"); }

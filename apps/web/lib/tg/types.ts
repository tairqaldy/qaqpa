// Mini App API types (.loop/web/miniapp-spec.md §3.5), copied verbatim from packages/core/src/miniapp.ts.
// The base types come from lib/dto.ts. Change the contract there first, then here.

import type { DealDTO, DealKind, DealRole, DealStatus, KztAmount, PassStatus, PlanDTO, ZecAmount } from "@/lib/dto";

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

/** GET /api/tg/bot (no auth). */
export interface TgBotDTO { username: string; url: string; enabled: boolean }

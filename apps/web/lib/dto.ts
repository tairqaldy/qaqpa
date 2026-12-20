// Shared API types, copied verbatim from spec/api-contract.md §2 (packages/core/src/dto.ts).
// Owner: Tair. Do not edit here: change the contract with Tair's review.
// When packages/core lands, this file becomes `export * from "@qaqpa/core/dto"`.

export type Network = "testnet" | "mainnet";

export interface Flags { testnet: boolean; demo: boolean }

export interface ZecAmount { zat: string; zec: string }
export interface KztAmount { tiyn: string; kzt: string }

// ---------- plans and passes
export interface PlanDTO {
  slug: string;
  title: string;
  price: KztAmount;                 // per period
  periodDays: number | null;        // null = lifetime (F-PASS-9)
  graceDays: number;
  maxPeriods: number;               // checkout offers 1..maxPeriods, e.g. [1, 3, 12] (F-PASS-7)
  joinUrl: string | null;           // t.me join-request link made by the bot
}

export interface QuoteDTO extends ZecAmount {
  kzt: string;                      // total for `periods`
  periods: number;
  uri: string;                      // ZIP-321 URI for the QR
  expiresAt: string;                // quote valid 30 min
}

export type PassStatus = "awaiting" | "seen" | "partial" | "active" | "grace" | "expired";

export interface PaymentDTO {
  at: string;
  zec: string;
  kzt: string;
  confirmations: number;            // 0 = seen in mempool
  simulated: boolean;
  /** Paid from a transparent address: sender and amount are public on the chain (G24). Absent: not checked yet. */
  transparent?: boolean;
}

export interface PassDTO extends Flags {
  number: number;                   // short pass number shown to people, e.g. 1042
  status: PassStatus;
  plan: PlanDTO;
  lifetime: boolean;
  expiresAt: string | null;
  address: string;                  // the pass's own shielded address (renewal pays the same one)
  quote: QuoteDTO;
  remaining: (ZecAmount & { uri: string }) | null;   // after an underpayment (F-PASS-5)
  payments: PaymentDTO[];
  telegramUrl: string | null;       // where "Open Telegram" goes once active
  /**
   * A Telegram account holds this pass (a join request, or /start in the bot): "Delete my data" then works only in the
   * bot (/forget) or the Mini App; the web's POST …/forget answers 401 (AUTH-1). Optional here so older fixtures and
   * mocks still type-check; absent counts as false.
   */
  heldByTelegram?: boolean;
}

/** POST /api/deals/:token/forget → 200 (packages/core/src/deals.ts DealForgetResult, PRIV-6). The same again for a link already forgotten. */
export interface DealForgetResponse {
  dealId: number;
  role: DealRole;
  /** The link was already forgotten: nothing changed this time. */
  already: boolean;
  /** The buyer's refund address stays, so money that still reaches the deal address can go back. */
  refundAddressKept: boolean;
}

// ---------- deals (Kepil)
export type DealKind = "tg_channel" | "service" | "tg_username";
export type DealRole = "buyer" | "seller";
export type DealStatus =
  | "offered" | "cancelled" | "awaiting_payment" | "expired" | "funded"
  | "awaiting_transfer" | "in_progress" | "delivered" | "verified" | "disputed"
  | "releasing" | "released" | "refunding" | "refunded";

export interface DealTermsDTO {
  kind: DealKind;
  assetRef: string | null;          // "@demo_channel" for Telegram kinds
  what: string;                     // one line, from the AI terms card, confirmed by both
  deliverBy: string;
  acceptance: "bot_owner_check" | "buyer_confirms" | "bot_username_check";
  lang: "ru" | "en" | "kk";
}

export interface DealAssetDTO {     // pre-check snapshot (F-DEAL-7)
  ref: string;
  title: string;
  members: number | null;
  ownerIsSeller: boolean;
  botIsAdmin: boolean;
}

export type DealEventType =
  | "offered" | "accepted" | "payment_seen" | "funded" | "owner_checked"
  | "delivered" | "buyer_accepted" | "auto_accepted" | "disputed"
  | "release_sent" | "released" | "refund_sent" | "refunded" | "expired" | "cancelled";

export interface DealEventDTO { at: string; type: DealEventType; note?: string; txid?: string }

export interface DealDTO extends Flags {
  id: number;                       // shown as "Kepil #7"
  role: DealRole;                   // who is looking (each side has its own token)
  status: DealStatus;
  terms: DealTermsDTO;
  asset: DealAssetDTO | null;
  price: ZecAmount & { kztInfo: string };   // ₸ for information only
  fee: ZecAmount;
  sellerGets: ZecAmount;            // price − fee
  payTo: { address: string; uri: string; memo: string } | null;  // buyer only, while awaiting_payment
  funded: ZecAmount;
  payBy: string | null;
  acceptBy: string | null;          // service deals after "delivered"
  myAddress: string | null;         // the viewer's own payout (seller) or refund (buyer) address
  payout: { kind: "release" | "refund"; status: "pending" | "sent" | "confirmed" | "failed"; zec: string; txid: string | null } | null;
  timeline: DealEventDTO[];
  spendableInBlocks: number | null; // "held, can be paid out in ~N blocks" (deals.md §7.4)
}

// ---------- creator / operator (Authorization: Bearer ADMIN_TOKEN)
export interface SummaryDTO extends Flags {
  month: string;                    // "2026-12"
  activeMembers: number;
  revenue: ZecAmount & KztAmount;   // passes
  dealFees: ZecAmount & KztAmount;  // Kepil fees
  renewals: number;
  newMembers: number;
  aiSpendCents: number;             // sum of Overpay charged_cents
  aiShareOfRevenuePct: number;      // shown on the "AI spend vs revenue" tile
}

export interface LedgerRowDTO {
  at: string;
  source: "pass" | "deal_fee" | "other";
  plan: string | null;
  passNumber: number | null;
  dealId: number | null;
  zec: string;
  kzt: string;
  rate: { zecUsd: string; usdKzt: string; date: string; stale: boolean };
  confirmations: number;
  simulated: boolean;
  /**
   * Pass rows: true when this payment renewed a pass that was active or in grace (the "pass.renewed" events that
   * SummaryDTO.renewals and Esep's renewals count), false for a first payment, a part payment or credit toward the next
   * period. null for deal fees and other income. The server always sends it; optional here for the older mocks.
   */
  renewal?: boolean | null;
}

/** GET /api/admin/plans: each selling plan with its members now (the SummaryDTO.activeMembers rule, per plan). */
export interface AdminPlanDTO extends PlanDTO {
  /** Passes of this plan that give access now: active and not past expiry, or in grace. POST answers 0. */
  activeMembers: number;
}

/**
 * A deal's payout as the operator sees it (deal_payouts, packages/core/src/deals.ts adminPayout):
 * - none: no payout decided yet (the deal is open, or ended with nothing to send)
 * - pending: decided, waiting to be sent (deposits not deep enough yet, the wallet's notes not spendable yet, or a retry delay)
 * - sending: handed to the escrow wallet, no transaction id yet
 * - sent: the transaction is known and not mined yet
 * - confirmed: mined (1 confirmation or more); the deal is released or refunded
 * - failed: stopped for the operator, nothing will be sent on its own: check the wallet, then "retry_payout"
 */
export type AdminPayoutStatus = "none" | "pending" | "sending" | "sent" | "confirmed" | "failed";

export interface AdminPayoutDTO {
  kind: "release" | "refund" | null;   // null with status "none"
  status: AdminPayoutStatus;
  txid: string | null;                 // the payout transaction: set when status is "sent" or "confirmed", else null
  /** status "sent" and still not mined 3 hours after it was sent: the operator may check the wallet, then "abandon_payout"
   * (the server checks again that it is not mined) and "retry_payout". */
  abandonable: boolean;
}

/** GET /api/admin/health (Bearer ADMIN_TOKEN): with balances and the Overpay credit. */
export interface HealthDTO extends Flags {
  network: Network;
  // simulated: the part is in-memory (pnpm demo:all), per part, not the DEMO_MODE flag. Optional for old mocks.
  zecd: { ok: boolean; height: number | null; lag: number | null; simulated?: boolean };
  escrow: { ok: boolean; spendableZec: string; openDealsZec: string; simulated?: boolean } | null;
  overpay: { ok: boolean; creditCents: number | null; simulated?: boolean };
}

/** GET /api/health for anyone: whether each part works, never balances or credit. */
export interface PublicHealthDTO extends Flags {
  network: Network;
  zecd: { ok: boolean; height: number | null; lag: number | null; simulated?: boolean };
  escrow: { ok: boolean; simulated?: boolean } | null;
  overpay: { ok: boolean; simulated?: boolean };
}

// ---------- additions (v1.1, 17:00): used by the server routes
/** POST /api/passes { planSlug } → the new pass link. */
export interface CreatePassResponse { token: string; url: string }
export interface ApiErrorBody { error: { code: "not_found" | "rate_limited" | "invalid" | "conflict" | "unavailable" | "unauthorized" | "too_large"; message: string } }

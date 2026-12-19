// One status vocabulary (.loop/web/flow-spec.md §1.1, D1, D2, X4). Every place that names a state (chips,
// steppers, headings, the dashboard) asks statusView() for the key, the tone and the icon, and reads the words
// from lib/i18n/flow/states.ts at `textKey`. Pure: no React, no clock unless `now` is passed.

import type { DealDTO, DealRole, DealStatus, PassDTO, PassStatus } from "@/lib/dto";

/**
 * The five looks (§1.1, amends contract with `attention`):
 *   neutral   1px outline, text-2                   settled states
 *   live      glass-strong, text-1, a dot           something will change by itself
 *   attention glass-strong, text-1, AlertCircle/Clock, no hue   the person may need to act
 *   money     gold-soft, gold ink, Check            money confirmed for the viewer (D3)
 *   danger    red outline, AlertTriangle            payout failed, load failed, link not found
 */
export type StatusTone = "neutral" | "live" | "attention" | "money" | "danger";
/** Icon names; components/primitives/status-chip.tsx maps them to lucide icons (dot = LiveDot). */
export type StatusIcon = "dot" | "check" | "clock" | "alert" | "lock" | "warning";

export type PassStatusKey = "awaiting" | "seen" | "partial" | "youreIn" | "active" | "grace" | "expired";
export type DealStatusKey =
  | "offered" | "awaitingPayment" | "seen" | "partial" | "held" | "delivered" | "disputed" | "received"
  | "releasing" | "payoutDelayed" | "released" | "refunding" | "refunded" | "expired" | "cancelled";

export interface Look {
  tone: StatusTone;
  icon: StatusIcon | null;
}

export type PassStatusView = Look & { kind: "pass"; key: PassStatusKey; textKey: `pass.${PassStatusKey}` };
export type DealStatusView = Look & { kind: "deal"; key: DealStatusKey; textKey: `deal.${DealStatusKey}` };

export const PASS_KEYS: readonly PassStatusKey[] = ["awaiting", "seen", "partial", "youreIn", "active", "grace", "expired"];
export const DEAL_KEYS: readonly DealStatusKey[] = [
  "offered", "awaitingPayment", "seen", "partial", "held", "delivered", "disputed", "received",
  "releasing", "payoutDelayed", "released", "refunding", "refunded", "expired", "cancelled",
];

/** §1.1.1, tone and icon of each pass key. */
export const PASS_LOOK: Record<PassStatusKey, Look> = {
  awaiting: { tone: "live", icon: "dot" },
  seen: { tone: "live", icon: "dot" },
  partial: { tone: "attention", icon: "alert" },
  youreIn: { tone: "money", icon: "check" },
  active: { tone: "neutral", icon: "check" },
  grace: { tone: "attention", icon: "clock" },
  expired: { tone: "neutral", icon: null },
};

const LIVE: Look = { tone: "live", icon: "dot" };
const NEUTRAL: Look = { tone: "neutral", icon: null };
const SETTLED: Look = { tone: "neutral", icon: "check" };
const MONEY: Look = { tone: "money", icon: "check" };
const ATTENTION: Look = { tone: "attention", icon: "alert" };

/**
 * §1.1.2, tone and icon of each deal key from the viewer's side. Released is money for the seller and
 * neutral with a check for anyone else; refunded is money for the buyer and plain neutral for anyone else.
 * No role (the operator's list) never reads gold: the money is not the operator's.
 */
export function dealLook(key: DealStatusKey, role?: DealRole): Look {
  switch (key) {
    case "offered":
    case "awaitingPayment":
    case "seen":
    case "delivered":
    case "releasing":
    case "refunding":
      return LIVE;
    case "partial":
    case "disputed":
      return ATTENTION;
    case "held":
      return { tone: "neutral", icon: "lock" };
    case "received":
      return SETTLED;
    case "payoutDelayed":
      return { tone: "danger", icon: "warning" };
    case "released":
      return role === "seller" ? MONEY : SETTLED;
    case "refunded":
      return role === "buyer" ? MONEY : NEUTRAL;
    case "expired":
    case "cancelled":
      return NEUTRAL;
  }
}

/** A server deal status read with nothing else known (the operator's list, a bare chip). */
export const DEAL_KEY_OF_STATUS: Record<DealStatus, DealStatusKey> = {
  offered: "offered",
  cancelled: "cancelled",
  awaiting_payment: "awaitingPayment",
  expired: "expired",
  funded: "held",
  awaiting_transfer: "held",
  in_progress: "held",
  delivered: "delivered",
  verified: "received",
  disputed: "disputed",
  releasing: "releasing",
  released: "released",
  refunding: "refunding",
  refunded: "refunded",
};

// ---------- money helpers (exact, in zatoshi; never floats)

// BigInt() calls, not 1n literals: tsconfig targets ES2017.
const ZAT_PER_ZEC = BigInt(100_000_000);
const ZERO = BigInt(0);

/** "0.05" → 5000000n. Accepts up to 8 decimals; anything else gives null. */
export function zecToZat(zec: string): bigint | null {
  const m = /^(\d+)(?:\.(\d{1,8}))?$/.exec(zec.trim());
  if (!m) return null;
  return BigInt(m[1]) * ZAT_PER_ZEC + BigInt((m[2] ?? "").padEnd(8, "0"));
}

/** The ZIP-321 `amount` of a `zcash:` URI ("zcash:utest1…?amount=0.02&memo=…" → "0.02"), or null. */
export function uriAmount(uri: string): string | null {
  const m = /[?&]amount=([0-9]+(?:\.[0-9]+)?)(?:&|$)/.exec(uri);
  return m ? m[1] : null;
}

// ---------- statusView

/** How long "You're in" holds after the change was seen before it settles to Active (§3.2: 10 minutes). */
export const YOURE_IN_MS = 10 * 60_000;

export interface StatusOptions {
  /** The viewer's side of a deal; defaults to `dto.role`. Leave out for the operator's view. */
  role?: DealRole;
  /**
   * This visit saw a paying status (awaiting, seen, partial) before the pass became active. `true` holds it;
   * a time in ms (when the change was seen) holds it for YOURE_IN_MS after `now`, then it reads Active.
   */
  justIn?: boolean | number;
  /**
   * When the page arrived (ms). An unconfirmed payment counts as "Payment seen" on a partial, grace or expired
   * pass only if it is newer than this; on an active pass only when `since` is given (a renewal watched here).
   * Without it, any unconfirmed payment counts (the §3.2 rule), except on an active pass.
   */
  since?: number;
  /** The clock for `justIn` as a time; defaults to Date.now(). */
  now?: number;
}

type PassLike = Pick<PassDTO, "status" | "payments">;
/** A DealDTO, or just a status (AdminDealRow): missing fields simply don't count. */
type DealLike = Pick<DealDTO, "status"> & Partial<Pick<DealDTO, "role" | "payTo" | "price" | "funded" | "payout" | "timeline">>;

function holdsJustIn(justIn: boolean | number | undefined, now: number | undefined): boolean {
  if (justIn === undefined || justIn === false) return false;
  if (justIn === true) return true;
  return (now ?? Date.now()) - justIn < YOURE_IN_MS;
}

/** §1.1.1 */
export function passStatusKey(pass: PassLike, opts: StatusOptions = {}): PassStatusKey {
  const s: PassStatus = pass.status;
  if (s === "seen") return "seen";
  if ((s === "active" || s === "grace") && holdsJustIn(opts.justIn, opts.now)) return "youreIn";
  const unconfirmed = pass.payments.filter((p) => p.confirmations === 0);
  const fresh = opts.since === undefined ? unconfirmed : unconfirmed.filter((p) => Date.parse(p.at) >= opts.since!);
  if (s === "awaiting") return unconfirmed.length ? "seen" : "awaiting";
  if ((s === "partial" || s === "grace" || s === "expired") && fresh.length) return "seen";
  if (s === "active" && opts.since !== undefined && fresh.length) return "seen";
  return s;
}

/** Money arrived short (§1.1.2). Buyer: the pay URI still asks for less than the price. Seller: 0 < funded < price. */
export function dealIsPartial(deal: DealLike, role: DealRole | undefined): boolean {
  if (deal.status !== "awaiting_payment" || !deal.price) return false;
  const price = BigInt(deal.price.zat);
  if (role === "buyer") {
    const left = deal.payTo ? uriAmount(deal.payTo.uri) : null;
    const leftZat = left === null ? null : zecToZat(left);
    return leftZat !== null && leftZat < price;
  }
  if (role === "seller" && deal.funded) {
    const funded = BigInt(deal.funded.zat);
    return funded > ZERO && funded < price;
  }
  return false;
}

/** §1.1.2 */
export function dealStatusKey(deal: DealLike, opts: StatusOptions = {}): DealStatusKey {
  if (deal.payout?.status === "failed") return "payoutDelayed";
  if (deal.status !== "awaiting_payment") return DEAL_KEY_OF_STATUS[deal.status];
  const role = opts.role ?? deal.role;
  if (dealIsPartial(deal, role)) return "partial";
  const seenEvent = deal.timeline?.some((e) => e.type === "payment_seen") ?? false;
  // A buyer's payTo turns null once nothing is left to pay at 0+ confirmations: all the money is on chain.
  if (seenEvent || (role === "buyer" && deal.payTo === null)) return "seen";
  return "awaitingPayment";
}

export function statusView(kind: "pass", dto: PassLike, opts?: StatusOptions): PassStatusView;
export function statusView(kind: "deal", dto: DealLike, opts?: StatusOptions): DealStatusView;
export function statusView(kind: "pass" | "deal", dto: PassLike | DealLike, opts: StatusOptions = {}): PassStatusView | DealStatusView {
  if (kind === "pass") {
    const key = passStatusKey(dto as PassLike, opts);
    return { kind, key, textKey: `pass.${key}`, ...PASS_LOOK[key] };
  }
  const deal = dto as DealLike;
  const key = dealStatusKey(deal, opts);
  return { kind, key, textKey: `deal.${key}`, ...dealLook(key, opts.role ?? deal.role) };
}

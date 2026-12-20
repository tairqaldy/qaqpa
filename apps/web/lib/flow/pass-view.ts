// The pass page's view model (.loop/web/flow-spec.md §3.2, D8, D14, §3.13). Pure: no React, no storage, no clock
// of its own. The page (components/pass/pass-page.tsx) fetches the PassDTO, reads the device memory and calls
//
//   derivePass(pass, prev, now, { justInAt, watching })
//
// `prev` is the memory read on mount (lib/flow/pass-memory.ts). While the page stays open it passes the memory as it
// was before the latest write, which covers both a change watched live and the reload after the wallet hand-off.
// `justInAt` is the time this page first got `playGate` with key "youreIn"; with it the card holds You're in for
// 10 minutes even after the memory moves on, then settles to Active. `watching` is true while the renew tray is open
// and for 15 minutes after it closes (a payment may be in flight, §3.12).

import type { PassDTO, PassStatus, PaymentDTO } from "@/lib/dto";
import type { PassMemory } from "./pass-memory";
import { YOURE_IN_MS, zecToZat, type PassStatusKey } from "./status";

export type PassCard = "pay" | "seen" | "partial" | "in" | "member" | "grace" | "expired";
/** "still" = /coin/turn-00.png, no canvas. */
export type PassCoin = "waiting" | "seen" | "confirmed" | "still";
/**
 * Why Delete my data isn't offered, in the server's order (packages/core/src/passes.ts forgetPass): the pass gives
 * access (409), a Telegram account holds it so only the bot's /forget deletes it (401, AUTH-1), a payment is in
 * flight (409).
 */
export type ForgetReason = "access" | "lifetime" | "telegram" | "confirming";
/**
 * §3.13 line: "lateRate" under the partial card, "credit" in the payments receipt (an active pass whose confirmed
 * payments leave tenge credit above the periods they opened). derivePass sets only "credit":
 * the DTO has no flag for a payment valued after the price hold, so "lateRate" would show on every short payment
 * (flow spec §9 open item). The type keeps the slot for when the API says so.
 */
export type PassNote = "lateRate" | "credit";

export interface PassView {
  /** §1.1.1 status key (the chip and the head). */
  key: PassStatusKey;
  card: PassCard;
  coin: PassCoin;
  /** Play the You're in or renewal moment now. When it ends the page calls markGatePlayed(). */
  playGate: boolean;
  /** A renewal landed since this device last looked (a later `expiresAt` than the memory's). */
  renewed: boolean;
  /** expiresAt + plan.graceDays days, ISO; null for lifetime and before the pass opens. */
  accessUntil: string | null;
  /** Sum of payments[].zec, exact, dot decimal, trailing zeros trimmed ("0" with no payments). */
  paidZec: string;
  canForget: boolean;
  forgetReason: ForgetReason | null;
  /**
   * Poll every 3 s (§3.1): waiting, seen, partly paid, a payment still at 0 confirmations, `watching`, or an end
   * that has passed on this clock while the server still says active (or grace): the server's lifecycle job moves
   * the pass on within seconds, and a page left open must follow it.
   */
  poll: boolean;
  // ---- additive helpers for the cards (not in the §3.2 type; derived from the same DTO)
  /** Any payment at 0 confirmations. */
  pending0: boolean;
  /** The newest payment at 0 confirmations (the seen card's amount and "seen {relative}"), or null. */
  seenPayment: PaymentDTO | null;
  /** Partly paid: paid / (paid + remaining), 0..1, for the bar; null without `remaining`. */
  paidShare: number | null;
  /** The §3.13 line for this pass, or null. */
  note: PassNote | null;
}

export interface DeriveOptions {
  /** When (ms) this page first showed You're in; holds the card for YOURE_IN_MS, then it reads Active. */
  justInAt?: number;
  /** The renew tray is open, or closed less than 15 minutes ago: keep polling. */
  watching?: boolean;
}

const DAY_MS = 86_400_000;
const ZAT_PER_ZEC = BigInt(100_000_000);
const ZERO = BigInt(0);

/** Statuses a person pays from: a change from one of them to active or grace is the You're in moment. */
const PAYING: readonly PassStatus[] = ["awaiting", "seen", "partial"];
/** Statuses that had access: a later expiry after one of them is a renewal. */
const HAD_ACCESS: readonly PassStatus[] = ["active", "grace", "expired"];
/** Renewals that reopen a closing or closed coin, so they play the gate (an active page's coin is already open). */
const REOPENS: readonly PassStatus[] = ["grace", "expired"];

const CARD: Record<PassStatusKey, PassCard> = {
  awaiting: "pay",
  seen: "seen",
  partial: "partial",
  youreIn: "in",
  active: "member",
  grace: "grace",
  expired: "expired",
};

const COIN: Record<PassCard, PassCoin> = {
  pay: "waiting",
  partial: "waiting",
  seen: "seen",
  in: "confirmed",
  member: "confirmed",
  grace: "waiting",
  expired: "still",
};

/** 5000000n → "0.05"; 0n → "0". */
export function zatToZec(zat: bigint): string {
  const sign = zat < ZERO ? "-" : "";
  const abs = zat < ZERO ? -zat : zat;
  const int = (abs / ZAT_PER_ZEC).toString();
  const frac = (abs % ZAT_PER_ZEC).toString().padStart(8, "0").replace(/0+$/, "");
  return sign + (frac ? `${int}.${frac}` : int);
}

/** Exact sum of ZEC strings in zatoshi; a value that isn't a ZEC amount is skipped. */
function sumZat(values: readonly string[]): bigint {
  return values.reduce((sum, v) => sum + (zecToZat(v) ?? ZERO), ZERO);
}

/** Whole tiyn from a DTO tenge string ("2000.00" → 200000n); null when it isn't one. */
function kztToTiyn(kzt: string): bigint | null {
  const m = /^(\d+)(?:\.(\d{1,2}))?$/.exec(kzt.trim());
  return m ? BigInt(m[1]) * BigInt(100) + BigInt((m[2] ?? "").padEnd(2, "0")) : null;
}

/** packages/core/src/passes.ts TOLERANCE_PCT: a payment of 98% of the price opens a period. */
const TOLERANCE_PCT = BigInt(98);
/** Credit under 1 ₸ is the rate rounding between a quote and the day's value, not money paid above the price. */
const CREDIT_MIN_TIYN = BigInt(100);

/**
 * The tenge credit left after the confirmed payments, replaying the server's settle rule (packages/core/src/passes.ts
 * applyReceipt): each payment adds its value; every 98% of the price opens a period and takes the price off, never
 * below 0; a lifetime plan opens once. Null when an amount doesn't parse.
 */
function creditTiyn(pass: PassDTO): bigint | null {
  const price = /^\d+$/.test(pass.plan.price.tiyn) ? BigInt(pass.plan.price.tiyn) : null;
  if (price === null || price <= ZERO) return null;
  const need = (price * TOLERANCE_PCT + BigInt(99)) / BigInt(100);
  const lifetime = pass.lifetime || pass.plan.periodDays === null;
  let credit = ZERO;
  let opened = false;
  for (const p of pass.payments) {
    if (p.confirmations < 1) continue;
    const value = kztToTiyn(p.kzt);
    if (value === null) return null;
    credit += value;
    while (credit >= need && !(lifetime && opened)) {
      credit = credit > price ? credit - price : ZERO;
      opened = true;
    }
  }
  return credit;
}

/** a > b as dates; false when either doesn't parse. */
function later(a: string | null, b: string | null): boolean {
  if (!a || !b) return false;
  const x = Date.parse(a);
  const y = Date.parse(b);
  return Number.isFinite(x) && Number.isFinite(y) && x > y;
}

/** expiresAt + graceDays days, or null for lifetime, before the pass opens, or a date that doesn't parse. */
export function accessUntil(pass: Pick<PassDTO, "expiresAt" | "lifetime" | "plan">): string | null {
  if (pass.lifetime || !pass.expiresAt) return null;
  const end = Date.parse(pass.expiresAt);
  if (!Number.isFinite(end)) return null;
  const grace = Number.isFinite(pass.plan.graceDays) ? Math.max(0, pass.plan.graceDays) : 0;
  return new Date(end + Math.round(grace * DAY_MS)).toISOString();
}

/**
 * The PassDTO's `heldByTelegram` (packages/core/src/dto.ts): a Telegram account holds the pass, and the web's forget
 * answers 401. An API (or a mock) without the field counts as false.
 */
export function heldByTelegram(pass: Pick<PassDTO, "heldByTelegram">): boolean {
  return pass.heldByTelegram === true;
}

/**
 * The words shown for a ForgetReason. The server's 409 texts speak of "your Telegram account", which is true only for
 * a pass an account holds; a pass paid on the web and never opened in the bot gets the web variants: "accessWeb"
 * (Delete my data works here once access ends: expiry clears any Telegram account) and "lifetimeWeb".
 */
export type ForgetLine = ForgetReason | "accessWeb" | "lifetimeWeb";

export function forgetLineOf(reason: ForgetReason | null, held: boolean): ForgetLine | null {
  if (reason === "access" && !held) return "accessWeb";
  if (reason === "lifetime" && !held) return "lifetimeWeb";
  return reason;
}

/**
 * A failed request from the pass page (a period's quote, a simulated payment), as one of the common error lines:
 * "network" (lib/api.ts throws status 0 when nothing answers; fetch itself throws a TypeError), "rateLimited" (429,
 * the shared POST limit: wait a minute) or "generic". Reads `status` and `code` (ApiError's shape) without importing it.
 */
export type RequestError = "network" | "rateLimited" | "generic";

export function requestErrorOf(e: unknown): RequestError {
  const { status, code } = (e ?? {}) as { status?: unknown; code?: unknown };
  if (status === 429 || code === "rate_limited") return "rateLimited";
  if (status === 0 || e instanceof TypeError) return "network";
  return "generic";
}

/** The common.ts key for each RequestError. */
export const REQUEST_ERROR_KEY = {
  network: "error.network",
  rateLimited: "error.rateLimited",
  generic: "error.generic",
} as const satisfies Record<RequestError, string>;

/** §3.2 */
export function derivePass(pass: PassDTO, prev: PassMemory | null, now: number, opts: DeriveOptions = {}): PassView {
  const status = pass.status;
  const open = status === "active" || status === "grace";
  const pending = pass.payments.filter((p) => p.confirmations === 0);
  const pending0 = pending.length > 0;

  // The You're in change: this device last saw a paying status, and its moment hasn't played here.
  const fromPaying = open && prev !== null && PAYING.includes(prev.last) && prev.gate !== 1;
  const sinceIn = opts.justInAt === undefined ? null : now - opts.justInAt;
  const settled = sinceIn !== null && sinceIn >= YOURE_IN_MS;
  const held = open && sinceIn !== null && !settled;

  let key: PassStatusKey;
  // Seen: the server's own "seen", or money at 0 confirmations on any pass that isn't active (awaiting, partial,
  // grace, expired). An active pass with a renewal in flight stays Active; `poll` still watches it.
  if (status === "seen" || (pending0 && status !== "active")) key = "seen";
  else if ((fromPaying && !settled) || held) key = "youreIn";
  else key = status;

  const renewed = status === "active" && prev !== null && HAD_ACCESS.includes(prev.last) && later(pass.expiresAt, prev.exp);
  const playGate =
    (key === "youreIn" && fromPaying) || (renewed && prev !== null && REOPENS.includes(prev.last) && prev.gate !== 1);

  let canForget = false;
  let forgetReason: ForgetReason | null = null;
  if (open) forgetReason = pass.lifetime || pass.plan.periodDays === null ? "lifetime" : "access";
  else if (heldByTelegram(pass)) forgetReason = "telegram";
  else if (pending0 || status === "seen") forgetReason = "confirming";
  else canForget = true; // awaiting, partial and expired with nothing in flight and no Telegram account (D8)

  const paidZat = sumZat(pass.payments.map((p) => p.zec));
  const leftZat = pass.remaining ? zecToZat(pass.remaining.zec) : null;
  const total = leftZat === null ? ZERO : paidZat + leftZat;
  const paidShare = leftZat === null || total === ZERO ? null : Number((paidZat * BigInt(1_000_000)) / total) / 1_000_000;

  const card = CARD[key];
  // §3.13: only when money above the price is really kept (an underpayment plus the rest adds up to the price).
  const credit = status === "active" ? creditTiyn(pass) : null;
  const note: PassNote | null = credit !== null && credit >= CREDIT_MIN_TIYN ? "credit" : null;

  // The end passed on this clock but the DTO still says active (or grace past its access end): read until it moves.
  const until = accessUntil(pass);
  const overdue =
    (status === "active" && !pass.lifetime && pass.expiresAt !== null && Date.parse(pass.expiresAt) <= now) ||
    (status === "grace" && until !== null && Date.parse(until) <= now);

  return {
    key,
    card,
    coin: COIN[card],
    playGate,
    renewed,
    accessUntil: until,
    paidZec: zatToZec(paidZat),
    canForget,
    forgetReason,
    poll: key === "awaiting" || key === "seen" || key === "partial" || pending0 || opts.watching === true || overdue,
    pending0,
    seenPayment: pending0 ? pending[pending.length - 1] : null,
    paidShare,
    note,
  };
}

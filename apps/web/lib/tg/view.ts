// Pure reads of the Mini App DTOs: which word a status shows, which button a screen offers, when to poll.
// No React, no clock unless passed.

import { DEAL_KEY_OF_STATUS, zecToZat, type DealStatusKey, type PassStatusKey } from "@/lib/flow/status";
import type { DealStatus, PassStatus } from "@/lib/dto";
import type { TgDealAction, TgDealDetailDTO, TgPassDetailDTO, TgPassItem, TgPaymentDTO } from "./types";

const ZERO = BigInt(0);
const ZAT = BigInt(100_000_000);
const DAY_MS = 86_400_000;

/**
 * The deal's status word from the viewer's side. Like lib/flow/status.ts dealStatusKey, but the Mini App never
 * gets `payTo`, so a short payment is read from `funded` (0 < funded < price) on both sides.
 */
export function tgDealKey(d: Pick<TgDealDetailDTO, "status" | "payout" | "funded" | "price" | "timeline">): DealStatusKey {
  if (d.payout?.status === "failed") return "payoutDelayed";
  if (d.status !== "awaiting_payment") return DEAL_KEY_OF_STATUS[d.status];
  try {
    const funded = BigInt(d.funded.zat);
    const price = BigInt(d.price.zat);
    if (funded > ZERO && funded < price) return "partial";
  } catch {
    /* malformed amounts: fall through */
  }
  if (d.timeline.some((e) => e.type === "payment_seen")) return "seen";
  return "awaitingPayment";
}

const FINAL_DEAL: ReadonlySet<DealStatus> = new Set(["cancelled", "expired", "released", "refunded"]);

/** §1.3: poll a deal while its status can still change. */
export function dealKeepsPolling(d: Pick<TgDealDetailDTO, "status">): boolean {
  return !FINAL_DEAL.has(d.status);
}

/** The deal reached the end that means money for this viewer: released to the seller, refunded to the buyer. */
export function dealPaidViewer(d: Pick<TgDealDetailDTO, "status" | "role">): boolean {
  return (d.status === "released" && d.role === "seller") || (d.status === "refunded" && d.role === "buyer");
}

const PAYING: ReadonlySet<PassStatus> = new Set(["awaiting", "seen", "partial"]);

/** §1.3: poll a pass while it is waiting for money. */
export function passKeepsPolling(p: Pick<TgPassItem, "status">): boolean {
  return PAYING.has(p.status);
}

export function passIsPaying(status: PassStatus): boolean {
  return PAYING.has(status);
}

/** The pass chip: the server status, or "You're in" for the moment this screen watched. */
export function tgPassKey(status: PassStatus, justIn: boolean): PassStatusKey {
  if (justIn && (status === "active" || status === "grace")) return "youreIn";
  return status;
}

/** A pass that ends within this many days asks for renewal first (MainButton "Renew on the web"). */
export const RENEW_SOON_DAYS = 3;

/**
 * The pass screen's MainButton:
 * - awaiting or partial → "pay";
 * - grace, or active with RENEW_SOON_DAYS or fewer left (not lifetime) → "renew";
 * - active with an invite link (lifetime, or more than RENEW_SOON_DAYS left) → "invite";
 * - active without an invite link: "renew" unless lifetime; seen and the rest → none.
 */
export function passMainAction(
  p: Pick<TgPassDetailDTO, "status" | "lifetime" | "expiresAt" | "channelUrl">,
  now: number,
): "pay" | "renew" | "invite" | null {
  if (p.status === "awaiting" || p.status === "partial") return "pay";
  if (p.status === "grace") return p.lifetime ? (p.channelUrl ? "invite" : null) : "renew";
  if (p.status !== "active") return null;
  const ends = p.expiresAt ? Date.parse(p.expiresAt) : NaN;
  const soon = !p.lifetime && Number.isFinite(ends) && ends - now <= RENEW_SOON_DAYS * DAY_MS;
  if (soon) return "renew";
  if (p.channelUrl) return "invite";
  return p.lifetime ? null : "renew";
}

/** Whole days until `iso` (rounded down), or null when under a day or unreadable. */
export function daysLeft(iso: string | null, now: number): number | null {
  const ms = iso ? Date.parse(iso) - now : NaN;
  if (!Number.isFinite(ms) || ms < DAY_MS) return null;
  return Math.floor(ms / DAY_MS);
}

/** About how long `blocks` take (75 s each, Zcash's target), in whole minutes, at least 1. */
export function blocksToMinutes(blocks: number): number {
  return Math.max(1, Math.ceil((blocks * 75) / 60));
}

/** A ZEC amount rounded half-up to `decimals` (4 by default) for a dense list; the full value goes in a title. */
export function roundZec(zec: string, decimals = 4): string {
  const zat = zecToZat(zec);
  if (zat === null) return zec;
  const step = BigInt(10) ** BigInt(8 - decimals);
  const r = ((zat + step / BigInt(2)) / step) * step;
  const int = r / ZAT;
  const frac = (r % ZAT).toString().padStart(8, "0").slice(0, decimals);
  return `${int}.${frac}`;
}

/** The first action is the primary one (MainButton); `problem` goes to SecondaryButton, `decline` stays in the page. */
export function dealPrimary(actions: readonly TgDealAction[]): TgDealAction | null {
  return actions.find((a) => a.id !== "problem" && a.id !== "decline") ?? null;
}

export function hasAction(actions: readonly TgDealAction[], id: TgDealAction["id"]): boolean {
  return actions.some((a) => a.id === id);
}

/** The sum of the payments, as an exact decimal ZEC string ("0.0038"). */
export function paidZec(payments: readonly Pick<TgPaymentDTO, "zec">[]): string {
  let total = ZERO;
  for (const p of payments) total += zecToZat(p.zec) ?? ZERO;
  const int = total / ZAT;
  const frac = (total % ZAT).toString().padStart(8, "0").replace(/0+$/, "");
  return frac ? `${int}.${frac}` : `${int}`;
}

/** Month names in the nominative (a title, not a date): ICU in some webviews has no Kazakh months ("2026 M12"). */
const MONTHS: Record<"ru" | "kk", readonly string[]> = {
  ru: ["Январь", "Февраль", "Март", "Апрель", "Май", "Июнь", "Июль", "Август", "Сентябрь", "Октябрь", "Ноябрь", "Декабрь"],
  kk: ["Қаңтар", "Ақпан", "Наурыз", "Сәуір", "Мамыр", "Маусым", "Шілде", "Тамыз", "Қыркүйек", "Қазан", "Қараша", "Желтоқсан"],
};

/** "2026-12" → "December 2026", "Декабрь 2026", "Желтоқсан 2026" (Almaty calendar month). */
export function monthTitle(month: string, lang: "en" | "ru" | "kk"): string {
  const m = /^(\d{4})-(\d{2})$/.exec(month);
  const i = m ? Number(m[2]) - 1 : -1;
  if (!m || i < 0 || i > 11) return month;
  if (lang !== "en") return `${MONTHS[lang][i]} ${m[1]}`;
  return new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(Number(m[1]), i, 15)));
}

/** The t.me share sheet for a join link (§1.2; the format is UNVERIFIED on every client). */
export function shareUrl(joinUrl: string, text: string): string {
  return `https://t.me/share/url?url=${encodeURIComponent(joinUrl)}&text=${encodeURIComponent(text)}`;
}

// ---------- the deal's next step (the first line under the title)

export type NextKey =
  | "acceptInBot"
  | "waitOtherAccept"
  | "payBy"
  | "payNow"
  | "payRest"
  | "paymentSeen"
  | "buyerPaysBy"
  | "buyerToPay"
  | "deliverBy"
  | "sellerDelivers"
  | "channelSeller"
  | "channelBuyer"
  | "usernameSeller"
  | "usernameBuyer"
  | "deliveredBuyer"
  | "deliveredBuyerNote"
  | "deliveredSeller"
  | "autoAccept"
  | "disputed"
  | "verifiedBuyer"
  | "verifiedSeller"
  | "releasingBuyer"
  | "releasingSeller"
  | "refundingBuyer"
  | "refundingSeller";

export type NextIcon = "send" | "hourglass" | "globe" | "package" | "check" | "alert" | "shield";

export interface NextPart {
  key: NextKey;
  /** An ISO time for {date}. */
  date?: string;
  /** The seller's delivery note for {note}. */
  note?: string;
}

export interface NextStep {
  /** Sentences shown in order, joined by a space. */
  parts: NextPart[];
  icon: NextIcon;
  /** The step is the viewer's to take now (glass-strong card). */
  strong: boolean;
}

type NextDeal = Pick<TgDealDetailDTO, "status" | "role" | "actions" | "awaitingYourPayment" | "payBy" | "acceptBy" | "terms" | "timeline" | "funded" | "price" | "payout">;

/** The last delivery note the seller left, if any. */
function deliveryNote(d: Pick<TgDealDetailDTO, "timeline">): string | null {
  for (let i = d.timeline.length - 1; i >= 0; i--) {
    const e = d.timeline[i];
    if (e.type === "delivered") return e.note?.trim() || null;
  }
  return null;
}

/**
 * What happens next on a deal, from the viewer's side, for every status that can still change (null once it is
 * final: released, refunded, cancelled, expired). The screen shows it as the first card under the title.
 */
export function nextStep(d: NextDeal): NextStep | null {
  const seller = d.role === "seller";
  const channel = d.terms.kind === "tg_channel";
  const auto = d.acceptBy ? [{ key: "autoAccept" as const, date: d.acceptBy }] : [];
  switch (d.status) {
    case "offered":
      return hasAction(d.actions, "accept")
        ? { parts: [{ key: "acceptInBot" }], icon: "send", strong: true }
        : { parts: [{ key: "waitOtherAccept" }], icon: "hourglass", strong: false };
    case "awaiting_payment": {
      if (seller) return d.payBy ? { parts: [{ key: "buyerPaysBy", date: d.payBy }], icon: "hourglass", strong: false } : { parts: [{ key: "buyerToPay" }], icon: "hourglass", strong: false };
      const key = tgDealKey(d);
      if (d.awaitingYourPayment) {
        if (key === "partial" && d.payBy) return { parts: [{ key: "payRest", date: d.payBy }], icon: "globe", strong: true };
        return d.payBy ? { parts: [{ key: "payBy", date: d.payBy }], icon: "globe", strong: true } : { parts: [{ key: "payNow" }], icon: "globe", strong: true };
      }
      return { parts: [{ key: "paymentSeen" }], icon: "hourglass", strong: false };
    }
    case "funded":
    case "awaiting_transfer":
    case "in_progress":
      if (channel) return { parts: [{ key: seller ? "channelSeller" : "channelBuyer" }], icon: "hourglass", strong: seller };
      if (d.terms.kind === "tg_username") return { parts: [{ key: seller ? "usernameSeller" : "usernameBuyer", date: d.terms.deliverBy }], icon: "hourglass", strong: true };
      return seller
        ? { parts: [{ key: "deliverBy", date: d.terms.deliverBy }], icon: "package", strong: hasAction(d.actions, "delivered") }
        : { parts: [{ key: "sellerDelivers", date: d.terms.deliverBy }], icon: "shield", strong: false };
    case "delivered": {
      if (seller) return { parts: [{ key: "deliveredSeller" }, ...auto], icon: "hourglass", strong: false };
      const note = deliveryNote(d);
      return { parts: [note ? { key: "deliveredBuyerNote", note } : { key: "deliveredBuyer" }, ...auto], icon: "package", strong: true };
    }
    case "disputed":
      return { parts: [{ key: "disputed" }], icon: "alert", strong: false };
    case "verified":
      return { parts: [{ key: seller ? "verifiedSeller" : "verifiedBuyer" }], icon: "check", strong: false };
    case "releasing":
      return { parts: [{ key: seller ? "releasingSeller" : "releasingBuyer" }], icon: "hourglass", strong: false };
    case "refunding":
      return { parts: [{ key: seller ? "refundingSeller" : "refundingBuyer" }], icon: "hourglass", strong: false };
    default:
      return null;
  }
}

// The Kepil deal's timeline rows (.loop/web/flow-spec.md §4.11, R15, R56, P36; job D7). Pure: no React, no clock,
// no words. components/deal/parts/deal-timeline.tsx turns these into Timeline rows and lib/i18n/flow/deal-timeline.ts
// holds the words.
//
//   dealEventRows(deal)  every DTO event, oldest first (`done`), with its note mapped to a sentence key when the
//                        server wrote it, the side's own words otherwise, and the txid and amount it carries
//   dealSteps(deal)      what is happening now (`current`, at most one row) and the steps still to come (`next`)
//
// Future steps by kind (§4.11), after the last done event:
//   service    Accepted → Paid into Kepil → Delivered → Received → Released
//   transfer   Accepted → Paid into Kepil → Handed over → Released          (tg_channel, tg_username)
//   disputed   one row: The operator decides (release or refund)
//   refunding  one row: Refunded
//   final      released, refunded, cancelled, expired: no current row and no future rows
//
// The current row names what the deal waits for right now, from the viewer's side ("Waiting for your payment",
// "The seller is working on it"). It is not one of the future steps, so in a held service deal Delivered, Received
// and Released all stay ghosted (§4.14 check 18). A disputed deal has no current row: its one future row is the
// operator's decision.
//
// Facts read in packages/core/src/deals.ts (read only):
// - An offer closes (cancelled, note "deadline too close to accept") once its deadline is nearer than the shortest
//   pay window plus the hand-over reserve: MIN_PAY_WINDOW_SEC 1800 + HANDOVER_RESERVE_SEC 7200, so 2 h 30 min before
//   deliverBy (dealDeadlines). "Accepted" is due by then, not by deliverBy itself.
// - payBy: the pay window after acceptance. deliverBy: the deadline to deliver or hand over.
// - acceptBy: set when the seller marks a service delivered, ESCROW_ACCEPT_WINDOW_SEC (48 h) later the deal counts as
//   received ("auto_accepted").
// - A payout waits until the deposit has ESCROW_SPEND_CONFS (10; 3 on the demo server) confirmations; once sent it
//   counts as final at 1 confirmation (the payout row turns "confirmed" and the deal "released" or "refunded").
//   `spendableInBlocks` 0 means the deposit has them already: the payout goes out now, so only its 1 confirmation is
//   left and the due text says "final at 1 confirmation" rather than another wait for the deposit.
// - Event notes the server writes: owner_checked "new owner: buyer" / "simulated"; cancelled "deadline passed" /
//   "deadline too close to accept"; expired "too small to send"; disputed: the bot's hand-over notes and the two
//   refund checks. A "delivered" note is the seller's own words and is never mapped.

import type { DealDTO, DealEventType, DealKind, DealStatus } from "@/lib/dto";
import { dealStatusKey, zecToZat } from "./status";

/** The offer closes this long before deliverBy (MIN_PAY_WINDOW_SEC + HANDOVER_RESERVE_SEC in packages/core/src/deals.ts). */
export const OFFER_CLOSE_LEAD_MS = (1800 + 7200) * 1000;

/** The 15 event types the server writes into a deal's timeline (lib/dto.ts DealEventType). */
export const DEAL_EVENT_TYPES: readonly DealEventType[] = [
  "offered",
  "accepted",
  "payment_seen",
  "funded",
  "owner_checked",
  "delivered",
  "buyer_accepted",
  "auto_accepted",
  "disputed",
  "release_sent",
  "released",
  "refund_sent",
  "refunded",
  "expired",
  "cancelled",
];
const EVENT_SET = new Set<string>(DEAL_EVENT_TYPES);

export const FINAL_DEAL_STATUSES: readonly DealStatus[] = ["released", "refunded", "cancelled", "expired"];

// ---------- event rows

/** Sentence keys for the notes the server writes (lib/i18n/flow/deal-timeline.ts `notes.*`). */
export type DealNoteKey =
  | "ownerBuyer"
  | "simulated"
  | "deadlinePassed"
  | "tooClose"
  | "tooSmall"
  | "usernameChanged"
  | "botRemoved"
  | "sellerAdmin"
  | "adminList"
  | "ownership"
  | "otherAdmins"
  | "ownerUnreadable"
  | "notWithSeller"
  | "usernameBuyer"
  | "usernameUnclear"
  | "usernameUnreadable"
  | "usernameNotWithSeller";

/** The server's notes, word for word, per event type. Anything else is shown as written. */
export const DEAL_NOTES: Readonly<Partial<Record<DealEventType, Readonly<Record<string, DealNoteKey>>>>> = {
  owner_checked: { "new owner: buyer": "ownerBuyer", "the buyer holds the username": "usernameBuyer", simulated: "simulated" },
  cancelled: { "deadline passed": "deadlinePassed", "deadline too close to accept": "tooClose" },
  expired: { "too small to send": "tooSmall" },
  disputed: {
    "username changed": "usernameChanged",
    "bot removed": "botRemoved",
    "seller still an admin at the deadline": "sellerAdmin",
    "admin list unavailable at the deadline": "adminList",
    "ownership unclear at the deadline": "ownership",
    "other admins remain at the deadline": "otherAdmins",
    "channel owner unreadable before the refund": "ownerUnreadable",
    "channel not with the seller before the refund": "notWithSeller",
    "username holder unclear at the deadline": "usernameUnclear",
    "username holder unreadable before the refund": "usernameUnreadable",
    "username not with the seller before the refund": "usernameNotWithSeller",
  },
};

export type DealEventNote = { kind: "known"; key: DealNoteKey } | { kind: "text"; text: string };

export interface DealEventRow {
  /** Stable across polls: type and time. */
  id: string;
  type: DealEventType;
  at: string;
  note: DealEventNote | null;
  /** A Kepil payout or refund transaction (release_sent, released, refund_sent, refunded). */
  txid: string | null;
  /** The coin amount that moved at this event, raw API string: funded (what Kepil holds), a payout or refund sent. */
  amount: string | null;
}

/** A note as a sentence key when the server wrote it, as text otherwise; null when absent or blank. */
export function dealEventNote(type: DealEventType, note: string | null | undefined): DealEventNote | null {
  if (typeof note !== "string" || !note.trim()) return null;
  const key = DEAL_NOTES[type]?.[note.trim().toLowerCase()];
  return key ? { kind: "known", key } : { kind: "text", text: note.trim() };
}

/** The amount when it is a coin amount above 0, else null. */
function nonZero(zec: string | null | undefined): string | null {
  if (typeof zec !== "string") return null;
  const zat = zecToZat(zec);
  return zat !== null && zat > BigInt(0) ? zec.trim() : null;
}

/** Every event of the DTO (oldest first, as the server lists them), with what each row shows. Unknown types are skipped. */
export function dealEventRows(deal: Pick<DealDTO, "timeline" | "funded" | "payout">): DealEventRow[] {
  return deal.timeline
    .filter((e) => EVENT_SET.has(e.type) && typeof e.at === "string")
    .map((e) => {
      let amount: string | null = null;
      if (e.type === "funded") amount = nonZero(deal.funded?.zec);
      else if (e.type === "release_sent" && deal.payout?.kind === "release") amount = nonZero(deal.payout.zec);
      else if (e.type === "refund_sent" && deal.payout?.kind === "refund") amount = nonZero(deal.payout.zec);
      return {
        id: `event:${e.type}:${e.at}`,
        type: e.type,
        at: e.at,
        // The seller's delivery note is their own words: never read as a server note.
        note: e.type === "delivered" ? (e.note && e.note.trim() ? { kind: "text", text: e.note.trim() } : null) : dealEventNote(e.type, e.note),
        txid: typeof e.txid === "string" && e.txid.trim() ? e.txid.trim() : null,
        amount,
      };
    });
}

// ---------- the current step and the future steps

export type DealStepKey = "accepted" | "paid" | "delivered" | "received" | "handedOver" | "released" | "refunded" | "operator";

/** The due text of a future step (the words are in the dictionary, `due.*`). */
export type DealDue =
  | { kind: "by"; at: string }
  | { kind: "auto48" }
  | { kind: "autoOn"; at: string }
  | { kind: "confs" }
  | { kind: "final1" }
  | { kind: "choice" };

export interface DealFutureStep {
  key: DealStepKey;
  due: DealDue | null;
}

/**
 * What the deal waits for now, from the viewer's side (dictionary `now.*`). "you" is the viewer; "buyer" and
 * "seller" name the other side.
 */
export type DealNowKey =
  | "accept.you"
  | "accept.buyer"
  | "accept.seller"
  | "pay.you"
  | "pay.buyer"
  | "rest"
  | "confirm.one"
  | "confirm.three"
  | "work.you"
  | "work.seller"
  | "handover.you"
  | "handover.seller"
  | "username.you"
  | "username.seller"
  | "answer.you"
  | "answer.buyer"
  | "prepare.release"
  | "prepare.refund"
  | "onWay.release"
  | "onWay.refund"
  | "retry.release"
  | "retry.refund";

export interface DealNow {
  key: DealNowKey;
  /** A line under the label: the bot's check every 10 seconds during a channel hand-over. */
  sub: "botChecks" | null;
}

export interface DealSteps {
  current: DealNow | null;
  next: DealFutureStep[];
}

const SERVICE_STEPS: readonly DealStepKey[] = ["accepted", "paid", "delivered", "received", "released"];
const TRANSFER_STEPS: readonly DealStepKey[] = ["accepted", "paid", "handedOver", "released"];

export const futureStepsOfKind = (kind: DealKind): readonly DealStepKey[] => (kind === "service" ? SERVICE_STEPS : TRANSFER_STEPS);

export type DealStepsInput = Pick<DealDTO, "role" | "status" | "terms" | "timeline" | "payTo" | "price" | "funded" | "payout" | "payBy" | "acceptBy" | "myAddress"> &
  Partial<Pick<DealDTO, "spendableInBlocks">>;

/** The time an offer stops being acceptable: deliverBy minus OFFER_CLOSE_LEAD_MS (ISO), or null for a bad date. */
export function offerClosesAt(deliverBy: string): string | null {
  const t = Date.parse(deliverBy);
  return Number.isFinite(t) ? new Date(t - OFFER_CLOSE_LEAD_MS).toISOString() : null;
}

/** The kind's steps from `from` on, each with its due text. */
function stepsFrom(deal: DealStepsInput, from: DealStepKey): DealFutureStep[] {
  const all = futureStepsOfKind(deal.terms.kind);
  const i = all.indexOf(from);
  return (i < 0 ? [] : all.slice(i)).map((key) => ({ key, due: dueOf(deal, key) }));
}

/** A payout or refund is out (sent or confirmed, or its "_sent" event is in): what remains is 1 confirmation. */
function payoutOut(deal: DealStepsInput, kind: "release" | "refund"): boolean {
  if (deal.payout?.kind === kind && (deal.payout.status === "sent" || deal.payout.status === "confirmed")) return true;
  const sent: DealEventType = kind === "release" ? "release_sent" : "refund_sent";
  return deal.timeline.some((e) => e.type === sent);
}

/** The payout's due text: final at 1 confirmation once it is out or the deposit is already deep enough to spend. */
function payoutDue(deal: DealStepsInput, kind: "release" | "refund"): DealDue {
  return payoutOut(deal, kind) || deal.spendableInBlocks === 0 ? { kind: "final1" } : { kind: "confs" };
}

function dueOf(deal: DealStepsInput, key: DealStepKey): DealDue | null {
  switch (key) {
    case "accepted": {
      const at = offerClosesAt(deal.terms.deliverBy);
      return at ? { kind: "by", at } : null;
    }
    case "paid":
      return deal.payBy ? { kind: "by", at: deal.payBy } : null;
    case "delivered":
    case "handedOver":
      return deal.terms.deliverBy ? { kind: "by", at: deal.terms.deliverBy } : null;
    case "received":
      return deal.status === "delivered" && deal.acceptBy ? { kind: "autoOn", at: deal.acceptBy } : { kind: "auto48" };
    case "released":
      return payoutDue(deal, "release");
    case "refunded":
      return payoutDue(deal, "refund");
    case "operator":
      return { kind: "choice" };
  }
}

const now = (key: DealNowKey, sub: DealNow["sub"] = null): DealNow => ({ key, sub });

/** §4.11: the current step and the future steps of this deal, from the viewer's side. */
export function dealSteps(deal: DealStepsInput): DealSteps {
  const { status, role } = deal;
  const buyer = role === "buyer";
  const transfer = deal.terms.kind !== "service";

  if (FINAL_DEAL_STATUSES.includes(status)) return { current: null, next: [] };

  // A failed payout or refund, in any status: the operator retries it.
  if (deal.payout?.status === "failed") {
    const refund = deal.payout.kind === "refund";
    return {
      current: now(refund ? "retry.refund" : "retry.release"),
      next: [{ key: refund ? "refunded" : "released", due: null }],
    };
  }

  switch (status) {
    case "offered": {
      const current = deal.myAddress ? now(buyer ? "accept.seller" : "accept.buyer") : now("accept.you");
      return { current, next: stepsFrom(deal, "accepted") };
    }
    case "awaiting_payment": {
      const key = dealStatusKey(deal);
      const current =
        key === "partial"
          ? now("rest")
          : key === "seen"
            ? now(transfer ? "confirm.three" : "confirm.one")
            : now(buyer ? "pay.you" : "pay.buyer");
      return { current, next: stepsFrom(deal, "paid") };
    }
    case "funded":
    case "in_progress":
    case "awaiting_transfer": {
      if (!transfer) return { current: now(buyer ? "work.seller" : "work.you"), next: stepsFrom(deal, "delivered") };
      const username = deal.terms.kind === "tg_username";
      const current = username
        ? now(buyer ? "username.seller" : "username.you")
        : now(buyer ? "handover.seller" : "handover.you", "botChecks");
      return { current, next: stepsFrom(deal, "handedOver") };
    }
    case "delivered":
      return { current: now(buyer ? "answer.you" : "answer.buyer"), next: stepsFrom(deal, transfer ? "released" : "received") };
    case "verified":
    case "releasing":
      return { current: now(payoutOut(deal, "release") ? "onWay.release" : "prepare.release"), next: stepsFrom(deal, "released") };
    case "refunding":
      return {
        current: now(payoutOut(deal, "refund") ? "onWay.refund" : "prepare.refund"),
        next: [{ key: "refunded", due: dueOf(deal, "refunded") }],
      };
    case "disputed":
      return { current: null, next: [{ key: "operator", due: dueOf(deal, "operator") }] };
    default:
      return { current: null, next: [] };
  }
}

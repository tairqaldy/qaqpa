// The Kepil deal page's view model (.loop/web/flow-spec.md §4.2, §4.1, D11, D15). Pure: no React, no storage, no
// clock of its own. The page (components/deal/deal-page.tsx) fetches the DealDTO, reads the device memory and calls
//
//   deriveDeal(deal, prev, now)
//
// `prev` is the memory read on mount (lib/flow/deal-memory.ts). While the page stays open it passes the memory as it
// was before the latest write, which covers both a change watched live and the reload after the wallet hand-off.
//
// Truths this file keeps (read in packages/core/src/deals.ts, buildDTO and settleDeals):
// - `payTo.uri` asks for what is still to pay, counted from money on chain at 0+ confirmations; `payTo` turns null
//   once that is 0 and is always null for the seller. So a buyer with no `payTo` in awaiting_payment has paid in full.
// - `funded` counts only money at `fundingConfs`: 1 for a service, 3 for channel and username sales (D15). The DTO
//   doesn't carry the number, so it is derived from the kind here.
// - A `payment_seen` event is written as soon as any deposit shows up, so `0 < funded < price` always comes with one.
// - Kepil actions happen in the bot (D11, `checkActor`): the page only names the bot button (`botStep`). Web action
//   controls exist only when the server runs in demo mode (`demoActions`).

import type { DealDTO, DealEventDTO, DealEventType, DealStatus } from "@/lib/dto";
import type { DealMemory } from "./deal-memory";
import { zatToZec } from "./pass-view";
import { dealStatusKey, uriAmount, zecToZat, type DealStatusKey } from "./status";

export type DealCard =
  | "offeredMine" | "offeredTheirs" | "pay" | "seen" | "partial" | "waitBuyer" | "seenSeller" | "held" | "handover"
  | "delivered" | "problem" | "received" | "payout" | "payoutFailed" | "released" | "refunded" | "cancelled" | "expired";

/** §4.4a: the bot button this side should press, or the wait for the other side. */
export type BotStepKind = "waitOther" | "accept" | "deliver" | "verdict";

/**
 * §4.15: web controls, only when `deal.demo`. Labels match the bot's buttons. The two `simulate*` steps stand in for
 * what no bot button does (README "Judge quick start"): the buyer's wallet paying into Kepil, and a channel's
 * ownership moving to the buyer. The demo server does them with its in-memory wallet and a flag.
 */
export type DemoAction = "accept" | "decline" | "delivered" | "confirm" | "dispute" | "simulatePayment" | "simulateTransfer";

/** The vault scene's states (lib/coin/scene-meta.js `vault.states`). */
export type VaultState = "buyer" | "held" | "released" | "refunded";

export interface DealVault {
  state: VaultState;
  /** Nothing was ever held, or nothing will be: offered, cancelled, expired. The still is drawn faded. */
  ghost: boolean;
  /**
   * The vault changed since this device last looked (a live change or a stored `last`): play it once on the canvas.
   * True only on the derivation where the change is first seen; the screen keeps the canvas for the visit (§4.6).
   */
  live: boolean;
  /** Additive: the state the vault plays from when `live` (what `prev` maps to); null otherwise. */
  from: VaultState | null;
}

export interface DealView {
  /** §1.1.2 status key (the chip and the head). */
  key: DealStatusKey;
  card: DealCard;
  /** A channel or username sale (kind tg_channel or tg_username). */
  transfer: boolean;
  /** D15: confirmations before Kepil counts a deposit: service 1, channel and username sales 3. */
  fundingConfs: 1 | 3;
  vault: DealVault;
  /** payTo.uri, the ZIP-321 link for the wallet (buyer, while something is left to pay). */
  payUri: string | null;
  /** The `amount` in payTo.uri: what is still to pay, raw API string (dot decimal). */
  payZec: string | null;
  /** price − payZec, exact in zatoshi, when payZec is below the price (partly paid). */
  paidZec: string | null;
  /** spendConfs − spendableInBlocks (spendConfsOf: 10, or 3 on the demo server), while Kepil holds the deposit and the server gives the count. */
  confs: number | null;
  /** Note of the latest "delivered" event. */
  deliveredNote: string | null;
  /** Note of the latest "disputed" event. */
  problemNote: string | null;
  botStep: BotStepKind | null;
  /** [] unless deal.demo. */
  demoActions: DemoAction[];
  // ---- additive helpers for the cards and the data shell (not in the §4.2 type; derived from the same DTO)
  /** §4.1 poll interval in ms for this status; null for final states (released, refunded). */
  pollMs: number | null;
  /** §4.5: awaiting payment and the pay-by time is under 10 minutes away (or has passed): the clock reads attention. */
  payBySoon: boolean;
  /** §4.7: delivered and the auto-release time is under 2 hours away (or has passed): the clock line turns text-1. */
  acceptBySoon: boolean;
  /** W32: a refund's network fee, funded − payout.zec, exact; null unless a refund and above 0. */
  networkFeeZec: string | null;
}

/** Deposit confirmations before Kepil can pay out (docs/how-it-works.md: a deal pays out after 10 confirmations). */
export const SPEND_CONFS = 10;
/**
 * The demo server with its in-memory wallet waits 3 instead (apps/server/src/demo.ts tuneDemo: min(ESCROW_SPEND_CONFS,
 * 3)), so a deal releases in about 15 s on camera. Demo mode never runs with a real wallet (its simulate routes need
 * the in-memory one), so `deal.demo` tells the two apart.
 */
export const DEMO_SPEND_CONFS = 3;

/** The deposit confirmations this deal's payout waits for: 3 on the demo server, 10 otherwise. The DTO doesn't carry it. */
export const spendConfsOf = (deal: { demo?: boolean }): number => (deal.demo === true ? DEMO_SPEND_CONFS : SPEND_CONFS);
/** §4.5: "Pay by" turns attention under 10 minutes. */
export const PAY_BY_SOON_MS = 10 * 60_000;
/** §4.7: the auto-release clock turns text-1 under 2 hours. */
export const ACCEPT_BY_SOON_MS = 2 * 60 * 60_000;

const ZERO = BigInt(0);

/** §4.2 vault.state by status. */
export const VAULT_OF_STATUS: Record<DealStatus, VaultState> = {
  offered: "buyer",
  awaiting_payment: "buyer",
  cancelled: "buyer",
  expired: "buyer",
  funded: "held",
  awaiting_transfer: "held",
  in_progress: "held",
  delivered: "held",
  disputed: "held",
  verified: "held",
  releasing: "held",
  refunding: "held",
  released: "released",
  refunded: "refunded",
};

/** The vault only moves forward: into the vault, then out to one side. A step back is never played. */
const VAULT_RANK: Record<VaultState, number> = { buyer: 0, held: 1, released: 2, refunded: 2 };

/**
 * §4.1 poll groups: money moving 3 s; the other side or the bot acts 10 s; a late payment may still move an ended
 * deal 60 s; final none. `funded` is not in the spec's table: the server moves it on in the same step (to in_progress
 * or awaiting_transfer), so it polls with the money-moving group.
 */
export const DEAL_POLL_MS: Record<DealStatus, number | null> = {
  awaiting_payment: 3_000,
  funded: 3_000,
  verified: 3_000,
  releasing: 3_000,
  refunding: 3_000,
  offered: 10_000,
  awaiting_transfer: 10_000,
  in_progress: 10_000,
  delivered: 10_000,
  disputed: 10_000,
  expired: 60_000,
  cancelled: 60_000,
  released: null,
  refunded: null,
};

/**
 * After a simulated demo step that leaves the status as it was, the demo server's jobs take it on a few seconds later
 * (Simulate payment: the wallet counts the payment). The data shell then reads this often while the status is still
 * the one the step left it in, so the page follows at once instead of on the 10 s poll. Simulate ownership transfer
 * moves the deal to verified on the call itself, so it needs no rush (and DemoActions' `demo.waiting.transfer` line
 * shows only on a server whose jobs still take that step later).
 */
export const DEMO_RUSH_MS = 1_500;
/** …and for at most this long: a step that never lands falls back to the status's own poll group. */
export const DEMO_RUSH_FOR_MS = 30_000;

/** The fast read after a simulated step (deal-page.tsx): set when the step answered with the status unchanged. */
export interface DemoRush {
  status: DealStatus;
  until: number;
}

/** Read every DEMO_RUSH_MS: the deal still has the status the simulated step left it in, and the rush hasn't run out. */
export function isRushing(rush: DemoRush | null, status: DealStatus | null | undefined, now: number): boolean {
  return rush !== null && status === rush.status && now < rush.until;
}

const FINAL_CARD: Partial<Record<DealStatus, DealCard>> = {
  funded: "held",
  in_progress: "held",
  awaiting_transfer: "handover",
  delivered: "delivered",
  disputed: "problem",
  verified: "received",
  releasing: "payout",
  refunding: "payout",
  released: "released",
  refunded: "refunded",
  cancelled: "cancelled",
  expired: "expired",
};

export const vaultStateOf = (status: DealStatus): VaultState => VAULT_OF_STATUS[status];

/** A channel or username sale: the seller hands an asset over in Telegram. */
export const isTransfer = (deal: Pick<DealDTO, "terms">): boolean => deal.terms.kind !== "service";

/** D15: service 1, channel and username sales 3 (`fundingConfs` in packages/core/src/deals.ts). */
export const fundingConfsOf = (deal: Pick<DealDTO, "terms">): 1 | 3 => (deal.terms.kind === "service" ? 1 : 3);

/** The latest event of this type, or null. */
function latest(timeline: readonly DealEventDTO[], type: DealEventType): DealEventDTO | null {
  for (let i = timeline.length - 1; i >= 0; i--) if (timeline[i].type === type) return timeline[i];
  return null;
}

/** An event note as text, or null when absent or blank. */
const noteOf = (e: DealEventDTO | null): string | null => (e?.note && e.note.trim() ? e.note : null);

/** ms until an ISO time from `now`; null when absent or not a date. */
function msUntil(at: string | null, now: number): number | null {
  if (!at) return null;
  const t = Date.parse(at);
  return Number.isFinite(t) && Number.isFinite(now) ? t - now : null;
}

/** "0.0495" → 4950000n; null for anything that isn't an amount. */
function zat(zec: string | null | undefined): bigint | null {
  return typeof zec === "string" ? zecToZat(zec) : null;
}

/** The zatoshi string of a ZecAmount, read safely. */
function zatOf(amount: { zat: string; zec: string }): bigint | null {
  if (/^\d+$/.test(amount.zat)) return BigInt(amount.zat);
  return zat(amount.zec);
}

/** §4.2 */
export function deriveDeal(deal: DealDTO, prev: Pick<DealMemory, "last"> | null, now: number): DealView {
  const { status, role } = deal;
  const transfer = isTransfer(deal);
  const seenEvent = deal.timeline.some((e) => e.type === "payment_seen");

  // What is still to pay, from the pay link (0+ confirmations), compared in zatoshi.
  const rawPay = deal.payTo ? uriAmount(deal.payTo.uri) : null;
  const payZat = zat(rawPay);
  const payZec = payZat === null ? null : rawPay;
  const priceZat = zatOf(deal.price);
  const short = payZat !== null && priceZat !== null && payZat < priceZat;
  const paidZec = short ? zatToZec(priceZat! - payZat!) : null;

  const key = dealStatusKey(deal);

  // ---- card (§4.2). A failed payout wins in any status.
  let card: DealCard;
  if (deal.payout?.status === "failed") card = "payoutFailed";
  else if (status === "offered") card = deal.myAddress ? "offeredMine" : "offeredTheirs";
  else if (status === "awaiting_payment") {
    if (role === "buyer") card = short ? "partial" : seenEvent || deal.payTo === null ? "seen" : "pay";
    // Money arrived short: the waiting card carries "Kepil has {funded} of {price} so far" (§4.5). It always comes
    // with a payment_seen event, so this check goes first or the line could never show.
    else if (key === "partial") card = "waitBuyer";
    else card = seenEvent ? "seenSeller" : "waitBuyer";
  } else card = FINAL_CARD[status] ?? "held";

  // ---- the bot step (§4.4a). A channel sale's seller follows the hand-over list instead (§4.6).
  let botStep: BotStepKind | null = null;
  if (card === "offeredMine") botStep = "waitOther";
  else if (card === "offeredTheirs") botStep = "accept";
  else if (status === "in_progress" && role === "seller" && deal.terms.kind === "service") botStep = "deliver";
  else if (status === "delivered" && role === "buyer") botStep = "verdict";

  // ---- demo controls (§4.15): only when the server says demo.
  let demoActions: DemoAction[] = [];
  if (deal.demo === true) {
    if (card === "offeredTheirs") demoActions = ["accept", "decline"];
    else if (card === "offeredMine") demoActions = ["decline"];
    else if (status === "in_progress" && role === "seller") demoActions = ["delivered"];
    else if (status === "delivered" && role === "buyer") demoActions = ["confirm", "dispute"];
    // Either side's page can stand in for the wallet or the hand-over (the server takes either token). Not once the
    // whole price is on the network: the server answers "Already paid".
    else if (status === "awaiting_payment" && (card === "pay" || card === "partial" || card === "waitBuyer")) demoActions = ["simulatePayment"];
    else if (status === "awaiting_transfer") demoActions = ["simulateTransfer"];
  }

  // ---- the vault (§4.2, §4.6, §4.10)
  const state = VAULT_OF_STATUS[status];
  const prevState = prev && Object.prototype.hasOwnProperty.call(VAULT_OF_STATUS, prev.last) ? VAULT_OF_STATUS[prev.last] : null;
  const live = prevState !== null && VAULT_RANK[state] > VAULT_RANK[prevState];
  const vault: DealVault = {
    state,
    ghost: status === "offered" || status === "cancelled" || status === "expired",
    live,
    from: live ? prevState : null,
  };

  // ---- deposit confirmations, only while Kepil holds it (the server sends the count only then).
  const n = deal.spendableInBlocks;
  const need = spendConfsOf(deal);
  const confs = state === "held" && typeof n === "number" && Number.isFinite(n) ? Math.min(need, Math.max(0, need - n)) : null;

  // ---- clocks
  const payLeft = status === "awaiting_payment" ? msUntil(deal.payBy, now) : null;
  const acceptLeft = status === "delivered" ? msUntil(deal.acceptBy, now) : null;

  // ---- a refund's network fee (W32)
  let networkFeeZec: string | null = null;
  if (deal.payout?.kind === "refund") {
    const funded = zatOf(deal.funded);
    const back = zat(deal.payout.zec);
    if (funded !== null && back !== null && funded - back > ZERO) networkFeeZec = zatToZec(funded - back);
  }

  return {
    key,
    card,
    transfer,
    fundingConfs: fundingConfsOf(deal),
    vault,
    payUri: deal.payTo?.uri ?? null,
    payZec,
    paidZec,
    confs,
    deliveredNote: noteOf(latest(deal.timeline, "delivered")),
    problemNote: noteOf(latest(deal.timeline, "disputed")),
    botStep,
    demoActions,
    pollMs: DEAL_POLL_MS[status] ?? null,
    payBySoon: payLeft !== null && payLeft < PAY_BY_SOON_MS,
    acceptBySoon: acceptLeft !== null && acceptLeft < ACCEPT_BY_SOON_MS,
    networkFeeZec,
  };
}

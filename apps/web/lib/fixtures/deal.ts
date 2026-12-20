// Kepil deal page fixtures (.loop/web/flow-spec.md §4.14, §1.6, D9, D15; job D9). Plain data and pure helpers: no
// React, no storage, no network. The preview route app/(public)/styleguide/flow/deal/[fixture]/page.tsx renders
// DealScreen from these.
//
// Each fixture starts from the mocks/deal-*.json file its row of §4.14 names (never edited) and overrides what the
// row asks for. Where a mock says something the server never sends, the fixture follows the server
// (packages/core/src/deals.ts, read only), because a preview has to read like a real deal:
//   - three deals, told the same way on every fixture: Kepil #7, a channel sale (0.05 TAZ, the four hand-over steps,
//     3 confirmations to count as paid), Kepil #9, a service (0.03 TAZ, delivered and confirmed by the buyer,
//     1 confirmation), and Kepil #1, the team's live testnet service deal (README "What works now", docs/verify.md):
//     0.02 TAZ in, a 0.0002 fee, 0.0198 TAZ to the seller, its funding and payout transactions, 19 Dec. Only #1's
//     description and exact times are made up; the release fixtures (received, releasing-sent, released-*) show it,
//     so no sample puts invented amounts next to a real transaction ID. A row whose state only a service has (seen-buyer: "1 confirmation", check 7; delivered and
//     in_progress with "Delivered" in the bot) is #9 seen from that side; the mock it names is a channel sale.
//   - full-length testnet Unified Addresses (the mocks carry short placeholders), so AddressField wraps as live;
//     each side has its own address and the deal its own deposit address; payTo.uri is a ZIP-321 link with the
//     amount still to pay and the memo "Kepil {id}", as buildDTO writes it.
//   - events carry only what the server writes: `funded` has no note; a buyer's `disputed` has no note (the text
//     stays in dispute_json); a channel sale that misses its deadline goes to `disputed` with the bot's note and
//     the operator refunds it (the mock's "expired" after funding is not a server path).
//   - a refund is what arrived minus ESCROW_NETWORK_FEE_ZAT (10 000 zat): 0.0499 of 0.05.
//   - spendableInBlocks is set only where buildDTO sends it (Kepil holds the deposit and no payout is sent).
//   - the release fixtures are live Kepil deal №1 (README, docs/verify.md), as §4.14 asks, so their explorer links
//     open real testnet transactions; the route says so in its "Sample" line. The funding transaction sits on the
//     "Held by Kepil" row (the live server's `funded` event carries no txid; the sample adds the real one so a reader
//     can check it). Refunds carry no txid: no refund has run live, and an invented txid would open a missing page.
// Times sit on a frozen clock per fixture (`now`), 19 to 22 Dec 2026 in UTC (Almaty is UTC+5).

import type { DealDTO, DealEventDTO, DealEventType, DealRole, DealStatus } from "@/lib/dto";
import type { Lang } from "@/lib/i18n/core";
import dealBuyerAwaiting from "@/mocks/deal-buyer-awaiting-payment.json";
import dealBuyerDelivered from "@/mocks/deal-buyer-delivered.json";
import dealBuyerDisputed from "@/mocks/deal-buyer-disputed.json";
import dealBuyerRefunded from "@/mocks/deal-buyer-refunded.json";
import dealSellerAwaitingTransfer from "@/mocks/deal-seller-awaiting-transfer.json";
import dealSellerFunded from "@/mocks/deal-seller-funded.json";
import dealSellerReleased from "@/mocks/deal-seller-released.json";

/** The chain tip the WatchLine shows (fixtures never call /api/health). */
export const DEAL_FIXTURE_HEIGHT = 4_762_994;
/** Live Kepil deal №1's payout (README "What works now", docs/verify.md): 0.0198 TAZ to the seller on 19 Dec. */
export const LIVE_PAYOUT_TXID = "e06a17d994250c6aed7d88694ef6a1628a8dd0cba65078877002fa1bb0481483";
/** What that payout paid, as docs/verify.md states it (for the route's "Sample" line). */
export const LIVE_PAYOUT_ZEC = "0.0198";
/** Live Kepil deal №1's funding: 0.02 TAZ into Kepil on 19 Dec (README "What works now", docs/verify.md). */
export const LIVE_FUNDING_TXID = "60c1e1c2c226057c02635c5e43636c84f2346cb2e0205b3de652f4a3952a3ae3";

/** The deal's own deposit address (the escrow wallet makes one per deal). Sample strings, not real addresses. */
export const SAMPLE_DEAL_ADDRESS =
  "utest1nx9svdfu7fpxz0vf89ar7hwd9mzj9a8m5y6kj03u9cq6yv9up87jz08ezdapetd7h925qwjf68xxndtlh8qk3smdekdheuaqrdzchgx6ffsnhuw6dvgtz0fnrcuexfw0lhkf3tc";
/** The buyer's refund address, given in the bot. */
export const SAMPLE_BUYER_ADDRESS =
  "utest1c4qvu7qu2p73mkr7553uugnv74gpe593598mz8wxuy2pkycseactawks5rjlnsdn7tx6z3578ycq4p34sm7myv829zh76pv6ghh38qlrs7c3u08efql77zdk438y9anzxa8w34j";
/** The seller's payout address, given in the bot. */
export const SAMPLE_SELLER_ADDRESS =
  "utest17qeqfkuasuk6fx4qxprdvvqwupqryckfq6a5k52758y2mgtavmljl4luuuunktvs6j87ylw24hd6kmtq6ydr337mj8cgnvxprpcqcr8xfqyr2uc94vtet8js6tvj7x5276cvtp8";

/** Kept back from a refund for the network fee (packages/core/src/config.ts ESCROW_NETWORK_FEE_ZAT). */
const REFUND_FEE_ZAT = BigInt(10_000);
const ZAT_PER_ZEC = BigInt(100_000_000);
const ZERO = { zat: "0", zec: "0" } as const;

// ---------- the names (§4.14, in table order; lib/flow/preview.ts PREVIEW_CATALOG lists the same)

export const DEAL_FIXTURE_NAMES = [
  "bot-step-offered-creator",
  "bot-step-offered-other",
  "pay-buyer",
  "seen-buyer",
  "seen-buyer-channel",
  "partial-buyer",
  "wait-seller",
  "seen-seller-channel",
  "held-buyer-service",
  "bot-step-deliver",
  "handover-seller",
  "handover-buyer",
  "bot-step-verdict",
  "delivered-buyer-last-hours",
  "delivered-seller",
  "disputed-buyer",
  "disputed-seller",
  "disputed-channel-bot",
  "received",
  "releasing-sent",
  "payout-failed",
  "refunding-buyer",
  "released-seller",
  "released-buyer",
  "refunded-buyer",
  "cancelled",
  "expired",
  "demo-offered-other",
  "demo-verdict",
  "held-return",
] as const;

export type DealFixtureName = (typeof DEAL_FIXTURE_NAMES)[number];

export function isDealFixtureName(name: string): name is DealFixtureName {
  return (DEAL_FIXTURE_NAMES as readonly string[]).includes(name);
}

export interface DealFixture {
  name: DealFixtureName;
  /** What the fixture shows, for people reading this file (the index has its own words in preview.ts). */
  shows: string;
  deal: DealDTO;
  /** The fixture's frozen clock (ISO, UTC). ?now replaces it. */
  now: string;
  /** The WatchLine's block height. */
  height: number;
  /**
   * Read and write this device's memory (localStorage) the way the data shell does (§4.1): the reload after the
   * wallet hand-off (held-return). ?stored seeds it first; without ?stored the screen shows what the device
   * remembers (the still, once the vault has played on an earlier load).
   */
  device?: true;
}

// ---------- building blocks

const as = (mock: unknown) => structuredClone(mock) as DealDTO;
const ev = (type: DealEventType, at: string, extra: Omit<DealEventDTO, "at" | "type"> = {}): DealEventDTO => ({ at, type, ...extra });

/** "Kepil 7" as base64url without padding, the way the ZIP-321 memo parameter carries it. */
function memoParam(text: string): string {
  return btoa(text).replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
}

/** buildDTO's payTo: the deal's address, the amount still to pay and the memo "Kepil {id}". */
export function payToFor(id: number, zec: string): NonNullable<DealDTO["payTo"]> {
  const memo = `Kepil ${id}`;
  return { address: SAMPLE_DEAL_ADDRESS, memo, uri: `zcash:${SAMPLE_DEAL_ADDRESS}?amount=${zec}&memo=${memoParam(memo)}` };
}

function zecToZatExact(zec: string): bigint {
  const [int, frac = ""] = zec.split(".");
  return BigInt(int) * ZAT_PER_ZEC + BigInt((frac + "00000000").slice(0, 8));
}

function zatToZecString(zat: bigint): string {
  const int = (zat / ZAT_PER_ZEC).toString();
  const frac = (zat % ZAT_PER_ZEC).toString().padStart(8, "0").replace(/0+$/, "");
  return frac ? `${int}.${frac}` : int;
}

/** What Kepil refunds: what arrived minus the network fee kept back. */
function refundOf(funded: DealDTO["funded"]): string {
  return zatToZecString(zecToZatExact(funded.zec) - REFUND_FEE_ZAT);
}

/** The same deal seen from the other side: each side has its own token, view and address (never the other's). */
function seenBy(deal: DealDTO, role: DealRole): DealDTO {
  return {
    ...deal,
    role,
    myAddress: deal.myAddress === null ? null : role === "buyer" ? SAMPLE_BUYER_ADDRESS : SAMPLE_SELLER_ADDRESS,
    // payTo is sent to the buyer only (buildDTO).
    payTo: role === "buyer" ? deal.payTo : null,
  };
}

/** A mock as a DealDTO: testnet, not demo, this side's full address, the deposit address in payTo. */
function fromMock(mock: unknown): DealDTO {
  const deal = as(mock);
  deal.testnet = true;
  deal.demo = false;
  deal.myAddress = deal.myAddress === null ? null : deal.role === "buyer" ? SAMPLE_BUYER_ADDRESS : SAMPLE_SELLER_ADDRESS;
  if (deal.payTo) deal.payTo = payToFor(deal.id, deal.price.zec);
  return deal;
}

// ---------- the two deals

/** Kepil #7, a channel sale (deadline 20 Dec 20:00 in Almaty). Pay window: 1 h from acceptance. */
const CH = {
  offered: "2026-12-19T11:20:00Z",
  accepted: "2026-12-19T11:30:00Z",
  payBy: "2026-12-19T12:30:00Z",
  seen: "2026-12-19T11:34:00Z",
  /** 3 confirmations (D15), about 4 min after the first block. */
  funded: "2026-12-19T11:38:00Z",
  ownerChecked: "2026-12-19T11:44:00Z",
  /** terms.deliverBy: the bot's last check. */
  deadline: "2026-12-20T15:00:00Z",
  refundSent: "2026-12-20T15:41:00Z",
  refunded: "2026-12-20T15:43:00Z",
} as const;

/** Kepil #9, a service (deadline 21 Dec 12:00 in Almaty). The buyer has 48 h after "Delivered". */
const SV = {
  offered: "2026-12-19T13:00:00Z",
  accepted: "2026-12-19T13:05:00Z",
  payBy: "2026-12-19T14:05:00Z",
  seen: "2026-12-19T13:09:00Z",
  /** 1 confirmation (D15). */
  funded: "2026-12-19T13:11:00Z",
  delivered: "2026-12-20T05:40:00Z",
  acceptBy: "2026-12-22T05:40:00Z",
  disputed: "2026-12-20T07:12:00Z",
} as const;

/**
 * Kepil #1, the team's live testnet service deal (README "What works now", docs/verify.md). Funded in block 4 762 462
 * and paid out in block 4 762 522, about 75 minutes later; the minutes between are a plausible reading of the blocks,
 * not records. Deadline 20 Dec 20:00 in Almaty.
 */
const D1 = {
  offered: "2026-12-19T13:10:00Z",
  accepted: "2026-12-19T13:20:00Z",
  payBy: "2026-12-19T14:20:00Z",
  seen: "2026-12-19T13:43:00Z",
  /** 1 confirmation (D15). */
  funded: "2026-12-19T13:45:00Z",
  delivered: "2026-12-19T14:30:00Z",
  acceptBy: "2026-12-21T14:30:00Z",
  /** The buyer pressed "Received, all good": the deposit already had its 10 confirmations. */
  buyerAccepted: "2026-12-19T14:50:00Z",
  releaseSent: "2026-12-19T14:58:00Z",
  released: "2026-12-19T15:00:00Z",
  deadline: "2026-12-20T15:00:00Z",
} as const;

/** "Delivered" in the bot with a note (§4.7; the server keeps up to 200 characters). */
const DELIVERED_NOTE = "Files sent in the bot chat";
/** The bot's note when the seller is still an admin at the deadline (toDisputed, §4.8). */
const SELLER_STILL_ADMIN = "seller still an admin at the deadline";

const CH_EVENTS = {
  offered: ev("offered", CH.offered),
  accepted: ev("accepted", CH.accepted),
  seen: ev("payment_seen", CH.seen),
  funded: ev("funded", CH.funded),
  ownerChecked: ev("owner_checked", CH.ownerChecked, { note: "new owner: buyer" }),
  deadline: ev("disputed", CH.deadline, { note: SELLER_STILL_ADMIN }),
  refundSent: ev("refund_sent", CH.refundSent),
  refunded: ev("refunded", CH.refunded),
};
const SV_EVENTS = {
  offered: ev("offered", SV.offered),
  accepted: ev("accepted", SV.accepted),
  seen: ev("payment_seen", SV.seen),
  funded: ev("funded", SV.funded),
  delivered: ev("delivered", SV.delivered, { note: DELIVERED_NOTE }),
  disputed: ev("disputed", SV.disputed),
};

const D1_EVENTS = {
  offered: ev("offered", D1.offered),
  accepted: ev("accepted", D1.accepted),
  seen: ev("payment_seen", D1.seen),
  funded: ev("funded", D1.funded, { txid: LIVE_FUNDING_TXID }),
  delivered: ev("delivered", D1.delivered, { note: DELIVERED_NOTE }),
  buyerAccepted: ev("buyer_accepted", D1.buyerAccepted),
  releaseSent: ev("release_sent", D1.releaseSent, { txid: LIVE_PAYOUT_TXID }),
  released: ev("released", D1.released, { txid: LIVE_PAYOUT_TXID }),
};

// #7 from each mock the table names (they share the terms, the asset and the amounts).
const CH_BUYER_AWAITING = fromMock(dealBuyerAwaiting);
const CH_SELLER_FUNDED = fromMock(dealSellerFunded);
const CH_SELLER_TRANSFER = fromMock(dealSellerAwaitingTransfer);
const CH_SELLER_RELEASED = fromMock(dealSellerReleased);
const CH_BUYER_REFUNDED = fromMock(dealBuyerRefunded);
// #9 from its two mocks.
const SV_BUYER_DELIVERED = fromMock(dealBuyerDelivered);
const SV_BUYER_DISPUTED = fromMock(dealBuyerDisputed);

// ---------- #7, the channel sale

const offeredCreator: DealDTO = {
  ...CH_SELLER_FUNDED,
  status: "offered",
  payTo: null,
  funded: { ...ZERO },
  payBy: null,
  spendableInBlocks: null,
  timeline: [CH_EVENTS.offered],
};

/** The buyer got the link after opening the seller's invite in Telegram; no refund address yet. */
const offeredOther: DealDTO = {
  ...CH_BUYER_AWAITING,
  status: "offered",
  myAddress: null,
  payTo: null,
  payBy: null,
  timeline: [CH_EVENTS.offered],
};

const payBuyer: DealDTO = {
  ...CH_BUYER_AWAITING,
  payBy: CH.payBy,
  timeline: [CH_EVENTS.offered, CH_EVENTS.accepted],
};

/** All of the price is on the chain at 1 confirmation, short of the 3 a channel sale needs: payTo turns null. */
const seenBuyerChannel: DealDTO = { ...payBuyer, payTo: null, timeline: [...payBuyer.timeline, CH_EVENTS.seen] };

/** Half the price arrived: payTo asks for the other half. */
const partialBuyer: DealDTO = {
  ...payBuyer,
  payTo: payToFor(payBuyer.id, "0.025"),
  timeline: [...payBuyer.timeline, CH_EVENTS.seen],
};

const waitSeller: DealDTO = {
  ...CH_SELLER_FUNDED,
  status: "awaiting_payment",
  funded: { ...ZERO },
  payBy: CH.payBy,
  spendableInBlocks: null,
  timeline: [CH_EVENTS.offered, CH_EVENTS.accepted],
};

const seenSellerChannel: DealDTO = { ...waitSeller, timeline: [...waitSeller.timeline, CH_EVENTS.seen] };

const HELD_7 = [CH_EVENTS.offered, CH_EVENTS.accepted, CH_EVENTS.seen, CH_EVENTS.funded];

const handoverSeller: DealDTO = { ...CH_SELLER_TRANSFER, payBy: CH.payBy, spendableInBlocks: 5, timeline: HELD_7 };

const disputedChannelBot: DealDTO = {
  ...handoverSeller,
  status: "disputed",
  spendableInBlocks: 0,
  timeline: [...HELD_7, CH_EVENTS.deadline],
};

const RELEASE_7 = [...HELD_7, CH_EVENTS.ownerChecked];

/** The bot saw the buyer as owner; the payout couldn't go out (W2). */
const payoutFailed: DealDTO = {
  ...CH_SELLER_RELEASED,
  status: "releasing",
  payBy: CH.payBy,
  payout: { kind: "release", status: "failed", zec: CH_SELLER_RELEASED.sellerGets.zec, txid: null },
  spendableInBlocks: null,
  timeline: RELEASE_7,
};

/** The operator refunded the buyer after the bot's dispute at the deadline (resolveDispute "refund"). */
const refundingBuyer: DealDTO = {
  ...CH_BUYER_REFUNDED,
  status: "refunding",
  payBy: CH.payBy,
  payout: { kind: "refund", status: "pending", zec: refundOf(CH_BUYER_REFUNDED.funded), txid: null },
  // The deposit has had 10 confirmations for a day: the refund goes out on the next run.
  spendableInBlocks: 0,
  timeline: [...HELD_7, CH_EVENTS.deadline],
};

const refundedBuyer: DealDTO = {
  ...refundingBuyer,
  status: "refunded",
  payout: { kind: "refund", status: "confirmed", zec: refundOf(CH_BUYER_REFUNDED.funded), txid: null },
  spendableInBlocks: null,
  timeline: [...refundingBuyer.timeline, CH_EVENTS.refundSent, CH_EVENTS.refunded],
};

const cancelled: DealDTO = { ...offeredOther, status: "cancelled", timeline: [CH_EVENTS.offered, ev("cancelled", "2026-12-19T11:40:00Z")] };

const expired: DealDTO = { ...payBuyer, status: "expired", payTo: null, timeline: [...payBuyer.timeline, ev("expired", CH.payBy)] };

// ---------- #9, the service

/** Paid in full at 0 confirmations: payTo turns null; Kepil holds it from 1 confirmation. */
const seenBuyer: DealDTO = {
  ...SV_BUYER_DELIVERED,
  status: "awaiting_payment",
  payTo: null,
  funded: { ...ZERO },
  payBy: SV.payBy,
  acceptBy: null,
  spendableInBlocks: null,
  timeline: [SV_EVENTS.offered, SV_EVENTS.accepted, SV_EVENTS.seen],
};

/** Held at 4 of 10 confirmations: payouts wait about 6 more blocks (W43). */
const heldBuyerService: DealDTO = {
  ...SV_BUYER_DELIVERED,
  status: "in_progress",
  payBy: SV.payBy,
  acceptBy: null,
  spendableInBlocks: 6,
  timeline: [SV_EVENTS.offered, SV_EVENTS.accepted, SV_EVENTS.seen, SV_EVENTS.funded],
};

const botStepVerdict: DealDTO = {
  ...SV_BUYER_DELIVERED,
  payBy: SV.payBy,
  acceptBy: SV.acceptBy,
  spendableInBlocks: 0,
  timeline: [...heldBuyerService.timeline, SV_EVENTS.delivered],
};

const disputedBuyer: DealDTO = {
  ...SV_BUYER_DISPUTED,
  payBy: SV.payBy,
  acceptBy: SV.acceptBy,
  spendableInBlocks: 0,
  timeline: [...botStepVerdict.timeline, SV_EVENTS.disputed],
};

// ---------- #1, the live service deal (README "What works now"): the release fixtures

const zecOf = (zat: number) => ({ zat: String(zat), zec: zatToZecString(BigInt(zat)) });

/** The buyer confirmed; the deposit has its 10 confirmations, so Kepil pays the seller on its next run. */
const received: DealDTO = {
  ...SV_BUYER_DELIVERED,
  id: 1,
  role: "seller",
  status: "verified",
  terms: { ...SV_BUYER_DELIVERED.terms, deliverBy: D1.deadline },
  // What deal №1 was worth in tenge isn't on record, so the tenge line stays hidden rather than made up.
  price: { ...zecOf(2_000_000), kztInfo: "" },
  fee: zecOf(20_000),
  sellerGets: zecOf(1_980_000),
  funded: zecOf(2_000_000),
  payTo: null,
  payBy: D1.payBy,
  acceptBy: null,
  myAddress: SAMPLE_SELLER_ADDRESS,
  payout: null,
  spendableInBlocks: 0,
  timeline: [D1_EVENTS.offered, D1_EVENTS.accepted, D1_EVENTS.seen, D1_EVENTS.funded, D1_EVENTS.delivered, D1_EVENTS.buyerAccepted],
};

const releasingSent: DealDTO = {
  ...received,
  status: "releasing",
  payout: { kind: "release", status: "sent", zec: LIVE_PAYOUT_ZEC, txid: LIVE_PAYOUT_TXID },
  spendableInBlocks: null,
  timeline: [...received.timeline, D1_EVENTS.releaseSent],
};

const releasedSeller: DealDTO = {
  ...received,
  status: "released",
  payout: { kind: "release", status: "confirmed", zec: LIVE_PAYOUT_ZEC, txid: LIVE_PAYOUT_TXID },
  spendableInBlocks: null,
  timeline: [...releasingSent.timeline, D1_EVENTS.released],
};

// ---------- the fixtures (§4.14)

const base = { height: DEAL_FIXTURE_HEIGHT } as const;

export const DEAL_FIXTURES: Record<DealFixtureName, DealFixture> = {
  "bot-step-offered-creator": {
    ...base,
    name: "bot-step-offered-creator",
    shows: "#7 offered, seen by the seller who made it in the bot: waiting for the buyer",
    deal: offeredCreator,
    now: "2026-12-19T11:25:00Z",
  },
  "bot-step-offered-other": {
    ...base,
    name: "bot-step-offered-other",
    shows: "#7 offered, seen by the buyer: accept in the bot",
    deal: offeredOther,
    now: "2026-12-19T11:25:00Z",
  },
  "pay-buyer": {
    ...base,
    name: "pay-buyer",
    shows: "#7 waiting for payment: the buyer pays 0.05 by 17:30, 57 min left",
    deal: payBuyer,
    now: "2026-12-19T11:33:00Z",
  },
  "seen-buyer": {
    ...base,
    name: "seen-buyer",
    shows: "#9 (service) payment seen by the buyer: Kepil holds it from 1 confirmation",
    deal: seenBuyer,
    now: "2026-12-19T13:10:00Z",
  },
  "seen-buyer-channel": {
    ...base,
    name: "seen-buyer-channel",
    shows: "#7 (channel) payment seen by the buyer: Kepil holds it from 3 confirmations",
    deal: seenBuyerChannel,
    now: "2026-12-19T11:35:00Z",
  },
  "partial-buyer": {
    ...base,
    name: "partial-buyer",
    shows: "#7 partly paid: 0.025 of 0.05 arrived, the rest is still to pay",
    deal: partialBuyer,
    now: "2026-12-19T11:36:00Z",
  },
  "wait-seller": {
    ...base,
    name: "wait-seller",
    shows: "#7 waiting for payment, the seller's view: no pay controls",
    deal: waitSeller,
    now: "2026-12-19T11:33:00Z",
  },
  "seen-seller-channel": {
    ...base,
    name: "seen-seller-channel",
    shows: "#7 payment seen, the seller's view: hand nothing over yet",
    deal: seenSellerChannel,
    now: "2026-12-19T11:35:00Z",
  },
  "held-buyer-service": {
    ...base,
    name: "held-buyer-service",
    shows: "#9 held by Kepil, the buyer's view: the seller is working on it",
    deal: heldBuyerService,
    now: "2026-12-19T13:15:00Z",
  },
  "bot-step-deliver": {
    ...base,
    name: "bot-step-deliver",
    shows: "#9 held by Kepil, the seller's view: press Delivered in the bot",
    deal: seenBy(heldBuyerService, "seller"),
    now: "2026-12-19T13:15:00Z",
  },
  "handover-seller": {
    ...base,
    name: "handover-seller",
    shows: "#7 held by Kepil, the seller's view: the four hand-over steps",
    deal: handoverSeller,
    now: "2026-12-19T11:41:00Z",
  },
  "handover-buyer": {
    ...base,
    name: "handover-buyer",
    shows: "#7 held by Kepil, the buyer's view: what the bot checks",
    deal: seenBy(handoverSeller, "buyer"),
    now: "2026-12-19T11:41:00Z",
  },
  "bot-step-verdict": {
    ...base,
    name: "bot-step-verdict",
    shows: "#9 delivered, the buyer's view: answer in the bot; auto-release in 47 h",
    deal: botStepVerdict,
    now: "2026-12-20T06:40:00Z",
  },
  "delivered-buyer-last-hours": {
    ...base,
    name: "delivered-buyer-last-hours",
    shows: "#9 delivered, the buyer's view: Kepil releases to the seller in 90 min",
    deal: botStepVerdict,
    now: "2026-12-22T04:10:00Z",
  },
  "delivered-seller": {
    ...base,
    name: "delivered-seller",
    shows: "#9 delivered, the seller's view: waiting for the buyer's answer",
    deal: seenBy(botStepVerdict, "seller"),
    now: "2026-12-20T06:40:00Z",
  },
  "disputed-buyer": {
    ...base,
    name: "disputed-buyer",
    shows: "#9 problem reported, the buyer's view",
    deal: disputedBuyer,
    now: "2026-12-20T07:30:00Z",
  },
  "disputed-seller": {
    ...base,
    name: "disputed-seller",
    shows: "#9 problem reported, the seller's view",
    deal: seenBy(disputedBuyer, "seller"),
    now: "2026-12-20T07:30:00Z",
  },
  "disputed-channel-bot": {
    ...base,
    name: "disputed-channel-bot",
    shows: "#7 the bot couldn't confirm the hand-over: the seller was still an admin at the deadline",
    deal: disputedChannelBot,
    now: "2026-12-20T15:02:00Z",
  },
  received: {
    ...base,
    name: "received",
    shows: "#1 received: the buyer confirmed; the deposit has its 10 confirmations, so Kepil pays the seller next",
    deal: received,
    now: "2026-12-19T14:52:00Z",
  },
  "releasing-sent": {
    ...base,
    name: "releasing-sent",
    shows: "#1 releasing: the payout is sent (live deal №1's payout transaction)",
    deal: releasingSent,
    now: "2026-12-19T14:59:00Z",
  },
  "payout-failed": {
    ...base,
    name: "payout-failed",
    shows: "#7 payout delayed: the operator retries; nothing for the seller to do",
    deal: payoutFailed,
    now: "2026-12-19T11:52:00Z",
  },
  "refunding-buyer": {
    ...base,
    name: "refunding-buyer",
    shows: "#7 refunding to the buyer after the operator's decision: 0.0499 goes out",
    deal: refundingBuyer,
    now: "2026-12-20T15:40:00Z",
  },
  "released-seller": {
    ...base,
    name: "released-seller",
    shows: "#1 released to the seller, then the receipt (?prev=releasing plays the vault): live deal №1",
    deal: releasedSeller,
    now: "2026-12-19T15:02:00Z",
  },
  "released-buyer": {
    ...base,
    name: "released-buyer",
    shows: "#1 released, the buyer's view: done",
    deal: seenBy(releasedSeller, "buyer"),
    now: "2026-12-19T15:02:00Z",
  },
  "refunded-buyer": {
    ...base,
    name: "refunded-buyer",
    shows: "#7 refunded to the buyer: 0.0499 of 0.05 back, then the receipt",
    deal: refundedBuyer,
    now: "2026-12-20T15:45:00Z",
  },
  cancelled: {
    ...base,
    name: "cancelled",
    shows: "#7 cancelled: one side declined in the bot (no note); nothing was paid",
    deal: cancelled,
    now: "2026-12-19T11:41:00Z",
  },
  expired: {
    ...base,
    name: "expired",
    shows: "#7 expired: nobody paid by 17:30",
    deal: expired,
    now: "2026-12-19T12:32:00Z",
  },
  "demo-offered-other": {
    ...base,
    name: "demo-offered-other",
    shows: "#7 offered on a demo server: the page can accept or decline",
    deal: { ...offeredOther, demo: true },
    now: "2026-12-19T11:25:00Z",
  },
  "demo-verdict": {
    ...base,
    name: "demo-verdict",
    shows: "#9 delivered on a demo server: the page can confirm or report a problem",
    deal: { ...botStepVerdict, demo: true },
    now: "2026-12-20T06:40:00Z",
  },
  "held-return": {
    ...base,
    name: "held-return",
    shows: "#9 held by Kepil after a reload (?stored=awaiting_payment): the vault closes once",
    deal: heldBuyerService,
    now: "2026-12-19T13:15:00Z",
    device: true,
  },
};

// ---------- ?prev: the same deal at an earlier status

/** The event each status ends on, in order of preference (the first type found in the timeline wins). */
const LAST_EVENT: Record<DealStatus, readonly DealEventType[]> = {
  offered: ["offered"],
  cancelled: ["cancelled"],
  awaiting_payment: ["accepted"],
  expired: ["expired"],
  funded: ["funded"],
  awaiting_transfer: ["funded"],
  in_progress: ["funded"],
  delivered: ["delivered"],
  verified: ["owner_checked", "buyer_accepted", "auto_accepted"],
  disputed: ["disputed"],
  releasing: ["release_sent", "owner_checked", "buyer_accepted", "auto_accepted"],
  released: ["released"],
  refunding: ["refund_sent", "disputed", "expired"],
  refunded: ["refunded"],
};

/** Statuses in which Kepil holds the deposit and buildDTO sends spendableInBlocks. */
const HOLDS: ReadonlySet<DealStatus> = new Set(["funded", "awaiting_transfer", "in_progress", "delivered", "disputed", "verified"]);
/** Statuses with nothing on the deal yet. */
const UNFUNDED: ReadonlySet<DealStatus> = new Set(["offered", "awaiting_payment", "cancelled", "expired"]);

function cutTimeline(timeline: readonly DealEventDTO[], status: DealStatus): DealEventDTO[] {
  for (const type of LAST_EVENT[status]) {
    const i = timeline.findLastIndex((e) => e.type === type);
    if (i >= 0) return timeline.slice(0, i + 1);
  }
  return [...timeline];
}

/**
 * The same deal at another status, for ?prev (the screen mounts with it and changes to the fixture 600 ms later,
 * the way the data shell sees a poll land): releasing → released plays the vault's release, awaiting_payment →
 * in_progress its close. The timeline, payTo, the payout and the confirmation count follow the status so the earlier
 * screen reads like the real one.
 */
export function dealAt(deal: DealDTO, status: DealStatus): DealDTO {
  if (status === deal.status) return deal;
  const timeline = cutTimeline(deal.timeline, status);
  const txOf = (type: DealEventType) => timeline.findLast((e) => e.type === type)?.txid ?? null;
  let payout: DealDTO["payout"] = null;
  if (status === "releasing") {
    const txid = txOf("release_sent");
    payout = { kind: "release", status: txid ? "sent" : "pending", zec: deal.sellerGets.zec, txid };
  } else if (status === "refunding") {
    const txid = txOf("refund_sent");
    payout = { kind: "refund", status: txid ? "sent" : "pending", zec: deal.payout?.zec ?? refundOf(deal.funded), txid };
  } else if (status === "released" || status === "refunded") payout = deal.payout;
  const unfunded = UNFUNDED.has(status);
  return {
    ...deal,
    status,
    timeline,
    payout,
    payTo: deal.role === "buyer" && status === "awaiting_payment" ? payToFor(deal.id, deal.price.zec) : null,
    funded: unfunded ? { ...ZERO } : deal.funded.zat === "0" ? { zat: deal.price.zat, zec: deal.price.zec } : deal.funded,
    payBy: status === "offered" ? null : deal.payBy,
    acceptBy: status === "delivered" || status === "disputed" || status === "verified" ? deal.acceptBy : null,
    spendableInBlocks: HOLDS.has(status) || payout?.status === "pending" ? (deal.spendableInBlocks ?? 0) : null,
  };
}

// ---------- the page's language (?lang)

/**
 * The words a deal carries as its sides typed them (terms.what, the seller's delivery note), in each language, so a
 * Russian or Kazakh preview doesn't show the mocks' English. On a live deal these are in the deal's own language.
 * Keyed by the English text the mocks and DELIVERED_NOTE carry.
 */
const TYPED: Readonly<Record<string, Readonly<Record<Exclude<Lang, "en">, string>>>> = {
  "Channel @demo_channel with its username; ownership moves to the buyer": {
    ru: "Канал @demo_channel вместе с юзернеймом; права владельца переходят покупателю",
    kk: "@demo_channel арнасы юзернеймімен бірге; иелік құқығы сатып алушыға өтеді",
  },
  "Logo for @demo_channel: three options, SVG and PNG, one round of edits": {
    ru: "Логотип для @demo_channel: три варианта, SVG и PNG, один круг правок",
    kk: "@demo_channel үшін логотип: үш нұсқа, SVG және PNG, бір рет түзету",
  },
  [DELIVERED_NOTE]: {
    ru: "Файлы отправлены в чат бота",
    kk: "Файлдар бот чатына жіберілді",
  },
};

const typedIn = (text: string, lang: Lang): string => (lang === "en" ? text : (TYPED[text]?.[lang] ?? text));

/**
 * The fixture with its typed words in `lang` (terms.what and the `delivered` note). terms.lang names the language the
 * words are then in, so the page marks them up right (deal-head, deal-terms): the typed words are written in English
 * (TYPED's keys) while the mocks say "ru". Words TYPED doesn't know keep the deal's own terms.lang.
 */
export function fixtureInLang(f: DealFixture, lang: Lang): DealFixture {
  const deal = f.deal;
  const typed = Object.prototype.hasOwnProperty.call(TYPED, deal.terms.what);
  if (lang === "en" && (!typed || deal.terms.lang === "en")) return f;
  return {
    ...f,
    deal: {
      ...deal,
      terms: { ...deal.terms, what: typedIn(deal.terms.what, lang), lang: typed ? lang : deal.terms.lang },
      timeline: deal.timeline.map((e) => (e.type === "delivered" && e.note ? { ...e, note: typedIn(e.note, lang) } : e)),
    },
  };
}

/** The deal is live deal №1, or carries one of its transactions (the route's "Sample" line says so). */
export function carriesLiveTxid(deal: DealDTO): boolean {
  const live = (txid: string | null | undefined) => txid === LIVE_PAYOUT_TXID || txid === LIVE_FUNDING_TXID;
  return live(deal.payout?.txid) || deal.timeline.some((e) => live(e.txid));
}

/** It shows live deal №1's payout too, not only its funding (`received` is the deal before the payout went out). */
export function carriesLivePayout(deal: DealDTO): boolean {
  return deal.payout?.txid === LIVE_PAYOUT_TXID || deal.timeline.some((e) => e.txid === LIVE_PAYOUT_TXID);
}

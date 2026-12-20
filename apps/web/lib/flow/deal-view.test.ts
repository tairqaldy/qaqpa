import { describe, expect, it } from "vitest";
import type { DealDTO, DealEventDTO, DealEventType, DealStatus, DealTermsDTO } from "@/lib/dto";
import { DEAL_FIXTURES, fixtureInLang } from "@/lib/fixtures/deal";
import dealBuyerAwaiting from "@/mocks/deal-buyer-awaiting-payment.json";
import dealBuyerDelivered from "@/mocks/deal-buyer-delivered.json";
import dealBuyerDisputed from "@/mocks/deal-buyer-disputed.json";
import dealBuyerRefunded from "@/mocks/deal-buyer-refunded.json";
import dealSellerAwaitingTransfer from "@/mocks/deal-seller-awaiting-transfer.json";
import dealSellerFunded from "@/mocks/deal-seller-funded.json";
import dealSellerReleased from "@/mocks/deal-seller-released.json";
import {
  dealMemoryKey,
  forgetDealMemory,
  parseDealMemory,
  readDealMemory,
  writeDealMemory,
  type DealMemory,
  type MemoryStorage,
} from "./deal-memory";
import { DEAL_POLL_MS, DEMO_RUSH_FOR_MS, DEMO_RUSH_MS, deriveDeal, isRushing, spendConfsOf, type DealView } from "./deal-view";
import { dealMemoryKey as previewDealKey, memoryEntry, parsePreviewQuery, PREVIEW_CATALOG } from "./preview";
import { statusView } from "./status";

// ---------- the §4.14 fixtures, built on mocks/deal-*.json with the table's overrides

const NOW = Date.parse("2026-12-19T11:40:00Z");
const HOUR = 3_600_000;
const iso = (ms: number) => new Date(ms).toISOString();
const as = (m: unknown) => m as DealDTO;
const ev = (type: DealEventType, at: string, extra: Partial<DealEventDTO> = {}): DealEventDTO => ({ at, type, ...extra });
/** The timeline up to and including the first event of `type`. */
const upTo = (d: DealDTO, type: DealEventType) => d.timeline.slice(0, d.timeline.findIndex((e) => e.type === type) + 1);
const ZERO = { zat: "0", zec: "0" };
const TXID = "e06a17d994250c6aed7d88694ef6a1628a8dd0cba65078877002fa1bb0481483";

const buyerAwaiting = as(dealBuyerAwaiting);
const buyerDelivered = as(dealBuyerDelivered);
const buyerDisputed = as(dealBuyerDisputed);
const buyerRefunded = as(dealBuyerRefunded);
const sellerAwaitingTransfer = as(dealSellerAwaitingTransfer);
const sellerFunded = as(dealSellerFunded);
const sellerReleased = as(dealSellerReleased);

const serviceTerms = (t: DealTermsDTO): DealTermsDTO => ({ ...t, kind: "service", assetRef: null, acceptance: "buyer_confirms" });
const withAmount = (d: DealDTO, amount: string): DealDTO => ({
  ...d,
  payTo: { ...d.payTo!, uri: `zcash:${d.payTo!.address}?amount=${amount}&memo=S2VwaWwgNw` },
});

// Fixture DTOs in the order of the §4.14 table. Where the base mock carries events or a kind that contradict the
// fixture's state, the fixture trims or sets them (notes in the report for D9).
const botStepOfferedCreator: DealDTO = {
  ...sellerFunded,
  status: "offered",
  myAddress: "utest1creatorpayoutaddressgivenwhenthedealwasmadeinthebot",
  payTo: null,
  funded: ZERO,
  timeline: [ev("offered", "2026-12-19T11:20:00Z")],
};
const botStepOfferedOther: DealDTO = {
  ...buyerAwaiting,
  status: "offered",
  myAddress: null,
  payTo: null,
  timeline: [ev("offered", "2026-12-19T11:20:00Z")],
};
const payBuyer: DealDTO = buyerAwaiting;
// The base mock is a channel sale; check 7 wants "1 confirmation" here, so seen-buyer is a service deal.
const seenBuyer: DealDTO = {
  ...payBuyer,
  terms: serviceTerms(payBuyer.terms),
  asset: null,
  payTo: null,
  timeline: [...payBuyer.timeline, ev("payment_seen", "2026-12-19T11:27:00Z")],
};
const seenBuyerChannel: DealDTO = { ...seenBuyer, terms: { ...payBuyer.terms, kind: "tg_channel", assetRef: "@demo_channel" }, asset: payBuyer.asset };
const partialBuyer: DealDTO = withAmount(payBuyer, "0.025");
// The base mock's timeline has payment_seen and funded; a seller still waiting has neither.
const waitSeller: DealDTO = { ...sellerFunded, status: "awaiting_payment", funded: ZERO, timeline: upTo(sellerFunded, "accepted") };
const seenSellerChannel: DealDTO = {
  ...waitSeller,
  terms: { ...waitSeller.terms, kind: "tg_channel" },
  timeline: [...waitSeller.timeline, ev("payment_seen", "2026-12-19T11:27:00Z")],
};
const heldBuyerService: DealDTO = {
  ...buyerDelivered,
  status: "in_progress",
  terms: serviceTerms(buyerDelivered.terms),
  acceptBy: null,
  spendableInBlocks: 6,
  timeline: upTo(buyerDelivered, "funded"),
};
const botStepDeliver: DealDTO = { ...sellerFunded, status: "in_progress", terms: serviceTerms(sellerFunded.terms), asset: null };
const handoverSeller: DealDTO = { ...sellerAwaitingTransfer, spendableInBlocks: 5 };
const handoverBuyer: DealDTO = { ...handoverSeller, role: "buyer", myAddress: "utest1PLACEHOLDERbuyerrefund" };
const botStepVerdict: DealDTO = { ...buyerDelivered, acceptBy: iso(NOW + 47 * HOUR) };
const deliveredBuyerLastHours: DealDTO = { ...botStepVerdict, acceptBy: iso(NOW + 90 * 60_000) };
const deliveredSeller: DealDTO = {
  ...sellerFunded,
  status: "delivered",
  terms: serviceTerms(sellerFunded.terms),
  asset: null,
  acceptBy: iso(NOW + 47 * HOUR),
  timeline: [...sellerFunded.timeline, ev("delivered", "2026-12-19T11:39:00Z")],
};
const disputedBuyer: DealDTO = buyerDisputed;
const disputedSeller: DealDTO = { ...buyerDisputed, role: "seller", myAddress: "utest1PLACEHOLDERsellerpayout" };
const disputedChannelBot: DealDTO = {
  ...handoverSeller,
  status: "disputed",
  spendableInBlocks: null,
  timeline: [...handoverSeller.timeline, ev("disputed", "2026-12-20T15:00:00Z", { note: "seller still an admin at the deadline" })],
};
const received: DealDTO = { ...sellerReleased, status: "verified", payout: null, timeline: upTo(sellerReleased, "owner_checked") };
const releasingSent: DealDTO = {
  ...sellerReleased,
  status: "releasing",
  payout: { kind: "release", status: "sent", zec: "0.0495", txid: TXID },
  timeline: [...upTo(sellerReleased, "owner_checked"), ev("release_sent", "2026-12-19T11:53:00Z", { txid: TXID })],
};
const payoutFailed: DealDTO = {
  ...sellerReleased,
  status: "releasing",
  payout: { kind: "release", status: "failed", zec: "0.0495", txid: null },
  timeline: upTo(sellerReleased, "owner_checked"),
};
const refundingBuyer: DealDTO = {
  ...buyerRefunded,
  status: "refunding",
  payout: { kind: "refund", status: "pending", zec: "0.05", txid: null },
  timeline: upTo(buyerRefunded, "expired"),
};
const releasedSeller: DealDTO = sellerReleased;
const releasedBuyer: DealDTO = { ...sellerReleased, role: "buyer", myAddress: "utest1PLACEHOLDERbuyerrefund" };
const refundedBuyer: DealDTO = buyerRefunded;
const cancelled: DealDTO = {
  ...botStepOfferedOther,
  status: "cancelled",
  timeline: [...botStepOfferedOther.timeline, ev("cancelled", "2026-12-19T11:30:00Z")],
};
const expired: DealDTO = { ...payBuyer, status: "expired", payTo: null, timeline: [...payBuyer.timeline, ev("expired", "2026-12-19T12:30:00Z")] };
const demoOfferedOther: DealDTO = { ...botStepOfferedOther, demo: true };
const demoVerdict: DealDTO = { ...botStepVerdict, demo: true };

interface Fixture {
  deal: DealDTO;
  want: Partial<DealView>;
}

const HELD_STILL = { state: "held", ghost: false, live: false, from: null };
const BUYER_GHOST = { state: "buyer", ghost: true, live: false, from: null };

const FIXTURES: Record<string, Fixture> = {
  "bot-step-offered-creator": {
    deal: botStepOfferedCreator,
    want: {
      key: "offered", card: "offeredMine", botStep: "waitOther", demoActions: [], transfer: true, fundingConfs: 3,
      vault: BUYER_GHOST as DealView["vault"], payUri: null, payZec: null, paidZec: null, confs: null, pollMs: 10_000,
    },
  },
  "bot-step-offered-other": {
    deal: botStepOfferedOther,
    want: { key: "offered", card: "offeredTheirs", botStep: "accept", demoActions: [], vault: BUYER_GHOST as DealView["vault"] },
  },
  "pay-buyer": {
    deal: payBuyer,
    want: {
      key: "awaitingPayment", card: "pay", botStep: null, payUri: payBuyer.payTo!.uri, payZec: "0.05", paidZec: null,
      vault: { state: "buyer", ghost: false, live: false, from: null }, pollMs: 3_000, payBySoon: false,
    },
  },
  "seen-buyer": {
    deal: seenBuyer,
    want: { key: "seen", card: "seen", fundingConfs: 1, transfer: false, payUri: null, payZec: null, paidZec: null, botStep: null },
  },
  "seen-buyer-channel": {
    deal: seenBuyerChannel,
    want: { key: "seen", card: "seen", fundingConfs: 3, transfer: true, payUri: null },
  },
  "partial-buyer": {
    deal: partialBuyer,
    want: { key: "partial", card: "partial", payZec: "0.025", paidZec: "0.025", payUri: partialBuyer.payTo!.uri, botStep: null },
  },
  "wait-seller": {
    deal: waitSeller,
    want: { key: "awaitingPayment", card: "waitBuyer", payUri: null, payZec: null, confs: null, botStep: null, pollMs: 3_000 },
  },
  "seen-seller-channel": {
    deal: seenSellerChannel,
    want: { key: "seen", card: "seenSeller", fundingConfs: 3, transfer: true, payUri: null, botStep: null },
  },
  "held-buyer-service": {
    deal: heldBuyerService,
    want: {
      key: "held", card: "held", botStep: null, vault: HELD_STILL as DealView["vault"], confs: 4, fundingConfs: 1,
      transfer: false, deliveredNote: null, pollMs: 10_000,
    },
  },
  "bot-step-deliver": {
    deal: botStepDeliver,
    want: { key: "held", card: "held", botStep: "deliver", demoActions: [], vault: HELD_STILL as DealView["vault"], confs: 4 },
  },
  "handover-seller": {
    deal: handoverSeller,
    want: { key: "held", card: "handover", botStep: null, confs: 5, transfer: true, vault: HELD_STILL as DealView["vault"] },
  },
  "handover-buyer": {
    deal: handoverBuyer,
    want: { key: "held", card: "handover", botStep: null, confs: 5 },
  },
  "bot-step-verdict": {
    deal: botStepVerdict,
    want: { key: "delivered", card: "delivered", botStep: "verdict", demoActions: [], deliveredNote: "Files sent in the bot chat", acceptBySoon: false },
  },
  "delivered-buyer-last-hours": {
    deal: deliveredBuyerLastHours,
    want: { key: "delivered", card: "delivered", botStep: "verdict", acceptBySoon: true },
  },
  "delivered-seller": {
    deal: deliveredSeller,
    want: { key: "delivered", card: "delivered", botStep: null, acceptBySoon: false },
  },
  "disputed-buyer": {
    deal: disputedBuyer,
    want: {
      key: "disputed", card: "problem", botStep: null, problemNote: "Buyer: only one option was delivered",
      deliveredNote: "Files sent in the bot chat", vault: HELD_STILL as DealView["vault"],
    },
  },
  "disputed-seller": {
    deal: disputedSeller,
    want: { key: "disputed", card: "problem", botStep: null, problemNote: "Buyer: only one option was delivered" },
  },
  "disputed-channel-bot": {
    deal: disputedChannelBot,
    want: { key: "disputed", card: "problem", transfer: true, problemNote: "seller still an admin at the deadline", deliveredNote: null },
  },
  received: {
    deal: received,
    want: { key: "received", card: "received", botStep: null, vault: HELD_STILL as DealView["vault"], pollMs: 3_000 },
  },
  "releasing-sent": {
    deal: releasingSent,
    want: { key: "releasing", card: "payout", vault: HELD_STILL as DealView["vault"], networkFeeZec: null },
  },
  "payout-failed": {
    deal: payoutFailed,
    want: { key: "payoutDelayed", card: "payoutFailed", botStep: null, demoActions: [] },
  },
  "refunding-buyer": {
    deal: refundingBuyer,
    want: { key: "refunding", card: "payout", vault: HELD_STILL as DealView["vault"], networkFeeZec: null },
  },
  "released-seller": {
    deal: releasedSeller,
    want: { key: "released", card: "released", vault: { state: "released", ghost: false, live: true, from: "held" }, pollMs: null },
  },
  "released-buyer": {
    deal: releasedBuyer,
    want: { key: "released", card: "released", vault: { state: "released", ghost: false, live: false, from: null } },
  },
  "refunded-buyer": {
    deal: refundedBuyer,
    want: { key: "refunded", card: "refunded", vault: { state: "refunded", ghost: false, live: false, from: null }, pollMs: null },
  },
  cancelled: {
    deal: cancelled,
    want: { key: "cancelled", card: "cancelled", botStep: null, vault: BUYER_GHOST as DealView["vault"], pollMs: 60_000 },
  },
  expired: {
    deal: expired,
    want: { key: "expired", card: "expired", botStep: null, payUri: null, vault: BUYER_GHOST as DealView["vault"], pollMs: 60_000 },
  },
  "demo-offered-other": {
    deal: demoOfferedOther,
    want: { key: "offered", card: "offeredTheirs", botStep: "accept", demoActions: ["accept", "decline"] },
  },
  "demo-verdict": {
    deal: demoVerdict,
    want: { key: "delivered", card: "delivered", botStep: "verdict", demoActions: ["confirm", "dispute"] },
  },
  "held-return": {
    deal: heldBuyerService,
    want: { key: "held", card: "held", vault: { state: "held", ghost: false, live: true, from: "buyer" } },
  },
};

/** ?prev (the memory before the swap) or ?stored (the memory read on mount), from the preview catalog's query. */
function catalogPrev(name: string): DealMemory | null {
  const entry = PREVIEW_CATALOG.deal.find((e) => e.name === name);
  const q = parsePreviewQuery(new URLSearchParams(entry?.query ?? ""));
  const last = q.prev ?? q.stored;
  return last ? { last: last as DealStatus } : null;
}

describe("every §4.14 fixture", () => {
  it("covers the whole fixtures table, in the preview catalog's order", () => {
    expect(Object.keys(FIXTURES)).toEqual(PREVIEW_CATALOG.deal.map((e) => e.name));
    expect(Object.keys(FIXTURES)).toHaveLength(30);
  });

  for (const [name, f] of Object.entries(FIXTURES)) {
    it(name, () => {
      expect(deriveDeal(f.deal, catalogPrev(name), NOW)).toMatchObject(f.want);
    });
  }

  it("the key always matches statusView, so the chip and the card agree", () => {
    for (const f of Object.values(FIXTURES)) expect(deriveDeal(f.deal, null, NOW).key).toBe(statusView("deal", f.deal).key);
  });

  it("first visit with no memory: the vault never plays", () => {
    for (const f of Object.values(FIXTURES)) {
      const v = deriveDeal(f.deal, null, NOW).vault;
      expect(v.live).toBe(false);
      expect(v.from).toBeNull();
    }
  });

  it("demo is false: demoActions is empty for every fixture", () => {
    for (const f of Object.values(FIXTURES)) {
      expect(deriveDeal({ ...f.deal, demo: false }, null, NOW).demoActions).toEqual([]);
    }
  });
});

// ---------- §4.2 test list

describe("the vault moment (§4.2, §4.6, §4.10)", () => {
  const live = (deal: DealDTO, last: DealStatus) => deriveDeal(deal, { last }, NOW).vault;

  it("awaiting_payment → in_progress: live held, for a service", () => {
    expect(live(heldBuyerService, "awaiting_payment")).toEqual({ state: "held", ghost: false, live: true, from: "buyer" });
    expect(live(botStepDeliver, "awaiting_payment")).toMatchObject({ state: "held", live: true });
  });

  it("awaiting_payment → awaiting_transfer: live held, for a channel sale", () => {
    expect(live(handoverSeller, "awaiting_payment")).toEqual({ state: "held", ghost: false, live: true, from: "buyer" });
    expect(live(handoverBuyer, "awaiting_payment")).toMatchObject({ state: "held", live: true });
  });

  it("releasing → released: live released; refunding → refunded: live refunded", () => {
    expect(live(releasedSeller, "releasing")).toEqual({ state: "released", ghost: false, live: true, from: "held" });
    expect(live(refundedBuyer, "refunding")).toEqual({ state: "refunded", ghost: false, live: true, from: "held" });
  });

  it("an expired deal that a late payment moves to refunding: live held", () => {
    expect(live(refundingBuyer, "expired")).toMatchObject({ state: "held", live: true, from: "buyer" });
  });

  it("delivered → verified stays held: no moment", () => {
    const v = deriveDeal(received, { last: "delivered" }, NOW);
    expect(v.card).toBe("received");
    expect(v.vault).toEqual(HELD_STILL);
  });

  it("no change, or a change inside one vault state, is not live", () => {
    expect(live(heldBuyerService, "in_progress").live).toBe(false);
    expect(live(payBuyer, "offered").live).toBe(false); // offered → awaiting_payment: both buyer
    expect(live(cancelled, "offered").live).toBe(false);
    expect(live(received, "funded").live).toBe(false);
  });

  it("the vault never plays backwards", () => {
    expect(live(heldBuyerService, "released").live).toBe(false);
    expect(live(payBuyer, "in_progress").live).toBe(false);
  });

  it("a memory that isn't a deal status is ignored", () => {
    expect(deriveDeal(heldBuyerService, { last: "nope" as DealStatus }, NOW).vault).toEqual(HELD_STILL);
  });

  it("ghost only for offered, cancelled and expired", () => {
    const ghosts = (Object.keys(DEAL_POLL_MS) as DealStatus[]).filter(
      (status) => deriveDeal({ ...payBuyer, status, payTo: null }, null, NOW).vault.ghost,
    );
    expect(ghosts.sort()).toEqual(["cancelled", "expired", "offered"]);
  });
});

describe("payment seen and partly paid (§4.2, §4.5, D15)", () => {
  it("a channel sale in awaiting_payment with payment_seen and payTo null: buyer seen, seller seenSeller", () => {
    const buyer: DealDTO = { ...seenBuyerChannel };
    const seller: DealDTO = { ...buyer, role: "seller", myAddress: "utest1PLACEHOLDERsellerpayout" };
    expect(deriveDeal(buyer, null, NOW)).toMatchObject({ key: "seen", card: "seen", fundingConfs: 3, payUri: null });
    expect(deriveDeal(seller, null, NOW)).toMatchObject({ key: "seen", card: "seenSeller", fundingConfs: 3 });
  });

  it("buyer with payTo null and no event yet: seen (all the money is on chain, not yet counted)", () => {
    expect(deriveDeal({ ...payBuyer, payTo: null }, null, NOW)).toMatchObject({ key: "seen", card: "seen" });
  });

  it("buyer with a payment_seen event but payTo still asking the full price: seen", () => {
    const d: DealDTO = { ...payBuyer, timeline: [...payBuyer.timeline, ev("payment_seen", "2026-12-19T11:30:00Z")] };
    expect(deriveDeal(d, null, NOW)).toMatchObject({ key: "seen", card: "seen", payZec: "0.05", paidZec: null });
  });

  it("the payTo.uri amount below the price: partial, paidZec = price − amount in zatoshi", () => {
    expect(deriveDeal(withAmount(payBuyer, "0.0123"), null, NOW)).toMatchObject({ key: "partial", card: "partial", payZec: "0.0123", paidZec: "0.0377" });
    // floats would give 0.049999990000000004 or 0.04999999000000001; zatoshi give the exact amount
    expect(deriveDeal(withAmount(payBuyer, "0.00000001"), null, NOW).paidZec).toBe("0.04999999");
    expect(deriveDeal(withAmount(payBuyer, "0.04999999"), null, NOW).paidZec).toBe("0.00000001");
    const service: DealDTO = { ...withAmount(buyerAwaiting, "0.01000001"), price: { zat: "3000000", zec: "0.03", kztInfo: "9482.19" } };
    expect(deriveDeal(service, null, NOW).paidZec).toBe("0.01999999");
  });

  it("the payTo.uri amount equal to the price: pay, no paidZec", () => {
    expect(deriveDeal(withAmount(payBuyer, "0.05000000"), null, NOW)).toMatchObject({ card: "pay", paidZec: null });
  });

  it("a pay link without a readable amount: no payZec, not partial", () => {
    const d: DealDTO = { ...payBuyer, payTo: { ...payBuyer.payTo!, uri: "zcash:utest1PLACEHOLDERdealaddress?memo=S2VwaWwgNw" } };
    expect(deriveDeal(d, null, NOW)).toMatchObject({ card: "pay", payZec: null, paidZec: null, payUri: d.payTo!.uri });
  });

  it("seller with 0 < funded < price: the waiting card (it carries 'Kepil has … so far'), chip Partly paid", () => {
    const d: DealDTO = { ...seenSellerChannel, funded: { zat: "2500000", zec: "0.025" } };
    expect(deriveDeal(d, null, NOW)).toMatchObject({ key: "partial", card: "waitBuyer", paidZec: null });
  });

  it("fundingConfs: service 1, channel and username sales 3", () => {
    expect(deriveDeal(seenBuyer, null, NOW).fundingConfs).toBe(1);
    expect(deriveDeal(seenBuyerChannel, null, NOW).fundingConfs).toBe(3);
    const username: DealDTO = { ...seenBuyer, terms: { ...seenBuyer.terms, kind: "tg_username", assetRef: "@demo_name" } };
    expect(deriveDeal(username, null, NOW)).toMatchObject({ fundingConfs: 3, transfer: true });
  });

  it("payBySoon under 10 minutes, and once the time has passed", () => {
    expect(deriveDeal({ ...payBuyer, payBy: iso(NOW + 11 * 60_000) }, null, NOW).payBySoon).toBe(false);
    expect(deriveDeal({ ...payBuyer, payBy: iso(NOW + 9 * 60_000) }, null, NOW).payBySoon).toBe(true);
    expect(deriveDeal({ ...payBuyer, payBy: iso(NOW - 60_000) }, null, NOW).payBySoon).toBe(true);
    expect(deriveDeal({ ...payBuyer, payBy: null }, null, NOW).payBySoon).toBe(false);
    expect(deriveDeal({ ...heldBuyerService, payBy: iso(NOW + 60_000) }, null, NOW).payBySoon).toBe(false);
  });
});

describe("the bot step (§4.4a, D11)", () => {
  it("offered: the creator waits, the other side accepts in the bot", () => {
    expect(deriveDeal(botStepOfferedCreator, null, NOW).botStep).toBe("waitOther");
    expect(deriveDeal({ ...botStepOfferedCreator, role: "buyer" }, null, NOW).botStep).toBe("waitOther");
    expect(deriveDeal(botStepOfferedOther, null, NOW).botStep).toBe("accept");
    expect(deriveDeal({ ...botStepOfferedOther, role: "seller" }, null, NOW).botStep).toBe("accept");
  });

  it("in_progress: only a service's seller has a bot step (Delivered)", () => {
    expect(deriveDeal(botStepDeliver, null, NOW).botStep).toBe("deliver");
    expect(deriveDeal({ ...botStepDeliver, role: "buyer" }, null, NOW).botStep).toBeNull();
    expect(deriveDeal({ ...botStepDeliver, terms: sellerFunded.terms }, null, NOW).botStep).toBeNull();
  });

  it("delivered: only the buyer answers in the bot", () => {
    expect(deriveDeal(botStepVerdict, null, NOW).botStep).toBe("verdict");
    expect(deriveDeal({ ...botStepVerdict, role: "seller" }, null, NOW).botStep).toBeNull();
  });

  it("a channel sale's seller in hand-over follows the list, not a bot button", () => {
    expect(deriveDeal(handoverSeller, null, NOW)).toMatchObject({ card: "handover", botStep: null });
  });

  it("every other status has no bot step", () => {
    const steps = (["awaiting_payment", "funded", "awaiting_transfer", "verified", "disputed", "releasing", "released", "refunding", "refunded", "expired", "cancelled"] as DealStatus[])
      .flatMap((status) => (["buyer", "seller"] as const).map((role) => deriveDeal({ ...botStepDeliver, status, role, payTo: null }, null, NOW).botStep));
    expect(new Set(steps)).toEqual(new Set([null]));
  });
});

describe("the fast read after a simulated step (isRushing)", () => {
  const rush = { status: "awaiting_transfer" as const, until: 1_000 + DEMO_RUSH_FOR_MS };
  it("while the status is still the one the step left it in, and not after it runs out", () => {
    expect(DEMO_RUSH_MS).toBeLessThan(DEAL_POLL_MS.awaiting_transfer!);
    expect(isRushing(rush, "awaiting_transfer", 1_000)).toBe(true);
    expect(isRushing(rush, "verified", 1_000)).toBe(false);
    expect(isRushing(rush, "awaiting_transfer", rush.until)).toBe(false);
    expect(isRushing(null, "awaiting_transfer", 1_000)).toBe(false);
    expect(isRushing(rush, undefined, 1_000)).toBe(false);
  });
});

describe("demo controls (§4.15, D11)", () => {
  const demo = (d: DealDTO) => deriveDeal({ ...d, demo: true }, null, NOW).demoActions;

  it("only when the server says demo", () => {
    expect(demo(botStepOfferedOther)).toEqual(["accept", "decline"]);
    expect(demo(botStepOfferedCreator)).toEqual(["decline"]);
    expect(demo(botStepDeliver)).toEqual(["delivered"]);
    expect(demo(botStepVerdict)).toEqual(["confirm", "dispute"]);
  });

  it("nothing for the side that has nothing to do, even in demo", () => {
    expect(demo({ ...botStepDeliver, role: "buyer" })).toEqual([]);
    expect(demo({ ...botStepVerdict, role: "seller" })).toEqual([]);
    for (const d of [heldBuyerService, disputedBuyer, received, releasingSent, releasedSeller, refundedBuyer, cancelled, expired]) {
      expect(demo(d)).toEqual([]);
    }
  });

  it("simulates the payment and the channel hand-over, from either side (README judge quick start)", () => {
    expect(demo(payBuyer)).toEqual(["simulatePayment"]);
    expect(demo(waitSeller)).toEqual(["simulatePayment"]);
    expect(demo(handoverSeller)).toEqual(["simulateTransfer"]);
    expect(demo({ ...handoverSeller, role: "buyer" })).toEqual(["simulateTransfer"]);
    // All of the price is on the network: nothing left to simulate.
    expect(demo(seenBuyerChannel)).toEqual([]);
    expect(deriveDeal(payBuyer, null, NOW).demoActions).toEqual([]);
  });
});

describe("cards by status (§4.2)", () => {
  it("funded and in_progress → held; awaiting_transfer → handover", () => {
    expect(deriveDeal(sellerFunded, null, NOW)).toMatchObject({ key: "held", card: "held", confs: 4 });
    expect(deriveDeal(heldBuyerService, null, NOW).card).toBe("held");
    expect(deriveDeal(sellerAwaitingTransfer, null, NOW).card).toBe("handover");
  });

  it("a failed payout → payoutFailed, on releasing and on refunding", () => {
    expect(deriveDeal(payoutFailed, null, NOW)).toMatchObject({ key: "payoutDelayed", card: "payoutFailed" });
    const refund: DealDTO = { ...refundingBuyer, payout: { kind: "refund", status: "failed", zec: "0.05", txid: null } };
    expect(deriveDeal(refund, null, NOW)).toMatchObject({ key: "payoutDelayed", card: "payoutFailed" });
  });

  it("verified with a pending or sent payout still reads received", () => {
    for (const status of ["pending", "sent"] as const) {
      const d: DealDTO = { ...received, payout: { kind: "release", status, zec: "0.0495", txid: status === "sent" ? TXID : null } };
      expect(deriveDeal(d, null, NOW)).toMatchObject({ key: "received", card: "received" });
    }
  });

  it("payout sent and confirmed on releasing and refunding → payout", () => {
    for (const status of ["pending", "sent", "confirmed"] as const) {
      expect(deriveDeal({ ...releasingSent, payout: { ...releasingSent.payout!, status } }, null, NOW).card).toBe("payout");
      expect(deriveDeal({ ...refundingBuyer, payout: { ...refundingBuyer.payout!, status } }, null, NOW).card).toBe("payout");
    }
  });

  it("notes come from the latest delivered and disputed events", () => {
    const d: DealDTO = {
      ...disputedBuyer,
      timeline: [...disputedBuyer.timeline, ev("delivered", "2026-12-20T08:00:00Z", { note: "Second round sent" }), ev("disputed", "2026-12-20T09:00:00Z", { note: "Still one option" })],
    };
    expect(deriveDeal(d, null, NOW)).toMatchObject({ deliveredNote: "Second round sent", problemNote: "Still one option" });
    const blank: DealDTO = { ...disputedBuyer, timeline: [...disputedBuyer.timeline, ev("disputed", "2026-12-20T09:00:00Z", { note: "  " })] };
    expect(deriveDeal(blank, null, NOW).problemNote).toBeNull();
    expect(deriveDeal(payBuyer, null, NOW)).toMatchObject({ deliveredNote: null, problemNote: null });
  });

  it("confs: 10 − spendableInBlocks, clamped to 0..10, only while Kepil holds the deposit", () => {
    expect(deriveDeal({ ...heldBuyerService, spendableInBlocks: 0 }, null, NOW).confs).toBe(10);
    expect(deriveDeal({ ...heldBuyerService, spendableInBlocks: 10 }, null, NOW).confs).toBe(0);
    expect(deriveDeal({ ...heldBuyerService, spendableInBlocks: 14 }, null, NOW).confs).toBe(0);
    expect(deriveDeal({ ...heldBuyerService, spendableInBlocks: null }, null, NOW).confs).toBeNull();
    expect(deriveDeal({ ...releasedSeller, spendableInBlocks: 3 }, null, NOW).confs).toBeNull();
  });

  it("confs on the demo server count to 3 (apps/server/src/demo.ts tuneDemo)", () => {
    expect(spendConfsOf({ demo: true })).toBe(3);
    expect(spendConfsOf({ demo: false })).toBe(10);
    expect(deriveDeal({ ...heldBuyerService, demo: true, spendableInBlocks: 2 }, null, NOW).confs).toBe(1);
    expect(deriveDeal({ ...heldBuyerService, demo: true, spendableInBlocks: 0 }, null, NOW).confs).toBe(3);
  });

  it("acceptBySoon only while delivered, under 2 hours", () => {
    expect(deriveDeal({ ...botStepVerdict, acceptBy: iso(NOW + 2 * HOUR + 60_000) }, null, NOW).acceptBySoon).toBe(false);
    expect(deriveDeal({ ...botStepVerdict, acceptBy: iso(NOW + 2 * HOUR - 60_000) }, null, NOW).acceptBySoon).toBe(true);
    expect(deriveDeal({ ...botStepVerdict, acceptBy: null }, null, NOW).acceptBySoon).toBe(false);
    expect(deriveDeal({ ...disputedBuyer, acceptBy: iso(NOW + 60_000) }, null, NOW).acceptBySoon).toBe(false);
  });

  it("a refund's network fee: funded − payout.zec, only when above 0", () => {
    const fee: DealDTO = { ...refundingBuyer, payout: { ...refundingBuyer.payout!, zec: "0.0499" } };
    expect(deriveDeal(fee, null, NOW).networkFeeZec).toBe("0.0001");
    expect(deriveDeal(refundingBuyer, null, NOW).networkFeeZec).toBeNull();
    expect(deriveDeal({ ...releasingSent, payout: { ...releasingSent.payout!, zec: "0.04" } }, null, NOW).networkFeeZec).toBeNull();
  });

  it("poll groups follow §4.1", () => {
    const poll = (status: DealStatus) => deriveDeal({ ...payBuyer, status, payTo: null }, null, NOW).pollMs;
    for (const s of ["awaiting_payment", "verified", "releasing", "refunding"] as DealStatus[]) expect(poll(s)).toBe(3_000);
    for (const s of ["offered", "awaiting_transfer", "in_progress", "delivered", "disputed"] as DealStatus[]) expect(poll(s)).toBe(10_000);
    for (const s of ["expired", "cancelled"] as DealStatus[]) expect(poll(s)).toBe(60_000);
    for (const s of ["released", "refunded"] as DealStatus[]) expect(poll(s)).toBeNull();
  });
});

// ---------- the device memory, driven the way the page drives it (§4.1)

function memoryStorage(): MemoryStorage & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return { map, getItem: (k) => map.get(k) ?? null, setItem: (k, v) => void map.set(k, v), removeItem: (k) => void map.delete(k) };
}

/** The page's fetch step: the memory before this write is `prev`, then the DTO is written. */
function fetched(s: MemoryStorage, deal: DealDTO, now = NOW): DealView {
  const prev = readDealMemory(deal.id, deal.role, s);
  writeDealMemory(deal, s);
  return deriveDeal(deal, prev, now);
}

describe("device memory (§4.1)", () => {
  it("the key is qaqpa:deal:{id}:{role}, the same as the preview harness writes", () => {
    expect(dealMemoryKey(7, "buyer")).toBe("qaqpa:deal:7:buyer");
    expect(dealMemoryKey(7, "seller")).toBe(previewDealKey(7, "seller"));
  });

  it("stores only the last status: no token, address or amount", () => {
    const s = memoryStorage();
    writeDealMemory(payBuyer, s);
    expect([...s.map.entries()]).toEqual([["qaqpa:deal:7:buyer", JSON.stringify({ last: "awaiting_payment" })]]);
  });

  it("stored awaiting_payment + fetched in_progress (the reload after the wallet): live held, once", () => {
    const s = memoryStorage();
    const seed = memoryEntry({ kind: "deal", id: heldBuyerService.id, role: heldBuyerService.role }, "awaiting_payment");
    s.setItem(seed!.key, seed!.value); // what ?stored writes
    const first = fetched(s, heldBuyerService);
    expect(first.vault).toEqual({ state: "held", ghost: false, live: true, from: "buyer" });
    expect(readDealMemory(heldBuyerService.id, "buyer", s)).toEqual({ last: "in_progress" });
    expect(fetched(s, heldBuyerService).vault.live).toBe(false); // the next poll, or another reload
  });

  it("a visit that watches the whole deal: buyer pays, Kepil holds, releases", () => {
    const s = memoryStorage();
    const seq: [DealDTO, Partial<DealView>][] = [
      [payBuyer, { card: "pay", vault: { state: "buyer", ghost: false, live: false, from: null } }],
      [{ ...payBuyer, payTo: null, timeline: [...payBuyer.timeline, ev("payment_seen", "2026-12-19T11:41:00Z")] }, { card: "seen" }],
      [handoverBuyer, { card: "handover", vault: { state: "held", ghost: false, live: true, from: "buyer" } }],
      [handoverBuyer, { vault: HELD_STILL as DealView["vault"] }],
      [{ ...releasingSent, role: "buyer" }, { card: "payout", vault: HELD_STILL as DealView["vault"] }],
      [releasedBuyer, { card: "released", vault: { state: "released", ghost: false, live: true, from: "held" } }],
    ];
    for (const [deal, want] of seq) expect(fetched(s, { ...deal, id: 7, role: "buyer" })).toMatchObject(want);
  });

  it("each side of a deal has its own memory", () => {
    const s = memoryStorage();
    writeDealMemory(payBuyer, s);
    expect(readDealMemory(7, "seller", s)).toBeNull();
    writeDealMemory({ id: 7, role: "seller", status: "awaiting_payment" }, s);
    forgetDealMemory(7, "buyer", s);
    expect(readDealMemory(7, "buyer", s)).toBeNull();
    expect(readDealMemory(7, "seller", s)).toEqual({ last: "awaiting_payment" });
  });

  it("odd stored values read as no memory", () => {
    expect(parseDealMemory(null)).toBeNull();
    expect(parseDealMemory("")).toBeNull();
    expect(parseDealMemory("{")).toBeNull();
    expect(parseDealMemory("42")).toBeNull();
    expect(parseDealMemory(JSON.stringify({ last: "paid" }))).toBeNull();
    expect(parseDealMemory(JSON.stringify({ last: "toString" }))).toBeNull();
    expect(parseDealMemory(JSON.stringify({ last: "funded", token: "x" }))).toEqual({ last: "funded" });
  });

  it("storage that throws (private mode): no crash, no memory, no moment", () => {
    const broken: MemoryStorage = {
      getItem: () => {
        throw new Error("SecurityError");
      },
      setItem: () => {
        throw new Error("QuotaExceededError");
      },
      removeItem: () => {
        throw new Error("SecurityError");
      },
    };
    expect(() => writeDealMemory(heldBuyerService, broken)).not.toThrow();
    expect(() => forgetDealMemory(9, "buyer", broken)).not.toThrow();
    expect(readDealMemory(9, "buyer", broken)).toBeNull();
    expect(fetched(broken, heldBuyerService).vault.live).toBe(false);
  });

  it("no storage at all (the server, node): reads give null, writes do nothing", () => {
    expect(readDealMemory(7, "buyer")).toBeNull();
    expect(() => writeDealMemory(payBuyer)).not.toThrow();
    expect(() => forgetDealMemory(7, "buyer")).not.toThrow();
    expect(readDealMemory(7, "buyer", null)).toBeNull();
  });
});

describe("fixtureInLang: the preview's typed words and the language they are marked in", () => {
  const f = DEAL_FIXTURES["handover-seller"];
  const typed = { ...f, deal: { ...f.deal, terms: { ...f.deal.terms, lang: "ru" as const } } };
  it("puts the words in the page's language and says so in terms.lang (deal-head and deal-terms read it)", () => {
    const ru = fixtureInLang(typed, "ru").deal.terms;
    expect(ru.what).toMatch(/Канал @demo_channel/);
    expect(ru.lang).toBe("ru");
    const kk = fixtureInLang(typed, "kk").deal.terms;
    expect(kk.what).toMatch(/арнасы/);
    expect(kk.lang).toBe("kk");
    // The mocks say "ru" over English words: in English the words stay and terms.lang becomes "en".
    const en = fixtureInLang(typed, "en").deal.terms;
    expect(en.what).toBe(f.deal.terms.what);
    expect(en.lang).toBe("en");
  });
  it("leaves words it doesn't know in the deal's own language", () => {
    const own = { ...f, deal: { ...f.deal, terms: { ...f.deal.terms, what: "Своё описание", lang: "ru" as const } } };
    expect(fixtureInLang(own, "kk").deal.terms).toMatchObject({ what: "Своё описание", lang: "ru" });
    expect(fixtureInLang(own, "en")).toBe(own);
  });
});

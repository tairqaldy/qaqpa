import { describe, expect, it } from "vitest";
import type { DealDTO, DealEventDTO, DealEventType, DealStatus } from "@/lib/dto";
import { DEAL_TIMELINE_TABLES } from "@/lib/i18n/flow/deal-timeline";
import dealBuyerAwaiting from "@/mocks/deal-buyer-awaiting-payment.json";
import dealBuyerDelivered from "@/mocks/deal-buyer-delivered.json";
import dealBuyerDisputed from "@/mocks/deal-buyer-disputed.json";
import dealBuyerRefunded from "@/mocks/deal-buyer-refunded.json";
import dealSellerAwaitingTransfer from "@/mocks/deal-seller-awaiting-transfer.json";
import dealSellerReleased from "@/mocks/deal-seller-released.json";
import {
  DEAL_EVENT_TYPES,
  DEAL_NOTES,
  dealEventNote,
  dealEventRows,
  dealSteps,
  FINAL_DEAL_STATUSES,
  offerClosesAt,
  OFFER_CLOSE_LEAD_MS,
  type DealSteps,
} from "./deal-steps";

const as = (m: unknown) => m as DealDTO;
const ev = (type: DealEventType, at: string, extra: Partial<DealEventDTO> = {}): DealEventDTO => ({ at, type, ...extra });
const ZERO = { zat: "0", zec: "0" };
const TXID = "e06a17d994250c6aed7d88694ef6a1628a8dd0cba65078877002fa1bb0481483";

const delivered = as(dealBuyerDelivered); // service, buyer, delivered
const disputedService = as(dealBuyerDisputed);
const channelAwaiting = as(dealBuyerAwaiting); // tg_channel, buyer, awaiting_payment
const channelTransfer = as(dealSellerAwaitingTransfer); // tg_channel, seller, awaiting_transfer
const channelReleased = as(dealSellerReleased);
const channelRefunded = as(dealBuyerRefunded);

const before = (d: DealDTO, type: DealEventType) => d.timeline.slice(0, d.timeline.findIndex((e) => e.type === type));

/** The service deal of the mocks while Kepil holds it (§4.14 held-buyer-service). */
const heldService: DealDTO = { ...delivered, status: "in_progress", acceptBy: null, spendableInBlocks: 6, timeline: before(delivered, "delivered") };

const keys = (s: DealSteps) => s.next.map((n) => n.key);
const dues = (s: DealSteps) => s.next.map((n) => n.due?.kind ?? null);

describe("dealSteps · service", () => {
  it("offered: Accepted → Paid into Kepil → Delivered → Received → Released; Accepted is due 2 h 30 min before the deadline", () => {
    const offered: DealDTO = { ...heldService, status: "offered", myAddress: null, payTo: null, payBy: null, funded: ZERO, timeline: [ev("offered", "2026-12-19T13:00:00Z")] };
    const s = dealSteps(offered);
    expect(keys(s)).toEqual(["accepted", "paid", "delivered", "received", "released"]);
    expect(s.next[0].due).toEqual({ kind: "by", at: new Date(Date.parse(offered.terms.deliverBy) - OFFER_CLOSE_LEAD_MS).toISOString() });
    // payBy isn't known before acceptance: no due on "Paid into Kepil".
    expect(s.next[1].due).toBeNull();
    expect(s.current?.key).toBe("accept.you");
    expect(dealSteps({ ...offered, myAddress: "utest1x" }).current?.key).toBe("accept.seller");
    expect(dealSteps({ ...offered, role: "seller", myAddress: "utest1x" }).current?.key).toBe("accept.buyer");
  });

  it("awaiting payment: Paid by payBy, then Delivered, Received, Released; the current row follows the money", () => {
    const awaiting: DealDTO = {
      ...heldService,
      status: "awaiting_payment",
      payBy: "2026-12-19T14:05:00Z",
      funded: ZERO,
      payTo: { address: "utest1pay", uri: `zcash:utest1pay?amount=${heldService.price.zec}`, memo: "Kepil 1" },
      timeline: [ev("offered", "2026-12-19T13:00:00Z"), ev("accepted", "2026-12-19T13:05:00Z")],
    };
    const s = dealSteps(awaiting);
    expect(keys(s)).toEqual(["paid", "delivered", "received", "released"]);
    expect(s.next[0].due).toEqual({ kind: "by", at: "2026-12-19T14:05:00Z" });
    expect(s.current?.key).toBe("pay.you");
    expect(dealSteps({ ...awaiting, role: "seller", payTo: null }).current?.key).toBe("pay.buyer");
    const seen = { ...awaiting, payTo: null, timeline: [...awaiting.timeline, ev("payment_seen", "2026-12-19T13:09:00Z")] };
    expect(dealSteps(seen).current?.key).toBe("confirm.one");
    const half = { ...awaiting, payTo: { ...awaiting.payTo!, uri: "zcash:utest1pay?amount=0.025" }, timeline: seen.timeline };
    expect(dealSteps(half).current?.key).toBe("rest");
  });

  it("held (held-buyer-service): future rows Delivered, Received, Released with their due texts; the current row is the work", () => {
    const s = dealSteps(heldService);
    expect(keys(s)).toEqual(["delivered", "received", "released"]);
    expect(s.next).toEqual([
      { key: "delivered", due: { kind: "by", at: heldService.terms.deliverBy } },
      { key: "received", due: { kind: "auto48" } },
      { key: "released", due: { kind: "confs" } },
    ]);
    expect(s.current).toEqual({ key: "work.seller", sub: null });
    expect(dealSteps({ ...heldService, role: "seller" }).current?.key).toBe("work.you");
  });

  it("delivered: Received auto on acceptBy, then Released", () => {
    const s = dealSteps(delivered);
    expect(s.next).toEqual([
      { key: "received", due: { kind: "autoOn", at: delivered.acceptBy } },
      { key: "released", due: { kind: "confs" } },
    ]);
    expect(s.current?.key).toBe("answer.you");
    expect(dealSteps({ ...delivered, role: "seller" }).current?.key).toBe("answer.buyer");
  });

  it("received and releasing: one row, Released; after the deposit confirmations, then final at 1 confirmation once sent", () => {
    const verified: DealDTO = { ...delivered, status: "verified", payout: null, timeline: [...delivered.timeline, ev("buyer_accepted", "2026-12-20T06:00:00Z")] };
    expect(dealSteps(verified)).toEqual({ current: { key: "prepare.release", sub: null }, next: [{ key: "released", due: { kind: "confs" } }] });
    const sent: DealDTO = {
      ...verified,
      status: "releasing",
      payout: { kind: "release", status: "sent", zec: "0.0495", txid: TXID },
      timeline: [...verified.timeline, ev("release_sent", "2026-12-20T06:20:00Z", { txid: TXID })],
    };
    expect(dealSteps(sent)).toEqual({ current: { key: "onWay.release", sub: null }, next: [{ key: "released", due: { kind: "final1" } }] });
  });
});

describe("dealSteps · channel sale", () => {
  it("awaiting payment: Paid into Kepil → Handed over → Released; seen waits for 3 confirmations", () => {
    const s = dealSteps(channelAwaiting);
    expect(keys(s)).toEqual(["paid", "handedOver", "released"]);
    expect(dues(s)).toEqual(["by", "by", "confs"]);
    expect(s.next[0].due).toEqual({ kind: "by", at: channelAwaiting.payBy });
    expect(s.next[1].due).toEqual({ kind: "by", at: channelAwaiting.terms.deliverBy });
    const seen: DealDTO = { ...channelAwaiting, payTo: null, timeline: [...channelAwaiting.timeline, ev("payment_seen", "2026-12-19T11:27:00Z")] };
    expect(dealSteps(seen).current?.key).toBe("confirm.three");
    expect(dealSteps({ ...seen, role: "seller" }).current?.key).toBe("confirm.three");
  });

  it("offered: Accepted → Paid into Kepil → Handed over → Released", () => {
    const offered: DealDTO = { ...channelAwaiting, status: "offered", payTo: null, payBy: null, myAddress: null, timeline: [ev("offered", "2026-12-19T11:20:00Z")] };
    expect(keys(dealSteps(offered))).toEqual(["accepted", "paid", "handedOver", "released"]);
  });

  it("hand-over: Handed over by deliverBy, then Released; the current row says the bot checks", () => {
    const s = dealSteps(channelTransfer);
    expect(s.next).toEqual([
      { key: "handedOver", due: { kind: "by", at: channelTransfer.terms.deliverBy } },
      { key: "released", due: { kind: "confs" } },
    ]);
    expect(s.current).toEqual({ key: "handover.you", sub: "botChecks" });
    expect(dealSteps({ ...channelTransfer, role: "buyer" }).current).toEqual({ key: "handover.seller", sub: "botChecks" });
    // A username sale (not offered by the bot; still renders).
    const username: DealDTO = { ...channelTransfer, terms: { ...channelTransfer.terms, kind: "tg_username", acceptance: "bot_username_check" } };
    expect(dealSteps(username).current).toEqual({ key: "username.you", sub: null });
    expect(keys(dealSteps(username))).toEqual(["handedOver", "released"]);
  });

  it("funded (the step before awaiting_transfer) reads like the hand-over", () => {
    expect(keys(dealSteps({ ...channelTransfer, status: "funded" }))).toEqual(["handedOver", "released"]);
  });
});

describe("dealSteps · disputed, payouts and final states", () => {
  it("a disputed deal ends its future list with one row: The operator decides (release or refund), and has no current row", () => {
    for (const d of [disputedService, { ...channelTransfer, status: "disputed" as DealStatus }]) {
      expect(dealSteps(d)).toEqual({ current: null, next: [{ key: "operator", due: { kind: "choice" } }] });
    }
  });

  it("a failed payout: the operator retries, then Released or Refunded", () => {
    const failed: DealDTO = { ...channelReleased, status: "releasing", payout: { kind: "release", status: "failed", zec: "0.0495", txid: null } };
    expect(dealSteps(failed)).toEqual({ current: { key: "retry.release", sub: null }, next: [{ key: "released", due: null }] });
    const refund: DealDTO = { ...channelRefunded, status: "refunding", payout: { kind: "refund", status: "failed", zec: "0.05", txid: null } };
    expect(dealSteps(refund).current?.key).toBe("retry.refund");
    expect(keys(dealSteps(refund))).toEqual(["refunded"]);
  });

  it("refunding: one row, Refunded", () => {
    const pending: DealDTO = { ...channelRefunded, status: "refunding", payout: { kind: "refund", status: "pending", zec: "0.05", txid: null }, timeline: before(channelRefunded, "refund_sent") };
    expect(dealSteps(pending)).toEqual({ current: { key: "prepare.refund", sub: null }, next: [{ key: "refunded", due: { kind: "confs" } }] });
  });

  it("a deposit that is already deep enough (spendableInBlocks 0): the payout goes out now, final at 1 confirmation", () => {
    const pending: DealDTO = { ...channelRefunded, status: "refunding", spendableInBlocks: 0, payout: { kind: "refund", status: "pending", zec: "0.05", txid: null }, timeline: before(channelRefunded, "refund_sent") };
    expect(dealSteps(pending).next).toEqual([{ key: "refunded", due: { kind: "final1" } }]);
    expect(dealSteps({ ...pending, spendableInBlocks: 2 }).next).toEqual([{ key: "refunded", due: { kind: "confs" } }]);
    const verified: DealDTO = { ...delivered, status: "verified", spendableInBlocks: 0, payout: null };
    expect(dealSteps(verified).next).toEqual([{ key: "released", due: { kind: "final1" } }]);
    expect(dealSteps({ ...heldService, spendableInBlocks: 0 }).next.at(-1)).toEqual({ key: "released", due: { kind: "final1" } });
  });

  it("final states have no future rows and no current row", () => {
    for (const status of FINAL_DEAL_STATUSES) {
      for (const base of [heldService, channelTransfer]) {
        expect(dealSteps({ ...base, status })).toEqual({ current: null, next: [] });
      }
    }
    expect(dealSteps(channelReleased)).toEqual({ current: null, next: [] });
    expect(dealSteps(channelRefunded)).toEqual({ current: null, next: [] });
  });
});

describe("dealEventRows", () => {
  it("keeps every event in the server's order, with stable ids", () => {
    const rows = dealEventRows(channelReleased);
    expect(rows.map((r) => r.type)).toEqual(channelReleased.timeline.map((e) => e.type));
    expect(rows.map((r) => r.id)).toEqual(channelReleased.timeline.map((e) => `event:${e.type}:${e.at}`));
  });

  it("carries the txid of payouts and refunds, and the amounts that moved", () => {
    const deal: DealDTO = {
      ...channelReleased,
      payout: { kind: "release", status: "confirmed", zec: "0.0495", txid: TXID },
      timeline: channelReleased.timeline.map((e) => (e.txid ? { ...e, txid: TXID } : e)),
    };
    const rows = dealEventRows(deal);
    const by = (type: DealEventType) => rows.find((r) => r.type === type)!;
    expect(by("release_sent")).toMatchObject({ txid: TXID, amount: "0.0495" });
    expect(by("released")).toMatchObject({ txid: TXID, amount: null });
    expect(by("funded").amount).toBe(deal.funded.zec);
    expect(by("offered")).toMatchObject({ txid: null, amount: null, note: null });
    // Nothing held yet: no amount on a funded row.
    expect(dealEventRows({ ...deal, funded: ZERO }).find((r) => r.type === "funded")!.amount).toBeNull();
  });

  it("maps the server's notes to sentence keys and keeps the seller's own words as written", () => {
    const deal: DealDTO = {
      ...channelTransfer,
      timeline: [
        ...channelTransfer.timeline,
        ev("owner_checked", "2026-12-19T11:52:00Z", { note: "new owner: buyer" }),
        ev("disputed", "2026-12-20T15:00:00Z", { note: "seller still an admin at the deadline" }),
        ev("cancelled", "2026-12-20T15:01:00Z", { note: "Deadline too close to accept" }),
        ev("expired", "2026-12-20T15:02:00Z", { note: "ownership didn't move by the deadline" }),
        ev("delivered", "2026-12-20T15:03:00Z", { note: "simulated" }),
        ev("delivered", "2026-12-20T15:04:00Z", { note: "   " }),
      ],
    };
    const notes = dealEventRows(deal).map((r) => r.note);
    expect(notes.slice(-6)).toEqual([
      { kind: "known", key: "ownerBuyer" },
      { kind: "known", key: "sellerAdmin" },
      { kind: "known", key: "tooClose" },
      { kind: "text", text: "ownership didn't move by the deadline" },
      // A delivery note is the seller's: never read as a server note.
      { kind: "text", text: "simulated" },
      null,
    ]);
    expect(dealEventNote("disputed", "bot removed")).toEqual({ kind: "known", key: "botRemoved" });
    expect(dealEventNote("disputed", "Buyer: only one option was delivered")).toEqual({ kind: "text", text: "Buyer: only one option was delivered" });
    expect(dealEventNote("funded", undefined)).toBeNull();
  });

  it("skips an event type it doesn't know", () => {
    const deal = { ...channelTransfer, timeline: [...channelTransfer.timeline, { at: "2026-12-20T00:00:00Z", type: "payout_retry" as DealEventType }] };
    expect(dealEventRows(deal)).toHaveLength(channelTransfer.timeline.length);
  });
});

describe("words", () => {
  it("every event, step, due, current step and note has a label in EN, RU and KK", () => {
    for (const table of Object.values(DEAL_TIMELINE_TABLES)) {
      for (const type of DEAL_EVENT_TYPES) expect(table.events[type]).toBeTruthy();
      for (const key of Object.values(DEAL_NOTES).flatMap((m) => Object.values(m ?? {}))) expect(table.notes[key]).toBeTruthy();
      for (const status of ["offered", "awaiting_payment", "funded", "in_progress", "awaiting_transfer", "delivered", "verified", "releasing", "refunding"] as DealStatus[]) {
        for (const role of ["buyer", "seller"] as const) {
          for (const base of [heldService, channelTransfer]) {
            const s = dealSteps({ ...base, status, role });
            if (s.current) {
              const value = s.current.key.split(".").reduce<unknown>((o, k) => (o as Record<string, unknown>)?.[k], table.now);
              expect(typeof value).toBe("string");
            }
            for (const n of s.next) {
              expect(table.steps[n.key]).toBeTruthy();
              if (n.due) expect(table.due[n.due.kind]).toBeTruthy();
            }
          }
        }
      }
    }
  });

  it("the offer closes 2 h 30 min before the deadline", () => {
    expect(offerClosesAt("2026-12-20T15:00:00Z")).toBe("2026-12-20T12:30:00.000Z");
    expect(offerClosesAt("not a date")).toBeNull();
  });
});

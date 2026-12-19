import { describe, expect, it } from "vitest";
import type { DealDTO, PassDTO } from "@/lib/dto";
import { makeT } from "@/lib/i18n/core";
import { STATES_TABLES, states } from "@/lib/i18n/flow/states";
import dealBuyerAwaiting from "@/mocks/deal-buyer-awaiting-payment.json";
import dealSellerReleased from "@/mocks/deal-seller-released.json";
import passSeen from "@/mocks/pass-seen.json";
import {
  DEAL_KEYS,
  DEAL_KEY_OF_STATUS,
  PASS_KEYS,
  dealLook,
  statusView,
  uriAmount,
  zecToZat,
  YOURE_IN_MS,
  type DealStatusKey,
  type PassStatusKey,
} from "./status";

// ---------- fixtures built on mocks/*.json with overrides

const basePass = passSeen as unknown as PassDTO;
const confirmed = { at: "2026-12-19T11:31:00Z", zec: "0.00632766", kzt: "2000.00", confirmations: 3, simulated: false };
const unconfirmed = { ...confirmed, at: "2026-12-19T12:10:00Z", confirmations: 0 };
const pass = (o: Partial<PassDTO>): PassDTO => ({ ...basePass, payments: [], ...o });

const baseDeal = dealBuyerAwaiting as unknown as DealDTO;
const deal = (o: Partial<DealDTO>): DealDTO => ({ ...baseDeal, ...o });
const seenEvent = { at: "2026-12-19T11:27:00Z", type: "payment_seen" as const };
const payTo = (amount: string) => ({ ...baseDeal.payTo!, uri: `zcash:utest1PLACEHOLDERdealaddress?amount=${amount}&memo=S2VwaWwgNw` });

const t = { en: makeT(states, "en"), ru: makeT(states, "ru"), kk: makeT(states, "kk") };
/** EN, RU and KK words of a key, to check against the tables of §1.1. */
const words = (textKey: `pass.${PassStatusKey}` | `deal.${DealStatusKey}`) => [t.en(textKey), t.ru(textKey), t.kk(textKey)];

// ---------- §1.1.1 Pass: one test per row

describe("statusView pass (§1.1.1)", () => {
  it("awaiting: status awaiting with no unconfirmed payment → Waiting for payment, live", () => {
    const v = statusView("pass", pass({ status: "awaiting" }));
    expect(v).toMatchObject({ key: "awaiting", tone: "live", icon: "dot", textKey: "pass.awaiting" });
    expect(words(v.textKey)).toEqual(["Waiting for payment", "Ждём оплату", "Төлем күтілуде"]);
  });

  it("seen: status seen, or partial / grace / expired with an unconfirmed payment newer than arrival; active only when watched", () => {
    expect(statusView("pass", pass({ status: "seen", payments: [unconfirmed] })).key).toBe("seen");
    expect(statusView("pass", pass({ status: "awaiting", payments: [unconfirmed] })).key).toBe("seen");
    for (const status of ["partial", "grace", "expired"] as const) {
      expect(statusView("pass", pass({ status, payments: [confirmed, unconfirmed] })).key).toBe("seen");
    }
    const arrived = Date.parse("2026-12-19T12:00:00Z");
    // a renewal paid while the page was open
    expect(statusView("pass", pass({ status: "active", payments: [confirmed, unconfirmed] }), { since: arrived }).key).toBe("seen");
    // an unconfirmed payment from before this visit doesn't count
    const stale = { ...unconfirmed, at: "2026-12-19T11:50:00Z" };
    expect(statusView("pass", pass({ status: "partial", payments: [stale] }), { since: arrived }).key).toBe("partial");
    expect(statusView("pass", pass({ status: "active", payments: [confirmed, stale] }), { since: arrived }).key).toBe("active");
    const v = statusView("pass", pass({ status: "seen", payments: [unconfirmed] }));
    expect(v).toMatchObject({ tone: "live", icon: "dot" });
    expect(words(v.textKey)).toEqual(["Payment seen", "Платёж виден", "Төлем табылды"]);
  });

  it("partial: status partial with no unconfirmed payment → Partly paid, attention + AlertCircle", () => {
    const v = statusView("pass", pass({ status: "partial", payments: [confirmed] }));
    expect(v).toMatchObject({ key: "partial", tone: "attention", icon: "alert" });
    expect(words(v.textKey)).toEqual(["Partly paid", "Оплачено частично", "Жартылай төленді"]);
  });

  it("youreIn: active or grace after a paying status this visit (justIn) → You're in, money; RU «Доступ открыт»", () => {
    const v = statusView("pass", pass({ status: "active", payments: [confirmed] }), { justIn: true });
    expect(v).toMatchObject({ key: "youreIn", tone: "money", icon: "check" });
    expect(words(v.textKey)).toEqual(["You're in", "Доступ открыт", "Қосылдыңыз"]);
    expect(statusView("pass", pass({ status: "grace" }), { justIn: true }).key).toBe("youreIn");
    // a time holds it for 10 minutes, then it settles to Active
    const seenAt = Date.parse("2026-12-19T12:00:00Z");
    expect(statusView("pass", pass({ status: "active" }), { justIn: seenAt, now: seenAt + YOURE_IN_MS - 1 }).key).toBe("youreIn");
    expect(statusView("pass", pass({ status: "active" }), { justIn: seenAt, now: seenAt + YOURE_IN_MS }).key).toBe("active");
    // justIn never turns a pass that isn't active or grace into You're in
    expect(statusView("pass", pass({ status: "expired" }), { justIn: true }).key).toBe("expired");
  });

  it("active: active on arrival → Active, neutral + Check (an old unconfirmed payment doesn't change it)", () => {
    const v = statusView("pass", pass({ status: "active", payments: [confirmed] }));
    expect(v).toMatchObject({ key: "active", tone: "neutral", icon: "check" });
    expect(words(v.textKey)).toEqual(["Active", "Активен", "Белсенді"]);
    expect(statusView("pass", pass({ status: "active", payments: [confirmed, unconfirmed] })).key).toBe("active");
  });

  it("grace: status grace → Grace period, attention + Clock", () => {
    const v = statusView("pass", pass({ status: "grace", payments: [confirmed] }));
    expect(v).toMatchObject({ key: "grace", tone: "attention", icon: "clock" });
    expect(words(v.textKey)).toEqual(["Grace period", "Льготный период", "Жеңілдік кезеңі"]);
  });

  it("expired: status expired → Expired, neutral", () => {
    const v = statusView("pass", pass({ status: "expired", payments: [confirmed] }));
    expect(v).toMatchObject({ key: "expired", tone: "neutral", icon: null });
    expect(words(v.textKey)).toEqual(["Expired", "Истёк", "Мерзімі өтті"]);
  });

  it("the stepper reads Send · Payment seen · You're in", () => {
    const steps = (l: "en" | "ru" | "kk") => [t[l]("steps.send"), t[l]("steps.seen"), t[l]("steps.in")].join(" · ");
    expect(steps("en")).toBe("Send · Payment seen · You're in");
    expect(steps("ru")).toBe("Оплата · Платёж виден · Доступ открыт");
    expect(steps("kk")).toBe("Төлем · Төлем табылды · Қосылдыңыз");
  });
});

// ---------- §1.1.2 Deal: one test per row

describe("statusView deal (§1.1.2)", () => {
  it("offered → Offered, live", () => {
    const v = statusView("deal", deal({ status: "offered", payTo: null }));
    expect(v).toMatchObject({ key: "offered", tone: "live", icon: "dot" });
    expect(words(v.textKey)).toEqual(["Offered", "Предложена", "Ұсынылды"]);
  });

  it("awaitingPayment: awaiting_payment with no payment_seen event → Waiting for payment, live", () => {
    const v = statusView("deal", deal({}));
    expect(v).toMatchObject({ key: "awaitingPayment", tone: "live" });
    expect(words(v.textKey)).toEqual(["Waiting for payment", "Ждём оплату", "Төлем күтілуде"]);
    expect(statusView("deal", deal({ role: "seller", payTo: null })).key).toBe("awaitingPayment");
  });

  it("seen: a payment_seen event and not partial, incl. a channel sale between 1 and 3 confirmations with payTo null", () => {
    const channelSeen = deal({ payTo: null, timeline: [...baseDeal.timeline, seenEvent] });
    expect(channelSeen.terms.kind).toBe("tg_channel");
    expect(statusView("deal", channelSeen)).toMatchObject({ key: "seen", tone: "live" });
    expect(statusView("deal", { ...channelSeen, role: "seller" }).key).toBe("seen");
    // the buyer's payTo turns null once nothing is left to pay at 0+ confirmations
    expect(statusView("deal", deal({ payTo: null })).key).toBe("seen");
    expect(words(statusView("deal", channelSeen).textKey)).toEqual(["Payment seen", "Платёж виден", "Төлем табылды"]);
  });

  it("partial: buyer from the payTo.uri amount below price.zec; seller from 0 < funded < price", () => {
    // 0.03 of 0.05 is on chain at 0+ confirmations, so the URI asks for the remaining 0.02
    const buyer = deal({ payTo: payTo("0.02"), timeline: [...baseDeal.timeline, seenEvent] });
    expect(statusView("deal", buyer)).toMatchObject({ key: "partial", tone: "attention", icon: "alert" });
    expect(statusView("deal", deal({ payTo: payTo("0.05") })).key).toBe("awaitingPayment");
    // compared in zatoshi, never as floats
    expect(statusView("deal", deal({ payTo: payTo("0.04999999") })).key).toBe("partial");
    const seller = deal({ role: "seller", payTo: null, funded: { zat: "3000000", zec: "0.03" } });
    expect(statusView("deal", seller).key).toBe("partial");
    expect(statusView("deal", { ...seller, funded: { zat: "0", zec: "0" } }).key).toBe("awaitingPayment");
    expect(words(statusView("deal", buyer).textKey)).toEqual(["Partly paid", "Оплачено частично", "Жартылай төленді"]);
  });

  it("held: funded, awaiting_transfer and in_progress → Held by Kepil, neutral + Lock", () => {
    for (const status of ["funded", "awaiting_transfer", "in_progress"] as const) {
      expect(statusView("deal", deal({ status, payTo: null }))).toMatchObject({ key: "held", tone: "neutral", icon: "lock" });
    }
    expect(words("deal.held")).toEqual(["Held by Kepil", "Деньги у Kepil", "Ақша Kepil-де"]);
  });

  it("delivered → Delivered, live", () => {
    expect(statusView("deal", deal({ status: "delivered", payTo: null }))).toMatchObject({ key: "delivered", tone: "live" });
    expect(words("deal.delivered")).toEqual(["Delivered", "Передано", "Тапсырылды"]);
  });

  it("disputed → Problem reported, attention + AlertCircle (never red)", () => {
    expect(statusView("deal", deal({ status: "disputed", payTo: null }))).toMatchObject({ key: "disputed", tone: "attention", icon: "alert" });
    expect(words("deal.disputed")).toEqual(["Problem reported", "Есть проблема", "Мәселе бар"]);
  });

  it("received: verified → Received, neutral + Check, also while the payout is pending or sent", () => {
    expect(statusView("deal", deal({ status: "verified", payTo: null }))).toMatchObject({ key: "received", tone: "neutral", icon: "check" });
    for (const s of ["pending", "sent"] as const) {
      const payout = { kind: "release" as const, status: s, zec: "0.0495", txid: null };
      expect(statusView("deal", deal({ status: "verified", payTo: null, payout })).key).toBe("received");
    }
    expect(words("deal.received")).toEqual(["Received", "Получено", "Алынды"]);
  });

  it("releasing → Releasing, live (also once the payout is confirmed but the status hasn't moved yet)", () => {
    expect(statusView("deal", deal({ status: "releasing", payTo: null }))).toMatchObject({ key: "releasing", tone: "live" });
    const payout = { kind: "release" as const, status: "confirmed" as const, zec: "0.0495", txid: "e06a17d9" };
    expect(statusView("deal", deal({ status: "releasing", payTo: null, payout })).key).toBe("releasing");
    expect(words("deal.releasing")).toEqual(["Releasing", "Выплачиваем", "Аударылуда"]);
  });

  it("payoutDelayed: payout failed, whatever the status → Payout delayed, danger + AlertTriangle", () => {
    for (const status of ["releasing", "refunding", "verified", "released"] as const) {
      const payout = { kind: "release" as const, status: "failed" as const, zec: "0.0495", txid: null };
      expect(statusView("deal", deal({ status, payTo: null, payout }))).toMatchObject({ key: "payoutDelayed", tone: "danger", icon: "warning" });
    }
    expect(words("deal.payoutDelayed")).toEqual(["Payout delayed", "Выплата задерживается", "Төлем кешікті"]);
  });

  it("released → Released: money for the seller, neutral + Check for the buyer and the operator", () => {
    const released = dealSellerReleased as unknown as DealDTO;
    expect(statusView("deal", released)).toMatchObject({ key: "released", tone: "money", icon: "check" });
    expect(statusView("deal", { ...released, role: "buyer" })).toMatchObject({ key: "released", tone: "neutral", icon: "check" });
    expect(statusView("deal", { status: "released" })).toMatchObject({ tone: "neutral", icon: "check" });
    expect(words("deal.released")).toEqual(["Released", "Выплачено", "Аударылды"]);
  });

  it("refunding → Refunding, live", () => {
    expect(statusView("deal", deal({ status: "refunding", payTo: null }))).toMatchObject({ key: "refunding", tone: "live" });
    expect(words("deal.refunding")).toEqual(["Refunding", "Возвращаем", "Қайтарылуда"]);
  });

  it("refunded → Refunded: money for the buyer, neutral for the seller", () => {
    expect(statusView("deal", deal({ status: "refunded", payTo: null }))).toMatchObject({ key: "refunded", tone: "money", icon: "check" });
    expect(statusView("deal", deal({ status: "refunded", role: "seller", payTo: null }))).toMatchObject({ tone: "neutral", icon: null });
    expect(words("deal.refunded")).toEqual(["Refunded", "Возвращено", "Қайтарылды"]);
  });

  it("expired → Expired, neutral", () => {
    expect(statusView("deal", deal({ status: "expired", payTo: null }))).toMatchObject({ key: "expired", tone: "neutral", icon: null });
    expect(words("deal.expired")).toEqual(["Expired", "Истекла", "Мерзімі өтті"]);
  });

  it("cancelled → Cancelled, neutral; never Declined", () => {
    expect(statusView("deal", deal({ status: "cancelled", payTo: null }))).toMatchObject({ key: "cancelled", tone: "neutral" });
    expect(words("deal.cancelled")).toEqual(["Cancelled", "Отменена", "Тоқтатылды"]);
    const all = JSON.stringify(STATES_TABLES);
    expect(all).not.toMatch(/Declined|Отклонена/);
  });

  it("the operator's list (AdminDealRow, status only): verified reads Received, releasing reads Releasing", () => {
    expect(statusView("deal", { status: "verified" }).key).toBe("received");
    expect(statusView("deal", { status: "releasing" }).key).toBe("releasing");
    expect(statusView("deal", { status: "awaiting_payment" }).key).toBe("awaitingPayment");
    for (const [status, key] of Object.entries(DEAL_KEY_OF_STATUS)) {
      expect(statusView("deal", { status: status as DealDTO["status"] }).key).toBe(key);
    }
  });
});

// ---------- helpers and the dictionary

describe("money helpers", () => {
  it("reads the ZIP-321 amount and converts it to zatoshi exactly", () => {
    expect(uriAmount("zcash:utest1abc?amount=0.02&memo=xyz")).toBe("0.02");
    expect(uriAmount("zcash:utest1abc?memo=xyz&amount=1.5")).toBe("1.5");
    expect(uriAmount("zcash:utest1abc?memo=xyz")).toBeNull();
    expect(zecToZat("0.05")).toBe(BigInt(5_000_000));
    expect(zecToZat("0.00632766")).toBe(BigInt(632_766));
    expect(zecToZat("12")).toBe(BigInt(1_200_000_000));
    expect(zecToZat("0.1.2")).toBeNull();
  });
});

describe("lib/i18n/flow/states.ts", () => {
  type Tree = { [k: string]: string | Tree };
  const paths = (o: Tree, p = ""): string[] =>
    Object.entries(o).flatMap(([k, v]) => (typeof v === "string" ? [p + k] : paths(v, `${p}${k}.`)));
  const value = (o: Tree, path: string) => path.split(".").reduce<string | Tree | undefined>((c, k) => (c && typeof c === "object" ? c[k] : undefined), o);

  it("RU and KK have every key of EN, each a non-empty string (nothing falls back)", () => {
    const keys = paths(STATES_TABLES.en as unknown as Tree);
    for (const lang of ["ru", "kk"] as const) {
      expect(paths(STATES_TABLES[lang] as unknown as Tree).sort()).toEqual([...keys].sort());
      for (const k of keys) {
        const v = value(STATES_TABLES[lang] as unknown as Tree, k);
        expect(typeof v === "string" && v.trim().length > 0, `${lang} ${k}`).toBe(true);
      }
    }
  });

  it("has words for every pass and deal key, and the looks cover every key", () => {
    for (const k of PASS_KEYS) expect(t.en(`pass.${k}`)).not.toBe(`pass.${k}`);
    for (const k of DEAL_KEYS) {
      expect(t.kk(`deal.${k}`)).not.toBe(`deal.${k}`);
      expect(dealLook(k).tone).toMatch(/^(neutral|live|attention|money|danger)$/);
    }
  });

  it("twelve month names in each language", () => {
    for (const l of ["en", "ru", "kk"] as const) expect(t[l]("clock.months").split(" ")).toHaveLength(12);
  });
});

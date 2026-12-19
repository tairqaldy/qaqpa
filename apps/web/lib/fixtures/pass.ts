// Pass page fixtures (.loop/web/flow-spec.md §3.18, §1.6, D9, D14; job P7). Plain data and pure helpers: no
// React, no storage, no network. The preview route app/(public)/styleguide/flow/pass/[fixture]/page.tsx renders
// PassScreen from these; the view-model tests may import them too.
//
// Each fixture starts from a mocks/pass-*.json file (never edited) and overrides what its row of §3.18 asks
// for. Shared overrides, so every screen reads like a real one:
//   - the address is a full-length testnet Unified Address (the mocks carry a short placeholder), so the
//     AddressField wraps as it does live (§3.18 12b);
//   - an open pass's telegramUrl is the bot's /start link (getPassDTO), not the mock's channel placeholder;
//   - times sit around one frozen clock, FIXTURE_NOW (19 Dec 2026, 20:00 in Almaty): the price hold has
//     29:41 left (03:59 on awaiting-hold-ending), a payment seen 40 s ago is at 0 confirmations, a pass that
//     just opened was paid 90 s ago at 1 confirmation.

import type { PassDTO, PassStatus, PaymentDTO, PlanDTO, QuoteDTO } from "@/lib/dto";
import type { PassMemory } from "@/lib/flow/pass-memory";
import { zatToZec } from "@/lib/flow/pass-view";
import { zecToZat } from "@/lib/flow/status";
import passActive from "@/mocks/pass-active.json";
import passAwaiting from "@/mocks/pass-awaiting.json";
import passExpired from "@/mocks/pass-expired.json";
import passGrace from "@/mocks/pass-grace.json";
import passLifetime from "@/mocks/pass-lifetime.json";
import passPartial from "@/mocks/pass-partial.json";
import passSeen from "@/mocks/pass-seen.json";

/** The frozen clock of every pass fixture (?now replaces it): 19 Dec 2026, 15:00 UTC = 20:00 in Almaty. */
export const FIXTURE_NOW = "2026-12-19T15:00:00Z";
/** The chain tip the WatchLine shows (fixtures never call /api/health). */
export const FIXTURE_HEIGHT = 4_762_994;
/** A full-length testnet Unified Address (110 characters; the ones zecd gives a pass are about as long). */
export const SAMPLE_ADDRESS =
  "utest10fkr4nlej277252l3pyksm7ddduxfp5cxt46pzhv8dpavrd5jtvvaw02z72wjxasjheek70w2j4evlvqtl4y0mk7p2qm6rvwx904uacm";
/** Where "Open in Telegram" goes once a pass is open: the bot's /start link with the pass token. */
export const SAMPLE_TELEGRAM_URL = "https://t.me/atd_zcash_bot?start=preview";

const MOCK_ADDRESS = "utest1PLACEHOLDERpassaddress";
const SEC = 1000;
const MIN = 60 * SEC;
const DAY = 86_400_000;
const NOW_MS = Date.parse(FIXTURE_NOW);
/** A quote holds its price for 30 minutes (docs/how-it-works.md). */
const QUOTE_HOLD_MS = 30 * MIN;

const iso = (ms: number) => new Date(ms).toISOString().replace(/\.000Z$/, "Z");
/** NOW ± a span, as the API writes times. */
const at = (deltaMs: number) => iso(NOW_MS + deltaMs);

// ---------- the names (§3.18, in table order; lib/flow/preview.ts PREVIEW_CATALOG lists the same)

export const PASS_FIXTURE_NAMES = [
  "awaiting",
  "awaiting-practice",
  "awaiting-hold-ending",
  "seen",
  "partial",
  "youre-in",
  "youre-in-start",
  "youre-in-return",
  "renewed-from-grace",
  "active",
  "active-renew-tray",
  "grace",
  "expired",
  "lifetime",
  "forget-confirm",
  "forget-confirm-partial",
  "forget-refused",
  "deleted",
  "offline",
  "demo-awaiting",
  "forget-telegram",
  "transparent",
  "renew-paused",
] as const;

export type PassFixtureName = (typeof PASS_FIXTURE_NAMES)[number];

export function isPassFixtureName(name: string): name is PassFixtureName {
  return (PASS_FIXTURE_NAMES as readonly string[]).includes(name);
}

export interface PassFixture {
  name: PassFixtureName;
  /** What the fixture shows, for people reading this file (the index has its own words in preview.ts). */
  shows: string;
  pass: PassDTO;
  /** The fixture's frozen clock (ISO). */
  now: string;
  /** The WatchLine's block height. */
  height: number;
  /**
   * The device memory the screen gets as `memory` (D14) when the fixture doesn't read the device. youre-in
   * remembers "seen", so it shows the You're in card even without ?prev.
   */
  memory: PassMemory | null;
  /**
   * Read and write this device's memory (localStorage) the way the data shell does, instead of `memory`: the
   * reload after the wallet hand-off (youre-in-return) and the renewal moment (renewed-from-grace). ?stored
   * seeds it first; without ?stored the screen shows what the device remembers (7a: settled after a play).
   */
  device?: true;
  /** The `exp` that ?stored writes (renewed-from-grace: the end date before the renewal). */
  storedExp?: string | null;
  /** The ?from this fixture implies (coach marks). The query can still set it. */
  from?: "start";
  /** WatchLine "Connection lost. Retrying…". */
  offline?: true;
  /** A tray open on load. */
  open?: "renew" | "forget";
  /** The done face of Delete my data. */
  deleted?: true;
  /** Every quote answers 409 (PLAN_PAUSED): the plan no longer sells passes. */
  paused?: true;
}

// ---------- building blocks

/** A mock as a PassDTO with the full address in place of the placeholder (address and URIs). */
function fromMock(mock: unknown): PassDTO {
  const pass = structuredClone(mock) as PassDTO;
  const swap = (s: string) => s.replaceAll(MOCK_ADDRESS, SAMPLE_ADDRESS);
  pass.address = swap(pass.address);
  pass.quote = { ...pass.quote, uri: swap(pass.quote.uri), expiresAt: at(29 * MIN + 41 * SEC) };
  if (pass.remaining) pass.remaining = { ...pass.remaining, uri: swap(pass.remaining.uri) };
  const open = pass.status === "active" || pass.status === "grace";
  pass.telegramUrl = open ? SAMPLE_TELEGRAM_URL : null;
  return pass;
}

/** "zcash:<address>?amount=<zec>&memo=…" with the amount replaced (the memo and address stay). */
function withAmount(uri: string, zec: string): string {
  return uri.replace(/([?&]amount=)[^&]*/, `$1${zec}`);
}

/** Multiply a ZEC or tenge string; tenge keeps 2 decimals, ZEC is exact in zatoshi. */
function timesKzt(kzt: string, n: number): string {
  return (Number(kzt) * n).toFixed(2);
}

/**
 * The quote the API would give for `periods` (POST …/quote): the price of one period times `periods`, a fresh
 * 30-minute hold from `nowMs`. The preview's period control and the renew tray use it instead of the API.
 */
export function quoteFor(pass: PassDTO, periods: number, nowMs: number): QuoteDTO {
  const base = pass.quote.periods > 0 ? pass.quote.periods : 1;
  const onePeriod = (zecToZat(pass.quote.zec) ?? BigInt(0)) / BigInt(base);
  const zat = onePeriod * BigInt(periods);
  const zec = zatToZec(zat);
  return {
    zat: zat.toString(),
    zec,
    kzt: timesKzt(pass.plan.price.kzt, periods),
    periods,
    uri: withAmount(pass.quote.uri, zec),
    expiresAt: iso(nowMs + QUOTE_HOLD_MS),
  };
}

/** The pass's quote with a given time left on the price hold. */
function holdLeft(pass: PassDTO, leftMs: number): PassDTO {
  return { ...pass, quote: { ...pass.quote, expiresAt: at(leftMs) } };
}

/** One payment of the quote's amount. */
function payment(pass: PassDTO, atIso: string, confirmations: number, zec = pass.quote.zec, kzt = pass.quote.kzt): PaymentDTO {
  return { at: atIso, zec, kzt, confirmations, simulated: false };
}

/** The practice plan, as the live server lists it (GET /api/plans): 100 ₸ for 1 day, no grace, 1 period. */
const PRACTICE_PLAN: PlanDTO = {
  slug: "practice",
  title: "Practice pass",
  price: { tiyn: "10000", kzt: "100.00" },
  periodDays: 1,
  graceDays: 0,
  maxPeriods: 1,
  joinUrl: "https://t.me/+practicePreview",
};

/**
 * The same pass at another status, for ?prev (the screen mounts with it and changes to the fixture 600 ms
 * later): the fold (?prev=awaiting on seen), You're in (?prev=seen), a renewal (?prev=grace or expired on an
 * active pass). Payments and dates follow the status so the earlier screen reads like the real one.
 */
export function passAt(pass: PassDTO, status: PassStatus, nowMs: number = NOW_MS): PassDTO {
  if (status === pass.status) return pass;
  const closed = { expiresAt: null, telegramUrl: null, remaining: null };
  const last = pass.payments.at(-1);
  switch (status) {
    case "awaiting":
      return { ...pass, ...closed, status, payments: [] };
    case "seen": {
      const sent = last ? { ...last, confirmations: 0 } : payment(pass, iso(nowMs - 40 * SEC), 0);
      return { ...pass, ...closed, status, payments: [...pass.payments.slice(0, -1), sent] };
    }
    case "partial": {
      const paidZat = ((zecToZat(pass.quote.zec) ?? BigInt(0)) * BigInt(63)) / BigInt(100);
      const leftZat = (zecToZat(pass.quote.zec) ?? BigInt(0)) - paidZat;
      const left = zatToZec(leftZat);
      return {
        ...pass,
        ...closed,
        status,
        payments: [payment(pass, iso(nowMs - 6 * MIN), 1, zatToZec(paidZat), timesKzt(pass.plan.price.kzt, 0.63))],
        remaining: { zat: leftZat.toString(), zec: left, uri: withAmount(pass.quote.uri, left) },
      };
    }
    case "active":
      return {
        ...pass,
        status,
        remaining: null,
        expiresAt: pass.expiresAt ?? iso(nowMs + (pass.plan.periodDays ?? 30) * DAY),
        telegramUrl: SAMPLE_TELEGRAM_URL,
        payments: pass.payments.length ? pass.payments : [payment(pass, iso(nowMs - 90 * SEC), 1)],
      };
    case "grace":
    case "expired": {
      // The period before the latest payment: it ended a day ago (grace) or past its grace days (expired).
      const period = (pass.plan.periodDays ?? 30) * DAY;
      const end = status === "grace" ? nowMs - DAY : nowMs - (pass.plan.graceDays + 1) * DAY;
      const earlier = pass.payments.length > 1 ? pass.payments.slice(0, -1) : [payment(pass, iso(end - period), 1650)];
      return {
        ...pass,
        status,
        remaining: null,
        expiresAt: iso(end),
        telegramUrl: status === "grace" ? SAMPLE_TELEGRAM_URL : null,
        payments: earlier,
      };
    }
  }
}

/** { last, exp, gate: 0 }: what a device remembers after it saw this pass. */
function remembered(pass: PassDTO): PassMemory {
  return { last: pass.status, exp: pass.expiresAt, gate: 0 };
}

// ---------- the passes

const AWAITING = fromMock(passAwaiting);
const SEEN_MOCK = fromMock(passSeen);
const PARTIAL_MOCK = fromMock(passPartial);
const ACTIVE = fromMock(passActive);
const GRACE = fromMock(passGrace);
const EXPIRED = fromMock(passExpired);
const LIFETIME = fromMock(passLifetime);

/** pass-seen with its one payment sent 40 s ago, still at 0 confirmations. */
const SEEN: PassDTO = { ...SEEN_MOCK, payments: [payment(SEEN_MOCK, at(-40 * SEC), 0)] };

/** pass-partial: 0.004 of 0.00632766 paid 6 minutes ago (1 confirmation), 0.00232766 left; 22:41 on the hold. */
const PARTIAL: PassDTO = holdLeft(
  { ...PARTIAL_MOCK, payments: PARTIAL_MOCK.payments.map((p) => ({ ...p, at: at(-6 * MIN), confirmations: 1 })) },
  22 * MIN + 41 * SEC,
);

/** pass-active as it is right after the first payment confirmed: paid 90 s ago, 1 confirmation, 30 days from then. */
const JUST_IN: PassDTO = (() => {
  const paidAt = NOW_MS - 90 * SEC;
  return { ...ACTIVE, expiresAt: iso(paidAt + 30 * DAY), payments: [payment(ACTIVE, iso(paidAt), 1)] };
})();

/**
 * pass-active right after a renewal paid in the grace period: the first period (paid 19 Nov) ended 19 Dec at
 * 11:31; the renewal, paid 2 minutes ago, runs 30 days from that end (expiresAt 18 Jan, the mock's date).
 */
const RENEWED: PassDTO = {
  ...ACTIVE,
  payments: [
    { at: "2026-11-19T11:31:00Z", zec: "0.0064892", kzt: "2000.00", confirmations: 1650, simulated: false },
    payment(ACTIVE, at(-2 * MIN), 1),
  ],
};
/** The end date the device remembered before the renewal: 30 days before the fixture's expiresAt. */
const RENEWED_FROM = iso(Date.parse(RENEWED.expiresAt as string) - 30 * DAY);

/** The practice plan's pass, as /start creates it: 100 ₸ at the same rate as the mock (0.00031638). */
const PRACTICE: PassDTO = (() => {
  const zat = ((zecToZat(AWAITING.quote.zec) ?? BigInt(0)) * BigInt(100)) / BigInt(2000);
  const zec = zatToZec(zat);
  return {
    ...AWAITING,
    plan: PRACTICE_PLAN,
    quote: { ...AWAITING.quote, zat: zat.toString(), zec, kzt: "100.00", periods: 1, uri: withAmount(AWAITING.quote.uri, zec) },
  };
})();

// ---------- the fixtures (§3.18)

const base = { now: FIXTURE_NOW, height: FIXTURE_HEIGHT, memory: null } as const;

export const PASS_FIXTURES: Record<PassFixtureName, PassFixture> = {
  awaiting: {
    ...base,
    name: "awaiting",
    shows: "Waiting for payment: 1, 3 or 12 months, 29:41 left on the price",
    pass: { ...AWAITING, plan: { ...AWAITING.plan, maxPeriods: 12 } },
  },
  "awaiting-practice": {
    ...base,
    name: "awaiting-practice",
    shows: "The practice pass from the guide, with its first tip",
    pass: PRACTICE,
    from: "start",
  },
  "awaiting-hold-ending": {
    ...base,
    name: "awaiting-hold-ending",
    shows: "Waiting for payment, 3:59 left on the price",
    pass: holdLeft(AWAITING, 3 * MIN + 59 * SEC),
  },
  seen: {
    ...base,
    name: "seen",
    shows: "Payment seen: 0 of 1 confirmation",
    pass: SEEN,
    memory: remembered(AWAITING),
  },
  partial: {
    ...base,
    name: "partial",
    shows: "Partly paid: what's left, and the bar",
    pass: PARTIAL,
  },
  "youre-in": {
    ...base,
    name: "youre-in",
    shows: "You're in: the gate opens (?prev=seen replays it from Payment seen)",
    pass: JUST_IN,
    memory: remembered(passAt(JUST_IN, "seen")),
  },
  "youre-in-start": {
    ...base,
    name: "youre-in-start",
    shows: "You're in from the guide: the last tip and What just happened",
    pass: JUST_IN,
    memory: remembered(passAt(JUST_IN, "seen")),
    from: "start",
  },
  "youre-in-return": {
    ...base,
    name: "youre-in-return",
    shows: "You're in after the in-app browser reloaded (?stored=seen); settled on the next load",
    pass: JUST_IN,
    device: true,
    storedExp: null,
  },
  "renewed-from-grace": {
    ...base,
    name: "renewed-from-grace",
    shows: "Renewed in the grace period (?stored=grace): the coin opens again",
    pass: RENEWED,
    device: true,
    storedExp: RENEWED_FROM,
  },
  active: {
    ...base,
    name: "active",
    shows: "Active, on a later visit",
    pass: ACTIVE,
  },
  "active-renew-tray": {
    ...base,
    name: "active-renew-tray",
    shows: "Active, with the renew tray open",
    pass: ACTIVE,
    open: "renew",
  },
  grace: {
    ...base,
    name: "grace",
    shows: "Grace period: access for 2 more days",
    pass: GRACE,
  },
  expired: {
    ...base,
    name: "expired",
    shows: "Expired: renew, or delete my data",
    pass: EXPIRED,
  },
  lifetime: {
    ...base,
    name: "lifetime",
    shows: "A lifetime pass",
    pass: LIFETIME,
  },
  "forget-confirm": {
    ...base,
    name: "forget-confirm",
    shows: "Delete my data: the confirmation tray",
    pass: EXPIRED,
    open: "forget",
  },
  "forget-confirm-partial": {
    ...base,
    name: "forget-confirm-partial",
    shows: "Delete my data on a partly paid pass: the warning about the paid amount",
    pass: PARTIAL,
    open: "forget",
  },
  "forget-refused": {
    ...base,
    name: "forget-refused",
    shows: "Delete my data while the pass gives access: the line that says why not",
    pass: ACTIVE,
  },
  deleted: {
    ...base,
    name: "deleted",
    shows: "Delete my data: done",
    pass: EXPIRED,
    deleted: true,
  },
  offline: {
    ...base,
    name: "offline",
    shows: "Waiting for payment while the connection is lost",
    pass: AWAITING,
    offline: true,
  },
  "demo-awaiting": {
    ...base,
    name: "demo-awaiting",
    shows: "Waiting for payment on a server in demo mode: the Demo controls card simulates a payment",
    pass: { ...AWAITING, demo: true, plan: { ...AWAITING.plan, maxPeriods: 12 } },
  },
  "forget-telegram": {
    ...base,
    name: "forget-telegram",
    shows: "Expired, held by a Telegram account: no Delete button, the /forget line and Open the bot",
    pass: { ...EXPIRED, heldByTelegram: true },
  },
  transparent: {
    ...base,
    name: "transparent",
    shows: "Active, paid from a transparent address: the line near the top and the note on the payment row",
    pass: { ...ACTIVE, payments: ACTIVE.payments.map((p, i) => (i === 0 ? { ...p, transparent: true } : p)) },
  },
  "renew-paused": {
    ...base,
    name: "renew-paused",
    shows: "Expired, the renew tray open on a plan that no longer sells passes (a quote answers 409)",
    pass: EXPIRED,
    open: "renew",
    paused: true,
  },
};

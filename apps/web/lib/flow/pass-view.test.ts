import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import type { PassDTO, PaymentDTO, PlanDTO } from "@/lib/dto";
import passActive from "@/mocks/pass-active.json";
import passAwaiting from "@/mocks/pass-awaiting.json";
import passExpired from "@/mocks/pass-expired.json";
import passGrace from "@/mocks/pass-grace.json";
import passLifetime from "@/mocks/pass-lifetime.json";
import passPartial from "@/mocks/pass-partial.json";
import passSeen from "@/mocks/pass-seen.json";
import plans from "@/mocks/plans.json";
import { markGatePlayed, readPassMemory, writePassMemory, type MemoryStorage, type PassMemory } from "./pass-memory";
import { accessUntil, derivePass, forgetLineOf, REQUEST_ERROR_KEY, requestErrorOf, zatToZec, type DeriveOptions, type PassView } from "./pass-view";
import { YOURE_IN_MS } from "./status";

// ---------- the §3.18 fixtures, built on mocks/pass-*.json with the table's overrides

const NOW = Date.parse("2026-12-19T11:40:00Z");
const DAY = 86_400_000;
const as = (m: unknown) => m as PassDTO;
const awaiting = as(passAwaiting);
const seen = as(passSeen);
const partial = as(passPartial);
const active = as(passActive);
const grace = as(passGrace);
const expired = as(passExpired);
const lifetime = as(passLifetime);
const practice = (plans as PlanDTO[]).find((p) => p.slug === "practice")!;
const iso = (ms: number) => new Date(ms).toISOString();
const mem = (last: PassMemory["last"], exp: string | null = null, gate: 0 | 1 = 0): PassMemory => ({ last, exp, gate });

interface Fixture {
  pass: PassDTO;
  /** ?prev (the in-page memory before the swap) or ?stored (the memory read on mount): both arrive as `prev`. */
  prev: PassMemory | null;
  opts?: DeriveOptions;
  want: Partial<PassView>;
}

const FIXTURES: Record<string, Fixture> = {
  awaiting: {
    pass: { ...awaiting, plan: { ...awaiting.plan, maxPeriods: 12 } },
    prev: null,
    want: { key: "awaiting", card: "pay", coin: "waiting", playGate: false, canForget: true, forgetReason: null, poll: true, paidZec: "0", accessUntil: null },
  },
  "awaiting-practice": {
    pass: { ...awaiting, plan: practice },
    prev: null,
    want: { key: "awaiting", card: "pay", coin: "waiting", canForget: true, poll: true },
  },
  "awaiting-hold-ending": {
    pass: { ...awaiting, quote: { ...awaiting.quote, expiresAt: iso(NOW + 4 * 60_000) } },
    prev: null,
    want: { key: "awaiting", card: "pay", coin: "waiting", poll: true },
  },
  seen: {
    pass: seen,
    prev: null,
    want: { key: "seen", card: "seen", coin: "seen", playGate: false, canForget: false, forgetReason: "confirming", poll: true, paidZec: "0.00632766", seenPayment: seen.payments[0] },
  },
  partial: {
    pass: partial,
    prev: null,
    want: { key: "partial", card: "partial", coin: "waiting", canForget: true, forgetReason: null, poll: true, paidZec: "0.004", note: null },
  },
  "youre-in": {
    pass: active,
    prev: mem("seen"),
    want: { key: "youreIn", card: "in", coin: "confirmed", playGate: true, renewed: false, canForget: false, forgetReason: "access", poll: false, paidZec: "0.00632766" },
  },
  "youre-in-start": {
    pass: active,
    prev: mem("seen"),
    want: { key: "youreIn", card: "in", coin: "confirmed", playGate: true },
  },
  "youre-in-return": {
    pass: active,
    prev: mem("seen"), // ?stored=seen, no ?prev: the reload after the wallet hand-off
    want: { key: "youreIn", card: "in", coin: "confirmed", playGate: true, renewed: false },
  },
  "renewed-from-grace": {
    pass: active,
    prev: mem("grace", iso(Date.parse(active.expiresAt!) - 30 * DAY)),
    want: { key: "active", card: "member", coin: "confirmed", playGate: true, renewed: true, poll: false },
  },
  active: {
    pass: active,
    prev: null,
    want: { key: "active", card: "member", coin: "confirmed", playGate: false, renewed: false, canForget: false, forgetReason: "access", poll: false, note: null },
  },
  "active-renew-tray": {
    pass: active,
    prev: mem("active", active.expiresAt),
    opts: { watching: true },
    want: { key: "active", card: "member", coin: "confirmed", playGate: false, renewed: false, poll: true },
  },
  grace: {
    pass: grace,
    prev: null,
    want: { key: "grace", card: "grace", coin: "waiting", playGate: false, canForget: false, forgetReason: "access", poll: false, accessUntil: "2026-12-20T09:00:00.000Z" },
  },
  expired: {
    pass: expired,
    prev: null,
    want: { key: "expired", card: "expired", coin: "still", playGate: false, canForget: true, forgetReason: null, poll: false },
  },
  lifetime: {
    pass: lifetime,
    prev: null,
    want: { key: "active", card: "member", coin: "confirmed", canForget: false, forgetReason: "lifetime", accessUntil: null, poll: false, paidZec: "0.0949149" },
  },
  "forget-confirm": {
    pass: expired,
    prev: null,
    want: { key: "expired", canForget: true, forgetReason: null },
  },
  "forget-confirm-partial": {
    pass: partial, // its one payment is at 1 confirmation: nothing in flight
    prev: null,
    want: { key: "partial", canForget: true, forgetReason: null, paidZec: "0.004" },
  },
  "forget-refused": {
    pass: active,
    prev: null,
    want: { key: "active", canForget: false, forgetReason: "access" },
  },
  deleted: {
    pass: expired, // the done state is the page's; the view underneath is Expired
    prev: null,
    want: { key: "expired", coin: "still", canForget: true, poll: false },
  },
  offline: {
    pass: awaiting, // WatchLine offline is the page's; the view keeps polling
    prev: null,
    want: { key: "awaiting", card: "pay", poll: true },
  },
};

describe("every §3.18 fixture", () => {
  it("covers the whole fixtures table", () => {
    expect(Object.keys(FIXTURES)).toEqual([
      "awaiting", "awaiting-practice", "awaiting-hold-ending", "seen", "partial", "youre-in", "youre-in-start", "youre-in-return",
      "renewed-from-grace", "active", "active-renew-tray", "grace", "expired", "lifetime", "forget-confirm", "forget-confirm-partial",
      "forget-refused", "deleted", "offline",
    ]);
  });

  for (const [name, f] of Object.entries(FIXTURES)) {
    it(name, () => {
      expect(derivePass(f.pass, f.prev, NOW, f.opts)).toMatchObject(f.want);
    });
  }

  it("youre-in: accessUntil is expiresAt + 2 grace days", () => {
    expect(derivePass(active, mem("seen"), NOW).accessUntil).toBe("2027-01-20T11:31:00.000Z");
  });

  it("renewed-from-grace: Active until is the fixture's expiresAt", () => {
    const f = FIXTURES["renewed-from-grace"];
    expect(f.pass.expiresAt).toBe("2027-01-18T11:31:00Z");
    expect(derivePass(f.pass, f.prev, NOW).accessUntil).toBe("2027-01-20T11:31:00.000Z");
  });

  it("partial: the bar is paid / (paid + remaining)", () => {
    const v = derivePass(partial, null, NOW);
    expect(v.paidShare).toBeCloseTo(0.004 / (0.004 + 0.00232766), 5);
    expect(derivePass(active, null, NOW).paidShare).toBeNull();
  });

  it("first visit with no memory: never a moment", () => {
    for (const f of Object.values(FIXTURES)) expect(derivePass(f.pass, null, NOW).playGate).toBe(false);
  });
});

// ---------- the device memory, driven the way the page drives it (§3.1, §3.2, D14)

function memoryStorage(): MemoryStorage {
  const m = new Map<string, string>();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k) };
}

/**
 * The page's fetch step: the memory before this write is `prev`, then the DTO is written.
 * Returns the view for this fetch.
 */
function fetched(s: MemoryStorage, pass: PassDTO, now = NOW, opts?: DeriveOptions): PassView {
  const prev = readPassMemory(pass.number, s);
  writePassMemory(pass, {}, s);
  return derivePass(pass, prev, now, opts);
}

const at0: PaymentDTO = { at: "2026-12-19T11:38:00Z", zec: "0.00232766", kzt: "735.69", confirmations: 0, simulated: false };
const renewalExp = "2027-02-17T11:31:00Z";

describe("memory transitions", () => {
  it("awaiting → seen", () => {
    const s = memoryStorage();
    expect(fetched(s, awaiting).key).toBe("awaiting");
    const v = fetched(s, seen);
    expect(v).toMatchObject({ key: "seen", card: "seen", coin: "seen", playGate: false, poll: true });
  });

  it("seen → active plays the gate; then gate = 1 means no replay", () => {
    const s = memoryStorage();
    fetched(s, seen);
    const v = fetched(s, active);
    expect(v).toMatchObject({ key: "youreIn", card: "in", coin: "confirmed", playGate: true });
    markGatePlayed(active.number, s);
    expect(readPassMemory(active.number, s)?.gate).toBe(1);
    // a reload, or the next fetch: settled card, no moment
    const again = fetched(s, active);
    expect(again).toMatchObject({ key: "active", card: "member", playGate: false });
  });

  it("gate = 1 blocks the replay even when the memory still says seen (a preview never fetches, 7a)", () => {
    const s = memoryStorage();
    s.setItem("qaqpa:pass:1042", JSON.stringify({ last: "seen", exp: null, gate: 0 })); // ?stored=seen
    expect(derivePass(active, readPassMemory(1042, s), NOW).playGate).toBe(true);
    markGatePlayed(1042, s);
    const reload = derivePass(active, readPassMemory(1042, s), NOW);
    expect(reload).toMatchObject({ key: "active", card: "member", playGate: false });
  });

  it("stored seen + fetched active with no in-page prev plays the gate (the reload case)", () => {
    const s = memoryStorage();
    s.setItem("qaqpa:pass:1042", JSON.stringify({ last: "seen", exp: null, gate: 0 })); // written before the wallet hand-off
    // the page reloads: nothing in memory but localStorage; the first fetch returns active
    const v = fetched(s, active);
    expect(v).toMatchObject({ key: "youreIn", card: "in", coin: "confirmed", playGate: true, renewed: false });
    expect(readPassMemory(1042, s)).toEqual({ last: "active", exp: active.expiresAt, gate: 0 });
  });

  it("active → active with a later exp is renewed, with no gate", () => {
    const s = memoryStorage();
    fetched(s, active);
    markGatePlayed(active.number, s); // the first activation played here earlier
    const v = fetched(s, { ...active, expiresAt: renewalExp });
    expect(v).toMatchObject({ key: "active", card: "member", coin: "confirmed", renewed: true, playGate: false });
  });

  it("active → active with the same exp is neither renewed nor a moment", () => {
    const s = memoryStorage();
    fetched(s, active);
    expect(fetched(s, active)).toMatchObject({ renewed: false, playGate: false });
  });

  it("grace → active is renewed, with the gate", () => {
    const s = memoryStorage();
    fetched(s, active);
    markGatePlayed(active.number, s); // gate 1 from the first activation must not block this renewal
    fetched(s, { ...active, status: "grace" });
    expect(readPassMemory(active.number, s)?.gate).toBe(0);
    const v = fetched(s, { ...active, expiresAt: renewalExp });
    expect(v).toMatchObject({ key: "active", card: "member", coin: "confirmed", renewed: true, playGate: true });
    markGatePlayed(active.number, s);
    expect(fetched(s, { ...active, expiresAt: renewalExp })).toMatchObject({ renewed: false, playGate: false });
  });

  it("expired → active is renewed, with the gate (§3.13: paid into an expired pass)", () => {
    const s = memoryStorage();
    fetched(s, { ...active, status: "expired", telegramUrl: null });
    const v = fetched(s, { ...active, expiresAt: renewalExp });
    expect(v).toMatchObject({ key: "active", card: "member", coin: "confirmed", renewed: true, playGate: true });
  });

  it("a renewal moment from grace plays once: gate 1 on the same memory stops it (renewed-from-grace reload)", () => {
    const prev = mem("grace", iso(Date.parse(active.expiresAt!) - 30 * DAY));
    expect(derivePass(active, prev, NOW).playGate).toBe(true);
    expect(derivePass(active, { ...prev, gate: 1 }, NOW)).toMatchObject({ renewed: true, playGate: false });
  });

  it("partial → seen → active", () => {
    const s = memoryStorage();
    expect(fetched(s, partial)).toMatchObject({ key: "partial", card: "partial", coin: "waiting", playGate: false });
    // the rest arrives at 0 confirmations: the server keeps "partial", the page says Payment seen
    const inFlight: PassDTO = { ...partial, payments: [...partial.payments, at0] };
    expect(fetched(s, inFlight)).toMatchObject({ key: "seen", card: "seen", coin: "seen", playGate: false, poll: true, canForget: false, forgetReason: "confirming", seenPayment: at0 });
    const v = fetched(s, { ...active, payments: [...partial.payments, { ...at0, confirmations: 1 }] });
    expect(v).toMatchObject({ key: "youreIn", card: "in", coin: "confirmed", playGate: true, paidZec: "0.00632766" });
  });

  it("expired → partial → active after an earlier moment: the comeback still plays", () => {
    const s = memoryStorage();
    fetched(s, seen);
    fetched(s, active);
    markGatePlayed(active.number, s);
    fetched(s, { ...active, status: "expired", telegramUrl: null });
    fetched(s, { ...partial, expiresAt: active.expiresAt });
    expect(fetched(s, { ...active, expiresAt: renewalExp })).toMatchObject({ key: "youreIn", playGate: true });
  });

  it("localStorage throwing means no crash and no moment", () => {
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
    let v: PassView | undefined;
    expect(() => {
      fetched(broken, seen);
      v = fetched(broken, active);
      markGatePlayed(active.number, broken);
    }).not.toThrow();
    expect(v).toMatchObject({ key: "active", card: "member", playGate: false });
  });
});

describe("rules", () => {
  it("You're in holds 10 minutes on the page, then settles to Active", () => {
    const justInAt = NOW;
    // the memory has moved on (active, gate 1), the page still holds the card
    const later = derivePass(active, mem("active", active.expiresAt, 1), NOW + 9 * 60_000, { justInAt });
    expect(later).toMatchObject({ key: "youreIn", card: "in", playGate: false });
    const settled = derivePass(active, mem("seen"), NOW + YOURE_IN_MS, { justInAt });
    expect(settled).toMatchObject({ key: "active", card: "member", playGate: false });
  });

  it("You're in also covers a grace pass reached from a paying status", () => {
    expect(derivePass(grace, mem("partial"), NOW)).toMatchObject({ key: "youreIn", playGate: true, forgetReason: "access" });
  });

  it("a payment at 0 confirmations reads seen on grace and expired passes, not on an active one", () => {
    expect(derivePass({ ...grace, payments: [...grace.payments, at0] }, null, NOW)).toMatchObject({ key: "seen", coin: "seen", poll: true, forgetReason: "access" });
    expect(derivePass({ ...expired, payments: [...expired.payments, at0] }, null, NOW)).toMatchObject({ key: "seen", canForget: false, forgetReason: "confirming" });
    expect(derivePass({ ...active, payments: [...active.payments, at0] }, null, NOW)).toMatchObject({ key: "active", poll: true, canForget: false, forgetReason: "access" });
    expect(derivePass({ ...awaiting, payments: [at0] }, null, NOW)).toMatchObject({ key: "seen", card: "seen" });
  });

  it("the seen payment is the newest one at 0 confirmations", () => {
    const older = { ...at0, at: "2026-12-19T11:35:00Z", zec: "0.001" };
    expect(derivePass({ ...awaiting, status: "seen", payments: [older, at0] }, null, NOW).seenPayment).toBe(at0);
    expect(derivePass(active, null, NOW).seenPayment).toBeNull();
  });

  it("§3.13: the credit line shows only when confirmed money above the price is kept", () => {
    const pay = (kzt: string, at: string, confirmations = 3): PaymentDTO => ({ ...active.payments[0], kzt, at, confirmations });
    // Two full prices open two periods: nothing left over.
    const twice: PassDTO = { ...active, payments: [...active.payments, pay("2000.00", "2026-12-19T11:39:00Z")] };
    expect(derivePass(twice, null, NOW)).toMatchObject({ note: null, paidZec: "0.01265532" });
    // An underpayment and then the rest add up to the price (PASS-P3-2).
    const rest: PassDTO = { ...active, payments: [pay("1000.00", "2026-12-19T11:30:00Z"), pay("1000.00", "2026-12-19T11:31:00Z")] };
    expect(derivePass(rest, null, NOW).note).toBeNull();
    // Rate rounding under 1 ₸ isn't credit.
    expect(derivePass({ ...active, payments: [pay("2000.40", "2026-12-19T11:31:00Z")] }, null, NOW).note).toBeNull();
    // Paid above the price: 500 ₸ kept, in one payment or two.
    expect(derivePass({ ...active, payments: [pay("2500.00", "2026-12-19T11:31:00Z")] }, null, NOW).note).toBe("credit");
    const over: PassDTO = { ...active, payments: [...active.payments, pay("2500.00", "2026-12-19T11:39:00Z")] };
    expect(derivePass(over, null, NOW).note).toBe("credit");
    // A payment still at 0 confirmations isn't counted yet; neither is a pass that isn't active.
    expect(derivePass({ ...active, payments: [...active.payments, pay("2500.00", "2026-12-19T11:39:00Z", 0)] }, null, NOW).note).toBeNull();
    expect(derivePass({ ...grace, payments: [pay("2500.00", "2026-12-19T11:31:00Z")] }, null, NOW).note).toBeNull();
    // A lifetime plan opens once: everything after the price is credit.
    expect(derivePass({ ...lifetime, payments: [pay(lifetime.plan.price.kzt, "2026-12-19T11:31:00Z"), pay("100.00", "2026-12-19T11:39:00Z")] }, null, NOW).note).toBe("credit");
    expect(derivePass(active, null, NOW).note).toBeNull();
  });

  it("a page left open reads again once the end passes on its clock (PASS-P2-4)", () => {
    const end = Date.parse(active.expiresAt!);
    expect(derivePass(active, null, end - 1000).poll).toBe(false);
    expect(derivePass(active, null, end).poll).toBe(true);
    const until = Date.parse(accessUntil(grace)!);
    expect(derivePass(grace, null, until - 1000).poll).toBe(false);
    expect(derivePass(grace, null, until + 1000).poll).toBe(true);
    expect(derivePass(lifetime, null, NOW + 400 * DAY).poll).toBe(false);
    expect(derivePass(expired, null, NOW + 400 * DAY).poll).toBe(false);
  });

  it("§3.13: no late-rate line without a late flag in the DTO", () => {
    expect(derivePass(partial, null, NOW).note).toBeNull();
  });

  it("a pass held by a Telegram account is deleted from the bot: no button, the telegram line (AUTH-1, 401)", () => {
    const held = (p: PassDTO) => ({ ...p, heldByTelegram: true }) as PassDTO;
    expect(derivePass(held(awaiting), null, NOW)).toMatchObject({ canForget: false, forgetReason: "telegram" });
    expect(derivePass(held(partial), null, NOW)).toMatchObject({ canForget: false, forgetReason: "telegram" });
    expect(derivePass(held(expired), null, NOW)).toMatchObject({ canForget: false, forgetReason: "telegram" });
    expect(derivePass(held(seen), null, NOW)).toMatchObject({ canForget: false, forgetReason: "telegram" });
    // The server refuses access first (409), so an open pass keeps its own line.
    expect(derivePass(held(active), null, NOW)).toMatchObject({ canForget: false, forgetReason: "access" });
    expect(derivePass(held(lifetime), null, NOW)).toMatchObject({ canForget: false, forgetReason: "lifetime" });
    // false or missing: the button stays.
    expect(derivePass({ ...awaiting, heldByTelegram: false } as PassDTO, null, NOW)).toMatchObject({ canForget: true, forgetReason: null });
  });

  it("forgetLineOf: the server's access and lifetime words only for a pass a Telegram account holds", () => {
    expect(forgetLineOf("access", true)).toBe("access");
    expect(forgetLineOf("access", false)).toBe("accessWeb");
    expect(forgetLineOf("lifetime", true)).toBe("lifetime");
    expect(forgetLineOf("lifetime", false)).toBe("lifetimeWeb");
    expect(forgetLineOf("telegram", true)).toBe("telegram");
    expect(forgetLineOf("confirming", false)).toBe("confirming");
    expect(forgetLineOf(null, true)).toBeNull();
  });

  it("requestErrorOf: 429 says wait, no answer says connection, anything else is generic", () => {
    expect(requestErrorOf({ status: 429, code: "rate_limited" })).toBe("rateLimited");
    expect(requestErrorOf({ code: "rate_limited" })).toBe("rateLimited");
    expect(requestErrorOf({ status: 0, code: "unavailable" })).toBe("network");
    expect(requestErrorOf(new TypeError("Failed to fetch"))).toBe("network");
    expect(requestErrorOf({ status: 500, code: "internal" })).toBe("generic");
    expect(requestErrorOf(null)).toBe("generic");
    expect(requestErrorOf(undefined)).toBe("generic");
    expect(REQUEST_ERROR_KEY.rateLimited).toBe("error.rateLimited");
  });

  it("accessUntil: lifetime and not-yet-open passes have none; fractional grace days count", () => {
    expect(accessUntil(lifetime)).toBeNull();
    expect(accessUntil(awaiting)).toBeNull();
    expect(accessUntil({ ...grace, plan: { ...grace.plan, graceDays: 0 } })).toBe("2026-12-18T09:00:00.000Z");
    expect(accessUntil({ ...grace, plan: { ...grace.plan, graceDays: 0.001388888888888889 } })).toBe("2026-12-18T09:02:00.000Z");
    expect(accessUntil({ ...grace, expiresAt: "not a date" })).toBeNull();
  });

  it("paidZec sums exactly in zatoshi (no float drift) and skips a value that isn't an amount", () => {
    const pay = (zec: string): PaymentDTO => ({ ...active.payments[0], zec });
    expect(derivePass({ ...active, payments: [pay("0.1"), pay("0.2")] }, null, NOW).paidZec).toBe("0.3");
    expect(derivePass({ ...active, payments: [pay("1"), pay("0.00000001"), pay("oops")] }, null, NOW).paidZec).toBe("1.00000001");
    expect(zatToZec(BigInt(0))).toBe("0");
    expect(zatToZec(BigInt(632766))).toBe("0.00632766");
    expect(zatToZec(BigInt(250_000_000))).toBe("2.5");
  });

  it("a memory whose exp is missing or broken never counts as a renewal", () => {
    expect(derivePass(active, mem("grace", null), NOW)).toMatchObject({ renewed: false, playGate: false });
    expect(derivePass(active, mem("expired", "garbage"), NOW)).toMatchObject({ renewed: false, playGate: false });
  });
});

describe("purity", () => {
  it("pass-view.ts imports no React and touches no storage", () => {
    const src = readFileSync(fileURLToPath(new URL("./pass-view.ts", import.meta.url)), "utf8");
    const imports = src.split("\n").filter((l) => /^\s*import\b/.test(l));
    expect(imports.some((l) => /["'](react|react-dom|motion)(\/[^"']*)?["']/.test(l))).toBe(false);
    expect(imports.filter((l) => !/^\s*import type\b/.test(l)).every((l) => /from "\.\/status"/.test(l))).toBe(true);
    expect(src).not.toMatch(/localStorage|window\.|document\./);
  });

  it("gives the same view for the same input", () => {
    const a = derivePass(active, mem("seen"), NOW);
    const b = derivePass(active, mem("seen"), NOW);
    expect(a).toEqual(b);
  });
});

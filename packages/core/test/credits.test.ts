import { describe, expect, it } from "vitest";
import { makeTestKit } from "../src/testing.ts";
import { MemZecd } from "../src/mem-zecd.ts";
import { run } from "../src/db.ts";
import type { ZecdClient } from "../src/ports.ts";
import {
  ALLOWANCE_PATH, createCredits, createFakeCredits, creditsAdmin, hostOf, parseAllowance, reloadConfig, reloadIfLow,
  type AllowanceAddress, type CreditsClientLike, type CreditsPort,
} from "../src/credits.ts";
import { seedDealWithRelease } from "./ledger-seed.ts";

const UA = await new MemZecd("overpay-allowance", "mainnet").addressAt(0);   // a well-formed mainnet u1… address

describe("parseAllowance", () => {
  it("accepts Overpay's answer and keeps its zcash: URI", () => {
    expect(parseAllowance({ address: UA, payment_uri: `zcash:${UA}`, required_confirmations: 3, balance_cents: 412.5, created_at: "x" }))
      .toEqual({ address: UA, uri: `zcash:${UA}`, requiredConfirmations: 3, balanceCents: 412.5 });
  });

  it("refuses testnet or malformed addresses, and never shows a web link or an amount as the top-up URI", () => {
    expect(parseAllowance({ address: "utest1" + UA.slice(2) })).toBeNull();
    expect(parseAllowance({ address: `${UA} https://evil.example` })).toBeNull();
    expect(parseAllowance(null)).toBeNull();
    expect(parseAllowance({ address: UA, payment_uri: "https://evil.example/pay" })!.uri).toBe(`zcash:${UA}`);
    expect(parseAllowance({ address: UA, payment_uri: `zcash:${UA}?amount=5` })!.uri).toBe(`zcash:${UA}`);
    expect(parseAllowance({ address: UA, payment_uri: `zcash:u1other?x=1` })!.uri).toBe(`zcash:${UA}`);
    // ZIP-321 numbered fields: an amount and a second recipient must never reach the QR
    const UA2 = "u1" + "q".repeat(60);
    for (const given of [`zcash:${UA}?amount.1=5&address.1=${UA2}`, `zcash:${UA}?address.1=${UA2}&amount.1=0.5`, `zcash:${UA}?req-amount=1`, `zcash:${UA}?message=hi`]) {
      expect(parseAllowance({ address: UA, payment_uri: given })!.uri).toBe(`zcash:${UA}`);
    }
    expect(parseAllowance({ address: UA, required_confirmations: "three", balance_cents: -1 })).toMatchObject({ requiredConfirmations: null, balanceCents: null });
  });
});

function stub(over: Partial<CreditsClientLike> = {}) {
  const calls: string[] = [];
  let balance = 250;
  const client: CreditsClientLike = {
    async execute(req) { calls.push(`${req.method} ${req.path}`); return { data: { address: UA, payment_uri: `zcash:${UA}`, required_confirmations: 3, balance_cents: balance } }; },
    wallet() { return { async coreBalanceCents() { calls.push("balance"); return balance; } }; },
    ...over,
  };
  return { client, calls, setBalance: (v: number) => { balance = v; } };
}

describe("createCredits", () => {
  it("reads the allowance address with a GET on the documented path, once, and caches it", async () => {
    const s = stub();
    let t = 0;
    const c = createCredits({ baseUrl: "https://example.test", token: "op_PLACEHOLDER", client: s.client, nowMs: () => t });
    const [a, b] = await Promise.all([c.allowanceAddress(), c.allowanceAddress()]);   // concurrent: one request
    expect(a).toEqual(b);
    expect(a!.address).toBe(UA);
    expect(s.calls).toEqual([`GET ${ALLOWANCE_PATH}`]);
    expect(await c.balanceCents()).toBe(250);           // the same answer carried the balance
    t += 61_000;
    s.setBalance(240);
    expect(await c.balanceCents()).toBe(240);           // after the 60 s cache
    expect(s.calls).toEqual([`GET ${ALLOWANCE_PATH}`, "balance"]);
    await c.allowanceAddress({ fresh: true });
    expect(s.calls.filter((x) => x.startsWith("GET"))).toHaveLength(2);
  });

  it("keeps the last good values when Overpay fails, and null before any", async () => {
    let fail = false;
    const s = stub({
      async execute() { if (fail) throw new Error("op_SECRET 500"); return { data: { address: UA, balance_cents: 10 } }; },
      wallet() { return { async coreBalanceCents() { if (fail) throw new Error("down"); return 10; } }; },
    });
    const c = createCredits({ baseUrl: "u", token: "t", client: s.client, ttlMs: 0 });
    expect((await c.allowanceAddress())!.address).toBe(UA);
    fail = true;
    expect((await c.allowanceAddress({ fresh: true }))!.address).toBe(UA);
    expect(await c.balanceCents({ fresh: true })).toBe(10);
    const cold = createCredits({ baseUrl: "u", token: "t", client: { ...s.client, async execute() { return { data: { address: "junk" } }; } } });
    expect(await cold.allowanceAddress()).toBeNull();
  });
});

describe("creditsAdmin", () => {
  it("shows AI spend against Kepil fee revenue; the fake has no top-up address", async () => {
    const k = makeTestKit();
    seedDealWithRelease(k.ctx, { priceZat: 5_000_000, feeZat: 50_000 });
    run(k.ctx.db, "INSERT INTO rates(date, pair, value_micros, source, fetched_at) VALUES ('2026-12-19','ZECUSD',500000000,'t',0), ('2026-12-19','USDKZT',465590000,'t',0)");
    for (const [kind, c] of [["esep", 0.6396], ["esep", 0.6314], ["deal_terms", 0.335]] as const) {
      run(k.ctx.db, "INSERT INTO ai_runs(kind, cost_cents, created_at) VALUES (?,?,?)", kind, c, k.ctx.clock.now());
    }
    const dto = await creditsAdmin(k.ctx, createFakeCredits(), {});
    expect(dto).toMatchObject({
      simulated: true, network: "mainnet", balanceCents: 5000, topUp: null, allowanceLeftCents: null,
      ai: { cents: 1.606, runs: 3, byKind: { esep: { cents: 1.271, runs: 2 }, deal_terms: { cents: 0.335, runs: 1 } } },
      fees: { zat: "50000", zec: "0.0005", usdCents: 25, deals: 1 },
      aiShareOfFeesPct: 6.4,
      reload: { enabled: false, sentTodayZec: "0", pending: false, last: null },
    });
  });
});

// ------------------------------------------------------------------ reloadIfLow, on the fake zecd only

function credits(over: { balance?: number | null; address?: string | null } = {}) {
  let balance = over.balance === undefined ? 50 : over.balance;
  const addr: AllowanceAddress | null = over.address === null ? null : { address: over.address ?? UA, uri: `zcash:${over.address ?? UA}`, requiredConfirmations: 3, balanceCents: balance };
  let invalidated = 0;
  const port: CreditsPort = {
    simulated: false,
    async allowanceAddress() { return addr; },
    async balanceCents() { return balance; },
    allowance: () => null,
    invalidate() { invalidated++; },
  };
  return { port, setBalance: (v: number | null) => { balance = v; }, invalidated: () => invalidated };
}

const ON = { OVERPAY_RELOAD_ENABLED: "1", OVERPAY_RELOAD_ZECD_URL: "http://127.0.0.1:28232", OVERPAY_RELOAD_TOPUP_ZAT: "200000", OVERPAY_RELOAD_MAX_DAY_ZAT: "500000" };

describe("reloadIfLow", () => {
  it("is off by default and moves nothing", async () => {
    const k = makeTestKit();
    const w = new MemZecd("reload", "mainnet");
    expect(reloadConfig({}).enabled).toBe(false);
    expect(await reloadIfLow(k.ctx, { credits: credits().port, wallet: w, cfg: reloadConfig({}) })).toEqual({ status: "disabled" });
    expect(w.sent).toHaveLength(0);
  });

  it("treats every spelling of this machine as one host", () => {
    const loop = ["http://localhost:28232", "http://127.0.0.1:28232", "http://127.1:28232", "http://[::1]:28232", "http://LOCALHOST.:28232",
      "http://0.0.0.0:28232", "http://[0:0:0:0:0:0:0:1]:28232", "http://[::ffff:127.0.0.1]:28232", "http://zecd.localhost:28232", "http://2130706433:28232"];
    for (const u of loop) expect(hostOf(u)).toBe("loopback:28232");
    expect(hostOf("http://127.0.0.1:18232")).not.toBe(hostOf("http://127.0.0.1:28232"));
    expect(hostOf("https://homeserver")).toBe("homeserver:443");
  });

  it("refuses the watch or escrow zecd under another loopback name, and the same wallet under any name", async () => {
    const k = makeTestKit({ ESCROW_ZECD_URL: "http://localhost:28232", ZECD_URL: "http://localhost:18232" });
    const w = new MemZecd("reload", "mainnet");
    for (const zecdUrl of ["http://127.0.0.1:28232", "http://[::1]:18232", "http://LOCALHOST.:28232", "http://0.0.0.0:18232"]) {
      expect((await reloadIfLow(k.ctx, { credits: credits().port, wallet: w, cfg: { ...reloadConfig(ON), zecdUrl } })).status).toBe("misconfigured");
    }
    // Another host name, but the watch wallet's seed: its first address gives it away.
    const twin = new MemZecd("watch", "testnet");
    expect(await reloadIfLow(k.ctx, { credits: credits().port, wallet: twin, cfg: { ...reloadConfig(ON), zecdUrl: "http://homeserver:38232" } }))
      .toMatchObject({ status: "misconfigured", detail: expect.stringContaining("same address") });
    // A wallet that cannot say its address is refused too.
    const mute = new MemZecd("reload", "mainnet");
    mute.addressAt = async () => { throw new Error("down"); };
    expect((await reloadIfLow(k.ctx, { credits: credits().port, wallet: mute, cfg: { ...reloadConfig(ON), zecdUrl: "http://homeserver:38232" } })).status).toBe("misconfigured");
    expect(w.sent.length + twin.sent.length + mute.sent.length).toBe(0);
  });

  it("refuses the escrow or watch wallet, by object or by URL", async () => {
    const k = makeTestKit({ ESCROW_ZECD_URL: "http://127.0.0.1:28232/", ZECD_URL: "http://127.0.0.1:18232" });
    const cfg = reloadConfig(ON);
    const w = new MemZecd("reload", "mainnet");
    expect((await reloadIfLow(k.ctx, { credits: credits().port, wallet: w, cfg })).status).toBe("misconfigured");   // same host:port as escrow
    const k2 = makeTestKit();
    expect((await reloadIfLow(k2.ctx, { credits: credits().port, wallet: k2.ctx.escrow!, cfg })).status).toBe("misconfigured");
    expect((await reloadIfLow(k2.ctx, { credits: credits().port, wallet: k2.ctx.watch, cfg })).status).toBe("misconfigured");
    expect((await reloadIfLow(k2.ctx, { credits: credits().port, wallet: w, cfg: { ...cfg, zecdUrl: "" } })).status).toBe("misconfigured");
    expect(w.sent).toHaveLength(0);
  });

  it("sends one capped top-up to the allowance address when low, then waits out the cooldown and the day's cap", async () => {
    const k = makeTestKit();
    const w = new MemZecd("reload", "mainnet");
    const c = credits({ balance: 50 });
    const cfg = reloadConfig(ON);
    const r = await reloadIfLow(k.ctx, { credits: c.port, wallet: w, cfg });
    expect(r).toMatchObject({ status: "sent", zat: 200_000 });
    expect(w.sent).toHaveLength(1);
    expect(w.sent[0]!.outputs).toEqual([{ address: UA, zat: 200_000, memo: expect.stringMatching(/^qaqpa overpay reload 2026-12-19 \d+$/) }]);
    expect(c.invalidated()).toBe(1);
    expect((await reloadIfLow(k.ctx, { credits: c.port, wallet: w, cfg })).status).toBe("cooldown");   // credits take ~75 s to land
    k.clock.advance(1801);
    expect((await reloadIfLow(k.ctx, { credits: c.port, wallet: w, cfg })).status).toBe("sent");
    k.clock.advance(1801);
    expect((await reloadIfLow(k.ctx, { credits: c.port, wallet: w, cfg })).status).toBe("daily_cap");   // 0.004 sent, cap 0.005
    expect(w.sent).toHaveLength(2);
    expect((await creditsAdmin(k.ctx, c.port, ON)).reload).toMatchObject({ enabled: true, sentTodayZec: "0.004", pending: false, last: { zec: "0.002" } });
  });

  it("does nothing when credits are fine, unknown, or the address is missing, pinned elsewhere or not mainnet", async () => {
    const k = makeTestKit();
    const w = new MemZecd("reload", "mainnet");
    const cfg = reloadConfig(ON);
    expect((await reloadIfLow(k.ctx, { credits: credits({ balance: 500 }).port, wallet: w, cfg })).status).toBe("not_low");
    expect((await reloadIfLow(k.ctx, { credits: credits({ balance: null }).port, wallet: w, cfg })).status).toBe("unknown_balance");
    expect((await reloadIfLow(k.ctx, { credits: credits({ address: null }).port, wallet: w, cfg })).status).toBe("no_address");
    expect((await reloadIfLow(k.ctx, { credits: credits().port, wallet: w, cfg: { ...cfg, pinnedAddress: "u1pinned" } })).status).toBe("address_mismatch");
    expect((await reloadIfLow(k.ctx, { credits: credits().port, wallet: new MemZecd("t", "testnet"), cfg })).status).toBe("no_address");
    w.balanceZat = 200_000;   // not enough for the top-up plus the network fee
    expect((await reloadIfLow(k.ctx, { credits: credits().port, wallet: w, cfg })).status).toBe("insufficient_funds");
    expect(w.sent).toHaveLength(0);
  });

  it("clamps the caps from the environment and refuses a top-up above them", () => {
    const c = reloadConfig({ OVERPAY_RELOAD_ENABLED: "1", OVERPAY_RELOAD_TOPUP_ZAT: "900000000", OVERPAY_RELOAD_MAX_TOPUP_ZAT: "900000000", OVERPAY_RELOAD_MAX_DAY_ZAT: "-5" });
    expect(c).toMatchObject({ maxTopUpZat: 5_000_000, topUpZat: 5_000_000, maxDayZat: 1_000_000 });
  });

  it("a send with an unknown outcome blocks the next one; after 30 minutes with no answer it stays counted and the cooldown restarts", async () => {
    const k = makeTestKit();
    const w = new MemZecd("reload", "mainnet");
    const c = credits();
    const cfg = reloadConfig(ON);
    w.failNextSend = "timeout";
    expect(await reloadIfLow(k.ctx, { credits: c.port, wallet: w, cfg })).toMatchObject({ status: "pending" });
    k.clock.advance(600);
    expect(await reloadIfLow(k.ctx, { credits: c.port, wallet: w, cfg })).toMatchObject({ status: "pending", detail: "a top-up is in flight" });
    k.clock.advance(1300);
    expect((await reloadIfLow(k.ctx, { credits: c.port, wallet: w, cfg })).status).toBe("cooldown");   // never given back to the day
    expect((await creditsAdmin(k.ctx, c.port, ON)).reload).toMatchObject({ sentTodayZec: "0.002", pending: false, last: { zec: "0.002", txid: null } });
    k.clock.advance(1801);
    expect((await reloadIfLow(k.ctx, { credits: c.port, wallet: w, cfg })).status).toBe("sent");
    k.clock.advance(1801);
    expect((await reloadIfLow(k.ctx, { credits: c.port, wallet: w, cfg })).status).toBe("daily_cap");   // 0.002 unknown + 0.002 sent, cap 0.005
    expect(w.sent).toHaveLength(1);
  });

  it("a zecd restart (the operation forgotten) is not a failure: the memo settles it and nothing is sent twice", async () => {
    const k = makeTestKit();
    const w = new MemZecd("reload", "mainnet");
    const c = credits();   // the credits have not landed yet: still low
    const cfg = reloadConfig(ON);
    let calls = 0;
    (w as ZecdClient).operationResult = async () => (++calls === 1 ? { status: "executing", txid: null, error: null } : { status: "failed", txid: null, error: "unknown operation" });
    expect((await reloadIfLow(k.ctx, { credits: c.port, wallet: w, cfg })).status).toBe("sent");
    k.clock.advance(120);
    expect((await reloadIfLow(k.ctx, { credits: c.port, wallet: w, cfg })).status).toBe("cooldown");   // settled by its memo
    expect(w.sent).toHaveLength(1);
    expect((await creditsAdmin(k.ctx, c.port, ON)).reload).toMatchObject({ sentTodayZec: "0.002", pending: false, last: { txid: w.sent[0]!.txid } });

    // Forgotten right after the send, and the memo lookup failing: pending, still counted, for as long as zecd cannot answer.
    const k2 = makeTestKit();
    const w2 = new MemZecd("reload", "mainnet");
    w2.operationResult = async () => ({ status: "failed", txid: null, error: "unknown operation" });
    expect(await reloadIfLow(k2.ctx, { credits: c.port, wallet: w2, cfg })).toMatchObject({ status: "pending", detail: expect.stringContaining("unknown") });
    w2.sentTxWithMemo = async () => { throw new Error("zecd down"); };
    k2.clock.advance(7200);
    expect(await reloadIfLow(k2.ctx, { credits: c.port, wallet: w2, cfg })).toMatchObject({ status: "pending", detail: "a top-up is in flight" });
    expect((await creditsAdmin(k2.ctx, c.port, ON)).reload).toMatchObject({ sentTodayZec: "0.002", pending: true });
    expect(w2.sent).toHaveLength(1);
  });

  it("two concurrent runs send once", async () => {
    const k = makeTestKit();
    const w = new MemZecd("reload", "mainnet");
    const c = credits();
    const cfg = reloadConfig(ON);
    const rs = await Promise.all([1, 2, 3].map(() => reloadIfLow(k.ctx, { credits: c.port, wallet: w, cfg })));
    expect(rs.filter((r) => r.status === "sent")).toHaveLength(1);
    expect(w.sent).toHaveLength(1);
    expect((await creditsAdmin(k.ctx, c.port, ON)).reload).toMatchObject({ sentTodayZec: "0.002" });
  });

  it("a failed operation releases the day's total and records nothing", async () => {
    const k = makeTestKit();
    const w = new MemZecd("reload", "mainnet");
    w.failNextOperation = "Insufficient funds: 0 zatoshis spendable";
    const c = credits();
    const cfg = reloadConfig(ON);
    expect(await reloadIfLow(k.ctx, { credits: c.port, wallet: w, cfg })).toMatchObject({ status: "failed" });
    expect((await creditsAdmin(k.ctx, c.port, ON)).reload).toMatchObject({ sentTodayZec: "0", pending: false, last: null });
    expect((await reloadIfLow(k.ctx, { credits: c.port, wallet: w, cfg })).status).toBe("sent");
  });
});

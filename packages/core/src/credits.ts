// Overpay credits: the allowance (top-up) address, the Core balance, AI spend against Kepil fee revenue, and an
// opt-in reload from a separate, capped mainnet spending wallet. Owner: W-AI. Spec: research/overpay.md §4.
//
// Overpay takes only mainnet ZEC. The allowance address is permanent per account: anything sent to it becomes Core
// credits (what AI inference spends) after 3 confirmations. This module only reads Overpay (GET requests); the one
// thing that moves money is reloadIfLow, which is off unless OVERPAY_RELOAD_ENABLED=1 and never uses the escrow or
// the watch wallet.
import { Client } from "@overpay/sdk";
import type { Ctx, ZecdClient } from "./ports.ts";
import { all, kvGet, kvSet, run } from "./db.ts";
import { almatyDate, zatToZec } from "./money.ts";
import { incomeItems } from "./ledger.ts";
import { lastPaymentReading, type PaymentReading } from "./overpay.ts";
import { looksLikeAddress } from "./mem-zecd.ts";
import { createZecdClient } from "./zecd.ts";

export const ALLOWANCE_PATH = "/api/v1/merchant_credits/allowance_address";

export interface AllowanceAddress {
  address: string;                 // shielded unified address, mainnet (u1…)
  uri: string;                     // ZIP-321 "zcash:<address>" with no amount
  requiredConfirmations: number | null;
  balanceCents: number | null;     // Core credits, as the same response gives them
}

/** The part of the SDK client this module uses; tests pass a stub. */
export interface CreditsClientLike {
  execute(req: { method: string; path: string }): Promise<{ data: unknown }>;
  wallet(): { coreBalanceCents(): Promise<number> };
}

export interface CreditsPort {
  readonly simulated: boolean;
  /** The account's permanent top-up address; null when Overpay is not configured or did not answer with a valid one. */
  allowanceAddress(opts?: { fresh?: boolean }): Promise<AllowanceAddress | null>;
  /** Core credits in cents; null when unknown. Cached for `ttlMs`. */
  balanceCents(opts?: { fresh?: boolean }): Promise<number | null>;
  /** The key's spend allowance left and when it resets, from the newest paid order (null before the first one). */
  allowance(): PaymentReading | null;
  /** Forget cached values (after a top-up). */
  invalidate(): void;
}

const cents = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null);

/**
 * Checks Overpay's answer before anything is shown or paid to it: a mainnet unified or Sapling address. The top-up
 * URI is built here as exactly "zcash:<that address>"; Overpay's own payment_uri is ignored, so the QR can never
 * carry a web link, an amount or a second recipient (ZIP-321 numbered fields such as amount.1 / address.1).
 */
export function parseAllowance(data: unknown): AllowanceAddress | null {
  if (!data || typeof data !== "object") return null;
  const d = data as Record<string, unknown>;
  const address = typeof d.address === "string" ? d.address.trim() : "";
  if (address.length > 600 || !looksLikeAddress(address, "mainnet")) return null;
  const uri = `zcash:${address}`;
  const rc = Number(d.required_confirmations);
  return { address, uri, requiredConfirmations: Number.isInteger(rc) && rc >= 0 && rc < 1000 ? rc : null, balanceCents: cents(d.balance_cents) };
}

export function createCredits(opts: {
  baseUrl: string; token: string; client?: CreditsClientLike;
  /** Balance cache, default 60 s. The address is kept for an hour (it is permanent per account). */
  ttlMs?: number; nowMs?: () => number;
  reading?: () => PaymentReading | null;
}): CreditsPort {
  const client: CreditsClientLike = opts.client ?? (new Client({ baseUrl: opts.baseUrl, token: opts.token }) as unknown as CreditsClientLike);
  const now = opts.nowMs ?? Date.now;
  const ttl = opts.ttlMs ?? 60_000;
  let addr: { v: AllowanceAddress; at: number } | null = null;
  let bal: { v: number; at: number } | null = null;
  let addrFlight: Promise<AllowanceAddress | null> | null = null;
  let balFlight: Promise<number | null> | null = null;

  async function fetchAllowance(): Promise<AllowanceAddress | null> {
    try {
      const res = await client.execute({ method: "GET", path: ALLOWANCE_PATH });
      const v = parseAllowance(res.data);
      if (v) {
        addr = { v, at: now() };
        if (v.balanceCents !== null) bal = { v: v.balanceCents, at: now() };
      }
      return v ?? addr?.v ?? null;
    } catch {
      return addr?.v ?? null;   // keep the last good one; never pass the error (it may name the request) on
    }
  }

  return {
    simulated: false,
    async allowanceAddress(o) {
      if (!o?.fresh && addr && now() - addr.at < 3_600_000) return addr.v;
      addrFlight ??= fetchAllowance().finally(() => { addrFlight = null; });
      return addrFlight;
    },
    async balanceCents(o) {
      if (!o?.fresh && bal && now() - bal.at < ttl) return bal.v;
      balFlight ??= (async () => {
        try {
          const v = cents(await client.wallet().coreBalanceCents());
          if (v !== null) bal = { v, at: now() };
          return v ?? bal?.v ?? null;
        } catch { return bal?.v ?? null; }
      })().finally(() => { balFlight = null; });
      return balFlight;
    },
    allowance: () => (opts.reading ?? lastPaymentReading)(),
    invalidate() { addr = null; bal = null; },
  };
}

/** DEMO_MODE and CI: no Overpay account, so no address; a fixed balance like FakeOverpay's. */
export function createFakeCredits(): CreditsPort {
  return {
    simulated: true,
    async allowanceAddress() { return null; },
    async balanceCents() { return 5000; },
    allowance: () => null,
    invalidate() {},
  };
}

const ports = new WeakMap<object, CreditsPort>();
/** The credits port for this server: live when an Overpay token is set and the AI is live, else the fake. */
export function creditsFor(ctx: Ctx): CreditsPort {
  let p = ports.get(ctx.cfg);
  if (!p) {
    p = ctx.cfg.OVERPAY_TOKEN && !ctx.ai.simulated ? createCredits({ baseUrl: ctx.cfg.OVERPAY_BASE_URL, token: ctx.cfg.OVERPAY_TOKEN }) : createFakeCredits();
    ports.set(ctx.cfg, p);
  }
  return p;
}

// ---------------------------------------------------------------- admin DTO

export interface CreditsDTO {
  simulated: boolean;
  /** Overpay credits are loaded with mainnet ZEC only, whatever network the passes run on. */
  network: "mainnet";
  balanceCents: number | null;
  /** The developer key's spend limit left and its reset time, from the newest paid order; UNVERIFIED field names. */
  allowanceLeftCents: number | null;
  resetsAt: string | null;
  topUp: { address: string; uri: string; requiredConfirmations: number | null } | null;
  /** All recorded AI calls (ai_runs), by kind. */
  ai: { cents: number; runs: number; byKind: Record<string, { cents: number; runs: number }> };
  /** Kepil fees kept on confirmed releases (the ledger's deal_fee items), valued at each release day's ZEC/USD. */
  fees: { zat: string; zec: string; usdCents: number | null; deals: number };
  /** AI spend as a share of fee revenue, %; null while there is no fee revenue in USD. */
  aiShareOfFeesPct: number | null;
  reload: ReloadStatus;
  fetchedAt: string;
}

export async function creditsAdmin(ctx: Ctx, credits: CreditsPort = creditsFor(ctx), env: NodeJS.ProcessEnv = process.env): Promise<CreditsDTO> {
  const [topUp, balanceCents] = await Promise.all([credits.allowanceAddress(), credits.balanceCents()]);
  const reading = credits.allowance();

  const rows = all<{ kind: string; cost_cents: number }>(ctx.db, "SELECT kind, cost_cents FROM ai_runs");
  const byKind: Record<string, { cents: number; runs: number }> = {};
  for (const r of rows) {
    const k = (byKind[r.kind] ??= { cents: 0, runs: 0 });
    k.cents += Number(r.cost_cents || 0); k.runs++;
  }
  for (const k of Object.values(byKind)) k.cents = Math.round(k.cents * 10000) / 10000;
  const aiCents = Math.round(rows.reduce((a, r) => a + Number(r.cost_cents || 0), 0) * 10000) / 10000;

  const fees = incomeItems(ctx, "2000-01-01", "2999-12-31").filter((i) => i.source === "deal_fee");
  const feeZat = fees.reduce((a, i) => a + i.zat, 0);
  const priced = fees.filter((i) => i.zecUsdMicros > 0);
  const usdCents = priced.length
    ? Math.round(priced.reduce((a, i) => a + Number((BigInt(i.zat) * BigInt(i.zecUsdMicros) * 10000n) / 10n ** 12n), 0)) / 10000
    : null;

  return {
    simulated: credits.simulated,
    network: "mainnet",
    balanceCents,
    allowanceLeftCents: reading?.allowanceLeftCents ?? null,
    resetsAt: reading?.resetsAt ?? null,
    topUp: topUp ? { address: topUp.address, uri: topUp.uri, requiredConfirmations: topUp.requiredConfirmations } : null,
    ai: { cents: aiCents, runs: rows.length, byKind },
    fees: { zat: String(feeZat), zec: zatToZec(feeZat), usdCents, deals: fees.length },
    aiShareOfFeesPct: usdCents ? Math.round((aiCents / usdCents) * 1000) / 10 : null,
    reload: reloadStatus(ctx, reloadConfig(env)),
    fetchedAt: new Date(ctx.clock.now() * 1000).toISOString(),
  };
}

// ---------------------------------------------------------------- reloadIfLow (off by default)

export interface ReloadConfig {
  enabled: boolean;
  /** The separate mainnet spending zecd (its own wallet). Never the escrow or the watch zecd. */
  zecdUrl: string; rpcUser: string; rpcPassword: string; account: number;
  /** Reload when Core credits fall below this. */
  minCents: number;
  /** ZEC per top-up, and the hard caps: per top-up and per Almaty day. */
  topUpZat: number; maxTopUpZat: number; maxDayZat: number;
  /** No second top-up within this many seconds: credits arrive ~75 s after the send (3 confirmations). */
  cooldownSec: number;
  /** When set, the allowance address Overpay returns must equal this, or nothing is sent. */
  pinnedAddress: string;
}

const envInt = (v: string | undefined, d: number, max: number): number => {
  const n = Number(v);
  return v !== undefined && v !== "" && Number.isSafeInteger(n) && n >= 0 ? Math.min(n, max) : d;
};

/** OVERPAY_RELOAD_*: off unless OVERPAY_RELOAD_ENABLED=1. Caps are clamped: 0.05 ZEC per top-up, 0.2 ZEC a day. */
export function reloadConfig(env: NodeJS.ProcessEnv = process.env): ReloadConfig {
  const maxTopUpZat = envInt(env.OVERPAY_RELOAD_MAX_TOPUP_ZAT, 500_000, 5_000_000);       // default 0.005 ZEC
  return {
    enabled: env.OVERPAY_RELOAD_ENABLED === "1",
    zecdUrl: (env.OVERPAY_RELOAD_ZECD_URL ?? "").trim(),
    rpcUser: env.OVERPAY_RELOAD_ZECD_RPC_USER ?? "",
    rpcPassword: env.OVERPAY_RELOAD_ZECD_RPC_PASSWORD ?? "",
    account: envInt(env.OVERPAY_RELOAD_ZECD_ACCOUNT, 0, 1000),
    minCents: envInt(env.OVERPAY_RELOAD_MIN_CENTS, 100, 10_000),
    topUpZat: Math.min(envInt(env.OVERPAY_RELOAD_TOPUP_ZAT, 200_000, 5_000_000), maxTopUpZat),   // default 0.002 ZEC
    maxTopUpZat,
    maxDayZat: envInt(env.OVERPAY_RELOAD_MAX_DAY_ZAT, 1_000_000, 20_000_000),                 // default 0.01 ZEC
    cooldownSec: envInt(env.OVERPAY_RELOAD_COOLDOWN_SEC, 1800, 86_400),
    pinnedAddress: (env.OVERPAY_RELOAD_ADDRESS ?? "").trim(),
  };
}

export interface ReloadStatus {
  enabled: boolean;
  minCents: number; topUpZec: string; maxTopUpZec: string; maxDayZec: string;
  sentTodayZec: string;
  pending: boolean;
  last: { at: string; zec: string; txid: string | null } | null;
}

const K = { pending: "overpay_reload:pending", last: "overpay_reload:last", day: (d: string) => `overpay_reload:day:${d}` };

function reloadStatus(ctx: Ctx, cfg: ReloadConfig): ReloadStatus {
  const today = almatyDate(ctx.clock.now());
  const last = kvJson<{ at: number; zat: number; txid: string | null }>(ctx, K.last);
  return {
    enabled: cfg.enabled, minCents: cfg.minCents,
    topUpZec: zatToZec(cfg.topUpZat), maxTopUpZec: zatToZec(cfg.maxTopUpZat), maxDayZec: zatToZec(cfg.maxDayZat),
    sentTodayZec: zatToZec(Number(kvGet(ctx.db, K.day(today)) ?? 0)),
    pending: kvGet(ctx.db, K.pending) !== null,
    last: last ? { at: new Date(last.at * 1000).toISOString(), zec: zatToZec(last.zat), txid: last.txid } : null,
  };
}

function kvJson<T>(ctx: Ctx, key: string): T | null {
  try { const v = kvGet(ctx.db, key); return v ? (JSON.parse(v) as T) : null; } catch { return null; }
}

/** The spending zecd for reloads, from OVERPAY_RELOAD_ZECD_*; always mainnet. */
export function createReloadWallet(cfg: ReloadConfig): ZecdClient {
  return createZecdClient({ url: cfg.zecdUrl, user: cfg.rpcUser, password: cfg.rpcPassword, account: cfg.account, network: "mainnet" });
}

export type ReloadResult =
  | { status: "disabled" | "misconfigured" | "not_low" | "unknown_balance" | "no_address" | "address_mismatch" | "cooldown" | "daily_cap" | "insufficient_funds" | "pending"; detail?: string }
  | { status: "sent"; zat: number; opid: string; txid: string | null }
  | { status: "failed"; detail: string };

/** host:port with every spelling of this machine (localhost, 127.x, ::1, 0.0.0.0, a trailing dot) as "loopback". */
export function hostOf(u: string): string {
  try {
    const x = new URL(u);   // WHATWG parsing already turns 127.1, 2130706433 and 0:0:0:0:0:0:0:1 into 127.0.0.1 / [::1]
    let h = x.hostname.toLowerCase().replace(/\.+$/, "");
    if (h.startsWith("[") && h.endsWith("]")) h = h.slice(1, -1);
    if (h === "localhost" || h.endsWith(".localhost") || /^127\./.test(h) || h === "0.0.0.0" || h === "::1" || h === "::"
      || /^::ffff:(127\.|7f[0-9a-f]{2}:)/.test(h)) h = "loopback";
    return `${h}:${x.port || (x.protocol === "https:" ? "443" : "80")}`;
  } catch { return u.trim().toLowerCase(); }
}
const NETWORK_FEE_ZAT = 10_000;
/** zecd forgot the operation (it restarted): the send may still have happened. Same test as deals.ts. */
const UNKNOWN_OP = /^unknown (operation|opid)/i;

/** The reload wallet's first address must differ from the watch and the escrow wallet's: catches the same wallet
 * behind another host name. Fails closed when any of them cannot answer. */
async function walletOverlap(ctx: Ctx, wallet: ZecdClient): Promise<string | null> {
  try {
    const mine = await wallet.addressAt(0);
    const others = await Promise.all([ctx.watch, ctx.escrow].filter((w): w is ZecdClient => !!w).map((w) => w.addressAt(0)));
    return !mine || others.includes(mine) ? "the reload wallet has the same address as the watch or escrow wallet" : null;
  } catch {
    return "could not compare the reload wallet with the watch and escrow wallets";
  }
}

/**
 * One check, at most one top-up. Every rule fails closed:
 * - OVERPAY_RELOAD_ENABLED=1 and a reload zecd URL whose host:port is neither ZECD_URL's nor ESCROW_ZECD_URL's (any
 *   loopback spelling counts as the same host), a wallet object that is neither ctx.watch nor ctx.escrow, and a first
 *   address that differs from theirs;
 * - Core credits known and below minCents; the allowance address valid for mainnet and, if pinned, equal to the pin;
 * - no send in flight, none in the last cooldownSec, the amount within the per-top-up cap and the Almaty-day cap,
 *   and the wallet able to pay it plus the network fee. The caps are checked again, with no await in between, right
 *   before the day's total and the pending marker are written, so two concurrent runs cannot both send.
 * A send stays counted against the day once written. Only a known operation that zecd reports failed gives the
 * amount back; a forgotten one ("unknown operation" after a zecd restart) is looked up by its memo. With no answer
 * after 30 minutes it stays counted and the cooldown starts again. Tests run it on MemZecd; never on the escrow wallet.
 */
export async function reloadIfLow(ctx: Ctx, deps: { credits: CreditsPort; wallet: ZecdClient; cfg: ReloadConfig }): Promise<ReloadResult> {
  const { credits, wallet, cfg } = deps;
  if (!cfg.enabled) return { status: "disabled" };
  const ownWallet = "the reload wallet must be its own zecd, never the watch or escrow wallet";
  if (!cfg.zecdUrl || wallet === ctx.watch || wallet === ctx.escrow
    || [ctx.cfg.ZECD_URL, ctx.cfg.ESCROW_ZECD_URL].filter(Boolean).some((u) => hostOf(u) === hostOf(cfg.zecdUrl))) {
    return { status: "misconfigured", detail: ownWallet };
  }
  if (cfg.topUpZat <= 0 || cfg.topUpZat > cfg.maxTopUpZat || cfg.topUpZat > cfg.maxDayZat) return { status: "misconfigured", detail: "top-up above its caps" };
  const overlap = await walletOverlap(ctx, wallet);
  if (overlap) return { status: "misconfigured", detail: overlap };

  const now = ctx.clock.now();
  const today = almatyDate(now);

  // 1. A send in flight: settle it first.
  const pend = kvJson<{ memo: string; opid: string | null; zat: number; at: number }>(ctx, K.pending);
  if (pend) {
    const settled = await settlePending(ctx, wallet, pend, now);
    if (settled !== "cleared") return { status: "pending", detail: settled };
  }
  const last = kvJson<{ at: number }>(ctx, K.last);
  if (last && now - last.at < cfg.cooldownSec) return { status: "cooldown" };

  // 2. Low?
  const balance = await credits.balanceCents({ fresh: true });
  if (balance === null) return { status: "unknown_balance" };
  if (balance >= cfg.minCents) return { status: "not_low" };

  // 3. Where to.
  const a = await credits.allowanceAddress({ fresh: true });
  if (!a) return { status: "no_address" };
  if (cfg.pinnedAddress && a.address !== cfg.pinnedAddress) return { status: "address_mismatch" };
  if (!(await wallet.validateAddress(a.address).catch(() => false))) return { status: "no_address", detail: "the reload wallet refuses the address" };

  // 4. Caps and funds.
  if (Number(kvGet(ctx.db, K.day(today)) ?? 0) + cfg.topUpZat > cfg.maxDayZat) return { status: "daily_cap" };
  const spendable = await wallet.spendableZat().catch(() => -1);
  if (spendable < cfg.topUpZat + NETWORK_FEE_ZAT) return { status: "insufficient_funds" };

  // 5. Claim the send. No await from here to the two kvSet calls, so a concurrent run that got this far too sees the
  // other's marker. The day's total and the pending marker are written before the send: a crash cannot pay twice.
  if (kvGet(ctx.db, K.pending) !== null) return { status: "pending", detail: "a top-up is in flight" };
  const lastNow = kvJson<{ at: number }>(ctx, K.last);
  if (lastNow && now - lastNow.at < cfg.cooldownSec) return { status: "cooldown" };
  const sentToday = Number(kvGet(ctx.db, K.day(today)) ?? 0);
  if (sentToday + cfg.topUpZat > cfg.maxDayZat) return { status: "daily_cap" };
  const memo = `qaqpa overpay reload ${today} ${now}`;
  kvSet(ctx.db, K.day(today), String(sentToday + cfg.topUpZat));
  kvSet(ctx.db, K.pending, JSON.stringify({ memo, opid: null, zat: cfg.topUpZat, at: now }));
  let opid: string;
  try {
    ({ opid } = await wallet.sendMany([{ address: a.address, zat: cfg.topUpZat, memo }]));
  } catch (e) {
    ctx.log.warn("overpay.reload send failed", { error: String((e as Error).message).slice(0, 120) });
    return { status: "pending", detail: "send outcome unknown; checked again on the next run" };
  }
  kvSet(ctx.db, K.pending, JSON.stringify({ memo, opid, zat: cfg.topUpZat, at: now }));
  const r = await wallet.operationResult(opid).catch(() => null);
  if (r?.status === "failed" && !UNKNOWN_OP.test(r.error ?? "")) {
    clearPending(ctx, cfg.topUpZat, today);   // zecd knows the operation and says it moved nothing
    return { status: "failed", detail: (r.error ?? "operation failed").slice(0, 120) };
  }
  credits.invalidate();
  if (r?.status === "failed") return { status: "pending", detail: "send outcome unknown; checked again on the next run" };
  if (r?.status === "success") finishPending(ctx, r.txid, cfg.topUpZat, now);
  // No txid in the log (PRIV-8): it is in kv (overpay reload last) and the result; logs outlive retention.
  ctx.log.info("overpay.reload sent", { zec: zatToZec(cfg.topUpZat), confirmed: r?.status === "success" });
  return { status: "sent", zat: cfg.topUpZat, opid, txid: r?.status === "success" ? r.txid : null };
}

const IN_FLIGHT = "a top-up is in flight";

/**
 * The memo first: a transaction that carries it settles the send whatever zecd says of the operation. A failed
 * lookup changes nothing. Only a known operation that zecd reports failed gives the amount back to the day; an
 * unknown one (zecd restarted) is not a failure. After 30 minutes with no answer the send is kept as sent (still
 * counted against the day, txid unknown) and the cooldown starts from now.
 */
async function settlePending(ctx: Ctx, wallet: ZecdClient, p: { memo: string; opid: string | null; zat: number; at: number }, now: number): Promise<"cleared" | string> {
  let found: string | null;
  try { found = await wallet.sentTxWithMemo(p.memo); } catch { return IN_FLIGHT; }
  if (found) { finishPending(ctx, found, p.zat, p.at); return "cleared"; }
  if (p.opid) {
    const r = await wallet.operationResult(p.opid).catch(() => null);
    if (r?.status === "success") { finishPending(ctx, r.txid, p.zat, p.at); return "cleared"; }
    if (r?.status === "failed" && !UNKNOWN_OP.test(r.error ?? "")) { clearPending(ctx, p.zat, almatyDate(p.at)); return "cleared"; }
  }
  if (now - p.at > 1800) {
    ctx.log.warn("overpay.reload outcome unknown after 30 min; kept as sent", { zec: zatToZec(p.zat) });
    finishPending(ctx, null, p.zat, now);
    return "cleared";
  }
  return IN_FLIGHT;
}

function finishPending(ctx: Ctx, txid: string | null, zat: number, at: number): void {
  kvSet(ctx.db, K.last, JSON.stringify({ at, zat, txid }));
  run(ctx.db, "DELETE FROM kv WHERE key = ?", K.pending);
}

function clearPending(ctx: Ctx, zat: number, day: string): void {
  const sent = Number(kvGet(ctx.db, K.day(day)) ?? 0);
  kvSet(ctx.db, K.day(day), String(Math.max(0, sent - zat)));
  run(ctx.db, "DELETE FROM kv WHERE key = ?", K.pending);
}

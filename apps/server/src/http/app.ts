// HTTP API (Hono). Exact shapes of docs/spec/api-contract.md; the web app reaches it through its /api/* proxy.
import { Hono, type Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import { getConnInfo } from "@hono/node-server/conninfo";
import { timingSafeEqual } from "node:crypto";
import { isIPv6 } from "node:net";
import { z } from "zod";
import type { Ctx } from "@qaqpa/core/ports";
import type { HealthDTO, PublicHealthDTO } from "@qaqpa/core/dto";
import { AppError } from "@qaqpa/core/common";
import { all, dealsAcceptedWithoutTelegram } from "@qaqpa/core/db";
import { kztToTiyn } from "@qaqpa/core/money";
import * as passes from "@qaqpa/core/passes";
import * as deals from "@qaqpa/core/deals";
import * as ledger from "@qaqpa/core/ledger";
import * as esep from "@qaqpa/core/esep";
import { buildForm910 } from "@qaqpa/core/tax-form";
import { reconcile } from "@qaqpa/core/reconcile";
import * as reports from "@qaqpa/core/reports";
import { creditsAdmin } from "@qaqpa/core/credits";
import { dealAiCosts } from "@qaqpa/core/terms";
import { openDemoDeal } from "../demo.ts";
import { mountMiniApp } from "./miniapp-routes.ts";

const fail = (code: ConstructorParameters<typeof AppError>[0], message: string) => new AppError(code, message);
const err = (code: string, message: string) => ({ error: { code, message } });

const Date10 = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD");
const Month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Use YYYY-MM");
const Range = z.object({ from: Date10, to: Date10 });
const EsepIn = Range.extend({ regime: z.enum(["self_employed", "simplified", "general"]), lang: z.enum(["ru", "en", "kk"]) });
const Periods = z.number().int().min(1).max(120);
const ZecAmount = z.string().regex(/^\d{1,8}(\.\d{1,8})?$/, "Use ZEC like 0.05");

/** Largest request body the API reads: an Esep upload (reports.ts REPORT_MAX_CSV_CHARS) fits; every other body is under 2 KB. */
export const MAX_BODY_BYTES = 16 * 1024;

function parse<T>(schema: z.ZodType<T>, data: unknown): T {
  const r = schema.safeParse(data);
  if (!r.success) {
    const i = r.error.issues[0];
    throw fail("invalid", i ? `${i.path.join(".") || "input"}: ${i.message}` : "Invalid input");
  }
  return r.data;
}

async function body(c: Context, optional = false): Promise<unknown> {
  const text = await c.req.text();
  if (!text.trim()) { if (optional) return {}; throw fail("invalid", "JSON body required"); }
  try { return JSON.parse(text); } catch { throw fail("invalid", "Body is not valid JSON"); }
}

/**
 * Rate-limit key. By default the TCP peer: X-Forwarded-For is written by the client and would let anyone
 * pick a fresh key per request. With TRUST_PROXY=1 (the API is reachable only through our own proxy) the key
 * is the LAST X-Forwarded-For value, the hop that proxy appended; earlier values are still client-supplied.
 */
export function clientIp(c: Context, trustProxy: boolean): string {
  if (trustProxy) {
    const last = (c.req.header("x-forwarded-for") ?? "").split(",").map((s) => s.trim()).filter(Boolean).at(-1);
    if (last) return last;
  }
  try {
    return getConnInfo(c).remote.address ?? "unknown";
  } catch {
    return "unknown"; // no Node socket (app.request in tests)
  }
}

/** The 8 groups of an IPv6 address (a trailing dotted IPv4 part becomes the last two); null when it does not parse. */
function ipv6Groups(s: string): number[] | null {
  const v4 = /(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(s);
  const hex = v4 ? `${s.slice(0, v4.index)}${((+v4[1]! << 8) | +v4[2]!).toString(16)}:${((+v4[3]! << 8) | +v4[4]!).toString(16)}` : s;
  const parts = hex.split("::");
  if (parts.length > 2) return null;
  const head = parts[0] ? parts[0].split(":") : [];
  const tail = parts.length === 2 && parts[1] ? parts[1].split(":") : [];
  const fill = parts.length === 2 ? 8 - head.length - tail.length : 0;
  const groups = [...head, ...Array<string>(Math.max(0, fill)).fill("0"), ...tail].map((x) => (/^[0-9a-f]{1,4}$/i.test(x) ? parseInt(x, 16) : NaN));
  return groups.length === 8 && groups.every((x) => Number.isInteger(x)) ? groups : null;
}

/**
 * The rate-limit key of a client address (AUTH-2). One IPv6 host or customer usually gets a whole /64, so a key per
 * full IPv6 address would give it a new budget per request: an IPv6 address counts by its /64 ("2001:db8:1:2::/64").
 * An IPv4-mapped (::ffff:a.b.c.d) or NAT64 (64:ff9b::a.b.c.d) address counts as its IPv4 address; IPv4 and anything
 * that is not an address ("unknown" without a socket) stay as they are.
 */
export function limitKey(ip: string): string {
  const s = ip.trim().replace(/^\[(.*)\]$/, "$1").split("%")[0]!;
  if (!isIPv6(s)) return ip;
  const g = ipv6Groups(s);
  if (!g) return ip;
  const v4 = `${g[6]! >> 8}.${g[6]! & 255}.${g[7]! >> 8}.${g[7]! & 255}`;
  if (g.slice(0, 5).every((x) => x === 0) && g[5] === 0xffff) return v4;
  if (g[0] === 0x64 && g[1] === 0xff9b && g.slice(2, 6).every((x) => x === 0)) return v4;
  return `${g.slice(0, 4).map((x) => x.toString(16)).join(":")}::/64`;
}

/** Keys one Limiter holds at most; a new key past it drops the oldest window (AUTH-3). */
export const LIMITER_MAX_KEYS = 50_000;

/**
 * Fixed-window counter per key, in memory. Expired keys are swept at most once per window, and the map never holds
 * more than `maxKeys` keys (a new one drops the oldest window), so a flood of fresh keys costs O(1) per request and
 * bounded memory (AUTH-3). Map order is window-start order: a key is re-inserted only when its window starts.
 */
export class Limiter {
  private hits = new Map<string, { start: number; n: number }>();
  private lastSweep = 0;
  constructor(private now: () => number, private max: number, private windowSec = 60, private maxKeys = LIMITER_MAX_KEYS) {}
  /** Keys held now (tests). */
  get size(): number { return this.hits.size; }
  /** True when the key has used up its window (max hits counted), without counting a new one. */
  full(key: string): boolean {
    const h = this.hits.get(key);
    return !!h && this.now() - h.start < this.windowSec && h.n >= this.max;
  }
  /** Count one hit; true while within the limit. */
  hit(key: string): boolean {
    const t = this.now();
    const h = this.hits.get(key);
    if (!h || t - h.start >= this.windowSec) {
      if (t - this.lastSweep >= this.windowSec) {
        for (const [k, v] of this.hits) if (t - v.start >= this.windowSec) this.hits.delete(k);
        this.lastSweep = t;
      }
      this.hits.delete(key);
      if (this.hits.size >= this.maxKeys) {
        const oldest = this.hits.keys().next().value;
        if (oldest !== undefined) this.hits.delete(oldest);
      }
      this.hits.set(key, { start: t, n: 1 });
      return true;
    }
    h.n++;
    return h.n <= this.max;
  }
}

/** GET /api/health for anyone: whether each part works, never balances or credit (those are admin-only). */
export type PublicHealth = PublicHealthDTO;
export function publicHealth(h: HealthDTO): PublicHealth {
  return {
    testnet: h.testnet, demo: h.demo, network: h.network,
    zecd: { ok: h.zecd.ok, height: h.zecd.height, lag: h.zecd.lag, simulated: h.zecd.simulated },
    escrow: h.escrow ? { ok: h.escrow.ok, simulated: h.escrow.simulated } : null,
    overpay: { ok: h.overpay.ok, simulated: h.overpay.simulated },
  };
}

/**
 * The process's own loops, for GET /api/health; main.ts wires it. Times are ctx.clock seconds.
 * bot: null without a bot token. jobs: null when the scheduler does not report its runs.
 */
export interface Liveness {
  bot: { startedAt: number | null; lastPollAt: number | null; stopped: boolean } | null;
  jobs: { startedAt: number; runs: { name: string; everySec: number; lastRunAt: number | null }[] } | null;
}
/** Telegram answers a long poll within 30 s, and grammY retries network errors every 3 s: 2 minutes without one is dead. */
export const BOT_STALE_SEC = 120;
/** A job is stale when its last run ended more than 3 periods ago, and never under 2 minutes. */
export const jobStaleSec = (everySec: number) => Math.max(120, 3 * everySec);

/** The public liveness part of /api/health: ok flags, seconds and job names, nothing else. */
export function livenessReport(l: Liveness, now: number) {
  const bot = l.bot && {
    ok: !l.bot.stopped && (l.bot.startedAt === null || now - (l.bot.lastPollAt ?? l.bot.startedAt) <= BOT_STALE_SEC),
    lastPollSecAgo: l.bot.lastPollAt === null ? null : now - l.bot.lastPollAt,
  };
  const stale = l.jobs ? l.jobs.runs.filter((r) => now - (r.lastRunAt ?? l.jobs!.startedAt) > jobStaleSec(r.everySec)).map((r) => r.name) : [];
  const jobs = l.jobs && { ok: stale.length === 0, stale };
  return { ok: (bot?.ok ?? true) && (jobs?.ok ?? true), bot, jobs };
}

function adminOk(ctx: Ctx, header: string | undefined): boolean {
  const want = ctx.cfg.ADMIN_TOKEN;
  if (!want) return false;
  const m = /^Bearer (.+)$/.exec(header ?? "");
  if (!m) return false;
  const a = Buffer.from(m[1]!), b = Buffer.from(want);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function createApp(ctx: Ctx, opts: { liveness?: () => Liveness } = {}): Hono {
  const app = new Hono();
  const now = () => ctx.clock.now();
  const passPostLimit = new Limiter(now, 10);
  const esepPostLimit = new Limiter(now, 10);
  const postLimit = new Limiter(now, 30);
  const authFailLimit = new Limiter(now, 30);

  app.use("*", async (c, next) => {
    await next();
    c.header("Cache-Control", "no-store");
  });

  const ipOf = (c: Context) => limitKey(clientIp(c, ctx.cfg.TRUST_PROXY));

  // Rate limits: POST /api/passes 10/min, POST /api/esep/orders 10/min (its own bucket), every other POST 30/min (demo
  // routes included), per client IP (an IPv6 client per /64: limitKey). An admin POST with the right token skips the
  // shared bucket (AUTH-4): anyone who shares the admin's key (a proxy, a NAT, TRUST_PROXY=0 behind a proxy) could
  // otherwise use it up with 30 anonymous POSTs and lock the operator out of resolving disputes or retrying payouts.
  // Mini App POSTs (/api/tg/*, except its demo seed) skip it for the same reason: each is limited per signed-in Telegram
  // account in miniapp-routes.ts, and a forged initData counts toward that file's per-address failure limit.
  const sharedPostExempt = (c: Context) =>
    (c.req.path.startsWith("/api/admin/") && adminOk(ctx, c.req.header("authorization"))) ||
    (c.req.path.startsWith("/api/tg/") && !c.req.path.startsWith("/api/tg/demo/"));
  app.use("/api/*", async (c, next) => {
    if (c.req.method === "POST" && !sharedPostExempt(c)) {
      const ip = ipOf(c);
      const limit = c.req.path === "/api/passes" ? passPostLimit : c.req.path === "/api/esep/orders" ? esepPostLimit : postLimit;
      const ok = limit.hit(ip);
      if (!ok) return c.json(err("rate_limited", "Too many requests, try again in a minute"), 429);
    }
    await next();
  });

  // Body size: refused with 413 from Content-Length, or while streaming once it passes the limit.
  app.use("/api/*", bodyLimit({
    maxSize: MAX_BODY_BYTES,
    onError: (c) => c.json(err("too_large", "Request body is too large"), 413),
  }));

  // The right token always gets in (AUTH-4). Refusing it during a lockout would let anyone who shares the admin's key
  // (one proxy, a NAT, TRUST_PROXY=0 behind a proxy) lock the admin out, and it adds nothing against guessing: outside
  // demo mode config.ts refuses tokens under 24 characters or with little variety. After 30 wrong tokens in a minute
  // from one address (an IPv6 /64), further wrong tokens get 429 instead of 401 until the window ends.
  app.use("/api/admin/*", async (c, next) => {
    if (adminOk(ctx, c.req.header("authorization"))) { await next(); return; }
    const ip = ipOf(c);
    if (authFailLimit.full(ip)) return c.json(err("rate_limited", "Too many requests, try again in a minute"), 429);
    authFailLimit.hit(ip);
    return c.json(err("unauthorized", "Admin token required"), 401);
  });

  app.use("/api/demo/*", async (c, next) => {
    if (!ctx.cfg.DEMO_MODE) return c.json(err("not_found", "Not found"), 404);
    await next();
  });

  app.onError((e, c) => {
    if (e instanceof AppError) return c.json(err(e.code, e.message), e.status as 400);
    ctx.log.error("http: unhandled error", { method: c.req.method, name: e instanceof Error ? e.name : "unknown" });
    return c.json(err("unavailable", "Something went wrong"), 500);
  });
  app.notFound((c) => c.json(err("not_found", "Not found"), 404));

  // ------------------------------------------------------------ public: plans, passes, health
  // Public health: ok flags, network, zecd height and lag. Balances and the Overpay credit are in /api/admin/health.
  // Cached for 15 s, so a public GET loop cannot keep zecd and Overpay busy.
  // With liveness wired (main.ts) it adds `bot` and `jobs`, read fresh each time, and answers 503 when either is stale:
  // the compose healthcheck and the uptime monitor then go red. A dead zecd stays 200 with zecd.ok false.
  let healthCache: { at: number; v: Promise<PublicHealth> } | null = null;
  app.get("/api/health", async (c) => {
    const now = Date.now();
    if (!healthCache || now - healthCache.at > 15_000) healthCache = { at: now, v: ledger.health(ctx).then(publicHealth) };
    let h: PublicHealth;
    try { h = await healthCache.v; } catch (e) { healthCache = null; throw e; }
    if (!opts.liveness) return c.json(h);
    const { ok, bot, jobs } = livenessReport(opts.liveness(), ctx.clock.now());
    return c.json({ ...h, bot, jobs }, ok ? 200 : 503);
  });
  app.get("/api/plans", (c) => c.json(passes.listPlans(ctx)));
  app.get("/api/plans/:slug", (c) => {
    const p = passes.getPlan(ctx, c.req.param("slug"));
    if (!p) throw fail("not_found", "Plan not found");
    return c.json(p);
  });

  app.post("/api/passes", async (c) => {
    const b = parse(z.object({ planSlug: z.string().min(1).max(64), periods: Periods.optional() }), await body(c));
    return c.json(await passes.createPass(ctx, { planSlug: b.planSlug, periods: b.periods }).then((r) => ({ token: r.token, url: r.url })));
  });
  app.get("/api/passes/:token", async (c) => {
    const dto = await passes.getPassDTO(ctx, c.req.param("token"));
    if (!dto) throw fail("not_found", "Pass not found");
    return c.json(dto);
  });
  app.post("/api/passes/:token/quote", async (c) => {
    const b = parse(z.object({ periods: Periods }), await body(c));
    return c.json(await passes.newQuote(ctx, c.req.param("token"), b.periods));
  });
  // "Delete my data" (passes.forgetPass): 204, again 204 for a link already forgotten; 409 "conflict" while the pass gives
  // access or a payment to it is confirming; 401 "unauthorized" for a pass held by a Telegram account (deleted only from
  // the bot or the Mini App, AUTH-1); 404 for an unknown link. No body is read. Counted in the 30/min POST limit
  // above. A pending join request is declined in the background; the answer does not wait for Telegram.
  app.post("/api/passes/:token/forget", (c) => {
    passes.forgetPass(ctx, c.req.param("token"), "link");
    return c.body(null, 204);
  });

  // ------------------------------------------------------------ deals (Kepil)
  const freshDeal = async (token: string) => {
    const dto = await deals.getDealDTO(ctx, token);
    if (!dto) throw fail("not_found", "Deal not found");
    return dto;
  };
  app.get("/api/deals/:token", async (c) => c.json(await freshDeal(c.req.param("token"))));
  app.post("/api/deals/:token/accept", async (c) => {
    const b = parse(z.object({ address: z.string().trim().min(10).max(512) }), await body(c));
    const dto = await deals.acceptDeal(ctx, c.req.param("token"), { address: b.address });
    return c.json(dto);
  });
  app.post("/api/deals/:token/decline", async (c) => {
    const t = c.req.param("token");
    deals.declineDeal(ctx, t);
    return c.json(await freshDeal(t));
  });
  app.post("/api/deals/:token/delivered", async (c) => {
    const t = c.req.param("token");
    const b = parse(z.object({ note: z.string().max(1000).optional() }), await body(c, true));
    deals.markDelivered(ctx, t, b.note);
    return c.json(await freshDeal(t));
  });
  app.post("/api/deals/:token/confirm", async (c) => {
    const t = c.req.param("token");
    deals.confirmReceived(ctx, t);
    return c.json(await freshDeal(t));
  });
  app.post("/api/deals/:token/dispute", async (c) => {
    const t = c.req.param("token");
    const b = parse(z.object({ text: z.string().max(2000).optional() }), await body(c, true));
    deals.openDispute(ctx, t, b.text);
    return c.json(await freshDeal(t));
  });
  // "Delete my data" for one side of a finished deal (deals.forgetDealSide, PRIV-6): 200 { dealId, role, already,
  // refundAddressKept }, the same answer again for a link already forgotten; 401 "unauthorized" for a side a Telegram
  // account holds (that account deletes it in the bot: /forget); 409 "conflict" while the deal is open or a payout is
  // unconfirmed; 404 for an unknown link. No body is read. Counted in the 30/min POST limit above.
  app.post("/api/deals/:token/forget", (c) => c.json(deals.forgetDealSide(ctx, c.req.param("token"))));

  // ------------------------------------------------------------ public: Esep for hire (reports.ts)
  app.get("/api/esep/info", (c) => c.json(reports.reportInfo(ctx)));
  app.post("/api/esep/orders", async (c) => {
    const b = parse(z.object({
      csv: z.string().min(1).max(reports.REPORT_MAX_CSV_CHARS),
      regime: z.enum(["self_employed", "simplified", "general"]),
      lang: z.enum(["ru", "en", "kk"]),
      from: Date10.optional(),
      to: Date10.optional(),
    }), await body(c));
    return c.json(await reports.createReportOrder(ctx, b));
  });
  app.get("/api/esep/orders/:token", (c) => {
    const dto = reports.getReportOrderDTO(ctx, c.req.param("token"));
    if (!dto) throw fail("not_found", "Report not found");
    return c.json(dto);
  });

  // ------------------------------------------------------------ demo (DEMO_MODE only)
  app.post("/api/demo/esep/:token/pay", (c) => c.json(reports.simulateReportPayment(ctx, c.req.param("token"))));
  app.post("/api/demo/simulate", async (c) => {
    const b = parse(z.object({ token: z.string().min(1).max(128), zec: ZecAmount.optional() }), await body(c));
    return c.json(passes.simulatePassPayment(ctx, b.token, b.zec));
  });
  app.post("/api/demo/deals", async (c) => {
    const b = parse(z.object({ kind: z.string().max(32).optional(), price: ZecAmount.optional(), lang: z.enum(["en", "ru", "kk"]).optional() }), await body(c, true));
    return c.json(await openDemoDeal(ctx, b));
  });
  // step "transfer" moves a channel sale to "verified" in this request (deals.ts simulateDeal); the deals job then releases it.
  app.post("/api/demo/deals/:token/simulate", async (c) => {
    const t = c.req.param("token");
    const b = parse(z.object({ step: z.enum(["payment", "transfer"]) }), await body(c));
    await deals.simulateDeal(ctx, t, b.step);
    return c.json(await freshDeal(t));
  });

  // ------------------------------------------------------------ admin (Bearer ADMIN_TOKEN)
  app.get("/api/admin/health", async (c) => c.json(await ledger.health(ctx)));
  // Esep for hire: report revenue against Overpay spend; a failed report runs again (reports.ts).
  app.get("/api/admin/esep/reports", (c) => c.json(reports.reportsAdmin(ctx)));
  app.post("/api/admin/esep/reports/:number/retry", (c) => {
    const n = Number(c.req.param("number"));
    if (!Number.isSafeInteger(n) || n < 1) throw fail("invalid", "number: invalid report number");
    return c.json(reports.retryReportOrder(ctx, n));
  });
  // Overpay credits: balance, the allowance top-up address, AI spend by kind against deal-fee revenue (credits.ts).
  app.get("/api/admin/credits", async (c) => c.json(await creditsAdmin(ctx)));
  app.get("/api/admin/summary", (c) => {
    const q = parse(z.object({ month: Month }), { month: c.req.query("month") });
    return c.json(ledger.summary(ctx, q.month));
  });
  const rangeQ = (c: Context) => parse(Range, { from: c.req.query("from"), to: c.req.query("to") });
  app.get("/api/admin/ledger", (c) => {
    const r = rangeQ(c);
    return c.json(ledger.ledgerRows(ctx, r.from, r.to));
  });
  // The month's (or a range's) received outputs in the watch-only wallet against the ledger, output by output (reconcile.ts).
  app.get("/api/admin/reconcile", async (c) => {
    const month = c.req.query("month");
    return c.json(await reconcile(ctx, month !== undefined ? { month } : { from: c.req.query("from") ?? "", to: c.req.query("to") ?? "" }));
  });
  // Each selling plan with activeMembers: its passes that give access now (passes.ts listPlansAdmin).
  app.get("/api/admin/plans", (c) => c.json(passes.listPlansAdmin(ctx)));
  app.post("/api/admin/plans", async (c) => {
    const b = parse(z.object({
      slug: z.string().regex(/^[a-z0-9][a-z0-9-]{0,47}$/, "lowercase letters, digits, dashes"),
      title: z.string().trim().min(1).max(120),
      chatId: z.string().min(1).max(64).optional(),
      priceKzt: z.string().regex(/^\d{1,10}(\.\d{1,2})?$/, "Price like 2000.00"),
      periodDays: z.number().int().min(1).max(3650).nullable(),
      graceDays: z.number().int().min(0).max(365),
      maxPeriods: z.number().int().min(1).max(120),
    }), await body(c));
    let priceTiyn: number;
    try { priceTiyn = kztToTiyn(b.priceKzt); } catch { throw fail("invalid", "priceKzt: invalid amount"); }
    if (!(priceTiyn > 0)) throw fail("invalid", "priceKzt: must be positive");
    // Default channel: TELEGRAM_CHANNEL_ID, else the one channel this server already sells (the bot's setup or the demo
    // seed). With several channels and no setting, the caller has to say which.
    const known = all<{ chat_id: string }>(ctx.db, "SELECT DISTINCT chat_id FROM plans");
    const chatId = b.chatId ?? (ctx.cfg.TELEGRAM_CHANNEL_ID || (known.length === 1 ? (known[0]?.chat_id ?? "") : ""));
    if (!chatId) throw fail("invalid", "chatId: required (no default channel configured)");
    const plan = await passes.createPlan(ctx, {
      slug: b.slug, title: b.title, chatId, priceTiyn,
      periodSec: b.periodDays === null ? null : b.periodDays * 86400,
      graceSec: b.graceDays * 86400, maxPeriods: b.maxPeriods,
    });
    return c.json({ ...plan, activeMembers: 0 }); // the shape of a GET /api/admin/plans row: a new plan has no members
  });
  app.get("/api/admin/esep/payload", (c) => {
    const q = parse(EsepIn, { from: c.req.query("from"), to: c.req.query("to"), regime: c.req.query("regime"), lang: c.req.query("lang") });
    return c.json(esep.buildEsepPayload(ctx, q));
  });
  // Form 910.00 drafted from the ledger by code (tax-form.ts): no AI call, nothing is filed. rateBps: the local council's rate.
  app.get("/api/admin/esep/form910", (c) => {
    const q = parse(z.object({
      year: z.coerce.number().int(), half: z.enum(["1", "2"]), rateBps: z.coerce.number().int().optional(),
    }), { year: c.req.query("year"), half: c.req.query("half"), rateBps: c.req.query("rateBps") });
    return c.json(buildForm910(ctx, { year: q.year, half: q.half === "1" ? 1 : 2, rateBps: q.rateBps }));
  });
  app.post("/api/admin/esep/report", async (c) => {
    const b = parse(EsepIn, await body(c));
    return c.json(await esep.runEsepReport(ctx, b));
  });
  // ?format=auditor: date, txid, block height, pool and ZEC for an accountant with the viewing key (ledger.ts auditorCsv).
  app.get("/api/admin/export.csv", (c) => {
    const r = rangeQ(c);
    const auditor = c.req.query("format") === "auditor";
    const csv = auditor ? ledger.auditorCsv(ctx, r.from, r.to) : ledger.ledgerCsv(ctx, r.from, r.to);
    return c.body(csv, 200, {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="qaqpa-${auditor ? "auditor" : "ledger"}-${r.from}_${r.to}.csv"`,
      "Cache-Control": "no-store",
    });
  });
  // acceptedWithoutTelegram: the invite migration found that side accepted on the web without Telegram (db.ts).
  // payout: { kind, status, txid, abandonable } from deal_payouts (deals.ts adminPayout; AdminPayoutDTO in dto.ts).
  const adminDeals = () => {
    const flagged = new Set(dealsAcceptedWithoutTelegram(ctx.db));
    const ai = dealAiCosts(ctx);
    return deals.listDealsAdmin(ctx).map((d) => ({ ...d, acceptedWithoutTelegram: flagged.has(d.id), ai: ai.get(d.id) ?? null }));
  };
  app.get("/api/admin/deals", (c) => c.json(adminDeals()));
  app.post("/api/admin/deals/:id/resolve", async (c) => {
    const id = Number(c.req.param("id"));
    if (!Number.isSafeInteger(id) || id < 1) throw fail("invalid", "id: invalid deal id");
    const b = parse(z.object({ action: z.enum(["release", "refund", "retry_payout", "abandon_payout"]) }), await body(c));
    // abandon_payout (MONEY-3): a sent payout never mined; the row becomes failed, then retry_payout sends a new one.
    if (b.action === "abandon_payout") await deals.abandonUnminedPayout(ctx, id);
    else deals.resolveDispute(ctx, id, b.action);
    return c.json(adminDeals().find((d) => d.id === id) ?? { id });
  });

  // ------------------------------------------------------------ Telegram Mini App (/api/tg/*, miniapp-routes.ts)
  // Signed in with Telegram's initData on every request. The body limit and no-store header above apply; the shared
  // 30/min POST bucket does not (sharedPostExempt): the routes limit POSTs per Telegram account.
  mountMiniApp(app, ctx, { ipOf });

  return app;
}

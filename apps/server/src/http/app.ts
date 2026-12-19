// HTTP API (Hono). Exact shapes of docs/spec/api-contract.md; the web app reaches it through its /api/* proxy.
import { Hono, type Context } from "hono";
import { timingSafeEqual } from "node:crypto";
import { z } from "zod";
import type { Ctx } from "@qaqpa/core/ports";
import { AppError } from "@qaqpa/core/common";
import { kztToTiyn } from "@qaqpa/core/money";
import * as passes from "@qaqpa/core/passes";
import * as deals from "@qaqpa/core/deals";
import * as ledger from "@qaqpa/core/ledger";
import * as esep from "@qaqpa/core/esep";

const fail = (code: ConstructorParameters<typeof AppError>[0], message: string) => new AppError(code, message);
const err = (code: string, message: string) => ({ error: { code, message } });

const Date10 = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD");
const Month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Use YYYY-MM");
const Range = z.object({ from: Date10, to: Date10 });
const EsepIn = Range.extend({ regime: z.enum(["self_employed", "simplified", "general"]), lang: z.enum(["ru", "en", "kk"]) });
const Periods = z.number().int().min(1).max(120);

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

function clientIp(c: Context): string {
  const xff = c.req.header("x-forwarded-for");
  if (xff) { const first = xff.split(",")[0]?.trim(); if (first) return first; }
  const env = c.env as { incoming?: { socket?: { remoteAddress?: string } } } | undefined;
  return env?.incoming?.socket?.remoteAddress ?? "unknown";
}

/** Fixed-window counter per key, in memory. */
class Limiter {
  private hits = new Map<string, { start: number; n: number }>();
  constructor(private now: () => number, private max: number, private windowSec = 60) {}
  /** Count one hit; true while within the limit. */
  hit(key: string): boolean {
    const t = this.now();
    const h = this.hits.get(key);
    if (!h || t - h.start >= this.windowSec) {
      if (this.hits.size > 10_000) for (const [k, v] of this.hits) if (t - v.start >= this.windowSec) this.hits.delete(k);
      this.hits.set(key, { start: t, n: 1 });
      return true;
    }
    h.n++;
    return h.n <= this.max;
  }
}

function adminOk(ctx: Ctx, header: string | undefined): boolean {
  const want = ctx.cfg.ADMIN_TOKEN;
  if (!want) return false;
  const m = /^Bearer (.+)$/.exec(header ?? "");
  if (!m) return false;
  const a = Buffer.from(m[1]!), b = Buffer.from(want);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function createApp(ctx: Ctx): Hono {
  const app = new Hono();
  const now = () => ctx.clock.now();
  const passPostLimit = new Limiter(now, 10);
  const postLimit = new Limiter(now, 30);
  const authFailLimit = new Limiter(now, 30);

  app.use("*", async (c, next) => {
    await next();
    c.header("Cache-Control", "no-store");
  });

  // Rate limits: POST /api/passes 10/min, every other POST 30/min, per client IP.
  app.use("/api/*", async (c, next) => {
    if (c.req.method === "POST") {
      const ip = clientIp(c);
      const isPass = c.req.path === "/api/passes";
      const ok = isPass ? passPostLimit.hit(ip) : postLimit.hit(ip);
      if (!ok) return c.json(err("rate_limited", "Too many requests, try again in a minute"), 429);
    }
    await next();
  });

  app.use("/api/admin/*", async (c, next) => {
    const ip = clientIp(c);
    if (!adminOk(ctx, c.req.header("authorization"))) {
      if (!authFailLimit.hit(ip)) return c.json(err("rate_limited", "Too many requests, try again in a minute"), 429);
      return c.json(err("unauthorized", "Admin token required"), 401);
    }
    await next();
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
  app.get("/api/health", async (c) => c.json(await ledger.health(ctx)));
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

  // ------------------------------------------------------------ demo (DEMO_MODE only)
  app.post("/api/demo/simulate", async (c) => {
    const b = parse(z.object({ token: z.string().min(1).max(128), zec: z.string().regex(/^\d{1,8}(\.\d{1,8})?$/).optional() }), await body(c));
    return c.json(passes.simulatePassPayment(ctx, b.token, b.zec));
  });
  app.post("/api/demo/deals/:token/simulate", async (c) => {
    const t = c.req.param("token");
    const b = parse(z.object({ step: z.enum(["payment", "transfer"]) }), await body(c));
    await deals.simulateDeal(ctx, t, b.step);
    return c.json(await freshDeal(t));
  });

  // ------------------------------------------------------------ admin (Bearer ADMIN_TOKEN)
  app.get("/api/admin/summary", (c) => {
    const q = parse(z.object({ month: Month }), { month: c.req.query("month") });
    return c.json(ledger.summary(ctx, q.month));
  });
  const rangeQ = (c: Context) => parse(Range, { from: c.req.query("from"), to: c.req.query("to") });
  app.get("/api/admin/ledger", (c) => {
    const r = rangeQ(c);
    return c.json(ledger.ledgerRows(ctx, r.from, r.to));
  });
  app.get("/api/admin/plans", (c) => c.json(passes.listPlans(ctx)));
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
    const chatId = b.chatId ?? ctx.cfg.TELEGRAM_CHANNEL_ID;
    if (!chatId) throw fail("invalid", "chatId: required (no default channel configured)");
    const plan = await passes.createPlan(ctx, {
      slug: b.slug, title: b.title, chatId, priceTiyn,
      periodSec: b.periodDays === null ? null : b.periodDays * 86400,
      graceSec: b.graceDays * 86400, maxPeriods: b.maxPeriods,
    });
    return c.json(plan);
  });
  app.get("/api/admin/esep/payload", (c) => {
    const q = parse(EsepIn, { from: c.req.query("from"), to: c.req.query("to"), regime: c.req.query("regime"), lang: c.req.query("lang") });
    return c.json(esep.buildEsepPayload(ctx, q));
  });
  app.post("/api/admin/esep/report", async (c) => {
    const b = parse(EsepIn, await body(c));
    return c.json(await esep.runEsepReport(ctx, b));
  });
  app.get("/api/admin/export.csv", (c) => {
    const r = rangeQ(c);
    const csv = ledger.ledgerCsv(ctx, r.from, r.to);
    return c.body(csv, 200, {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="qaqpa-ledger-${r.from}_${r.to}.csv"`,
    });
  });
  app.get("/api/admin/deals", (c) => c.json(deals.listDealsAdmin(ctx)));
  app.post("/api/admin/deals/:id/resolve", async (c) => {
    const id = Number(c.req.param("id"));
    if (!Number.isSafeInteger(id) || id < 1) throw fail("invalid", "id: invalid deal id");
    const b = parse(z.object({ action: z.enum(["release", "refund", "retry_payout"]) }), await body(c));
    deals.resolveDispute(ctx, id, b.action);
    return c.json(deals.listDealsAdmin(ctx).find((d) => d.id === id) ?? { id });
  });

  return app;
}

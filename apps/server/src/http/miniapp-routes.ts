// Telegram Mini App API: /api/tg/*. Spec: .loop/web/miniapp-spec.md §3, §4.3, §6.3.
//
// Every route but GET /api/tg/bot needs X-Telegram-Init-Data: the raw initData Telegram gave the Mini App, checked on each
// request with the bot token (core tg-webapp.ts) and then dropped. Nothing is stored: no users, no sessions; the rate
// limits below live in memory. initData is a credential: it is read only from that header, never from a URL or a body,
// and nothing here logs it, its hash, or the user's id or name. The only log line is a 500's method and error name.
//
// Order for each request: no-store header, a 4 KB body limit, then GET /bot (no sign-in, no limit: a constant answer),
// then auth: 503 when the Mini App has no key; the initData check; then the limits of the signed-in account (120
// requests and 20 POSTs a minute per Telegram account, 401 stale_for_action for a POST on initData older than an hour);
// then the routes.
// Valid initData always gets past the address limit (as app.ts does for the admin token, AUTH-4). Behind the web app's
// /api proxy with TRUST_PROXY=0, or behind one NAT, every user shares one client address: a limit per address on signed
// requests would let one person lock everyone out, and it adds nothing against guessing a 256-bit HMAC. So the only
// limit per address counts failed sign-ins: after 30 in a minute, further failures from it get 429 instead of 401 until
// the window ends. A missing header (the web app never sends a request without one) and an expired session (a real person)
// are not counted. createApp mounts this (app.ts); its own POST limit (30 a minute per address), 16 KB body limit and
// no-store header apply as well.
import { Hono, type Context, type MiddlewareHandler } from "hono";
import { bodyLimit } from "hono/body-limit";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import { z } from "zod";
import type { Ctx } from "@qaqpa/core/ports";
import { AppError } from "@qaqpa/core/common";
import { authReason, validateInitData, type TgWebAppUser } from "@qaqpa/core/tg-webapp";
import * as miniapp from "@qaqpa/core/miniapp";
import type { TgAuthReason, TgDealActionId, TgErrorCode } from "@qaqpa/core/miniapp";
import * as passes from "@qaqpa/core/passes";
import * as deals from "@qaqpa/core/deals";
import { markLiveDirty } from "../bot/live-message.ts";
import { DEMO_BUYER, openDemoDeal } from "../demo.ts";
// A cycle (app.ts imports mountMiniApp from here); both sides use the other only inside a function, never at load.
import { Limiter } from "./app.ts";

export interface MiniAppOpts {
  ipOf: (c: Context) => string; // the rate-limit key of the client address (createApp's limitKey(clientIp(…)))
  maxAgeSec?: number;           // default ctx.cfg.MINIAPP_MAX_AGE_SEC (config.ts: 60 s to 7 days, 1 day when empty)
  actionMaxAgeSec?: number;     // default 3600
}

type Env = { Variables: { tgUser: TgWebAppUser; tgAuthDate: number } };

/** Request body limit of the Mini App routes: the largest body is a 1000-character problem report. */
export const MINIAPP_MAX_BODY_BYTES = 4096;
export const DEFAULT_ACTION_MAX_AGE_SEC = 3600;
/** Per signed-in Telegram account. One open pass or deal screen polls every 3 s: 20 a minute. */
export const USER_REQUESTS_PER_MIN = 120;
export const USER_POSTS_PER_MIN = 20;
/** Failed sign-ins per client address before further failures get 429 instead of 401. */
export const ADDRESS_AUTH_FAILURES_PER_MIN = 30;

const err = (code: TgErrorCode, message: string, reason?: TgAuthReason) => ({ error: reason ? { code, message, reason } : { code, message } });
const RATE_LIMITED = err("rate_limited", "Too many requests, try again in a minute");
const NOT_FOUND = "Not found";
const AUTH_MESSAGE: Record<TgAuthReason, string> = {
  missing: "Telegram sign-in is missing: open Qaqpa from the bot",
  invalid: "Telegram sign-in could not be checked: open Qaqpa from the bot",
  too_long: "Telegram sign-in is too long",
  expired: "This session is old: close Qaqpa and open it again from the bot",
  stale_for_action: "This session is too old for this step: close Qaqpa and open it again from the bot",
};
const unauthorized = (reason: TgAuthReason) => err("unauthorized", AUTH_MESSAGE[reason], reason);

/** A pass number or deal id from the path: 1 to 12 digits. */
function idParam(c: Context, name: string): number {
  const v = c.req.param(name) ?? "";
  if (!/^\d{1,12}$/.test(v)) throw new AppError("invalid", `${name}: invalid`);
  return Number(v);
}

/** JSON body checked with `schema`; an empty body counts as {} (every field of these bodies is optional). */
async function readBody<T>(c: Context, schema: z.ZodType<T>): Promise<T> {
  const text = await c.req.text();
  let data: unknown = {};
  if (text.trim()) {
    try { data = JSON.parse(text); } catch { throw new AppError("invalid", "Body is not valid JSON"); }
  }
  const r = schema.safeParse(data);
  if (!r.success) {
    const i = r.error.issues[0];
    throw new AppError("invalid", i ? `${i.path.join(".") || "input"}: ${i.message}` : "Invalid input");
  }
  return r.data;
}

const DeliveredIn = z.object({ note: z.string().max(200).optional() });
const ProblemIn = z.object({ text: z.string().max(1000).optional() });
const NoBody = z.object({});

/** Adds /api/tg/* to `app`. createApp (app.ts) calls it once, with its own ipOf. */
export function mountMiniApp(app: Hono, ctx: Ctx, opts: MiniAppOpts): void {
  const maxAgeSec = opts.maxAgeSec ?? ctx.cfg.MINIAPP_MAX_AGE_SEC;
  const actionMaxAgeSec = opts.actionMaxAgeSec ?? DEFAULT_ACTION_MAX_AGE_SEC;
  const now = () => ctx.clock.now();
  // app.ts's Limiter: expired windows swept once per window and at most LIMITER_MAX_KEYS keys (AUTH-3).
  const addressAuthFailures = new Limiter(now, ADDRESS_AUTH_FAILURES_PER_MIN);
  const userRequests = new Limiter(now, USER_REQUESTS_PER_MIN);
  const userPosts = new Limiter(now, USER_POSTS_PER_MIN);

  const tg = new Hono<Env>();

  tg.onError((e, c) => {
    if (e instanceof AppError) return c.json(err(e.code, e.message), e.status as ContentfulStatusCode);
    ctx.log.error("tg: unhandled error", { method: c.req.method, name: e instanceof Error ? e.name : "unknown" });
    return c.json(err("unavailable", "Something went wrong"), 500);
  });

  tg.use("*", async (c, next) => {
    await next();
    c.header("Cache-Control", "no-store");
  });
  tg.use("*", bodyLimit({
    maxSize: MINIAPP_MAX_BODY_BYTES,
    onError: (c) => c.json(err("too_large", "Request body is too large"), 413),
  }));
  // Registered before the auth middleware, so it answers without initData: where to open the bot from a browser. A constant
  // answer (no database, no outside call), so it has no limit, like the app's other public GETs.
  tg.get("/bot", (c) => {
    const username = ctx.tg.botUsername();
    return c.json({ username, url: `https://t.me/${username}`, enabled: miniapp.miniAppKey(ctx) !== null });
  });

  const auth: MiddlewareHandler<Env> = async (c, next) => {
    const key = miniapp.miniAppKey(ctx);
    if (!key) return c.json(err("unavailable", "The Mini App is not configured"), 503);
    // Checked first: valid initData always gets in, whoever shares its client address (see the top of this file).
    const v = validateInitData(c.req.header("x-telegram-init-data"), { botToken: key.key, now: ctx.clock.now(), maxAgeSec });
    if (!v.ok) {
      const reason = authReason(v.error);
      // A missing header proves nothing and an old session is a real person: neither counts. Nothing is logged either way.
      if (reason === "missing" || reason === "expired") return c.json(unauthorized(reason), 401);
      const address = opts.ipOf(c);
      if (addressAuthFailures.full(address)) return c.json(RATE_LIMITED, 429);
      addressAuthFailures.hit(address);
      return c.json(unauthorized(reason), 401);
    }
    const userId = v.data.user.id;
    if (!userRequests.hit(userId)) return c.json(RATE_LIMITED, 429);
    if (c.req.method === "POST") {
      if (ctx.clock.now() - v.data.authDate > actionMaxAgeSec) return c.json(unauthorized("stale_for_action"), 401);
      if (!userPosts.hit(userId)) return c.json(RATE_LIMITED, 429);
    }
    c.set("tgUser", v.data.user);
    c.set("tgAuthDate", v.data.authDate);
    await next();
  };
  tg.use("*", auth);

  // ------------------------------------------------------------ the account
  tg.get("/me", (c) => c.json(miniapp.me(ctx, c.get("tgUser"))));

  // ------------------------------------------------------------ passes
  tg.get("/passes", (c) => c.json(miniapp.listPasses(ctx, c.get("tgUser").id)));
  tg.get("/passes/:number", (c) => {
    const dto = miniapp.passDetail(ctx, c.get("tgUser").id, idParam(c, "number"));
    if (!dto) throw new AppError("not_found", NOT_FOUND);
    return c.json(dto);
  });
  // "Delete my data" for one of this account's passes: 204; 409 with core's reason while it gives access or a payment is
  // confirming; 404 when the number is unknown or not this account's (the same answer). Core checks the account again
  // (forgetPass with { tgUserId }: 401 for a pass bound to another account), as the deal steps do with checkActor.
  tg.post("/passes/:number/forget", (c) => {
    const tgUserId = c.get("tgUser").id;
    const token = miniapp.passTokenFor(ctx, tgUserId, idParam(c, "number"));
    if (!token) throw new AppError("not_found", NOT_FOUND);
    passes.forgetPass(ctx, token, { tgUserId });
    return c.body(null, 204);
  });

  // ------------------------------------------------------------ deals
  tg.get("/deals", async (c) => c.json(await miniapp.listDeals(ctx, c.get("tgUser").id)));
  tg.get("/deals/:id", async (c) => {
    const dto = await miniapp.dealDetail(ctx, c.get("tgUser").id, idParam(c, "id"));
    if (!dto) throw new AppError("not_found", NOT_FOUND);
    return c.json(dto);
  });

  /**
   * One step on this account's side of a deal. The step must be among the side's actions now with via "api", else 409;
   * core checks the account again (checkActor) and the status inside its transaction.
   */
  const step = <T>(id: Extract<TgDealActionId, "delivered" | "received" | "problem" | "decline">, schema: z.ZodType<T>,
    act: (token: string, tgUserId: string, body: T, dealId: number) => void) =>
    tg.post(`/deals/:id/${id}`, async (c) => {
      const dealId = idParam(c, "id");
      const user = c.get("tgUser");
      const body = await readBody(c, schema);
      const side = miniapp.dealSide(ctx, user.id, dealId);
      if (!side) throw new AppError("not_found", NOT_FOUND);
      const payToSet = (await deals.getDealDTO(ctx, side.token))?.payTo != null;
      if (!miniapp.dealActions(side.row, side.role, payToSet).some((a) => a.id === id && a.via === "api")) {
        throw new AppError("conflict", "This step is not yours now");
      }
      act(side.token, user.id, body, dealId);
      const dto = await miniapp.dealDetail(ctx, user.id, dealId);
      if (!dto) throw new AppError("not_found", NOT_FOUND);
      return c.json(dto);
    });

  step("delivered", DeliveredIn, (token, tgUserId, b) => deals.markDelivered(ctx, token, b.note, { tgUserId }));
  step("received", NoBody, (token, tgUserId, _b, dealId) => {
    deals.confirmReceived(ctx, token, { tgUserId });
    // No outbox event for "verified": both live messages move to "Payout sending…" at the notifier's next run (as the bot's rcv).
    markLiveDirty(ctx, [{ kind: "deal", dealId, role: "seller" }, { kind: "deal", dealId, role: "buyer" }]);
  });
  step("problem", ProblemIn, (token, tgUserId, b) => deals.openDispute(ctx, token, b.text, { tgUserId }));
  step("decline", NoBody, (token, tgUserId) => deals.declineDeal(ctx, token, { tgUserId }));

  // ------------------------------------------------------------ creator
  tg.get("/creator", (c) => {
    const id = miniapp.creatorTgId(ctx);
    if (id === null || id !== c.get("tgUser").id) return c.json(err("forbidden", "Only the creator of this Qaqpa sees this"), 403);
    return c.json(miniapp.creatorView(ctx));
  });

  // ------------------------------------------------------------ demo (demo-key mode only: in-memory wallets, no bot token)
  // Gives the calling demo persona something to look at: a paid pass (the jobs confirm it within ~15 s), and for the
  // buyer persona a service deal already paid. Created only when the persona has none yet. Answers TgMeDTO.
  tg.post("/demo/seed", async (c) => {
    if (!miniapp.miniAppKey(ctx)?.demo) throw new AppError("not_found", NOT_FOUND);
    const user = c.get("tgUser");
    if (miniapp.listPasses(ctx, user.id).length === 0) {
      const p = await passes.createPass(ctx, { planSlug: "insider", tgUserId: user.id, tgUserChatId: user.id });
      passes.simulatePassPayment(ctx, p.token);
    }
    if (user.id === DEMO_BUYER && ctx.escrow && deals.dealsForTelegramUser(ctx, user.id).length === 0) {
      // The deal's terms in the persona's Telegram language, the language the Mini App adopts (en otherwise).
      const d = await openDemoDeal(ctx, { kind: "service", lang: (user.languageCode ?? "").toLowerCase().split(/[-_]/)[0] });
      await deals.simulateDeal(ctx, d.buyerToken, "payment");
    }
    return c.json(miniapp.me(ctx, user));
  });

  // Anything else under /api/tg, once signed in: a JSON 404 (also when mounted on a bare Hono app).
  tg.all("*", (c) => c.json(err("not_found", NOT_FOUND), 404));

  app.route("/api/tg", tg);
}

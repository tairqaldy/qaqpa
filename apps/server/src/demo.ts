// DEMO_MODE helpers: seed data and a route that opens a deal without Telegram, so judges can
// run the whole product locally with no wallet, no bot token and no AI key.
import type { Ctx } from "@qaqpa/core/ports";
import { FakeTelegram } from "@qaqpa/core/fake-telegram";
import { createPlan, listPlans } from "@qaqpa/core/passes";
import { createDeal, acceptDeal } from "@qaqpa/core/deals";
import { AppError, links } from "@qaqpa/core/common";
import { zecToZat } from "@qaqpa/core/money";

export const DEMO_SELLER = "100001";
export const DEMO_BUYER = "100002";
const DEMO_CHAT = "-1009990001";
/** The personal username the demo seller holds (a username sale). */
const DEMO_USERNAME = "qaqpa_demo_name";

/** With the in-memory escrow wallet, wait 3 confirmations instead of 10 so a deal releases in about 15 s on camera. */
export function tuneDemo(ctx: Ctx): void {
  if (ctx.cfg.DEMO_MODE && ctx.escrow?.simulated) ctx.cfg.ESCROW_SPEND_CONFS = Math.min(ctx.cfg.ESCROW_SPEND_CONFS, 3);
}

/** Plans and a demo channel the fake bot can see. Safe to call on every start. */
export async function seedDemo(ctx: Ctx): Promise<void> {
  if (ctx.tg instanceof FakeTelegram) {
    ctx.tg.addChat({ id: DEMO_CHAT, title: "Qaqpa Demo Channel", username: "qaqpa_demo_channel", members: 1240, ownerId: DEMO_SELLER, botIsAdmin: true });
    ctx.tg.addChat({ id: DEMO_SELLER, title: "Demo seller", username: DEMO_USERNAME, ownerId: null, botIsAdmin: false, type: "private" });
  }
  const chatId = ctx.cfg.TELEGRAM_CHANNEL_ID || DEMO_CHAT;
  if (listPlans(ctx).length === 0) {
    await createPlan(ctx, { slug: "insider", title: "Insider KZ", chatId, priceTiyn: 200_000, periodSec: 30 * 86400, graceSec: 2 * 86400, maxPeriods: 12 });
    await createPlan(ctx, { slug: "forever", title: "Insider KZ · forever", chatId, priceTiyn: 1_500_000, periodSec: null, graceSec: 0, maxPeriods: 1 });
    await createPlan(ctx, { slug: "demo10", title: "Demo · 10 minutes", chatId, priceTiyn: 50_000, periodSec: 600, graceSec: 120, maxPeriods: 3 });
    ctx.log.info("demo: seeded plans", { plans: 3 });
  }
  // /start step 3 (the landing's "Make a test payment") and /join/practice pay a pass on the "practice" plan, as the live
  // server has it: 100 ₸ for one day, no grace, one period (apps/web/lib/fixtures/pass.ts PRACTICE_PLAN; keep the title:
  // the pass and join pages translate it for this slug). Seeded on its own, so a `pnpm demo` database made before this
  // line gets it at its next start.
  if (!listPlans(ctx).some((p) => p.slug === "practice")) {
    try {
      await createPlan(ctx, { slug: "practice", title: "Practice pass", chatId, priceTiyn: 10_000, periodSec: 86_400, graceSec: 0, maxPeriods: 1 });
      ctx.log.info("demo: seeded the practice plan");
    } catch (e) {
      // A paused "practice" plan already holds the slug: leave the creator's choice alone.
      ctx.log.warn("demo: practice plan not seeded", { error: e instanceof Error ? e.message : String(e) });
    }
  }
}

type DemoLang = "en" | "ru" | "kk";
/** The demo deal's terms in each language, so the deal page reads as one language (its h1 is terms.what). */
const DEMO_WHAT: Record<"tg_channel" | "tg_username" | "service", Record<DemoLang, string>> = {
  tg_channel: {
    en: "Channel @qaqpa_demo_channel with its username; ownership moves to the buyer",
    ru: "Канал @qaqpa_demo_channel вместе с юзернеймом; права владельца переходят покупателю",
    kk: "@qaqpa_demo_channel арнасы атымен бірге; иелік құқығы сатып алушыға өтеді",
  },
  tg_username: {
    en: "The username @qaqpa_demo_name moves to the buyer's account",
    ru: "Юзернейм @qaqpa_demo_name переходит на аккаунт покупателя",
    kk: "@qaqpa_demo_name юзернеймі сатып алушының аккаунтына өтеді",
  },
  service: { en: "Logo design, three options", ru: "Дизайн логотипа, три варианта", kk: "Логотип дизайны, үш нұсқа" },
};

/**
 * POST /api/demo/deals {kind?, price?, lang?} → both sides' links, already accepted, waiting for payment.
 * `lang` (en, the default, ru or kk) picks the terms' language; when given, the links carry ?lang= so the page opens in it.
 * The route is registered in createApp (http/app.ts) so it sits behind the same DEMO_MODE gate, rate limiter,
 * body limit and JSON error handler as every other /api route; the input is validated there.
 */
export async function openDemoDeal(ctx: Ctx, input: { kind?: string; price?: string; lang?: string }): Promise<{ dealId: number; seller: string; buyer: string; sellerToken: string; buyerToken: string }> {
  // Same rule as simulateDeal and simulatePassPayment: only with the in-memory wallet, never a real one.
  if (!ctx.cfg.DEMO_MODE || !ctx.escrow || !ctx.escrow.simulated) throw new AppError("not_found", "Not found");
  const kind = input.kind === "service" || input.kind === "tg_username" ? input.kind : "tg_channel";
  const lang: DemoLang = input.lang === "ru" || input.lang === "kk" ? input.lang : "en";
  const what = DEMO_WHAT[kind][lang];
  let priceZat: number;
  try { priceZat = zecToZat(input.price ?? "0.05"); } catch { throw new AppError("invalid", "price: invalid amount"); }
  const now = ctx.clock.now();
  const seller = await ctx.escrow.addressAt(900_001);
  const buyer = await ctx.escrow.addressAt(900_002);
  const d = await createDeal(ctx, {
    role: "seller", tgUserId: DEMO_SELLER, tgUsername: DEMO_USERNAME, address: seller,
    terms: kind === "tg_channel"
      ? { kind, assetRef: "@qaqpa_demo_channel", what, priceZat, deliverBy: now + 6 * 3600, acceptance: "bot_owner_check", lang }
      : kind === "tg_username"
      ? { kind, assetRef: `@${DEMO_USERNAME}`, what, priceZat, deliverBy: now + 6 * 3600, acceptance: "bot_username_check", lang }
      : { kind, assetRef: null, what, priceZat, deliverBy: now + 6 * 3600, acceptance: "buyer_confirms", lang },
  });
  await acceptDeal(ctx, d.buyerToken, { address: buyer, tgUserId: DEMO_BUYER });
  const q = input.lang === lang ? `?lang=${lang}` : "";
  return { dealId: d.dealId, seller: links.deal(ctx, d.sellerToken) + q, buyer: links.deal(ctx, d.buyerToken) + q, sellerToken: d.sellerToken, buyerToken: d.buyerToken };
}

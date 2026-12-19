// Qaqpa server: one process with the HTTP API, the Telegram bot and the jobs.
// Empty service settings fall back to in-memory fakes, so `DEMO_MODE=1` runs with nothing installed.
import { serve } from "@hono/node-server";
import { loadConfig } from "@qaqpa/core/config";
import { openDb, reportDealsAcceptedWithoutTelegram } from "@qaqpa/core/db";
import { consoleLogger, systemClock, type Ctx, type ZecdClient } from "@qaqpa/core/ports";
import { MemZecd } from "@qaqpa/core/mem-zecd";
import { FakeTelegram } from "@qaqpa/core/fake-telegram";
import { createZecdClient } from "@qaqpa/core/zecd";
import { createRates } from "@qaqpa/core/rates";
import { createOverpay, createFakeOverpay } from "@qaqpa/core/overpay";
import { reportForeignPayouts } from "@qaqpa/core/deals";
import { createApp } from "./http/app.ts";
import { seedDemo, tuneDemo } from "./demo.ts";
import { startJobs } from "./jobs/scheduler.ts";
import { createBot } from "./bot/bot.ts";
import { createRealTelegram } from "./bot/telegram.ts";

const cfg = loadConfig();
const log = consoleLogger;
const db = openDb(cfg.DATABASE_PATH);
reportDealsAcceptedWithoutTelegram(db, log); // one warning with deal ids when the invite migration left such deals open

function zecd(url: string, user: string, password: string, seed: string): ZecdClient {
  return url ? createZecdClient({ url, user, password, account: cfg.ZECD_ACCOUNT, network: cfg.NETWORK }) : new MemZecd(seed, cfg.NETWORK);
}

const ctx: Ctx = {
  cfg, db, clock: systemClock, log,
  watch: zecd(cfg.ZECD_URL, cfg.ZECD_RPC_USER, cfg.ZECD_RPC_PASSWORD, "demo-watch"),
  escrow: cfg.ESCROW_ENABLED ? zecd(cfg.ESCROW_ZECD_URL, cfg.ESCROW_ZECD_RPC_USER, cfg.ESCROW_ZECD_RPC_PASSWORD, "demo-escrow") : null,
  tg: new FakeTelegram(),
  rates: createRates({ db, clock: systemClock, log }),
  ai: cfg.OVERPAY_TOKEN
    ? createOverpay({ baseUrl: cfg.OVERPAY_BASE_URL, token: cfg.OVERPAY_TOKEN, model: cfg.OVERPAY_MODEL, maxCentsPerCall: cfg.OVERPAY_MAX_CENTS_PER_CALL })
    : createFakeOverpay(),
};

let bot: ReturnType<typeof createBot> | null = null;
if (cfg.TELEGRAM_BOT_TOKEN) {
  ctx.tg = await createRealTelegram(cfg.TELEGRAM_BOT_TOKEN);
  bot = createBot(ctx, cfg.TELEGRAM_BOT_TOKEN);
}

if (cfg.DEMO_MODE) {
  tuneDemo(ctx);
  await seedDemo(ctx);
}

// One warning when the escrow wallet holds Kepil payouts this database did not make (a reset, restored or copied
// database on kept wallets). It never blocks the start: zecd may be slow or down, and the payout code checks each
// found tx against its row's address and amount anyway.
void reportForeignPayouts(ctx).catch((e) => log.warn("escrow wallet check skipped", { error: String((e as Error).message).slice(0, 200) }));

const app = createApp(ctx);
const server = serve({ fetch: app.fetch, port: cfg.API_PORT, hostname: cfg.API_HOST });

const jobs = startJobs(ctx);
if (bot) void bot.start();

log.info("qaqpa server up", {
  api: `http://${cfg.API_HOST}:${cfg.API_PORT}`, network: cfg.NETWORK, demo: cfg.DEMO_MODE,
  zecd: ctx.watch.simulated ? "in-memory" : "zecd", escrow: ctx.escrow ? (ctx.escrow.simulated ? "in-memory" : "zecd") : "off",
  telegram: ctx.tg.simulated ? "fake" : `@${ctx.tg.botUsername()}`, ai: ctx.ai.simulated ? "fake" : "overpay",
});

async function shutdown() {
  jobs.stop();
  await bot?.stop();
  server.close();
  db.close();
  process.exit(0);
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

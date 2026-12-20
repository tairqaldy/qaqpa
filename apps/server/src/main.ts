// Qaqpa server: one process with the HTTP API, the Telegram bot and the jobs.
// Empty service settings fall back to in-memory fakes, so `DEMO_MODE=1` runs with nothing installed.
import { serve } from "@hono/node-server";
import { loadConfig } from "@qaqpa/core/config";
import { openDb, reportDealsAcceptedWithoutTelegram } from "@qaqpa/core/db";
import { consoleLogger, systemClock, type Ctx, type ZecdClient } from "@qaqpa/core/ports";
import { MemZecd } from "@qaqpa/core/mem-zecd";
import { FakeTelegram } from "@qaqpa/core/fake-telegram";
import { assertZecdNetworks, createZecdClient } from "@qaqpa/core/zecd";
import { createRates } from "@qaqpa/core/rates";
import { createOverpay, createFakeOverpay } from "@qaqpa/core/overpay";
import { createOpenAi } from "@qaqpa/core/openai";
import { assistantOn } from "./bot/assistant.ts";
import { reportForeignPayouts } from "@qaqpa/core/deals";
import { createApp } from "./http/app.ts";
import { seedDemo, tuneDemo } from "./demo.ts";
import { startJobs } from "./jobs/scheduler.ts";
import { botError, createBot } from "./bot/bot.ts";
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
  ...(cfg.OPENAI_API_KEY ? { assistantAi: createOpenAi({ key: cfg.OPENAI_API_KEY, model: cfg.OPENAI_ASSISTANT_MODEL }) } : {}),
};

// A zecd on the wrong network (a mainnet wallet behind NETWORK=testnet, or the reverse) must never hand out an address.
try { await assertZecdNetworks(ctx); } catch (e) { log.error("startup refused", { error: (e as Error).message }); process.exit(1); }

// A bot that cannot start or loses the poll ends the process with code 1: Docker (`restart: unless-stopped`) or
// another supervisor starts it again. Without one (pnpm on the Mac), restart it by hand.
let bot: ReturnType<typeof createBot> | null = null;
if (cfg.TELEGRAM_BOT_TOKEN) {
  try {
    ctx.tg = await createRealTelegram(cfg.TELEGRAM_BOT_TOKEN);
  } catch (e) {
    log.error("telegram start failed", { error: botError(e) });
    process.exit(1);
  }
  bot = createBot(ctx, cfg.TELEGRAM_BOT_TOKEN, { onFatal: () => void shutdown(1) });
}

if (cfg.DEMO_MODE) {
  tuneDemo(ctx);
  await seedDemo(ctx);
}

// One warning when the escrow wallet holds Kepil payouts this database did not make (a reset, restored or copied
// database on kept wallets). It never blocks the start: zecd may be slow or down, and the payout code checks each
// found tx against its row's address and amount anyway.
void reportForeignPayouts(ctx).catch((e) => log.warn("escrow wallet check skipped", { error: String((e as Error).message).slice(0, 200) }));

const jobs = startJobs(ctx);
// Bot and job liveness in /api/health (503 when either is stale).
const app = createApp(ctx, { liveness: () => ({ bot: bot?.liveness() ?? null, jobs: jobs.liveness() }) });
const server = serve({ fetch: app.fetch, port: cfg.API_PORT, hostname: cfg.API_HOST });

bot?.start().catch((e) => {
  log.error("bot start failed", { error: botError(e) });
  void shutdown(1);
});

log.info("qaqpa server up", {
  api: `http://${cfg.API_HOST}:${cfg.API_PORT}`, network: cfg.NETWORK, demo: cfg.DEMO_MODE,
  zecd: ctx.watch.simulated ? "in-memory" : "zecd", escrow: ctx.escrow ? (ctx.escrow.simulated ? "in-memory" : "zecd") : "off",
  telegram: ctx.tg.simulated ? "fake" : `@${ctx.tg.botUsername()}`, ai: ctx.ai.simulated ? "fake" : "overpay", assistant: !assistantOn(ctx) ? "off" : ctx.assistantAi ? "openai" : "overpay",
});

let closing = false;
async function shutdown(code = 0) {
  if (closing) return;
  closing = true;
  await jobs.stop(); // a run in progress finishes before db.close()
  await bot?.stop().catch((e) => log.warn("bot stop failed", { error: botError(e) }));
  server.close();
  db.close();
  process.exit(code);
}
process.on("SIGINT", () => void shutdown());
process.on("SIGTERM", () => void shutdown());

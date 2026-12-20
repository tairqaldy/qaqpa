// Runs the core jobs on timers. Each job never overlaps itself; errors are logged and the job runs again next time.
import type { Ctx, ZecdClient } from "@qaqpa/core/ports";
import { pollWallet, bumpSimulatedConfirmations } from "@qaqpa/core/receipts";
import { settlePasses, runPassLifecycle } from "@qaqpa/core/passes";
import { settleDeals, verifyDeals, dealDeadlines, runPayouts } from "@qaqpa/core/deals";
import { MemZecd } from "@qaqpa/core/mem-zecd";
import { runRetention } from "@qaqpa/core/retention";
import { runPaidReports, syncReportOrders } from "@qaqpa/core/reports";
import { creditsFor, createReloadWallet, reloadConfig, reloadIfLow, type CreditsPort } from "@qaqpa/core/credits";

import { deliverOutbox } from "../bot/notifier.ts";

type Job = { name: string; everySec: number; run: () => Promise<void> | void };

/**
 * Demo mode with in-memory wallets: one simulated chain. The escrow wallet mines a block per deals run (so payouts
 * confirm), and the pass wallet's height, which GET /api/health shows ("block N" on the deal page, /status), follows it;
 * with no escrow wallet the pass wallet mines its own. Only the height moves: the pass wallet's simulated payments count
 * their confirmations by time (bumpSimulatedConfirmations), not by these blocks.
 */
function advanceDemoChain(ctx: Ctx, from: "passes" | "deals"): void {
  if (!ctx.cfg.DEMO_MODE) return;
  const watch = ctx.watch instanceof MemZecd ? ctx.watch : null;
  const escrow = ctx.escrow instanceof MemZecd ? ctx.escrow : null;
  if (from === "deals" && escrow) {
    escrow.mine(1); // the in-memory chain grows, so payouts confirm
    if (watch && watch !== escrow) watch.height = Math.max(watch.height, escrow.height);
  } else if (from === "passes" && watch && !escrow) {
    watch.height++;
  }
}

/** Test seams for the credits-reload job; the server passes nothing and reads process.env. */
export interface JobDeps { env?: NodeJS.ProcessEnv; credits?: CreditsPort; reloadWallet?: ZecdClient }

export function jobList(ctx: Ctx, deps: JobDeps = {}): Job[] {
  const demo = ctx.cfg.DEMO_MODE;
  const poll = demo ? Math.min(ctx.cfg.POLL_INTERVAL_SEC, 3) : ctx.cfg.POLL_INTERVAL_SEC;
  const jobs: Job[] = [
    {
      name: "passes", everySec: poll, run: async () => {
        advanceDemoChain(ctx, "passes");
        if (demo) bumpSimulatedConfirmations(ctx);
        await pollWallet(ctx, "watch");
        await settlePasses(ctx);
      },
    },
    { name: "lifecycle", everySec: demo ? 5 : 30, run: () => runPassLifecycle(ctx) },
    // Esep for hire (reports.ts): payments, expiry and the 7-day deletion (quick, no network); the paid reports, which
    // call CoinGecko, the NBK and Overpay, in their own job so a slow run never makes the quick one look stale.
    { name: "reports", everySec: demo ? 3 : 10, run: () => { syncReportOrders(ctx); } },
    { name: "report-runs", everySec: demo ? 5 : 60, run: async () => { await runPaidReports(ctx); } },
    { name: "notifier", everySec: 2, run: async () => { await deliverOutbox(ctx); } },
    {
      // Forgets Telegram ids, addresses and free text after a pass or deal ends (privacy.md, core retention.ts).
      name: "retention", everySec: 3600, run: () => {
        const r = runRetention(ctx);
        if (Object.values(r).some((n) => n > 0)) ctx.log.info("retention", { ...r });
      },
    },
  ];
  if (ctx.escrow) {
    jobs.push(
      {
        name: "deals", everySec: poll, run: async () => {
          advanceDemoChain(ctx, "deals");
          await pollWallet(ctx, "escrow");
          await settleDeals(ctx);
          await verifyDeals(ctx); // before deadlines: a transfer just before deliver_by must count, not be refunded
          dealDeadlines(ctx);
          await runPayouts(ctx);
        },
      },
    );
  }
  // Overpay credit top-up: only present when OVERPAY_RELOAD_ENABLED=1 (credits.ts). reloadIfLow re-checks every guard
  // (own wallet, caps, cooldown, pinned address) on each run and moves at most one capped top-up.
  const reload = reloadConfig(deps.env ?? process.env);
  if (reload.enabled) {
    let wallet: ZecdClient | undefined = deps.reloadWallet;
    jobs.push({
      name: "credits-reload", everySec: 15 * 60, run: async () => {
        wallet ??= createReloadWallet(reload);
        const r = await reloadIfLow(ctx, { credits: deps.credits ?? creditsFor(ctx), wallet, cfg: reload });
        ctx.log.info("credits reload", { status: r.status }); // status only: no amounts, addresses or txids
      },
    });
  }
  return jobs;
}

/** One job's last finished run, for GET /api/health (ctx.clock seconds; null until its first run ends). */
export interface JobRun { name: string; everySec: number; lastRunAt: number | null }

export function startJobs(ctx: Ctx): { stop(): Promise<void>; liveness(): { startedAt: number; runs: JobRun[] } } {
  const timers: NodeJS.Timeout[] = [];
  const startedAt = ctx.clock.now();
  const runs: JobRun[] = [];
  const inFlight = new Set<Promise<void>>();
  for (const job of jobList(ctx)) {
    let running = false;
    const state: JobRun = { name: job.name, everySec: job.everySec, lastRunAt: null };
    runs.push(state);
    const tick = async () => {
      if (running) return;
      running = true;
      const t0 = Date.now();
      try {
        await job.run();
      } catch (e) {
        ctx.log.error("job failed", { job: job.name, error: e instanceof Error ? e.message.slice(0, 200) : "unknown" });
      } finally {
        running = false;
        state.lastRunAt = ctx.clock.now();
        const ms = Date.now() - t0;
        if (ms > job.everySec * 1000) ctx.log.warn("job slow", { job: job.name, ms });
      }
    };
    const go = () => { const p = tick(); inFlight.add(p); void p.finally(() => inFlight.delete(p)); };
    timers.push(setInterval(go, job.everySec * 1000));
    go();
  }
  return {
    /** Stops the timers and waits up to 20 s for runs in progress (a payout mid-send), inside compose's 30 s grace. */
    async stop() {
      timers.forEach(clearInterval);
      await Promise.race([Promise.allSettled([...inFlight]), new Promise((r) => setTimeout(r, 20_000).unref())]);
    },
    liveness: () => ({ startedAt, runs: runs.map((r) => ({ ...r })) }),
  };
}

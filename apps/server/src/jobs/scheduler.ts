// Runs the core jobs on timers. Each job never overlaps itself; errors are logged and the job runs again next time.
import type { Ctx } from "@qaqpa/core/ports";
import { pollWallet, bumpSimulatedConfirmations } from "@qaqpa/core/receipts";
import { settlePasses, runPassLifecycle } from "@qaqpa/core/passes";
import { settleDeals, verifyDeals, dealDeadlines, runPayouts } from "@qaqpa/core/deals";
import { MemZecd } from "@qaqpa/core/mem-zecd";
import { runRetention } from "@qaqpa/core/retention";
import { deliverOutbox } from "../bot/notifier.ts";

type Job = { name: string; everySec: number; run: () => Promise<void> | void };

export function jobList(ctx: Ctx): Job[] {
  const demo = ctx.cfg.DEMO_MODE;
  const poll = demo ? Math.min(ctx.cfg.POLL_INTERVAL_SEC, 3) : ctx.cfg.POLL_INTERVAL_SEC;
  const jobs: Job[] = [
    {
      name: "passes", everySec: poll, run: async () => {
        if (demo) bumpSimulatedConfirmations(ctx);
        await pollWallet(ctx, "watch");
        await settlePasses(ctx);
      },
    },
    { name: "lifecycle", everySec: demo ? 5 : 30, run: () => runPassLifecycle(ctx) },
    { name: "notifier", everySec: 2, run: async () => { await deliverOutbox(ctx); } },
    {
      // Forgets Telegram ids and addresses DATA_RETENTION_DAYS after a pass or deal ends (privacy.md).
      name: "retention", everySec: 3600, run: () => {
        const r = runRetention(ctx);
        if (r.passes + r.deals + r.addresses + r.payouts + r.outbox > 0) ctx.log.info("retention", { ...r });
      },
    },
  ];
  if (ctx.escrow) {
    jobs.push(
      {
        name: "deals", everySec: poll, run: async () => {
          if (demo && ctx.escrow instanceof MemZecd) ctx.escrow.mine(1); // the in-memory chain grows, so payouts confirm
          await pollWallet(ctx, "escrow");
          await settleDeals(ctx);
          await verifyDeals(ctx); // before deadlines: a transfer just before deliver_by must count, not be refunded
          dealDeadlines(ctx);
          await runPayouts(ctx);
        },
      },
    );
  }
  return jobs;
}

export function startJobs(ctx: Ctx): { stop(): void } {
  const timers: NodeJS.Timeout[] = [];
  for (const job of jobList(ctx)) {
    let running = false;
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
        const ms = Date.now() - t0;
        if (ms > job.everySec * 1000) ctx.log.warn("job slow", { job: job.name, ms });
      }
    };
    timers.push(setInterval(tick, job.everySec * 1000));
    void tick();
  }
  return { stop: () => timers.forEach(clearInterval) };
}

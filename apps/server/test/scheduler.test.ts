// startJobs: each job's last finished run for /api/health, and stop() waits for a run in progress.
import { describe, it, expect } from "vitest";
import { makeTestKit } from "@qaqpa/core/testing";
import { startJobs } from "../src/jobs/scheduler.ts";

describe("scheduler", () => {
  it("reports every job's last run after the first tick, and stop() resolves once runs end", async () => {
    const kit = makeTestKit();
    const jobs = startJobs(kit.ctx);
    const before = jobs.liveness();
    expect(before.startedAt).toBe(kit.clock.now());
    expect(before.runs.map((r) => r.name)).toEqual(expect.arrayContaining(["passes", "lifecycle", "notifier", "retention", "deals"]));
    for (let i = 0; i < 50 && jobs.liveness().runs.some((r) => r.lastRunAt === null); i++) await new Promise((r) => setTimeout(r, 10));
    expect(jobs.liveness().runs.every((r) => r.lastRunAt === kit.clock.now())).toBe(true);
    await jobs.stop();
  });
});

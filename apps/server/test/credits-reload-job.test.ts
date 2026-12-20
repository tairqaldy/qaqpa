// The credits-reload job: absent unless OVERPAY_RELOAD_ENABLED=1; when on, one run calls reloadIfLow (credits.ts).
import { describe, it, expect } from "vitest";
import { makeTestKit } from "@qaqpa/core/testing";
import { MemZecd } from "@qaqpa/core/mem-zecd";
import type { CreditsPort } from "@qaqpa/core/credits";
import { jobList } from "../src/jobs/scheduler.ts";

const UA = await new MemZecd("overpay-allowance", "mainnet").addressAt(0);
const ON = { OVERPAY_RELOAD_ENABLED: "1", OVERPAY_RELOAD_ZECD_URL: "http://127.0.0.1:28232", OVERPAY_RELOAD_TOPUP_ZAT: "200000", OVERPAY_RELOAD_MAX_DAY_ZAT: "500000" };

const lowCredits = (): CreditsPort => ({
  simulated: false,
  async allowanceAddress() { return { address: UA, uri: `zcash:${UA}`, requiredConfirmations: 3, balanceCents: 50 }; },
  async balanceCents() { return 50; },
  allowance: () => null,
  invalidate() {},
});

describe("credits-reload job", () => {
  it("is absent by default and when not exactly 1", () => {
    const k = makeTestKit();
    expect(jobList(k.ctx, { env: {} }).map((j) => j.name)).not.toContain("credits-reload");
    expect(jobList(k.ctx, { env: { ...ON, OVERPAY_RELOAD_ENABLED: "true" } }).map((j) => j.name)).not.toContain("credits-reload");
    expect(jobList(k.ctx, { env: {} }).map((j) => j.name)).toEqual(jobList(k.ctx, { env: { OVERPAY_RELOAD_ENABLED: "0" } }).map((j) => j.name));
  });

  it("is present every 15 minutes when enabled, and one run sends one capped top-up from the reload wallet", async () => {
    const lines: Array<{ msg: string; f: unknown }> = [];
    const k = makeTestKit();
    k.ctx.log = { info: (msg, f) => { lines.push({ msg, f }); }, warn() {}, error() {} };
    const w = new MemZecd("reload", "mainnet");
    const job = jobList(k.ctx, { env: ON, credits: lowCredits(), reloadWallet: w }).find((j) => j.name === "credits-reload");
    expect(job?.everySec).toBe(900);
    await job!.run();
    expect(w.sent).toHaveLength(1);
    expect(w.sent[0]!.outputs[0]).toMatchObject({ address: UA, zat: 200_000 });
    expect(k.escrow.sent).toHaveLength(0);
    expect(lines.find((l) => l.msg === "credits reload")?.f).toEqual({ status: "sent" });
    await job!.run();   // cooldown: nothing more
    expect(w.sent).toHaveLength(1);
  });

  it("refuses to spend from the watch or escrow wallet", async () => {
    const k = makeTestKit();
    const job = jobList(k.ctx, { env: ON, credits: lowCredits(), reloadWallet: k.escrow }).find((j) => j.name === "credits-reload")!;
    await job.run();
    expect(k.escrow.sent).toHaveLength(0);
  });
});

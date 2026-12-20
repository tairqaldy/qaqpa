// The demo seed's practice plan, the dashboard's admin lists over HTTP, the demo transfer step answered in the same
// request, and the demo chain height that /api/health shows.
import { describe, expect, it } from "vitest";
import { makeTestKit } from "@qaqpa/core/testing";
import { createPlan, listPlans } from "@qaqpa/core/passes";
import { all, one } from "@qaqpa/core/db";
import { health } from "@qaqpa/core/ledger";
import { createApp } from "../src/http/app.ts";
import { seedDemo } from "../src/demo.ts";
import { jobList } from "../src/jobs/scheduler.ts";

const AUTH = { Authorization: "Bearer test-admin-token-123456" };

async function world(seed = true) {
  const kit = makeTestKit();
  if (seed) await seedDemo(kit.ctx);
  const app = createApp(kit.ctx);
  const jobs = jobList(kit.ctx);
  const runJobs = async (rounds = 1) => { for (let i = 0; i < rounds; i++) for (const j of jobs) await j.run(); };
  const call = async (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => {
    const res = await app.request(path, {
      method,
      headers: { ...(body === undefined ? {} : { "content-type": "application/json" }), ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: res.status, json: (await res.json().catch(() => null)) as any };
  };
  return { ...kit, app, runJobs, call };
}

describe("demo seed: the practice plan", () => {
  it("sells /join/practice: 100 ₸ for one day, no grace, one period", async () => {
    const w = await world();
    const plans = (await w.call("GET", "/api/plans")).json as any[];
    expect(plans.map((p) => p.slug)).toEqual(["insider", "forever", "demo10", "practice"]);
    expect(plans.find((p) => p.slug === "practice")).toMatchObject({ title: "Practice pass", price: { kzt: "100.00" }, periodDays: 1, graceDays: 0, maxPeriods: 1 });
    const pass = await w.call("POST", "/api/passes", { planSlug: "practice" });
    expect(pass.status).toBe(200);
  });

  it("is added once to a demo database seeded before it, and a second start changes nothing", async () => {
    const w = await world(false);
    await createPlan(w.ctx, { slug: "insider", title: "Insider KZ", chatId: "-1001", priceTiyn: 200_000, periodSec: 30 * 86400, graceSec: 0, maxPeriods: 12 });
    await seedDemo(w.ctx);
    expect(listPlans(w.ctx).map((p) => p.slug)).toEqual(["insider", "practice"]); // the 3 demo plans only go into an empty database
    await seedDemo(w.ctx);
    expect(listPlans(w.ctx).map((p) => p.slug)).toEqual(["insider", "practice"]);
  });
});

describe("admin lists the dashboard reads", () => {
  it("plans with activeMembers, the deal's payout, and ledger rows marked renewal", async () => {
    const w = await world();
    const before = (await w.call("GET", "/api/admin/plans", undefined, AUTH)).json as any[];
    expect(before.map((p) => [p.slug, p.activeMembers])).toEqual([["insider", 0], ["forever", 0], ["demo10", 0], ["practice", 0]]);

    // A pass paid twice: the first payment activates it, the second renews it.
    const token = (await w.call("POST", "/api/passes", { planSlug: "insider" })).json.token as string;
    for (let i = 0; i < 2; i++) {
      expect((await w.call("POST", "/api/demo/simulate", { token })).status).toBe(200);
      await w.runJobs();
      w.clock.advance(6);
      await w.runJobs();
    }
    const plans = (await w.call("GET", "/api/admin/plans", undefined, AUTH)).json as any[];
    expect(plans.find((p) => p.slug === "insider").activeMembers).toBe(1);
    const created = await w.call("POST", "/api/admin/plans", { slug: "new-plan", title: "New", chatId: "-1001", priceKzt: "1000", periodDays: 30, graceDays: 0, maxPeriods: 1 }, AUTH);
    expect(created.status).toBe(200);
    expect(created.json).toMatchObject({ slug: "new-plan", activeMembers: 0 });

    // A channel sale: the simulated transfer answers "verified" at once; the jobs release it.
    const opened = (await w.call("POST", "/api/demo/deals", {})).json;
    expect((await w.call("POST", `/api/demo/deals/${opened.buyerToken}/simulate`, { step: "payment" })).status).toBe(200);
    w.clock.advance(6);
    await w.runJobs();
    const moved = await w.call("POST", `/api/demo/deals/${opened.sellerToken}/simulate`, { step: "transfer" });
    expect(moved.status).toBe(200);
    expect(moved.json.status).toBe("verified");
    let deals = (await w.call("GET", "/api/admin/deals", undefined, AUTH)).json as any[];
    expect(deals[0]).toMatchObject({ id: opened.dealId, status: "verified", payout: { kind: null, status: "none", txid: null, abandonable: false } });
    await w.runJobs(3);
    deals = (await w.call("GET", "/api/admin/deals", undefined, AUTH)).json as any[];
    expect(deals[0]).toMatchObject({ status: "released", payout: { kind: "release", status: "confirmed", txid: expect.stringMatching(/^sim-/), abandonable: false } });

    const ledger = (await w.call("GET", "/api/admin/ledger?from=2026-12-01&to=2026-12-31", undefined, AUTH)).json as any[];
    expect(ledger.filter((r) => r.source === "pass").map((r) => r.renewal)).toEqual([false, true]);
    expect(ledger.filter((r) => r.source === "deal_fee").map((r) => r.renewal)).toEqual([null]);
    const s = (await w.call("GET", "/api/admin/summary?month=2026-12", undefined, AUTH)).json;
    expect(s.renewals).toBe(1);
  });
});

describe("demo chain height", () => {
  it("the health block height moves with the demo chain, one block per job run", async () => {
    const w = await world();
    const h0 = (await health(w.ctx)).zecd.height!; // what /api/health serves (cached there for 15 s)
    await w.runJobs(3);
    expect((await health(w.ctx)).zecd.height).toBe(h0 + 3);
    expect(w.watch.height).toBe(w.escrow.height);
  });

  it("without escrow the pass wallet mines its own blocks; outside demo mode nothing moves", async () => {
    const kit = makeTestKit();
    const off = { ...kit.ctx, escrow: null };
    const h0 = kit.watch.height;
    for (const j of jobList(off)) await j.run();
    expect(kit.watch.height).toBe(h0 + 1);
    const live = makeTestKit({ DEMO_MODE: false });
    const l0 = live.watch.height;
    for (const j of jobList(live.ctx)) await j.run();
    expect(live.watch.height).toBe(l0);
  });
});

describe("new plan without a channel id", () => {
  const body = { slug: "weekly", title: "Weekly", priceKzt: "1500", periodDays: 7, graceDays: 0, maxPeriods: 4 };

  it("uses the one channel the server already sells (the demo seed's)", async () => {
    const w = await world(true);
    const seeded = all<{ chat_id: string }>(w.ctx.db, "SELECT DISTINCT chat_id FROM plans");
    expect(seeded).toHaveLength(1);
    const created = await w.call("POST", "/api/admin/plans", body, AUTH);
    expect(created.status).toBe(200);
    const plan = one<{ chat_id: string }>(w.ctx.db, "SELECT chat_id FROM plans WHERE slug = 'weekly'");
    expect(plan?.chat_id).toBe(seeded[0]?.chat_id);
    expect(plan?.chat_id).toMatch(/^-100/);
  });

  it("asks for the channel when the server has none", async () => {
    const w = await world(false);
    const created = await w.call("POST", "/api/admin/plans", body, AUTH);
    expect(created.status).toBe(400);
  });

  it("asks for the channel when the server sells several", async () => {
    const w = await world(false);
    await createPlan(w.ctx, { slug: "plan-a", title: "A", chatId: "-1001", priceTiyn: 100000, periodSec: 86400 * 30, graceSec: 0, maxPeriods: 1 } as any);
    await createPlan(w.ctx, { slug: "plan-b", title: "B", chatId: "-1002", priceTiyn: 100000, periodSec: 86400 * 30, graceSec: 0, maxPeriods: 1 } as any);
    const created = await w.call("POST", "/api/admin/plans", body, AUTH);
    expect(created.status).toBe(400);
  });
});

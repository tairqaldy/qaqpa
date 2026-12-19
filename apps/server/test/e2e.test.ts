// The whole demo, through HTTP and the real job list, with every outside service faked.
// If this passes, `pnpm demo` + the web app can show a pass and a deal end to end.
import { describe, expect, it } from "vitest";
import { Hono } from "hono";
import { makeTestKit } from "@qaqpa/core/testing";
import { createApp } from "../src/http/app.ts";
import { demoRoutes, seedDemo } from "../src/demo.ts";
import { jobList } from "../src/jobs/scheduler.ts";
import { handleJoinRequest } from "../src/bot/handlers.ts";
import { FakeTelegram } from "@qaqpa/core/fake-telegram";

async function world() {
  const kit = makeTestKit();
  await seedDemo(kit.ctx);
  const app = new Hono();
  app.route("/", demoRoutes(kit.ctx));
  app.route("/", createApp(kit.ctx));
  const jobs = jobList(kit.ctx);
  const runJobs = async (rounds = 1) => {
    for (let i = 0; i < rounds; i++) for (const j of jobs) await j.run();
  };
  const call = async (method: string, path: string, body?: unknown) => {
    const res = await app.request(path, {
      method,
      headers: body === undefined ? {} : { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: res.status, json: (await res.json().catch(() => null)) as any };
  };
  return { ...kit, app, runJobs, call };
}

describe("demo end to end", () => {
  it("pass: checkout → simulated payment → confirmations → active, with a welcome queued", async () => {
    const w = await world();
    const plans = await w.call("GET", "/api/plans");
    expect(plans.status).toBe(200);
    expect(plans.json.map((p: any) => p.slug)).toEqual(expect.arrayContaining(["insider", "forever", "demo10"]));

    const created = await w.call("POST", "/api/passes", { planSlug: "insider" });
    expect(created.status).toBe(200);
    const token = created.json.token as string;

    let pass = (await w.call("GET", `/api/passes/${token}`)).json;
    expect(pass.status).toBe("awaiting");
    expect(pass.quote.zec).toBe("0.00632762");
    expect(pass.quote.uri).toMatch(/^zcash:utest1/);

    expect((await w.call("POST", "/api/demo/simulate", { token })).status).toBe(200);
    await w.runJobs();
    pass = (await w.call("GET", `/api/passes/${token}`)).json;
    expect(pass.status).toBe("seen");

    w.clock.advance(6);
    await w.runJobs();
    pass = (await w.call("GET", `/api/passes/${token}`)).json;
    expect(pass.status).toBe("active");
    expect(pass.payments).toHaveLength(1);
    expect(pass.payments[0].simulated).toBe(true);
    expect(pass.telegramUrl).toContain("t.me/");
  });

  it("deal: open → simulated payment → funded → simulated transfer → verified → released once", async () => {
    const w = await world();
    const opened = await w.call("POST", "/api/demo/deals", {});
    expect(opened.status).toBe(200);
    const { buyerToken, sellerToken } = opened.json;

    let buyer = (await w.call("GET", `/api/deals/${buyerToken}`)).json;
    expect(buyer.status).toBe("awaiting_payment");
    expect(buyer.payTo.uri).toContain("amount=0.05");
    expect(buyer.price.zec).toBe("0.05");

    expect((await w.call("POST", `/api/demo/deals/${buyerToken}/simulate`, { step: "payment" })).status).toBe(200);
    w.clock.advance(6);
    await w.runJobs();
    let seller = (await w.call("GET", `/api/deals/${sellerToken}`)).json;
    expect(seller.status).toBe("awaiting_transfer");

    expect((await w.call("POST", `/api/demo/deals/${sellerToken}/simulate`, { step: "transfer" })).status).toBe(200);
    w.clock.advance(6);
    await w.runJobs(3);
    w.escrow.mine(1);
    w.clock.advance(6);
    await w.runJobs(2);

    seller = (await w.call("GET", `/api/deals/${sellerToken}`)).json;
    expect(seller.status).toBe("released");
    expect(seller.payout?.txid).toBeTruthy();
    const releases = w.escrow.sent.filter((s) => s.outputs.some((o) => o.memo?.endsWith("release")));
    expect(releases).toHaveLength(1);
  });

  it("bot: join request → checkout DM → payment → request approved and welcome DM, exactly once", async () => {
    const w = await world();
    const tg = w.ctx.tg as FakeTelegram;
    const chat = w.ctx.cfg.TELEGRAM_CHANNEL_ID || "-1009990001";
    expect(await handleJoinRequest(w.ctx, { chatId: chat, userId: "555", userChatId: "555", langCode: "ru" })).toBe("checkout");
    const dm = tg.calls.find((c) => c.op === "send" && c.chatId === "555") as any;
    const url = dm.buttons[0][0].url as string;
    const token = url.split("/p/")[1]!;
    expect(token).toBeTruthy();

    expect((await w.call("POST", "/api/demo/simulate", { token })).status).toBe(200);
    w.clock.advance(6);
    await w.runJobs(2);

    const approvals = tg.calls.filter((c) => c.op === "approve");
    expect(approvals).toEqual([expect.objectContaining({ chatId: chat, userId: "555" })]);
    expect(tg.sentTo("555").length).toBe(2); // checkout link, then the welcome
    await w.runJobs(2);
    expect(tg.calls.filter((c) => c.op === "approve")).toHaveLength(1);
  });
});

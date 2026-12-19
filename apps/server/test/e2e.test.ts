// The whole demo, through HTTP and the real job list, with every outside service faked.
// If this passes, `pnpm demo` + the web app can show a pass and a deal end to end.
import { describe, expect, it } from "vitest";
import { makeTestKit } from "@qaqpa/core/testing";
import { createApp } from "../src/http/app.ts";
import { seedDemo } from "../src/demo.ts";
import { jobList } from "../src/jobs/scheduler.ts";
import { handleConvCallback, handleDealCallback, handleDealCommand, handleJoinRequest, handleStart, handleText } from "../src/bot/handlers.ts";
import { FakeTelegram } from "@qaqpa/core/fake-telegram";

async function world() {
  const kit = makeTestKit();
  await seedDemo(kit.ctx);
  const app = createApp(kit.ctx);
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
    const releases = w.escrow.sent.filter((s) => s.outputs.some((o) => / release #[0-9a-f]+$/.test(o.memo ?? "")));
    expect(releases).toHaveLength(1);
  });

  it("Kepil invite: the creator cannot act for the buyer over HTTP; the buyer's own confirm releases once", async () => {
    const w = await world();
    const tg = w.ctx.tg as FakeTelegram;
    const SELLER = { userId: "1001", chatId: "1001", langCode: "en" }, BUYER = { userId: "2002", chatId: "2002", langCode: "en" };
    await handleDealCommand(w.ctx, SELLER);
    await handleConvCallback(w.ctx, { ...SELLER, data: "n:role:seller" });
    w.ai.answers.push(JSON.stringify({ kind: "service", asset_ref: null, what: "Logo design", price_zec: "0.05", deliver_by: new Date((w.clock.now() + 86400) * 1000).toISOString(), acceptance: "buyer_confirms", missing: [] }));
    await handleText(w.ctx, { ...SELLER, text: "I design a logo for 0.05 ZEC by tomorrow" });
    const ok = tg.calls.filter((c) => c.op === "send" && c.chatId === SELLER.chatId).at(-1);
    await handleConvCallback(w.ctx, { ...SELLER, data: (ok?.op === "send" && ok.buttons?.flat().find((b) => b.data?.startsWith("n:ok:"))?.data) || "n:ok" });
    await handleText(w.ctx, { ...SELLER, text: await w.escrow.addressAt(9001) });
    const invite = /start=d_([A-Za-z0-9_-]+)/.exec(tg.sentTo("1001").at(-1)!)![1]!;
    const sellerToken = /\/d\/([A-Za-z0-9_-]+)/.exec(tg.sentTo("1001").at(-1)!)![1]!;

    // Before the buyer opens it, the invite does nothing over HTTP.
    expect((await w.call("POST", `/api/deals/${invite}/accept`, { address: await w.escrow.addressAt(9003) })).status).toBe(404);
    expect((await w.call("GET", `/api/deals/${invite}`)).status).toBe(404);

    // The buyer opens the invite, accepts with the button the bot sent them, and pays.
    await handleStart(w.ctx, { ...BUYER, param: `d_${invite}` });
    const offer = tg.calls.filter((c) => c.op === "send" && c.chatId === "2002").at(-1) as any;
    await handleDealCallback(w.ctx, { ...BUYER, data: offer.buttons[0][0].data });
    await handleText(w.ctx, { ...BUYER, text: await w.escrow.addressAt(9002) });
    const buyerToken = (offer.buttons[0][0].data as string).slice("d:acc:".length);
    expect(JSON.stringify(tg.calls.filter((c) => c.op === "send" && c.chatId === "1001"))).not.toContain(buyerToken);
    const deal = (await w.call("GET", `/api/deals/${sellerToken}`)).json;
    expect(deal.status).toBe("awaiting_payment");
    const addrIndex = (w.ctx.db.prepare("SELECT addr_index FROM deals WHERE id = ?").get(deal.id) as { addr_index: number }).addr_index;
    w.escrow.receive(addrIndex, 5_000_000); w.escrow.mine(1);
    w.clock.advance(6); await w.runJobs(2);
    expect((await w.call("GET", `/api/deals/${sellerToken}`)).json.status).toBe("in_progress");

    // The seller marks delivered, then tries to confirm and to dispute for the buyer with what it holds.
    expect((await w.call("POST", `/api/deals/${sellerToken}/delivered`, {})).status).toBe(200);
    for (const action of ["confirm", "dispute", "decline"]) expect((await w.call("POST", `/api/deals/${invite}/${action}`, {})).status).toBe(404);
    expect((await w.call("POST", `/api/deals/${sellerToken}/confirm`, {})).status).toBe(400); // only the buyer can confirm
    w.clock.advance(6); await w.runJobs(2);
    expect((await w.call("GET", `/api/deals/${sellerToken}`)).json.status).toBe("delivered");
    expect(w.ctx.db.prepare("SELECT COUNT(*) AS n FROM deal_payouts WHERE deal_id = ?").get(deal.id)).toEqual({ n: 0 });

    // The real buyer confirms: one release.
    await handleDealCallback(w.ctx, { ...BUYER, data: `d:rcv:${buyerToken}` });
    for (let i = 0; i < 4; i++) { w.escrow.mine(1); w.clock.advance(6); await w.runJobs(2); }
    expect((await w.call("GET", `/api/deals/${sellerToken}`)).json.status).toBe("released");
    expect(w.escrow.sent.filter((x) => x.outputs.some((o) => (o.memo ?? "").startsWith(`Kepil ${deal.id} release #`)))).toHaveLength(1);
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

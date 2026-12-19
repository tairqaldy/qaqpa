// POST /api/passes/:token/forget ("Delete my data"): status codes, idempotency, rate limit.
import { describe, it, expect } from "vitest";
import { makeTestKit, type TestKit } from "@qaqpa/core/testing";
import { createPlan, passById, settlePasses } from "@qaqpa/core/passes";
import { pollWallet } from "@qaqpa/core/receipts";
import { quoteZat } from "@qaqpa/core/money";
import { all } from "@qaqpa/core/db";
import { createApp } from "../src/http/app.ts";

type App = ReturnType<typeof createApp>;
const PRICE = 200_000;
const ZAT = quoteZat(PRICE, 678_870_000, 465_590_000);

/** What the web sends: POST, no body, no content type. */
const forget = (app: App, token: string, addr = "1.2.3.4") =>
  app.request(`/api/passes/${token}/forget`, { method: "POST" }, { incoming: { socket: { remoteAddress: addr } } });

async function world() {
  const kit = makeTestKit();
  await createPlan(kit.ctx, { slug: "insider", title: "Insider KZ", chatId: "-1001", priceTiyn: PRICE, periodSec: 30 * 86400, graceSec: 0, maxPeriods: 12 });
  const app = createApp(kit.ctx);
  return { kit, app };
}
async function newPass(app: App): Promise<string> {
  const r = await app.request("/api/passes", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ planSlug: "insider" }) });
  expect(r.status).toBe(200);
  return ((await r.json()) as { token: string }).token;
}
async function pay(kit: TestKit, number: number) {
  kit.watch.receive(number, ZAT); kit.watch.mine(1);
  await pollWallet(kit.ctx, "watch"); await settlePasses(kit.ctx);
}

describe("POST /api/passes/:token/forget", () => {
  it("204 with no body; the link stops working; again 204 (idempotent)", async () => {
    const { kit, app } = await world();
    const token = await newPass(app);
    expect((await app.request(`/api/passes/${token}`)).status).toBe(200);

    const r = await forget(app, token);
    expect(r.status).toBe(204);
    expect(await r.text()).toBe("");
    expect(r.headers.get("cache-control")).toBe("no-store");

    const gone = await app.request(`/api/passes/${token}`);
    expect(gone.status).toBe(404);
    expect((await gone.json()).error.code).toBe("not_found");
    const quote = await app.request(`/api/passes/${token}/quote`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ periods: 1 }) });
    expect(quote.status).toBe(404);

    expect((await forget(app, token)).status).toBe(204);
    expect(all(kit.ctx.db, "SELECT id FROM events WHERE type = 'pass.forgotten'")).toHaveLength(1);
  });

  it("ignores a request body", async () => {
    const { app } = await world();
    const token = await newPass(app);
    const r = await app.request(`/api/passes/${token}/forget`, { method: "POST", headers: { "content-type": "application/json" }, body: "{not json" });
    expect(r.status).toBe(204);
  });

  it("404 for an unknown or malformed link", async () => {
    const { app } = await world();
    for (const t of ["nope", "A".repeat(22), "forgotten:" + "0".repeat(64)]) {
      const r = await forget(app, encodeURIComponent(t));
      expect(r.status, t).toBe(404);
      expect((await r.json()).error.code).toBe("not_found");
    }
  });

  it("409 while the pass gives access; the pass keeps working", async () => {
    const { kit, app } = await world();
    const token = await newPass(app);
    const dto = (await (await app.request(`/api/passes/${token}`)).json()) as { number: number };
    await pay(kit, dto.number);

    const r = await forget(app, token);
    expect(r.status).toBe(409);
    const b = (await r.json()) as { error: { code: string; message: string } };
    expect(b.error.code).toBe("conflict");
    expect(b.error.message).toBe("This pass still gives access to the channel. When access ends, Qaqpa forgets your Telegram account on its own.");
    const again = await app.request(`/api/passes/${token}`);
    expect(again.status).toBe(200);
    expect(((await again.json()) as { status: string }).status).toBe("active");
  });

  it("409 while a payment is confirming", async () => {
    const { kit, app } = await world();
    const token = await newPass(app);
    const dto = (await (await app.request(`/api/passes/${token}`)).json()) as { number: number };
    kit.watch.receive(dto.number, ZAT);
    await pollWallet(kit.ctx, "watch"); await settlePasses(kit.ctx);
    const r = await forget(app, token);
    expect(r.status).toBe(409);
    expect((await r.json()).error.message).toMatch(/still confirming/);
  });

  it("counts toward the shared 30/min POST limit per client address", async () => {
    const { kit, app } = await world();
    const token = await newPass(app); // a POST from no socket address ("unknown"): another key
    for (let i = 0; i < 30; i++) expect((await forget(app, "x".repeat(22), "9.9.9.9")).status).toBe(404);
    const limited = await forget(app, token, "9.9.9.9");
    expect(limited.status).toBe(429);
    expect((await limited.json()).error.code).toBe("rate_limited");
    expect(passById(kit.ctx, 1)!.token).toBe(token); // nothing was forgotten by the refused request
    expect((await forget(app, token, "5.6.7.8")).status).toBe(204);
    kit.clock.advance(61);
    expect((await forget(app, token, "9.9.9.9")).status).toBe(204);
  });
});

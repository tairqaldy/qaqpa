// /api/tg/passes/:number/forget hands core the signed-in account (MA-7), so core's own check (forgetPass with
// { tgUserId }) still guards when the route's owner check is wrong. Here passTokenFor is replaced by one that ignores the
// account, as a broken owner check would; core must still refuse another account's pass and change nothing.
import { describe, expect, it, vi } from "vitest";
import { Hono } from "hono";
import { makeTestKit } from "@qaqpa/core/testing";
import { createPass, createPlan, passById } from "@qaqpa/core/passes";
import { one } from "@qaqpa/core/db";
import { signInitData } from "@qaqpa/core/tg-webapp";
import { mountMiniApp } from "../src/http/miniapp-routes.ts";

vi.mock("@qaqpa/core/miniapp", async (importOriginal) => {
  const real = await importOriginal<typeof import("@qaqpa/core/miniapp")>();
  return {
    ...real,
    // Any account's pass by its number: the owner check this test pretends is broken.
    passTokenFor: (ctx: Parameters<typeof real.passTokenFor>[0], _tgId: string, number: number) =>
      one<{ token: string }>(ctx.db, "SELECT token FROM passes WHERE addr_index = ?", number)?.token ?? null,
  };
});

const TOKEN = "123:fake-bot-token-for-qaqpa-tests";
const BUYER = "100002", NOBODY = "100003";
const DAY = 86400;

describe("miniapp routes: forget names the account to core", () => {
  it("a pass bound to another account: core refuses with 401 even when the route's owner check lets it through", async () => {
    const k = makeTestKit({ TELEGRAM_BOT_TOKEN: TOKEN });
    const app = new Hono();
    mountMiniApp(app, k.ctx, { ipOf: () => "1.2.3.4" });
    await createPlan(k.ctx, { slug: "insider", title: "Insider KZ", chatId: "-1001", priceTiyn: 200_000, periodSec: 30 * DAY, graceSec: 2 * DAY, maxPeriods: 12 });
    const p = await createPass(k.ctx, { planSlug: "insider", tgUserId: BUYER, tgUserChatId: BUYER });
    const before = JSON.stringify(passById(k.ctx, p.passId));
    const init = (id: string) => signInitData({
      auth_date: String(k.clock.now()), user: JSON.stringify({ id: Number(id), first_name: "Aru" }),
    }, TOKEN);
    const forget = (id: string) => app.request(`/api/tg/passes/${p.number}/forget`, { method: "POST", headers: { "x-telegram-init-data": init(id) } });

    const r = await forget(NOBODY);
    expect(r.status).toBe(401);
    expect(((await r.json()) as { error: { code: string } }).error.code).toBe("unauthorized");
    expect(JSON.stringify(passById(k.ctx, p.passId))).toBe(before);

    expect((await forget(BUYER)).status).toBe(204); // the owner still can
    expect(passById(k.ctx, p.passId)!.tg_user_id).toBeNull();
  });
});

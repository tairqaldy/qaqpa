// G20: a join request that reuses a partly paid pass counts as activity, so retention keeps the Telegram ids.
import { describe, expect, it } from "vitest";
import { makeTestKit, type TestKit } from "@qaqpa/core/testing";
import { all, one } from "@qaqpa/core/db";
import { createPlan, passById, settlePasses } from "@qaqpa/core/passes";
import { pollWallet } from "@qaqpa/core/receipts";
import { runRetention } from "@qaqpa/core/retention";
import { handleJoinRequest } from "../src/bot/handlers.ts";

const DAY = 86400, SUB = "777";
const join = (k: TestKit) => handleJoinRequest(k.ctx, { chatId: "-100500", userId: SUB, userChatId: SUB, langCode: "en" });

async function partialViaJoin(k: TestKit) {
  await createPlan(k.ctx, { slug: "club", title: "Club", chatId: "-100500", priceTiyn: 200_000, periodSec: 30 * DAY, graceSec: 0, maxPeriods: 12 });
  expect(await join(k)).toBe("checkout");
  const p = one<{ id: number; addr_index: number }>(k.ctx.db, "SELECT id, addr_index FROM passes")!;
  k.watch.receive(p.addr_index, 1000); k.watch.mine(1);
  await pollWallet(k.ctx, "watch"); await settlePasses(k.ctx);
  expect(passById(k.ctx, p.id)!.status).toBe("partial");
  return p;
}

describe("retention and join requests", () => {
  it("a new join request on a partly paid pass restarts the RETENTION_PARTIAL_DAYS window", async () => {
    const k = makeTestKit();
    const p = await partialViaJoin(k);
    k.clock.advance(29 * DAY);
    expect(await join(k)).toBe("checkout"); // the bot DMs the pay link again
    expect(all(k.ctx.db, "SELECT id FROM passes")).toHaveLength(1); // the same pass, with its credit
    k.clock.advance(2 * DAY);
    expect(runRetention(k.ctx).partial).toBe(0);
    expect(passById(k.ctx, p.id)).toMatchObject({ tg_user_id: SUB, tg_user_chat_id: SUB, join_request_pending: 1 });
    k.clock.advance(29 * DAY);
    expect(runRetention(k.ctx).partial).toBe(1);
    expect(passById(k.ctx, p.id)).toMatchObject({ tg_user_id: null, tg_user_chat_id: null, join_request_pending: 0 });
  });
});

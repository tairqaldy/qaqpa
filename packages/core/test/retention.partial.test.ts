// G20: a partly paid pass forgets its Telegram ids RETENTION_PARTIAL_DAYS (30) after its last activity.
// Its credit, token and link stay, so paying the rest still opens the channel.
import { describe, expect, it } from "vitest";
import { makeTestKit, type TestKit } from "../src/testing.ts";
import { createPlan, createPass, passById, settlePasses, bindTelegram, newQuote } from "../src/passes.ts";
import { pollWallet } from "../src/receipts.ts";
import { all, one, run } from "../src/db.ts";
import { runRetention } from "../src/retention.ts";

const DAY = 86400, SUB = "555666777";

function kit(days: { data?: number; partial?: number } = {}): TestKit {
  const k = makeTestKit(days.data === undefined ? {} : { DATA_RETENTION_DAYS: days.data });
  if (days.partial !== undefined) Object.assign(k.ctx.cfg, { RETENTION_PARTIAL_DAYS: days.partial }); // config.ts key (G20)
  return k;
}
async function partialPass(k: TestKit, zat = 1000) {
  await createPlan(k.ctx, { slug: "club", title: "Club", chatId: "-100500", priceTiyn: 200_000, periodSec: 30 * 86400, graceSec: 0, maxPeriods: 12 });
  const p = await createPass(k.ctx, { planSlug: "club", tgUserId: SUB, tgUserChatId: SUB, joinRequest: true });
  await pay(k, p.passId, zat);
  return p;
}
async function pay(k: TestKit, passId: number, zat?: number, confirm = true) {
  const p = passById(k.ctx, passId)!;
  const q = one<{ zat: number }>(k.ctx.db, "SELECT zat FROM quotes WHERE pass_id = ? ORDER BY id DESC LIMIT 1", passId)!;
  k.watch.receive(p.addr_index, zat ?? q.zat);
  if (confirm) k.watch.mine(1);
  await pollWallet(k.ctx, "watch"); await settlePasses(k.ctx);
}
const ids = (k: TestKit, passId: number) => {
  const p = passById(k.ctx, passId)!;
  return [p.tg_user_id, p.tg_user_chat_id, p.join_request_pending];
};

describe("partly paid passes (RETENTION_PARTIAL_DAYS)", () => {
  it("keeps the ids for 30 days by default, then forgets only them, once", async () => {
    const k = kit();
    const p = await partialPass(k);
    const before = { pass: passById(k.ctx, p.passId)!, receipts: all(k.ctx.db, "SELECT * FROM receipts ORDER BY rowid"), quotes: all(k.ctx.db, "SELECT * FROM quotes ORDER BY id") };
    expect(before.pass.status).toBe("partial");
    expect(before.pass.credit_tiyn).toBeGreaterThan(0);

    k.clock.advance(29 * DAY);
    expect(runRetention(k.ctx).partial).toBe(0);
    expect(ids(k, p.passId)).toEqual([SUB, SUB, 1]);

    k.clock.advance(2 * DAY);
    expect(runRetention(k.ctx)).toMatchObject({ partial: 1, passes: 0 });
    expect(ids(k, p.passId)).toEqual([null, null, 0]);
    const after = passById(k.ctx, p.passId)!;
    expect(after).toMatchObject({ status: "partial", credit_tiyn: before.pass.credit_tiyn, token: p.token, addr_index: before.pass.addr_index, updated_at: before.pass.updated_at });
    expect(all(k.ctx.db, "SELECT * FROM quotes ORDER BY id")).toEqual(before.quotes);
    // memos were null here, so the receipts are unchanged (amounts, txids, dates, rates)
    expect(all(k.ctx.db, "SELECT * FROM receipts ORDER BY rowid")).toEqual(before.receipts);
    expect(runRetention(k.ctx).partial).toBe(0); // idempotent
  });

  it("follows RETENTION_PARTIAL_DAYS, not DATA_RETENTION_DAYS", async () => {
    const k = kit({ data: 90, partial: 7 });
    const p = await partialPass(k);
    k.clock.advance(6 * DAY);
    expect(runRetention(k.ctx).partial).toBe(0);
    k.clock.advance(2 * DAY);
    expect(runRetention(k.ctx).partial).toBe(1);
    expect(ids(k, p.passId)).toEqual([null, null, 0]);
  });

  it("the window counts from the last activity: a new quote or a payment seen keeps the ids", async () => {
    const k = kit();
    const p = await partialPass(k);
    k.clock.advance(20 * DAY);
    await newQuote(k.ctx, p.token, 1); // the owner opened the pass page again
    k.clock.advance(20 * DAY);
    expect(runRetention(k.ctx).partial).toBe(0);
    await pay(k, p.passId, 500, false); // a second part, seen in the mempool, never confirmed
    expect(passById(k.ctx, p.passId)!.status).toBe("partial");
    k.clock.advance(29 * DAY);
    expect(runRetention(k.ctx).partial).toBe(0);
    expect(ids(k, p.passId)).toEqual([SUB, SUB, 1]);
    k.clock.advance(2 * DAY);
    expect(runRetention(k.ctx).partial).toBe(1);
  });

  it("confirmed money not applied yet keeps the pass as it is", async () => {
    const k = kit();
    const p = await partialPass(k);
    k.watch.receive(passById(k.ctx, p.passId)!.addr_index, 1000); k.watch.mine(1);
    await pollWallet(k.ctx, "watch"); // settlePasses has not run: the payment waits to be applied
    k.clock.advance(400 * DAY);
    expect(runRetention(k.ctx).partial).toBe(0);
    expect(ids(k, p.passId)).toEqual([SUB, SUB, 1]);
  });

  it("an unpaid-looking pass with a payment too small to count is covered too", async () => {
    const k = kit({ data: 10 });
    const p = await partialPass(k, 1); // 1 zat: confirmed, worth 0 tiyn, so the pass stays "awaiting"
    expect(passById(k.ctx, p.passId)!.status).toBe("awaiting");
    k.clock.advance(11 * DAY);
    expect(runRetention(k.ctx)).toMatchObject({ passes: 0, partial: 0 }); // money arrived: not "never paid"
    k.clock.advance(20 * DAY);
    expect(runRetention(k.ctx)).toMatchObject({ passes: 0, partial: 1 });
    expect(ids(k, p.passId)).toEqual([null, null, 0]);
  });

  it("a partial pass whose payment was reorged out (no confirmed receipt left) is covered too", async () => {
    const k = kit();
    const p = await partialPass(k);
    run(k.ctx.db, "UPDATE receipts SET confirmations = -1"); // what pollWallet does to an applied receipt that a reorg dropped
    expect(passById(k.ctx, p.passId)!.status).toBe("partial");
    k.clock.advance(29 * DAY);
    expect(runRetention(k.ctx)).toMatchObject({ passes: 0, partial: 0 });
    expect(ids(k, p.passId)).toEqual([SUB, SUB, 1]);
    k.clock.advance(2 * DAY);
    expect(runRetention(k.ctx)).toMatchObject({ passes: 0, partial: 1 });
    expect(ids(k, p.passId)).toEqual([null, null, 0]);
    expect(passById(k.ctx, p.passId)!.credit_tiyn).toBeGreaterThan(0); // the credit stays
  });

  it("active and grace passes are not counted as partial", async () => {
    const k = kit();
    const p = await partialPass(k);
    for (const status of ["active", "grace"]) {
      run(k.ctx.db, "UPDATE passes SET status = ? WHERE id = ?", status, p.passId);
      k.clock.advance(400 * DAY);
      expect(runRetention(k.ctx)).toMatchObject({ passes: 0, partial: 0 });
      expect(ids(k, p.passId)).toEqual([SUB, SUB, 1]);
    }
  });

  it("after forgetting, paying the rest activates the pass and the bot can link the account again", async () => {
    const k = kit();
    const p = await partialPass(k);
    k.clock.advance(31 * DAY);
    expect(runRetention(k.ctx).partial).toBe(1);
    await newQuote(k.ctx, p.token, 1);
    await pay(k, p.passId);
    expect(passById(k.ctx, p.passId)!.status).toBe("active");
    const bound = await bindTelegram(k.ctx, p.token, { userId: SUB, chatId: SUB }); // /start <token> from the pass page
    expect(bound.status).toBe("active");
    expect(bound.inviteLink).toBeTruthy();
    expect(ids(k, p.passId)).toEqual([SUB, SUB, 0]);
    k.clock.advance(400 * DAY);
    runRetention(k.ctx);
    expect(passById(k.ctx, p.passId)!.status).toBe("active"); // no lifecycle run: still active, never touched
    expect(passById(k.ctx, p.passId)!.tg_user_id).toBe(SUB);
  });
});

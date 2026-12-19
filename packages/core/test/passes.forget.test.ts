// "Delete my data" (forgetPass): what is forgotten, what the books keep, when it is refused, and that it is idempotent.
import { describe, expect, it } from "vitest";
import { makeTestKit, type TestKit } from "../src/testing.ts";
import {
  bindTelegram, createPass, createPlan, FORGET_IN_FLIGHT_SEC, FORGET_REFUSED_ACCESS, FORGET_REFUSED_CONFIRMING, FORGET_REFUSED_LIFETIME,
  FORGOTTEN_PREFIX, forgetPass, getPassDTO, newQuote, passById, passByToken, runPassLifecycle, settlePasses,
} from "../src/passes.ts";
import { pollWallet } from "../src/receipts.ts";
import { all, kvGet, kvSet, one, run } from "../src/db.ts";
import { ledgerRows } from "../src/ledger.ts";
import { quoteZat, zatToZec } from "../src/money.ts";

const DAY = 86400;
const PRICE = 200_000; // 2000 ₸
const ZAT = quoteZat(PRICE, 678_870_000, 465_590_000);
const TG = { tgUserId: "770001", tgUserChatId: "770002", joinRequest: true };

async function world(): Promise<TestKit> {
  const k = makeTestKit();
  await createPlan(k.ctx, { slug: "insider", title: "Insider KZ", chatId: "-1001", priceTiyn: PRICE, periodSec: 30 * DAY, graceSec: 2 * DAY, maxPeriods: 12 });
  return k;
}
async function tick(k: TestKit) { await pollWallet(k.ctx, "watch"); await settlePasses(k.ctx); }
const events = (k: TestKit, type: string) => all<{ pass_id: number; data: string | null }>(k.ctx.db, "SELECT pass_id, data FROM events WHERE type = ? ORDER BY id", type);
const receipts = (k: TestKit, passId: number) =>
  all<{ zat: number; txid: string; memo: string | null; applied: number; value_tiyn: number | null; settle_tiyn: number | null }>(k.ctx.db,
    "SELECT zat, txid, memo, applied, value_tiyn, settle_tiyn FROM receipts WHERE wallet = 'watch' AND pass_id = ? ORDER BY rowid", passId);

describe("forgetPass", () => {
  it("forgets the Telegram ids and the link of an unpaid pass, logs an event without them", async () => {
    const k = await world();
    const p = await createPass(k.ctx, { planSlug: "insider", ...TG });
    const r = forgetPass(k.ctx, p.token);
    expect(r).toEqual({ passId: p.passId, status: "awaiting", already: false });

    const row = passById(k.ctx, p.passId)!;
    expect(row.tg_user_id).toBeNull();
    expect(row.tg_user_chat_id).toBeNull();
    expect(row.join_request_pending).toBe(0);
    expect(row.token.startsWith(FORGOTTEN_PREFIX)).toBe(true);
    expect(row.token).not.toContain(p.token);
    expect(row.status).toBe("awaiting");
    expect(row.addr_index).toBe(p.number); // the pass number stays for the books

    // The link is dead everywhere: page, quote, bot /start.
    expect(passByToken(k.ctx, p.token)).toBeNull();
    expect(await getPassDTO(k.ctx, p.token)).toBeNull();
    await expect(newQuote(k.ctx, p.token, 1)).rejects.toMatchObject({ code: "not_found" });
    await expect(bindTelegram(k.ctx, p.token, { userId: "770001", chatId: "770002" })).rejects.toMatchObject({ code: "not_found" });
    expect(passByToken(k.ctx, row.token)).toBeNull(); // the stored value is not a token either

    const ev = events(k, "pass.forgotten");
    expect(ev).toEqual([{ pass_id: p.passId, data: JSON.stringify({ status: "awaiting" }) }]);
    const allEvents = JSON.stringify(all(k.ctx.db, "SELECT * FROM events"));
    expect(allEvents).not.toContain("770001");
    expect(allEvents).not.toContain("770002");
    expect(allEvents).not.toContain(p.token);

    // The join request the person still had open in the channel is declined, so the same account can ask again.
    expect(k.tg.calls.filter((c) => c.op === "decline")).toEqual([{ op: "decline", chatId: "-1001", userId: "770001" }]);
  });

  it("declines nothing for a pass made on the web, and nothing again on a repeated request", async () => {
    const k = await world();
    const web = await createPass(k.ctx, { planSlug: "insider" });
    forgetPass(k.ctx, web.token);
    const bot = await createPass(k.ctx, { planSlug: "insider", ...TG });
    forgetPass(k.ctx, bot.token);
    forgetPass(k.ctx, bot.token);
    expect(k.tg.calls.filter((c) => c.op === "decline")).toHaveLength(1);
  });

  it("answers 204 even when Telegram fails to decline the join request", async () => {
    const k = await world();
    const p = await createPass(k.ctx, { planSlug: "insider", ...TG });
    k.tg.declineJoinRequest = async () => { throw new Error("network down"); };
    expect(forgetPass(k.ctx, p.token)).toMatchObject({ already: false });
    await new Promise((r) => setTimeout(r, 0)); // the decline runs after the answer and never rejects
    expect(passById(k.ctx, p.passId)!.tg_user_id).toBeNull();
  });

  it("is idempotent: the same link again answers already = true and changes nothing", async () => {
    const k = await world();
    const p = await createPass(k.ctx, { planSlug: "insider", ...TG });
    forgetPass(k.ctx, p.token);
    const before = passById(k.ctx, p.passId)!;
    k.clock.advance(60);
    expect(forgetPass(k.ctx, p.token)).toEqual({ passId: p.passId, status: "awaiting", already: true });
    expect(passById(k.ctx, p.passId)).toEqual(before);
    expect(events(k, "pass.forgotten")).toHaveLength(1);
  });

  it("refuses unknown and malformed links with not_found", async () => {
    const k = await world();
    const p = await createPass(k.ctx, { planSlug: "insider" });
    forgetPass(k.ctx, p.token);
    const stored = passById(k.ctx, p.passId)!.token;
    for (const t of ["", "short", "x".repeat(22), "y".repeat(65), stored, stored.slice(FORGOTTEN_PREFIX.length)]) {
      expect(() => forgetPass(k.ctx, t), t).toThrowError(expect.objectContaining({ code: "not_found" }));
    }
  });

  it("refuses an active pass and a pass in grace with conflict, and changes nothing", async () => {
    const k = await world();
    const p = await createPass(k.ctx, { planSlug: "insider", ...TG });
    k.watch.receive(p.number, ZAT); k.watch.mine(1);
    await tick(k);
    expect(passById(k.ctx, p.passId)!.status).toBe("active");
    const before = passById(k.ctx, p.passId)!;
    expect(() => forgetPass(k.ctx, p.token)).toThrowError(expect.objectContaining({ code: "conflict", message: FORGET_REFUSED_ACCESS }));
    expect(passById(k.ctx, p.passId)).toEqual(before);

    k.clock.t = before.expires_at! + 10;
    runPassLifecycle(k.ctx);
    expect(passById(k.ctx, p.passId)!.status).toBe("grace");
    expect(() => forgetPass(k.ctx, p.token)).toThrowError(expect.objectContaining({ code: "conflict", message: FORGET_REFUSED_ACCESS }));
    expect(passById(k.ctx, p.passId)!.tg_user_id).toBe("770001");
    expect(events(k, "pass.forgotten")).toHaveLength(0);
    expect(k.tg.calls.filter((c) => c.op === "decline")).toHaveLength(0);
  });

  it("refuses an active lifetime pass with its own message: it never ends", async () => {
    const k = await world();
    await createPlan(k.ctx, { slug: "forever", title: "Forever", chatId: "-1002", priceTiyn: PRICE, periodSec: null, graceSec: 0, maxPeriods: 1 });
    const p = await createPass(k.ctx, { planSlug: "forever", ...TG });
    k.watch.receive(p.number, ZAT); k.watch.mine(1);
    await tick(k);
    expect(passById(k.ctx, p.passId)!.status).toBe("active");
    expect(() => forgetPass(k.ctx, p.token)).toThrowError(expect.objectContaining({ code: "conflict", message: FORGET_REFUSED_LIFETIME }));
  });

  it("refuses while a payment is confirming; a 0-conf payment older than the window no longer blocks", async () => {
    const k = await world();
    const p = await createPass(k.ctx, { planSlug: "insider", ...TG });
    k.watch.receive(p.number, ZAT);
    await tick(k);
    expect(passById(k.ctx, p.passId)!.status).toBe("seen");
    expect(() => forgetPass(k.ctx, p.token)).toThrowError(expect.objectContaining({ code: "conflict", message: FORGET_REFUSED_CONFIRMING }));

    // Confirmed but not applied yet (no settle run): still refused.
    k.watch.mine(1);
    await pollWallet(k.ctx, "watch");
    expect(() => forgetPass(k.ctx, p.token)).toThrowError(expect.objectContaining({ code: "conflict" }));

    // A 0-conf payment that never confirms stops blocking after the window.
    const q = await createPass(k.ctx, { planSlug: "insider" });
    k.watch.receive(q.number, ZAT);
    await tick(k);
    k.clock.advance(FORGET_IN_FLIGHT_SEC - 1);
    expect(() => forgetPass(k.ctx, q.token)).toThrowError(expect.objectContaining({ code: "conflict" }));
    k.clock.advance(2);
    expect(forgetPass(k.ctx, q.token)).toMatchObject({ status: "seen", already: false });
  });

  it("a partly paid pass: forgets the ids and the memo, keeps amounts and txids for the ledger", async () => {
    const k = await world();
    const p = await createPass(k.ctx, { planSlug: "insider", ...TG });
    k.watch.receive(p.number, Math.floor(ZAT / 2), "from Aigerim"); k.watch.mine(1);
    await tick(k);
    expect(passById(k.ctx, p.passId)!.status).toBe("partial");
    const [paid] = receipts(k, p.passId);
    expect(paid!.memo).toBe("from Aigerim");

    expect(forgetPass(k.ctx, p.token)).toMatchObject({ status: "partial", already: false });
    const [kept] = receipts(k, p.passId);
    expect(kept).toEqual({ ...paid, memo: null });
    const row = passById(k.ctx, p.passId)!;
    expect(row.credit_tiyn).toBeGreaterThan(0);
    expect(row.tg_user_id).toBeNull();

    const ledger = ledgerRows(k.ctx, "2026-12-01", "2026-12-31");
    expect(ledger).toHaveLength(1);
    expect(ledger[0]).toMatchObject({ source: "pass", passNumber: p.number, zec: zatToZec(Math.floor(ZAT / 2)) });
  });

  it("an expired pass: leaves the pending removal for the bot, scrubs delivered messages and the live message entry", async () => {
    const k = await world();
    const p = await createPass(k.ctx, { planSlug: "insider", ...TG });
    const other = await createPass(k.ctx, { planSlug: "insider", tgUserId: "880001", tgUserChatId: "880001" });
    k.watch.receive(p.number, ZAT); k.watch.mine(1);
    await tick(k);
    const exp = passById(k.ctx, p.passId)!.expires_at!;
    k.clock.t = exp + 2 * DAY + 10;
    runPassLifecycle(k.ctx);
    expect(passById(k.ctx, p.passId)!.status).toBe("expired");

    // A delivered message of this pass that still holds ids (an older build), and one of another pass.
    const now = k.ctx.clock.now();
    run(k.ctx.db, "INSERT INTO outbox(kind, payload, created_at, sent_at) VALUES ('pass_removed', ?, ?, ?)", JSON.stringify({ passId: p.passId, chatId: "-1001", tgUserId: "770001", tgUserChatId: "770002" }), now, now);
    run(k.ctx.db, "INSERT INTO outbox(kind, payload, created_at, sent_at) VALUES ('pass_removed', ?, ?, ?)", JSON.stringify({ passId: other.passId, chatId: "-1001", tgUserId: "880001", tgUserChatId: null }), now, now);
    run(k.ctx.db, "INSERT INTO outbox(kind, payload, created_at, sent_at) VALUES ('pass_seen', 'not json', ?, ?)", now, now); // one bad row must not fail the delete
    kvSet(k.ctx.db, `live:p:${p.passId}`, JSON.stringify({ chat: "770002", msg: 5 }));
    kvSet(k.ctx.db, `live:p:${other.passId}`, JSON.stringify({ chat: "880001", msg: 6 }));

    expect(forgetPass(k.ctx, p.token)).toMatchObject({ status: "expired", already: false });

    const rows = all<{ kind: string; payload: string; sent_at: number | null }>(k.ctx.db, "SELECT kind, payload, sent_at FROM outbox WHERE kind = 'pass_removed' ORDER BY id");
    const pending = rows.filter((r) => r.sent_at === null);
    expect(pending).toHaveLength(1); // the lifecycle's removal: the bot still needs it to remove the member
    expect(JSON.parse(pending[0]!.payload)).toMatchObject({ passId: p.passId, tgUserId: "770001" });
    const delivered = rows.filter((r) => r.sent_at !== null).map((r) => r.payload);
    expect(delivered[0]).toBe("{}");
    expect(JSON.parse(delivered[1]!)).toMatchObject({ tgUserId: "880001" }); // another pass: untouched
    expect(kvGet(k.ctx.db, `live:p:${p.passId}`)).toBeNull();
    expect(kvGet(k.ctx.db, `live:p:${other.passId}`)).not.toBeNull();
    expect(passById(k.ctx, other.passId)!.tg_user_id).toBe("880001");
  });

  it("a payment that arrives after forgetting is income of the pass but opens nothing", async () => {
    const k = await world();
    const p = await createPass(k.ctx, { planSlug: "insider", ...TG });
    forgetPass(k.ctx, p.token);
    const outboxBefore = one<{ n: number }>(k.ctx.db, "SELECT COUNT(*) AS n FROM outbox")!.n;

    k.watch.receive(p.number, ZAT, "Aigerim +7 777 123 45 67");
    await tick(k);
    expect(passById(k.ctx, p.passId)!.status).toBe("awaiting"); // not "seen": nobody to tell
    expect(receipts(k, p.passId)[0]!.memo).toBeNull(); // cleared at the first settle, before it confirms
    k.watch.mine(1);
    await tick(k);
    await tick(k);

    const row = passById(k.ctx, p.passId)!;
    expect(row.status).toBe("awaiting");
    expect(row.expires_at).toBeNull();
    expect(row.credit_tiyn).toBe(0);
    const [r] = receipts(k, p.passId);
    expect(r).toMatchObject({ zat: ZAT, applied: 1, settle_tiyn: null, memo: null });
    expect(r!.value_tiyn).toBeGreaterThan(0);
    expect(one<{ n: number }>(k.ctx.db, "SELECT COUNT(*) AS n FROM outbox")!.n).toBe(outboxBefore);
    expect(events(k, "pass.paid_after_forget")).toHaveLength(1);
    expect(ledgerRows(k.ctx, "2026-12-01", "2026-12-31")).toEqual([expect.objectContaining({ source: "pass", passNumber: p.number })]);
  });
});

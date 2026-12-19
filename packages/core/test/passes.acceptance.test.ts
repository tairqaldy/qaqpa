// Acceptance checks for passes (written by the herder; workers may add tests but not change these).
import { describe, expect, it } from "vitest";
import { makeTestKit, type TestKit } from "../src/testing.ts";
import { createPlan, createPass, getPassDTO, newQuote, settlePasses, runPassLifecycle, passByToken, bindTelegram, simulatePassPayment } from "../src/passes.ts";
import { pollWallet, bumpSimulatedConfirmations } from "../src/receipts.ts";
import { all } from "../src/db.ts";
import { quoteZat } from "../src/money.ts";

const DAY = 86400;
const PRICE = 200_000; // 2000 ₸
const ZAT = quoteZat(PRICE, 678_870_000, 465_590_000); // 632 762 at the fixed test rates

async function world(period: number | null = 30 * DAY) {
  const k = makeTestKit();
  await createPlan(k.ctx, { slug: "insider", title: "Insider KZ", chatId: "-1001", priceTiyn: PRICE, periodSec: period, graceSec: 2 * DAY, maxPeriods: 12 });
  return k;
}
async function tick(k: TestKit) { await pollWallet(k.ctx, "watch"); await settlePasses(k.ctx); }
const outbox = (k: TestKit) => all<{ kind: string; payload: string }>(k.ctx.db, "SELECT kind, payload FROM outbox ORDER BY id");

describe("passes", () => {
  it("creates a pass with its own address, number and quote", async () => {
    const k = await world();
    const p = await createPass(k.ctx, { planSlug: "insider" });
    expect(p.number).toBe(1001);
    expect(p.url).toBe(`http://localhost:3100/p/${p.token}`);
    const dto = (await getPassDTO(k.ctx, p.token))!;
    expect(dto.status).toBe("awaiting");
    expect(dto.address).toBe(await k.watch.addressAt(1001));
    expect(dto.quote.zat).toBe(String(ZAT));
    expect(dto.quote.periods).toBe(1);
    expect(dto.quote.kzt).toBe("2000.00");
    expect(dto.quote.uri.startsWith(`zcash:${dto.address}?amount=`)).toBe(true);
    expect(dto.testnet).toBe(true);
    expect(dto.demo).toBe(true);
    const p2 = await createPass(k.ctx, { planSlug: "insider" });
    expect(p2.number).toBe(1002);
  });

  it("rejects unknown plans and bad period counts", async () => {
    const k = await world();
    await expect(createPass(k.ctx, { planSlug: "nope" })).rejects.toMatchObject({ code: "not_found" });
    const p = await createPass(k.ctx, { planSlug: "insider" });
    await expect(newQuote(k.ctx, p.token, 13)).rejects.toMatchObject({ code: "invalid" });
    const q = await newQuote(k.ctx, p.token, 3);
    expect(q.periods).toBe(3);
    expect(q.kzt).toBe("6000.00");
  });

  it("goes seen at 0 conf and active at 1 conf, then tells the bot", async () => {
    const k = await world();
    const p = await createPass(k.ctx, { planSlug: "insider", tgUserId: "77", tgUserChatId: "77", joinRequest: true });
    k.watch.receive(1001, ZAT);
    await tick(k);
    expect((await getPassDTO(k.ctx, p.token))!.status).toBe("seen");
    k.watch.mine(1);
    await tick(k);
    const dto = (await getPassDTO(k.ctx, p.token))!;
    expect(dto.status).toBe("active");
    const kinds = all<{ kind: string }>(k.ctx.db, "SELECT kind FROM outbox ORDER BY id").map((r) => r.kind);
    expect(kinds.indexOf("pass_seen")).toBeGreaterThanOrEqual(0);
    expect(kinds.indexOf("pass_seen")).toBeLessThan(kinds.indexOf("pass_activated"));
    expect(dto.expiresAt).toBe(new Date((k.clock.now() + 30 * DAY) * 1000).toISOString().replace(".000Z", "Z"));
    expect(dto.payments).toHaveLength(1);
    expect(dto.payments[0]!.confirmations).toBe(1);
    expect(outbox(k).map((o) => o.kind)).toContain("pass_activated");
    // idempotent: another tick changes nothing
    await tick(k);
    expect(outbox(k).filter((o) => o.kind === "pass_activated")).toHaveLength(1);
    expect(passByToken(k.ctx, p.token)!.expires_at).toBe(k.clock.now() + 30 * DAY);
  });

  it("handles an underpayment, then the top-up", async () => {
    const k = await world();
    const p = await createPass(k.ctx, { planSlug: "insider" });
    k.watch.receive(1001, Math.floor(ZAT / 2)); k.watch.mine(1);
    await tick(k);
    const half = (await getPassDTO(k.ctx, p.token))!;
    expect(half.status).toBe("partial");
    expect(half.remaining).not.toBeNull();
    expect(Number(half.remaining!.zat)).toBeGreaterThan(ZAT * 0.45);
    expect(Number(half.remaining!.zat)).toBeLessThan(ZAT * 0.55);
    k.watch.receive(1001, Number(half.remaining!.zat)); k.watch.mine(1);
    await tick(k);
    expect((await getPassDTO(k.ctx, p.token))!.status).toBe("active");
  });

  it("accepts 2% short as paid, and keeps an overpayment as credit for more periods", async () => {
    const k = await world();
    const a = await createPass(k.ctx, { planSlug: "insider" });
    k.watch.receive(1001, Math.ceil(ZAT * 0.985)); k.watch.mine(1);
    await tick(k);
    expect((await getPassDTO(k.ctx, a.token))!.status).toBe("active");

    const b = await createPass(k.ctx, { planSlug: "insider" });
    k.watch.receive(1002, ZAT * 2); k.watch.mine(1);
    await tick(k);
    expect(passByToken(k.ctx, b.token)!.expires_at).toBe(k.clock.now() + 60 * DAY);
  });

  it("prepays several periods with one quote", async () => {
    const k = await world();
    const p = await createPass(k.ctx, { planSlug: "insider", periods: 3 });
    const dto = (await getPassDTO(k.ctx, p.token))!;
    expect(dto.quote.periods).toBe(3);
    k.watch.receive(1001, Number(dto.quote.zat)); k.watch.mine(1);
    await tick(k);
    expect(passByToken(k.ctx, p.token)!.expires_at).toBe(k.clock.now() + 90 * DAY);
  });

  it("supports lifetime plans", async () => {
    const k = await world(null);
    const p = await createPass(k.ctx, { planSlug: "insider" });
    k.watch.receive(1001, ZAT); k.watch.mine(1);
    await tick(k);
    const dto = (await getPassDTO(k.ctx, p.token))!;
    expect(dto.status).toBe("active");
    expect(dto.lifetime).toBe(true);
    expect(dto.expiresAt).toBeNull();
    k.clock.advance(400 * DAY);
    runPassLifecycle(k.ctx);
    expect((await getPassDTO(k.ctx, p.token))!.status).toBe("active");
  });

  it("reminds, moves to grace, then removes and forgets the Telegram id", async () => {
    const k = await world();
    const p = await createPass(k.ctx, { planSlug: "insider", tgUserId: "77", tgUserChatId: "77", joinRequest: true });
    k.watch.receive(1001, ZAT); k.watch.mine(1);
    await tick(k);
    const exp = passByToken(k.ctx, p.token)!.expires_at!;
    k.clock.t = exp - 3 * DAY + 10;
    runPassLifecycle(k.ctx); runPassLifecycle(k.ctx);
    expect(outbox(k).filter((o) => o.kind === "pass_reminder")).toHaveLength(1);
    k.clock.t = exp + 10;
    runPassLifecycle(k.ctx);
    expect(passByToken(k.ctx, p.token)!.status).toBe("grace");
    expect(outbox(k).map((o) => o.kind)).toContain("pass_grace");
    k.clock.t = exp + 2 * DAY + 10;
    runPassLifecycle(k.ctx);
    const row = passByToken(k.ctx, p.token)!;
    expect(row.status).toBe("expired");
    expect(row.tg_user_id).toBeNull();
    expect(row.tg_user_chat_id).toBeNull();
    const removed = outbox(k).find((o) => o.kind === "pass_removed")!;
    expect(JSON.parse(removed.payload)).toMatchObject({ chatId: "-1001", tgUserId: "77" });
  });

  it("binds a web-made pass to Telegram and gives a single-use invite once active", async () => {
    const k = await world();
    const p = await createPass(k.ctx, { planSlug: "insider" });
    k.watch.receive(1001, ZAT); k.watch.mine(1);
    await tick(k);
    const r = await bindTelegram(k.ctx, p.token, { userId: "88", chatId: "88" });
    expect(r.status).toBe("active");
    expect(r.inviteLink).toMatch(/^https:\/\/t\.me\//);
    await expect(bindTelegram(k.ctx, p.token, { userId: "99", chatId: "99" })).rejects.toMatchObject({ code: "conflict" });
  });

  it("simulates a payment in DEMO_MODE that confirms over time", async () => {
    const k = await world();
    const p = await createPass(k.ctx, { planSlug: "insider" });
    const { txid } = simulatePassPayment(k.ctx, p.token);
    expect(txid.startsWith("sim-")).toBe(true);
    await settlePasses(k.ctx);
    expect((await getPassDTO(k.ctx, p.token))!.status).toBe("seen");
    k.clock.advance(6);
    bumpSimulatedConfirmations(k.ctx, 5);
    await settlePasses(k.ctx);
    const dto = (await getPassDTO(k.ctx, p.token))!;
    expect(dto.status).toBe("active");
    expect(dto.payments[0]!.simulated).toBe(true);
  });
});

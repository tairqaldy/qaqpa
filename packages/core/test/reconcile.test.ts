// G11b: the ledger's month against what the watch-only wallet received.
import { describe, expect, it } from "vitest";
import { makeTestKit, type TestKit } from "../src/testing.ts";
import { createPass, createPlan, settlePasses } from "../src/passes.ts";
import { bumpSimulatedConfirmations, insertSimulatedReceipt, pollWallet } from "../src/receipts.ts";
import { summary } from "../src/ledger.ts";
import { reconcile } from "../src/reconcile.ts";
import { run } from "../src/db.ts";
import { AppError } from "../src/common.ts";

const DAY = 86400;
const plan = { slug: "insider", title: "Insider", chatId: "-1001", priceTiyn: 200_000, periodSec: 30 * DAY, graceSec: 0, maxPeriods: 1 };

/** A pass paid with `zat`, mined at the kit's clock (19 Dec 2026), polled and settled. Returns its txid. */
async function paidPass(k: TestKit, zat = 700_000): Promise<string> {
  const p = await createPass(k.ctx, { planSlug: "insider" });
  const r = k.watch.receive(p.number, zat, `Pass ${p.number}`, { pool: "ironwood" });
  k.watch.mine(1);
  r.blockTime = k.clock.now();
  await pollWallet(k.ctx, "watch");
  await settlePasses(k.ctx);
  return r.txid;
}

async function world() {
  const k = makeTestKit();
  await createPlan(k.ctx, plan);
  return k;
}

describe("reconcile", () => {
  it("match: the wallet's December equals the ledger's, output by output, and the Esep revenue", async () => {
    const k = await world();
    await paidPass(k, 700_000);
    await paidPass(k, 650_000);
    const r = await reconcile(k.ctx, { month: "2026-12" });
    expect(r).toMatchObject({
      month: "2026-12", from: "2026-12-01", to: "2026-12-31", walletZat: "1350000", ledgerZat: "1350000", diff: "0",
      match: true, missing: [], extra: [], waitingForRate: [], waitingForPoll: [], walletOutputs: 2, ledgerOutputs: 2, reason: null,
    });
    expect(r.ledgerZat).toBe(summary(k.ctx, "2026-12").revenue.zat);
    expect(r.checkedAt).toBe("2026-12-19T10:00:00Z");
    expect((await reconcile(k.ctx, { month: "2026-11" })).match).toBe(true); // an empty month matches
  });

  it("mismatch: a payment the server has not polled is missing; a ledger row the wallet lacks is extra", async () => {
    const k = await world();
    await paidPass(k);
    const late = k.watch.receive(1002, 123_456); k.watch.mine(1); late.blockTime = k.clock.now(); // not polled yet
    run(k.ctx.db, `INSERT INTO receipts(wallet, txid, vout, zat, confirmations, seen_at, mined_at, value_tiyn, applied) VALUES ('watch', 'ghost', 0, 5000, 3, ?, ?, 100, 1)`,
      k.clock.now(), k.clock.now());
    const r = await reconcile(k.ctx, { month: "2026-12" });
    expect(r.match).toBe(false);
    expect(r.missing).toEqual([late.txid]);
    expect(r.extra).toEqual(["ghost"]);
    expect(r.diff).toBe(String(123_456 - 5000));
    expect(r).toMatchObject({ waitingForRate: [], waitingForPoll: [late.txid], reason: null }); // the extra row makes it a mismatch
  });

  it("pending, not a mismatch: a payment stored but not valued yet waits for its rate", async () => {
    const k = await world();
    await paidPass(k);
    const p = await createPass(k.ctx, { planSlug: "insider" });
    const rec = k.watch.receive(p.number, 650_000); k.watch.mine(1); rec.blockTime = k.clock.now();
    await pollWallet(k.ctx, "watch"); // no settle: no tenge value yet
    const r = await reconcile(k.ctx, { month: "2026-12" });
    expect(r).toMatchObject({ match: null, reason: "pending", missing: [rec.txid], waitingForRate: [rec.txid], waitingForPoll: [], walletZat: "1350000", ledgerZat: "700000", extra: [] });
    await settlePasses(k.ctx);
    expect(await reconcile(k.ctx, { month: "2026-12" })).toMatchObject({ match: true, reason: null });
  });

  it("pending: a payment mined in the last blocks and not polled yet; a mismatch once it is older", async () => {
    const k = await world();
    await paidPass(k);
    const late = k.watch.receive(1002, 123_456); k.watch.mine(1); late.blockTime = k.clock.now();
    expect(await reconcile(k.ctx, { month: "2026-12" })).toMatchObject({ match: null, reason: "pending", waitingForPoll: [late.txid], missing: [late.txid] });
    late.confirmations = 11; // the poller should have stored it long ago
    expect(await reconcile(k.ctx, { month: "2026-12" })).toMatchObject({ match: false, reason: null, waitingForPoll: [], missing: [late.txid] });
  });

  it("not pending when an amount differs, even with a new payment on its way", async () => {
    const k = await world();
    const txid = await paidPass(k);
    run(k.ctx.db, "UPDATE receipts SET zat = zat + 1 WHERE txid = ?", txid);
    const late = k.watch.receive(1002, 1_000); k.watch.mine(1); late.blockTime = k.clock.now();
    expect(await reconcile(k.ctx, { month: "2026-12" })).toMatchObject({ match: false, reason: null, waitingForPoll: [late.txid] });
  });

  it("dates wallet outputs by block time in Almaty: 31 Dec 20:00 UTC is January", async () => {
    const k = await world();
    const txid = await paidPass(k);
    k.watch.receipts.find((r) => r.txid === txid)!.blockTime = Date.UTC(2026, 11, 31, 20) / 1000;
    const dec = await reconcile(k.ctx, { month: "2026-12" });
    expect(dec).toMatchObject({ walletZat: "0", extra: [txid], match: false });
    expect((await reconcile(k.ctx, { month: "2027-01" })).missing).toEqual([txid]);
  });

  it("leaves out unconfirmed and historical payments on both sides", async () => {
    const k = await world();
    await paidPass(k);
    k.watch.receive(1050, 999); // mempool
    const old = k.watch.receive(1060, 4_000); k.watch.mine(1); old.blockTime = k.clock.now();
    run(k.ctx.db, "INSERT INTO receipts(wallet, txid, vout, zat, confirmations, seen_at, mined_at, applied, historical) VALUES ('watch', ?, 0, 4000, 1, ?, ?, 1, 1)",
      old.txid, k.clock.now(), k.clock.now());
    expect((await reconcile(k.ctx, { month: "2026-12" })).match).toBe(true);
  });

  it("unknown when zecd does not answer, or when the month holds simulated demo payments", async () => {
    const k = await world();
    await paidPass(k);
    const listing = k.watch.listSinceBlock.bind(k.watch);
    k.watch.listSinceBlock = async () => { throw new Error("zecd watch unreachable"); };
    expect(await reconcile(k.ctx, { month: "2026-12" })).toMatchObject({ match: null, walletZat: null, diff: null, reason: "zecd_unreachable", ledgerZat: "700000" });
    k.watch.listSinceBlock = listing;

    const p = await createPass(k.ctx, { planSlug: "insider" });
    insertSimulatedReceipt(k.ctx, { wallet: "watch", addrIndex: p.number, zat: 600_000 });
    k.clock.advance(30); bumpSimulatedConfirmations(k.ctx); await settlePasses(k.ctx);
    const r = await reconcile(k.ctx, { month: "2026-12" });
    expect(r).toMatchObject({ match: null, reason: "simulated" });
    expect(r.extra).toHaveLength(1);
    expect(r.extra[0]).toMatch(/^sim-/);
  });

  it("takes a range, and refuses bad input", async () => {
    const k = await world();
    await paidPass(k);
    expect(await reconcile(k.ctx, { from: "2026-10-01", to: "2026-12-31" })).toMatchObject({ month: null, match: true, walletZat: "700000" });
    await expect(reconcile(k.ctx, { month: "2026-13" })).rejects.toThrow(/YYYY-MM/);
    await expect(reconcile(k.ctx, { from: "2026-12-31", to: "2026-12-01" })).rejects.toThrow(/from/);
    for (const q of [{ month: "2026-13" }, { from: "2026-12-01", to: "2026-12-32" }, { from: "2026-02-30", to: "2026-03-01" }, { from: "x", to: "2026-01-01" }]) {
      const e = await reconcile(k.ctx, q).catch((x: unknown) => x);
      expect(e).toBeInstanceOf(AppError); // HTTP 400, not a 500
      expect((e as AppError).status).toBe(400);
    }
  });
});

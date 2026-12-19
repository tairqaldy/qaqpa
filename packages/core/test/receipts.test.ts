import { describe, expect, it } from "vitest";
import { makeTestKit, type TestKit } from "../src/testing.ts";
import { pollWallet } from "../src/receipts.ts";
import { all, one, run } from "../src/db.ts";
import type { ZecdReceive } from "../src/ports.ts";

const T0 = 1797674400;

/**
 * Escrow wallet where every receipt is past listsinceblock's window (only `listed` comes back from it),
 * so counts above 3 come from gettransaction alone: `confs` per txid, missing = null (zecd does not know it).
 */
function world() {
  const k = makeTestKit({ ESCROW_SPEND_CONFS: 10 });
  const confs = new Map<string, number | null>();
  const asked: string[] = [];
  const warns: string[] = [];
  let listed: ZecdReceive[] = [];
  k.escrow.listSinceBlock = async () => ({ receipts: listed.map((r) => ({ ...r })), lastblock: "x" });
  k.escrow.txConfirmations = async (txid) => { asked.push(txid); return confs.get(txid) ?? null; };
  k.ctx.log = { info() {}, warn(msg) { warns.push(msg); }, error() {} };
  return { k, confs, asked, warns, list: (r: ZecdReceive[]) => { listed = r; } };
}

let nextIndex = 5000;
function seedDeal(k: TestKit, o: { status?: string; funded?: number } = {}): number {
  const i = nextIndex++;
  return run(k.ctx.db,
    `INSERT INTO deals(seller_token, buyer_token, kind, terms_json, price_zat, fee_zat, created_by, addr_index, address, status, funded_zat, created_at, updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    `st${i}`, `bt${i}`, "service", "{}", 1_000_000, 10_000, "seller", i, `utest1deal${i}`, o.status ?? "in_progress", o.funded ?? 1_000_000, T0, T0).lastId;
}
function seedReceipt(k: TestKit, dealId: number | null, txid: string, o: { confs?: number; seenAt?: number } = {}): void {
  run(k.ctx.db,
    "INSERT INTO receipts(wallet, txid, vout, deal_id, zat, confirmations, seen_at, mined_at, applied) VALUES ('escrow', ?, 0, ?, 1000000, ?, ?, ?, 1)",
    txid, dealId, o.confs ?? 3, o.seenAt ?? T0, o.seenAt ?? T0);
}
const confsOf = (k: TestKit, txid: string) => one<{ c: number }>(k.ctx.db, "SELECT confirmations AS c FROM receipts WHERE txid = ?", txid)!.c;

/** 25 rows whose gettransaction count never rises (0, -1, unknown), on five funded deals. */
function seedStuck(w: ReturnType<typeof world>, seenAt: (i: number) => number): string[] {
  const deals = Array.from({ length: 5 }, () => seedDeal(w.k));
  return Array.from({ length: 25 }, (_, i) => {
    const txid = `stuck-${i}`;
    seedReceipt(w.k, deals[i % 5]!, txid, { seenAt: seenAt(i) });
    if (i % 3 !== 2) w.confs.set(txid, i % 3 === 0 ? 0 : -1); // every third one: unknown to zecd
    return txid;
  });
}

describe("refreshDeepConfirmations", () => {
  it("25 stuck rows newer than a deposit (a dust burst): the deposit still reaches 10", async () => {
    const w = world();
    const deal = seedDeal(w.k);
    seedReceipt(w.k, deal, "deposit", { seenAt: T0 });
    const stuck = seedStuck(w, (i) => T0 + 60 + i);
    for (let c = 4; c <= 10; c++) {
      w.confs.set("deposit", c);
      await pollWallet(w.k.ctx, "escrow");
    }
    expect(confsOf(w.k, "deposit")).toBe(10);
    // Each stuck row was asked once, logged once and marked; none of them moved.
    for (const txid of stuck) expect(w.asked.filter((t) => t === txid)).toHaveLength(1);
    expect(w.warns).toHaveLength(25);
    expect(all(w.k.ctx.db, "SELECT 1 FROM events WHERE type = 'receipt.stuck'")).toHaveLength(25);
    expect(stuck.every((t) => confsOf(w.k, t) === 3)).toBe(true);
  });

  it("25 stuck rows older than a deposit: they are marked and drop out, so the deposit gets its turn", async () => {
    const w = world();
    const stuck = seedStuck(w, (i) => T0 - 3600 + i);
    const deal = seedDeal(w.k);
    seedReceipt(w.k, deal, "deposit", { seenAt: T0 });
    w.confs.set("deposit", 10);
    await pollWallet(w.k.ctx, "escrow");
    expect(confsOf(w.k, "deposit")).toBe(3); // the first poll was the 20 oldest stuck rows
    await pollWallet(w.k.ctx, "escrow");
    expect(confsOf(w.k, "deposit")).toBe(10);
    await pollWallet(w.k.ctx, "escrow");
    for (const txid of stuck) expect(w.asked.filter((t) => t === txid)).toHaveLength(1);
    expect(w.asked.filter((t) => t === "deposit")).toHaveLength(1); // at 10 it is no longer asked
    expect(w.warns).toHaveLength(25);
  });

  it("asks only about receipts of funded deals whose payout has not left", async () => {
    const w = world();
    const want = seedDeal(w.k, { status: "releasing" });
    run(w.k.ctx.db, "INSERT INTO deal_payouts(deal_id, kind, to_ua, zat, memo, status, created_at) VALUES (?, 'release', 'utest1p', 1, 'Kepil', 'pending', ?)", want, T0);
    seedReceipt(w.k, want, "pending-payout");
    const sent = seedDeal(w.k, { status: "releasing" });
    run(w.k.ctx.db, "INSERT INTO deal_payouts(deal_id, kind, to_ua, zat, memo, status, created_at) VALUES (?, 'release', 'utest1p', 1, 'Kepil', 'sent', ?)", sent, T0);
    seedReceipt(w.k, sent, "sent-payout");
    seedReceipt(w.k, seedDeal(w.k, { status: "released" }), "released");
    seedReceipt(w.k, seedDeal(w.k, { status: "awaiting_payment", funded: 0 }), "partial");
    seedReceipt(w.k, null, "no-deal");
    for (const t of ["pending-payout", "sent-payout", "released", "partial", "no-deal"]) w.confs.set(t, 5);
    await pollWallet(w.k.ctx, "escrow");
    expect(w.asked).toEqual(["pending-payout"]);
    expect(confsOf(w.k, "pending-payout")).toBe(5);
  });

  it("one answer of 0 does not freeze a deposit: after an hour it is asked again, reaches 7, then 10", async () => {
    const w = world();
    const deal = seedDeal(w.k);
    seedReceipt(w.k, deal, "deposit", { confs: 4 });
    w.confs.set("deposit", 0); // a wallet rescan or a deep reorg, once
    await pollWallet(w.k.ctx, "escrow");
    w.confs.set("deposit", 7);
    await pollWallet(w.k.ctx, "escrow");
    w.k.clock.advance(3599);
    await pollWallet(w.k.ctx, "escrow");
    expect(w.asked).toHaveLength(1); // marked: not asked again inside the hour
    expect(confsOf(w.k, "deposit")).toBe(4);
    w.k.clock.advance(1);
    await pollWallet(w.k.ctx, "escrow");
    expect(confsOf(w.k, "deposit")).toBe(7);
    w.confs.set("deposit", 10);
    await pollWallet(w.k.ctx, "escrow"); // the mark is gone, so no hour's wait this time
    expect(confsOf(w.k, "deposit")).toBe(10);
    expect(w.warns).toHaveLength(1);
    expect(all(w.k.ctx.db, "SELECT 1 FROM kv WHERE key LIKE 'deepconf:stuck:%'")).toHaveLength(0);
  });

  it("a row still stuck after an hour is not logged again and waits another hour", async () => {
    const w = world();
    seedReceipt(w.k, seedDeal(w.k), "dropped", { confs: 4 });
    w.confs.set("dropped", -1);
    await pollWallet(w.k.ctx, "escrow");
    w.k.clock.advance(3600);
    await pollWallet(w.k.ctx, "escrow");
    w.k.clock.advance(1800);
    await pollWallet(w.k.ctx, "escrow");
    expect(w.asked).toEqual(["dropped", "dropped"]);
    expect(w.warns).toHaveLength(1);
    expect(all(w.k.ctx.db, "SELECT 1 FROM events WHERE type = 'receipt.stuck'")).toHaveLength(1);
  });

  it("at most two stuck rows are asked again per poll, on top of the 20 fresh ones", async () => {
    const w = world();
    const stuck = seedStuck(w, (i) => T0 - 3600 + i).slice(0, 20); // the 20 the first poll marks
    await pollWallet(w.k.ctx, "escrow");
    w.asked.length = 0;
    const fresh = Array.from({ length: 20 }, (_, i) => {
      seedReceipt(w.k, seedDeal(w.k), `fresh-${i}`, { seenAt: T0 - 7200 + i });
      return `fresh-${i}`;
    });
    w.k.clock.advance(3600);
    await pollWallet(w.k.ctx, "escrow");
    expect(w.asked.slice(0, 20)).toEqual(fresh);
    expect(w.asked.slice(20)).toEqual(stuck.slice(0, 2));
  });

  it("a mark written by the earlier build (no time in it) is due at once", async () => {
    const w = world();
    seedReceipt(w.k, seedDeal(w.k), "old-mark", { confs: 4 });
    run(w.k.ctx.db, "INSERT INTO kv(key, value) VALUES ('deepconf:stuck:escrow:old-mark:0', 'null')");
    w.confs.set("old-mark", 6);
    await pollWallet(w.k.ctx, "escrow");
    expect(confsOf(w.k, "old-mark")).toBe(6);
  });

  it("a stuck row is refreshed again once listsinceblock reports a new count (mined again)", async () => {
    const w = world();
    const deal = seedDeal(w.k);
    seedReceipt(w.k, deal, "reorged", { confs: 3 });
    w.confs.set("reorged", 0);
    await pollWallet(w.k.ctx, "escrow");
    await pollWallet(w.k.ctx, "escrow");
    expect(w.asked).toEqual(["reorged"]);
    // Back in a block: listsinceblock reports it at 1, then it ages past the window and gettransaction takes over.
    w.list([{ txid: "reorged", vout: 0, zat: 1_000_000, confirmations: 1, addrIndex: null, memo: null, blockHeight: 100 }]);
    await pollWallet(w.k.ctx, "escrow");
    expect(confsOf(w.k, "reorged")).toBe(1);
    w.list([]);
    w.confs.set("reorged", 4);
    await pollWallet(w.k.ctx, "escrow");
    expect(confsOf(w.k, "reorged")).toBe(4);
  });
});

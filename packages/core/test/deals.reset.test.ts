// A database reset while the wallets are kept (for example a clean database before recording the demo):
// payout memos, the memo lookup, address indexes and the startup warning.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { makeTestKit, type TestKit } from "../src/testing.ts";
import { acceptDeal, claimInvite, confirmReceived, createDeal, dealById, markDelivered, reportForeignPayouts, runPayouts, settleDeals, dealDeadlines } from "../src/deals.ts";
import { createPass, createPlan, passById, settlePasses } from "../src/passes.ts";
import { pollWallet } from "../src/receipts.ts";
import { installTag, kvGet, one, openDb, run } from "../src/db.ts";
import { createZecdClient } from "../src/zecd.ts";
import type { MemZecd } from "../src/mem-zecd.ts";
import { FakeZecdServer, rpcError } from "./fake-zecd-server.ts";

const PRICE = 2_000_000;
const TAGGED = /^Kepil 1 release #[0-9a-f]{6}$/;
type Payout = { memo: string; status: string; txid: string | null; error: string | null; zat: number; to_ua: string };
const payout = (k: TestKit, id: number) => one<Payout>(k.ctx.db, "SELECT * FROM deal_payouts WHERE deal_id = ?", id);
async function tick(k: TestKit) { await pollWallet(k.ctx, "escrow"); await settleDeals(k.ctx); dealDeadlines(k.ctx); await runPayouts(k.ctx); }

/** A second database on the first one's wallets. */
function sharedWallets(a: TestKit): TestKit {
  const b = makeTestKit();
  b.ctx.escrow = a.escrow; b.escrow = a.escrow;
  b.ctx.watch = a.watch; b.watch = a.watch;
  return b;
}

/** A service deal up to "verified" (the payout row is made by the next runPayouts). */
async function verifiedDeal(k: TestKit) {
  const seller = await k.watch.addressAt(9001), buyer = await k.watch.addressAt(9002); // the same people in every database
  const d = await createDeal(k.ctx, { role: "seller", tgUserId: "111", address: seller,
    terms: { kind: "service", assetRef: null, what: "Logo", priceZat: PRICE, deliverBy: k.clock.now() + 24 * 3600, acceptance: "buyer_confirms", lang: "en" } });
  claimInvite(k.ctx, d.inviteCode, "222");
  await acceptDeal(k.ctx, d.buyerToken, { address: buyer, tgUserId: "222" });
  k.escrow.receive(dealById(k.ctx, d.dealId)!.addr_index, PRICE); k.escrow.mine(1);
  await pollWallet(k.ctx, "escrow"); await settleDeals(k.ctx);
  markDelivered(k.ctx, d.sellerToken); confirmReceived(k.ctx, d.buyerToken);
  expect(dealById(k.ctx, d.dealId)!.status).toBe("verified");
  return { ...d, seller };
}

async function releasedDeal(k: TestKit) {
  const d = await verifiedDeal(k);
  for (let i = 0; i < 3; i++) { k.escrow.mine(1); await tick(k); }
  expect(dealById(k.ctx, d.dealId)!.status).toBe("released");
  return d;
}

/** A tx already in the wallet that carries `memo`. */
function walletHolds(w: MemZecd, memo: string, address: string, zat: number): string {
  const txid = `sim-other-${w.sent.length}`;
  w.sent.push({ opid: `opid-other-${w.sent.length}`, txid, outputs: [{ address, zat, memo }], height: w.height + 1 }); // not mined yet, like sendMany
  return txid;
}

describe("payout memos are unique per install", () => {
  it("two databases on one wallet: the second deal 1 gets its own z_sendmany and its own txid", async () => {
    const a = makeTestKit();
    const d1 = await releasedDeal(a);
    const b = sharedWallets(a);
    const d2 = await releasedDeal(b);
    expect([d1.dealId, d2.dealId]).toEqual([1, 1]);
    expect(a.escrow.sent).toHaveLength(2);
    const [pa, pb] = [payout(a, 1)!, payout(b, 1)!];
    expect(pa.memo).toMatch(TAGGED);
    expect(pb.memo).toMatch(TAGGED);
    expect(pa.memo).not.toBe(pb.memo);
    expect(pa.memo.endsWith(installTag(a.ctx.db))).toBe(true);
    expect(pb).toMatchObject({ status: "confirmed", txid: a.escrow.sent[1]!.txid });
    expect(pb.txid).not.toBe(pa.txid);
    expect(a.escrow.sent[1]!.outputs).toEqual([{ address: d2.seller, zat: pb.zat, memo: pb.memo }]);
  });

  it("the install tag is made once and kept; a surplus goes out with the same tag", async () => {
    const k = makeTestKit();
    const tag = installTag(k.ctx.db);
    expect(tag).toMatch(/^[0-9a-f]{6}$/);
    expect(installTag(k.ctx.db)).toBe(tag);
    expect(kvGet(k.ctx.db, "install_tag")).toBe(tag);
    const d = await verifiedDeal(k);
    k.escrow.receive(dealById(k.ctx, d.dealId)!.addr_index, 500_000); k.escrow.mine(1); // overpaid before the release row
    await pollWallet(k.ctx, "escrow"); await settleDeals(k.ctx);
    await runPayouts(k.ctx);
    expect(k.escrow.sent[0]!.outputs.map((o) => o.memo)).toEqual([`Kepil ${d.dealId} release #${tag}`, `Kepil ${d.dealId} surplus #${tag}`]);
    expect(k.escrow.sent[0]!.outputs.every((o) => /^[\x20-\x7e]+$/.test(o.memo))).toBe(true); // ASCII only
  });

  it("an older row keeps its stored untagged memo", async () => {
    const k = makeTestKit();
    const d = await verifiedDeal(k);
    await runPayouts(k.ctx);
    // a row made before tags existed, left pending: it goes out with its own memo
    run(k.ctx.db, "UPDATE deal_payouts SET memo = ?, status = 'pending', opid = NULL, txid = NULL WHERE deal_id = ?", `Kepil ${d.dealId} release`, d.dealId);
    k.escrow.sent.length = 0;
    await runPayouts(k.ctx);
    expect(k.escrow.sent[0]!.outputs[0]!.memo).toBe(`Kepil ${d.dealId} release`);
  });
});

describe("a tx found by memo must pay this row", () => {
  it("wrong amount or wrong address: not marked sent, not sent, failed for the operator", async () => {
    for (const wrong of ["amount", "address"] as const) {
      const k = makeTestKit();
      const d = await verifiedDeal(k);
      const deal = dealById(k.ctx, d.dealId)!;
      const memo = `Kepil ${d.dealId} release #${installTag(k.ctx.db)}`;
      const other = walletHolds(k.escrow, memo, wrong === "address" ? await k.watch.addressAt(9999) : d.seller, wrong === "amount" ? 1 : deal.price_zat - deal.fee_zat);
      await runPayouts(k.ctx); await runPayouts(k.ctx);
      expect(payout(k, d.dealId)).toMatchObject({ status: "failed", txid: null, error: expect.stringContaining(`memo clash: wallet tx ${other}`) });
      expect(k.escrow.sent).toHaveLength(1); // only the other tx: nothing was sent
      expect(dealById(k.ctx, d.dealId)!.status).toBe("releasing"); // nobody is told "released"
      const types = (one<{ t: string }>(k.ctx.db, "SELECT group_concat(type) AS t FROM events WHERE deal_id = ?", d.dealId)!.t).split(",");
      expect(types).toContain("payout_failed");
      expect(types).not.toContain("release_sent");
    }
  });

  it("the right address and amount is adopted without a second send (crash recovery)", async () => {
    const k = makeTestKit();
    const d = await verifiedDeal(k);
    const deal = dealById(k.ctx, d.dealId)!;
    const mine = walletHolds(k.escrow, `Kepil ${d.dealId} release #${installTag(k.ctx.db)}`, d.seller, deal.price_zat - deal.fee_zat);
    await runPayouts(k.ctx);
    expect(payout(k, d.dealId)).toMatchObject({ status: "sent", txid: mine });
    expect(k.escrow.sent).toHaveLength(1);
  });

  it("a payout to a multi-receiver UA is recognised by the single receiver zecd lists", async () => {
    const k = makeTestKit();
    const d = await verifiedDeal(k);
    const deal = dealById(k.ctx, d.dealId)!;
    const orchardOnly = await k.watch.addressAt(7777); // stands for the seller UA's Orchard receiver, encoded alone
    const asked: string[] = [];
    k.escrow.receiversOf = async (a) => { asked.push(a); return a === d.seller ? [a, orchardOnly] : [a]; };
    const mine = walletHolds(k.escrow, `Kepil ${d.dealId} release #${installTag(k.ctx.db)}`, orchardOnly, deal.price_zat - deal.fee_zat);
    await runPayouts(k.ctx);
    expect(payout(k, d.dealId)).toMatchObject({ status: "sent", txid: mine });
    expect(asked).toEqual([d.seller]);
    expect(k.escrow.sent).toHaveLength(1);
  });

  it("the right note is picked when another tx carries the same memo; a wallet that lists no detail falls back to the memo", async () => {
    const k = makeTestKit();
    const d = await verifiedDeal(k);
    const deal = dealById(k.ctx, d.dealId)!;
    const memo = `Kepil ${d.dealId} release #${installTag(k.ctx.db)}`;
    walletHolds(k.escrow, memo, d.seller, 1);
    const mine = walletHolds(k.escrow, memo, d.seller, deal.price_zat - deal.fee_zat);
    await runPayouts(k.ctx);
    expect(payout(k, d.dealId)).toMatchObject({ status: "sent", txid: mine });

    const k2 = makeTestKit();
    const d2 = await verifiedDeal(k2);
    const m2 = `Kepil ${d2.dealId} release #${installTag(k2.ctx.db)}`;
    const t2 = walletHolds(k2.escrow, m2, d2.seller, 1);
    k2.escrow.sentNotes = async () => [{ txid: t2, memo: m2, address: null, zat: null }];
    await runPayouts(k2.ctx);
    expect(payout(k2, d2.dealId)).toMatchObject({ status: "sent", txid: t2 });
  });
});

describe("a fresh database does not reuse address indexes", () => {
  it("escrow: the old deposit at 1001 stays ownerless, the new deal starts above it", async () => {
    const a = makeTestKit();
    await releasedDeal(a); // deal at 1001, paid
    const b = sharedWallets(a);
    expect(kvGet(b.ctx.db, "cursor:escrow")).toBeNull();
    const d = await createDeal(b.ctx, { role: "buyer", tgUserId: "222",
      terms: { kind: "service", assetRef: null, what: "x", priceZat: PRICE, deliverBy: b.clock.now() + 24 * 3600, acceptance: "buyer_confirms", lang: "en" } });
    expect(kvGet(b.ctx.db, "cursor:escrow")).not.toBeNull(); // the full-history poll ran before the index was picked
    expect(dealById(b.ctx, d.dealId)!.addr_index).toBe(2002); // 1000 above the old paid index: room for its unpaid ones
    await tick(b);
    expect(one<{ deal_id: number | null }>(b.ctx.db, "SELECT deal_id FROM receipts WHERE wallet = 'escrow' AND addr_index = 1001")).toEqual({ deal_id: null });
    expect(dealById(b.ctx, d.dealId)!.funded_zat).toBe(0);
  });

  it("watch: the old payment to pass 1001 is not credited to the new database's first pass", async () => {
    const plan = { slug: "insider", title: "Insider", chatId: "-1001", priceTiyn: 200_000, periodSec: 30 * 86400, graceSec: 0, maxPeriods: 1 };
    const a = makeTestKit();
    await createPlan(a.ctx, plan);
    const old = await createPass(a.ctx, { planSlug: "insider" });
    expect(old.number).toBe(1001);
    a.watch.receive(1001, 700_000); a.watch.receive(50_000_000, 1_000); a.watch.mine(1); // and a payment to someone's far diversified address
    const b = sharedWallets(a);
    await createPlan(b.ctx, plan);
    const p = await createPass(b.ctx, { planSlug: "insider" });
    expect(p.number).toBe(2002); // a gap above the paid index, and not pushed to 50 000 001 by the far one
    await pollWallet(b.ctx, "watch"); await settlePasses(b.ctx);
    expect(passById(b.ctx, p.passId)!.status).toBe("awaiting");
    expect(one<{ pass_id: number | null }>(b.ctx.db, "SELECT pass_id FROM receipts WHERE wallet = 'watch' AND addr_index = 1001")).toEqual({ pass_id: null });
    expect((await createPass(b.ctx, { planSlug: "insider" })).number).toBe(2003); // the gap is left once
    const own = makeTestKit(); // a database that only ever saw its own payments gets no gap
    await createPlan(own.ctx, plan);
    await createPass(own.ctx, { planSlug: "insider" });
    own.watch.receive(1001, 700_000); own.watch.mine(1); await pollWallet(own.ctx, "watch");
    expect((await createPass(own.ctx, { planSlug: "insider" })).number).toBe(1002);
  });

  const insider = { slug: "insider", title: "Insider", chatId: "-1001", priceTiyn: 200_000, periodSec: 30 * 86400, graceSec: 0, maxPeriods: 1 };

  it("watch: the old passes were handed out but none was paid; any other history lifts the floor, kept across a restart", async () => {
    const a = makeTestKit();
    await createPlan(a.ctx, insider);
    expect((await createPass(a.ctx, { planSlug: "insider" })).number).toBe(1001);
    expect((await createPass(a.ctx, { planSlug: "insider" })).number).toBe(1002); // both unpaid: no trace in the wallet
    a.watch.receive(1, 5_000); a.watch.mine(1); // a test payment to index 1: the only trace the wallet keeps
    const b = sharedWallets(a);
    const dir = mkdtempSync(join(tmpdir(), "qaqpa-reset-"));
    try {
      const file = join(dir, "b.db");
      b.ctx.db = openDb(file);
      await createPlan(b.ctx, insider);
      const p = await createPass(b.ctx, { planSlug: "insider" });
      expect(p.number).toBe(2001); // max(no paid index, offset 1000) + 1000, then the next one
      expect(kvGet(b.ctx.db, "addr_floor:watch")).toBe("2000");
      a.watch.receive(1001, 700_000); a.watch.mine(1); // someone pays the old pass 1001 link today
      await pollWallet(b.ctx, "watch"); await settlePasses(b.ctx);
      expect(passById(b.ctx, p.passId)!.status).toBe("awaiting"); // no pass of b sits at 1001
      expect(one<{ pass_id: number | null }>(b.ctx.db, "SELECT pass_id FROM receipts WHERE addr_index = 1001")).toEqual({ pass_id: null });
      b.ctx.db.close();
      b.ctx.db = openDb(file); // restart
      expect(kvGet(b.ctx.db, "addr_floor:watch")).toBe("2000");
      expect((await createPass(b.ctx, { planSlug: "insider" })).number).toBe(2002);
      b.ctx.db.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("escrow: a wallet whose only history is a sent note counts as used", async () => {
    const a = makeTestKit();
    const old = await createDeal(a.ctx, { role: "buyer", tgUserId: "222",
      terms: { kind: "service", assetRef: null, what: "x", priceZat: PRICE, deliverBy: a.clock.now() + 24 * 3600, acceptance: "buyer_confirms", lang: "en" } });
    expect(dealById(a.ctx, old.dealId)!.addr_index).toBe(1001); // never paid
    walletHolds(a.escrow, "Kepil smoke 2026-12-19T10:00", await a.watch.addressAt(9003), 1_000);
    const b = sharedWallets(a);
    const d = await createDeal(b.ctx, { role: "buyer", tgUserId: "222",
      terms: { kind: "service", assetRef: null, what: "x", priceZat: PRICE, deliverBy: b.clock.now() + 24 * 3600, acceptance: "buyer_confirms", lang: "en" } });
    expect(dealById(b.ctx, d.dealId)!.addr_index).toBe(2001);
    expect(kvGet(b.ctx.db, "addr_floor:escrow")).toBe("2000");
  });

  it("a fresh wallet with no history keeps 1001 and stores no floor; sent notes that cannot be listed count as history", async () => {
    const k = makeTestKit();
    await createPlan(k.ctx, insider);
    expect((await createPass(k.ctx, { planSlug: "insider" })).number).toBe(1001);
    expect(kvGet(k.ctx.db, "addr_floor:watch")).toBeNull();

    const e = makeTestKit();
    const warns: string[] = [];
    e.ctx.log = { info() {}, error() {}, warn: (msg) => { warns.push(msg); } };
    e.watch.sentNotes = async () => { throw new Error("zecd listsinceblock timeout"); };
    await createPlan(e.ctx, insider);
    expect((await createPass(e.ctx, { planSlug: "insider" })).number).toBe(2001);
    expect(warns).toEqual([expect.stringContaining("could not list sent notes")]);
  });

  it("a database with its own passes gets no floor when its cursor is cleared by hand", async () => {
    const k = makeTestKit();
    await createPlan(k.ctx, insider);
    expect((await createPass(k.ctx, { planSlug: "insider" })).number).toBe(1001);
    k.watch.receive(1001, 700_000); k.watch.mine(1);
    run(k.ctx.db, "DELETE FROM kv WHERE key = 'cursor:watch'");
    await pollWallet(k.ctx, "watch"); // a full-history poll on a wallet with history, but the passes are this database's
    expect(kvGet(k.ctx.db, "addr_floor:watch")).toBeNull();
    expect(one<{ pass_id: number; historical: number }>(k.ctx.db, "SELECT pass_id, historical FROM receipts WHERE addr_index = 1001"))
      .toEqual({ pass_id: 1, historical: 0 });
    expect((await createPass(k.ctx, { planSlug: "insider" })).number).toBe(1002);
  });

  it("a second reset after a database nobody paid gets the same floor, unless the operator raises ADDRESS_INDEX_OFFSET (deploy.md)", async () => {
    const a = makeTestKit();
    await createPlan(a.ctx, insider);
    await createPass(a.ctx, { planSlug: "insider" }); // 1001
    a.watch.receive(1001, 700_000); a.watch.mine(1);
    const b = sharedWallets(a);
    await createPlan(b.ctx, insider);
    expect((await createPass(b.ctx, { planSlug: "insider" })).number).toBe(2002); // handed out, never paid: no trace
    const c = sharedWallets(a);
    await createPlan(c.ctx, insider);
    expect((await createPass(c.ctx, { planSlug: "insider" })).number).toBe(2002); // the known limit: b's index again
    const raised = makeTestKit({ ADDRESS_INDEX_OFFSET: 3000 }); // above b's last pass number
    raised.ctx.watch = a.watch; raised.watch = a.watch;
    await createPlan(raised.ctx, insider);
    expect((await createPass(raised.ctx, { planSlug: "insider" })).number).toBe(4001); // the wallet has history: offset + 1000
  });
});

describe("startup check", () => {
  it("one warning naming the deals whose payouts another database made; quiet for our own", async () => {
    const a = makeTestKit();
    await releasedDeal(a);
    const b = sharedWallets(a);
    const warns: { msg: string; data?: Record<string, unknown> }[] = [];
    for (const k of [a, b]) k.ctx.log = { info() {}, error() {}, warn: (msg, data) => { warns.push({ msg, data }); } };
    walletHolds(a.escrow, "Kepil smoke 2026-12-19T10:00", await a.watch.addressAt(9003), 1_000); // not a payout memo
    expect(await reportForeignPayouts(a.ctx)).toEqual([]);
    expect(warns).toHaveLength(0);
    expect(await reportForeignPayouts(b.ctx)).toEqual([1]);
    expect(warns).toHaveLength(1);
    expect(warns[0]!.msg).toContain("database was reset");
    expect(warns[0]!.data).toMatchObject({ dealIds: [1], tag: installTag(b.ctx.db) });

    // b holding a deal 1 of its own (a restored backup) does not make a's payout b's: only a row with that memo does
    await verifiedDeal(b);
    expect(await reportForeignPayouts(b.ctx)).toEqual([1]);

    // an older, untagged payout, like the live database's deal 1: ours only if one of our rows holds that memo
    const c = makeTestKit();
    await releasedDeal(c);
    c.escrow.sent[0]!.outputs[0]!.memo = "Kepil 1 release"; // sent before tags existed
    expect(await reportForeignPayouts(c.ctx)).toEqual([1]);
    run(c.ctx.db, "UPDATE deal_payouts SET memo = 'Kepil 1 release' WHERE deal_id = 1");
    expect(await reportForeignPayouts(c.ctx)).toEqual([]);
    walletHolds(c.escrow, "Kepil 1 surplus", await c.watch.addressAt(9002), 1_000); // its surplus note belongs to the same row
    expect(await reportForeignPayouts(c.ctx)).toEqual([]);

    const off = makeTestKit(); off.ctx.escrow = null;
    expect(await reportForeignPayouts(off.ctx)).toEqual([]);
  });
});

describe("zecd client: sentNotes", () => {
  const srv = new FakeZecdServer();
  beforeAll(async () => { await srv.start(); });
  afterAll(async () => { await srv.stop(); });

  it("lists send entries over the whole history with memo, address and amount; null where zecd leaves them out", async () => {
    srv.on("listsinceblock", () => ({ lastblock: "x", transactions: [
      { category: "send", txid: "a", memoStr: "Kepil 7 release #a1b2c3", address: "utest1seller", amount: -0.0198, vout: 0 },
      { category: "receive", txid: "b", memoStr: "Kepil 7", amount: 0.02, diversifier_index: 1001 },
      { category: "send", txid: "c" },
    ] }));
    const c = createZecdClient({ url: srv.url, user: "u", password: "p", account: 0, network: "testnet" });
    expect(await c.sentNotes()).toEqual([
      { txid: "a", memo: "Kepil 7 release #a1b2c3", address: "utest1seller", zat: 1_980_000 },
      { txid: "c", memo: null, address: null, zat: null },
    ]);
    expect(srv.calls.at(-1)!.params).toEqual(["", 1]);
  });

  it("receiversOf: a UA and each receiver zecd splits out; a bare address, or one zecd refuses, is only itself", async () => {
    const c = createZecdClient({ url: srv.url, user: "u", password: "p", account: 0, network: "testnet" });
    srv.on("z_listunifiedreceivers", () => ({ orchard: "utest1orchardonly", sapling: "ztestsapling1abc", p2pkh: "tm9abc" }));
    expect(await c.receiversOf("utest1full")).toEqual(["utest1full", "utest1orchardonly", "ztestsapling1abc", "tm9abc"]);
    expect(srv.calls.at(-1)).toMatchObject({ method: "z_listunifiedreceivers", params: ["utest1full"] });
    const n = srv.calls.length;
    expect(await c.receiversOf("ztestsapling1abc")).toEqual(["ztestsapling1abc"]);
    expect(srv.calls).toHaveLength(n); // no call for a bare address
    srv.on("z_listunifiedreceivers", () => { throw rpcError(-5, "Invalid address"); });
    expect(await c.receiversOf("utest1full")).toEqual(["utest1full"]);
  });
});

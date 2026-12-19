// A database reset while the watch wallet is kept: the first, full-history poll brings back every old payment.
// Those are kept as historical (never valued at today's rate, never income here); receipts are dated by block time.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DatabaseSync } from "node:sqlite";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { makeTestKit, type TestKit } from "../src/testing.ts";
import { createPass, createPlan, settlePasses } from "../src/passes.ts";
import { pollWallet } from "../src/receipts.ts";
import { ledgerCsv, ledgerRows, summary } from "../src/ledger.ts";
import { buildEsepPayload } from "../src/esep.ts";
import { all, kvGet, one, openDb, run } from "../src/db.ts";
import { createZecdClient } from "../src/zecd.ts";
import { FakeZecdServer } from "./fake-zecd-server.ts";

const DAY = 86400;
const insider = { slug: "insider", title: "Insider", chatId: "-1001", priceTiyn: 200_000, periodSec: 30 * DAY, graceSec: 0, maxPeriods: 1 };
type Row = { historical: number; applied: number; value_tiyn: number | null; mined_at: number | null; pass_id: number | null };
const row = (k: TestKit, idx: number) =>
  one<Row>(k.ctx.db, "SELECT historical, applied, value_tiyn, mined_at, pass_id FROM receipts WHERE wallet = 'watch' AND addr_index = ?", idx);

/** A second database on the first one's wallets, counting the rate lookups it makes. */
function sharedWallets(a: TestKit): { b: TestKit; rateDays: string[] } {
  const b = makeTestKit();
  b.ctx.watch = a.watch; b.watch = a.watch;
  b.ctx.escrow = a.escrow; b.escrow = a.escrow;
  const rateDays: string[] = [];
  const r = b.rates, zecUsdOn = r.zecUsdOn.bind(r);
  r.zecUsdOn = async (date) => { rateDays.push(date); return zecUsdOn(date); };
  return { b, rateDays };
}

describe("the first full-history poll after a reset", () => {
  it("an old pass payment stays historical: not valued at today's rate, out of the ledger, summary, CSV and Esep, dated by block time", async () => {
    const a = makeTestKit();
    await createPlan(a.ctx, insider);
    await createPass(a.ctx, { planSlug: "insider" }); // 1001
    const paid = a.watch.receive(1001, 700_000); a.watch.mine(1);
    const blockTime = a.clock.now() - 40 * DAY; // early November
    paid.blockTime = blockTime;
    await pollWallet(a.ctx, "watch"); await settlePasses(a.ctx);
    expect(ledgerRows(a.ctx, "2026-11-01", "2026-11-30")).toMatchObject([{ source: "pass", passNumber: 1001 }]); // the old books hold it

    const { b, rateDays } = sharedWallets(a);
    await pollWallet(b.ctx, "watch"); await settlePasses(b.ctx);
    expect(row(b, 1001)).toEqual({ historical: 1, applied: 1, value_tiyn: null, mined_at: blockTime, pass_id: null });
    expect(rateDays).toEqual([]);
    expect(ledgerRows(b.ctx, "2026-01-01", "2026-12-31")).toEqual([]);
    expect(summary(b.ctx, "2026-12").revenue.zat).toBe("0");
    expect(summary(b.ctx, "2026-11").revenue.zat).toBe("0");
    expect(ledgerCsv(b.ctx, "2026-01-01", "2026-12-31").split("\r\n").filter(Boolean)).toHaveLength(1); // header only
    const esep = buildEsepPayload(b.ctx, { from: "2026-11-01", to: "2026-12-31", regime: "self_employed", lang: "en" });
    expect((esep.computed as { income_kzt: number }).income_kzt).toBe(0);
    // the ledger checks the flag itself, not only the missing value
    run(b.ctx.db, "UPDATE receipts SET value_tiyn = 221000, zec_usd_micros = 1, usd_kzt_micros = 1 WHERE addr_index = 1001");
    expect(ledgerRows(b.ctx, "2026-01-01", "2026-12-31")).toEqual([]);
  });

  it("a payment still in the mempool at the first poll is new money: other income once mined, dated by its block time", async () => {
    const a = makeTestKit();
    await createPlan(a.ctx, insider);
    await createPass(a.ctx, { planSlug: "insider" });
    const late = a.watch.receive(1001, 700_000); // an old pass link paid just now, not mined yet
    const { b, rateDays } = sharedWallets(a);
    await pollWallet(b.ctx, "watch");
    expect(row(b, 1001)).toEqual({ historical: 0, applied: 0, value_tiyn: null, mined_at: null, pass_id: null });
    b.clock.advance(60);
    a.watch.mine(1); late.blockTime = b.clock.now() - 20;
    await pollWallet(b.ctx, "watch"); await settlePasses(b.ctx);
    expect(row(b, 1001)).toMatchObject({ historical: 0, applied: 1, mined_at: b.clock.now() - 20 });
    expect(rateDays).toEqual(["2026-12-19"]);
    expect(ledgerRows(b.ctx, "2026-12-01", "2026-12-31")).toMatchObject([{ source: "other", zec: "0.007" }]);
  });

  it("mined before this database existed decides, by block time or else by confirmations at 75 s a block; later polls never mark", async () => {
    const k = makeTestKit();
    const created = k.clock.now() - DAY;
    run(k.ctx.db, "UPDATE kv SET value = ? WHERE key = 'created_at'", String(created));
    k.watch.receive(10, 6_000, "old payer's note"); // no block time, 1,201 confirmations: mined ~25 h ago, before created_at
    k.watch.mine(1200);
    const before = k.watch.receive(5, 1_000, "old payer's note"), after = k.watch.receive(6, 2_000, "new payer's note");
    const unknown = k.watch.receive(7, 3_000), millis = k.watch.receive(8, 4_000);
    k.watch.mine(1);
    before.blockTime = created - 3600;
    after.blockTime = created + 3600; // missed while the cursor was lost: real income of this database
    unknown.blockTime = null; // 1 confirmation, no block time: mined about now, after created_at (zecd down at deploy)
    millis.blockTime = (created + 3600) * 1000; // not seconds: ignored, treated as no block time
    await pollWallet(k.ctx, "watch"); await settlePasses(k.ctx);
    expect([10, 5, 6, 7, 8].map((i) => row(k, i)!.historical)).toEqual([1, 1, 0, 0, 0]);
    expect(row(k, 6)!.mined_at).toBe(created + 3600);
    expect(row(k, 7)!.mined_at).toBe(k.clock.now()); // no block time: the poll's time
    expect(row(k, 8)!.mined_at).toBe(k.clock.now());
    const memo = (i: number) => one<{ memo: string | null }>(k.ctx.db, "SELECT memo FROM receipts WHERE addr_index = ?", i)!.memo;
    expect([memo(10), memo(5), memo(6)]).toEqual([null, null, "new payer's note"]); // historical rows keep no payer text
    const zecs = () => ledgerRows(k.ctx, "2026-12-01", "2026-12-31").map((r) => r.zec).sort();
    expect(zecs()).toEqual(["0.00002", "0.00003", "0.00004"]);

    k.watch.receive(9, 5_000); k.watch.mine(1200); // after the first poll: always ordinary, however old it looks
    await pollWallet(k.ctx, "watch"); await settlePasses(k.ctx);
    expect(row(k, 9)).toMatchObject({ historical: 0, applied: 1 });
    expect(zecs()).toEqual(["0.00002", "0.00003", "0.00004", "0.00005"]);
  });
});

describe("zecd client: block time", () => {
  const srv = new FakeZecdServer();
  beforeAll(async () => { await srv.start(); });
  afterAll(async () => { await srv.stop(); });

  it("listsinceblock `blocktime` becomes blockTime; an entry without it has no blockTime key", async () => {
    srv.on("listsinceblock", () => ({ lastblock: "x", transactions: [
      { category: "receive", txid: "m", amount: 0.007, confirmations: 4, diversifier_index: 1001, blockheight: 99, blocktime: 1_793_000_000 },
      { category: "receive", txid: "p", amount: 0.001, confirmations: 0, diversifier_index: 1002 },
    ] }));
    const c = createZecdClient({ url: srv.url, user: "u", password: "p", account: 0, network: "testnet" });
    const { receipts } = await c.listSinceBlock(null, 3);
    expect(receipts[0]).toMatchObject({ txid: "m", blockHeight: 99, blockTime: 1_793_000_000 });
    expect("blockTime" in receipts[1]!).toBe(false);
  });
});

describe("migration", () => {
  it("an older database gets the historical column and a created_at from its earliest row, set once; a new one takes now", () => {
    const dir = mkdtempSync(join(tmpdir(), "qaqpa-migrate-"));
    try {
      const file = join(dir, "old.db");
      const raw = new DatabaseSync(file);
      const schema = readFileSync(new URL("../src/schema.sql", import.meta.url), "utf8");
      const older = schema.replace(/^\s*historical INTEGER[^\n]*\n/m, ""); // the schema before the column
      expect(older).not.toBe(schema);
      raw.exec(older);
      expect(all<{ name: string }>(raw, "PRAGMA table_info(receipts)").map((c) => c.name)).not.toContain("historical");
      raw.exec("INSERT INTO plans(slug, title, chat_id, price_tiyn, created_at) VALUES ('x', 'X', '-1', 100, 1790000000)");
      raw.exec("INSERT INTO events(ts, type) VALUES (1790000500, 'pass.created')");
      raw.exec("INSERT INTO kv(key, value) VALUES ('install_tag', 'a1b2c3')");
      raw.close();
      const db = openDb(file);
      expect(all<{ name: string }>(db, "PRAGMA table_info(receipts)").map((c) => c.name)).toContain("historical");
      expect(kvGet(db, "created_at")).toBe("1790000000");
      db.close();
      const again = openDb(file);
      expect(kvGet(again, "created_at")).toBe("1790000000");
      expect(kvGet(again, "install_tag")).toBe("a1b2c3");
      again.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
    const fresh = openDb(":memory:");
    expect(Math.abs(Number(kvGet(fresh, "created_at")) - Date.now() / 1000)).toBeLessThan(5);
  });
});

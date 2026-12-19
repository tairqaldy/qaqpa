// G11c: the note's pool on each receipt, in the ledger and both CSVs. G24: receipts paid from a transparent address.
import { describe, expect, it } from "vitest";
import { DatabaseSync } from "node:sqlite";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { makeTestKit, type TestKit } from "../src/testing.ts";
import { createPass, createPlan, settlePasses } from "../src/passes.ts";
import { pollWallet, transparentFundedCount } from "../src/receipts.ts";
import { auditorCsv, ledgerCsv, ledgerRows } from "../src/ledger.ts";
import { all, kvGet, kvSet, one, openDb, run } from "../src/db.ts";

const DAY = 86400;
const plan = { slug: "insider", title: "Insider", chatId: "-1001", priceTiyn: 200_000, periodSec: 30 * DAY, graceSec: 0, maxPeriods: 1 };
const col = <T>(k: TestKit, txid: string, c: string) => one<Record<string, T>>(k.ctx.db, `SELECT ${c} AS v FROM receipts WHERE txid = ?`, txid)!.v;
const events = (k: TestKit) => all<{ type: string; pass_id: number | null; data: string }>(k.ctx.db, "SELECT type, pass_id, data FROM events WHERE type = 'receipt.transparent'");

async function world() {
  const k = makeTestKit();
  await createPlan(k.ctx, plan);
  return k;
}

async function pay(k: TestKit, opts: { pool?: string; transparentInputs?: number; memo?: string } = {}) {
  const p = await createPass(k.ctx, { planSlug: "insider" });
  const r = k.watch.receive(p.number, 700_000, opts.memo ?? `Pass ${p.number}`, opts);
  k.watch.mine(1);
  await pollWallet(k.ctx, "watch");
  await settlePasses(k.ctx);
  return { pass: p, txid: r.txid };
}

describe("pool on each receipt (G11c)", () => {
  it("stores zecd's pool and shows it in the ledger rows and the ledger CSV", async () => {
    const k = await world();
    const { txid } = await pay(k, { pool: "ironwood" });
    expect(col(k, txid, "pool")).toBe("ironwood");
    const rows = ledgerRows(k.ctx, "2026-12-01", "2026-12-31");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ source: "pass", pool: "ironwood", transparentFunded: false });
    const csv = ledgerCsv(k.ctx, "2026-12-01", "2026-12-31").trim().split("\r\n");
    expect(csv[0]!.split(",").at(-1)).toBe("pool");
    expect(csv[1]!.split(",").at(-1)).toBe("ironwood");
  });

  it("a receipt listed without a pool has none, and gets it when a later listing carries it", async () => {
    const k = await world();
    const p = await createPass(k.ctx, { planSlug: "insider" });
    const r = k.watch.receive(p.number, 700_000);
    await pollWallet(k.ctx, "watch");
    expect(col(k, r.txid, "pool")).toBeNull();
    r.pool = "ironwood"; k.watch.mine(1);
    await pollWallet(k.ctx, "watch");
    expect(col(k, r.txid, "pool")).toBe("ironwood");
  });

  it("backfills older rows once, from one full-history listing", async () => {
    const k = await world();
    const { txid } = await pay(k, { pool: "ironwood" });
    run(k.ctx.db, "UPDATE receipts SET pool = NULL"); // as stored before the column
    run(k.ctx.db, "DELETE FROM kv WHERE key = 'pool_backfill:watch'");
    const cursors: (string | null)[] = [];
    const list = k.watch.listSinceBlock.bind(k.watch);
    // Past the cursor the row is not listed again (as with zecd after 3 confirmations); only the full listing has it.
    k.watch.listSinceBlock = async (c, t) => { cursors.push(c); return c === null ? list(c, t) : { receipts: [], lastblock: "x" }; };
    await pollWallet(k.ctx, "watch");
    expect(col(k, txid, "pool")).toBe("ironwood");
    expect(cursors.filter((c) => c === null)).toHaveLength(1);
    expect(kvGet(k.ctx.db, "pool_backfill:watch")).toBe("done");
    await pollWallet(k.ctx, "watch");
    expect(cursors.filter((c) => c === null)).toHaveLength(1);
  });

  it("auditor CSV: date, txid, block height, pool, ZEC; no memo, pass number, plan or Kepil fee", async () => {
    const k = await world();
    const { txid } = await pay(k, { pool: "ironwood", memo: "secret memo" });
    const height = col<number>(k, txid, "block_height");
    expect(height).toBeGreaterThan(0);
    const csv = auditorCsv(k.ctx, "2026-12-01", "2026-12-31");
    expect(csv).toBe(`date,txid,block_height,pool,zec\r\n2026-12-19,${txid},${height},ironwood,0.007\r\n`);
    expect(csv).not.toMatch(/secret|Insider|utest1/);
    expect(csv.trim().split("\r\n")[1]!.split(",")).toHaveLength(5); // no pass number or other column
    expect(auditorCsv(k.ctx, "2026-11-01", "2026-11-30")).toBe("date,txid,block_height,pool,zec\r\n");
  });
});

describe("transparent-funded receipts (G24)", () => {
  it("flags a payment with transparent inputs, records an event with the pass id only, and counts it for the warning", async () => {
    const k = await world();
    const t = await pay(k, { pool: "ironwood", transparentInputs: 2 });
    const s = await pay(k, { pool: "ironwood" });
    expect(col(k, t.txid, "transparent_in")).toBe(2);
    expect(col(k, s.txid, "transparent_in")).toBe(0);
    expect(events(k)).toEqual([{ type: "receipt.transparent", pass_id: t.pass.passId, data: JSON.stringify({ wallet: "watch", inputs: 2 }) }]);
    expect(transparentFundedCount(k.ctx, { passId: t.pass.passId })).toBe(1);
    expect(transparentFundedCount(k.ctx, { passId: s.pass.passId })).toBe(0);
    const rows = ledgerRows(k.ctx, "2026-12-01", "2026-12-31");
    expect(rows.map((r) => [r.passNumber, r.transparentFunded]).sort()).toEqual([[t.pass.number, true], [s.pass.number, false]].sort());
    await pollWallet(k.ctx, "watch");
    expect(events(k)).toHaveLength(1); // checked once
  });

  it("zecd that cannot tell marks -1 (unknown); zecd that does not answer leaves the row for the next poll", async () => {
    const k = await world();
    k.watch.transparentInputs = async () => null;
    const a = await pay(k);
    expect(col(k, a.txid, "transparent_in")).toBe(-1);
    expect(ledgerRows(k.ctx, "2026-12-01", "2026-12-31")[0]!.transparentFunded).toBeNull();

    let calls = 0;
    k.watch.transparentInputs = async () => { calls++; throw new Error("zecd timeout"); };
    const b = await pay(k);
    expect(col(k, b.txid, "transparent_in")).toBeNull();
    expect(calls).toBe(1); // stops at the first failure
    k.watch.transparentInputs = async () => 1;
    await pollWallet(k.ctx, "watch");
    expect(col(k, b.txid, "transparent_in")).toBe(1);
    expect(col(k, a.txid, "transparent_in")).toBe(-1); // never asked again
  });

  it("waits until the payment is mined; an old receipt gets its mark but no warning event", async () => {
    const k = await world();
    const asked: string[] = [];
    k.watch.transparentInputs = async (txid) => { asked.push(txid); return 1; };
    const p = await createPass(k.ctx, { planSlug: "insider" });
    const r = k.watch.receive(p.number, 700_000);
    await pollWallet(k.ctx, "watch"); // mempool
    expect(asked).toEqual([]);
    expect(col(k, r.txid, "transparent_in")).toBeNull();
    k.watch.mine(1);
    await pollWallet(k.ctx, "watch");
    expect(asked).toEqual([r.txid]);
    expect(events(k)).toHaveLength(1);

    // A row stored before the check existed, first seen 30 days ago: marked, but nobody is messaged about it now.
    run(k.ctx.db, "INSERT INTO receipts(wallet, txid, vout, zat, confirmations, seen_at, mined_at) VALUES ('watch', 'old', 0, 5, 9, ?, ?)",
      k.clock.now() - 30 * DAY, k.clock.now() - 30 * DAY);
    await pollWallet(k.ctx, "watch");
    expect(col(k, "old", "transparent_in")).toBe(1);
    expect(events(k)).toHaveLength(1);
  });

  it("skips simulated receipts and asks once per transaction", async () => {
    const k = await world();
    const asked: string[] = [];
    k.watch.transparentInputs = async (txid) => { asked.push(txid); return 0; };
    const { txid } = await pay(k);
    run(k.ctx.db, "INSERT INTO receipts(wallet, txid, vout, zat, confirmations, seen_at, simulated) VALUES ('watch', 'sim-x', 0, 1, 1, ?, 1)", k.clock.now());
    run(k.ctx.db, "INSERT INTO receipts(wallet, txid, vout, zat, confirmations, seen_at) VALUES ('watch', ?, 1, 5, 1, ?)", txid, k.clock.now());
    run(k.ctx.db, "UPDATE receipts SET transparent_in = NULL WHERE txid = ?", txid);
    asked.length = 0;
    await pollWallet(k.ctx, "watch");
    expect(asked).toEqual([txid]);
    expect(col(k, "sim-x", "transparent_in")).toBeNull();
  });
});

describe("migration", () => {
  it("an older receipts table gets pool and transparent_in", () => {
    const dir = mkdtempSync(join(tmpdir(), "qaqpa-pool-"));
    try {
      const file = join(dir, "old.db");
      const raw = new DatabaseSync(file);
      const schema = readFileSync(new URL("../src/schema.sql", import.meta.url), "utf8");
      const older = schema.replace(/^\s*pool TEXT,[^\n]*\n/m, "").replace(/^\s*transparent_in INTEGER,[^\n]*\n/m, "");
      expect(older).not.toBe(schema);
      raw.exec(older);
      expect(all<{ name: string }>(raw, "PRAGMA table_info(receipts)").map((c) => c.name)).not.toContain("pool");
      raw.exec("INSERT INTO receipts(wallet, txid, vout, zat, confirmations, seen_at) VALUES ('watch', 'old', 0, 1, 1, 1790000000)");
      raw.close();
      const db = openDb(file);
      const cols = all<{ name: string }>(db, "PRAGMA table_info(receipts)").map((c) => c.name);
      expect(cols).toEqual(expect.arrayContaining(["pool", "transparent_in"]));
      expect(one(db, "SELECT pool, transparent_in FROM receipts WHERE txid = 'old'")).toEqual({ pool: null, transparent_in: null });
      kvSet(db, "x", "y");
      db.close();
      openDb(file).close(); // idempotent
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

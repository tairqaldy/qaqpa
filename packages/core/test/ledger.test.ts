import { describe, expect, it } from "vitest";
import { makeTestKit } from "../src/testing.ts";
import { ledgerRows, ledgerCsv, summary, health } from "../src/ledger.ts";
import { run } from "../src/db.ts";
import { seedPlan, seedPass, seedReceipt, seedEvent, seedDealWithRelease, T0 } from "./ledger-seed.ts";

function world() {
  const k = makeTestKit();
  const plan = seedPlan(k.ctx);
  const pass = seedPass(k.ctx, plan, 1001);
  seedReceipt(k.ctx, { passId: pass, zat: 632_762 });
  seedReceipt(k.ctx, { passId: pass, zat: 632_762, confs: 0 });                    // unconfirmed: excluded
  seedReceipt(k.ctx, { passId: pass, zat: 100_000, valued: false });                // not valued yet: excluded
  seedReceipt(k.ctx, { passId: null, zat: 50_000 });                                // other income
  seedReceipt(k.ctx, { wallet: "escrow", dealId: null, zat: 9_999_999 });           // escrow money is not income
  return { k, plan, pass };
}

describe("ledger", () => {
  it("lists confirmed valued income only, with rates", () => {
    const { k } = world();
    const rows = ledgerRows(k.ctx, "2026-12-01", "2026-12-31");
    expect(rows.map((r) => r.source).sort()).toEqual(["other", "pass"]);
    const pass = rows.find((r) => r.source === "pass")!;
    expect(pass.plan).toBe("Design club");
    expect(pass.passNumber).toBe(1001);
    expect(pass.kzt).toBe("2000.00");
    expect(pass.rate).toEqual({ zecUsd: "678.87", usdKzt: "465.59", date: "2026-12-19", stale: false });
    expect(ledgerRows(k.ctx, "2026-11-01", "2026-11-30")).toEqual([]);
  });

  it("includes deal fees only from confirmed releases", () => {
    const { k } = world();
    const id = seedDealWithRelease(k.ctx, { priceZat: 5_000_000, feeZat: 50_000 });
    run(k.ctx.db, "INSERT INTO deals(seller_token, buyer_token, kind, terms_json, price_zat, fee_zat, created_by, addr_index, address, status, created_at, updated_at) VALUES ('a','b','service','{}',1,1,'buyer',9999,'x','funded',1,1)");
    const rows = ledgerRows(k.ctx, "2026-12-01", "2026-12-31").filter((r) => r.source === "deal_fee");
    expect(rows).toHaveLength(1);
    expect(rows[0]!.dealId).toBe(id);
    expect(rows[0]!.zec).toBe("0.0005");
    expect(rows[0]!.rate.stale).toBe(true);
    expect(rows[0]!.kzt).not.toBe("0.00");
  });

  it("summary: tiles for the month", () => {
    const { k, pass } = world();
    seedDealWithRelease(k.ctx, { priceZat: 5_000_000, feeZat: 50_000 });
    seedEvent(k.ctx, "pass.activated", T0, pass);
    seedEvent(k.ctx, "pass.renewed", T0, pass);
    seedEvent(k.ctx, "pass.renewed", T0 - 40 * 86400, pass);   // other month
    run(k.ctx.db, "INSERT INTO ai_runs(kind, cost_cents, created_at) VALUES ('esep', 3, ?)", T0);
    const s = summary(k.ctx, "2026-12");
    expect(s.activeMembers).toBe(1);
    expect(s.renewals).toBe(1);
    expect(s.newMembers).toBe(1);
    expect(s.aiSpendCents).toBe(3);
    expect(s.revenue.zat).toBe(String(632_762 + 50_000));
    expect(s.dealFees.zat).toBe("50000");
    expect(s.testnet).toBe(true);
    // revenue in USD cents ≈ (682762 + 50000) zat × 678.87 / 1e8 × 100 ≈ 497 → 3 / 497 = 0.6%
    expect(s.aiShareOfRevenuePct).toBeGreaterThan(0.5);
    expect(s.aiShareOfRevenuePct).toBeLessThan(0.7);
    expect(String(s.aiShareOfRevenuePct)).toMatch(/^\d+(\.\d)?$/);
  });

  it("csv: header, Almaty dates, no ids, addresses or memos", () => {
    const { k } = world();
    seedReceipt(k.ctx, { passId: null, zat: 10_000, memo: "secret memo", txid: "deadbeef-txid" });
    const csv = ledgerCsv(k.ctx, "2026-12-01", "2026-12-31");
    const lines = csv.trim().split("\r\n");
    expect(lines[0]).toBe("date,source,plan,pass_number,deal_id,zec,zec_usd,usd_kzt,rate_date,rate_stale,kzt,confirmations,simulated,pool");
    expect(lines.length).toBe(4);
    expect(lines[1]).toMatch(/^2026-12-19,/);
    expect(csv).not.toMatch(/deadbeef|secret|utest1|tok1001/);
  });

  it("health: tolerates a dead zecd and an unknown credit", async () => {
    const { k } = world();
    const h = await health(k.ctx);
    expect(h.network).toBe("testnet");
    expect(h.overpay).toEqual({ ok: true, creditCents: 5000, simulated: true });
    expect(h.escrow?.ok).toBe(true);
    k.ctx.watch.blockCount = async () => { throw new Error("down"); };
    k.ctx.ai.creditCents = async () => { throw new Error("down"); };
    const h2 = await health(k.ctx);
    expect(h2.zecd).toEqual({ ok: false, height: null, lag: null, simulated: true });
    expect(h2.overpay.ok).toBe(false);
  });

  describe("health: escrow.ok", () => {
    // A funded deal of 0.05 ZEC whose one funding receipt has `confs` confirmations; spend needs 10.
    function funded(confs: number, payout?: string, opid?: string) {
      const k = makeTestKit({ ESCROW_SPEND_CONFS: 10 });
      const id = run(k.ctx.db,
        `INSERT INTO deals(seller_token, buyer_token, kind, terms_json, price_zat, fee_zat, created_by, addr_index, address, status, funded_zat, created_at, updated_at)
         VALUES ('s','b','service','{}',5000000,50000,'seller',7001,'utest1escrow','${payout ? "releasing" : "in_progress"}',5000000,?,?)`, T0, T0).lastId;
      seedReceipt(k.ctx, { wallet: "escrow", dealId: id, zat: 5_000_000, confs });
      if (payout) run(k.ctx.db, "INSERT INTO deal_payouts(deal_id, kind, to_ua, zat, memo, opid, status, created_at) VALUES (?, 'release', 'utest1p', 4950000, 'Kepil', ?, ?, ?)", id, opid ?? null, payout, T0);
      k.escrow.balanceZat = 0; // what getbalance shows before the deposit has 10 confirmations
      return k;
    }

    it("stays ok while a fresh deposit is not yet spendable", async () => {
      const h = await health(funded(3).ctx);
      expect(h.escrow).toEqual({ ok: true, spendableZec: "0", openDealsZec: "0.05", simulated: true });
    });

    it("is not ok when a deposit with 10 confirmations is not covered, and ok when it is", async () => {
      const k = funded(10);
      expect((await health(k.ctx)).escrow?.ok).toBe(false);
      k.escrow.balanceZat = 5_000_000;
      expect((await health(k.ctx)).escrow).toEqual({ ok: true, spendableZec: "0.05", openDealsZec: "0.05", simulated: true });
    });

    it("counts a deal whose payout is still pending, not one whose payout has left", async () => {
      expect((await health(funded(10, "pending").ctx)).escrow?.ok).toBe(false);
      expect((await health(funded(10, "sending").ctx)).escrow?.ok).toBe(false);
      expect((await health(funded(10, "failed").ctx)).escrow?.ok).toBe(false);
      expect((await health(funded(10, "sent").ctx)).escrow?.ok).toBe(true);
    });

    it("does not count a payout whose send already has an opid (the wallet balance has dropped)", async () => {
      expect((await health(funded(10, "sending", "opid-1").ctx)).escrow?.ok).toBe(true);
      expect((await health(funded(10, "pending", "opid-1").ctx)).escrow?.ok).toBe(true);
    });
  });
});

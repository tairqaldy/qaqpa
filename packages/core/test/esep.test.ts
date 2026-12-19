import { describe, expect, it } from "vitest";
import { makeTestKit } from "../src/testing.ts";
import { buildEsepPayload, runEsepReport } from "../src/esep.ts";
import { computeTax, MRP_2026_TIYN } from "../src/tax-kz.ts";
import { createFakeOverpay } from "../src/overpay.ts";
import { all } from "../src/db.ts";
import { seedPlan, seedPass, seedReceipt, seedEvent, seedDealWithRelease, T0 } from "./ledger-seed.ts";

const P = { from: "2026-12-01", to: "2026-12-31", regime: "self_employed" as const, lang: "en" as const };

function world() {
  const k = makeTestKit();
  const plan = seedPlan(k.ctx);
  const pass = seedPass(k.ctx, plan, 1001);
  seedReceipt(k.ctx, { passId: pass, zat: 632_762, memo: "Pass 1001 private memo", txid: "abcdef-secret-txid" });
  seedReceipt(k.ctx, { passId: pass, zat: 632_762, at: T0 + 86400 });
  seedEvent(k.ctx, "pass.activated", T0, pass);
  seedEvent(k.ctx, "pass.renewed", T0 + 86400, pass);
  return { k, pass };
}

describe("tax-kz", () => {
  it("computes 4% half-up in tiyn and flags the monthly limit", () => {
    expect(computeTax("self_employed", 7_400_000).taxTiyn).toBe(296_000);
    expect(computeTax("self_employed", 125).taxTiyn).toBe(5);          // 5.0 rounds to 5
    expect(computeTax("self_employed", 137).taxTiyn).toBe(5);          // 5.48
    expect(computeTax("self_employed", 138).taxTiyn).toBe(6);          // 5.52
    expect(computeTax("general", 7_400_000).taxTiyn).toBe(0);
    const r = computeTax("self_employed", 1, { monthlyIncomeTiyn: { "2026-12": 300 * MRP_2026_TIYN + 1 }, anyStaleRate: true, testnet: true });
    expect(r.flags).toEqual(["self_employed_limit_exceeded", "stale_rate", "testnet_valuation"]);
    expect(computeTax("simplified", 1, { yearToDateTiyn: 600_000 * MRP_2026_TIYN + 1 }).flags).toContain("ip910_limit_exceeded");
    expect(computeTax("simplified", 10_000, { rateBps: 200 }).taxTiyn).toBe(200);
  });
});

describe("esep payload", () => {
  it("has the computed numbers and no addresses, txids or memos", () => {
    const { k } = world();
    seedDealWithRelease(k.ctx, { priceZat: 5_000_000, feeZat: 50_000 });
    const payload = buildEsepPayload(k.ctx, P);
    const c = payload.computed as any;
    expect(c.income_kzt).toBeGreaterThan(4000);
    expect(c.new_passes).toBe(1);
    expect(c.renewals).toBe(1);
    expect(c.active_members_end).toBe(1);
    expect(c.flags).toEqual(["stale_rate", "testnet_valuation"]);   // the deal fee has no stored rate, so it borrows a stale one
    expect(c.tax_kzt).toBeCloseTo(c.income_kzt * 0.04, 1);
    const json = JSON.stringify(payload);
    expect(json).not.toMatch(/utest1|abcdef|secret|private memo|tok1001|Kepil \d+ release|-100123/);
    expect(json).not.toMatch(/txid|address|memo|telegram/i);
  });

  it("rejects a bad period", () => {
    const { k } = world();
    expect(() => buildEsepPayload(k.ctx, { ...P, from: "2026-12-31", to: "2026-12-01" })).toThrow();
  });
});

describe("esep report", () => {
  it("accepts a correct answer from the AI", async () => {
    const { k } = world();
    const fake = createFakeOverpay();
    const first = await fake.complete({ kind: "esep", system: "", user: JSON.stringify(buildEsepPayload(k.ctx, P)), maxCents: 5 });
    k.ai.answers.push(first.text);
    const r = await runEsepReport(k.ctx, P);
    expect(r.fallback).toBe(false);
    expect(r.costCents).toBe(1);
    const runs = all<any>(k.ctx.db, "SELECT * FROM ai_runs");
    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({ kind: "esep", ok: 1, cost_cents: 1, simulated: 1 });
    expect(runs[0].payload_sha256).toMatch(/^[0-9a-f]{64}$/);
  });

  it("rejects a wrong number, retries once, then falls back with a label", async () => {
    const { k } = world();
    const payload = buildEsepPayload(k.ctx, P);
    const good = JSON.parse((await createFakeOverpay().complete({ kind: "esep", system: "", user: JSON.stringify(payload), maxCents: 5 })).text);
    const bad = JSON.stringify({ ...good, tax: { ...good.tax, tax_kzt: good.tax.tax_kzt + 1 } });
    k.ai.answers.push(bad, bad);
    const r = await runEsepReport(k.ctx, P);
    expect(k.ai.prompts).toHaveLength(2);
    expect(k.ai.prompts[1]!.user).toContain("Copy them exactly");
    expect(r.fallback).toBe(true);
    expect(r.costCents).toBe(2);
    const rep = r.report as any;
    expect(rep.tax.tax_kzt).toBe((payload.computed as any).tax_kzt);
    expect(JSON.stringify(rep)).toContain("AI explanation unavailable");
    expect(all<any>(k.ctx.db, "SELECT ok FROM ai_runs")[0].ok).toBe(0);
  });

  it("rejects an invented tenge amount in the text; the retry can succeed", async () => {
    const { k } = world();
    const payload = buildEsepPayload(k.ctx, P);
    const good = JSON.parse((await createFakeOverpay().complete({ kind: "esep", system: "", user: JSON.stringify(payload), maxCents: 5 })).text);
    k.ai.answers.push(JSON.stringify({ ...good, summary: "You earned 999999 ₸ this month." }), JSON.stringify(good), );
    const r = await runEsepReport(k.ctx, P);
    expect(r.fallback).toBe(false);
    expect(k.ai.prompts).toHaveLength(2);
  });

  it("falls back on junk", async () => {
    const { k } = world();
    k.ai.answers.push("not json", "{}");
    const r = await runEsepReport(k.ctx, { ...P, lang: "ru" });
    expect(r.fallback).toBe(true);
    expect(JSON.stringify(r.report)).toContain("AI explanation unavailable");
  });

  it("FakeOverpay answers pass the validators in every language", async () => {
    for (const lang of ["ru", "en", "kk"] as const) {
      const { k } = world();
      k.ctx.ai = createFakeOverpay();
      const r = await runEsepReport(k.ctx, { ...P, lang });
      expect(r.fallback).toBe(false);
      expect(r.costCents).toBe(0);
      expect(r.simulated).toBe(true);
    }
  });
});

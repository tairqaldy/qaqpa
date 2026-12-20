import { describe, expect, it } from "vitest";
import { makeTestKit } from "../src/testing.ts";
import { buildEsepPayload, runEsepPayload, runEsepReport } from "../src/esep.ts";
import { computeTax, flagText, formatKztText, MRP_2026_TIYN, REGIMES } from "../src/tax-kz.ts";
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
    expect(JSON.stringify(r.report)).toContain("ИИ-пояснение недоступно");
  });

  // Each language its own: no English words left in a Russian or Kazakh fallback (the creator's plan title aside).
  it("the fallback report is wholly in its language, and says no tax is computed for ledger only", async () => {
    const want = {
      en: { label: "AI explanation unavailable", counts: "Payments: 2 (new: 1, renewals: 1)." },
      ru: { label: "ИИ-пояснение недоступно", counts: "Платежей: 2 (новых подписок: 1, продлений: 1)." },
      kk: { label: "ЖИ түсіндірмесі қолжетімсіз", counts: "Төлем саны: 2 (жаңа: 1, ұзарту: 1)." },
    };
    for (const lang of ["en", "ru", "kk"] as const) {
      for (const regime of ["self_employed", "general"] as const) {
        const { k } = world();
        seedDealWithRelease(k.ctx, { priceZat: 5_000_000, feeZat: 50_000 });
        k.ai.answers.push("not json", "{}");
        const r = await runEsepReport(k.ctx, { ...P, regime, lang });
        expect(r.fallback).toBe(true);
        const rep = r.report as any;
        expect(rep.summary).toBe(`${want[lang].label}. ${want[lang].counts}`);
        expect(rep.disclaimer.startsWith(`${want[lang].label}. `)).toBe(true);
        expect(rep.highlights.some((h: string) => h.startsWith({ en: "Kepil fees: ", ru: "Комиссии Kepil: ", kk: "Kepil комиссиялары: " }[lang]))).toBe(true);
        if (lang !== "en") {
          const own = [rep.headline, rep.summary, rep.tax.explanation, rep.disclaimer, ...rep.highlights.filter((h: string) => !h.startsWith("Design club"))];
          for (const t of own) expect(t.replace(/Kepil/g, ""), `${lang} ${regime}: ${t}`).not.toMatch(/[A-Za-z]/);
        }
        if (regime === "general") {
          expect(rep.tax.explanation).toBe({ en: "Ledger only: no tax is computed for this regime.", ru: "Только учёт: налог по этому режиму не рассчитывается.", kk: "Тек есеп: бұл режимде салық есептелмейді." }[lang]);
          expect(rep.tax.explanation).not.toMatch(/\d/);
        } else {
          expect(rep.tax.explanation).toContain(formatKztText((buildEsepPayload(k.ctx, { ...P, regime, lang }).computed as any).tax_kzt));
        }
      }
    }
  });

  it("FakeOverpay writes no tax amount for ledger only, in every language", async () => {
    for (const lang of ["ru", "en", "kk"] as const) {
      const { k } = world();
      k.ctx.ai = createFakeOverpay();
      const r = await runEsepReport(k.ctx, { ...P, regime: "general", lang });
      expect(r.fallback).toBe(false);
      const exp = (r.report as any).tax.explanation as string;
      expect(exp.startsWith({ en: "Ledger only: no tax is computed", ru: "Только учёт: налог", kk: "Тек есеп: бұл режимде" }[lang])).toBe(true);
      expect(exp).not.toMatch(/\d|₸/);
    }
  });

  // A month over the self-employed limit (1 297 500 ₸): what a judge sees in demo mode after uploading a big list.
  const overLimit = (lang: "ru" | "en" | "kk", regime: "self_employed" | "simplified" = "self_employed") => ({
    lang, period: { from: "2026-12-01", to: "2026-12-31", timezone: "Asia/Almaty" }, network: "testnet", valuation: "v",
    regime: { id: regime, label: REGIMES[regime].label[lang], rate: 0.04, monthly_limit_kzt: regime === "self_employed" ? 1_297_500 : null, filing: "f" },
    computed: {
      income_kzt: 2_121_273.59, income_zec: "6", tax_kzt: 84_850.94, payments: 5,
      flags: [regime === "self_employed" ? "self_employed_limit_exceeded" : "ip910_limit_exceeded", "stale_rate", "testnet_valuation"],
    },
    notes: [], by_plan: [{ plan: "Other income", price_kzt: null, payments: 5, income_kzt: 2_121_273.59 }], by_week: [{ week: "2026-W51", income_kzt: 2_121_273.59 }],
  });

  it("FakeOverpay explains each flag in words with grouped tenge, never a raw flag id, and passes the number check", async () => {
    for (const lang of ["ru", "en", "kk"] as const) {
      for (const regime of ["self_employed", "simplified"] as const) {
        const { k } = world();
        k.ctx.ai = createFakeOverpay();
        const r = await runEsepPayload(k.ctx, overLimit(lang, regime), { from: "2026-12-01", to: "2026-12-31", regime, lang });
        expect(r).toMatchObject({ fallback: false, attempts: 1, repaired: [], problem: null });
        const rep = r.report as any;
        expect(rep.flags).toHaveLength(3);
        expect(rep.flags.map((f: any) => f.level)).toEqual(["warn", "info", "info"]);
        expect(JSON.stringify({ ...rep, tax: { ...rep.tax, base_kzt: 0, tax_kzt: 0 } })).not.toMatch(/_limit_exceeded|stale_rate|testnet_valuation|2121273|84850\.94|KZT/);
        expect(rep.headline).toContain("2\u202F121\u202F273,59\u00A0₸");
        expect(rep.tax.explanation).toContain("84\u202F850,94\u00A0₸");
        if (regime === "self_employed") expect(rep.flags[0].text).toContain("1\u202F297\u202F500\u00A0₸");
      }
    }
  });

  it("the fallback report explains flags in words too", async () => {
    const { k } = world();
    k.ai.answers.push("not json", "{}");
    const r = await runEsepPayload(k.ctx, overLimit("ru"), { from: "2026-12-01", to: "2026-12-31", regime: "self_employed", lang: "ru" });
    expect(r.fallback).toBe(true);
    const rep = r.report as any;
    expect(rep.flags.map((f: any) => f.text)).toEqual([flagText("self_employed_limit_exceeded", "ru", 1_297_500), flagText("stale_rate", "ru"), flagText("testnet_valuation", "ru")]);
    expect(rep.highlights).toEqual([`Прочий доход: ${formatKztText(2_121_273.59)}`]);
  });

  it("formatKztText groups digits like the web and keeps tiyn only when there are any", () => {
    expect(formatKztText(2000)).toBe("2\u202F000\u00A0₸");
    expect(formatKztText(1_046_869.09)).toBe("1\u202F046\u202F869,09\u00A0₸");
    expect(formatKztText(156_077.7)).toBe("156\u202F077,70\u00A0₸");
    expect(formatKztText(999)).toBe("999\u00A0₸");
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

// Esep against what the live Overpay runs of 2026-12-19 returned (docs/api-examples/overpay-live-runs.json).
// Runs 1 and 2 fell back on code older than 763e83c. Their raw answers were not logged, so the causes are probable,
// not proven: run 1 probably hit the 900-token cap with hidden reasoning (an empty answer; its cost was logged as 0),
// run 2 (1.3349 ¢, about two full answers) probably failed the schema (lengths, flag levels) or the number check
// twice. Runs 3 and 4 passed. These tests replay both shapes through today's code.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { makeTestKit } from "../src/testing.ts";
import { buildEsepPayload, checkEsepNumbers, repairEsep, runEsepReport, type EsepReportT } from "../src/esep.ts";
import { createFakeOverpay, MAX_TOKENS, type AiCompletionWithUsage, type AiRequest } from "../src/overpay.ts";
import type { AiCompletion } from "../src/ports.ts";
import { all } from "../src/db.ts";
import { AppError } from "../src/common.ts";
import { seedPlan, seedPass, seedReceipt, seedEvent, T0 } from "./ledger-seed.ts";

const runs = JSON.parse(readFileSync(new URL("../../../docs/api-examples/overpay-live-runs.json", import.meta.url), "utf8")) as
  { run: number; kind: string; ok: boolean; output: EsepReportT }[];
const logged = (n: number) => runs.find((r) => r.run === n)!.output;

// The payloads of runs 3 (an empty December) and 4 (one 2,000 ₸ pass payment), rebuilt from the reports' own facts.
const regime = { id: "simplified", label: "ИП, упрощённая декларация 910 (4%)", rate: 0.04, monthly_limit_kzt: null, filing: "form 910.00, twice a year" };
const empty = {
  lang: "ru", network: "testnet", regime,
  computed: { income_kzt: 0, income_zec: "0", tax_kzt: 0, payments: 0, new_passes: 0, renewals: 0, active_members_end: 0, other_income_kzt: 0, deal_fees_kzt: 0, flags: ["testnet_valuation"] },
  by_plan: [], by_week: [], payments: [],
};
const one = {
  lang: "ru", network: "testnet", regime,
  computed: { income_kzt: 2000, income_zec: "0.00641309", tax_kzt: 80, payments: 1, new_passes: 1, renewals: 0, active_members_end: 1, other_income_kzt: 0, deal_fees_kzt: 0, flags: ["testnet_valuation"] },
  by_plan: [{ plan: "Qaqpa Insider (test)", price_kzt: 2000, payments: 1, income_kzt: 2000 }],
  by_week: [{ week: "2026-W51", income_kzt: 2000 }],
  payments: [{ date: "2026-12-19", plan: "Qaqpa Insider (test)", zec: "0.00641309", kzt: 2000 }],
};

describe("the logged live reports", () => {
  it("runs 3 and 4 still pass the number check, now over every text field (flags and next steps too)", () => {
    expect(runs.find((r) => r.run === 3)!.ok).toBe(true);
    expect(checkEsepNumbers(logged(3), empty)).toBeNull();
    expect(checkEsepNumbers(logged(4), one)).toBeNull();
  });

  it("a wrong amount in a flag or a next step is now caught (it was not checked before)", () => {
    const r = logged(4);
    expect(checkEsepNumbers({ ...r, flags: [...r.flags, { level: "warn", text: "После налога остаётся 1 920 ₸." }] }, one)).toBe("number 1920 not in payload");
    expect(checkEsepNumbers({ ...r, next_steps: ["Отложите 1 920 KZT."] }, one)).toBe("number 1920 not in payload");
    expect(checkEsepNumbers({ ...r, disclaimer: "Курс 1 ZEC = 311 861 ₸." }, one)).toBe("number 311861 not in payload");
  });

  it("repair drops a highlight with an invented amount and keeps the rest of run 4 as written", () => {
    const r = logged(4);
    const bad = { ...r, highlights: [...r.highlights.slice(0, 4), "Чистый доход после налога: 1 920 KZT."] };
    const fixed = repairEsep(bad, one, "ru")!;
    expect(fixed.cuts).toEqual(["highlights[4]"]);
    expect(fixed.report.highlights).toEqual(r.highlights.slice(0, 4));
    expect(fixed.report.summary).toBe(r.summary);
    expect(checkEsepNumbers(fixed.report, one)).toBeNull();
  });

  it("repair drops one bad sentence, never a number inside a kept sentence, and refuses wrong tax fields", () => {
    const r = logged(4);
    const fixed = repairEsep({ ...r, summary: `${r.summary} В среднем это 1 000 ₸ в неделю.` }, one, "ru")!;
    expect(fixed.report.summary).toBe(r.summary);
    expect(fixed.cuts).toEqual(["summary: 1 of 6 sentences"]);
    expect(repairEsep({ ...r, tax: { ...r.tax, tax_kzt: 81 } }, one, "ru")).toBeNull();
    expect(repairEsep({ ...r, summary: "Вы получили 5 000 ₸." }, one, "ru")).toBeNull();   // nothing left to show
  });
});

// ------------------------------------------------------------------ runEsepReport on today's code

const P = { from: "2026-12-01", to: "2026-12-31", regime: "simplified" as const, lang: "ru" as const };

/** A scripted AI that also reports usage, as createOverpay does, and records each request. */
function liveLike(answers: { text: string; completion?: number; max?: number }[]) {
  const reqs: AiRequest[] = [];
  return {
    reqs,
    port: {
      simulated: false,
      async complete(p: AiRequest): Promise<AiCompletion> {
        reqs.push(p);
        const a = answers.shift() ?? { text: "{}" };
        const out: AiCompletionWithUsage = { text: a.text, chargedCents: 0.6396, model: "openai/gpt-5-mini", simulated: false,
          usage: { promptTokens: 2200, completionTokens: a.completion ?? 2400, reasoningTokens: 1400, totalTokens: 2200 + (a.completion ?? 2400), maxTokens: a.max ?? p.maxTokens ?? 8000 } };
        return out;
      },
      async creditCents() { return 400; },
    },
  };
}

function world() {
  const k = makeTestKit();
  const plan = seedPlan(k.ctx);
  const pass = seedPass(k.ctx, plan, 1001);
  seedReceipt(k.ctx, { passId: pass, zat: 632_762 });
  seedEvent(k.ctx, "pass.activated", T0, pass);
  return k;
}

async function goodAnswer(k: ReturnType<typeof makeTestKit>): Promise<EsepReportT> {
  return JSON.parse((await createFakeOverpay().complete({ kind: "esep", system: "", user: JSON.stringify(buildEsepPayload(k.ctx, P)), maxCents: 5 })).text);
}

describe("runEsepReport with live-shaped answers", () => {
  it("run 1's failure: a cut-off empty answer is retried with twice the token room, then succeeds", async () => {
    const k = world();
    const good = JSON.stringify(await goodAnswer(k));
    const ai = liveLike([{ text: "", completion: 8000, max: 8000 }, { text: good }]);
    k.ctx.ai = ai.port;
    const r = await runEsepReport(k.ctx, P);
    expect(r.fallback).toBe(false);
    expect(r.attempts).toBe(2);
    expect(ai.reqs[0]!.maxTokens).toBeUndefined();
    expect(ai.reqs[1]!.maxTokens).toBe(2 * MAX_TOKENS.esep!);
    expect(ai.reqs[1]!.user).toContain("cut off");
    expect(r.costCents).toBeCloseTo(1.2792, 4);
    expect(r.usage).toMatchObject({ promptTokens: 4400, completionTokens: 8000 + 2400, reasoningTokens: 2800 });
  });

  it("run 2's failure: wordy answers with odd flags and numeric strings are normalized, numbers still checked", async () => {
    const k = world();
    const g = await goodAnswer(k);
    const drift = { ...g, summary: g.summary + " " + "Подробно. ".repeat(120), highlights: [...g.highlights, "a", "b", "c", "d", "e", "f"],
      flags: ["Тестовая сеть.", { level: "critical", text: "x" }], next_steps: undefined, disclaimer: undefined,
      tax: { ...g.tax, base_kzt: String(g.tax.base_kzt), tax_kzt: String(g.tax.tax_kzt) } };
    const ai = liveLike([{ text: "```json\n" + JSON.stringify(drift) + "\n```" }]);
    k.ctx.ai = ai.port;
    const r = await runEsepReport(k.ctx, P);
    expect(r.fallback).toBe(false);
    expect(r.attempts).toBe(1);
    const rep = r.report as EsepReportT;
    expect(rep.summary.length).toBeLessThanOrEqual(900);
    expect(rep.highlights.length).toBeLessThanOrEqual(5);
    expect(rep.flags).toEqual([{ level: "info", text: "Тестовая сеть." }, { level: "warn", text: "x" }]);
    expect(rep.next_steps).toEqual([]);
    expect(rep.disclaimer).toContain("не налоговая консультация");
    expect(rep.tax.tax_kzt).toBe(g.tax.tax_kzt);
  });

  it("keeps the first answer with a bad highlight removed: no second paid call", async () => {
    const k = world();
    const g = await goodAnswer(k);
    const ai = liveLike([{ text: JSON.stringify({ ...g, highlights: [...g.highlights, "После налога: 1 920 ₸."] }) }]);
    k.ctx.ai = ai.port;
    const r = await runEsepReport(k.ctx, P);
    expect(r.fallback).toBe(false);
    expect(r.attempts).toBe(1);
    expect(r.repaired).toEqual([`highlights[${g.highlights.length}]`]);
    expect(r.problem).toBe("number 1920 not in payload");
    expect(all<{ ok: number }>(k.ctx.db, "SELECT ok FROM ai_runs")).toEqual([{ ok: 1 }]);
  });

  it("a bad summary sentence is retried first, and the repaired first answer is used if the retry is worse", async () => {
    const k = world();
    const g = await goodAnswer(k);
    const a1 = { ...g, summary: `${g.summary} В среднем 777 ₸ в день.` };
    const ai = liveLike([{ text: JSON.stringify(a1) }, { text: JSON.stringify({ ...g, tax: { ...g.tax, tax_kzt: 1 } }) }]);
    k.ctx.ai = ai.port;
    const r = await runEsepReport(k.ctx, P);
    expect(r.attempts).toBe(2);
    expect(ai.reqs[1]!.user).toContain("Copy them exactly");
    expect(r.fallback).toBe(false);
    expect((r.report as EsepReportT).summary).toBe(g.summary);
    expect(r.repaired).toEqual(["summary: 1 of 3 sentences"]);
  });

  it("keeps the repaired first answer, and records what it cost, when the retry fails outright", async () => {
    const k = world();
    const g = await goodAnswer(k);
    const ai = liveLike([{ text: JSON.stringify({ ...g, summary: `${g.summary} В среднем 777 ₸ в день.` }) }]);
    let n = 0;
    k.ctx.ai = { ...ai.port, async complete(p: AiRequest) { if (++n === 2) throw new AppError("unavailable", "AI is unavailable"); return ai.port.complete(p); } };
    const r = await runEsepReport(k.ctx, P);
    expect(r).toMatchObject({ fallback: false, attempts: 2, repaired: ["summary: 1 of 3 sentences"], costCents: 0.6396 });
    expect(all<{ cost_cents: number; ok: number }>(k.ctx.db, "SELECT cost_cents, ok FROM ai_runs")).toEqual([{ cost_cents: 0.6396, ok: 1 }]);

    // Nothing usable and the retry fails: the labelled fallback, the first call's cost still recorded.
    const k2 = world();
    const ai2 = liveLike([{ text: "not json" }]);
    let m = 0;
    k2.ctx.ai = { ...ai2.port, async complete(p: AiRequest) { if (++m === 2) throw new AppError("unavailable", "AI is unavailable"); return ai2.port.complete(p); } };
    const r2 = await runEsepReport(k2.ctx, P);
    expect(r2).toMatchObject({ fallback: true, problem: "request failed: AI is unavailable", costCents: 0.6396 });
    expect(all<{ cost_cents: number; ok: number }>(k2.ctx.db, "SELECT cost_cents, ok FROM ai_runs")).toEqual([{ cost_cents: 0.6396, ok: 0 }]);

    // The first call failing still throws (e.g. "AI credits are empty" -> "top up AI"), and records nothing.
    const k3 = world();
    k3.ctx.ai = { ...ai2.port, async complete() { throw new AppError("unavailable", "AI credits are empty"); } };
    await expect(runEsepReport(k3.ctx, P)).rejects.toThrow("AI credits are empty");
    expect(all(k3.ctx.db, "SELECT id FROM ai_runs")).toHaveLength(0);
  });

  it("still falls back, labelled, when both answers carry wrong tax fields; the reason is returned", async () => {
    const k = world();
    const g = await goodAnswer(k);
    const bad = JSON.stringify({ ...g, tax: { ...g.tax, tax_kzt: g.tax.tax_kzt + 1 } });
    k.ctx.ai = liveLike([{ text: bad }, { text: bad }]).port;
    const r = await runEsepReport(k.ctx, P);
    expect(r.fallback).toBe(true);
    expect(r.problem).toBe("tax_kzt differs");
    expect(JSON.stringify(r.report)).toContain("AI explanation unavailable");
  });
});

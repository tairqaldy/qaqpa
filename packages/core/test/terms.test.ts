import { describe, expect, it } from "vitest";
import { makeTestKit } from "../src/testing.ts";
import { dealAiCost, dealAiCosts, draftDealTerms, recordDealAiRuns } from "../src/terms.ts";
import { createFakeOverpay, MAX_TOKENS, type AiCompletionWithUsage, type AiRequest } from "../src/overpay.ts";
import type { AiCompletion } from "../src/ports.ts";
import { all, run } from "../src/db.ts";
import { AppError } from "../src/common.ts";
import { BIP39_EN } from "../src/bip39-en.ts";

const good = (over: Record<string, unknown> = {}) => JSON.stringify({
  kind: "tg_channel", asset_ref: "@demo_channel", what: "Channel @demo_channel transferred to the buyer", price_zec: "0.05",
  deliver_by: "2026-12-20T20:00:00+05:00", acceptance: "bot_owner_check", missing: [], ...over,
});
const TEXT = "I sell @demo_channel for 0.05 ZEC, handover by tomorrow 20:00";
const ask = (k: ReturnType<typeof makeTestKit>, text = TEXT, lang: "ru" | "en" | "kk" = "en") => draftDealTerms(k.ctx, { text, role: "seller", lang });

describe("deal terms", () => {
  it("accepts a clean draft and records ai_runs", async () => {
    const k = makeTestKit();
    k.ai.answers.push(good());
    const d = await ask(k);
    expect(d).toMatchObject({ kind: "tg_channel", assetRef: "@demo_channel", priceZat: 5_000_000, acceptance: "bot_owner_check", missing: [], costCents: 1, simulated: true });
    expect(d.deliverBy).toBe(Date.parse("2026-12-20T20:00:00+05:00") / 1000);
    expect(all<any>(k.ctx.db, "SELECT kind, ok FROM ai_runs")).toEqual([{ kind: "deal_terms", ok: 1 }]);
  });

  it("rejects an invented price", async () => {
    const k = makeTestKit();
    k.ai.answers.push(good({ price_zec: "0.5" }));
    const d = await ask(k);
    expect(d.priceZat).toBeNull();
    expect(d.missing).toContain("What is the price in ZEC?");
  });

  it("accepts comma, unit suffix and the typed number in different notation", async () => {
    for (const [typed, ai] of [["0,05 ZEC", "0.05"], ["0.05 TAZ", "0.05 TAZ"], ["0.050", "0.05"]] as const) {
      const k = makeTestKit();
      k.ai.answers.push(good({ price_zec: ai }));
      expect((await ask(k, `Sell @demo_channel for ${typed} by tomorrow`)).priceZat).toBe(5_000_000);
    }
  });

  it("rejects a price above the cap", async () => {
    const k = makeTestKit({ ESCROW_MAX_DEAL_ZAT: 1_000_000 });
    k.ai.answers.push(good());
    expect((await ask(k)).priceZat).toBeNull();
  });

  it("rejects past, too-far and unparseable deadlines", async () => {
    for (const d of ["2026-12-18T20:00:00+05:00", "2027-01-30T20:00:00+05:00", "tomorrow", "2026-12-20T20:00:00"]) {
      const k = makeTestKit();
      k.ai.answers.push(good({ deliver_by: d }));
      const r = await ask(k);
      expect(r.deliverBy).toBeNull();
      expect(r.missing.length).toBe(1);
    }
  });

  it("MONEY-1: a deadline closer than 4 hours (createDeal's 3 plus a margin for the address step) is asked again, with the minimum named", async () => {
    let k = makeTestKit(); // now = 2026-12-19 15:00 +05:00
    k.ai.answers.push(good({ deliver_by: "2026-12-19T17:00:00+05:00" }));
    let r = await ask(k);
    expect(r.deliverBy).toBeNull();
    expect(r.missing).toEqual(["By when? At least 4 hours from now (time to pay, then to deliver) and 14 days at most."]);
    k = makeTestKit(); // exactly createDeal's minimum: no room left for the minutes before the address comes
    k.ai.answers.push(good({ deliver_by: "2026-12-19T18:00:00+05:00" }));
    expect((await ask(k)).deliverBy).toBeNull();
    k = makeTestKit();
    k.ai.answers.push(good({ deliver_by: "2026-12-19T19:00:00+05:00" }));
    r = await ask(k);
    expect(r.deliverBy).toBe(Date.parse("2026-12-19T19:00:00+05:00") / 1000);
  });

  it("rejects a bad or invented @username, and asks in the user's language", async () => {
    let k = makeTestKit();
    k.ai.answers.push(good({ asset_ref: "@bad" }));
    expect((await ask(k)).assetRef).toBeNull();
    k = makeTestKit();
    k.ai.answers.push(good({ asset_ref: "@other_channel" }));   // not in the text
    const d = await ask(k, TEXT, "ru");
    expect(d.assetRef).toBeNull();
    expect(d.missing).toEqual(["Какой канал (@имя)?"]);
  });

  it("keeps the model's own questions when all fields are valid", async () => {
    const k = makeTestKit();
    k.ai.answers.push(good({ missing: ["Is the channel public?"] }));
    expect((await ask(k)).missing).toEqual(["Is the channel public?"]);
  });

  it("retries junk once, then returns an all-missing draft", async () => {
    const k = makeTestKit();
    k.ai.answers.push("blah", "blah");
    const d = await ask(k);
    expect(k.ai.prompts).toHaveLength(2);
    expect(d.kind).toBeNull();
    expect(d.missing.length).toBe(5);
    expect(all<any>(k.ctx.db, "SELECT ok FROM ai_runs")[0].ok).toBe(0);
  });

  it("FakeOverpay drafts pass the validator", async () => {
    const k = makeTestKit();
    k.ctx.ai = createFakeOverpay();
    const d = await ask(k, "Продаю @demo_channel за 0,05 ZEC, передам до 20:00 сегодня", "ru");
    expect(d).toMatchObject({ kind: "tg_channel", assetRef: "@demo_channel", priceZat: 5_000_000, acceptance: "bot_owner_check", missing: [], costCents: 0 });
    expect(d.deliverBy).toBe(Date.parse("2026-12-19T20:00:00+05:00") / 1000);
    const e = await ask(k, "I will design a logo for 0.02 ZEC, tomorrow", "en");
    expect(e).toMatchObject({ kind: "service", priceZat: 2_000_000, acceptance: "buyer_confirms", missing: [] });
    const f = await ask(k, "I will design a logo", "en");
    expect(f.missing.length).toBe(2);
  });
});

// ------------------------------------------------------------------ AI cost per deal (G9a)

/** Answers like createOverpay: charged cents (run 6 of the live log: 0.335 ¢) and a usage report. */
function paidAi(answers: { text: string; completion?: number }[]) {
  const reqs: AiRequest[] = [];
  return {
    reqs,
    port: {
      simulated: false,
      async complete(p: AiRequest): Promise<AiCompletion> {
        reqs.push(p);
        const a = answers.shift() ?? { text: "{}" };
        const max = p.maxTokens ?? 4000;
        const out: AiCompletionWithUsage = { text: a.text, chargedCents: 0.335, model: "openai/gpt-5-mini", simulated: false,
          usage: { promptTokens: 600, completionTokens: a.completion ?? 1300, reasoningTokens: 900, totalTokens: 600 + (a.completion ?? 1300), maxTokens: max } };
        return out;
      },
      async creditCents() { return 400; },
    },
  };
}

function insertDeal(k: ReturnType<typeof makeTestKit>, terms: Record<string, unknown>, feeZat = 50_000): number {
  const now = k.ctx.clock.now();
  return run(k.ctx.db,
    `INSERT INTO deals(seller_token, buyer_token, kind, terms_json, price_zat, fee_zat, created_by, addr_index, address, status, funded_zat, created_at, updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    `st${Math.random()}`, `bt${Math.random()}`, String(terms.kind), JSON.stringify(terms), Number(terms.priceZat), feeZat, "seller",
    5000 + Math.floor(Math.random() * 1e6), "utest1escrowaddr", "offered", 0, now, now).lastId;
}

describe("deal terms: tokens and AI cost per deal", () => {
  it("records the tokens of each draft and returns its ai_runs id", async () => {
    const k = makeTestKit();
    const ai = paidAi([{ text: good() }]);
    k.ctx.ai = ai.port;
    const d = await ask(k);
    expect(d.usage).toEqual({ promptTokens: 600, completionTokens: 1300, reasoningTokens: 900, totalTokens: 1900, maxTokens: 4000 });
    const row = all<{ id: number; output_json: string; cost_cents: number }>(k.ctx.db, "SELECT id, output_json, cost_cents FROM ai_runs")[0]!;
    expect(d.aiRunId).toBe(row.id);
    expect(JSON.parse(row.output_json).usage.completionTokens).toBe(1300);
    expect(JSON.parse(row.output_json).aiRunId).toBeUndefined();
    expect(row.cost_cents).toBe(0.335);
  });

  it("run 5's failure: a cut-off terms answer is asked again with twice the room", async () => {
    const k = makeTestKit();
    const ai = paidAi([{ text: "", completion: 4000 }, { text: good() }]);
    k.ctx.ai = ai.port;
    const d = await ask(k);
    expect(d.priceZat).toBe(5_000_000);
    expect(ai.reqs.map((r) => r.maxTokens)).toEqual([undefined, 2 * MAX_TOKENS.deal_terms!]);
    expect(d.costCents).toBeCloseTo(0.67, 4);
  });

  it("links every draft of a conversation (failed ones too) to the deal it led to, and sums cost and tokens", async () => {
    const k = makeTestKit();
    k.ctx.ai = paidAi([{ text: good({ price_zec: null }) }, { text: good() }]).port;
    const first = await draftDealTerms(k.ctx, { text: "I sell @demo_channel", role: "seller", lang: "en" });
    const d = await draftDealTerms(k.ctx, { text: TEXT, role: "seller", lang: "en" });
    const terms = { kind: d.kind, assetRef: d.assetRef, what: d.what, priceZat: d.priceZat, deliverBy: d.deliverBy, acceptance: d.acceptance, lang: "en" };
    const dealId = insertDeal(k, terms);
    run(k.ctx.db, "INSERT INTO rates(date, pair, value_micros, source, fetched_at) VALUES ('2026-12-01', 'ZECUSD', 500000000, 'test', 0)");
    recordDealAiRuns(k.ctx, dealId, [first.aiRunId, d.aiRunId]);              // what the bot does after createDeal
    recordDealAiRuns(k.ctx, dealId, [d.aiRunId]);                             // twice changes nothing
    expect(all<{ key: string; value: string }>(k.ctx.db, "SELECT key, value FROM kv WHERE key LIKE 'terms_runs:%'"))
      .toEqual([{ key: `terms_runs:deal:${dealId}`, value: `${first.aiRunId},${d.aiRunId}` }]);   // ids only, nothing about the user
    expect(dealAiCost(k.ctx, dealId)).toEqual({
      dealId, linked: "recorded", runs: 2, costCents: 0.67, promptTokens: 1200, completionTokens: 2600, reasoningTokens: 1800,
      simulated: false, feeZat: 50_000, feeUsdCents: 25, aiShareOfFeePct: 2.7,
    });
  });

  it("a failure on the second call still records the first call's cost, then reads the terms without the AI", async () => {
    const k = makeTestKit();
    let n = 0;
    const paid = paidAi([{ text: "", completion: 4000 }]).port;
    k.ctx.ai = { ...paid, async complete(r: AiRequest) { if (++n === 2) throw new AppError("unavailable", "AI is unavailable"); return paid.complete(r); } };
    expect(await ask(k)).toMatchObject({ offline: true, priceZat: 5_000_000, aiRunId: 0 });
    const rows = all<{ cost_cents: number; ok: number; output_json: string }>(k.ctx.db, "SELECT cost_cents, ok, output_json FROM ai_runs");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ cost_cents: 0.335, ok: 0 });
    expect(JSON.parse(rows[0]!.output_json)).toMatchObject({ error: "unavailable", usage: { completionTokens: 4000 } });

    // A failure on the first call costs nothing and records nothing.
    const k2 = makeTestKit();
    k2.ctx.ai = { ...paid, async complete() { throw new Error("socket hang up"); } };
    expect((await ask(k2)).offline).toBe(true);
    expect(all(k2.ctx.db, "SELECT id FROM ai_runs")).toHaveLength(0);
  });

  describe("without the AI (Overpay down)", () => {
    const down = (k: ReturnType<typeof makeTestKit>) => { k.ctx.ai = { ...k.ctx.ai, simulated: false, async complete() { throw new AppError("unavailable", "AI request did not complete"); } }; return k; };
    const at = (iso: string) => Date.parse(iso) / 1000;

    it("reads a channel sale: @name, price and tomorrow's deadline; records no AI run", async () => {
      const k = down(makeTestKit()); // now = 2026-12-19 15:00 +05:00
      const d = await ask(k);
      expect(d).toMatchObject({ offline: true, kind: "tg_channel", assetRef: "@demo_channel", priceZat: 5_000_000, acceptance: "bot_owner_check", missing: [], aiRunId: 0, costCents: 0 });
      expect(d.deliverBy).toBe(at("2026-12-20T20:00:00+05:00"));
      expect(d.what).toBe("I sell @demo_channel");
      expect(all(k.ctx.db, "SELECT id FROM ai_runs")).toHaveLength(0);
    });

    it("reads a service with a deadline later today, and does not take 0.01 for a time", async () => {
      const d = await ask(down(makeTestKit()), "code review of a small Go service for 0.01 ZEC, delivered by 21:00");
      expect(d).toMatchObject({ kind: "service", what: "code review of a small Go service", priceZat: 1_000_000, acceptance: "buyer_confirms", missing: [] });
      expect(d.deliverBy).toBe(at("2026-12-19T21:00:00+05:00"));
    });

    it("reads Russian: a comma price and \"через 3 дня\"", async () => {
      const d = await ask(down(makeTestKit()), "дизайн логотипа за 0,02 ZEC, через 3 дня", "ru");
      expect(d).toMatchObject({ kind: "service", what: "дизайн логотипа", priceZat: 2_000_000, missing: [] });
      expect(d.deliverBy).toBe(at("2026-12-22T15:00:00+05:00"));
    });

    it("keeps a word ending in к whole, and rolls a passed time to tomorrow", async () => {
      const d = await ask(down(makeTestKit()), "урок 10:30, 0.01 ZEC", "ru");
      expect(d.what).toBe("урок");
      expect(d.deliverBy).toBe(at("2026-12-20T10:30:00+05:00"));
    });

    it("asks for what it cannot read, with the same checks as the AI path", async () => {
      const d = await ask(down(makeTestKit()), "logo design, by 16:00");   // no price; 16:00 is under the 4-hour minimum
      expect(d.priceZat).toBeNull();
      expect(d.deliverBy).toBeNull();
      expect(d.missing).toEqual(expect.arrayContaining(["What is the price in ZEC?", expect.stringContaining("By when?")]));
    });

    it("still refuses when the hourly AI budget is spent", async () => {
      const k = down(makeTestKit({ AI_MAX_CENTS_PER_HOUR: 0 }));
      await expect(ask(k)).rejects.toMatchObject({ code: "rate_limited" });
    });
  });

  it("without a link, matches the confirmed draft by its terms; with none, reports zero", async () => {
    const k = makeTestKit();
    k.ctx.ai = paidAi([{ text: good() }]).port;
    const d = await ask(k);
    const matched = insertDeal(k, { kind: d.kind, assetRef: d.assetRef, what: d.what, priceZat: d.priceZat, deliverBy: d.deliverBy, acceptance: d.acceptance, lang: "en" });
    const other = insertDeal(k, { kind: "service", assetRef: null, what: "Logo", priceZat: 2_000_000, deliverBy: d.deliverBy, acceptance: "buyer_confirms", lang: "en" });
    const all3 = dealAiCosts(k.ctx);
    expect(all3.get(matched)).toMatchObject({ linked: "matched", runs: 1, costCents: 0.335, feeUsdCents: null, aiShareOfFeePct: null });
    expect(all3.get(other)).toMatchObject({ linked: "none", runs: 0, costCents: 0, completionTokens: null });
    recordDealAiRuns(k.ctx, other, [d.aiRunId, -1]);
    expect(dealAiCost(k.ctx, other)).toMatchObject({ linked: "recorded", runs: 1 });
  });
});


// Made-up phrases from the word list, no checksum, no wallet behind them.
const WORDS = [...BIP39_EN];
const phrase = (n: number, from: number) => Array.from({ length: n }, (_, i) => WORDS[(from + i * 89) % WORDS.length]!);

describe("a seed phrase in a deal's description", () => {
  for (const n of [12, 18, 24]) {
    it(`stops ${n} words in any case, separator or line break, with no AI call and no record`, async () => {
      const k = makeTestKit();
      let calls = 0;
      k.ctx.ai.complete = async () => { calls++; throw new AppError("unavailable", "down"); };
      for (let from = 0; from < 2048; from += 211) {
        const p = phrase(n, from);
        for (const s of [
          p.join(" "), p.join(" ").toUpperCase(), p.map((w, i) => (i % 2 ? w.toUpperCase() : w)).join(" "), p.join("\n"), p.join("\r\n"), p.join("\n\n"),
          p.join("\t"), p.join(", "), p.join("-"), p.join(" / "), p.join("; "), p.map((w, i) => `${i + 1}. ${w}`).join("\n"),
        ]) {
          for (const text of [s, `${TEXT}\n${s}`, `${s}\n${TEXT}`]) {
            await expect(ask(k, text), text).rejects.toMatchObject({ code: "invalid", message: expect.stringContaining("seed phrase") });
          }
        }
      }
      expect(calls).toBe(0);
      expect(all(k.ctx.db, "SELECT * FROM ai_runs")).toEqual([]);
    });
  }

  it("stops a phrase that starts before the 1000-character cut or lies after it", async () => {
    const k = makeTestKit();
    let calls = 0;
    k.ctx.ai.complete = async () => { calls++; throw new AppError("unavailable", "down"); };
    for (const at of [960, 1500]) {
      const text = `${TEXT} `.repeat(40).slice(0, at) + " " + phrase(12, 5).join(" ");
      await expect(ask(k, text)).rejects.toMatchObject({ code: "invalid" });
    }
    expect(calls).toBe(0);
  });

  it("warns in the person's language and says it does not recognise every phrase", async () => {
    const k = makeTestKit();
    for (const [lang, words] of [["ru", ["не ушло", "не всегда"]], ["en", ["none of it was sent", "not recognise every"]], ["kk", ["жіберілген жоқ", "әрқашан тани бермеймін"]]] as const) {
      const e = await ask(k, phrase(12, 1).join(" "), lang).catch((x: AppError) => x) as AppError;
      for (const w of words) expect(e.message).toContain(w);
    }
  });

  it("lets ordinary descriptions through", async () => {
    for (const text of [
      TEXT,
      "I design a logo, three options and two rounds of changes, source files included, for 0.05 ZEC by tomorrow 20:00",
      "Sell my channel @demo_channel about travel, food and music, 1200 members, for 0.05 ZEC, handover in 3 days",
      "I will write ten short articles about coffee, sport, art and science for your blog, 0.05 ZEC, delivered in 5 days",
      "Video edit, photo edit, voice over, music and sound design for a one minute clip, 0.05 ZEC by 20:00",
      "Website: home page, shop page, contact form, mobile version, dark theme, basic SEO. 0.05 ZEC, in 7 days",
      "Продаю канал @demo_channel про дизайн, 1200 подписчиков, за 0,05 ZEC, передача завтра до 20:00",
      "Логотип, визитка и баннер для кофейни, исходники в Figma, 0.05 ZEC, за 3 дня",
      "Кофеханаға логотип пен баннер жасаймын, 0.05 ZEC, 3 күн ішінде",
      "prodam kanal pro dizayn i remont, 0.05 ZEC, peredacha zavtra do 20:00",
    ]) {
      const k = makeTestKit();
      k.ai.answers.push(good());
      await ask(k, text);
      expect(all(k.ctx.db, "SELECT * FROM ai_runs"), text).toHaveLength(1);
    }
  });
});

import { describe, expect, it } from "vitest";
import { makeTestKit } from "../src/testing.ts";
import { draftDealTerms } from "../src/terms.ts";
import { createFakeOverpay } from "../src/overpay.ts";
import { all } from "../src/db.ts";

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

import { describe, expect, it } from "vitest";
import { ApiError } from "@overpay/sdk";
import { createOverpay, createFakeOverpay, AI_INFERENCE_LISTING, MAX_TOKENS, looksCutOff, parseUsage, readPayment, usageOf, type AiRequest, type OverpayClientLike } from "../src/overpay.ts";
import { AppError } from "../src/common.ts";

function stubClient(over: Partial<OverpayClientLike> = {}) {
  const calls: any[] = [];
  const client: OverpayClientLike = {
    async placeAndPay(o) { calls.push(o); return { orderId: "o1", amountRedeemedCents: 2 }; },
    async stream() { return { order: { fulfillment_status: "delivered", delivered_content: JSON.stringify({ description: "{\"ok\":true}", model: "openai/gpt-5-mini", charged_cents: 1 }) } }; },
    wallet() { return { async coreBalanceCents() { return 250; } }; },
    ...over,
  };
  return { client, calls };
}
const mk = (client: OverpayClientLike) => createOverpay({ baseUrl: "https://example.test", token: "op_PLACEHOLDER", model: "openai/gpt-5-mini", maxCentsPerCall: 5, client });
const ask = (o: ReturnType<typeof mk>, maxCents = 50) => o.complete({ system: "S", user: "U", maxCents, kind: "esep" });

describe("createOverpay", () => {
  it("places one capped call on the inference listing and returns the charged cents", async () => {
    const { client, calls } = stubClient();
    const r = await ask(mk(client));
    expect(r).toEqual({ text: "{\"ok\":true}", chargedCents: 1, model: "openai/gpt-5-mini", simulated: false });
    expect(calls).toHaveLength(1);
    expect(calls[0].listingId).toBe(AI_INFERENCE_LISTING);
    expect(calls[0].authorizationCents).toBe(5);                 // per-call cap wins over maxCents 50
    expect(calls[0].buyerNote.messages).toEqual([{ role: "system", content: "S" }, { role: "user", content: "U" }]);
  });

  it("maps InsufficientCredits to 'AI credits are empty'", async () => {
    const err = ApiError.fromResponse(402, JSON.stringify({ error: "no credits", code: "insufficient_credits" }));
    const o = mk(stubClient({ async placeAndPay() { throw err; } }).client);
    await expect(ask(o)).rejects.toMatchObject({ code: "unavailable", message: "AI credits are empty" });
  });

  it("maps other failures to a safe error and never leaks details", async () => {
    const o = mk(stubClient({ async placeAndPay() { throw new Error("secret token op_123 failed"); } }).client);
    const e = await ask(o).catch((x) => x);
    expect(e).toBeInstanceOf(AppError);
    expect(e.message).toBe("AI is unavailable");
  });

  it("fails when the order is not delivered", async () => {
    const o = mk(stubClient({ async stream() { return { order: { fulfillment_status: "failed" } }; } }).client);
    await expect(ask(o)).rejects.toMatchObject({ code: "unavailable" });
  });

  it("retries once when the authorization is too low, within our own cap", async () => {
    let n = 0;
    const { client, calls } = stubClient({
      async stream() {
        n++;
        const body = n === 1 ? { error: true, reason_code: "authorization_too_low", required_authorization_cents: 4 } : { description: "x", charged_cents: 3 };
        return { order: { fulfillment_status: "delivered", delivered_content: JSON.stringify(body) } };
      },
    });
    const o = createOverpay({ baseUrl: "u", token: "t", model: "m", maxCentsPerCall: 5, client });
    expect((await o.complete({ system: "", user: "", maxCents: 2, kind: "esep" })).chargedCents).toBe(3);
    expect(calls.map((c) => c.authorizationCents)).toEqual([2, 4]);
  });

  it("does not exceed the cap on a higher requirement", async () => {
    const { client } = stubClient({
      async stream() { return { order: { fulfillment_status: "delivered", delivered_content: JSON.stringify({ error: true, reason_code: "authorization_too_low", required_authorization_cents: 50 }) } }; },
    });
    await expect(ask(mk(client))).rejects.toMatchObject({ code: "unavailable" });
  });

  it("reads the credit balance, null on failure", async () => {
    expect(await mk(stubClient().client).creditCents()).toBe(250);
    const bad = mk(stubClient({ wallet() { throw new Error("x"); } }).client);
    expect(await bad.creditCents()).toBeNull();
  });
});

describe("createOverpay: tokens and caps", () => {
  // The delivered_content of a live Esep call on 2026-12-19, usage shaped as Overpay forwards it (OpenAI style).
  const delivered = (usage: unknown, description = "{\"ok\":true}") => ({
    async stream() { return { order: { fulfillment_status: "delivered", delivered_content: JSON.stringify({ description, model: "openai/gpt-5-mini", charged_cents: 0.6396, usage }) } }; },
  });

  it("returns the tokens from the usage report, reasoning included", async () => {
    const { client } = stubClient(delivered({ prompt_tokens: 2210, completion_tokens: 2390, total_tokens: 4600, completion_tokens_details: { reasoning_tokens: 1408 } }));
    const r = await ask(mk(client));
    expect(r.chargedCents).toBe(0.6396);
    expect(usageOf(r)).toEqual({ promptTokens: 2210, completionTokens: 2390, reasoningTokens: 1408, totalTokens: 4600, maxTokens: MAX_TOKENS.esep });
    expect(looksCutOff(r)).toBe(false);
  });

  it("asks for the per-kind cap, or the caller's maxTokens within a ceiling", async () => {
    const { client, calls } = stubClient();
    const o = mk(client);
    await o.complete({ system: "", user: "", maxCents: 5, kind: "esep" });
    await o.complete({ system: "", user: "", maxCents: 5, kind: "deal_terms" });
    await o.complete({ system: "", user: "", maxCents: 5, kind: "esep", maxTokens: 16000 } as AiRequest);
    await o.complete({ system: "", user: "", maxCents: 5, kind: "esep", maxTokens: 999_999 } as AiRequest);
    expect(calls.map((c) => c.buyerNote.max_tokens)).toEqual([8000, 4000, 16000, 16000]);
  });

  it("run 1 (2026-12-19 12:27 UTC): an answer that used every token is seen as cut off", async () => {
    const { client } = stubClient(delivered({ prompt_tokens: 2100, completion_tokens: 8000, completion_tokens_details: { reasoning_tokens: 8000 } }, ""));
    const r = await ask(mk(client));
    expect(r.text).toBe("");
    expect(looksCutOff(r)).toBe(true);
  });

  it("keeps extra buyer_note fields for experiments but never lets them replace model, messages or max_tokens", async () => {
    const { client, calls } = stubClient();
    const o = createOverpay({ baseUrl: "u", token: "t", model: "openai/gpt-5-mini", maxCentsPerCall: 5, client,
      noteExtra: { reasoning_effort: "low", model: "~anthropic/claude-opus-latest", max_tokens: 1, messages: [] } });
    await o.complete({ system: "S", user: "U", maxCents: 5, kind: "esep" });
    expect(calls[0].buyerNote).toEqual({ reasoning_effort: "low", model: "openai/gpt-5-mini", max_tokens: 8000,
      messages: [{ role: "system", content: "S" }, { role: "user", content: "U" }] });
  });

  it("parses Anthropic-style usage and ignores junk", () => {
    expect(parseUsage({ input_tokens: 10, output_tokens: 5 }, 100)).toEqual({ promptTokens: 10, completionTokens: 5, reasoningTokens: null, totalTokens: 15, maxTokens: 100 });
    expect(parseUsage("x", 100)).toBeUndefined();
    expect(parseUsage({ prompt_tokens: -1, completion_tokens: "9" }, null)).toEqual({ promptTokens: null, completionTokens: null, reasoningTokens: null, totalTokens: null, maxTokens: null });
  });

  it("reads the balance and allowance of a paid order or a 402, wherever they sit", () => {
    expect(readPayment({ data: { id: "o" }, payment: { status: "fully_paid", balance_cents: 412.5, allowance_left_cents: 90, resets_at: "2026-12-20T00:00:00Z" } }, 1_000_000))
      .toEqual({ balanceCents: 412.5, allowanceLeftCents: 90, resetsAt: "2026-12-20T00:00:00Z", at: 1000 });
    expect(readPayment({ error: "spend limit", code: "spend_limit_reached", remaining_cents: 0, resets_at: "2026-12-20T00:00:00Z" }, 0))
      .toMatchObject({ allowanceLeftCents: 0, balanceCents: null });
    expect(readPayment({ data: { id: "o" }, payment: { status: "fully_paid" } })).toBeNull();
    expect(readPayment("nope")).toBeNull();
  });
});

describe("createFakeOverpay", () => {
  it("is simulated, free and deterministic", async () => {
    const f = createFakeOverpay();
    const a = await f.complete({ system: "", user: JSON.stringify({ text: "x for 0.05 ZEC", lang: "en", today: "2026-12-19T15:00:00+05:00" }), maxCents: 5, kind: "deal_terms" });
    const b = await f.complete({ system: "", user: JSON.stringify({ text: "x for 0.05 ZEC", lang: "en", today: "2026-12-19T15:00:00+05:00" }), maxCents: 5, kind: "deal_terms" });
    expect(a).toEqual(b);
    expect(a).toMatchObject({ chargedCents: 0, simulated: true });
    expect(f.simulated).toBe(true);
    expect(await f.creditCents()).toBe(5000);
    expect((await f.complete({ system: "", user: "", maxCents: 1, kind: "dispute_summary" })).text).toBe("{}");
  });
});

import { describe, expect, it } from "vitest";
import { ApiError } from "@overpay/sdk";
import { createOverpay, createFakeOverpay, AI_INFERENCE_LISTING, type OverpayClientLike } from "../src/overpay.ts";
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

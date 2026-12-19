// One real Overpay inference call that prints the raw order fields (never the token).
// Run from packages/core: node --env-file=../../.env.live --import tsx scripts/overpay-probe.ts
import { Client } from "@overpay/sdk";
import { AI_INFERENCE_LISTING } from "../src/overpay.ts";

const token = process.env.OVERPAY_TOKEN;
if (!token) throw new Error("OVERPAY_TOKEN is empty");
const client = new Client({ baseUrl: process.env.OVERPAY_BASE_URL || "https://overpay.com", token });
const before = await client.wallet().coreBalanceCents();
const paid = await client.placeAndPay({
  listingId: AI_INFERENCE_LISTING,
  buyerNote: {
    model: process.env.OVERPAY_MODEL || "openai/gpt-5-mini",
    messages: [
      { role: "system", content: "Reply with JSON only: {\"ok\":true,\"word\":\"<one word>\"}" },
      { role: "user", content: "Say hello in Kazakh." },
    ],
    max_tokens: 300,
  },
  authorizationCents: 5,
} as never);
console.log("paid keys:", Object.keys(paid), "redeemed:", (paid as { amountRedeemedCents?: unknown }).amountRedeemedCents);
let deltas = "";
const done = await client.stream((paid as { orderId: string }).orderId, (d: string) => { deltas += d; });
const o = (done as { order: Record<string, unknown> }).order;
console.log("order keys:", Object.keys(o).join(","));
for (const k of ["fulfillment_error","rejection","delivered_content_type","captured_cents","released_cents","settled_amount_cents"]) console.log(k + ":", JSON.stringify(o[k]));
console.log("fulfillment_status:", o.fulfillment_status);
console.log("delivered_content:", String(o.delivered_content).slice(0, 1500));
console.log("stream deltas:", deltas.slice(0, 600));
console.log("credits before/after:", before, await client.wallet().coreBalanceCents());

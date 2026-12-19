// Overpay client (@overpay/sdk 0.0.2) and FakeOverpay. Owner: W-AI. Spec: research/overpay.md §5, architecture.md §8.4.
import type { OverpayPort } from "./ports.ts";

export function createOverpay(opts: { baseUrl: string; token: string; model: string; maxCentsPerCall: number }): OverpayPort { throw new Error("not implemented"); }

/** DEMO_MODE and CI: deterministic answers shaped like the real ones, chargedCents 0, simulated = true. */
export function createFakeOverpay(): OverpayPort { throw new Error("not implemented"); }

// Real zecd JSON-RPC client (watch-only or spending wallet). Owner: W-ZECD.
// Spec: research/zcash-payment-stack.md §3 and raw/ecosystem/zecd.txt in the context repo.
import type { ZecdClient } from "./ports.ts";

export interface ZecdOptions { url: string; user: string; password: string; account: number; network: "testnet" | "mainnet"; fetch?: typeof fetch; timeoutMs?: number }

export function createZecdClient(opts: ZecdOptions): ZecdClient { throw new Error("not implemented"); }

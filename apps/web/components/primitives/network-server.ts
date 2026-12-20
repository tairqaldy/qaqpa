// Server side of <NetworkProvider>: the root layout reads the public health once per request (memoized
// per process for 20 seconds, 300 ms budget) and hands it to the client, so the first HTML already has
// the right coin unit (TAZ or ZEC) and the demo banner, with no layout shift after hydration.
// Only the public GET /api/health (network and ok flags, never balances). Server components only.

import type { PublicHealthDTO } from "@/lib/dto";
import { USE_MOCKS } from "@/lib/config";

const API_ORIGIN = (process.env.API_ORIGIN || `http://${process.env.API_HOST || "127.0.0.1"}:${process.env.API_PORT || "3101"}`).replace(/\/+$/, "");
// 20 s, under one testnet block (about 26 s): the landing's proof strip prints zecd.height from this in its
// first HTML, so it must stay within a block of the chain. The API is local; a miss costs one fast fetch.
const TTL_MS = 20_000;
const BUDGET_MS = 300;

let memo: { at: number; h: PublicHealthDTO } | null = null;
let inflight: Promise<PublicHealthDTO | null> | null = null;

async function load(): Promise<PublicHealthDTO | null> {
  try {
    const res = await fetch(`${API_ORIGIN}/api/health`, { cache: "no-store", signal: AbortSignal.timeout(BUDGET_MS) });
    // 503 still carries the health JSON: the bot or a job is stale (bot.ok or jobs.ok false), the rest is accurate.
    if (!res.ok && res.status !== 503) return memo?.h ?? null;
    const h = (await res.json()) as PublicHealthDTO;
    if (!h || (h.network !== "testnet" && h.network !== "mainnet")) return memo?.h ?? null;
    memo = { at: performance.now(), h };
    return h;
  } catch {
    // API down or slow: the client asks /api/health itself (NetworkProvider), nothing breaks.
    return memo?.h ?? null;
  }
}

/**
 * The public health for the first render, or null when the API didn't answer within 300 ms.
 * Call it after request data (headers, cookies) so the fetch runs at request time, not in a prerender.
 */
export async function getServerHealth(): Promise<PublicHealthDTO | null> {
  if (USE_MOCKS) {
    const mock = await import("@/lib/mock-server");
    return mock.getHealth();
  }
  // performance.now(): a monotonic clock for the TTL (and no wall-clock read in a prerender)
  if (memo && performance.now() - memo.at < TTL_MS) return memo.h;
  inflight ??= load().finally(() => {
    inflight = null;
  });
  return inflight;
}

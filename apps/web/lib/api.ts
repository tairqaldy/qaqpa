// The one place the web talks to the backend. Endpoints: spec/architecture.md §7.1 and deals.md §9.
// With NEXT_PUBLIC_USE_MOCKS=1 every call is answered by lib/mock-server.ts from apps/web/mocks,
// which fails the same way the server does (404 for routes the server doesn't have).

import type {
  CreatePassResponse,
  DealDTO,
  DealForgetResponse,
  HealthDTO,
  LedgerRowDTO,
  PassDTO,
  PlanDTO,
  PublicHealthDTO,
  QuoteDTO,
  SummaryDTO,
} from "./dto";
import type { AdminCreditsDTO, AdminDealRow, EsepPayload, EsepRun } from "./view-types";
import { USE_MOCKS } from "./config";
type Mock = typeof import("./mock-server");
import { getAdminToken, noteAdminRefused } from "./admin-token";

export type ApiErrorCode = "not_found" | "rate_limited" | "invalid" | "conflict" | "unavailable" | "unauthorized" | "too_large";

export interface NewPlanInput {
  slug: string;
  title: string;
  priceKzt: string; // "2000.00"
  periodDays: number | null;
  graceDays: number;
  maxPeriods: number;
  chatId?: string; // default: the server's TELEGRAM_CHANNEL_ID
}

export class ApiError extends Error {
  constructor(public code: ApiErrorCode, message: string, public status: number) {
    super(message);
  }
}

const MOCK_LATENCY_MS = 200;
/** The mock server is loaded on demand, so production bundles don't carry it or the fixtures. */
async function fromMock<T>(fn: (mock: Mock) => T): Promise<T> {
  const [mock] = await Promise.all([import("./mock-server"), new Promise((r) => setTimeout(r, MOCK_LATENCY_MS))]);
  try {
    return fn(mock);
  } catch (e) {
    if (e instanceof Error && e.name === "MockNotFound") throw new ApiError("not_found", e.message || "Not found", 404);
    if (e instanceof Error && e.message === "conflict") throw new ApiError("conflict", "That already exists.", 409);
    // A refusal with the server's own code, words and status (forget: 401 and 409).
    if (e instanceof Error && e.name === "MockRefused") {
      const r = e as Error & { code: ApiErrorCode; status: number };
      throw new ApiError(r.code, r.message, r.status);
    }
    throw new ApiError("unavailable", "Mock failed.", 500);
  }
}

async function http<T>(path: string, init: RequestInit & { admin?: boolean; token?: string } = {}): Promise<T> {
  const { admin, token, ...rest } = init;
  const headers = new Headers(rest.headers);
  if (rest.body && !headers.has("content-type")) headers.set("content-type", "application/json");
  if (admin) {
    const t = token ?? getAdminToken();
    // No token, no request: a token-less admin call would only count as a failed login on the server.
    if (!t) throw new ApiError("unauthorized", "Sign in again.", 401);
    headers.set("authorization", `Bearer ${t}`);
  }
  let res: Response;
  try {
    res = await fetch(path, { ...rest, headers, cache: "no-store" });
  } catch {
    throw new ApiError("unavailable", "Can't reach the server. Check your connection.", 0);
  }
  if (res.status === 204) return undefined as T;
  if (!res.ok) {
    let code: ApiErrorCode = res.status === 401 || res.status === 403 ? "unauthorized" : res.status === 404 ? "not_found" : "unavailable";
    let message = `Request failed (${res.status}).`;
    try {
      const body = (await res.json()) as { error?: { code?: ApiErrorCode; message?: string } };
      if (body.error?.code) code = body.error.code;
      if (body.error?.message) message = body.error.message;
    } catch {}
    if (admin && !token && code === "unauthorized") noteAdminRefused();
    throw new ApiError(code, message, res.status);
  }
  return (await res.json()) as T;
}

const enc = encodeURIComponent;

export const api = {
  // ---------- passes (public)
  getPass: (token: string) => (USE_MOCKS ? fromMock((m) => m.getPass(token)) : http<PassDTO>(`/api/passes/${enc(token)}`)),

  /** A new pass for a plan (the /start practice pass, join links). Returns { token, url }. */
  createPass: (planSlug: string, periods?: number) =>
    USE_MOCKS
      ? fromMock((m) => m.createPass(planSlug))
      : http<CreatePassResponse>(`/api/passes`, { method: "POST", body: JSON.stringify(periods ? { planSlug, periods } : { planSlug }) }),

  /** Public plan list (GET /api/plans): slugs, prices, periods. */
  plans: () => (USE_MOCKS ? fromMock((m) => m.getPlans()) : http<PlanDTO[]>(`/api/plans`)),

  /** New quote for N periods (F-PASS-7). The server returns the quote alone, not the whole pass. */
  requestQuote: (token: string, periods: number) =>
    USE_MOCKS
      ? fromMock((m) => m.quotePass(token, periods))
      : http<QuoteDTO>(`/api/passes/${enc(token)}/quote`, { method: "POST", body: JSON.stringify({ periods }) }),

  /**
   * DEMO_MODE only (F-DEMO-1): POST /api/demo/simulate { token, zec? }. Without `zec` the server pays what is owed.
   * "Simulate underpayment" passes a `fraction` < 1 and `owedZat` (PassDTO.remaining.zat, else quote.zat): the real
   * server then gets that share as `zec` and leaves the pass partial (F-PASS-5); the mock takes the fraction itself.
   */
  simulatePayment: (token: string, fraction = 1, owedZat?: string) => {
    if (USE_MOCKS) return fromMock((m) => m.simulatePass(token, fraction));
    const zec = owedZat ? underpayZec(owedZat, fraction) : null;
    // An underpayment of nothing would be a full payment without `zec`: refuse it rather than pay in full.
    if (fraction < 1 && !zec) return Promise.reject(new ApiError("invalid", "Too little is owed to pay part of it.", 400));
    return http<{ txid: string }>(`/api/demo/simulate`, { method: "POST", body: JSON.stringify(zec ? { token, zec } : { token }) });
  },

  /**
   * POST /api/passes/:token/forget ("Delete my data", PRIV-6): 204, and 204 again for a link already forgotten;
   * 401 unauthorized for a pass a Telegram account holds (delete it in the bot: /forget); 409 conflict while the
   * pass gives access (lifetime too) or a payment to it is confirming; 404 unknown.
   */
  forgetPass: (token: string) =>
    USE_MOCKS ? fromMock((m) => m.forgetPass(token)) : http<void>(`/api/passes/${enc(token)}/forget`, { method: "POST" }),

  // ---------- deals (public, each side has its own token)
  getDeal: (token: string) => (USE_MOCKS ? fromMock((m) => m.getDeal(token)) : http<DealDTO>(`/api/deals/${enc(token)}`)),

  /**
   * POST /api/deals/:token/forget ("Delete my data" for this side of a finished deal, PRIV-6): 200
   * { dealId, role, already, refundAddressKept }, the same again with already: true for a link already forgotten;
   * 401 unauthorized for a side a Telegram account holds (delete it in the bot: /forget); 409 conflict while the deal
   * is open, or a payout or refund of it is still on its way; 404 unknown.
   */
  forgetDeal: (token: string) =>
    USE_MOCKS
      ? fromMock((m) => m.forgetDeal(token))
      : http<DealForgetResponse>(`/api/deals/${enc(token)}/forget`, { method: "POST" }),

  simulateDeal: (token: string, step: "payment" | "transfer") =>
    USE_MOCKS
      ? fromMock((m) => m.simulateDeal(token, step))
      : http<unknown>(`/api/demo/deals/${enc(token)}/simulate`, { method: "POST", body: JSON.stringify({ step }) }),

  // ---------- health (public: ok flags and network only, never balances)
  // 503 still carries the health JSON (the bot or a job is stale): read it as data, not as an error.
  getHealth: () => (USE_MOCKS ? fromMock((m) => m.getHealth()) : fetch(`/api/health`, { cache: "no-store" }).then((r) => {
    if (!r.ok && r.status !== 503) throw new ApiError("unavailable", `Request failed (${r.status}).`, r.status);
    return r.json() as Promise<PublicHealthDTO>;
  }, () => { throw new ApiError("unavailable", "Can't reach the server. Check your connection.", 0); })),

  // ---------- creator / operator (Bearer ADMIN_TOKEN, F-DASH-1)
  admin: {
    /** Balances and the Overpay credit (GET /api/admin/health). */
    health: () => (USE_MOCKS ? fromMock((m) => m.getAdminHealth()) : http<HealthDTO>(`/api/admin/health`, { admin: true })),
    /** Overpay credits: balance, the allowance top-up address, AI spend against deal fees (GET /api/admin/credits). */
    credits: () => (USE_MOCKS ? fromMock((m) => m.getAdminCredits()) : http<AdminCreditsDTO>(`/api/admin/credits`, { admin: true })),
    /**
     * Sign-in check: one admin GET (the plan list: a plain DB read, no zecd or Overpay call) with a token
     * that is not stored yet. Throws ApiError "unauthorized"
     * for a wrong token (or a server without ADMIN_TOKEN) and "rate_limited" with the server's message.
     */
    verifyToken: (token: string) =>
      USE_MOCKS ? fromMock(() => undefined) : http<PlanDTO[]>(`/api/admin/plans`, { admin: true, token }).then(() => undefined),
    summary: (month: string) =>
      USE_MOCKS ? fromMock((m) => m.getSummary(month)) : http<SummaryDTO>(`/api/admin/summary?month=${enc(month)}`, { admin: true }),
    /** Both dates are required by the server (YYYY-MM-DD, inclusive). Rows come oldest first. */
    ledger: (from: string, to: string) =>
      USE_MOCKS
        ? fromMock((m) => m.getLedger())
        : http<LedgerRowDTO[]>(`/api/admin/ledger?${new URLSearchParams({ from, to })}`, { admin: true }),
    plans: () => (USE_MOCKS ? fromMock((m) => m.getPlans()) : http<PlanDTO[]>(`/api/admin/plans`, { admin: true })),
    /** Body as apps/server validates it: price as a tenge string, period in days or null for lifetime. */
    createPlan: (input: NewPlanInput) =>
      USE_MOCKS
        ? fromMock((m) => m.createPlan(input))
        : http<PlanDTO>(`/api/admin/plans`, { method: "POST", body: JSON.stringify(input), admin: true }),
    deals: () => (USE_MOCKS ? fromMock((m) => m.getAdminDeals()) : http<AdminDealRow[]>(`/api/admin/deals`, { admin: true })),
    esepPayload: (p: { from: string; to: string; regime: string; lang: string }) =>
      USE_MOCKS
        ? fromMock((m) => m.getEsepPayload(p))
        : http<EsepPayload>(`/api/admin/esep/payload?${new URLSearchParams(p)}`, { admin: true }),
    esepReport: (p: { from: string; to: string; regime: string; lang: string }) =>
      USE_MOCKS
        ? fromMock((m) => m.getEsepRun(p))
        : http<EsepRun>(`/api/admin/esep/report`, { method: "POST", body: JSON.stringify(p), admin: true }),
    /** CSV text for download (F-ESEP-5). */
    exportCsv: async (from: string, to: string) => {
      if (USE_MOCKS) return fromMock((m) => m.ledgerCsv());
      const t = getAdminToken();
      if (!t) throw new ApiError("unauthorized", "Sign in again.", 401);
      const res = await fetch(`/api/admin/export.csv?${new URLSearchParams({ from, to })}`, {
        headers: { authorization: `Bearer ${t}` },
        cache: "no-store",
      });
      if (!res.ok) {
        if (res.status === 401) noteAdminRefused();
        throw new ApiError(res.status === 401 ? "unauthorized" : "unavailable", "Export failed.", res.status);
      }
      return res.text();
    },
  },
};

/**
 * The amount "Simulate underpayment" sends to a real demo server: `fraction` of what is owed (the rest after an
 * earlier underpayment, else the quote), in whole zatoshi, as the ZEC string the demo route takes (at most 8
 * decimals). Null when nothing is owed or the amount would round to 0.
 */
export function underpayZec(owedZat: string, fraction: number): string | null {
  if (!/^\d+$/.test(owedZat) || !(fraction > 0 && fraction < 1)) return null;
  const zat = (BigInt(owedZat) * BigInt(Math.round(fraction * 1000))) / BigInt(1000);
  if (zat <= BigInt(0)) return null;
  const whole = zat / BigInt(100_000_000);
  const frac = (zat % BigInt(100_000_000)).toString().padStart(8, "0").replace(/0+$/, "");
  return frac ? `${whole}.${frac}` : whole.toString();
}

// The one place the web talks to the backend. Endpoints: spec/architecture.md §7.1 and deals.md §9.
// With NEXT_PUBLIC_USE_MOCKS=1 every call is answered by lib/mock-server.ts from apps/web/mocks.

import type { DealDTO, HealthDTO, LedgerRowDTO, PassDTO, PlanDTO, QuoteDTO, SummaryDTO } from "./dto";
import type { AdminDealRow, EsepPayload, EsepRun } from "./view-types";
import { USE_MOCKS } from "./config";
type Mock = typeof import("./mock-server");
import { getAdminToken } from "./admin-token";

export type ApiErrorCode = "not_found" | "rate_limited" | "invalid" | "conflict" | "unavailable" | "unauthorized";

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
    if (e instanceof Error && e.name === "MockNotFound") throw new ApiError("not_found", "Nothing at this link.", 404);
    if (e instanceof Error && e.message === "conflict") throw new ApiError("conflict", "That already exists.", 409);
    throw new ApiError("unavailable", "Mock failed.", 500);
  }
}

async function http<T>(path: string, init: RequestInit & { admin?: boolean } = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has("content-type")) headers.set("content-type", "application/json");
  if (init.admin) {
    const t = getAdminToken();
    if (t) headers.set("authorization", `Bearer ${t}`);
  }
  let res: Response;
  try {
    res = await fetch(path, { ...init, headers, cache: "no-store" });
  } catch {
    throw new ApiError("unavailable", "Can't reach the server. Check your connection.", 0);
  }
  if (res.status === 204) return undefined as T;
  if (!res.ok) {
    if (res.status === 401 || res.status === 403) throw new ApiError("unauthorized", "Sign in again.", res.status);
    let code: ApiErrorCode = "unavailable";
    let message = `Request failed (${res.status}).`;
    try {
      const body = (await res.json()) as { error?: { code?: ApiErrorCode; message?: string } };
      if (body.error?.code) code = body.error.code;
      if (body.error?.message) message = body.error.message;
    } catch {}
    throw new ApiError(code, message, res.status);
  }
  return (await res.json()) as T;
}

const enc = encodeURIComponent;

export const api = {
  // ---------- passes (public)
  getPass: (token: string) => (USE_MOCKS ? fromMock((m) => m.getPass(token)) : http<PassDTO>(`/api/passes/${enc(token)}`)),

  /** New quote for N periods (F-PASS-7). The server returns the quote alone, not the whole pass. */
  requestQuote: (token: string, periods: number) =>
    USE_MOCKS
      ? fromMock((m) => m.quotePass(token, periods))
      : http<QuoteDTO>(`/api/passes/${enc(token)}/quote`, { method: "POST", body: JSON.stringify({ periods }) }),

  /** DEMO_MODE only (F-DEMO-1). `fraction` < 1 is a mock-only underpayment helper. */
  simulatePayment: (token: string, fraction = 1) =>
    USE_MOCKS
      ? fromMock((m) => m.simulatePass(token, fraction))
      : http<{ txid: string }>(`/api/demo/simulate`, { method: "POST", body: JSON.stringify({ token }) }),

  forgetPass: (token: string) =>
    USE_MOCKS ? fromMock(() => undefined) : http<void>(`/api/passes/${enc(token)}/forget`, { method: "POST" }),

  // ---------- deals (public, each side has its own token)
  getDeal: (token: string) => (USE_MOCKS ? fromMock((m) => m.getDeal(token)) : http<DealDTO>(`/api/deals/${enc(token)}`)),

  simulateDeal: (token: string, step: "payment" | "transfer") =>
    USE_MOCKS
      ? fromMock((m) => m.simulateDeal(token, step))
      : http<unknown>(`/api/demo/deals/${enc(token)}/simulate`, { method: "POST", body: JSON.stringify({ step }) }),

  // ---------- health (public)
  getHealth: () => (USE_MOCKS ? fromMock((m) => m.getHealth()) : http<HealthDTO>(`/api/health`)),

  // ---------- creator / operator (Bearer ADMIN_TOKEN, F-DASH-1)
  admin: {
    summary: (month: string) =>
      USE_MOCKS ? fromMock((m) => m.getSummary()) : http<SummaryDTO>(`/api/admin/summary?month=${enc(month)}`, { admin: true }),
    /** Both dates are required by the server (YYYY-MM-DD, inclusive). */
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
      const res = await fetch(`/api/admin/export.csv?${new URLSearchParams({ from, to })}`, {
        headers: t ? { authorization: `Bearer ${t}` } : {},
        cache: "no-store",
      });
      if (!res.ok) throw new ApiError(res.status === 401 ? "unauthorized" : "unavailable", "Export failed.", res.status);
      return res.text();
    },
  },
};

// Esep for hire: the API calls of /esep and /esep/r/<token> (routes in apps/server/src/http/app.ts, logic in
// packages/core/src/reports.ts). Same error shape as lib/api.ts. With NEXT_PUBLIC_USE_MOCKS=1 (plain `next dev`) the
// calls are answered in the browser by ./mock.ts, as lib/api.ts does for the other pages.
import { ApiError, type ApiErrorCode } from "@/lib/api";
import { USE_MOCKS } from "@/lib/config";

export type ReportLang = "en" | "ru" | "kk";
export type ReportRegime = "self_employed" | "simplified" | "general";
export type ReportStatus = "awaiting" | "seen" | "partial" | "paid" | "running" | "done" | "failed" | "expired";

export interface ReportInfoDTO {
  testnet: boolean;
  demo: boolean;
  price: { zat: string; zec: string };
  maxRows: number;
  maxDays: number;
  keepDays: number;
  unpaidHours: number;
  maxCsvChars: number;
  maxZec: number;
}

export interface EsepReport {
  headline: string;
  summary: string;
  highlights: string[];
  tax: { base_kzt: number; tax_kzt: number; regime_label: string; explanation: string };
  flags: { level: "info" | "warn"; text: string }[];
  next_steps: string[];
  disclaimer: string;
}

export interface ReportOrderDTO {
  testnet: boolean;
  demo: boolean;
  number: number;
  status: ReportStatus;
  price: { zat: string; zec: string };
  paid: { zat: string; zec: string };
  pay: { zat: string; zec: string; address: string; uri: string; memo: string } | null;
  period: { from: string; to: string };
  regime: ReportRegime;
  lang: ReportLang;
  rows: number;
  rowsZec: string | null;
  payments: { at: string; zec: string; confirmations: number; simulated: boolean }[];
  createdAt: string;
  deleteAt: string;
  keepDays: number;
  unpaidHours: number;
  paidAt: string | null;
  doneAt: string | null;
  deleted: boolean;
  payload: Record<string, unknown> | null;
  report: EsepReport | null;
  ai: { costCents: number; simulated: boolean; fallback: boolean; attempts: number } | null;
  /** "queued": paid, waiting its turn (rates loading or the hourly AI budget used up); "retrying": something failed and
   * the server tries again; "failed": it gave up. */
  problem: "queued" | "retrying" | "failed" | null;
}

async function http<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has("content-type")) headers.set("content-type", "application/json");
  let res: Response;
  try {
    res = await fetch(path, { ...init, headers, cache: "no-store", referrerPolicy: "no-referrer" });
  } catch {
    throw new ApiError("unavailable", "Can't reach the server. Check your connection.", 0);
  }
  if (!res.ok) {
    let code: ApiErrorCode = res.status === 404 ? "not_found" : res.status === 429 ? "rate_limited" : res.status === 413 ? "too_large" : "unavailable";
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
const mock = () => import("./mock");

export interface NewOrder { csv: string; regime: ReportRegime; lang: ReportLang; from: string; to: string }

export const esepApi = {
  info: () => (USE_MOCKS ? mock().then((m) => m.info()) : http<ReportInfoDTO>("/api/esep/info")),
  /** `csv` is the normalized "YYYY-MM-DD,amount" lines (csv.ts normalizedCsv), nothing else from the file. */
  createOrder: (b: NewOrder) => (USE_MOCKS ? mock().then((m) => m.createOrder(b))
    : http<{ token: string; number: number; url: string }>("/api/esep/orders", { method: "POST", body: JSON.stringify(b) })),
  getOrder: (token: string) => (USE_MOCKS ? mock().then((m) => m.getOrder(token)) : http<ReportOrderDTO>(`/api/esep/orders/${enc(token)}`)),
  /** DEMO_MODE only: a simulated payment of what is left to pay. */
  simulatePay: (token: string) => (USE_MOCKS ? mock().then((m) => m.simulatePay(token))
    : http<{ txid: string }>(`/api/demo/esep/${enc(token)}/pay`, { method: "POST" })),
};

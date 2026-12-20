"use client";

// The dashboard's data (flow spec §6 intro, §6.1, D10; job B1). One place decides where admin data comes from:
//   live    lib/api.ts with the creator's Bearer token (sessionStorage, lib/admin-token.ts);
//   sample  lib/fixtures/dash.ts and esep.ts, after 250 ms (so skeletons are exercised), with no network at all.
// Sample mode is the flag sessionStorage["qaqpa:sample"] = "1": set by "Look around with sample data" on the
// sign-in card, or by ?sample=1 on any /dashboard URL (the shell reads it once), and cleared by "Exit sample".
//
//   const { get, post, sample } = useAdminApi();                  // for actions: post.createPlan(…), get.csv(…)
//   const { data, error, loading, refresh } = useAdmin(({ get }) => Promise.all([get.summary(m), get.health()]));
//
// useAdmin(load) keeps its old signature and return shape: `load` may ignore its argument and call lib/api.ts
// itself, as the pages built before this file do (and ledger-reconcile.tsx). In sample mode those older loads run
// through a bridge: for the synchronous moment `load()` runs, api.admin's methods answer from the fixtures, then
// they are put back. So every tab renders sample numbers before its rebuild lands, and none of them can reach
// /api/admin/*. New code reads through the argument and needs no bridge. A 401 on a live call signs the creator
// out (the shell then shows sign-in with "You were signed out").

import { useCallback, useEffect, useSyncExternalStore } from "react";
import { api, ApiError, type ApiErrorCode, type NewPlanInput } from "@/lib/api";
import { getAdminToken, noteAdminRefused, setAdminToken } from "@/lib/admin-token";
import { USE_MOCKS } from "@/lib/config";
import type { AdminPayoutDTO, AdminPlanDTO, DealStatus, HealthDTO, LedgerRowDTO, PlanDTO, SummaryDTO } from "@/lib/dto";
import type { EsepParams } from "@/lib/esep";
import { usePoll } from "@/lib/use-poll";
import type { AdminCreditsDTO, AdminDealRow, EsepPayload, EsepRun, Form910 } from "@/lib/view-types";
import type { ReconcileDTO } from "./ledger-reconcile";

// ---------- what a page can ask for

/** A ledger row as the server sends it: LedgerRowDTO plus the note's pool and whether it came from a t-address. */
export type AdminLedgerRow = LedgerRowDTO & { pool?: string | null; transparentFunded?: boolean | null };

/** GET /api/admin/plans as the server sends it (AdminPlanDTO); activeMembers is absent from servers built before 20 Dec. */
export type AdminPlanRow = PlanDTO & Partial<Pick<AdminPlanDTO, "activeMembers">>;

/** POST /api/admin/deals/:id/resolve. `abandon_payout` marks a sent payout that never mined as failed. */
export type ResolveAction = "release" | "refund" | "retry_payout" | "abandon_payout";

/** The ledger CSV (amounts, dates, rates, pool) or the auditor's (date, txid, block height, pool, ZEC). */
export type CsvFormat = "ledger" | "auditor";

export interface AdminGet {
  /** GET /api/admin/summary?month=YYYY-MM */
  summary(month: string): Promise<SummaryDTO>;
  /** GET /api/admin/ledger?from&to (YYYY-MM-DD, inclusive), oldest first. */
  ledger(from: string, to: string): Promise<AdminLedgerRow[]>;
  /** GET /api/admin/health: zecd, the escrow wallet, Overpay. */
  health(): Promise<HealthDTO>;
  /** GET /api/admin/credits: Overpay credits and AI spend against Kepil fees. */
  credits(): Promise<AdminCreditsDTO>;
  /** GET /api/admin/plans: the plans that sell, each with its members now (activeMembers). */
  plans(): Promise<AdminPlanRow[]>;
  /** GET /api/admin/deals, newest first. */
  deals(): Promise<AdminDealRow[]>;
  /** GET /api/admin/esep/payload: exactly what Esep would send to the AI. */
  esepPayload(p: EsepParams): Promise<EsepPayload>;
  /** GET /api/admin/esep/form910: form 910.00 for a half-year, filled in by code. */
  form910(q: { year: number; half: 1 | 2; rateBps?: number }): Promise<Form910>;
  /** GET /api/admin/reconcile: the period's ledger against the watch-only wallet. */
  reconcile(q: { month: string } | { from: string; to: string }): Promise<ReconcileDTO>;
  /** GET /api/admin/export.csv?from&to[&format=auditor], as text. Sample mode has no txids: the auditor CSV is its header. */
  csv(from: string, to: string, format?: CsvFormat): Promise<string>;
}

export interface AdminPost {
  /** POST /api/admin/plans (activeMembers 0). A 400 reads "field: message" (slug, priceKzt…); a taken slug is a 409. */
  createPlan(input: NewPlanInput): Promise<AdminPlanRow>;
  /** POST /api/admin/esep/report: the AI draft (or the template when the AI fails twice). */
  esepReport(p: EsepParams): Promise<EsepRun>;
  /** POST /api/admin/deals/:id/resolve: the deal's admin row after the change. */
  resolveDeal(id: number, action: ResolveAction): Promise<AdminDealRow>;
}

export interface AdminApi {
  get: AdminGet;
  post: AdminPost;
  /** True in sample mode: every answer is a fixture, nothing is sent anywhere. */
  sample: boolean;
}

// ---------- sample mode (sessionStorage, this tab only)

export const SAMPLE_KEY = "qaqpa:sample";
const SAMPLE_EVENT = "qaqpa:sample";

function sampleInUrl(): boolean {
  return new URLSearchParams(window.location.search).get("sample") === "1";
}

function readSample(): boolean {
  try {
    return window.sessionStorage.getItem(SAMPLE_KEY) === "1" || sampleInUrl();
  } catch {
    return false;
  }
}

function subscribeSample(cb: () => void) {
  window.addEventListener(SAMPLE_EVENT, cb);
  return () => window.removeEventListener(SAMPLE_EVENT, cb);
}

/** True while the dashboard shows sample data. False on the server and during hydration. */
export function useSampleMode(): boolean {
  return useSyncExternalStore(subscribeSample, readSample, () => false);
}

/** Turn sample mode on or off for this tab. Off also forgets the plans and decisions made in the sample. */
export function setSampleMode(on: boolean) {
  try {
    if (on) window.sessionStorage.setItem(SAMPLE_KEY, "1");
    else window.sessionStorage.removeItem(SAMPLE_KEY);
  } catch {}
  if (!on) memory = freshMemory();
  window.dispatchEvent(new Event(SAMPLE_EVENT));
}

/** ?sample=1 → the flag (the shell calls this once when it mounts). True when the URL asked for it. */
export function takeSampleQuery(): boolean {
  if (!sampleInUrl()) return false;
  setSampleMode(true);
  return true;
}

/** "Exit sample": the flag goes, and so does ?sample=1, so a reload doesn't bring the sample back. */
export function exitSampleMode() {
  const url = new URL(window.location.href);
  if (url.searchParams.has("sample")) {
    url.searchParams.delete("sample");
    window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
  }
  setSampleMode(false);
}

// ---------- live: lib/api.ts, plus the admin routes it has no method for

/** api.admin as lib/api.ts made it, kept before the sample bridge ever swaps a method. */
type LegacyAdmin = typeof api.admin;
const LIVE_ADMIN: LegacyAdmin = { ...api.admin };

/** The same rules as lib/api.ts http(): no token, no request; the server's own error code and words. */
async function adminFetch(path: string, init: RequestInit = {}): Promise<Response> {
  if (USE_MOCKS) throw new ApiError("not_found", "Not in the mock data.", 404);
  const token = getAdminToken();
  if (!token) throw new ApiError("unauthorized", "Sign in again.", 401);
  const headers = new Headers(init.headers);
  headers.set("authorization", `Bearer ${token}`);
  if (init.body && !headers.has("content-type")) headers.set("content-type", "application/json");
  let res: Response;
  try {
    res = await fetch(path, { ...init, headers, cache: "no-store" });
  } catch {
    throw new ApiError("unavailable", "Can't reach the server. Check your connection.", 0);
  }
  if (res.ok) return res;
  let code: ApiErrorCode =
    res.status === 401 || res.status === 403
      ? "unauthorized"
      : res.status === 404
        ? "not_found"
        : res.status === 409
          ? "conflict"
          : res.status === 429
            ? "rate_limited"
            : res.status === 400
              ? "invalid"
              : "unavailable";
  let message = `Request failed (${res.status}).`;
  try {
    const body = (await res.json()) as { error?: { code?: ApiErrorCode; message?: string } };
    if (body.error?.code) code = body.error.code;
    if (body.error?.message) message = body.error.message;
  } catch {}
  if (code === "unauthorized") noteAdminRefused();
  throw new ApiError(code, message, res.status);
}

/** A refused token ends the session: the shell shows sign-in with "You were signed out". */
function live<A extends unknown[], R>(fn: (...args: A) => Promise<R>): (...args: A) => Promise<R> {
  return (...args) =>
    fn(...args).catch((e: unknown) => {
      if (e instanceof ApiError && e.code === "unauthorized") setAdminToken(null);
      throw e;
    });
}

const LIVE_GET: AdminGet = {
  summary: live((month: string) => LIVE_ADMIN.summary(month)),
  ledger: live((from: string, to: string) => LIVE_ADMIN.ledger(from, to) as Promise<AdminLedgerRow[]>),
  health: live(() => LIVE_ADMIN.health()),
  credits: live(() => LIVE_ADMIN.credits()),
  plans: live(() => LIVE_ADMIN.plans() as Promise<AdminPlanRow[]>),
  deals: live(() => LIVE_ADMIN.deals()),
  esepPayload: live((p: EsepParams) => LIVE_ADMIN.esepPayload(p)),
  form910: live(async (q: { year: number; half: 1 | 2; rateBps?: number }) => {
    if (USE_MOCKS) return (await import("@/lib/fixtures/esep")).form910For(q);
    const params = new URLSearchParams({ year: String(q.year), half: String(q.half), ...(q.rateBps ? { rateBps: String(q.rateBps) } : {}) });
    const res = await adminFetch(`/api/admin/esep/form910?${params}`);
    return (await res.json()) as Form910;
  }),
  reconcile: live(async (q: { month: string } | { from: string; to: string }) => {
    const res = await adminFetch(`/api/admin/reconcile?${new URLSearchParams(q)}`);
    return (await res.json()) as ReconcileDTO;
  }),
  csv: live(async (from: string, to: string, format: CsvFormat = "ledger") => {
    if (format === "ledger") return LIVE_ADMIN.exportCsv(from, to);
    const res = await adminFetch(`/api/admin/export.csv?${new URLSearchParams({ from, to, format })}`);
    return res.text();
  }),
};

const LIVE_POST: AdminPost = {
  createPlan: live((input: NewPlanInput) => LIVE_ADMIN.createPlan(input)),
  esepReport: live((p: EsepParams) => LIVE_ADMIN.esepReport(p)),
  resolveDeal: live(async (id: number, action: ResolveAction) => {
    const res = await adminFetch(`/api/admin/deals/${id}/resolve`, { method: "POST", body: JSON.stringify({ action }) });
    return (await res.json()) as AdminDealRow;
  }),
};

const LIVE_API: AdminApi = { get: LIVE_GET, post: LIVE_POST, sample: false };

// ---------- sample: the fixtures, loaded on demand (live bundles never carry them)

const SAMPLE_LATENCY_MS = 250;
/** Long enough for Esep's four-step loader to be read; the sample calls no AI. */
const SAMPLE_REPORT_MS = 1600;

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function fixtures(ms = SAMPLE_LATENCY_MS) {
  const [dash, esep] = await Promise.all([import("@/lib/fixtures/dash"), import("@/lib/fixtures/esep"), wait(ms)]);
  return { dash, esep };
}

/** What the visitor did inside the sample: new plans, dispute decisions, payouts retried. Forgotten when the sample ends. */
interface SampleMemory {
  plans: AdminPlanDTO[];
  statuses: Map<number, DealStatus>;
  payouts: Map<number, AdminPayoutDTO>;
}
const freshMemory = (): SampleMemory => ({ plans: [], statuses: new Map(), payouts: new Map() });
let memory = freshMemory();

const copy = <T>(v: T): T => structuredClone(v);
const invalid = (message: string) => new ApiError("invalid", message, 400);
const conflict = (message: string) => new ApiError("conflict", message, 409);

/** packages/core/src/ledger.ts csvCell */
function csvCell(v: string | number | null): string {
  const s = v === null ? "" : String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** The server's tenge string ("2000.00") in tiyn, or null when it isn't one. */
function kztToTiyn(kzt: string): number | null {
  const m = /^(\d{1,10})(?:\.(\d{1,2}))?$/.exec(kzt);
  return m ? Number(m[1]) * 100 + Number((m[2] ?? "").padEnd(2, "0")) : null;
}

const NO_PAYOUT: AdminPayoutDTO = { kind: null, status: "none", txid: null, abandonable: false };

/** A fixture deal with what the visitor decided in the sample laid over it. */
function sampleDeal(d: AdminDealRow): AdminDealRow {
  return { ...copy(d), status: memory.statuses.get(d.id) ?? d.status, payout: copy(memory.payouts.get(d.id) ?? d.payout ?? NO_PAYOUT) };
}

const SAMPLE_GET: AdminGet = {
  async summary(month) {
    const { dash } = await fixtures();
    return dash.summaryFor(month);
  },
  async ledger(from, to) {
    const { dash } = await fixtures();
    return dash.ledgerBetween(from, to);
  },
  async health() {
    const { dash } = await fixtures();
    return copy(dash.DASH_HEALTH);
  },
  async credits() {
    const { dash } = await fixtures();
    return copy(dash.DASH_CREDITS);
  },
  async plans() {
    const { dash } = await fixtures();
    return copy([...dash.DASH_PLANS, ...memory.plans]);
  },
  async deals() {
    const { dash } = await fixtures();
    return dash.DASH_DEALS.map((d) => sampleDeal(d));
  },
  async esepPayload(p) {
    const { esep } = await fixtures();
    return esep.esepPayloadFor(p);
  },
  async form910(q) {
    const { esep } = await fixtures();
    return esep.form910For(q);
  },
  async reconcile(q) {
    const { dash } = await fixtures();
    return dash.reconcileFor(q);
  },
  async csv(from, to, format = "ledger") {
    const { dash } = await fixtures();
    if (format === "auditor") return "date,txid,block_height,pool,zec\r\n";
    const head = ["date", "source", "plan", "pass_number", "deal_id", "zec", "zec_usd", "usd_kzt", "rate_date", "rate_stale", "kzt", "confirmations", "simulated", "pool"];
    const rows = dash.ledgerBetween(from, to).map((r) =>
      [
        dash.almatyDate(r.at), r.source, r.plan, r.passNumber, r.dealId, r.zec, r.rate.zecUsd, r.rate.usdKzt, r.rate.date,
        r.rate.stale ? 1 : 0, r.kzt, r.confirmations, r.simulated ? 1 : 0, r.pool,
      ].map(csvCell).join(","),
    );
    return [head.join(","), ...rows].join("\r\n") + "\r\n";
  },
};

const SAMPLE_POST: AdminPost = {
  /** The server's checks in its order (zod in app.ts, then passes.ts createPlan), with its words. */
  async createPlan(input) {
    const { dash } = await fixtures(400);
    if (!/^[a-z0-9][a-z0-9-]{0,47}$/.test(input.slug)) throw invalid("slug: lowercase letters, digits, dashes");
    if (!input.title.trim() || input.title.length > 120) throw invalid("title: required, up to 120 characters");
    const tiyn = kztToTiyn(input.priceKzt);
    if (tiyn === null) throw invalid("priceKzt: Price like 2000.00");
    if (input.periodDays !== null && !(Number.isInteger(input.periodDays) && input.periodDays >= 1 && input.periodDays <= 3650)) throw invalid("periodDays: 1 to 3650");
    if (!(Number.isInteger(input.graceDays) && input.graceDays >= 0 && input.graceDays <= 365)) throw invalid("graceDays: 0 to 365");
    if (!(Number.isInteger(input.maxPeriods) && input.maxPeriods >= 1 && input.maxPeriods <= 120)) throw invalid("maxPeriods: 1 to 120");
    if (!(tiyn > 0)) throw invalid("priceKzt: must be positive");
    if (!/^[a-z0-9-]{2,40}$/.test(input.slug)) throw invalid("Plan name must be 2-40 characters: a-z, 0-9, dash.");
    if (input.maxPeriods > 36) throw invalid("Periods must be between 1 and 36.");
    if ([...dash.DASH_PLANS, ...memory.plans].some((p) => p.slug === input.slug)) throw conflict("A plan with this name already exists.");
    // No bot in the sample, so no Telegram join link: the row shows "Telegram link" disabled, as a live plan
    // does when the bot couldn't make one.
    const plan: AdminPlanDTO = {
      slug: input.slug,
      title: input.title.trim(),
      price: { tiyn: String(tiyn), kzt: `${Math.floor(tiyn / 100)}.${String(tiyn % 100).padStart(2, "0")}` },
      periodDays: input.periodDays,
      graceDays: input.graceDays,
      maxPeriods: input.maxPeriods,
      joinUrl: null,
      activeMembers: 0,
    };
    memory.plans.push(plan);
    return copy(plan);
  },
  async esepReport(p) {
    const { esep } = await fixtures(SAMPLE_REPORT_MS);
    return esep.esepRunFor(p);
  },
  /**
   * packages/core/src/deals.ts, with its words: resolveDispute (release → verified, the payout job takes it from there;
   * refund → refunding with its refund queued; retry_payout puts a failed payout back to pending) and
   * abandonUnminedPayout (a sent payout unmined for 3 hours → failed). The sample's jobs don't run, so nothing moves on.
   */
  async resolveDeal(id, action) {
    const { dash } = await fixtures(400);
    const deal = dash.DASH_DEALS.find((d) => d.id === id);
    if (!deal) throw new ApiError("not_found", "Deal not found", 404);
    const now = sampleDeal(deal);
    const payout = now.payout ?? NO_PAYOUT;
    if (action === "retry_payout") {
      if (payout.status !== "failed") throw conflict("There is no failed payout to retry");
      memory.payouts.set(id, { ...payout, status: "pending", txid: null, abandonable: false });
    } else if (action === "abandon_payout") {
      if (payout.status !== "sent" || !payout.txid) throw conflict("There is no sent payout waiting to be mined");
      if (!payout.abandonable) throw conflict("A payout can be abandoned once it has gone 3 hours unmined");
      memory.payouts.set(id, { ...payout, status: "failed", txid: null, abandonable: false });
    } else {
      if (now.status !== "disputed") throw conflict("This deal is not disputed");
      memory.statuses.set(id, action === "release" ? "verified" : "refunding");
      if (action === "refund") memory.payouts.set(id, { kind: "refund", status: "pending", txid: null, abandonable: false });
    }
    return sampleDeal(deal);
  },
};

const SAMPLE_API: AdminApi = { get: SAMPLE_GET, post: SAMPLE_POST, sample: true };

// ---------- the bridge for pages that still call lib/api.ts themselves

/** api.admin's methods as the sample answers them (same signatures). verifyToken is not needed in a sample. */
const LEGACY_SAMPLE: Partial<LegacyAdmin> = {
  health: () => SAMPLE_GET.health(),
  credits: () => SAMPLE_GET.credits(),
  summary: (month) => SAMPLE_GET.summary(month),
  ledger: (from, to) => SAMPLE_GET.ledger(from, to),
  plans: () => SAMPLE_GET.plans(),
  createPlan: (input) => SAMPLE_POST.createPlan(input),
  deals: () => SAMPLE_GET.deals(),
  esepPayload: (p) => SAMPLE_GET.esepPayload(p as EsepParams),
  esepReport: (p) => SAMPLE_POST.esepReport(p as EsepParams),
  exportCsv: (from, to) => SAMPLE_GET.csv(from, to),
};

/**
 * The pages that still call lib/api.ts themselves (until their rebuild moves them to `useAdminApi()`): each api.admin
 * method that has a sample twin becomes a switch that asks, at call time, whether this tab is in the sample. In the
 * sample it answers from the fixtures (loads and writes alike: a legacy "Create plan" or "Generate report" works);
 * otherwise it is the lib/api.ts method, unchanged. verifyToken has no twin, so sign-in always asks the server.
 */
function installSampleSwitch() {
  if (typeof window === "undefined") return;
  const admin = api.admin as Record<string, unknown>;
  for (const key of Object.keys(LEGACY_SAMPLE) as (keyof LegacyAdmin)[]) {
    const real = LIVE_ADMIN[key] as (...args: unknown[]) => Promise<unknown>;
    const twin = LEGACY_SAMPLE[key] as (...args: unknown[]) => Promise<unknown>;
    admin[key] = (...args: unknown[]) => (readSample() ? twin(...args) : real(...args));
  }
}
installSampleSwitch();

// ---------- hooks

/** `{ get, post, sample }`: live or sample, whichever this tab is in. The objects are stable. */
export function useAdminApi(): AdminApi {
  return useSampleMode() ? SAMPLE_API : LIVE_API;
}

const once = () => false;

/**
 * One admin load with retry on failure (lib/use-poll.ts; it loads on mount, `refresh` loads again). A 401 signs
 * the creator out (F-DASH-1). `load` gets `{ get, post, sample }`; older callers may ignore it and call lib/api.ts.
 */
export function useAdmin<T>(load: (admin: AdminApi) => Promise<T>) {
  const sample = useSampleMode();
  const run = useCallback(() => load(sample ? SAMPLE_API : LIVE_API), [load, sample]);
  const q = usePoll(run, once);
  useEffect(() => {
    if (!sample && q.error?.code === "unauthorized") setAdminToken(null);
  }, [q.error, sample]);
  return q;
}

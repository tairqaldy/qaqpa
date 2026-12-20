// The Mini App's client for /api/tg/* (.loop/web/miniapp-spec.md §3). Every call except GET /api/tg/bot sends
// the raw initData in the X-Telegram-Init-Data header, and only there: never in the URL, the body, a log line
// or storage. Errors become TgFailure, a subclass of lib/api.ts ApiError, so lib/use-poll.ts keeps them and
// stops polling on 401, 403 and 404. In mock mode (?mock=…) the calls are answered by lib/tg/mock.ts, loaded
// on demand, and never reach the server.

import { ApiError, type ApiErrorCode } from "@/lib/api";
import type { MockForce } from "./nav";
import type {
  TgApiError,
  TgAuthReason,
  TgBotDTO,
  TgCreatorDTO,
  TgDealDetailDTO,
  TgDealItem,
  TgErrorCode,
  TgMeDTO,
  TgPassDetailDTO,
  TgLang,
  TgPassItem,
} from "./types";

export const INIT_DATA_HEADER = "X-Telegram-Init-Data";

const AS_API_CODE: Record<TgErrorCode, ApiErrorCode> = {
  unauthorized: "unauthorized",
  forbidden: "unauthorized",
  not_found: "not_found",
  rate_limited: "rate_limited",
  invalid: "invalid",
  conflict: "conflict",
  unavailable: "unavailable",
  too_large: "too_large",
};

export class TgFailure extends ApiError {
  constructor(
    public tgCode: TgErrorCode,
    message: string,
    status: number,
    public reason?: TgAuthReason,
  ) {
    super(AS_API_CODE[tgCode], message, status);
    this.name = "TgFailure";
  }
}

const CODES = new Set<TgErrorCode>(["unauthorized", "forbidden", "not_found", "rate_limited", "invalid", "conflict", "unavailable", "too_large"]);
const REASONS = new Set<TgAuthReason>(["missing", "invalid", "expired", "too_long", "stale_for_action"]);

function codeOfStatus(status: number): TgErrorCode {
  switch (status) {
    case 400:
      return "invalid";
    case 401:
      return "unauthorized";
    case 403:
      return "forbidden";
    case 404:
      return "not_found";
    case 409:
      return "conflict";
    case 413:
    case 431:
      return "too_large";
    case 429:
      return "rate_limited";
    default:
      return "unavailable";
  }
}

/** A non-2xx response as a TgFailure: the body's code, message and reason when they are well formed. */
export function failureOf(status: number, body: unknown): TgFailure {
  let code = codeOfStatus(status);
  let message = `Request failed (${status}).`;
  let reason: TgAuthReason | undefined;
  const err = (body as Partial<TgApiError> | null)?.error;
  if (err && typeof err === "object") {
    if (typeof err.code === "string" && CODES.has(err.code)) code = err.code;
    if (typeof err.message === "string" && err.message) message = err.message.slice(0, 300);
    if (typeof err.reason === "string" && REASONS.has(err.reason)) reason = err.reason;
  }
  return new TgFailure(code, message, status, reason);
}

/** The network is down or the server is unreachable. */
export const offlineFailure = () => new TgFailure("unavailable", "Can't reach the server.", 0);

/** 401 with an old session: "Close Qaqpa and open it again from the bot." */
export function isSessionOld(e: unknown): boolean {
  return e instanceof TgFailure && e.status === 401 && (e.reason === "expired" || e.reason === "stale_for_action");
}

/** 401 with missing or bad sign-in data: "Open Qaqpa from the bot." */
export function isBadSignIn(e: unknown): boolean {
  return e instanceof TgFailure && e.status === 401 && !isSessionOld(e);
}

export function isForbidden(e: unknown): boolean {
  return e instanceof TgFailure ? e.tgCode === "forbidden" : e instanceof ApiError && e.status === 403;
}

export function isNotFound(e: unknown): boolean {
  return e instanceof ApiError && (e.code === "not_found" || e.status === 404);
}

export interface TgApi {
  me(): Promise<TgMeDTO>;
  passes(): Promise<TgPassItem[]>;
  pass(number: number): Promise<TgPassDetailDTO>;
  forget(number: number): Promise<void>;
  deals(): Promise<TgDealItem[]>;
  deal(id: number): Promise<TgDealDetailDTO>;
  delivered(id: number, note?: string): Promise<TgDealDetailDTO>;
  received(id: number): Promise<TgDealDetailDTO>;
  problem(id: number, text?: string): Promise<TgDealDetailDTO>;
  decline(id: number): Promise<TgDealDetailDTO>;
  creator(): Promise<TgCreatorDTO>;
  /** Mock mode only: pays a sample pass, so the click-through shows "seen" → "You're in". */
  simulatePay?(number: number): Promise<void>;
}

type Fetch = typeof fetch;

/** A request (and reading its answer) that takes longer than this fails as "Can't load this" instead of hanging. */
export const REQUEST_TIMEOUT_MS = 15_000;

async function send<T>(fetchImpl: Fetch, path: string, init: RequestInit, timeoutMs = REQUEST_TIMEOUT_MS): Promise<T> {
  // AbortController and a timer rather than AbortSignal.timeout(): older iOS webviews don't have the latter.
  const ctl = typeof AbortController === "function" ? new AbortController() : null;
  const timer = ctl ? setTimeout(() => ctl.abort(), timeoutMs) : null;
  try {
    let res: Response;
    try {
      res = await fetchImpl(path, { ...init, cache: "no-store", credentials: "same-origin", ...(ctl ? { signal: ctl.signal } : {}) });
    } catch {
      // offline, refused, or aborted by the timer
      throw offlineFailure();
    }
    if (res.status === 204) return undefined as T;
    if (!res.ok) {
      let body: unknown = null;
      try {
        body = await res.json();
      } catch {
        /* not JSON (or cut off by the timer): the status decides */
      }
      throw failureOf(res.status, body);
    }
    try {
      return (await res.json()) as T;
    } catch {
      throw offlineFailure();
    }
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * The live client. `getInitData` is read on every call (the SDK's value, never stored by us). With no initData
 * nothing is sent: the call fails as a 401 `missing` locally, so a page outside Telegram makes no request.
 */
export function createLiveApi(getInitData: () => string, fetchImpl: Fetch = (...a) => fetch(...a)): TgApi {
  const call = <T>(method: "GET" | "POST", path: string, body?: Record<string, string>) => {
    const initData = getInitData();
    if (!initData) return Promise.reject(new TgFailure("unauthorized", "Open Qaqpa from the bot.", 401, "missing"));
    const headers = new Headers({ [INIT_DATA_HEADER]: initData, accept: "application/json" });
    let payload: string | undefined;
    if (method === "POST") {
      headers.set("content-type", "application/json");
      payload = JSON.stringify(body ?? {});
    }
    return send<T>(fetchImpl, `/api/tg${path}`, { method, headers, body: payload });
  };
  const id = (n: number) => String(Math.trunc(n));
  return {
    me: () => call<TgMeDTO>("GET", "/me"),
    passes: () => call<TgPassItem[]>("GET", "/passes"),
    pass: (n) => call<TgPassDetailDTO>("GET", `/passes/${id(n)}`),
    forget: (n) => call<void>("POST", `/passes/${id(n)}/forget`),
    deals: () => call<TgDealItem[]>("GET", "/deals"),
    deal: (d) => call<TgDealDetailDTO>("GET", `/deals/${id(d)}`),
    delivered: (d, note) => call<TgDealDetailDTO>("POST", `/deals/${id(d)}/delivered`, note?.trim() ? { note: note.trim().slice(0, 200) } : {}),
    received: (d) => call<TgDealDetailDTO>("POST", `/deals/${id(d)}/received`),
    problem: (d, text) => call<TgDealDetailDTO>("POST", `/deals/${id(d)}/problem`, text?.trim() ? { text: text.trim().slice(0, 1000) } : {}),
    decline: (d) => call<TgDealDetailDTO>("POST", `/deals/${id(d)}/decline`),
    creator: () => call<TgCreatorDTO>("GET", "/creator"),
  };
}

/** GET /api/tg/bot: the bot's username and link, no sign-in needed (the "Open in Telegram" page). */
export function fetchBot(fetchImpl: Fetch = (...a) => fetch(...a)): Promise<TgBotDTO> {
  return send<TgBotDTO>(fetchImpl, "/api/tg/bot", { method: "GET", headers: { accept: "application/json" } });
}

export type MockPersona = "creator" | "subscriber" | "empty" | "newcreator" | "busy";

/**
 * The mock client: fixtures from lib/tg/mock.ts, loaded on demand so production bundles don't carry them. `lang`:
 * the sample's own words (deal titles, the seller's note, a plan title) come back in the reader's language.
 */
export function createMockApi(persona: MockPersona, force: MockForce | null, lang: TgLang = "en"): TgApi {
  const run = <T>(fn: (m: ReturnType<typeof import("./mock").mockApi>) => T | Promise<T>): Promise<T> =>
    import("./mock").then((m) => m.answer(persona, force, () => fn(m.mockApi(persona, lang))));
  return {
    me: () => run((m) => m.me()),
    passes: () => run((m) => m.passes()),
    pass: (n) => run((m) => m.pass(n)),
    forget: (n) => run((m) => m.forget(n)),
    deals: () => run((m) => m.deals()),
    deal: (d) => run((m) => m.deal(d)),
    delivered: (d, note) => run((m) => m.delivered(d, note)),
    received: (d) => run((m) => m.received(d)),
    problem: (d, text) => run((m) => m.problem(d, text)),
    decline: (d) => run((m) => m.decline(d)),
    creator: () => run((m) => m.creator()),
    simulatePay: (n) => import("./mock").then((m) => m.mockApi(persona, lang).simulatePay(n)),
  };
}

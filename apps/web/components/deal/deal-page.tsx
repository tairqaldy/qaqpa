"use client";

// The Kepil deal page, its data half (flow spec §4.1, §4.15, §7.1, §7.3, §7.4, D11; job D10). It fetches, polls and,
// in demo mode only, posts; components/deal/deal-screen.tsx draws (props in, UI out).
//
// Data (§4.1):
//   GET /api/deals/:token    the route hands over the server's first read (`initial`); without it the shell asks.
//                            Then on the screen's poll group (onPollChange, lib/flow/deal-view.ts DEAL_POLL_MS):
//                            3 s while money moves (awaiting_payment, verified, releasing, refunding), 10 s while the
//                            other side or the bot acts (offered, awaiting_transfer, in_progress, delivered, disputed),
//                            60 s for expired and cancelled (a late payment moves them to refunding), none for
//                            released and refunded. Never while the tab is hidden; at once when it shows again.
//   backoff                  as §3.1: a failed read keeps the last DTO, the WatchLine says offline, and the next try
//                            waits 3, 6, 12, 30, 30 … s; a success goes back to the poll group. After 3 failures in a
//                            row the inline LoadError line shows over the dimmed page (§7.4).
//   device memory (§4.1)     after every successful read: `before = readDealMemory(id, role)`, then writeDealMemory,
//                            and the screen gets `before`, the memory as it was before the latest write. On the first
//                            read that is what this device saw on an earlier visit, so the reload after the wallet
//                            hand-off still plays the vault. Where storage is blocked, the status of this page's own
//                            previous read stands in, so a change watched live still plays.
//   POST …/accept|decline|delivered|confirm|dispute
//                            only when deal.demo (D11: on a live server every action happens in the bot, and the
//                            page sends none). The answer is the new DealDTO: it replaces the state and restarts the
//                            poll timer. A 409 refetches, then DemoActions shows its line. A 401 (this side belongs to
//                            a Telegram account) hides DemoActions once its line has been read (`locked`); the BotStep
//                            stays with its locked line: only that account can take the steps. The deal is still a
//                            demo deal (its bot simulated), so there is no "Open the bot" to the live bot, which has
//                            no such deal. lib/api.ts has no deal actions, so the POST is made here with the same
//                            error shape (ApiError).
//   POST /api/demo/deals/:token/simulate {step}
//                            demo mode too (README "Judge quick start"): "Simulate payment" at awaiting_payment and
//                            "Simulate ownership transfer" at awaiting_transfer, through api.simulateDeal; then the
//                            deal is read at once. The transfer moves the deal to verified on the call itself; a step
//                            that leaves the status as it was (the server's jobs take it on a few seconds later) makes
//                            the page read every 1.5 s for up to 30 s (DEMO_RUSH_MS) while the status stands, so it
//                            follows at once instead of on the 10 s poll.
//   POST /api/deals/:token/forget
//                            "Delete my data" once the deal is over (PRIV-6), only where the page can act for this side:
//                            a demo deal that hasn't answered 401 (the server's bareTokensAct), or the mock server. On a
//                            live server a Telegram account holds every side, so the page shows the /forget line and
//                            "Open the bot" instead. The 200 retires this side's link, so from then on nothing is read
//                            again; the screen shows its done face.
//   404                      the route flags a bad shape (no request) or the API's 404 as `missing`, and DealPage calls
//                            notFound() in render: the segment's not-found.tsx (the deal 404). A 404 on a later read
//                            shows the same deal 404 in place.
//
// Before the first data: the deal skeleton (§7.1). On the server and before hydration it is CSS-delayed by 200 ms, so a
// quick page never flashes it; on a client read it follows Delayed's 200 ms delay and 400 ms minimum.

import { useCallback, useEffect, useRef, useState } from "react";
import { notFound } from "next/navigation";
import { NotFoundView } from "@/components/content/not-found-view";
import { LOAD_ERROR_AFTER, LoadError } from "@/components/flow/load-error";
import { DealSkeleton } from "@/components/flow/skeletons";
import { useDelayed } from "@/components/primitives/delayed";
import { useNetwork } from "@/components/primitives/network";
import { PublicShell } from "@/components/shell/public-shell";
import { api, ApiError, type ApiErrorCode } from "@/lib/api";
import { USE_MOCKS } from "@/lib/config";
import type { DealDTO, DealStatus } from "@/lib/dto";
import { readDealMemory, writeDealMemory, type DealMemory } from "@/lib/flow/deal-memory";
import { DEMO_RUSH_FOR_MS, DEMO_RUSH_MS, isRushing, type DemoAction, type DemoRush } from "@/lib/flow/deal-view";
import { DealScreen, focusStateCard } from "./deal-screen";

/** §3.1 backoff after a failed read: 3, 6, 12, then 30 s each time. */
const BACKOFF_MS = [3_000, 6_000, 12_000, 30_000] as const;
/** The clock words (pay by, auto-release) tick once a second. */
const TICK_MS = 1_000;
/** A device clock further than this from the server's is corrected for (`serverNow`), as on the pass page. */
const SKEW_MS = 60_000;
/** A 401 on a demo action: DemoActions shows its line ("… Use the bot.") this long, then the card goes. */
const UNAUTHORIZED_HOLD_MS = 3_000;

/** How long to wait before the next read: the backoff after failures, the rush after a simulated step, else the poll group. */
function nextPollDelay(failures: number, pollMs: number | null, rushing = false): number {
  if (failures > 0) return BACKOFF_MS[Math.min(failures, BACKOFF_MS.length) - 1];
  if (rushing) return Math.min(DEMO_RUSH_MS, pollMs ?? DEMO_RUSH_MS);
  return pollMs ?? BACKOFF_MS[0];
}

/** The ApiError code for an HTTP status, as lib/api.ts reads it (409 and 400 named, for DemoActions' rows). */
function codeOf(status: number): ApiErrorCode {
  if (status === 401 || status === 403) return "unauthorized";
  if (status === 404) return "not_found";
  if (status === 409) return "conflict";
  if (status === 400) return "invalid";
  if (status === 429) return "rate_limited";
  if (status === 413) return "too_large";
  return "unavailable";
}

/**
 * Demo mode only (§4.15): POST /api/deals/:token/<action>. Every route answers the fresh DealDTO
 * (apps/server/src/http/app.ts). Errors throw an ApiError with the server's code and message, as lib/api.ts does.
 */
async function postDealAction(token: string, action: DemoAction, input?: { address: string }): Promise<DealDTO> {
  // The mocks have no deal actions (lib/mock-server.ts); a demo flag there would be a fixture, not a server.
  if (USE_MOCKS) throw new ApiError("unavailable", "The mock server has no deal actions.", 503);
  const body = action === "accept" ? { address: input?.address ?? "" } : {};
  let res: Response;
  try {
    res = await fetch(`/api/deals/${encodeURIComponent(token)}/${action}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      cache: "no-store",
    });
  } catch {
    throw new ApiError("unavailable", "Can't reach the server. Check your connection.", 0);
  }
  if (!res.ok) {
    let code = codeOf(res.status);
    let message = `Request failed (${res.status}).`;
    try {
      const b = (await res.json()) as { error?: { code?: ApiErrorCode; message?: string } };
      if (b.error?.code) code = b.error.code;
      if (b.error?.message) message = b.error.message;
    } catch {}
    throw new ApiError(code, message, res.status);
  }
  return (await res.json()) as DealDTO;
}

interface Loaded {
  deal: DealDTO;
  /** The device memory as it was before the latest write (§4.1). */
  memory: DealMemory | null;
}

interface DealPageProps {
  token: string;
  /**
   * The route found no such deal (a bad shape, with no request, or the API's 404): notFound() in render, so this
   * segment's not-found.tsx (the deal 404) renders with noindex.
   */
  missing?: boolean;
  /** The route's server-side read (null: the client reads). */
  initial?: DealDTO | null;
  /** Date.now() on the server when the API answered, for the clock-skew check. */
  serverNow?: number | null;
}

export function DealPage({ missing = false, ...props }: DealPageProps) {
  if (missing) notFound();
  return <DealShell {...props} />;
}

function DealShell({ token, initial = null, serverNow = null }: Omit<DealPageProps, "missing">) {
  const net = useNetwork();
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [failures, setFailures] = useState(0);
  const [gone, setGone] = useState(false);
  /** The screen's poll group (§4.1), from onPollChange; null: final, no polling. */
  const [pollMs, setPollMs] = useState<number | null>(null);
  /** A demo action answered 401: this side belongs to a Telegram account, so the page can't act for it. */
  const [locked, setLocked] = useState(false);
  /** A simulated step answered with the status unchanged: read fast until the server's jobs move it (DEMO_RUSH_MS). */
  const [rush, setRush] = useState<DemoRush | null>(null);
  /** Bumped after every read, so the scheduler sets the next timer. */
  const [beat, setBeat] = useState(0);
  const [now, setNow] = useState(0);

  // Refs the timers and listeners read, so they never act on an old render.
  const seq = useRef(0);
  const inflight = useRef(false);
  const ended = useRef(false); // gone: no more reads
  const started = useRef(false);
  const skew = useRef(0);
  const wantedRef = useRef(false);
  const dealRef = useRef<DealDTO | null>(null);
  /** This page's previous read, for when storage is blocked (readDealMemory gives null there). */
  const seen = useRef<{ id: number; role: DealDTO["role"]; last: DealStatus } | null>(null);

  /** A successful read: remember what the device saw before, write the new status, hand both to the screen. */
  const accept = useCallback((fetched: DealDTO) => {
    const prev = seen.current;
    const stored = readDealMemory(fetched.id, fetched.role);
    const before: DealMemory | null =
      stored ?? (prev && prev.id === fetched.id && prev.role === fetched.role ? { last: prev.last } : null);
    writeDealMemory(fetched);
    seen.current = { id: fetched.id, role: fetched.role, last: fetched.status };
    dealRef.current = fetched;
    setLoaded((cur) => {
      const memory = cur && (cur.memory?.last ?? null) === (before?.last ?? null) ? cur.memory : before;
      return { deal: fetched, memory };
    });
    setError(null);
    setFailures(0);
  }, []);

  const read = useCallback(async () => {
    if (ended.current || inflight.current) return;
    const id = ++seq.current;
    inflight.current = true;
    try {
      const fetched = await api.getDeal(token);
      if (id !== seq.current || ended.current) return;
      accept(fetched);
    } catch (e) {
      if (id !== seq.current || ended.current) return;
      const err = e instanceof ApiError ? e : new ApiError("unavailable", "Something went wrong.", 0);
      if (err.code === "not_found") {
        ended.current = true;
        setGone(true);
        return;
      }
      setError(err);
      setFailures((f) => f + 1);
    } finally {
      if (id === seq.current) inflight.current = false;
      setBeat((b) => b + 1);
    }
  }, [token, accept]);

  // First data: the route's read, else ask. Once per mount, StrictMode's second run included, because the memory
  // read must see what an earlier visit stored, not what this one just wrote.
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    if (serverNow !== null) {
      const off = serverNow - Date.now();
      skew.current = Math.abs(off) > SKEW_MS ? off : 0;
    }
    // The first data reaches the screen only here, on the client: the device memory lives in localStorage, and a
    // server render that guessed it would play the wrong vault state on hydration.
    setNow(Date.now() + skew.current);
    if (initial) {
      accept(initial);
      setBeat((b) => b + 1);
    } else void read();
  }, [initial, serverNow, accept, read]);

  // The clock the screen computes with: once a second while the tab is visible, at once when it shows again.
  useEffect(() => {
    const tick = () => {
      if (!document.hidden) setNow(Date.now() + skew.current);
    };
    const id = setInterval(tick, TICK_MS);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", tick);
    };
  }, []);

  // The next read: while the deal's poll group says so, while reads fail (backoff) or before any data. A timer that
  // fires while the tab is hidden does nothing; the visibility listener reads when the tab shows again.
  const wanted = !gone && (pollMs !== null || failures > 0 || loaded === null);
  const status = loaded?.deal.status ?? null;
  useEffect(() => {
    wantedRef.current = wanted;
  }, [wanted]);
  useEffect(() => {
    if (!wanted || beat === 0 || inflight.current) return;
    const id = setTimeout(
      () => {
        if (!document.hidden) void read();
      },
      nextPollDelay(failures, pollMs, isRushing(rush, status, Date.now())),
    );
    return () => clearTimeout(id);
  }, [wanted, beat, failures, pollMs, rush, status, read]);

  // Back on the tab: read at once if the deal still moves (a released or refunded deal is final and isn't read again).
  useEffect(() => {
    const onVisible = () => {
      if (!document.hidden && !ended.current && started.current && wantedRef.current) void read();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [read]);

  // Demo mode only (§4.15). Resolves once the shell holds the new DealDTO; rejects with the ApiError for DemoActions.
  const onAction = useCallback(
    async (action: DemoAction, input?: { address: string }) => {
      // D11: a live server's page sends no actions (and a side that answered 401 is the bot's).
      if (dealRef.current?.demo !== true || locked) throw new ApiError("unauthorized", "Use the bot.", 401);
      try {
        if (action === "simulatePayment" || action === "simulateTransfer") {
          // README "Judge quick start": the demo server pays from its in-memory wallet, or marks the channel as handed
          // over; the page reads the deal again at once (the poll timer restarts from that read). If the status still
          // stands, the server's jobs take the step on seconds later: read fast until it moves.
          const before = dealRef.current?.status ?? null;
          await api.simulateDeal(token, action === "simulatePayment" ? "payment" : "transfer");
          if (ended.current) return;
          seq.current++;
          inflight.current = false;
          await read();
          const after = dealRef.current?.status ?? null;
          setRush(after !== null && after === before ? { status: after, until: Date.now() + DEMO_RUSH_FOR_MS } : null);
          return;
        }
        const dto = await postDealAction(token, action, input);
        if (ended.current) return;
        // A read still in flight may carry the old state: drop it. The answer restarts the poll timer.
        seq.current++;
        inflight.current = false;
        accept(dto);
        setBeat((b) => b + 1);
      } catch (e) {
        if (e instanceof ApiError && e.code === "not_found" && !ended.current) {
          ended.current = true;
          setGone(true);
        } else if (e instanceof ApiError && e.status === 409) {
          // The deal moved on without this page: show where it is now, then the line under the button.
          seq.current++;
          inflight.current = false;
          await read();
        }
        throw e;
      }
    },
    [token, accept, read, locked],
  );

  // A 401: DemoActions has dropped its buttons and shows "This side belongs to a Telegram account. Use the bot.";
  // after that is read, the card goes and focus moves to the BotStep's locked line (the bot is simulated on a demo
  // server, so there is no link), or to the state card's heading when the card has no BotStep. That line renders once
  // `locked` is set, so the focus waits for that render (the effect below).
  const lockTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const focusBotLink = useRef(false);
  const onUnauthorized = useCallback(() => {
    if (lockTimer.current) return;
    lockTimer.current = setTimeout(() => {
      const active = document.activeElement;
      focusBotLink.current = !active || active === document.body || active.closest("[data-collapse='demo']") !== null;
      setLocked(true);
    }, UNAUTHORIZED_HOLD_MS);
  }, []);
  useEffect(() => {
    if (!locked || !focusBotLink.current) return;
    focusBotLink.current = false;
    const line = document.querySelector<HTMLElement>("[data-slot='bot-step'] [data-bot-link], [data-slot='bot-step'] [data-bot-line='locked']");
    if (line) line.focus({ preventScroll: true });
    else focusStateCard(document.querySelector("[data-screen='deal']"));
  }, [locked]);
  useEffect(
    () => () => {
      if (lockTimer.current) clearTimeout(lockTimer.current);
    },
    [],
  );

  // POST forget: from the 200 on nothing is read again (the link is retired; a read would only answer 404).
  const onForget = useCallback(async () => {
    const r = await api.forgetDeal(token);
    ended.current = true;
    seq.current++;
    return r;
  }, [token]);

  const stopPolling = useCallback(() => setPollMs(null), []);

  const retry = useCallback(async () => {
    if (ended.current) return;
    // A manual try ignores the backoff timer: cancel any read still in flight and ask now.
    seq.current++;
    inflight.current = false;
    await read();
  }, [read]);

  const skeleton = useDelayed(loaded === null && !gone);

  if (gone) {
    return (
      <PublicShell width="wide">
        <NotFoundView kind="deal" />
      </PublicShell>
    );
  }

  return (
    <PublicShell flags={loaded ? { testnet: loaded.deal.testnet, demo: loaded.deal.demo } : undefined}>
      {loaded && !skeleton ? (
        <LoadError error={failures >= LOAD_ERROR_AFTER ? error : null} retry={retry}>
          <DealScreen
            deal={loaded.deal}
            memory={loaded.memory}
            now={now}
            height={net.health?.zecd?.height ?? null}
            offline={failures > 0}
            onAction={onAction}
            onUnauthorized={onUnauthorized}
            locked={locked}
            onPollChange={setPollMs}
            onForget={onForget}
            forgetHere={(loaded.deal.demo === true && !locked) || USE_MOCKS}
            onDeleted={stopPolling}
          />
        </LoadError>
      ) : !loaded && failures > 0 ? (
        <LoadError error={error} retry={retry} className="pt-6 md:px-2 md:pt-12" />
      ) : (
        <DealSkeleton delay />
      )}
    </PublicShell>
  );
}

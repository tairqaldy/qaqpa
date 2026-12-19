"use client";

// The pass page, its data half (flow spec §3.1, D14, §7.1, §7.3, §7.4; job P8). It fetches, polls and posts;
// components/pass/pass-screen.tsx draws (props in, UI out).
//
// Data (§3.1):
//   GET /api/passes/:token   the route hands over the server's first read (`initial`); without it the shell asks.
//                            Then every 3 s while the screen says so (onPollChange: awaiting, seen, partial, money
//                            at 0 confirmations, or a renewal in flight). Never while the tab is hidden; at once
//                            when it shows again. After 15 min of polling with no change, every 10 s.
//   backoff                  a failed read keeps the last DTO, the WatchLine says offline, and the next try waits
//                            3, 6, 12, 30, 30 … s; a success goes back to 3 s. After 3 failures in a row the
//                            inline LoadError line shows over the dimmed page (§7.4).
//   POST …/quote {periods}   a period pick, the price hold at 0:00 (RateHold) and the renew tray: the answer
//                            replaces pass.quote. A read already in flight never puts an older quote back.
//   POST …/forget            204: the device memory goes (DeleteMyData does that) and polling stops for good. 401 (a
//                            Telegram account holds the pass): the pass is read again, so heldByTelegram is current.
//   POST /api/demo/simulate  demo mode only (`pass.demo`, README "Judge quick start"): the Demo controls card's
//                            "Simulate payment"; then the pass is read at once (seen, then active within ~15 s).
//   device memory (D14)      after every successful read: `before = readPassMemory(n)`, then writePassMemory(pass),
//                            and the screen gets `before`, the memory as it was before the latest write. On the
//                            first read that is what this device saw on an earlier visit, so the reload after the
//                            wallet hand-off still plays You're in.
//   404                      the route flags a bad shape (no request) or the API's 404 as `missing`, and PassPage calls
//                            notFound() in render: the segment's not-found.tsx. A 404 on a later read (the pass was
//                            deleted on another device while this page was open) shows the same pass 404 in place.
//
// Before the first data: the pass skeleton (§7.1). On the server and before hydration it is CSS-delayed by
// 200 ms, so a quick page never flashes it; on a client read it follows Delayed's 200 ms delay and 400 ms minimum.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { notFound } from "next/navigation";
import { NotFoundView } from "@/components/content/not-found-view";
import { LOAD_ERROR_AFTER, LoadError } from "@/components/flow/load-error";
import { PassSkeleton } from "@/components/flow/skeletons";
import { useDelayed } from "@/components/primitives/delayed";
import { useNetwork } from "@/components/primitives/network";
import { PublicShell } from "@/components/shell/public-shell";
import { api, ApiError } from "@/lib/api";
import { USE_MOCKS } from "@/lib/config";
import type { PassDTO, QuoteDTO } from "@/lib/dto";
import { readPassMemory, writePassMemory, type PassMemory } from "@/lib/flow/pass-memory";
import { defineDict, useT } from "@/lib/i18n";
import { PassScreen } from "./pass-screen";

/** §3.1: 3 s while the status can change; 10 s once 15 min of polling brought no change. */
const POLL_MS = 3_000;
const SLOW_POLL_MS = 10_000;
const SLOW_AFTER_MS = 15 * 60_000;
/** §3.1 backoff after a failed read: 3, 6, 12, then 30 s each time. */
const BACKOFF_MS = [3_000, 6_000, 12_000, 30_000] as const;
/** The clock words and the price hold tick once a second. */
const TICK_MS = 1_000;
/**
 * A device clock further than this from the server's is corrected for (`serverNow`): a phone running 30 min fast
 * would otherwise see every fresh quote as already expired and re-quote in a loop. Under it, the gap is just the
 * time between the server render and hydration, and the device clock is used as it is.
 */
const SKEW_MS = 60_000;
/** A second POST quote for the same periods within this window reuses the answer (no request loop). */
const REQUOTE_GAP_MS = 15_000;

/** How long to wait before the next read. */
function nextPollDelay(failures: number, quietForMs: number): number {
  if (failures > 0) return BACKOFF_MS[Math.min(failures, BACKOFF_MS.length) - 1];
  return quietForMs >= SLOW_AFTER_MS ? SLOW_POLL_MS : POLL_MS;
}

/** What counts as a change for the 15-minute slow-down: the status, the expiry, the money and what is left. */
function changeSig(p: PassDTO): string {
  return JSON.stringify([p.status, p.expiresAt, p.remaining?.zec ?? null, p.payments.map((x) => [x.at, x.zec, x.confirmations])]);
}

const later = (a: QuoteDTO, b: QuoteDTO) => Date.parse(a.expiresAt) > Date.parse(b.expiresAt);

/** The fetched pass, keeping our quote if it is newer (a POST quote landed while this read was in flight). */
function mergeQuote(current: PassDTO | undefined, fetched: PassDTO): PassDTO {
  if (!current || current.number !== fetched.number || !later(current.quote, fetched.quote)) return fetched;
  return { ...fetched, quote: current.quote };
}

const sameMemory = (a: PassMemory | null, b: PassMemory | null) =>
  a === b || (a !== null && b !== null && a.last === b.last && a.exp === b.exp && a.gate === b.gate);

/**
 * The practice plan is Qaqpa's own (slug "practice", /start and /join/practice); the server stores its title in
 * English. Shown in the reader's language while it still has that title. A creator's plan title is theirs and is
 * shown as written.
 */
const PRACTICE = { slug: "practice", title: "Practice pass" } as const;
const practice = defineDict({
  en: { title: "Practice pass" },
  ru: { title: "Учебный пропуск" },
  kk: { title: "Оқу рұқсатнамасы" },
});

interface Loaded {
  pass: PassDTO;
  /** The device memory as it was before the latest write (D14). */
  memory: PassMemory | null;
}

interface PassPageProps {
  token: string;
  /**
   * The route found no such pass (a bad shape, with no request, or the API's 404): notFound() in render, so this
   * segment's not-found.tsx (the pass 404) renders with noindex.
   */
  missing?: boolean;
  /** The route's server-side read (null: the client reads). */
  initial?: PassDTO | null;
  /** ?from (start: the coach marks). */
  from?: string | null;
  /** Date.now() on the server when the API answered, for the clock-skew check. */
  serverNow?: number | null;
}

export function PassPage({ missing = false, ...props }: PassPageProps) {
  if (missing) notFound();
  return <PassShell {...props} />;
}

function PassShell({ token, initial = null, from = null, serverNow = null }: Omit<PassPageProps, "missing">) {
  const net = useNetwork();
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [failures, setFailures] = useState(0);
  const [gone, setGone] = useState(false);
  const [deleted, setDeleted] = useState(false);
  const [poll, setPoll] = useState(false);
  /** Bumped after every read, so the scheduler sets the next timer. */
  const [beat, setBeat] = useState(0);
  const [now, setNow] = useState(0);

  // Refs the timers and listeners read, so they never act on an old render.
  const seq = useRef(0);
  const inflight = useRef(false);
  const ended = useRef(false); // deleted on this device, or gone: no more reads
  const quietSince = useRef(0);
  const lastSig = useRef<string | null>(null);
  const started = useRef(false);
  const skew = useRef(0);
  const lastQuote = useRef<{ periods: number; at: number } | null>(null);

  /** A successful read: remember what the device saw before, write the new status, hand both to the screen. */
  const accept = useCallback((fetched: PassDTO) => {
    const before = readPassMemory(fetched.number);
    writePassMemory(fetched);
    const sig = changeSig(fetched);
    if (sig !== lastSig.current) {
      lastSig.current = sig;
      quietSince.current = Date.now();
    }
    setLoaded((cur) => {
      const pass = mergeQuote(cur?.pass, fetched);
      const memory = cur && sameMemory(cur.memory, before) ? cur.memory : before;
      return cur && cur.pass === pass && cur.memory === memory ? cur : { pass, memory };
    });
    setError(null);
    setFailures(0);
  }, []);

  const read = useCallback(async () => {
    if (ended.current || inflight.current) return;
    const id = ++seq.current;
    inflight.current = true;
    try {
      const fetched = await api.getPass(token);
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

  // First data: the route's read, else ask. Once per mount, StrictMode's second run included, because the
  // memory read must see what an earlier visit stored, not what this one just wrote.
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    if (serverNow !== null) {
      const off = serverNow - Date.now();
      skew.current = Math.abs(off) > SKEW_MS ? off : 0;
    }
    // The first data reaches the screen only here, on the client: the device memory lives in localStorage, and a
    // server render that guessed it would replay the wrong card on hydration.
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

  // Polling starts fresh: the 15-minute quiet window counts from here.
  const pollWas = useRef(false);
  useEffect(() => {
    if (poll && !pollWas.current) quietSince.current = Date.now();
    pollWas.current = poll;
  }, [poll]);

  // The next read: while the screen polls, while reads fail (backoff) or before any data. A timer that fires
  // while the tab is hidden does nothing; the visibility listener reads when the tab shows again.
  const wanted = !gone && !deleted && (poll || failures > 0 || loaded === null);
  useEffect(() => {
    if (!wanted || beat === 0 || inflight.current) return;
    const delay = nextPollDelay(failures, Date.now() - quietSince.current);
    const id = setTimeout(() => {
      if (!document.hidden) void read();
    }, delay);
    return () => clearTimeout(id);
  }, [wanted, beat, failures, read]);

  // Back on the tab: read at once (the pass may have moved on while it was hidden; a page left open on an active
  // pass catches its expiry this way too).
  useEffect(() => {
    const onVisible = () => {
      if (!document.hidden && !ended.current && started.current) void read();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [read]);

  // POST quote: the answer replaces pass.quote. Rejects with the ApiError so the screen keeps the old one.
  const onQuote = useCallback(
    async (periods: number) => {
      const last = lastQuote.current;
      if (last && last.periods === periods && Date.now() - last.at < REQUOTE_GAP_MS) return;
      try {
        const quote = await api.requestQuote(token, periods);
        lastQuote.current = { periods, at: Date.now() };
        setLoaded((cur) => (cur ? { ...cur, pass: { ...cur.pass, quote } } : cur));
      } catch (e) {
        if (e instanceof ApiError && e.code === "not_found" && !ended.current) {
          ended.current = true;
          setGone(true);
        }
        throw e;
      }
    },
    [token],
  );

  // POST forget: from the 204 on nothing is read again (the token is gone; a read would only answer 404).
  const onForget = useCallback(async () => {
    try {
      await api.forgetPass(token);
    } catch (e) {
      // 401: a Telegram account holds the pass now (a join request or /start since this page last read it). Read it
      // again, so heldByTelegram turns true and the /forget line takes the button's place once the tray closes.
      if (e instanceof ApiError && e.status === 401 && !ended.current) {
        seq.current++;
        inflight.current = false;
        void read();
      }
      throw e;
    }
    ended.current = true;
    seq.current++;
  }, [token, read]);
  const onDeleted = useCallback(() => setDeleted(true), []);

  // Demo mode only: the server pays from its in-memory wallet, then the page reads the pass at once (the poll timer
  // restarts from that read). An underpayment sends its share of what is owed now (the rest after an earlier short
  // payment, else the quote) as the demo route's `zec`; the mock server takes the fraction itself.
  const owedZat = loaded?.pass.remaining?.zat ?? loaded?.pass.quote.zat;
  const onSimulate = useCallback(
    async (fraction: number) => {
      await api.simulatePayment(token, fraction, owedZat);
      if (ended.current) return;
      seq.current++;
      inflight.current = false;
      await read();
    },
    [token, read, owedZat],
  );

  // The moment ended (markGatePlayed has run): the screen gets the memory it just marked.
  const onGatePlayed = useCallback(() => {
    setLoaded((cur) => {
      if (!cur) return cur;
      const memory = readPassMemory(cur.pass.number);
      return sameMemory(cur.memory, memory) ? cur : { ...cur, memory };
    });
  }, []);

  const retry = useCallback(async () => {
    if (ended.current) return;
    // A manual try ignores the backoff timer: cancel any read still in flight and ask now.
    seq.current++;
    inflight.current = false;
    await read();
  }, [read]);

  const skeleton = useDelayed(loaded === null && !gone);
  const tp = useT(practice);
  const shown = useMemo(() => {
    const p = loaded?.pass;
    if (!p || p.plan.slug !== PRACTICE.slug || p.plan.title !== PRACTICE.title) return p;
    return { ...p, plan: { ...p.plan, title: tp("title") } };
  }, [loaded, tp]);

  if (gone) {
    return (
      <PublicShell width="wide">
        <NotFoundView kind="pass" />
      </PublicShell>
    );
  }

  return (
    <PublicShell flags={shown ? { testnet: shown.testnet, demo: shown.demo } : undefined}>
      {loaded && shown && !skeleton ? (
        <LoadError error={failures >= LOAD_ERROR_AFTER ? error : null} retry={retry}>
          <PassScreen
            pass={shown}
            memory={loaded.memory}
            now={now}
            from={from}
            height={net.health?.zecd?.height ?? null}
            offline={failures > 0}
            onQuote={onQuote}
            onForget={onForget}
            onDeleted={onDeleted}
            onPollChange={setPoll}
            onGatePlayed={onGatePlayed}
            onSimulate={onSimulate}
            demo={shown.demo || USE_MOCKS}
            demoUnderpay
          />
        </LoadError>
      ) : !loaded && failures > 0 ? (
        <LoadError error={error} retry={retry} className="pt-6 md:px-2 md:pt-12" />
      ) : (
        <PassSkeleton delay />
      )}
    </PublicShell>
  );
}

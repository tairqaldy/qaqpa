"use client";

// /styleguide/flow/pass/<fixture> (flow spec §3.18, §1.6, D9, D14; job P7): the pass page's pure screen
// (components/pass/pass-screen.tsx) inside the real PublicShell, fed by a fixture from lib/fixtures/pass.ts.
// No network: the WatchLine shows the fixture's block height, a period pick or the renew tray gets a quote
// computed here (renew-paused: every quote answers 409, the plan no longer sells passes), and "Delete" answers
// like a 204 after a short wait.
//
// Query (read by PreviewFrame, lib/flow/preview.ts):
//   ?now=<ISO>     moves the frozen clock (default FIXTURE_NOW)
//   ?rm=1          reduced motion          ?lang=ru|kk   the language
//   ?from=start    the coach marks (awaiting-practice and youre-in-start imply it)
//   ?forget=401|409|409-lifetime  "Delete" answers that refusal instead of 204 (forget-confirm: the inline lines)
//   ?paused=1      the plan no longer sells passes: the page starts as after a quote answered 409 (awaiting and
//                  partly-paid: the paused line in the pay card's place; expired, grace, active: in Renew's place)
//                  and every quote answers 409; ?paused=quote starts as usual and the first quote (a period pick,
//                  the price hold's end, the renew tray) answers 409
//   ?prev=<status> mounts the pass at that status and changes to the fixture 600 ms later, the way the data
//                  shell sees a poll land: the screen gets the memory as it was before that fetch, so
//                  ?prev=seen plays You're in and ?prev=awaiting on `seen` plays the fold
//   ?stored=<status> writes this device's memory first; the screen then reads and writes it like the data
//                  shell (youre-in-return and renewed-from-grace always do, so a reload without ?stored shows
//                  what the device remembers: the settled card once the moment has played, §3.18 7a)
// This is a client page: the replay, the device memory and the fake quotes are browser state. A fixture that
// reads the device shows the pass skeleton on the server and renders once the browser can read localStorage.

import { Suspense, use, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { notFound } from "next/navigation";
import { PassSkeleton } from "@/components/flow/skeletons";
import { PassScreen } from "@/components/pass/pass-screen";
import { PreviewFrame, useNow, usePreview, useReplay } from "@/components/preview/preview-frame";
import { PublicShell } from "@/components/shell/public-shell";
import { ApiError } from "@/lib/api";
import type { PassDTO, PassStatus, QuoteDTO } from "@/lib/dto";
import { isPassFixtureName, PASS_FIXTURES, passAt, quoteFor, type PassFixture } from "@/lib/fixtures/pass";
import { readPassMemory, writePassMemory, type PassMemory } from "@/lib/flow/pass-memory";

type SearchParams = Record<string, string | string[] | undefined>;
type Props = { params: Promise<{ fixture: string }>; searchParams: Promise<SearchParams> };

/** A quote "from the server" takes this long, so the amount's spinner and the tray's skeleton show. */
const QUOTE_MS = 450;
/** "Delete" answers 204 after this long (the StatefulButton spins meanwhile). */
const FORGET_MS = 700;
/** Demo controls (demo-awaiting): the simulated payment is on the network after this long… */
const SIMULATE_MS = 700;
/** …and confirms this long after that, as the demo server's in-memory wallet does within about 15 s. */
const CONFIRM_MS = 4_000;

const PASS_STATUSES: readonly PassStatus[] = ["awaiting", "seen", "partial", "active", "grace", "expired"];
const asStatus = (v: string | null | undefined): PassStatus | null =>
  v && (PASS_STATUSES as readonly string[]).includes(v) ? (v as PassStatus) : null;

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export default function PassFixturePage({ params, searchParams }: Props) {
  return (
    <Suspense fallback={null}>
      <Preview params={params} searchParams={searchParams} />
    </Suspense>
  );
}

function Preview({ params, searchParams }: Props) {
  const { fixture } = use(params);
  const query = use(searchParams);
  if (!isPassFixtureName(fixture)) notFound();
  const f = PASS_FIXTURES[fixture];
  return (
    <PublicShell flags={{ testnet: f.pass.testnet, demo: f.pass.demo }}>
      <PreviewFrame
        area="pass"
        fixture={fixture}
        query={query}
        now={f.now}
        memory={{ kind: "pass", number: f.pass.number, exp: f.storedExp ?? null }}
      >
        <FixtureScreen f={f} />
      </PreviewFrame>
    </PublicShell>
  );
}

/** Picks how the screen gets its memory: from the device (like the data shell) or from the fixture and ?prev. */
function FixtureScreen({ f }: { f: PassFixture }) {
  const preview = usePreview();
  const from = preview?.from ?? f.from ?? null;
  const device = f.device === true || asStatus(preview?.stored) !== null;
  return device ? <DeviceScreen f={f} from={from} /> : <ReplayScreen f={f} from={from} prev={asStatus(preview?.prev)} />;
}

/** A simulated payment moved the pass on: to `status`, from `before`, at the frozen clock's `at`. */
interface Simulated {
  status: PassStatus;
  before: PassStatus;
  at: number;
}

/** Every payment a simulation made is labelled "Simulated", as the demo server does (tx.simulated). */
const simulated = (p: PassDTO): PassDTO => ({ ...p, payments: p.payments.map((x) => ({ ...x, simulated: true })) });

/**
 * The pass with its quote kept in state: a period pick, the price hold at 0:00 and the renew tray re-quote it.
 * On demo-awaiting the Demo controls move it on like the demo server: seen at once, active (You're in) 4 s later;
 * half a payment leaves it partly paid.
 */
function usePreviewPass(fixturePass: PassDTO, now: number, paused = false) {
  const [quote, setQuote] = useState<QuoteDTO>(fixturePass.quote);
  const [sim, setSim] = useState<Simulated | null>(null);
  const pass = useMemo<PassDTO>(() => {
    const p = { ...fixturePass, quote };
    return sim ? simulated(passAt(p, sim.status, sim.at)) : p;
  }, [fixturePass, quote, sim]);
  const confirmTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (confirmTimer.current) clearTimeout(confirmTimer.current);
    },
    [],
  );
  const onSimulate = useCallback(
    async (fraction: number) => {
      await wait(SIMULATE_MS);
      const full = fraction >= 1;
      setSim((s) => ({ status: full ? "seen" : "partial", before: s?.status ?? fixturePass.status, at: now }));
      if (!full) return;
      if (confirmTimer.current) clearTimeout(confirmTimer.current);
      confirmTimer.current = setTimeout(() => setSim({ status: "active", before: "seen", at: now + CONFIRM_MS }), CONFIRM_MS);
    },
    [fixturePass.status, now],
  );
  const onQuote = useCallback(
    async (periods: number) => {
      await wait(QUOTE_MS);
      // The server's answer for a paused plan (packages/core/src/passes.ts newQuote, PLAN_PAUSED).
      if (paused) throw new ApiError("conflict", "This channel no longer sells passes.", 409);
      setQuote(quoteFor(fixturePass, periods, now));
    },
    [fixturePass, now, paused],
  );
  return { pass, onQuote, onSimulate, simulatedFrom: sim?.before ?? null };
}

/** The server's refusals (packages/core/src/passes.ts FORGET_REFUSED_*), for ?forget. */
const FORGET_ANSWERS: Record<string, ApiError> = {
  "401": new ApiError("unauthorized", "This pass is linked to a Telegram account. Delete it from the bot: send /forget.", 401),
  "409": new ApiError("conflict", "This pass still gives access to the channel. When access ends, Qaqpa forgets your Telegram account on its own.", 409),
  "409-lifetime": new ApiError("conflict", "A lifetime pass has no end date, so Qaqpa keeps the Telegram account linked to it.", 409),
};

/** "Delete": a 204 after a short wait, or the refusal ?forget names. */
function forgetWith(answer: string | undefined): () => Promise<void> {
  return async () => {
    await wait(FORGET_MS);
    const refusal = answer ? FORGET_ANSWERS[answer] : undefined;
    if (refusal) throw refusal;
  };
}

/** The screen with the fixture's flags: trays open on load, the done face, offline, the frozen block height. */
function Screen({
  f,
  pass,
  memory,
  from,
  onQuote,
  onSimulate,
}: {
  f: PassFixture;
  pass: PassDTO;
  memory: PassMemory | null;
  from: string | null;
  onQuote: (periods: number) => Promise<void>;
  onSimulate?: (fraction: number) => Promise<void>;
}) {
  const now = useNow();
  const params = usePreview()?.params;
  const answer = params?.forget;
  const onForget = useMemo(() => forgetWith(answer), [answer]);
  return (
    <PassScreen
      pass={pass}
      memory={memory}
      now={now}
      from={from}
      height={f.height}
      pollHealth={false}
      offline={f.offline === true}
      onQuote={onQuote}
      onForget={onForget}
      initialRenewOpen={f.open === "renew"}
      initialForgetOpen={f.open === "forget"}
      initialDeleted={f.deleted === true}
      initialPaused={params?.paused === "1"}
      onSimulate={f.pass.demo ? onSimulate : undefined}
      demoUnderpay={f.pass.demo}
    />
  );
}

/**
 * The fixture, or with ?prev the pass at that status first. While the earlier status shows, the screen has no
 * memory (a first visit); when the fixture lands it gets { last: prev, exp, gate: 0 }, the memory as it was
 * before that fetch was written, so the change plays exactly as it does live.
 */
function ReplayScreen({ f, from, prev }: { f: PassFixture; from: string | null; prev: PassStatus | null }) {
  const now = useNow();
  const pausedParam = usePreview()?.params.paused;
  const paused = f.paused === true || pausedParam === "1" || pausedParam === "quote";
  const { pass, onQuote, onSimulate, simulatedFrom } = usePreviewPass(f.pass, now, paused);
  const before = useMemo(() => (prev && prev !== pass.status ? passAt(pass, prev, now) : null), [prev, pass, now]);
  const shown = useReplay(before, pass);
  let memory: PassMemory | null = f.memory;
  if (before) memory = shown === before ? null : { last: before.status, exp: before.expiresAt, gate: 0 };
  // A simulated payment lands like a poll: the screen gets the status it had before, so the fold and the gate play.
  if (simulatedFrom) memory = { last: simulatedFrom, exp: null, gate: 0 };
  return <Screen f={f} pass={shown} memory={memory} from={from} onQuote={onQuote} onSimulate={onSimulate} />;
}

const noSubscribe = () => () => {};
/** false on the server and in the hydrating render, true after. */
function useInBrowser(): boolean {
  return useSyncExternalStore(
    noSubscribe,
    () => true,
    () => false,
  );
}

/**
 * Like the data shell (D14): the memory read on mount is the screen's `memory` (what this device saw before
 * this load), and the fetched pass is written over it after the first render. When the moment ends the screen
 * marks gate = 1, so the next load without ?stored shows the settled card.
 */
function DeviceScreen({ f, from }: { f: PassFixture; from: string | null }) {
  const inBrowser = useInBrowser();
  if (!inBrowser) return <PassSkeleton still />;
  return <DeviceMemoryScreen f={f} from={from} />;
}

function DeviceMemoryScreen({ f, from }: { f: PassFixture; from: string | null }) {
  const now = useNow();
  const pausedParam = usePreview()?.params.paused;
  const paused = f.paused === true || pausedParam === "1" || pausedParam === "quote";
  const { pass, onQuote } = usePreviewPass(f.pass, now, paused);
  const [memory] = useState(() => readPassMemory(f.pass.number));
  useEffect(() => {
    writePassMemory(pass);
  }, [pass]);
  return <Screen f={f} pass={pass} memory={memory} from={from} onQuote={onQuote} />;
}

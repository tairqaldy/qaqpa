"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Clock } from "lucide-react";
import { formatCountdown } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { payKit } from "@/lib/i18n/flow/pay-kit";
import { cn } from "@/lib/utils";

/** Under this many seconds the hold turns to attention: a clock icon and full-strength text (no hue). */
const LOW_S = 5 * 60;
/** How long "New price for the next 30 minutes" stays after a re-quote (flow spec §3.4). */
const FRESH_MS = 3000;

// ---------- one shared 1 s clock for every RateHold on the page (no Date.now() during render)
let clockMs = 0;
let ticker: ReturnType<typeof setInterval> | null = null;
const listeners = new Set<() => void>();
function subscribeClock(cb: () => void) {
  listeners.add(cb);
  if (!ticker) {
    clockMs = Date.now();
    ticker = setInterval(() => {
      clockMs = Date.now();
      listeners.forEach((l) => l());
    }, 1000);
  }
  return () => {
    listeners.delete(cb);
    if (!listeners.size && ticker) {
      clearInterval(ticker);
      ticker = null;
      clockMs = 0;
    }
  };
}
const readClock = () => (clockMs ? clockMs : null);
const serverClock = () => null;
const noSubscribe = () => () => {};

/**
 * "Price held · 29:41" (flow spec §1.4, R3), inline text in the AmountHero footer, tabular figures.
 * - Under 5:00 it adds a Clock 14 and turns text-1 (attention). No bar, no colour, no toast.
 * - At 0:00 it calls `onExpire` once for that `expiresAt` and shows nothing until a new quote arrives.
 * - When a new `expiresAt` arrives after one ran out, it says "New price for the next 30 minutes" for 3 s
 *   (crossfade 180 ms), then the timer again.
 * `now` (ms) makes it controlled, for fixtures with a frozen or simulated clock; without it a shared
 * 1-second clock drives every RateHold on the page. Screen readers get the time from the timer's label,
 * not from a live region that would talk every second.
 */
export function RateHold({
  expiresAt,
  onExpire,
  now,
  className,
}: {
  expiresAt: string;
  onExpire: () => void;
  now?: number;
  className?: string;
}) {
  const t = useT(payKit);
  const controlled = now !== undefined;
  const shared = useSyncExternalStore(controlled ? noSubscribe : subscribeClock, controlled ? serverClock : readClock, serverClock);
  const clock = controlled ? now : shared;
  const exp = Date.parse(expiresAt);
  const left = clock === null || !Number.isFinite(exp) ? null : Math.max(0, Math.ceil((exp - clock) / 1000));

  // Which quote ran out, and whether the current one replaced a quote that ran out (render-phase state).
  const [expired, setExpired] = useState<string | null>(null);
  const [shown, setShown] = useState(expiresAt);
  const [freshUntil, setFreshUntil] = useState<number | null>(null);
  if (left === 0 && expired !== expiresAt) setExpired(expiresAt);
  if (shown !== expiresAt) {
    setShown(expiresAt);
    setFreshUntil(expired === shown && clock !== null ? clock + FRESH_MS : null);
  }
  const fresh = freshUntil !== null && clock !== null && clock < freshUntil;

  const onExpireRef = useRef(onExpire);
  useEffect(() => {
    onExpireRef.current = onExpire;
  });
  const fired = useRef<string | null>(null);
  useEffect(() => {
    if (left === 0 && fired.current !== expiresAt) {
      fired.current = expiresAt;
      onExpireRef.current();
    }
  }, [left, expiresAt]);

  const time = left === null ? "00:00" : formatCountdown(left);
  const low = left !== null && left < LOW_S;
  const state = left === null ? "pending" : left === 0 ? "expired" : fresh ? "fresh" : "held";

  return (
    <span data-slot="rate-hold" data-state={state} className={cn("inline-block", className)}>
      {state === "pending" && (
        // Same width as the timer, invisible until the clock is known (server render, first frame).
        <span aria-hidden className="invisible whitespace-nowrap tabular-nums">
          {t("rate.held", { time })}
        </span>
      )}
      {state === "expired" && <span className="sr-only">{t("rate.renewing")}</span>}
      <AnimatePresence mode="wait" initial={false}>
        {state === "fresh" && (
          <motion.span
            key="fresh"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18, ease: [0.2, 0.8, 0.2, 1] }}
            role="status"
            className="whitespace-nowrap text-ink"
          >
            {t("rate.fresh")}
          </motion.span>
        )}
        {state === "held" && (
          <motion.span
            key="held"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18, ease: [0.2, 0.8, 0.2, 1] }}
            role="timer"
            aria-label={t("rate.heldSr", { time })}
            className={cn("whitespace-nowrap tabular-nums", low ? "text-ink" : "text-ink-2")}
          >
            {low && <Clock aria-hidden className="mr-1 inline size-3.5 align-[-0.15em]" />}
            <span aria-hidden>{t("rate.held", { time })}</span>
          </motion.span>
        )}
      </AnimatePresence>
    </span>
  );
}

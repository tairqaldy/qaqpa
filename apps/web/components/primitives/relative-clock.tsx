"use client";

import { useCallback, useSyncExternalStore } from "react";
import { clockDateTime, clockRelative, clockTickMs } from "@/lib/flow/time";
import { useLang } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/** A tick lands this long after the moment the words change, so the new words are already true. */
const LATE_MS = 30;
const SEP = "\u0000";

/**
 * When the words next change: the next whole unit of the tick cadence, measured from `to` (not from the
 * wall clock), so "in 14 min" turns into "in 13 min" right when 13 min 59 s are left.
 */
function nextDelay(target: number, now: number): number {
  const tick = clockTickMs(target, now);
  const diff = target - now;
  const rem = Math.abs(diff) % tick;
  return (diff > 0 ? rem : tick - rem) + LATE_MS;
}

const noSubscribe = () => () => {};
const serverSnapshot = () => null;

/**
 * "in 14 min", "3 min ago", "in 1 d 23 h" (RU «через 14 мин», KK «14 мин кейін»), in a <time dateTime>
 * with the absolute Almaty date and time as its title (flow spec §1.2, §1.4).
 * - Live (no `now`): re-renders once a minute, once a second while the moment is under 2 minutes away,
 *   and only when the words change. A hidden tab doesn't tick; it catches up when it is shown again.
 * - Controlled (`now` in ms): fixtures and previews with a frozen clock; no timer runs.
 * The server HTML and the hydration pass show the absolute date and time ("20 Dec, 21:00"), because
 * the server's clock is not the reader's; the relative words replace it right after hydration.
 * `data-tick` says the current cadence in ms (1000 or 60000; 0 when controlled).
 */
export function RelativeClock({ to, now, className }: { to: string; now?: number; className?: string }) {
  const { lang } = useLang();
  const target = Date.parse(to);
  const valid = Number.isFinite(target);
  const controlled = now !== undefined;

  const subscribe = useCallback(
    (onChange: () => void) => {
      if (!valid) return () => {};
      let id: ReturnType<typeof setTimeout> | undefined;
      const schedule = () => {
        clearTimeout(id);
        if (document.hidden) return;
        id = setTimeout(() => {
          onChange();
          schedule();
        }, nextDelay(target, Date.now()));
      };
      const onVisibility = () => {
        onChange();
        schedule();
      };
      schedule();
      document.addEventListener("visibilitychange", onVisibility);
      return () => {
        clearTimeout(id);
        document.removeEventListener("visibilitychange", onVisibility);
      };
    },
    [target, valid],
  );
  // The snapshot is the words (and the cadence): a tick that doesn't change them doesn't re-render.
  const snapshot = useCallback(() => {
    if (!valid) return null;
    const n = Date.now();
    return `${clockTickMs(target, n)}${SEP}${clockRelative(target, lang, n)}`;
  }, [target, valid, lang]);
  const liveSnap = useSyncExternalStore(controlled ? noSubscribe : subscribe, controlled ? serverSnapshot : snapshot, serverSnapshot);

  if (!valid) return null;
  const absolute = clockDateTime(target, lang, controlled ? now : target);
  let text = absolute;
  let tick = 0;
  if (controlled) text = clockRelative(target, lang, now);
  else if (liveSnap) {
    const [ms, words] = liveSnap.split(SEP);
    tick = Number(ms);
    text = words;
  }

  return (
    <time
      data-slot="relative-clock"
      data-tick={tick}
      dateTime={new Date(target).toISOString()}
      title={absolute}
      className={cn("tabular-nums whitespace-nowrap", className)}
    >
      {text}
    </time>
  );
}

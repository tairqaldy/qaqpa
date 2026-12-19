"use client";

// Timeline (flow spec §1.4 and §4.11, R15, R56, P36; job F5): what happened, what happens now, what comes next.
//   a 24 px rail · done: a filled 14 px circle (text-1) with Check 10 · current: a 14 px circle with a 2 px ring
//   that pulses 3 times, then holds · next: a hollow 14 px circle at 40% opacity, its label at 60% opacity and its
//   due text ("by 20 Dec, 21:00", "auto 48 h after delivery") on the right in text-small text-3.
// - Times: "20 Dec, 21:00" (Asia/Almaty, lib/flow/time.ts); the date prints only when the day differs from the
//   row above that has a time, so a day's events read "20 Dec, 00:03", "00:04", "14:10".
// - A row that arrives after the first render (a poll) rises (y 8→0 and opacity, 320 ms, stagger 40 ms) and the
//   line that leads to it grows from the row above (scaleY 0→1 from the top, 320 ms). Rows on the first render
//   and rows that only change state don't move; a row that leaves goes at once. Reduced motion (the OS setting
//   or MotionConfig reducedMotion="always", which ?rm=1 sets): a new row only fades in, 150 ms; the pulse and the
//   growth don't run.
// - The motions are Web Animations started in layout effects, so they don't depend on AnimatePresence and run
//   once per row, also under Strict Mode.
// Accessibility: an <ol>; each row starts with a hidden "Done:", "Now:" or "Next:", and the current row has
// aria-current="step". The next rows' label stays at 60% opacity but in text-1, not text-2, so it keeps AA
// contrast (4.5:1) on dark and light surfaces.

import { useCallback, useLayoutEffect, useRef, type ReactNode } from "react";
import { Check } from "lucide-react";
import { useReducedMotionConfig } from "motion/react";
import { almatyParts, clockDateTime, clockTime } from "@/lib/flow/time";
import { defineDict, useLang, useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";

const timelineCopy = defineDict({
  en: { done: "Done", current: "Now", next: "Next" },
  ru: { done: "Готово", current: "Сейчас", next: "Далее" },
  kk: { done: "Орындалды", current: "Қазір", next: "Келесі" },
});

export type TimelineState = "done" | "current" | "next";

export interface TimelineRow {
  /** Stable identity across polls (an event's type and time, a step's name). Default: the label. */
  id?: string;
  state: TimelineState;
  label: string;
  /** When it happened (ISO). Shown on the right; the date only when the day changes from the row above. */
  at?: string | null;
  /** When it is due, for a step that hasn't happened: "by 20 Dec, 21:00", "after 10 confirmations". */
  due?: ReactNode;
  /** Under the label: a note (text-small text-2) or a TxidChip. */
  sub?: ReactNode;
}

const EASE = "cubic-bezier(0.2, 0.8, 0.2, 1)";
const ENTER_MS = 320;
const FADE_MS = 150;
const STAGGER_MS = 40;
const STAGGER_MAX = 6;

type Keyed = TimelineRow & { key: string };

/** Keys from `id`, else the label; a repeated key gets "#2", "#3"… so React keys stay unique. */
function withKeys(rows: readonly TimelineRow[]): Keyed[] {
  const count = new Map<string, number>();
  return rows.map((row) => {
    const base = row.id ?? row.label;
    const n = (count.get(base) ?? 0) + 1;
    count.set(base, n);
    return { ...row, key: n === 1 ? base : `${base}#${n}` };
  });
}

function dayKey(at: string): string {
  const { y, mo, d } = almatyParts(at);
  return `${y}-${mo}-${d}`;
}

/** Keys rendered so far (null before the first commit) and the new rows' stagger counter for this commit. */
interface Memory {
  seen: Set<string> | null;
  batch: number;
}

export function Timeline({
  rows,
  now,
  label,
  labelledBy,
  className,
}: {
  rows: readonly TimelineRow[];
  /** The clock (ms), for the year rule of the dates: a date in another year prints its year. Default: the row's own year. */
  now?: number;
  /** The list's accessible name, when no visible title names it (`labelledBy`). */
  label?: string;
  labelledBy?: string;
  className?: string;
}) {
  const { lang } = useLang();
  const reduced = useReducedMotionConfig() ?? false;
  const memory = useRef<Memory>({ seen: null, batch: 0 });
  const keyed = withKeys(rows);

  // The time each row shows: date and time when the day changed from the row above that has a time, else the time.
  const times: (string | null)[] = [];
  let prevDay: string | null = null;
  for (const row of keyed) {
    if (!row.at) {
      times.push(null);
      continue;
    }
    const day = dayKey(row.at);
    times.push(day === prevDay ? clockTime(row.at) : clockDateTime(row.at, lang, now ?? Date.parse(row.at)));
    prevDay = day;
  }

  // Runs after the rows' own layout effects (children first): every key rendered so far counts as seen.
  const keys = keyed.map((r) => r.key).join("\n");
  useLayoutEffect(() => {
    const m = memory.current;
    m.seen ??= new Set();
    for (const k of keys.split("\n")) m.seen.add(k);
    m.batch = 0;
  });
  // Asked once by each row and line as it mounts, from its layout effect (so before the list's effect above).
  /** A row that wasn't there before: its stagger delay. A row of the first render, or one seen before: null. */
  const arrive = useCallback((key: string): number | null => {
    const m = memory.current;
    if (m.seen === null || m.seen.has(key)) return null;
    return Math.min(m.batch++, STAGGER_MAX - 1) * STAGGER_MS;
  }, []);
  const isNew = useCallback((key: string): boolean => memory.current.seen !== null && !memory.current.seen.has(key), []);

  return (
    <ol aria-label={label} aria-labelledby={labelledBy} data-slot="timeline" className={cn("@container grid min-w-0", className)}>
      {keyed.map((row, i) => (
        <Row key={row.key} row={row} time={times[i]} next={keyed[i + 1] ?? null} arrive={arrive} isNew={isNew} reduced={reduced} />
      ))}
    </ol>
  );
}

function Row({
  row,
  time,
  next,
  arrive,
  isNew,
  reduced,
}: {
  row: Keyed;
  time: string | null;
  next: Keyed | null;
  arrive: (key: string) => number | null;
  isNew: (key: string) => boolean;
  reduced: boolean;
}) {
  const t = useT(timelineCopy);
  const ref = useRef<HTMLLIElement>(null);
  // Decided once, at mount: the stagger delay when the list had already rendered without this row, else null.
  const entry = useRef<number | null | undefined>(undefined);
  const played = useRef(false);
  const rowKey = row.key;

  useLayoutEffect(() => {
    if (entry.current === undefined) entry.current = arrive(rowKey);
    const el = ref.current;
    if (entry.current === null || played.current || !el || typeof el.animate !== "function") return;
    const delay = reduced ? 0 : entry.current;
    const run = reduced
      ? el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: FADE_MS, easing: "linear", fill: "backwards" })
      : el.animate(
          [
            { opacity: 0, transform: "translateY(8px)" },
            { opacity: 1, transform: "none" },
          ],
          { duration: ENTER_MS, delay, easing: EASE, fill: "backwards" },
        );
    run.onfinish = () => {
      played.current = true;
    };
    return () => run.cancel();
  }, [arrive, rowKey, reduced]);

  const { state } = row;
  const right = time ?? row.due ?? null;

  return (
    <li
      ref={ref}
      data-state={state}
      aria-current={state === "current" ? "step" : undefined}
      className="relative grid min-w-0 grid-cols-[24px_minmax(0,1fr)_auto] items-baseline gap-x-3 pb-5 last:pb-0"
    >
      <span aria-hidden className="flex h-6 items-center justify-center self-start">
        <Dot state={state} />
      </span>
      {next && <Connector key={next.key} target={next} isNew={isNew} reduced={reduced} />}

      <div className="min-w-0">
        <p
          className={cn(
            "text-body text-pretty text-ink",
            state === "current" && "font-medium",
            // 60% of text-1 (not text-2) keeps 4.5:1 on dark and light surfaces.
            state === "next" && "opacity-60",
          )}
        >
          <span className="sr-only">{t(state)}: </span>
          {row.label}
        </p>
        {row.sub && <div className="mt-1 grid min-w-0 justify-items-start gap-1 text-small">{row.sub}</div>}
      </div>

      {right !== null && (
        <div
          className={cn(
            "max-w-[8.5rem] text-right text-small text-pretty tabular-nums @sm:max-w-[13rem]",
            time !== null ? "whitespace-nowrap" : state === "next" ? "text-ink-3" : "text-ink-2",
          )}
        >
          {time !== null && row.at ? <time dateTime={row.at}>{time}</time> : right}
        </div>
      )}
    </li>
  );
}

/** The 14 px marker. Colours cross-fade (180 ms) when a row changes state; only the current one pulses. */
function Dot({ state }: { state: TimelineState }) {
  return (
    <span
      data-slot="timeline-dot"
      className={cn(
        "relative grid size-3.5 shrink-0 place-items-center rounded-full border-ink transition-[background-color,border-width,opacity] duration-(--dur-ui) ease-q",
        state === "done" && "border-0 bg-ink",
        state === "current" &&
          "border-2 animate-[q-pulse_1.6s_var(--ease-out-q)_3] motion-reduce:animate-none [[data-rm]_&]:animate-none",
        state === "next" && "border-[1.5px] opacity-40",
      )}
    >
      <Check
        aria-hidden
        strokeWidth={3.25}
        className={cn("size-2.5 text-ink-inverse transition-opacity duration-(--dur-ui) ease-q", state === "done" ? "opacity-100" : "opacity-0")}
      />
      <span
        className={cn(
          "absolute size-1.5 rounded-full bg-ink transition-opacity duration-(--dur-ui) ease-q",
          state === "current" ? "opacity-100" : "opacity-0",
        )}
      />
    </span>
  );
}

/**
 * The line from this row's marker to the next one's, 4 px clear of both. Solid toward a done or current row,
 * dashed toward a step that hasn't happened. Keyed by the next row: when a new row arrives, the line to it
 * mounts and grows from the top.
 */
function Connector({ target, isNew, reduced }: { target: Keyed; isNew: (key: string) => boolean; reduced: boolean }) {
  const ref = useRef<HTMLSpanElement>(null);
  const grows = useRef<boolean | null>(null);
  const played = useRef(false);
  const targetKey = target.key;

  useLayoutEffect(() => {
    if (grows.current === null) grows.current = isNew(targetKey);
    const el = ref.current;
    if (!grows.current || played.current || reduced || !el || typeof el.animate !== "function") return;
    const run = el.animate([{ transform: "scaleY(0)" }, { transform: "scaleY(1)" }], {
      duration: ENTER_MS,
      easing: EASE,
      fill: "backwards",
    });
    run.onfinish = () => {
      played.current = true;
    };
    return () => run.cancel();
  }, [isNew, targetKey, reduced]);

  const future = target.state === "next";
  return (
    <span
      ref={ref}
      aria-hidden
      data-slot="timeline-line"
      className={cn(
        "absolute top-[23px] -bottom-px left-[11.5px] w-px origin-top",
        future
          ? "bg-[repeating-linear-gradient(to_bottom,var(--stroke-strong)_0_3px,transparent_3px_6px)]"
          : "bg-[color-mix(in_srgb,var(--text)_38%,transparent)]",
      )}
    />
  );
}

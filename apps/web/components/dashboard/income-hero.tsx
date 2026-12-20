"use client";

// IncomeHero (flow spec §6.2, R22, R31, D3, D10; job B2): the overview's moment, a solid card (radius 28, padding
// 32 / 24) in the hero slot.
//   "Income in December" (text-label; "· sample" in sample mode)
//   86 512 ₸            the month's income in tenge (passes, other income and Kepil fees), text-amount-xl, tabular;
//                       gold digits when there is income (the dashboard's one gold element), the ₸ at 0.42em text-2
//   [↗ +12% vs Nov]     the change chip (neutral): this month so far against the whole month before; hidden when
//                       the month before had no income. It sits after the amount and wraps under it on a phone.
//   0.2760 TAZ · 32 payments    text-body text-2: the coin amount (4 decimals, the network's unit) and the count
//   SixBars             the six months, at the bottom of the card (mt-auto), so the card is at least 300 px tall:
//                       the overview skeleton's hero box (components/flow/skeletons.tsx).
// No income ever: "No income yet", "0 ₸" in text-2 (not gold), outlined bars, no chip.
// Motion (the moment; `play` comes from useOverviewMoment, the first view in the session): the amount counts up
// from 0 in 600 ms (the contract's ticker for a confirmed hero amount), then one sheen sweeps the gold digits
// (1200 ms); the bars start growing 120 ms after the count. Later visits and reduced motion: the final values at once.
// Screen readers get the final amount once (the counting digits are hidden from them).

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { animate, useReducedMotionConfig } from "motion/react";
import { Minus, TrendingDown, TrendingUp } from "lucide-react";
import { useCoinUnit } from "@/components/primitives/network";
import { Badge } from "@/components/ui/badge";
import { formatZec, groupDigits } from "@/lib/format";
import { plural, useT } from "@/lib/i18n";
import { dashOverview } from "@/lib/i18n/flow/dash-overview";
import { dashShell } from "@/lib/i18n/flow/dash-shell";
import { cn } from "@/lib/utils";
import { SixBars, type BarMonth } from "./six-bars";

const EASE = [0.2, 0.8, 0.2, 1] as const;
const COUNT_MS = 600;
const SHEEN_MS = 1200;
/** The bars start this long after the count (§6.2). */
const BARS_AFTER_MS = 120;

/** Set once the overview's moment has played in this tab: later visits draw the final values at once (R62). */
export const OVERVIEW_SEEN_KEY = "qaqpa:dash:seen";

/**
 * True while the overview's first view in this session should play (count-up, sheen, growing bars, rising tiles).
 * Decided once per mount, before the first paint: the server and the first render draw the final values, and a
 * layout effect switches to the moment only when the session hasn't seen it, motion isn't reduced and there is
 * income to show. Remounting (a tab switch and back) finds the flag set and stays still.
 */
export function useOverviewMoment(hasIncome: boolean): boolean {
  const reduced = useReducedMotionConfig() ?? false;
  const [play, setPlay] = useState(false);
  const decided = useRef(false);
  useLayoutEffect(() => {
    if (decided.current) return;
    decided.current = true;
    if (reduced || !hasIncome) return;
    let seen = false;
    try {
      seen = window.sessionStorage.getItem(OVERVIEW_SEEN_KEY) === "1";
      window.sessionStorage.setItem(OVERVIEW_SEEN_KEY, "1");
    } catch {
      seen = true; // storage blocked: never replay on every visit
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- decided before paint, once per mount
    if (!seen) setPlay(true);
  }, [reduced, hasIncome]);
  return play;
}

/** One month of the hero: income in tiyn and zatoshi (exact), and its payment count. */
export interface IncomeMonth {
  /** "2026-12" */
  month: string;
  /** Passes, other income and Kepil fees, in tiyn. */
  tiyn: number;
  /** The same in zatoshi. */
  zat: number;
  /** Ledger rows in the month. */
  payments: number;
}

/** Whole tenge, half up (formatKzt rounds the same way). */
const wholeTenge = (tiyn: number) => Math.floor((tiyn + 50) / 100);

/** zatoshi → "0.2760": at most 4 decimals, half up, trailing zeros trimmed by formatZec. Exact (integers). */
function zecFourDecimals(zat: number): string {
  const units = Math.floor((zat + 5_000) / 10_000); // 1e-4 ZEC
  const int = Math.floor(units / 10_000);
  const frac = String(units % 10_000).padStart(4, "0");
  return `${int}.${frac}`;
}

/** Whole percent change, or null when the month before had nothing to compare with. */
export function monthChange(current: number, previous: number): number | null {
  if (!(previous > 0)) return null;
  return Math.round(((current - previous) / previous) * 100);
}

export interface IncomeHeroProps {
  /** Six months, oldest first; the last one is the current month. */
  months: readonly IncomeMonth[];
  /** No income ever: "No income yet", a grey 0, outlined bars. */
  empty?: boolean;
  /** Sample mode: the label says so. */
  sample?: boolean;
  /** The moment (useOverviewMoment): count up, sheen, grow the bars. */
  play?: boolean;
  className?: string;
}

export function IncomeHero({ months, empty = false, sample = false, play = false, className }: IncomeHeroProps) {
  const t = useT(dashOverview);
  const tsh = useT(dashShell);
  const unit = useCoinUnit();
  const reduced = useReducedMotionConfig() ?? false;

  const cur = months[months.length - 1];
  const prev = months.length > 1 ? months[months.length - 2] : null;
  const mo = (m: string) => Number(m.slice(5, 7)) - 1;
  const full = t("months").split(" ");
  const compare = t("compare").split(" ");

  const tenge = wholeTenge(cur.tiyn);
  const digits = groupDigits(String(tenge));
  const gold = !empty && tenge > 0;
  const change = empty || !prev ? null : monthChange(cur.tiyn, prev.tiyn);

  const payments = plural(t.lang, cur.payments, {
    one: t("payments.one", { n: cur.payments }),
    few: t("payments.few", { n: cur.payments }),
    many: t("payments.many", { n: cur.payments }),
    other: t("payments.other", { n: cur.payments }),
  });
  const label = empty ? t("hero.empty") : capitalize(t("hero.label", { month: full[mo(cur.month)] ?? cur.month }));

  // ---------- the count-up (before paint, so the final number never flashes first), then the sheen
  const countRef = useRef<HTMLSpanElement>(null);
  const sheenRef = useRef<HTMLSpanElement>(null);
  const [sweep, setSweep] = useState(false);
  useLayoutEffect(() => {
    const el = countRef.current;
    if (!play || !el || !gold || reduced) return;
    el.textContent = "0";
    const controls = animate(0, tenge, {
      duration: COUNT_MS / 1000,
      ease: EASE as unknown as [number, number, number, number],
      onUpdate: (v) => {
        el.textContent = groupDigits(String(Math.round(v)));
      },
      onComplete: () => {
        el.textContent = digits;
        setSweep(true);
      },
    });
    return () => {
      controls.stop();
      el.textContent = digits;
    };
  }, [play, gold, reduced, tenge, digits]);
  useEffect(() => {
    const el = sheenRef.current;
    if (!sweep || !el || typeof el.animate !== "function") return;
    const run = el.animate(
      [
        { backgroundPosition: "100% 0", opacity: 1 },
        { backgroundPosition: "0% 0", opacity: 1 },
      ],
      { duration: SHEEN_MS, easing: "linear" },
    );
    return () => run.cancel();
  }, [sweep]);

  const bars: BarMonth[] = months.map((m) => ({ month: m.month, kzt: m.tiyn / 100, payments: m.payments }));

  return (
    <section
      data-slot="income-hero"
      aria-labelledby="income-hero-label"
      className={cn("surface flex min-h-[300px] min-w-0 flex-col rounded-hero p-6 sm:p-8", className)}
    >
      <h2 id="income-hero-label" className="text-label">
        {label}
        {sample && ` ${tsh("sample.heroSuffix")}`}
      </h2>

      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5">
        <p className="text-amount-xl" data-slot="hero-amount">
          <span className="sr-only">{`${digits} ₸`}</span>
          <span aria-hidden className="relative inline-grid items-baseline">
            {/* the final digits hold the width, so nothing beside the number moves while it counts */}
            <span className="invisible col-start-1 row-start-1">{digits}</span>
            <span
              ref={countRef}
              data-gold={gold || undefined}
              className={cn("col-start-1 row-start-1 text-right", gold ? "text-gold-ink" : "text-ink-2")}
            >
              {digits}
            </span>
            {gold && (
              <span
                ref={sheenRef}
                className="pointer-events-none col-start-1 row-start-1 bg-clip-text text-right text-transparent opacity-0 [--sheen:rgba(255,246,222,0.95)] light:[--sheen:#f4b728]"
                style={{
                  backgroundImage: "linear-gradient(105deg, transparent 44%, var(--sheen) 50%, transparent 56%)",
                  backgroundSize: "250% 100%",
                  backgroundRepeat: "no-repeat",
                  backgroundPosition: "100% 0",
                }}
              >
                {digits}
              </span>
            )}
            <span aria-hidden className="amount-unit col-start-2 row-start-1">
              ₸
            </span>
          </span>
        </p>
        {change !== null && prev && (
          <Badge variant="neutral" className="text-small text-ink-2" data-slot="delta-chip">
            {change > 0 ? <TrendingUp aria-hidden /> : change < 0 ? <TrendingDown aria-hidden /> : <Minus aria-hidden />}
            <span>
              {t(change > 0 ? "delta.up" : change < 0 ? "delta.down" : "delta.same", {
                pct: Math.abs(change).toLocaleString(t.lang === "en" ? "en-GB" : t.lang === "ru" ? "ru-RU" : "kk-KZ"),
                month: compare[mo(prev.month)] ?? prev.month,
              })}
            </span>
            <span className="sr-only">. {t("delta.note", { month: full[mo(prev.month)] ?? prev.month })}</span>
          </Badge>
        )}
      </div>

      <p className="mt-1 text-body text-ink-2 tabular-nums">
        {t("hero.line", { zec: formatZec(zecFourDecimals(cur.zat), { unit, minDecimals: 0 }), payments })}
      </p>

      <SixBars months={bars} empty={empty} grow={play} delay={BARS_AFTER_MS} className="mt-auto" />
    </section>
  );
}

function capitalize(s: string): string {
  return s ? s[0].toLocaleUpperCase() + s.slice(1) : s;
}

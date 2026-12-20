"use client";

// SixBars (flow spec §6.2, R22, R31; job B2): the overview's six months of income under the hero number.
//   128 px tall, the card's full width: six equal columns, oldest left, the current month right. In each column a
//   bar (40 px wide from 768 px, 28 below; top corners 6 px) standing on a hairline baseline, and the month's short
//   name under it ("Jul", «июл.», «шіл.»; text-small text-2, the current month text-1).
//   Past months are text-1 at 22%, the current month text-1 at 90%: the darkest bar is now. Heights are
//   proportional to the month's tenge income, the tallest at the top of the bar area less 12 px of headroom.
//   No income ever (`empty`): every bar is a 1 px outline of the full bar area, open at the bottom (the skeleton's
//   shape), so nothing pretends to be a trend.
// Each column is a link (the whole 128 px column, at least 40 px wide) to the ledger for that month
// (/dashboard/ledger?from=YYYY-MM-01&to=YYYY-MM-last). The clicked bar's month label carries the `ledger-month`
// view-transition name, the partner of the ledger's chosen period chip, so the label morphs into the chip (§1.5).
// Only the clicked bar carries the name (names must be unique on a page).
// Hover or keyboard focus shows a tooltip above the bar: "Nov · 36 000 ₸ · 9 payments". The link's accessible name
// says the same in full ("November: 36 000 ₸, 9 payments. Show in the ledger"); the tooltip is hidden from it.
// Tenge only here (the hero line gives the coin amount). Nothing is gold (bars are never money that confirms).
// Motion: with `grow` (the overview's first view in the session) the bars grow scaleY 0 → 1 from the bottom,
// 640 ms ease-q, 40 ms apart, after `delay` ms. Otherwise, and under reduced motion, they are drawn at once.

import Link from "next/link";
import { ViewTransition, useState } from "react";
import { motion, useReducedMotionConfig } from "motion/react";
import { NAV_FORWARD } from "@/components/flow/page-transition";
import { formatKzt } from "@/lib/format";
import { plural, useT } from "@/lib/i18n";
import { dashOverview } from "@/lib/i18n/flow/dash-overview";
import { states } from "@/lib/i18n/flow/states";
import { cn } from "@/lib/utils";

const EASE = [0.2, 0.8, 0.2, 1] as const;

export interface BarMonth {
  /** "2026-11" */
  month: string;
  /** The month's income in tenge (passes, other income and Kepil fees), whole or with tiyn. */
  kzt: number;
  /** Payments in the month (ledger rows). */
  payments: number;
}

/** "2026-11" → "/dashboard/ledger?from=2026-11-01&to=2026-11-30": the ledger filtered to that month. */
export function ledgerMonthHref(month: string): string {
  const [y, m] = month.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `/dashboard/ledger?from=${month}-01&to=${month}-${String(last).padStart(2, "0")}`;
}

/** Bar heights as a share of the bar area (0–1), proportional to income; the tallest is 1. */
export function barShares(months: readonly Pick<BarMonth, "kzt">[]): number[] {
  const max = Math.max(0, ...months.map((m) => m.kzt));
  return months.map((m) => (max > 0 ? Math.max(0, m.kzt) / max : 0));
}

export interface SixBarsProps {
  /** Six months, oldest first; the last one is the current month. */
  months: readonly BarMonth[];
  /** No income ever: outlined bars. */
  empty?: boolean;
  /** The first view in the session: the bars grow from the bottom. */
  grow?: boolean;
  /** Milliseconds before the first bar starts growing. */
  delay?: number;
  className?: string;
}

/** Headroom above the tallest bar inside the bar area, in px (room for the tooltip and air under the hero line). */
const HEADROOM = 12;

export function SixBars({ months, empty = false, grow = false, delay = 0, className }: SixBarsProps) {
  const t = useT(dashOverview);
  const ts = useT(states);
  const reduced = useReducedMotionConfig() ?? false;
  // The bar whose label morphs into the ledger's period chip: set on click, before the navigation starts.
  const [active, setActive] = useState<string | null>(null);

  const short = ts("clock.months").split(" ");
  const full = t("months").split(" ");
  const shares = barShares(months);
  const last = months.length - 1;
  const animate = grow && !reduced && !empty;

  const words = (m: BarMonth) => {
    const n = m.payments;
    const payments = plural(t.lang, n, {
      one: t("payments.one", { n }),
      few: t("payments.few", { n }),
      many: t("payments.many", { n }),
      other: t("payments.other", { n }),
    });
    return { kzt: formatKzt(m.kzt), payments };
  };

  return (
    <div data-slot="six-bars" className={cn("relative h-32 w-full min-w-0", className)}>
      {/* one baseline under every bar, above the month names (pt-2 + a 20 px line = 28 px) */}
      <span aria-hidden className="pointer-events-none absolute inset-x-0 bottom-7 h-px bg-stroke" />
      <ul aria-label={t("bars.title")} className="relative grid h-full grid-cols-6">
        {months.map((m, i) => {
          const mo = Number(m.month.slice(5, 7)) - 1;
          const current = i === last;
          const w = words(m);
          const name = full[mo] ?? m.month;
          const aria = capitalize(t("bars.link", { month: name, kzt: w.kzt, payments: w.payments }));
          const tip = t("bars.tip", { month: short[mo] ?? m.month, kzt: w.kzt, payments: w.payments });
          const label = (
            <span className={cn("block text-small leading-5 whitespace-nowrap", current ? "text-ink" : "text-ink-2")}>{short[mo] ?? m.month}</span>
          );
          // Tooltips near the card's edges hang inwards, so none is cut at 320 px.
          const align = i < 2 ? "left-0" : i > last - 2 ? "right-0" : "left-1/2 -translate-x-1/2";
          return (
            <li key={m.month} className="flex min-w-0 justify-center">
              <Link
                href={ledgerMonthHref(m.month)}
                transitionTypes={NAV_FORWARD}
                onClick={() => setActive(m.month)}
                aria-label={aria}
                data-month={m.month}
                className={cn(
                  "group relative flex h-full w-full max-w-14 min-w-0 flex-col items-center rounded-control",
                  "outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-(--focus)",
                )}
              >
                {/* the bar area: bars stand on the baseline */}
                <span className="relative flex w-full flex-1 items-end justify-center" style={{ paddingTop: HEADROOM }}>
                  <span className="relative flex h-full w-7 items-end md:w-10">
                    {empty ? (
                      <span data-bar className="block h-full w-full rounded-t-[6px] border border-b-0 border-stroke-strong transition-colors duration-(--dur-ui) ease-q group-hover:border-ink-3" />
                    ) : (
                      <motion.span
                        key={animate ? "grow" : "still"}
                        data-bar
                        data-share={shares[i].toFixed(4)}
                        initial={animate ? { scaleY: 0 } : false}
                        animate={{ scaleY: 1 }}
                        transition={animate ? { duration: 0.64, ease: EASE, delay: delay / 1000 + i * 0.04 } : { duration: 0 }}
                        style={{ height: `${shares[i] * 100}%`, transformOrigin: "50% 100%" }}
                        className={cn(
                          "block w-full rounded-t-[6px] transition-colors duration-(--dur-ui) ease-q",
                          current ? "bg-ink/90" : "bg-ink/22 group-hover:bg-ink/35 group-focus-visible:bg-ink/35",
                        )}
                      />
                    )}
                    {/* the tooltip sits just above the bar's top */}
                    <span
                      aria-hidden
                      className={cn(
                        "pointer-events-none absolute z-10 mb-2 rounded-chip border border-stroke-strong bg-surface-3 px-2.5 py-1.5 text-small whitespace-nowrap text-ink tabular-nums shadow-lg",
                        "opacity-0 transition-opacity duration-(--dur-ui) ease-q group-hover:opacity-100 group-focus-visible:opacity-100",
                        align,
                      )}
                      style={{ bottom: empty ? "100%" : `${shares[i] * 100}%` }}
                    >
                      {tip}
                    </span>
                  </span>
                </span>
                <span className="pt-2">
                  {active === m.month ? (
                    <ViewTransition name="ledger-month" share="morph" default="none">
                      {label}
                    </ViewTransition>
                  ) : (
                    label
                  )}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function capitalize(s: string): string {
  return s ? s[0].toLocaleUpperCase() + s.slice(1) : s;
}

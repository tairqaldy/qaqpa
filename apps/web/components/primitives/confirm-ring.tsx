"use client";

import { AnimatePresence, motion, useReducedMotionConfig } from "motion/react";
import { plural, useT } from "@/lib/i18n";
import { live } from "@/lib/i18n/flow/live";
import { cn } from "@/lib/utils";

/** A new filled arc draws in 320 ms (the contract's enter duration), ease-q. */
const DRAW = { duration: 0.32, ease: [0.2, 0.8, 0.2, 1] as const };
const FADE = { duration: 0.15, ease: "linear" as const };
/** The spec's gap between arcs, in degrees. */
const GAP_DEG = 2;
/** At 20 and 28 px a 2° gap is under half a pixel; keep at least this much arc length between segments. */
const MIN_GAP_PX = 1.5;

const STROKE: Record<20 | 28, number> = { 20: 2.5, 28: 3 };

/** Point on the circle, 0° at 12 o'clock, clockwise. */
function at(c: number, r: number, deg: number) {
  const a = ((deg - 90) * Math.PI) / 180;
  return `${(c + r * Math.cos(a)).toFixed(3)} ${(c + r * Math.sin(a)).toFixed(3)}`;
}

/** An SVG path for the arc from `from` to `to` degrees (a full circle as two half arcs). */
function arc(c: number, r: number, from: number, to: number) {
  if (to - from >= 359.99) return `M ${at(c, r, 0)} A ${r} ${r} 0 1 1 ${at(c, r, 180)} A ${r} ${r} 0 1 1 ${at(c, r, 360)}`;
  const large = to - from > 180 ? 1 : 0;
  return `M ${at(c, r, from)} A ${r} ${r} 0 ${large} 1 ${at(c, r, to)}`;
}

/** The ring's accessible name in the current language: "0 of 1 confirmation", "2 of 3 confirmations", «0 из 1 подтверждения». */
export function useConfirmLabel(): (have: number, need: number) => string {
  const t = useT(live);
  return (have, need) => {
    const total = Math.max(1, Math.floor(need));
    const filled = Math.min(total, Math.max(0, Math.floor(have)));
    const word = plural(t.lang, total, { one: t("ring.word.one"), other: t("ring.word.many") });
    return t("ring.label", { have: filled, need: total, word });
  };
}

/**
 * Confirmations as a ring (flow spec §1.4): an SVG circle split into `need` arcs with gaps between them
 * (2°, or 1.5 px of arc where 2° would vanish at this size); a single arc is a whole circle. Filled arcs are
 * text-1, empty ones stroke-strong. An arc that fills after mount draws with pathLength 0 → 1 in 320 ms;
 * arcs already filled on mount are drawn at once. Reduced motion: a 150 ms fade, no drawing.
 * `role="img"` with the count as its name ("0 of 3 confirmations"), so colour is never the only signal.
 */
export function ConfirmRing({ have, need, size = 20, className }: { have: number; need: number; size?: 20 | 28; className?: string }) {
  const labelOf = useConfirmLabel();
  const reduced = useReducedMotionConfig();
  const total = Math.max(1, Math.floor(need));
  const filled = Math.min(total, Math.max(0, Math.floor(have)));
  const sw = STROKE[size];
  const c = size / 2;
  const r = c - sw / 2;
  const gap = total === 1 ? 0 : Math.max(GAP_DEG, (MIN_GAP_PX / r) * (180 / Math.PI));
  const step = 360 / total;
  const arcs = Array.from({ length: total }, (_, i) => arc(c, r, i * step + gap / 2, (i + 1) * step - gap / 2));
  const label = labelOf(filled, total);

  return (
    <svg
      role="img"
      aria-label={label}
      data-slot="confirm-ring"
      data-have={filled}
      data-need={total}
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      fill="none"
      strokeWidth={sw}
      strokeLinecap="butt"
      className={cn("shrink-0", className)}
    >
      {arcs.map((d, i) => (
        <path key={`e${i}`} d={d} className="stroke-stroke-strong" />
      ))}
      <AnimatePresence initial={false}>
        {arcs.slice(0, filled).map((d, i) => (
          <motion.path
            key={`f${i}`}
            d={d}
            className="stroke-ink"
            initial={reduced ? { opacity: 0 } : { pathLength: 0 }}
            animate={reduced ? { opacity: 1 } : { pathLength: 1 }}
            exit={{ opacity: 0, transition: FADE }}
            transition={reduced ? FADE : DRAW}
          />
        ))}
      </AnimatePresence>
    </svg>
  );
}

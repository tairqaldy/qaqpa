"use client";

import { useSyncExternalStore } from "react";
import { AnimatePresence, motion } from "motion/react";
import { cn } from "@/lib/utils";

// prefers-reduced-motion, live, false on the server (so hydration never disagrees).
const RM = "(prefers-reduced-motion: reduce)";
function subscribeRM(cb: () => void) {
  const m = window.matchMedia(RM);
  m.addEventListener("change", cb);
  return () => m.removeEventListener("change", cb);
}
const useReducedMotionLive = () => useSyncExternalStore(subscribeRM, () => window.matchMedia(RM).matches, () => false);

/** Contract motion: 180 ms (UI), ease-q. */
const ROLL = { duration: 0.18, ease: [0.2, 0.8, 0.2, 1] as const };
const INSTANT = { duration: 0 };

/**
 * A changing number (the live block height): only the characters that changed roll, the new one up from
 * 8 px below, the old one out 8 px above, 180 ms (spec §1.8). Nothing moves on mount, it never counts
 * through in-between values, and under reduced motion the swap is instant. Tabular figures, so the
 * width holds. The SSR HTML already carries the final text.
 *
 * Positions are keyed from the right, so "999" to "1 000" keeps the ones, tens and hundreds in place.
 * Screen readers get the whole text once (the per-character spans are aria-hidden).
 *   <DigitRoll text={groupDigits(String(height))} />
 */
export function DigitRoll({ text, className }: { text: string; className?: string }) {
  const reduced = useReducedMotionLive();
  const chars = Array.from(text);
  const n = chars.length;
  return (
    <span className={cn("relative inline-block whitespace-pre tabular-nums", className)}>
      {/* The whole text for screen readers, kept out of a selection so a copy gives the visible digits once. */}
      <span className="sr-only select-none">{text}</span>
      <span aria-hidden>
        {chars.map((ch, i) => (
          // Each cell clips to its line box (clip-path, so the baseline holds): a digit leaving or entering
          // beyond the line is cut, like an odometer, at small sizes too.
          <span key={n - i} className="relative inline-block [clip-path:inset(0_-0.25em)]">
            <AnimatePresence mode="popLayout" initial={false}>
              <motion.span
                key={ch}
                className="inline-block"
                initial={reduced ? false : { y: 8, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                exit={{ y: -8, opacity: 0 }}
                transition={reduced ? INSTANT : ROLL}
              >
                {ch}
              </motion.span>
            </AnimatePresence>
          </span>
        ))}
      </span>
    </span>
  );
}

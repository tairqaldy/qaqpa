"use client";

import { useState } from "react";
import { AnimatePresence, motion, useReducedMotionConfig } from "motion/react";
import { cn } from "@/lib/utils";

/** The `digit` motion (flow spec §1.3): 180 ms, ease-q. */
const ROLL = { duration: 0.18, ease: [0.2, 0.8, 0.2, 1] as const };
const INSTANT = { duration: 0 };

/**
 * A value that ticks with the chain or is re-quoted: the live block height, a new quote, a renewed date.
 * Only the characters that changed roll (the new one up from 8 px below, the old one out 8 px above,
 * 180 ms); unchanged ones stay. Nothing moves on mount, it never counts through in-between values, and
 * under reduced motion (the OS setting, or MotionConfig "always" from ?rm=1) the swap is instant.
 * This amends the contract's 600 ms ticker, which stays for count-ups of a confirmed hero amount (§1.3).
 *
 * Positions are keyed from the right, so "999" → "1 000" keeps the ones, tens and hundreds in place; a
 * character that appears after mount (the new leading "1") rolls in. Tabular figures keep the width.
 * The SSR HTML already carries the final text; screen readers get the whole text once.
 *   <DigitRoll text={groupDigits(String(height))} />
 * Same API as components/landing/parts/digit-roll.tsx, so that file can become a re-export later.
 */
export function DigitRoll({ text, className }: { text: string; className?: string }) {
  const reduced = useReducedMotionConfig();
  // The length at mount: cells beyond it were added later and may roll in; the rest never animate on mount.
  const [mountLength] = useState(() => Array.from(text).length);
  const chars = Array.from(text);
  const n = chars.length;
  return (
    <span data-slot="digit-roll" className={cn("relative inline-block whitespace-pre tabular-nums", className)}>
      <span className="sr-only select-none">{text}</span>
      <span aria-hidden>
        {chars.map((ch, i) => {
          const pos = n - i;
          return (
            // Each cell clips to its line box (clip-path keeps the baseline), so a character leaving or
            // entering beyond the line is cut like an odometer, at small sizes too.
            <span key={pos} className="relative inline-block [clip-path:inset(0_-0.25em)]">
              <AnimatePresence mode="popLayout" initial={!reduced && pos > mountLength}>
                <motion.span
                  key={ch}
                  className="inline-block"
                  initial={reduced ? false : { y: 8, opacity: 0 }}
                  animate={reduced ? { opacity: 1 } : { y: 0, opacity: 1 }}
                  exit={reduced ? { opacity: 0 } : { y: -8, opacity: 0 }}
                  transition={reduced ? INSTANT : ROLL}
                >
                  {ch}
                </motion.span>
              </AnimatePresence>
            </span>
          );
        })}
      </span>
    </span>
  );
}

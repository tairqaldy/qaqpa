"use client";

import { useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { SampleTag } from "@/components/landing/parts/sample-tag";
import { GlassCard } from "@/components/primitives/glass-card";
import { Money, Tenge } from "@/components/primitives/money";
import { StatusChip } from "@/components/primitives/status-chip";
import { useT } from "@/lib/i18n";
import { states } from "@/lib/i18n/flow/states";
import { heroCard } from "@/lib/i18n/landing/hero-card";
import { cn } from "@/lib/utils";

/** The three moments of the hero's sample pass (.loop/web/landing-spec.md §2.4). */
export type Phase = "awaiting" | "seen" | "youreIn";
export const PHASES: readonly Phase[] = ["awaiting", "seen", "youreIn"];

/** Sample figures (§1.9): every one sits under the SampleTag. */
const SAMPLE = { zec: "0.0064", kzt: 2000 } as const;

/**
 * The hero's sample pass card (§2.2, §2.3). A solid card, 400 wide from 1024 up and full width below, radius 20,
 * padding 24, no spotlight and no tilt. Rows: the channel and the Sample chip; the pass number; the amount with
 * tenge under it; the status chip with the `action` slot (the hero's Replay button) on the right; one line that
 * says what the phase means, inside <p aria-live={live}>.
 *
 * Gold only at "You’re in": the amount and the chip. The amount's colour crossfades 320 ms. When `sheen` turns
 * true a light band crosses the amount once (1200 ms, linear); never with reduced motion. The hero turns it on at
 * its first "You’re in" only.
 *
 * The three lines share one grid cell, so the card keeps the height of the longest and nothing below it moves
 * when the phase changes; they crossfade in place (the chip already carries the rise). Screen readers get one
 * plain copy of the current line; while the region is polite (Replay) it starts with the chip's word, so each
 * announcement says the state and not only the explanation.
 *
 * Width: full width up to 400 (358 at 390), exactly 400 from 1024. The testing hook is `data-card-phase`, so it
 * never collides with the hero section's `data-phase` (§2.4).
 */
export function HeroPassCard({
  phase,
  sheen = false,
  action,
  live = "off",
  className,
}: {
  phase: Phase;
  /** Runs the gold sheen across the amount once, each time it turns true. */
  sheen?: boolean;
  /** Right of the chip, e.g. the hero's Replay button (36 visible, 44 hit). */
  action?: React.ReactNode;
  /** "off" while the first run plays on load, "polite" on Replay (§2.4). */
  live?: "off" | "polite";
  className?: string;
}) {
  const t = useT(heroCard);
  const tState = useT(states);
  const reduce = useReducedMotion();
  const gold = phase === "youreIn";

  return (
    <GlassCard
      variant="solid"
      spotlight={false}
      role="group"
      aria-label={t("aria")}
      data-card-phase={phase}
      className={cn("w-full max-w-100 p-6 shadow-(--shadow-q) lg:w-100", className)}
    >
      <div className="flex items-start justify-between gap-3">
        <p lang="en" className="min-w-0 text-h3 text-ink">
          {t("title")}
        </p>
        <SampleTag />
      </div>
      <p className="text-small text-ink-3">{t("sub")}</p>

      <div className="mt-6 grid justify-items-start gap-1">
        <span className="relative block">
          <Money
            zec={SAMPLE.zec}
            size="lg"
            confirmed={gold}
            className="transition-colors duration-(--dur-enter) ease-q *:transition-colors *:duration-(--dur-enter) *:ease-q"
          />
          {sheen && !reduce && <Sheen />}
        </span>
        <Tenge kzt={SAMPLE.kzt} approx className="text-small text-ink-3" />
      </div>

      <div className="mt-4 flex min-h-9 items-center justify-between gap-3">
        <StatusChip kind="pass" status={phase} />
        {action}
      </div>

      <p aria-live={live} className="mt-2 grid text-small text-ink-2">
        <span className="sr-only">
          {live === "polite" ? `${tState(`pass.${phase}`)}. ${t(`line.${phase}`)}` : t(`line.${phase}`)}
        </span>
        {PHASES.map((p) => (
          <span
            key={p}
            aria-hidden
            className={cn(
              "col-start-1 row-start-1 transition-[opacity,visibility] duration-(--dur-ui) ease-q",
              p === phase ? "opacity-100" : "invisible opacity-0",
            )}
          >
            {t(`line.${p}`)}
          </span>
        ))}
      </p>
    </GlassCard>
  );
}

/**
 * The sheen's band (§2.4): 40% of the amount's width, 100°, in `--sheen`: white at 55% in the dark theme; in the
 * light theme bright gold (#F4B728 at 95%), because white over the dark #8A5D00 gold reads beige, a fade rather
 * than a shine. The band sits in the middle of an image three amounts wide, so moving that image from 100% to 0%
 * carries it from half a width off the left edge to half a width off the right, the same path as
 * translateX(-100%) to translateX(100%) on a one-width band. It animates background-position (one small repaint
 * per frame for 1.2 s) rather than transform, because the band is clipped to the glyphs.
 */
const BAND: React.CSSProperties = {
  backgroundImage: "linear-gradient(100deg, transparent 43.3%, var(--sheen) 50%, transparent 56.7%)",
  backgroundSize: "300% 100%",
  backgroundRepeat: "no-repeat",
  WebkitBackgroundClip: "text",
  backgroundClip: "text",
};

/**
 * One light band across the amount, 1200 ms linear (§2.4). The band is clipped to the figures (a transparent copy
 * of the amount with background-clip: text over the real one), so the light runs through the gold and the card
 * around it never flashes. The card mounts it each time `sheen` turns true (never with reduced motion); it plays
 * once and then removes itself, so the copy of the amount lives only for the 1.2 s of the sweep.
 */
function Sheen() {
  const [done, setDone] = useState(false);
  if (done) return null;
  return (
    <motion.span
      aria-hidden
      data-slot="sheen"
      className="pointer-events-none absolute inset-0 text-transparent [--sheen:rgba(255,255,255,0.55)] **:text-transparent! light:[--sheen:rgba(244,183,40,0.95)]"
      style={BAND}
      initial={{ backgroundPosition: "100% 0%" }}
      animate={{ backgroundPosition: "0% 0%" }}
      transition={{ duration: 1.2, ease: "linear" }}
      onAnimationComplete={() => setDone(true)}
    >
      <Money zec={SAMPLE.zec} size="lg" />
    </motion.span>
  );
}

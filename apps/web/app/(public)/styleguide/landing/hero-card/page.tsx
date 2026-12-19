"use client";

// Style guide: the hero's sample pass card (components/landing/parts/hero-pass-card.tsx, landing-spec §2.2–§2.5).
// The three phases side by side (stacked below 1024), a button that runs the gold sheen on the "You’re in" card,
// and one card with the action slot filled the way the hero fills it. Dev chrome is English (lang="en"); the
// cards follow ?lang= like every page. Three 400 px cards and two 24 px gaps make 1248, more than the 1200
// landing box, so the phase section (its header, the row and the sheen button) shares one 1248 column.

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, RotateCcw, Sparkles } from "lucide-react";
import { HeroPassCard, PHASES, type Phase } from "@/components/landing/parts/hero-pass-card";
import { PublicShell } from "@/components/shell/public-shell";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/i18n";
import { shared } from "@/lib/i18n/landing/shared";

export default function Page() {
  const t = useT(shared);
  const [sheen, setSheen] = useState(false);
  const [phase, setPhase] = useState<Phase>("youreIn");
  const [running, setRunning] = useState(false);
  const timers = useRef<number[]>([]);

  useEffect(() => () => timers.current.forEach((id) => window.clearTimeout(id)), []);

  /** Off, then on in the next frame: the card sees `sheen` turn true again and sweeps once more. */
  function playSheen() {
    setSheen(false);
    requestAnimationFrame(() => setSheen(true));
  }

  /**
   * The hero's Replay schedule (§2.4): awaiting at 0, seen at 1400, "You’re in" at 2800, hold at 5800, no sheen.
   * While a run plays the button stays in place and focusable but aria-disabled (Button dims it and drops pointer
   * events), so keyboard focus is never lost; Enter and Space still fire, hence the guard.
   */
  function replay() {
    if (running) return;
    setRunning(true);
    setPhase("awaiting");
    timers.current = [
      window.setTimeout(() => setPhase("seen"), 1400),
      window.setTimeout(() => setPhase("youreIn"), 2800),
      window.setTimeout(() => setRunning(false), 5800),
    ];
  }

  return (
    <PublicShell width="landing" nav mainClassName="max-w-none">
      <div className="grid gap-16 px-4 pt-12 pb-24 sm:px-6">
        <header lang="en" className="mx-auto grid w-full max-w-landing gap-6">
          <p className="text-label">Style guide · landing</p>
          <h1 className="text-display-2">Hero pass card</h1>
          <p className="prose-width text-lead">
            The sample pass the hero plays on load: waiting for payment, payment seen, then “You’re in” in gold with one
            sheen across the amount. Solid card, 400 px wide from 1024 up, full width below.
          </p>
          <p>
            <Link
              href="/styleguide/landing"
              className="inline-flex min-h-11 items-center gap-1.5 rounded-chip text-small underline decoration-stroke-strong underline-offset-4 hover:text-ink sm:min-h-0"
            >
              <ArrowLeft aria-hidden className="size-3.5" />
              Landing parts
            </Link>
          </p>
        </header>

        <section aria-labelledby="phases-h" className="grid gap-8 border-t border-stroke pt-12">
          <header lang="en" className="mx-auto grid w-full max-w-[1248px] gap-2">
            <h2 id="phases-h" className="text-h2">
              Three phases
            </h2>
            <p className="prose-width text-small">
              Gold only on the “You’re in” amount and chip. Each card keeps the height of the longest line, so nothing
              below it moves when the phase changes.
            </p>
          </header>

          <ul className="mx-auto flex w-full max-w-[1248px] flex-col gap-6 lg:flex-row lg:flex-wrap lg:items-start">
            {PHASES.map((p) => (
              <li key={p} className="grid w-full gap-3 lg:w-auto">
                <p lang="en" className="text-label">
                  phase=&quot;{p}&quot;
                </p>
                <HeroPassCard phase={p} sheen={p === "youreIn" && sheen} />
              </li>
            ))}
          </ul>

          <div lang="en" className="mx-auto flex w-full max-w-[1248px] flex-wrap items-center gap-x-4 gap-y-2">
            <Button variant="secondary" onClick={playSheen} aria-describedby="sheen-note">
              <Sparkles aria-hidden className="size-4" />
              Play the sheen
            </Button>
            <p id="sheen-note" className="text-small">
              Sets <code className="text-mono">sheen</code> on the “You’re in” card: one band, 1200 ms. Nothing moves with
              reduced motion.
            </p>
          </div>
        </section>

        <section aria-labelledby="slot-h" className="grid gap-8 border-t border-stroke pt-12">
          <header lang="en" className="mx-auto grid w-full max-w-landing gap-2">
            <h2 id="slot-h" className="text-h2">
              Action slot
            </h2>
            <p className="prose-width text-small">
              The hero puts its Replay button right of the chip: ghost, 36 px with a 44 px hit area. Here it runs the
              hero’s replay schedule (seen at 1.4 s, “You’re in” at 2.8 s, ready again at 5.8 s, no sheen) and the
              line is a polite live region that starts with the state, as on Replay. During a run the button stays
              focusable but disabled.
            </p>
          </header>
          <div className="mx-auto w-full max-w-landing">
            <HeroPassCard
              phase={phase}
              live="polite"
              action={
                <Button variant="ghost" size="sm" onClick={replay} aria-disabled={running || undefined} className="-mr-3">
                  <RotateCcw aria-hidden className="size-3.5" />
                  {t("replay")}
                </Button>
              }
            />
          </div>
        </section>
      </div>
    </PublicShell>
  );
}

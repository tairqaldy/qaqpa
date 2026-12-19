"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { motion, useInView } from "motion/react";
import { useReducedMotionSafe, useWide } from "./progress";
import { ArrowRight, Eye, Lock, RotateCcw, ShieldCheck, Store, User } from "lucide-react";
import { GlassCard } from "@/components/primitives/glass-card";
import { useCoinUnit } from "@/components/primitives/network";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/i18n";
import { start } from "@/lib/i18n/start";
import { cn } from "@/lib/utils";
import { ZecCoinSvg } from "./zec-coin";

type Kind = "transparent" | "shielded";

const EASE = [0.65, 0, 0.35, 1] as const;
const TRAVEL = 1.9; // s, the coin's trip
const START = 0.35; // s, pause before it leaves
/** On wide screens the two cards sit side by side: the shielded one starts later so the eye compares them in turn. */
const LAG = 0.8;

/**
 * "What is shielded?": the same coin sent twice. Transparent draws its path on a public line and the
 * chain row fills in with sender, receiver and amount. Shielded slides behind frosted glass and the row
 * shows only that a transaction happened, and its fee. Plays once when it scrolls into view (contract:
 * loops stop); "Play again" replays. Until then each value shows a grey dash, so a reader who jumps past
 * never sees an empty box. Reduced motion shows the end state, no movement.
 */
export function ShieldExplainer() {
  const t = useT(start);
  const reduced = useReducedMotionSafe();
  const wide = useWide();
  // Each scene plays once when it scrolls into view; "Play again" bumps this to replay both.
  const [replay, setReplay] = useState(1);

  return (
    <section id="shielded" aria-labelledby="shielded-title" className="scroll-mt-24">
      <div className="grid gap-3">
        <h2 id="shielded-title" tabIndex={-1} className="text-display-2 rounded-chip focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-4">
          {t("explainer.title")}
        </h2>
        <p className="text-lead prose-width">{t("explainer.lead")}</p>
      </div>

      <div className="mt-8 grid gap-4 md:grid-cols-2">
        <Scene kind="transparent" replay={replay} reduced={reduced} lag={0} />
        <Scene kind="shielded" replay={replay} reduced={reduced} lag={wide ? LAG : 0} />
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <p className="text-small">{t("explainer.note")}</p>
        <div className="flex flex-wrap items-center gap-1">
          {!reduced && (
            <Button variant="ghost" size="sm" onClick={() => setReplay((r) => r + 1)}>
              <RotateCcw aria-hidden />
              {t("explainer.replay")}
            </Button>
          )}
          <Button asChild variant="ghost" size="sm">
            <Link href="/privacy">
              {t("explainer.whoSees")}
              <ArrowRight aria-hidden />
            </Link>
          </Button>
        </div>
      </div>
    </section>
  );
}

function Scene({ kind, replay, reduced, lag }: { kind: Kind; replay: number; reduced: boolean; lag: number }) {
  const t = useT(start);
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { once: true, amount: 0.4 });
  const run = inView ? replay : 0;
  const unit = useCoinUnit();
  const shielded = kind === "shielded";
  // Before the first play the coin waits at the start; reduced motion jumps to the end state.
  const done = reduced;
  const animateTo = run > 0 || reduced;

  // Addresses are mono (contract); amounts use the amount style.
  const rows: { label: string; value: string | null; kind: "addr" | "amount" }[] = [
    { label: t("explainer.from"), value: shielded ? null : "tmA7c…q8Fz", kind: "addr" },
    { label: t("explainer.to"), value: shielded ? null : "tmKd2…3vRw", kind: "addr" },
    { label: t("explainer.amount"), value: shielded ? null : `0.25 ${unit}`, kind: "amount" },
    { label: t("explainer.fee"), value: `0.0001 ${unit}`, kind: "amount" },
  ];
  const trip = START + lag;

  return (
    <div ref={ref} className="grid">
      <GlassCard as="article" className="grid content-start gap-5 p-5 sm:p-6" aria-labelledby={`scene-${kind}`}>
        <div className="flex items-center justify-between gap-3">
          <h3 id={`scene-${kind}`} className="text-h3">
            {shielded ? t("explainer.shielded") : t("explainer.transparent")}
          </h3>
          <span aria-hidden className="grid size-8 place-items-center rounded-full border border-stroke text-ink-2">
            {shielded ? <ShieldCheck className="size-4" /> : <Eye className="size-4" />}
          </span>
        </div>

        <p className="sr-only">{shielded ? t("explainer.sceneShielded") : t("explainer.sceneTransparent")}</p>
        <Track key={reduced ? "still" : run} shielded={shielded} play={animateTo} instant={done} start={trip} you={t("explainer.you")} shop={t("explainer.shop")} />

        <p className="text-body text-ink-2">{shielded ? t("explainer.shieldedBody") : t("explainer.transparentBody")}</p>

        <div className="surface grid gap-2.5 rounded-control p-4">
          <p className="text-label">{t("explainer.ledger")}</p>
          <Reveal key={`h${run}`} delay={trip + TRAVEL * 0.6} play={animateTo} instant={done} placeholder="start" className="flex items-center gap-2 text-body font-medium text-ink">
            {shielded ? <ShieldCheck className="size-4 text-ink-2" aria-hidden /> : <Eye className="size-4 text-ink-2" aria-hidden />}
            {shielded ? t("explainer.happened") : t("explainer.public")}
          </Reveal>
          <dl className="grid grid-cols-[auto_1fr] items-center gap-x-4 gap-y-2">
            {rows.map((r, i) => (
              <div key={r.label} className="contents">
                <dt className="text-label">{r.label}</dt>
                <dd className="min-w-0 justify-self-end text-right">
                  <Reveal
                    key={`${r.label}${run}`}
                    delay={trip + TRAVEL * (shielded ? 0.65 : 0.45) + i * 0.22}
                    play={animateTo}
                    instant={done}
                    placeholder="end"
                    className="inline-flex"
                  >
                    {r.value ? (
                      <span className={cn("text-ink", r.kind === "addr" ? "text-mono" : "text-amount")}>{r.value}</span>
                    ) : (
                      <span className="inline-flex h-6 items-center gap-1.5 rounded-full border border-stroke px-2 text-label text-ink-2">
                        <Lock className="size-3" aria-hidden />
                        {t("explainer.hidden")}
                      </span>
                    )}
                  </Reveal>
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </GlassCard>
    </div>
  );
}

/**
 * A value that fades in (4 px rise) once the coin has passed. Before the first play it is invisible
 * (still read by screen readers); with `placeholder` a grey dash holds its place and crossfades out.
 */
function Reveal({
  children,
  delay,
  play,
  instant,
  placeholder,
  className,
}: {
  children: React.ReactNode;
  delay: number;
  play: boolean;
  instant: boolean;
  /** Show a grey dash at this side until the value arrives. */
  placeholder?: "start" | "end";
  className?: string;
}) {
  const side = placeholder === "start" ? "justify-self-start" : "justify-self-end";
  const transition = { duration: 0.32, ease: [0.2, 0.8, 0.2, 1] as const, delay: instant ? 0 : delay };
  const value = (
    <motion.span
      className={cn(className, placeholder && cn("[grid-area:1/1]", side))}
      initial={instant ? false : { opacity: 0, y: 4 }}
      animate={play ? { opacity: 1, y: 0 } : { opacity: 0, y: 4 }}
      transition={transition}
    >
      {children}
    </motion.span>
  );
  if (!placeholder) return value;
  return (
    <span className={placeholder === "start" ? "grid" : "inline-grid"}>
      <motion.span
        aria-hidden
        className={cn("text-body text-ink-3 [grid-area:1/1] self-center", side)}
        initial={instant ? false : { opacity: 1 }}
        animate={{ opacity: play ? 0 : 1 }}
        transition={{ ...transition, duration: 0.18 }}
      >
        —
      </motion.span>
      {value}
    </span>
  );
}

function Track({ shielded, play, instant, start, you, shop }: { shielded: boolean; play: boolean; instant: boolean; start: number; you: string; shop: string }) {
  const trip = { duration: TRAVEL, ease: EASE, delay: start };
  return (
    <div aria-hidden className="relative h-[64px] select-none">
      {/* endpoints */}
      <Endpoint className="left-0" icon={<User className="size-[18px]" />} label={you} />
      <Endpoint className="right-0" icon={<Store className="size-[18px]" />} label={shop} />

      {/* the line between them: faint and dashed until something is drawn on it */}
      <div className="absolute inset-x-[44px] top-[22px] h-px border-t border-dashed border-stroke-strong" />
      {!shielded && (
        <div className="absolute inset-x-[44px] top-[22px]">
          <motion.div
            className="h-px origin-left bg-ink-2"
            initial={instant ? false : { scaleX: 0 }}
            animate={{ scaleX: play ? 1 : 0 }}
            transition={trip}
          />
        </div>
      )}
      {/* the coin: from the middle of your circle to the middle of the shop's */}
      <div className="absolute inset-x-[22px] top-[22px]">
        <motion.div
          className="absolute top-0 z-10"
          style={{ translateX: "-50%", translateY: "-50%" }}
          initial={instant ? false : { left: "0%" }}
          animate={{ left: play ? "100%" : "0%" }}
          transition={trip}
        >
          <motion.div
            initial={instant ? false : { rotate: 0 }}
            animate={{ rotate: play ? 360 : 0 }}
            transition={trip}
            className="drop-shadow-[0_6px_10px_rgba(0,0,0,0.35)]"
          >
            <ZecCoinSvg size={30} />
          </motion.div>
        </motion.div>
      </div>

      {shielded && (
        <div
          className={cn(
            "absolute top-[-6px] left-[26%] z-20 h-[56px] w-[48%] rounded-control border border-(--glass-border)",
            "bg-[color-mix(in_srgb,var(--glass-strong),transparent_10%)] shadow-(--glass-rim)",
            "backdrop-blur-[7px] [-webkit-backdrop-filter:blur(7px)]",
          )}
        >
          <span className="absolute inset-0 rounded-[inherit] bg-[radial-gradient(120%_90%_at_20%_0%,var(--glass-sheen),transparent_60%)]" />
          <Lock className="absolute top-1/2 left-1/2 size-3.5 -translate-x-1/2 -translate-y-1/2 text-ink-3" />
        </div>
      )}
    </div>
  );
}

function Endpoint({ className, icon, label }: { className?: string; icon: React.ReactNode; label: string }) {
  return (
    <div className={cn("absolute top-0 grid w-[44px] justify-items-center gap-1.5", className)}>
      <span className="grid size-11 place-items-center rounded-full border border-stroke-strong bg-surface-2 text-ink-2">{icon}</span>
      <span className="text-label leading-none text-ink-2">{label}</span>
    </div>
  );
}

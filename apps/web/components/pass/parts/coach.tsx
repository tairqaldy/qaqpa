"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion, useIsPresent, useReducedMotionConfig } from "motion/react";
import { Info } from "lucide-react";
import type { PassStatusKey } from "@/lib/flow/status";
import { useT } from "@/lib/i18n";
import { passGuide } from "@/lib/i18n/flow/pass-guide";
import { cn } from "@/lib/utils";

const EASE = [0.2, 0.8, 0.2, 1] as const;
/** §1.3 `chip`-weight change: 180 ms (contract "UI"). */
const CHANGE_S = 0.18;
/** A resize this soon after a tip change belongs to it and animates; any other resize (a window resize) is instant. */
const CHANGE_WINDOW_MS = 400;

export type CoachStep = "awaiting" | "seen" | "in";

/** Which tip a status key gets: paying (waiting or partly paid), seen, or in. Grace and expired get none. */
const STEP: Record<PassStatusKey, CoachStep | null> = {
  awaiting: "awaiting",
  partial: "awaiting",
  seen: "seen",
  youreIn: "in",
  active: "in",
  grace: null,
  expired: null,
};

/**
 * Coach marks (flow spec §3.16) for a pass opened from the guide (`?from=start`; the screen decides). One tip at a
 * time, placed between the head and the state card: a solid L1 card, radius 20, padding 16, a 1 px stroke-strong
 * border, `Info` 16 + text-body. No arrow, no overlay, no dimming: the page stays usable.
 * `state` is PassView.key: awaiting and partial → "awaiting", seen → "seen", youreIn and active → "in"; grace and
 * expired render nothing. The awaiting tip names what is on screen: the Pay button below 768 px (no QR there),
 * the QR from 768 px; the other one is display:none, so it is out of the accessibility tree.
 * A change crossfades the text in 180 ms (the old tip fades out in place while the new one fades in) and the box
 * eases to its new height in the same 180 ms. Reduced motion: the crossfade only, the height snaps.
 * The tip is a `role="note"`; the head's aria-live region already announces the state change, so the tip is not
 * live and the fading-out tip is hidden from assistive tech.
 */
export function Coach({ state, className }: { state: PassStatusKey; className?: string }) {
  const step = STEP[state];
  if (!step) return null;
  return <CoachBox step={step} className={className} />;
}

function CoachBox({ step, className }: { step: CoachStep; className?: string }) {
  const t = useT(passGuide);
  const reduced = useReducedMotionConfig() === true;
  const inner = useRef<HTMLDivElement>(null);
  // "auto" until measured (server HTML and the first paint), then the inner height in px.
  const [box, setBox] = useState<{ h: number | "auto"; animate: boolean }>({ h: "auto", animate: false });
  const changedAt = useRef(0);
  const lastStep = useRef(step);

  // Mark a tip change before the browser paints, so the resize it causes animates.
  useLayoutEffect(() => {
    if (lastStep.current === step) return;
    lastStep.current = step;
    changedAt.current = performance.now();
  }, [step]);

  useEffect(() => {
    const el = inner.current;
    if (!el) return;
    const measure = () => {
      const h = el.offsetHeight;
      const animate = performance.now() - changedAt.current < CHANGE_WINDOW_MS;
      setBox((b) => (b.h === h ? b : { h, animate }));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  return (
    <motion.div
      role="note"
      aria-label={t("coach.label")}
      data-coach={step}
      initial={false}
      animate={{ height: box.h }}
      transition={{ duration: box.animate && !reduced ? CHANGE_S : 0, ease: EASE }}
      // content-box: the animated height is the text's, the padding and border sit outside it.
      className={cn("surface box-content overflow-hidden border-stroke-strong p-4", className)}
    >
      <div ref={inner} className="relative grid grid-cols-[1rem_minmax(0,1fr)] items-start gap-3">
        <Info aria-hidden className="mt-[0.2rem] size-4 shrink-0 text-ink" />
        <div className="relative min-w-0">
          <AnimatePresence initial={false} mode="popLayout">
            <Tip
              key={step}
              text={
                step === "awaiting" ? (
                  <>
                    <span className="md:hidden">{t("coach.awaiting")}</span>
                    <span className="hidden md:inline">{t("coach.awaitingWide")}</span>
                  </>
                ) : (
                  t(`coach.${step}`)
                )
              }
            />
          </AnimatePresence>
        </div>
      </div>
    </motion.div>
  );
}

/** One tip's text: fades in, and out in place (popLayout keeps the leaving one where it was). Opacity only. */
function Tip({ text }: { text: ReactNode }) {
  const present = useIsPresent();
  return (
    <motion.p
      aria-hidden={present ? undefined : true}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: CHANGE_S, ease: EASE }}
      className="prose-width text-body text-pretty text-ink"
    >
      {text}
    </motion.p>
  );
}

"use client";

// EsepSteps, the step loader (flow spec §6.7, R58; job E2). It takes the report area's place while
// POST /api/admin/esep/report runs and says what is happening, in four steps:
//   1 Reading payments         the payload is already in hand; shown at least 300 ms
//   2 Converting to tenge      300 ms more
//   3 Drafting the tax line    spins until the POST returns (and at least 300 ms, so every step is seen)
//   4 Ready                    300 ms after step 3; then onReady() and the page shows the report
// Each step: an 18 px circle (Loader2 spinning while current, a filled circle with Check when done, a hollow one
// before), the label in text-body; done steps text-2. Icons cross-fade in 180 ms; the rail between two circles
// fills from the top in 320 ms when the step above is done. When the POST fails, step 3 turns into an inline error:
// a red AlertTriangle, "Esep couldn't write the draft. Try again.", the reason when the server gave one, and
// "Try again" (onRetry: the page sends the POST again and passes request="pending", and step 3 spins again).
// Reduced motion (the OS setting or ?rm=1): no spinning, no rail growth; opacity only.
// Screen readers: the card is aria-busy until Ready, a polite live line names the current step, each step says
// its state, and the error is role="alert".
//
// Use (job E3, the Esep page):
//   <EsepSteps request={state} error={err} period={payload.period} onReady={showReport} onRetry={draft} />
//   <EsepSteps request="pending" step={3} period={…} />          // a preview frozen at step 3: no timers run
// The words live in lib/i18n/flow/esep-report.ts (EN, RU, KK complete).

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion, useReducedMotionConfig } from "motion/react";
import { AlertTriangle, Check, Loader2, RotateCcw } from "lucide-react";
import { esepPeriod } from "@/components/dashboard/payload-tree";
import { Button } from "@/components/ui/button";
import { ApiError } from "@/lib/api";
import { useT } from "@/lib/i18n";
import { esepReport } from "@/lib/i18n/flow/esep-report";
import { cn } from "@/lib/utils";

/** Where the POST is: running, returned with a draft, or failed. */
export type EsepRequestState = "pending" | "ok" | "error";
export type EsepStepNumber = 1 | 2 | 3 | 4;
/** 5 = every step done (Ready is checked). */
type Phase = EsepStepNumber | 5;

/** Each step shows at least this long (§6.7: steps 1, 2 and 4; step 3 too, so a fast answer still reads). */
export const ESEP_STEP_MS = 300;
/** After Ready is checked, the beat before onReady() swaps in the report. */
const READY_BEAT_MS = 200;

const STEP_KEYS = ["read", "convert", "draft", "ready"] as const;

type ReasonKey = "credits" | "spend" | "unavailable" | "rateLimited" | "network" | "signedOut";

/**
 * Why the POST failed, in words of our own (the server's messages are English only), or null when it didn't say.
 * The server passes on an AppError only when no AI answer was paid for yet (esep.ts runEsepPayload).
 */
export function esepErrorReason(error: unknown): ReasonKey | null {
  if (!(error instanceof ApiError)) return null;
  if (error.status === 0) return "network";
  if (error.status === 401 || error.status === 403 || error.code === "unauthorized") return "signedOut";
  if (error.status === 429 || error.code === "rate_limited") return "rateLimited";
  if (/credits are empty/i.test(error.message)) return "credits";
  if (/spend limit/i.test(error.message)) return "spend";
  if (error.code === "unavailable" && error.status !== 500) return "unavailable";
  return null;
}

export interface EsepStepsProps {
  /** The POST: "pending" while it runs, "ok" once it returned a draft, "error" when it failed. */
  request: EsepRequestState;
  /** Freeze the loader at this step (previews): the steps before it are done, it is current, no timers run. */
  step?: EsepStepNumber;
  /** The failed request's error, for the reason line (ApiError). */
  error?: unknown;
  /** The draft's period, for the top line "Esep draft · 1–30 Nov 2026". */
  period?: { from: string; to: string };
  /** Called once, a beat after Ready is checked: show the report. */
  onReady?: () => void;
  /** "Try again" after an error. */
  onRetry?: () => void;
  className?: string;
}

export function EsepSteps({ request, step, error, period, onReady, onRetry, className }: EsepStepsProps) {
  const t = useT(esepReport);
  const reduced = useReducedMotionConfig() ?? false;
  const frozen = step !== undefined;
  const [running, setRunning] = useState<Phase>(1);
  const phase: Phase = frozen ? step : running;
  const failed = request === "error" && phase === 3;

  // The timeline: 1 → 2 → 3 on timers; 3 → 4 when the POST has returned and step 3 has shown ≥ 300 ms; 4 → 5.
  const draftStarted = useRef<number | null>(null);
  const onReadyRef = useRef(onReady);
  useEffect(() => {
    onReadyRef.current = onReady;
  });
  useEffect(() => {
    if (frozen) return;
    if (running === 1 || running === 2) {
      const id = setTimeout(() => setRunning((running + 1) as Phase), ESEP_STEP_MS);
      return () => clearTimeout(id);
    }
    if (running === 3) {
      draftStarted.current ??= Date.now();
      if (request !== "ok") return;
      const left = Math.max(0, ESEP_STEP_MS - (Date.now() - (draftStarted.current ?? Date.now())));
      const id = setTimeout(() => setRunning(4), left);
      return () => clearTimeout(id);
    }
    if (running === 4) {
      const id = setTimeout(() => setRunning(5), ESEP_STEP_MS);
      return () => clearTimeout(id);
    }
    const id = setTimeout(() => onReadyRef.current?.(), READY_BEAT_MS);
    return () => clearTimeout(id);
  }, [frozen, running, request]);

  // A retry restarts step 3's minimum.
  const lastRequest = useRef(request);
  useEffect(() => {
    if (lastRequest.current === "error" && request === "pending") draftStarted.current = Date.now();
    lastRequest.current = request;
  }, [request]);

  const reason = failed ? esepErrorReason(error) : null;
  const done = phase === 5;
  const current = t(`steps.${STEP_KEYS[Math.min(phase, 4) - 1]}`);
  const listId = useId();

  return (
    <section
      aria-busy={!done && !failed}
      aria-labelledby={listId}
      data-slot="esep-steps"
      data-step={phase}
      className={cn("surface flex min-h-80 flex-col gap-6 rounded-hero p-6 sm:p-8", className)}
    >
      <p id={listId} className="text-label">
        {period ? t("steps.label", { period: esepPeriod(period.from, period.to, t.lang) }) : t("report.region")}
      </p>

      {/* the current step, for screen readers; the error speaks through role="alert" */}
      <p className="sr-only" aria-live="polite">
        {failed ? "" : current}
      </p>

      <ol aria-label={t("steps.list")} className="grid">
        {STEP_KEYS.map((key, i) => {
          const n = (i + 1) as EsepStepNumber;
          const state: StepState = failed && n === 3 ? "error" : n < phase ? "done" : n === phase ? "current" : "next";
          const last = n === STEP_KEYS.length;
          return (
            <li key={key} data-state={state} className="grid grid-cols-[18px_minmax(0,1fr)] gap-x-3">
              <div className="flex flex-col items-center" aria-hidden>
                <StepIcon state={state} reduced={reduced} />
                {!last && <Rail filled={n < phase} reduced={reduced} />}
              </div>
              <div className={cn("min-w-0 py-2.5", !last && "pb-3")}>
                {state === "error" ? (
                  <div className="grid gap-3">
                    <div role="alert" className="grid gap-1">
                      <p className="text-body font-medium text-ink">{t("steps.error")}</p>
                      {reason && <p className="text-small">{t(`steps.reasons.${reason}`)}</p>}
                    </div>
                    {onRetry && (
                      <Button variant="secondary" size="md" className="w-fit" onClick={onRetry}>
                        <RotateCcw aria-hidden /> {t("steps.retry")}
                      </Button>
                    )}
                  </div>
                ) : (
                  <p
                    className={cn(
                      "text-body transition-colors duration-(--dur-ui) ease-q",
                      state === "done" && "text-ink-2",
                      state === "current" && "font-medium text-ink",
                      state === "next" && "text-ink-3",
                    )}
                  >
                    {t(`steps.${key}`)}
                    <span className="sr-only"> · {t(`steps.state.${state}`)}</span>
                  </p>
                )}
              </div>
            </li>
          );
        })}
      </ol>

      <p className="mt-auto text-small text-ink-3">{t("steps.note")}</p>
    </section>
  );
}

type StepState = "done" | "current" | "next" | "error";

const EASE = [0.2, 0.8, 0.2, 1] as const;

/** The 18 px circle: icons cross-fade in 180 ms (opacity only, so reduced motion keeps it). */
function StepIcon({ state, reduced }: { state: StepState; reduced: boolean }) {
  let icon: ReactNode;
  switch (state) {
    case "done":
      icon = (
        <span className="grid size-[18px] place-items-center rounded-full bg-ink text-ink-inverse">
          <Check className="size-3" strokeWidth={3} />
        </span>
      );
      break;
    case "current":
      icon = <Loader2 className={cn("size-[18px] text-ink", !reduced && "animate-spin", "motion-reduce:animate-none [[data-rm]_&]:animate-none")} />;
      break;
    case "next":
      icon = <span className="block size-[18px] rounded-full border-[1.5px] border-stroke-strong" />;
      break;
    case "error":
      icon = <AlertTriangle className="size-[18px] text-danger" />;
      break;
  }
  return (
    // 12 px down: the circle's centre sits on the label's first line (py 10 + half of 23 px − 9).
    <span className="relative mt-3 grid size-[18px] shrink-0">
      <AnimatePresence initial={false}>
        <motion.span
          key={state}
          className="col-start-1 row-start-1 grid place-items-center"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reduced ? 0.15 : 0.18, ease: EASE }}
        >
          {icon}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}

/** The line from one circle to the next: stroke while the step above runs, ink once it is done (grows down). */
function Rail({ filled, reduced }: { filled: boolean; reduced: boolean }) {
  return (
    <span className="relative mt-1 -mb-3 w-px flex-1 bg-stroke-strong">
      <motion.span
        className="absolute inset-0 origin-top bg-ink/60"
        initial={false}
        animate={reduced ? { opacity: filled ? 1 : 0 } : { scaleY: filled ? 1 : 0, opacity: filled ? 1 : 0 }}
        transition={{ duration: reduced ? 0.15 : 0.32, ease: EASE }}
      />
    </span>
  );
}

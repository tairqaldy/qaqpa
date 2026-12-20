"use client";

import { Check } from "lucide-react";
import { common } from "@/lib/i18n/common";
import { useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/**
 * Horizontal status stepper. `current` is the step being worked on; `done` marks it finished too.
 * `gold` paints finished steps gold (confirmed money only). Finished steps carry a check and an sr-only
 * "done", so the state never rests on colour alone; the live step has aria-current="step". Its bar
 * pulses three times and then holds (contract: no endless loops on payment screens).
 */
export function Stepper({
  steps,
  current,
  done = false,
  gold = false,
  className,
}: {
  steps: string[];
  current: number;
  done?: boolean;
  gold?: boolean;
  className?: string;
}) {
  const t = useT(common);
  return (
    <ol className={cn("@container grid gap-2", className)} style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }}>
      {steps.map((label, i) => {
        const finished = i < current || (done && i === current);
        const live = i === current && !done;
        return (
          <li
            key={label}
            aria-current={live ? "step" : undefined}
            className={cn(
              "grid content-start gap-2 text-label leading-tight transition-colors duration-(--dur-ui)",
              finished ? (gold ? "text-gold-ink" : "text-ink-2") : live ? "text-ink" : "text-ink-3",
            )}
          >
            <span className={cn("relative h-1 overflow-hidden rounded-full", finished ? (gold ? "bg-gold" : "bg-ink-2") : "bg-stroke-strong/60")}>
              {live && <span className="absolute inset-y-0 left-0 w-1/2 rounded-full bg-ink animate-[q-blink_1.4s_var(--ease-out-q)_3]" />}
            </span>
            {/* A word longer than its column (RU "Подтверждено" in a quarter of a 390 px screen) breaks inside the
                column, hyphenated where the browser knows the page's language, instead of running into the next step.
                Under 336 px of stepper (phones up to 368 px wide, so 320 and 360) the check gets a row of its own above
                every label, so a one-word label has the whole column (KK "Расталды" and "Жазылуда" no longer split
                before their last letter). */}
            <span className="flex min-w-0 items-start gap-1 @max-[21rem]:flex-col @max-[21rem]:gap-1.5">
              {finished ? (
                <Check className="mt-px size-3 shrink-0" strokeWidth={2.5} aria-hidden />
              ) : (
                <span aria-hidden className="hidden size-3 shrink-0 @max-[21rem]:block" />
              )}
              <span className="min-w-0 max-w-full hyphens-auto [overflow-wrap:anywhere]">
                {label}
                {finished && <span className="sr-only">, {t("step.done")}</span>}
              </span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/**
 * Small status dot. "live" pulses three times then holds; "gold" is confirmed money; "danger" is a
 * problem (always next to words); "warn" is attention and renders like live without the pulse (no amber).
 */
export function StatusDot({ tone = "muted", className }: { tone?: "live" | "gold" | "muted" | "warn" | "danger"; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "inline-block size-2 shrink-0 rounded-full",
        tone === "live" && "bg-ink animate-[q-pulse_1.6s_var(--ease-out-q)_3]",
        tone === "gold" && "bg-gold",
        tone === "muted" && "bg-ink-3",
        tone === "warn" && "bg-ink ring-2 ring-stroke-strong",
        tone === "danger" && "bg-danger",
        className,
      )}
    />
  );
}

import { cn } from "@/lib/utils";

/**
 * Horizontal status stepper. `current` is the step being worked on; `done` marks it finished too.
 * `gold` paints finished steps gold (money confirmed). Live step shows a moving bar (off with reduced motion).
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
  return (
    <ol className={cn("grid gap-1.5", className)} style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }}>
      {steps.map((label, i) => {
        const finished = i < current || (done && i === current);
        const live = i === current && !done;
        return (
          <li
            key={label}
            aria-current={live ? "step" : undefined}
            className={cn(
              "grid gap-1.5 text-[11.5px] leading-tight",
              finished ? (gold ? "text-gold-ink" : "text-ink-2") : live ? "text-ink" : "text-ink-3",
            )}
          >
            <span
              className={cn(
                "relative h-[3px] overflow-hidden rounded-full",
                finished ? (gold ? "bg-gold" : "bg-ink-2") : "bg-stroke",
              )}
            >
              {live && <span className="absolute inset-y-0 left-0 w-2/5 bg-ink animate-[q-scan_1.6s_var(--ease)_infinite]" />}
            </span>
            {label}
          </li>
        );
      })}
    </ol>
  );
}

/** Small status dot: "live" pulses, "gold" is confirmed money, "muted" is idle. */
export function StatusDot({ tone = "muted", className }: { tone?: "live" | "gold" | "muted" | "warn" | "danger"; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "inline-block size-2 shrink-0 rounded-full",
        tone === "live" && "bg-ink animate-[q-pulse_1.8s_infinite]",
        tone === "gold" && "bg-gold",
        tone === "muted" && "bg-ink-3",
        tone === "warn" && "bg-warn",
        tone === "danger" && "bg-danger",
        className,
      )}
    />
  );
}

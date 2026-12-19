import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { TimeChip } from "./blocks";

export interface Lane {
  key: string;
  label: string;
  icon: LucideIcon;
}

export interface FlowStep {
  key: string;
  title: string;
  body: string;
  time?: string;
  /** Icon of the fact chip: a clock by default, null for none. */
  timeIcon?: LucideIcon | null;
  /** Lane key of whoever holds the money during this step. */
  holder?: string;
  /** "pending": on its way to the holder, not in a block yet (hollow ring). "confirmed": landed (gold, confirmed money only). */
  state?: "pending" | "confirmed";
}

export interface FlowLegend {
  holds: string;
  pending: string;
  confirmed: string;
}

// Static class names per lane count (Tailwind can't see computed ones).
const GRID = {
  2: "md:grid-cols-[minmax(0,1fr)_repeat(2,minmax(7rem,9rem))]",
  3: "md:grid-cols-[minmax(0,1fr)_repeat(3,minmax(6.5rem,8.5rem))]",
} as const;
const SPAN = { 2: "md:col-span-3", 3: "md:col-span-4" } as const;

/** The marker for whoever holds the money. Gold uses --gold-ink, which is dark enough on white in light theme. */
function Dot({ state, small = false }: { state?: FlowStep["state"]; small?: boolean }) {
  return (
    <span
      className={cn(
        "rounded-full",
        small ? "size-2" : "relative size-3.5 shadow-[0_0_0_4px_var(--surface-1),0_0_0_5px_var(--stroke-strong)]",
        state === "confirmed" && "bg-gold-ink",
        state === "pending" && (small ? "border-[1.5px] border-ink" : "border-2 border-ink bg-surface-1"),
        !state && "bg-ink",
      )}
    />
  );
}

/**
 * A step sequence with a money diagram. On desktop every step has two or three lanes on the right (for example
 * "Your wallet · Creator's wallet"), and a dot marks who holds the money at that step, so the dot visibly
 * travels down the page: filled while held, a hollow ring while it is on its way, gold once confirmed.
 * On phones each step shows small dots and the holder in words. Without lanes it is a plain numbered list.
 */
export function FlowSteps({
  steps,
  lanes = [],
  lanesLabel,
  holderLabel,
  legend,
  className,
}: {
  steps: FlowStep[];
  lanes?: Lane[];
  lanesLabel?: string;
  holderLabel?: string;
  legend?: FlowLegend;
  className?: string;
}) {
  const n = lanes.length === 2 || lanes.length === 3 ? lanes.length : 0;
  const hasLanes = n !== 0;
  const states = new Set(steps.map((s) => s.state));
  return (
    <div className={cn("surface overflow-hidden", className)}>
      <ol className={cn("grid", hasLanes && GRID[n as 2 | 3])}>
        {hasLanes && (
          <li aria-hidden className={cn("hidden border-b border-stroke md:grid md:grid-cols-subgrid", SPAN[n as 2 | 3])}>
            <span className="self-end px-6 py-4 text-label">{lanesLabel}</span>
            {lanes.map(({ key, label, icon: Icon }) => (
              <span key={key} className="grid justify-items-center gap-2 px-2 py-4 text-center">
                <span className="grid size-9 place-items-center rounded-control border border-stroke-strong bg-glass">
                  <Icon className="size-4" aria-hidden />
                </span>
                <span className="text-label text-ink-2">{label}</span>
              </span>
            ))}
          </li>
        )}
        {steps.map((s, i) => {
          const holder = lanes.find((l) => l.key === s.holder);
          return (
            <li
              key={s.key}
              className={cn(
                "grid gap-3 border-b border-stroke p-5 last:border-b-0 sm:p-6",
                hasLanes && cn("md:grid-cols-subgrid md:gap-0 md:p-0", SPAN[n as 2 | 3]),
              )}
            >
              <div className={cn("grid content-start gap-2.5", hasLanes && "md:py-6 md:pr-8 md:pl-6")}>
                <div className="flex items-center gap-3">
                  <span
                    aria-hidden
                    className="grid size-7 shrink-0 place-items-center rounded-full border border-stroke-strong text-small font-medium text-ink tabular-nums"
                  >
                    {i + 1}
                  </span>
                  <h3 className="text-h3">{s.title}</h3>
                </div>
                <p className="text-body text-ink-2 prose-width">{s.body}</p>
                <div className="flex flex-wrap items-center gap-2">
                  {s.time && <TimeChip icon={s.timeIcon}>{s.time}</TimeChip>}
                  {holder && (
                    <p className="inline-flex items-center gap-2 text-small md:sr-only">
                      <span className="flex items-center gap-1" aria-hidden>
                        {lanes.map((l) =>
                          l.key === holder.key ? (
                            <Dot key={l.key} state={s.state} small />
                          ) : (
                            <span key={l.key} className="size-2 rounded-full bg-stroke-strong" />
                          ),
                        )}
                      </span>
                      <span>
                        {holderLabel}: <span className="text-ink">{holder.label}</span>
                        {s.state === "pending" && legend && <> · {legend.pending}</>}
                      </span>
                    </p>
                  )}
                </div>
              </div>
              {hasLanes &&
                lanes.map((l) => (
                  <div
                    key={l.key}
                    aria-hidden
                    className="relative hidden justify-center pt-[30px] before:absolute before:inset-y-0 before:left-1/2 before:w-px before:-translate-x-1/2 before:bg-stroke md:flex"
                  >
                    {l.key === s.holder ? <Dot state={s.state} /> : <span className="relative mt-1 size-1.5 rounded-full bg-stroke-strong" />}
                  </div>
                ))}
            </li>
          );
        })}
      </ol>
      {hasLanes && legend && (
        <div aria-hidden className="flex flex-wrap gap-x-5 gap-y-2 border-t border-stroke px-5 py-3 text-small sm:px-6">
          <span className="inline-flex items-center gap-2">
            <Dot small />
            {legend.holds}
          </span>
          {states.has("pending") && (
            <span className="inline-flex items-center gap-2">
              <Dot state="pending" small />
              {legend.pending}
            </span>
          )}
          {states.has("confirmed") && (
            <span className="inline-flex items-center gap-2">
              <Dot state="confirmed" small />
              {legend.confirmed}
            </span>
          )}
        </div>
      )}
    </div>
  );
}

/** Three short "who sees this" cards under a flow. */
export function PartyGlance({ title, items }: { title: string; items: { key: string; icon: LucideIcon; name: string; text: string }[] }) {
  return (
    <div className="grid gap-3">
      <p className="text-label">{title}</p>
      <ul className="grid gap-3 md:grid-cols-3">
        {items.map(({ key, icon: Icon, name, text }) => (
          <li key={key} className="grid content-start gap-2 rounded-card border border-stroke p-4">
            <span className="flex items-center gap-2 text-body font-medium">
              <Icon className="size-4 shrink-0 text-ink-2" aria-hidden />
              {name}
            </span>
            <span className="text-small">{text}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

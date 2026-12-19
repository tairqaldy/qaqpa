"use client";

import { useId, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Check, ChevronDown } from "lucide-react";
import { GlassCard } from "@/components/primitives/glass-card";
import { useT } from "@/lib/i18n";
import { start } from "@/lib/i18n/start";
import { cn } from "@/lib/utils";

/**
 * One tutorial step. The current step is open and lit; a finished step folds to its title with a check
 * and can be opened again (unless `foldWhenDone` is false: the payment step stays open to show the
 * result); later steps stay open (people like to read ahead). The title takes focus when the page moves
 * the reader here (tabIndex -1), so keyboard and screen reader users land on it.
 */
export function StepCard({
  n,
  title,
  done,
  current,
  foldWhenDone = true,
  children,
}: {
  n: number;
  title: string;
  done: boolean;
  current: boolean;
  foldWhenDone?: boolean;
  children: React.ReactNode;
}) {
  const t = useT(start);
  const bodyId = useId();
  // null = follow the step's state (folded once done); a click pins it open or shut.
  const [pinned, setPinned] = useState<boolean | null>(null);
  const foldable = done && foldWhenDone;
  const open = foldable ? (pinned ?? false) : true;
  const toggle = open ? t("step.hide") : t("step.show");

  return (
    <li id={`step-${n}`} className="scroll-mt-24" aria-current={current ? "step" : undefined}>
      <GlassCard as="section" aria-labelledby={`step-${n}-title`} variant={current ? "strong" : "glass"} spotlight={current}>
        <div className="flex items-start gap-4 p-5 sm:p-6">
          <StepBadge n={n} done={done} current={current} />
          <div className="grid min-w-0 flex-1 gap-1 pt-0.5">
            <p className="text-label">
              {t("step.label", { n })}
              {done && <span className="text-ink-2"> · {t("step.done")}</span>}
              {current && <span className="sr-only"> · {t("step.current")}</span>}
            </p>
            <h2 id={`step-${n}-title`} tabIndex={-1} className="text-h2 scroll-mt-28 rounded-chip focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-4">
              {title}
            </h2>
          </div>
          {foldable && (
            <button
              type="button"
              onClick={() => setPinned(!open)}
              aria-expanded={open}
              aria-controls={bodyId}
              aria-label={`${toggle}: ${title}`}
              className="-mt-1.5 -mr-2 inline-flex size-11 shrink-0 items-center justify-center gap-1.5 rounded-control text-ink-2 transition-colors duration-(--dur-ui) hover:bg-glass-strong hover:text-ink sm:mt-0 sm:mr-[-4px] sm:h-9 sm:w-auto sm:px-2.5"
            >
              <span aria-hidden className="hidden text-small font-medium text-current sm:inline">
                {toggle}
              </span>
              <ChevronDown aria-hidden className={cn("size-4 transition-transform duration-(--dur-ui) ease-q", open && "rotate-180")} />
            </button>
          )}
        </div>
        <AnimatePresence initial={false}>
          {open && (
            <motion.div
              id={bodyId}
              key="body"
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.32, ease: [0.2, 0.8, 0.2, 1] }}
              className="overflow-hidden"
            >
              <div className="grid gap-5 px-5 pb-6 sm:px-6 sm:pl-[72px]">{children}</div>
            </motion.div>
          )}
        </AnimatePresence>
      </GlassCard>
    </li>
  );
}

function StepBadge({ n, done, current }: { n: number; done: boolean; current: boolean }) {
  return (
    <span
      aria-hidden
      className={cn(
        "grid size-8 shrink-0 place-items-center rounded-full border text-small font-semibold tabular-nums transition-colors duration-(--dur-ui)",
        done && "border-transparent bg-ink text-ink-inverse",
        !done && current && "border-ink text-ink",
        !done && !current && "border-stroke-strong text-ink-2",
      )}
    >
      {done ? <Check className="size-4" strokeWidth={2.5} /> : n}
    </span>
  );
}

/** A big, plain checkbox row: the way a step is marked done by hand. */
export function CheckRow({
  checked,
  onChange,
  children,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  children: React.ReactNode;
}) {
  return (
    <label
      className={cn(
        "group flex min-h-12 cursor-pointer items-center gap-3 rounded-control border px-3.5 py-2.5 transition-colors duration-(--dur-ui) ease-q",
        checked ? "border-stroke-strong bg-glass-strong" : "border-stroke hover:border-stroke-strong",
      )}
    >
      <input type="checkbox" className="peer sr-only" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span
        aria-hidden
        className={cn(
          "grid size-[22px] shrink-0 place-items-center rounded-chip border transition-colors duration-(--dur-ui) ease-q",
          "peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-(--focus)",
          checked ? "border-ink bg-ink text-ink-inverse" : "border-stroke-strong bg-surface-2",
        )}
      >
        {checked && <Check className="size-3.5" strokeWidth={3} />}
      </span>
      <span className="text-body font-medium text-ink">{children}</span>
    </label>
  );
}

/** Small attention note on glass-strong with an icon (contract: attention is not amber). */
export function Note({ icon, children, className }: { icon: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("flex items-start gap-3 rounded-control border border-stroke bg-glass-strong p-3.5 text-body text-ink", className)}>
      <span aria-hidden className="mt-[3px] text-ink-2 [&>svg]:size-4">
        {icon}
      </span>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

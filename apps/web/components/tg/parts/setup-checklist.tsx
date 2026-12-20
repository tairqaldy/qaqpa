"use client";

// "Set up your channel" (contract D11): four rows with a check or a number, a progress line in words ("2 of 4") with
// a thin bar, and the next undone row lifted. Rows are real buttons; each says its state to a screen reader.
// Pure: props in, UI out.

import { useEffect, useRef } from "react";
import { Check, ChevronRight } from "lucide-react";
import { useT } from "@/lib/i18n";
import { tg } from "@/lib/i18n/tg";
import { takeHint, type SetupProgress, type SetupStepId } from "@/lib/tg/setup";
import { cn } from "@/lib/utils";

export interface SetupChecklistProps {
  progress: SetupProgress;
  /** What the price row says once a plan exists ("2 000 ₸ a month"). */
  priceLine: string | null;
  onStep: (id: SetupStepId) => void;
}

export function SetupChecklist({ progress, priceLine, onStep }: SetupChecklistProps) {
  const t = useT(tg);
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    // The intro's "Continue" asks for this card to be in view.
    if (takeHint("checklist")) ref.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, []);

  const rows = progress.steps.map((s, i) => {
    const todoTitle = s.id === "price" ? t("setup.priceTodo") : s.id === "link" ? t("setup.linkTodo") : t(`setup.${s.id}`);
    const title = s.done ? t(`setup.${s.id}`) : todoTitle;
    const body =
      s.id === "connected" ? t("setup.connectedBody") : s.id === "price" ? (s.done ? priceLine : t("setup.priceBody")) : s.id === "link" ? t("setup.linkBody") : t("setup.memberBody");
    const isNext = progress.next === s.id;
    const state = t(s.done ? "setup.stateDone" : isNext ? "setup.stateNext" : "setup.stateTodo");
    return { id: s.id, n: i + 1, done: s.done, isNext, title, body: s.done && (s.id === "link" || s.id === "connected") ? null : body, label: t("setup.stepLabel", { n: i + 1, title, state }) };
  });

  const pct = Math.round((progress.done / progress.total) * 100);
  return (
    <section ref={ref} aria-labelledby="tg-setup" className="glass grid min-w-0 gap-3 rounded-card p-4">
      <div className="grid gap-2">
        <div className="flex items-baseline justify-between gap-3">
          <h2 id="tg-setup" className="text-h3 text-ink">
            {t("setup.title")}
          </h2>
          <span className="shrink-0 text-small font-medium text-ink-2 tabular-nums" aria-label={t("setup.progressLabel", { done: progress.done, total: progress.total })}>
            {t("setup.progress", { done: progress.done, total: progress.total })}
          </span>
        </div>
        <div aria-hidden className="h-1 overflow-hidden rounded-full bg-surface-3">
          <div className="h-full rounded-full bg-ink transition-[width] duration-200 ease-q motion-reduce:transition-none" style={{ width: `${pct}%` }} />
        </div>
      </div>
      <ul className="grid gap-1.5">
        {rows.map((r) => (
          <li key={r.id}>
            <button
              type="button"
              aria-label={r.label}
              aria-current={r.isNext ? "step" : undefined}
              onClick={() => onStep(r.id)}
              className={cn(
                "flex min-h-14 w-full min-w-0 items-center gap-3 rounded-control border px-3 py-2.5 text-left",
                "transition-colors duration-(--dur-press) ease-q focus-visible:-outline-offset-2 active:bg-glass-strong [@media(hover:hover)]:hover:bg-glass",
                r.isNext ? "border-stroke-strong bg-glass" : "border-transparent",
              )}
            >
              <span
                aria-hidden
                className={cn(
                  "grid size-7 shrink-0 place-items-center rounded-full border text-small font-semibold tabular-nums",
                  r.done ? "border-transparent bg-ink text-ink-inverse" : r.isNext ? "border-ink text-ink" : "border-stroke-strong text-ink-2",
                )}
              >
                {r.done ? <Check className="size-4" strokeWidth={2.25} /> : r.n}
              </span>
              <span className="grid min-w-0 flex-1 gap-0.5">
                <span className={cn("text-body font-medium", r.done ? "text-ink-2" : "text-ink")}>{r.title}</span>
                {r.body && <span className="text-small text-pretty text-ink-2">{r.body}</span>}
              </span>
              <ChevronRight aria-hidden className="size-4 shrink-0 text-ink-3" />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

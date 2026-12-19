"use client";

// StatefulButton (flow spec §1.4, R58, job F4): a Button that shows its own work.
//   idle    → `icon` + `label`
//   pending → Loader2 18 spinning in place of the icon, the same label, aria-busy; clicks are ignored
//   done    → Check 18 + `doneLabel` for 1200 ms, then idle again and `onDone()` (a tray can close there)
//   error   → straight back to idle; `onError(e)` lets the caller show the inline error
// The three faces sit in one grid cell and only one is visible, so the button is as wide as the widest face
// in every state and never jumps (±0 px). Faces cross-fade in 180 ms (opacity only, so reduced motion keeps
// it). "Done" is also said through a polite live region next to the button.

import { useEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { Check, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export type StatefulPhase = "idle" | "pending" | "done";

export const DONE_MS = 1200;

export interface StatefulButtonProps extends Omit<ComponentProps<typeof Button>, "onClick" | "children" | "loading" | "asChild"> {
  /** The work. Resolve for done, reject for error. */
  onAction: () => Promise<void>;
  label: ReactNode;
  doneLabel: ReactNode;
  /** The leading icon of the idle face (the spinner takes its place while pending). */
  icon?: ReactNode;
  /** After the done face has shown for 1200 ms. */
  onDone?: () => void;
  /** The action rejected; the button is idle again. Show the inline error here. */
  onError?: (error: unknown) => void;
  /** Words for the live region when done; defaults to `doneLabel` when it is a string. */
  doneAnnouncement?: string;
}

const FACE = "col-start-1 row-start-1 inline-flex items-center justify-center gap-2 transition-[opacity,visibility] duration-(--dur-ui) ease-q";

export function StatefulButton({
  onAction,
  label,
  doneLabel,
  icon,
  onDone,
  onError,
  doneAnnouncement,
  className,
  ...props
}: StatefulButtonProps) {
  const [phase, setPhase] = useState<StatefulPhase>("idle");
  const alive = useRef(true);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  async function run() {
    if (phase !== "idle") return;
    setPhase("pending");
    try {
      await onAction();
    } catch (e) {
      if (!alive.current) return;
      setPhase("idle");
      onError?.(e);
      return;
    }
    if (!alive.current) return;
    setPhase("done");
    timer.current = setTimeout(() => {
      timer.current = null;
      if (!alive.current) return;
      setPhase("idle");
      onDone?.();
    }, DONE_MS);
  }

  const face = (p: StatefulPhase) => cn(FACE, phase !== p && "invisible opacity-0");
  const said = doneAnnouncement ?? (typeof doneLabel === "string" ? doneLabel : "");

  return (
    <>
      <Button
        {...props}
        className={cn(phase !== "idle" && "cursor-default", className)}
        data-phase={phase}
        aria-busy={phase === "pending" || undefined}
        onClick={run}
      >
        <span className="grid place-items-center">
          <span className={face("idle")} aria-hidden={phase !== "idle" || undefined}>
            {icon}
            {label}
          </span>
          <span className={face("pending")} aria-hidden={phase !== "pending" || undefined}>
            <Loader2 aria-hidden className={cn(phase === "pending" && "animate-spin")} />
            {label}
          </span>
          <span className={face("done")} aria-hidden={phase !== "done" || undefined}>
            <Check aria-hidden />
            {doneLabel}
          </span>
        </span>
      </Button>
      <span className="sr-only" aria-live="polite">
        {phase === "done" ? said : ""}
      </span>
    </>
  );
}

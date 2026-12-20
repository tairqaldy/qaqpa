"use client";

// SetupChecklist (flow spec §6.3, R27; job B3): the overview's "Set up your channel" card, beside the income hero.
//   a solid card (radius 20, padding 20) · "Set up your channel" (text-h3) and "{done} of 5" (text-small text-2)
//   · five rows of at least 44 px: Circle 18 while to do, CircleCheck 18 filled once done (the row's words turn
//   text-2; no strikethrough).
// The done rules (setupSteps, pure, exported for the overview and tests):
//   1 zecd     GET /api/admin/health → zecd.ok                                   → /status
//   2 bot      a plan other than "practice" has a joinUrl (the bot, an admin of    → /creators#start (where "Make the
//              the channel, made its Telegram join link)                            bot an admin" is explained)
//   3 plan     a plan other than "practice"                                       → /dashboard/plans?new=1 (the tray)
//   4 payment  a ledger row with source "pass" (or, when the caller passes the six  "Copy join link": copies
//              monthly summaries, a month with an activation or a renewal, so a     {origin}/join/{slug} of the first
//              new month with no payment yet doesn't undo the step)                 plan other than "practice"
//   5 esep     localStorage["qaqpa:esep:drafted"] = "1" (the Esep page writes it  → /dashboard/esep
//              after its first draft; `esepDrafted` overrides it in previews)
// Done rows have no action. A step done while the page is open: its circle fills (scale .8 → 1, 180 ms), its words
// fade to text-2 (180 ms) and a polite live region says "{step}: done". When the fifth step lands during the visit,
// the card holds for a moment, then collapses (320 ms) to one line, "Setup complete" with a Check. When setup was
// already complete as the card first rendered, it renders `whenComplete` instead (the overview passes the health
// card), so the next visit shows health in this slot. Reduced motion (the OS setting, or ?rm=1): the circle and the
// collapse only cross-fade, 150 ms. Nothing animates on mount. No amounts here, so no coin unit.
// The words live in lib/i18n/flow/dash-setup.ts (EN, RU, KK complete).

import Link from "next/link";
import { useEffect, useId, useState, useSyncExternalStore, type ReactNode } from "react";
import { AnimatePresence, motion, useReducedMotionConfig } from "motion/react";
import { Check, ChevronRight, Circle, CircleCheck, Copy } from "lucide-react";
import { DigitRoll } from "@/components/primitives/digit-roll";
import { StatefulButton } from "@/components/primitives/stateful-button";
import type { HealthDTO, LedgerRowDTO, PlanDTO, SummaryDTO } from "@/lib/dto";
import { useT } from "@/lib/i18n";
import { dashSetup } from "@/lib/i18n/flow/dash-setup";
import { cn } from "@/lib/utils";

/** Written by the Esep page after its first successful draft (§6.7); read here for step 5. */
export const ESEP_DRAFTED_KEY = "qaqpa:esep:drafted";
/** The guide's own plan: it never counts as the creator's plan. */
export const PRACTICE_SLUG = "practice";
export const SETUP_TOTAL = 5;

export type SetupStepId = "zecd" | "bot" | "plan" | "payment" | "esep";
const ORDER: readonly SetupStepId[] = ["zecd", "bot", "plan", "payment", "esep"];

export interface SetupInput {
  health: Pick<HealthDTO, "zecd">;
  plans: readonly Pick<PlanDTO, "slug" | "joinUrl">[];
  /** The ledger the overview already holds (this month's rows are enough with `summaries`). */
  ledger: readonly Pick<LedgerRowDTO, "source">[];
  /** The overview's six monthly summaries: a month with an activation or a renewal also counts as a first payment. */
  summaries?: readonly Pick<SummaryDTO, "newMembers" | "renewals">[];
  esepDrafted: boolean;
}

export interface SetupStep {
  id: SetupStepId;
  done: boolean;
}

/** The five steps in order, each with its §6.3 done rule applied. Pure. */
export function setupSteps(input: SetupInput): SetupStep[] {
  const own = input.plans.filter((p) => p.slug !== PRACTICE_SLUG);
  const done: Record<SetupStepId, boolean> = {
    zecd: input.health.zecd.ok,
    bot: own.some((p) => Boolean(p.joinUrl)),
    plan: own.length > 0,
    payment:
      input.ledger.some((r) => r.source === "pass") || (input.summaries ?? []).some((s) => s.newMembers + s.renewals > 0),
    esep: input.esepDrafted,
  };
  return ORDER.map((id) => ({ id, done: done[id] }));
}

/** True when all five steps are done: the overview shows the health card in this slot instead. */
export function setupComplete(input: SetupInput): boolean {
  return setupSteps(input).every((s) => s.done);
}

// ---------- step 5: the device's memory of a first Esep draft

function readDrafted(): boolean {
  try {
    return window.localStorage.getItem(ESEP_DRAFTED_KEY) === "1";
  } catch {
    return false; // storage blocked (private mode, a sandboxed frame): the step stays to do
  }
}

function subscribeDrafted(onChange: () => void): () => void {
  // Another tab drafting with Esep; this tab's own Esep page is a different route, so coming back remounts the card.
  const on = (e: StorageEvent) => {
    if (e.key === null || e.key === ESEP_DRAFTED_KEY) onChange();
  };
  window.addEventListener("storage", on);
  return () => window.removeEventListener("storage", on);
}

/** localStorage["qaqpa:esep:drafted"] === "1", kept current across tabs. False on the server. */
export function useEsepDrafted(): boolean {
  return useSyncExternalStore(subscribeDrafted, readDrafted, () => false);
}

// ---------- the card

const EASE = [0.2, 0.8, 0.2, 1] as const;
const FILL = { duration: 0.18, ease: EASE };
const FADE = { duration: 0.15, ease: "linear" as const };
const COLLAPSE = { duration: 0.32, ease: EASE };
const LINE_IN = { duration: 0.18, ease: EASE };
/** After the fifth circle fills (180 ms), a beat to read "5 of 5" before the card folds. */
const HOLD_MS = 700;

type LinkedStep = Exclude<SetupStepId, "payment">;
const LINKS: Record<LinkedStep, { href: string; types: string[] }> = {
  zecd: { href: "/status", types: ["nav-forward"] },
  bot: { href: "/creators#start", types: ["nav-forward"] },
  plan: { href: "/dashboard/plans?new=1", types: ["nav-tab"] },
  esep: { href: "/dashboard/esep", types: ["nav-tab"] },
};

export interface SetupChecklistProps {
  health: Pick<HealthDTO, "zecd">;
  plans: readonly Pick<PlanDTO, "slug" | "joinUrl">[];
  ledger: readonly Pick<LedgerRowDTO, "source">[];
  summaries?: readonly Pick<SummaryDTO, "newMembers" | "renewals">[];
  /** Overrides localStorage["qaqpa:esep:drafted"] (previews and fixtures). */
  esepDrafted?: boolean;
  /** Shown instead of the card when setup was already complete as it first rendered (the health card). */
  whenComplete?: ReactNode;
  /** The heading's level; it always looks text-h3. */
  headingLevel?: 2 | 3;
  className?: string;
}

/**
 * <SetupChecklist health={health} plans={plans} ledger={monthLedger} summaries={summaries}
 *   whenComplete={<HealthCard health={health} />} />
 */
export function SetupChecklist({
  health,
  plans,
  ledger,
  summaries,
  esepDrafted,
  whenComplete = null,
  headingLevel = 2,
  className,
}: SetupChecklistProps) {
  const t = useT(dashSetup);
  const stored = useEsepDrafted();
  const reduced = useReducedMotionConfig() ?? false;
  const headingId = useId();

  const steps = setupSteps({ health, plans, ledger, summaries, esepDrafted: esepDrafted ?? stored });
  const doneCount = steps.filter((s) => s.done).length;
  const complete = doneCount === SETUP_TOTAL;

  // What the card found on its first render: steps done since then are announced, and setup that was complete
  // then shows `whenComplete` for the whole visit (the health card should not turn back into a checklist).
  const [arrival] = useState(() => ({ complete, done: new Set(steps.filter((s) => s.done).map((s) => s.id)) }));
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => {
    if (!complete || arrival.complete) return;
    const id = window.setTimeout(() => setCollapsed(true), reduced ? 0 : HOLD_MS);
    return () => window.clearTimeout(id);
  }, [complete, arrival.complete, reduced]);

  if (arrival.complete) return <>{whenComplete}</>;

  const fresh = steps.filter((s) => s.done && !arrival.done.has(s.id));
  const said = collapsed
    ? t("complete")
    : fresh.length > 0
      ? t("stepDone", { step: t(`steps.${fresh[fresh.length - 1].id}`) })
      : "";

  const Heading = headingLevel === 3 ? "h3" : "h2";
  const own = plans.find((p) => p.slug !== PRACTICE_SLUG) ?? null;

  return (
    <section
      data-slot="setup-checklist"
      aria-labelledby={collapsed ? `${headingId}-done` : headingId}
      className={cn("surface min-w-0 overflow-hidden p-5", className)}
    >
      <AnimatePresence initial={false} mode="wait">
        {collapsed ? (
          <motion.div
            key="complete"
            initial={reduced ? { opacity: 0 } : { opacity: 0, height: 0, y: 4 }}
            animate={reduced ? { opacity: 1 } : { opacity: 1, height: "auto", y: 0 }}
            transition={reduced ? FADE : LINE_IN}
          >
            <Heading id={`${headingId}-done`} className="flex items-center gap-2 text-h3">
              <Check aria-hidden className="size-[18px] shrink-0" strokeWidth={2.25} />
              {t("complete")}
            </Heading>
          </motion.div>
        ) : (
          <motion.div
            key="list"
            exit={reduced ? { opacity: 0 } : { opacity: 0, height: 0 }}
            transition={reduced ? FADE : COLLAPSE}
          >
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
              <Heading id={headingId} className="text-h3">
                {t("title")}
              </Heading>
              <p className="shrink-0 text-small text-ink-2">
                <DigitRoll text={t("count", { done: doneCount })} />
              </p>
            </div>
            <ol className="mt-2 grid">
              {steps.map((step) => (
                <StepRow
                  key={step.id}
                  step={step}
                  label={t(`steps.${step.id}`)}
                  stateWord={t(step.done ? "state.done" : "state.todo")}
                  reduced={reduced}
                  action={step.id === "payment" && !step.done ? <CopyJoinLink slug={own?.slug ?? null} /> : null}
                />
              ))}
            </ol>
          </motion.div>
        )}
      </AnimatePresence>
      <p className="sr-only" aria-live="polite">
        {said}
      </p>
    </section>
  );
}

// ---------- one row

function StepRow({
  step,
  label,
  stateWord,
  reduced,
  action,
}: {
  step: SetupStep;
  label: string;
  stateWord: string;
  reduced: boolean;
  action: ReactNode;
}) {
  const labelId = useId();
  const link = !step.done && step.id !== "payment" ? LINKS[step.id] : null;
  return (
    <li className="relative grid min-h-11 grid-cols-[18px_minmax(0,1fr)_16px] items-start gap-x-3 py-2.5">
      {link && (
        // The whole row is the link: it sits under the words (z-0), which let the pointer through to it. Its name
        // is the row's words, read once ("To do: Create a plan"); the visible copy is hidden from the tree.
        <Link
          href={link.href}
          transitionTypes={link.types}
          aria-labelledby={labelId}
          className="peer absolute inset-y-0 -inset-x-2 z-0 rounded-control transition-colors duration-(--dur-ui) ease-q hover:bg-surface-2"
        />
      )}
      <Mark done={step.done} reduced={reduced} />
      <div className={cn("relative z-[1] min-w-0", link && "pointer-events-none")}>
        <span
          id={labelId}
          aria-hidden={link ? true : undefined}
          className={cn(
            "block text-body transition-colors duration-(--dur-ui) ease-q",
            step.done ? "text-ink-2" : "text-ink",
          )}
        >
          <span className="sr-only">{stateWord}: </span>
          {label}
        </span>
        {action}
      </div>
      {link && (
        <span
          aria-hidden
          className="pointer-events-none relative z-[1] grid h-[1.55em] place-items-center text-body text-ink-3 transition-[translate,color] duration-(--dur-ui) ease-q peer-hover:translate-x-0.5 peer-hover:text-ink peer-focus-visible:text-ink"
        >
          <ChevronRight className="size-4" strokeWidth={2} />
        </span>
      )}
    </li>
  );
}

/** Circle 18 while to do; CircleCheck 18, filled, once done. Only a change after mount animates. */
function Mark({ done, reduced }: { done: boolean; reduced: boolean }) {
  return (
    <span aria-hidden className="pointer-events-none relative z-[1] grid h-[1.55em] place-items-center text-body">
      <AnimatePresence initial={false} mode="popLayout">
        {done ? (
          <motion.span
            key="done"
            className="grid place-items-center"
            initial={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.8 }}
            animate={reduced ? { opacity: 1 } : { opacity: 1, scale: 1 }}
            transition={reduced ? FADE : FILL}
          >
            <CircleCheck className="size-[18px] fill-ink text-ink [&_path]:stroke-ink-inverse" strokeWidth={2} />
          </motion.span>
        ) : (
          <motion.span
            key="todo"
            className="grid place-items-center"
            exit={{ opacity: 0 }}
            transition={reduced ? FADE : { duration: 0.12, ease: EASE }}
          >
            <Circle className="size-[18px] text-ink-3" strokeWidth={1.75} />
          </motion.span>
        )}
      </AnimatePresence>
    </span>
  );
}

// ---------- step 4's action

/** Copies {origin}/join/{slug}: the web link of the creator's first plan, the one anyone can open (§5). */
function CopyJoinLink({ slug }: { slug: string | null }) {
  const t = useT(dashSetup);
  const [failed, setFailed] = useState<string | null>(null);

  if (!slug) return <p className="mt-0.5 text-small text-ink-2">{t("copy.needPlan")}</p>;

  const url = () => `${window.location.origin}/join/${encodeURIComponent(slug)}`;

  return (
    <div className="mt-2 grid justify-items-start gap-2">
      <StatefulButton
        variant="secondary"
        size="sm"
        icon={<Copy aria-hidden />}
        label={t("copy.label")}
        doneLabel={t("copy.done")}
        doneAnnouncement={t("copy.said")}
        onAction={async () => {
          setFailed(null);
          await navigator.clipboard.writeText(url());
        }}
        onError={() => setFailed(url())}
      />
      {failed && (
        <div className="grid gap-1">
          <p className="text-small text-ink-2">{t("copy.failed")}</p>
          <p className="text-mono break-all text-ink select-all">{failed}</p>
        </div>
      )}
    </div>
  );
}

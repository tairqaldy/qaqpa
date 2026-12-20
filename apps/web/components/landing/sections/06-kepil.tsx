"use client";

// Section 06: Kepil, the vault and the deal timeline (.loop/web/landing-spec.md §7). One signature moment: the gold
// coin goes into the glass vault, waits, then leaves for the seller or goes back to the buyer (VaultPanel, job J10).
// This file owns the heading, the custodial note, the sample deal's timeline, the outcome toggle, the autoplay, Replay
// and the CTA.
//
// Layout. Below 1024 one column in reading order: heading, custodial note, deal title, scene, numbers row, outcome
// toggle, timeline, the how-it-works link and Replay, CTA. From 1024 the same DOM sits on the 12-column grid: the deal
// title, toggle, timeline, link and Replay in columns 1–5, the vault (scene + numbers) in 6–12 across the first three rows,
// the CTA under it. Row 3 is `1fr`, so a vault taller than the timeline stretches only that row, never the title's.
//
// Motion (§7.5). Once, when the timeline's top is in the upper 80% of the viewport (so the scene and step 1 are on
// screen together, at 390 too; the stage at 40% fired at 390 with no step yet in view), with the outcome "Handed
// over": step 1 at 0 (coin with the buyer), 2 at 1400 (the coin goes into the vault), 3 at 2800, 4 at 4200 (the coin
// leaves for the seller, about 1.8 s); the run holds at 6000 and Replay shows in its reserved slot. While a step is current the rail line draws to
// the next dot over 1400 ms, linear. A step that is reached fills its dot with the spring, brightens its words and
// shows its chip (crossfade and a 4 px rise, 180 ms). A click on any step stops the run and sets the scene: step 1
// buyer, 2–3 held, 4 released or refunded. The outcome toggle crossfades the words of steps 3 and 4; both versions are
// stacked in one cell, so nothing moves (their copy is kept the same length). Reduced motion (§7.6): no autoplay,
// every step reached, step 4 current, no Replay, and the vault shows its stills; a click on a step still picks it (no
// transforms, colours crossfade).
//
// 768–1023 uses the 390 layout centred at max 680 (§1.2); from 1024 the 12-column grid.
//
// Words not yet reached are text-3, not the spec's opacity .45: text-3 keeps WCAG AA on both themes (5.6:1), and a
// person who clicks step 1 leaves steps 2–4 in that state for as long as they read.
//
// Chips are StatusChip kind="deal" from the seller's side, the deal page's own map (lib/flow/status.ts, D3): Released
// is gold (money confirmed for the seller), Refunded is neutral, and Held by Kepil is neutral with a lock (the spec's
// §7.2 table says gold, but the same table says "the same map as the deal page", and a gold Held chip beside the gold
// Released one would break D3). At most one gold text per viewport: the Released chip; the vault coin is an image.

import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, ArrowUpRight, Info, RotateCcw, Send } from "lucide-react";
import { motion, useInView, type Transition } from "motion/react";
import { usePrefersReducedMotion } from "@/components/coin/use-coin-env";
import { BOT_URL } from "@/components/content/links";
import { SampleTag } from "@/components/landing/parts/sample-tag";
import { VaultPanel, type VaultState } from "@/components/landing/parts/vault-panel";
import { Money } from "@/components/primitives/money";
import { Section } from "@/components/primitives/section";
import { StatusChip } from "@/components/primitives/status-chip";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import type { DealStatus } from "@/lib/dto";
import { DEAL_KEY_OF_STATUS } from "@/lib/flow/status";
import { useLang, useT } from "@/lib/i18n";
import { states } from "@/lib/i18n/flow/states";
import { kepil } from "@/lib/i18n/landing/kepil";
import { shared } from "@/lib/i18n/landing/shared";
import { explorerTxUrl } from "@/lib/explorer";
import { PROOF, shortTxid } from "@/lib/proof";
import { cn } from "@/lib/utils";

type Step = 1 | 2 | 3 | 4;
type Outcome = "yes" | "no";
type Run = "idle" | "playing" | "hold";
type TextKey = "s1" | "s2" | "s3" | "s4yes" | "s3no" | "s4no";

const STEPS: readonly Step[] = [1, 2, 3, 4];
const OUTCOMES: readonly Outcome[] = ["yes", "no"];

/** When each step becomes current in a run (ms from its start), and when the run holds (§7.5). */
const AT: Record<Exclude<Step, 1>, number> = { 2: 1400, 3: 2800, 4: 4200 };
const HOLD_AT = 6000;
/** The rail line draws to the next dot in the time a step stays current. */
const DRAW_S = 1.4;

const EASE = [0.2, 0.8, 0.2, 1] as const;
/** The contract's spring, omega 9 and zeta .7. */
const SPRING: Transition = { type: "spring", stiffness: 81, damping: 12.6, mass: 1 };

/** The sample deal (§1.9, under the SampleTag): price 0.5, Kepil's 1% is 0.005 (at least 0.0001), seller gets 0.495. */
// Inline in a sentence, the unit takes the sentence's colour and weight: Money gives it text-2 and medium, which on
// a step not reached yet (text-3) reads as a bolded word. The class lands on Money's outer span (no `kzt`).
const INLINE = "[&>span]:text-current [&>span]:[font-weight:inherit]";
const FILL = {
  price: <Money zec="0.5" size="inherit" className={INLINE} />,
  sellerGets: <Money zec="0.495" size="inherit" className={INLINE} />,
  minFee: <Money zec="0.0001" size="inherit" className={INLINE} />,
} as const;

/** The words and the chip of a step; steps 3 and 4 follow the outcome. */
function stepOf(n: Step, o: Outcome): { key: TextKey; status: DealStatus } {
  switch (n) {
    case 1:
      return { key: "s1", status: "awaiting_payment" };
    case 2:
      return { key: "s2", status: "awaiting_transfer" };
    case 3:
      return o === "yes" ? { key: "s3", status: "verified" } : { key: "s3no", status: "refunding" };
    case 4:
      return o === "yes" ? { key: "s4yes", status: "released" } : { key: "s4no", status: "refunded" };
  }
}

/** Where the coin is at a step (§7.5): step 1 with the buyer, 2–3 in the vault, 4 with the seller or back. */
function sceneOf(n: Step, o: Outcome): VaultState {
  if (n === 1) return "buyer";
  if (n < 4) return "held";
  return o === "yes" ? "released" : "refunded";
}

/** "pays {price} to …" with a React node where each `{name}` stands. */
function rich(text: string): React.ReactNode {
  return text.split(/(\{\w+\})/).map((piece, i) => {
    const name = /^\{(\w+)\}$/.exec(piece)?.[1];
    return name && name in FILL ? <Fragment key={i}>{FILL[name as keyof typeof FILL]}</Fragment> : piece;
  });
}

/** KK body text falls back to RU (§1.9, O6); that text is marked lang="ru" so a screen reader switches voice. */
function useFallbackLang() {
  const { lang } = useLang();
  return (key: "lead" | TextKey) => {
    if (lang !== "kk") return undefined;
    const has = key === "lead" ? !!kepil.kk.lead : !!kepil.kk[key]?.b;
    return has ? undefined : "ru";
  };
}

export function Kepil() {
  const t = useT(kepil);
  const ts = useT(shared);
  const tw = useT(states);
  const fallback = useFallbackLang();
  const reduced = usePrefersReducedMotion();

  const [active, setActive] = useState<Step>(1);
  const [outcome, setOutcome] = useState<Outcome>("yes");
  const [run, setRun] = useState<Run>("idle");
  // Bumped by each run, so a Replay schedules afresh even when it starts from the same state.
  const [runId, setRunId] = useState(0);
  const [live, setLive] = useState<"off" | "polite">("off");

  const listRef = useRef<HTMLOListElement>(null);
  // The timeline's top in the upper 80% of the viewport: the scene and step 1 are then on screen together, and a jump
  // to #kepil (whose heading lands under the header) already starts it at 1440.
  const inView = useInView(listRef, { once: true, margin: "0px 0px -20% 0px" });

  const play = useCallback(() => {
    setActive(1);
    setRun("playing");
    setRunId((n) => n + 1);
  }, []);

  // The first run: once, when the timeline comes into view, unless a step was clicked before.
  useEffect(() => {
    if (reduced || !inView || run !== "idle") return;
    const id = window.setTimeout(play, 0);
    return () => window.clearTimeout(id);
  }, [reduced, inView, run, play]);

  // A run: every step timed from its start; a click on a step (run → hold) or reduced motion clears what is left.
  useEffect(() => {
    if (reduced || run !== "playing") return;
    const ids = [
      ...([2, 3, 4] as const).map((n) => window.setTimeout(() => setActive(n), AT[n])),
      window.setTimeout(() => setRun("hold"), HOLD_AT),
    ];
    return () => ids.forEach((id) => window.clearTimeout(id));
  }, [reduced, run, runId]);

  function pick(n: Step) {
    setActive(n);
    setRun("hold");
  }

  function replay(e: React.MouseEvent<HTMLButtonElement>) {
    if (run !== "hold") return;
    // The button hides while the run plays; park keyboard focus on the list, whose steps are read out meanwhile.
    if (document.activeElement === e.currentTarget) listRef.current?.focus();
    setLive("polite");
    play();
  }

  // Reduced motion opens on the end of the story (step 4); a click on a step still sets the deal and the still.
  const shown: Step = reduced && run === "idle" ? 4 : active;
  const playing = !reduced && run === "playing";
  const holding = !reduced && run === "hold";
  const now = stepOf(shown, outcome);

  return (
    <Section id="kepil" labelledBy="kepil-title">
      <div className="grid gap-4 md:mx-auto md:w-full md:max-w-[680px] lg:mx-0 lg:max-w-none">
        <header className="grid max-w-[44rem] gap-3">
          <p className="text-label">{t("label")}</p>
          <h2 id="kepil-title" className="text-display-2">
            {t("h2")}
          </h2>
          <p lang={fallback("lead")} className="mt-1 prose-width text-lead">
            {t("lead")}
          </p>
        </header>
        {/* An attention note (contract): glass-strong, white text, an icon; never amber. Always visible. */}
        <div
          role="note"
          className="glass-strong flex max-w-[680px] items-start gap-2.5 rounded-control px-4 py-3 text-small text-ink"
        >
          <Info aria-hidden className="mt-[0.2em] size-4 shrink-0" />
          <p className="text-pretty">{t("custodial")}</p>
        </div>
      </div>

      <div
        data-active-step={shown}
        data-outcome={outcome}
        data-run={reduced ? "still" : run}
        className="grid min-w-0 grid-cols-1 md:mx-auto md:w-full md:max-w-[680px] lg:mx-0 lg:max-w-none lg:grid-cols-12 lg:grid-rows-[auto_auto_1fr_auto] lg:gap-x-6"
      >
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 lg:col-span-5 lg:row-start-1">
          <h3 className="text-h3 text-balance">{t("dealTitle")}</h3>
          <SampleTag />
        </div>

        <VaultPanel
          state={sceneOf(shown, outcome)}
          className="mt-1 min-w-0 content-start lg:col-span-7 lg:col-start-6 lg:row-span-3 lg:row-start-1 lg:mt-0"
        />

        <div className="mt-6 min-w-0 lg:col-span-5 lg:row-start-2 lg:mt-4">
          <ToggleGroup
            type="single"
            value={outcome}
            onValueChange={(v) => v && setOutcome(v as Outcome)}
            aria-label={t("outcomeAria")}
            className="w-full lg:w-fit"
          >
            {OUTCOMES.map((o) => (
              <ToggleGroupItem key={o} value={o} className="h-11 flex-1 px-4 text-small lg:h-10 lg:flex-none">
                {t(o === "yes" ? "outcomeYes" : "outcomeNo")}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>

        {/* role="list": Safari and VoiceOver drop list semantics when list-style is none, as preflight sets it. */}
        <ol
          ref={listRef}
          role="list"
          tabIndex={-1}
          aria-label={t("stepsAria")}
          className={cn(
            "mt-6 grid min-w-0 self-start rounded-control outline-none lg:col-span-5 lg:row-start-3",
            // Replay parks keyboard focus here while it hides; the global ring skips tabindex="-1", so draw it here.
            "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus focus-visible:outline-solid",
          )}
        >
          {STEPS.map((n) => (
            <StepRow
              key={n}
              n={n}
              outcome={outcome}
              active={shown}
              drawing={playing && shown === n}
              reduced={reduced}
              onPick={pick}
              fallback={fallback}
            />
          ))}
        </ol>

        {/* The link first: Replay's reserved slot (invisible until the hold) then sits at the end, not as a gap. */}
        <div className="mt-4 flex min-w-0 flex-wrap items-center gap-x-6 gap-y-1 lg:col-span-5 lg:row-start-4">
          <Button asChild variant="link" className="min-h-11 gap-1.5 text-small font-normal lg:min-h-0">
            <Link href="/how-it-works#kepil">
              {t("howLink")}
              <ArrowRight aria-hidden className="size-3.5" />
            </Link>
          </Button>
          {!reduced && (
            <Button
              variant="ghost"
              size="sm"
              onClick={replay}
              aria-label={t("replayAria")}
              aria-hidden={!holding || undefined}
              tabIndex={holding ? undefined : -1}
              className={cn("min-h-11 lg:min-h-0", holding ? "visible opacity-100" : "invisible opacity-0")}
            >
              <RotateCcw aria-hidden className="size-3.5" />
              {ts("replay")}
            </Button>
          )}
        </div>

        <div className="mt-6 min-w-0 lg:col-span-7 lg:col-start-6 lg:row-start-4 lg:mt-4 lg:self-start">
          {/* The RU label with both icons is wider than a 320 screen: below 1024 the label may wrap to a second line,
              so the icons stay inside the button. On one line it is 48 tall, as size xl: 24 + 2 × 11 + the border. */}
          <Button
            asChild
            variant="secondary"
            size="xl"
            className="w-full max-lg:h-auto max-lg:min-h-12 max-lg:py-[11px] max-lg:text-center max-lg:whitespace-normal lg:w-fit"
          >
            <a href={BOT_URL} target="_blank" rel="noopener noreferrer">
              <Send aria-hidden className="size-4" />
              {t("cta")}
              <ArrowUpRight aria-hidden className="size-3.5 opacity-60" />
              <span className="sr-only"> ({ts("newTab")})</span>
            </a>
          </Button>
        </div>

        {/* Silent on the first run; from the first Replay on, each step is read out as it becomes current. */}
        <p className="sr-only" aria-live={live}>
          {live === "polite"
            ? t("live", { n: shown, h: t(`${now.key}.h`), status: tw(`deal.${DEAL_KEY_OF_STATUS[now.status]}`) })
            : ""}
        </p>
      </div>

      <LiveEvidence />
    </Section>
  );
}

/** `template` with React nodes where `{key}` stands, for every key in `nodes` (any order, any position). */
function fillNodes(template: string, nodes: Record<string, React.ReactNode>): React.ReactNode {
  const parts = template.split(/(\{\w+\})/);
  return parts.map((part, i) => {
    const key = /^\{(\w+)\}$/.exec(part)?.[1];
    return key && key in nodes ? <Fragment key={i}>{nodes[key]}</Fragment> : part;
  });
}

/**
 * What ran live (README §6): Kepil no. 1 was a service deal, funded and paid out on testnet on 19 Dec. The sample
 * above is a channel sale, which ran only in demo mode and tests, so this line says which is which. Not a sample:
 * no SampleTag; the amounts come from lib/proof.ts and the link is the proof strip's payout.
 */
function LiveEvidence() {
  const t = useT(kepil);
  const ts = useT(shared);
  const href = explorerTxUrl(PROOF.kepil.txid, "testnet");
  return (
    <div className="grid gap-2 border-t border-stroke pt-6 md:mx-auto md:w-full md:max-w-[680px] lg:mx-0 lg:max-w-none">
      <p className="max-w-[72ch] text-small text-pretty tabular-nums">
        <span className="font-medium text-ink">{t("evidenceH")}</span>
        {". "}
        {fillNodes(t("evidence", { id: PROOF.kepil.id, confs: PROOF.kepil.confs }), {
          in: <Money zec={PROOF.kepil.fundZec} unit="TAZ" size="inherit" />,
          out: <Money zec={PROOF.kepil.payoutZec} unit="TAZ" size="inherit" />,
        })}
      </p>
      {href && (
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={t("evidenceAria", { short: shortTxid(PROOF.kepil.txid), newTab: ts("newTab") })}
          className="inline-flex min-h-11 w-fit items-center gap-1 rounded-chip text-small text-ink-2 underline decoration-stroke-strong underline-offset-4 transition-colors duration-150 hover:text-ink hover:decoration-ink lg:min-h-0"
        >
          {t("evidenceLink")} <span className="font-mono text-label">{shortTxid(PROOF.kepil.txid)}</span>
          <ArrowUpRight aria-hidden className="size-3.5 shrink-0" />
        </a>
      )}
    </div>
  );
}

/**
 * One step: a button over its whole row (a 24 px rail, then the words). The rail has a 10 px dot and, below it, a
 * 1.5 px line to the next dot with a white line over it for progress. Steps 3 and 4 stack both outcomes' words in
 * one cell and crossfade between them.
 */
function StepRow({
  n,
  outcome,
  active,
  drawing,
  reduced,
  onPick,
  fallback,
}: {
  n: Step;
  outcome: Outcome;
  active: Step;
  drawing: boolean;
  reduced: boolean;
  onPick: (n: Step) => void;
  fallback: (key: TextKey) => string | undefined;
}) {
  const reached = n <= active;
  const current = n === active;
  // The line below this dot: full once the next step is reached, drawing while this one is current in a run.
  const line = active > n ? 1 : 0;
  const variants: readonly Outcome[] = n >= 3 ? ["yes", "no"] : [outcome];
  // Named by its own words, as shown: the title, the chip once reached (a step not reached yet has no status to read; the
  // chip waits invisible), then the body. No aria-labelledby/-describedby: the name is the visible text, so speech
  // input and axe's label-content-name-mismatch agree. The other outcome's words in steps 3 and 4 are invisible, so
  // they stay out of the name.

  return (
    <li>
      <button
        type="button"
        aria-current={current ? "step" : undefined}
        onClick={() => onPick(n)}
        className={cn(
          "relative block min-h-22 w-full rounded-control py-3 pr-2 pl-11 text-left",
          "transition-colors duration-(--dur-ui) ease-q hover:bg-glass",
          // In light, bg-glass over the page is about 1.01:1; the inset hairline marks the current step on both themes.
          current && "bg-glass ring-1 ring-stroke-strong ring-inset",
        )}
      >
        <span aria-hidden className="absolute inset-y-0 left-2 z-[1] flex w-6 justify-center">
          {n < 4 && (
            <>
              <span className="absolute top-[33px] -bottom-[19px] left-1/2 -ml-[0.75px] w-[1.5px] rounded-full bg-stroke-strong" />
              <motion.span
                className="absolute top-[33px] -bottom-[19px] left-1/2 -ml-[0.75px] w-[1.5px] origin-top rounded-full bg-ink"
                initial={false}
                animate={{ scaleY: drawing ? [0, 1] : line }}
                transition={drawing ? { duration: DRAW_S, ease: "linear" } : { duration: reduced ? 0 : 0.18, ease: EASE }}
              />
            </>
          )}
          <motion.span
            className={cn(
              "relative mt-[21px] size-2.5 rounded-full border-[1.5px] transition-[background-color,border-color,box-shadow] duration-(--dur-ui) ease-q",
              reached ? "border-ink bg-ink" : "border-stroke-strong bg-transparent",
              current && "shadow-[0_0_0_4px_color-mix(in_srgb,var(--text)_16%,transparent)]",
            )}
            initial={false}
            animate={{ scale: reached ? 1 : 0.6 }}
            transition={reduced ? { duration: 0 } : SPRING}
          />
        </span>

        <span className="grid">
          {variants.map((o) => {
            const { key, status } = stepOf(n, o);
            const on = o === outcome;
            return (
              <span
                key={o}
                className={cn(
                  "col-start-1 row-start-1 grid min-w-0 content-start gap-1",
                  "transition-[opacity,visibility] duration-(--dur-ui) ease-q",
                  on ? "visible opacity-100" : "invisible opacity-0",
                )}
              >
                <StepHead text={key} status={status} reached={reached} />
                <span
                  lang={fallback(key)}
                  className={cn(
                    "text-small text-pretty transition-colors duration-(--dur-ui) ease-q",
                    reached ? "text-ink-2" : "text-ink-3",
                  )}
                >
                  <StepBody text={key} />
                </span>
              </span>
            );
          })}
        </span>
      </button>
    </li>
  );
}

function StepHead({
  text,
  status,
  reached,
}: {
  text: TextKey;
  status: DealStatus;
  reached: boolean;
}) {
  const t = useT(kepil);
  return (
    <span className="flex min-h-7 flex-wrap items-center gap-x-2 gap-y-1">
      <span
        className={cn(
          "text-body font-semibold transition-colors duration-(--dur-ui) ease-q",
          reached ? "text-ink" : "text-ink-3",
        )}
      >
        {t(`${text}.h`)}
      </span>
      {/* The chip waits in its slot (no shift) and rises in when the step is reached. */}
      <span
        className={cn(
          "inline-flex transition-[opacity,translate,visibility] duration-(--dur-ui) ease-q",
          reached ? "visible translate-y-0 opacity-100" : "invisible translate-y-1 opacity-0 motion-reduce:translate-y-0",
        )}
      >
        <StatusChip kind="deal" status={status} role="seller" />
      </span>
    </span>
  );
}

function StepBody({ text }: { text: TextKey }) {
  const t = useT(kepil);
  return <>{rich(t(`${text}.b`))}</>;
}

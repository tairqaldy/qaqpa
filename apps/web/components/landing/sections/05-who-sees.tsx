"use client";

// Section 05: who sees what, the receipt X-ray (.loop/web/landing-spec.md §6). The signature moment: pick a
// viewer and one sample pass payment redacts itself field by field. No autoplay; the default viewer is Telegram,
// so the first sight is the honest limit.
//
// 1024 and up, on the 12-column grid: "View as" and the toggle in columns 1–7; under it the receipt (1–7) beside
// the viewer's label card (8–12), both tops aligned; then "Who sees what in a Kepil deal", a closed disclosure with
// the two Kepil cards (1–6 and 7–12; the Kepil section tells the deal, so they wait behind a click), and the key note.
// Below 1024 one column, centred at 680; below 640 the viewer chips wrap to two rows, so "Esep AI" is never cut.
//
// Motion (§6.5): on a switch only the rows whose visibility changes move, top to bottom, 20 ms apart. To hidden:
// the value blurs to 6 px and fades to .5, a redaction bar (60 % of the value, 10 tall) draws in from the right,
// EyeOff fades in at the row end; to visible, the reverse; 200 ms each, ease-q. Reduced motion (§6.6): hidden
// rows switch at once to blurred plus the bar, with only a 180 ms opacity crossfade. The SSR HTML already shows
// Telegram's view (motion renders its target styles when `initial` is false).
//
// Screen readers: hidden values are aria-hidden and followed by an sr-only "Hidden from {viewer}"; the count is
// a polite, atomic live region. The truth table below is docs/privacy.md (and labels.ts), not invented here.

import { useId, useState } from "react";
import Link from "next/link";
import { motion, useReducedMotion, type Transition } from "motion/react";
import { ArrowRight, ChevronDown, EyeOff, KeyRound } from "lucide-react";
import { DigitRoll } from "@/components/landing/parts/digit-roll";
import { KepilLabels, ViewerLabel, VIEWERS, type Viewer } from "@/components/landing/parts/privacy-labels";
import { SampleTag } from "@/components/landing/parts/sample-tag";
import { GlassCard } from "@/components/primitives/glass-card";
import { Money, Tenge } from "@/components/primitives/money";
import { Section } from "@/components/primitives/section";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useLang, useT } from "@/lib/i18n";
import { whoSees } from "@/lib/i18n/landing/who-sees";
import { cn } from "@/lib/utils";

/** The receipt's eight rows, top to bottom (§6.2). */
const FIELDS = ["plan", "amount", "address", "txid", "number", "tg", "time", "wallet"] as const;
type Field = (typeof FIELDS)[number];

/**
 * What each viewer sees of a pass payment paid from a shielded balance (§6.2, docs/privacy.md). Counts 8, 2, 6,
 * 7, 3. Nuances the label card beside the receipt spells out: the chain's time is the block time; the creator
 * keeps the Telegram account only until the pass ends. Esep AI is sent the date, not the time, so its Time row
 * keeps the date and blurs the clock (dateOnly). Telegram gets no txid: pass messages carry the amount, the pass
 * address and the number, never the payment's txid.
 */
const SEES: Record<Viewer, readonly Field[]> = {
  you: FIELDS,
  chain: ["txid", "time"],
  telegram: ["plan", "amount", "address", "number", "tg", "time"],
  creator: ["plan", "amount", "address", "txid", "number", "tg", "time"],
  ai: ["plan", "amount", "time"],
};
const sees = (viewer: Viewer, field: Field) => SEES[viewer].includes(field);
/** Esep AI is sent the date, never the time of day (buildEsepPayload): its Time row keeps the date and redacts the clock. */
const dateOnly = (viewer: Viewer, field: Field) => viewer === "ai" && field === "time";

/** Sample values (§1.9): all invented, under the SampleTag. The txid is a short sample, never a real one. */
const SAMPLE = {
  kzt: 2000,
  zec: "0.0064",
  address: "utest1q8…k9x2",
  txid: "5d2e…7f10",
  number: 1042,
  tg: "@sample_reader",
  /** 19 Dec 2026, 14:32 Astana time. The date words are in the dictionary (val.date), not Intl: browsers without
   *  Kazakh locale data format kk-KZ as "M12 19", which would also break hydration against the server's ICU. */
  clock: "14:32",
} as const;

const EASE = [0.2, 0.8, 0.2, 1] as const;
const STAGGER = 0.02;
/** A no-break space before the dot, so a wrapped line never starts with "·". */
const SEP = "\u00a0· ";

/** KK body text falls back to RU (§1.9, O6): mark it lang="ru" so a screen reader switches voice (WCAG 3.1.2). */
function useFallbackLang() {
  const { lang } = useLang();
  return (key: "lead" | "keys") => (lang === "kk" && !whoSees.kk[key] ? "ru" : undefined);
}

/** 200 ms, ease-q, staggered by `delay`; reduced motion: blur and bar at once, a 180 ms opacity crossfade only. */
function useRedact(delay: number): Transition {
  const reduce = useReducedMotion();
  return reduce
    ? { filter: { duration: 0 }, scaleX: { duration: 0 }, opacity: { duration: 0.18, ease: EASE } }
    : { duration: 0.2, ease: EASE, delay };
}
const blurred = (hidden: boolean) => ({ filter: hidden ? "blur(6px)" : "blur(0px)", opacity: hidden ? 0.5 : 1 });

/** One receipt row: the label on the left, the value flush right; when hidden, a bar and EyeOff sit over the blur. */
function Row({
  field,
  hidden,
  delay,
  viewerName,
  children,
}: {
  field: Field;
  hidden: boolean;
  delay: number;
  viewerName: string;
  children: React.ReactNode;
}) {
  const t = useT(whoSees);
  const move = useRedact(delay);
  const mono = field === "address" || field === "txid";

  return (
    <div
      data-field={field}
      data-hidden={hidden ? "true" : "false"}
      className="flex min-h-11 items-center justify-between gap-4 border-b border-stroke py-2 last:border-b-0"
    >
      <dt className="shrink-0 text-small text-ink-3">{t(`f.${field}`)}</dt>
      <dd className="relative min-w-0 [--redact:color-mix(in_srgb,var(--text)_20%,var(--surface-1))]">
        <motion.span
          data-slot="value"
          aria-hidden={hidden || undefined}
          className={cn("block text-right text-ink", mono ? "text-mono" : "text-body", hidden && "select-none")}
          initial={false}
          animate={blurred(hidden)}
          transition={move}
        >
          {children}
        </motion.span>
        {/* Over the blurred value: the redaction bar (60 % of the value, 10 tall, drawn from the right, clear of the
            icon) and EyeOff at the row end. Both sit on the value, so no width is reserved and every value stays
            flush right; KK labels fit on one 44 px line at 390. The bar is opaque (--redact) and the icon sits on a
            disc of the card colour, so no blur shows through either. */}
        <motion.span
          aria-hidden
          className="pointer-events-none absolute inset-y-0 right-[22px] my-auto h-2.5 w-3/5 rounded-full bg-(--redact)"
          style={{ originX: 1 }}
          initial={false}
          animate={{ scaleX: hidden ? 1 : 0 }}
          transition={move}
        />
        <motion.span
          aria-hidden
          className="pointer-events-none absolute inset-y-0 right-0 my-auto flex size-3.5 items-center justify-center rounded-full bg-surface-1 text-ink-2 shadow-[0_0_0_4px_var(--surface-1)]"
          initial={false}
          animate={{ opacity: hidden ? 1 : 0 }}
          transition={move}
        >
          <EyeOff className="size-3.5" strokeWidth={1.75} />
        </motion.span>
        {hidden && <span className="sr-only">{t("hiddenSr", { viewer: viewerName })}</span>}
      </dd>
    </div>
  );
}

/** The Time value. For Esep AI the date stays and the time of day blurs (it is sent dates, never times). */
function TimeValue({ clockHidden, delay, viewerName }: { clockHidden: boolean; delay: number; viewerName: string }) {
  const t = useT(whoSees);
  const move = useRedact(delay);
  return (
    <span className="tabular-nums">
      {t("val.date")}
      <span className="relative inline-block whitespace-pre">
        <motion.span
          aria-hidden={clockHidden || undefined}
          className={cn("inline-block", clockHidden && "select-none")}
          initial={false}
          animate={blurred(clockHidden)}
          transition={move}
        >
          {", "}
          {SAMPLE.clock}
        </motion.span>
        <motion.span
          aria-hidden
          className="pointer-events-none absolute inset-y-0 right-0 left-1 my-auto h-2.5 rounded-full bg-(--redact)"
          style={{ originX: 1 }}
          initial={false}
          animate={{ scaleX: clockHidden ? 1 : 0 }}
          transition={move}
        />
      </span>
      {clockHidden && <span className="sr-only">{t("hiddenClockSr", { viewer: viewerName })}</span>}
    </span>
  );
}

/** The sample receipt: heading and Sample chip, eight rows, the count. */
function Receipt({ viewer, from, className }: { viewer: Viewer; from: Viewer; className?: string }) {
  const t = useT(whoSees);
  const id = useId();
  const viewerName = t(`v.${viewer}`);

  // Only rows whose visibility changed move, and they move top to bottom.
  const changed = FIELDS.filter((f) => sees(from, f) !== sees(viewer, f) || dateOnly(from, f) !== dateOnly(viewer, f));
  const delayOf = (f: Field) => Math.max(0, changed.indexOf(f)) * STAGGER;

  const values: Record<Field, React.ReactNode> = {
    plan: (
      <>
        {t("val.title")}
        {SEP}
        <Tenge kzt={SAMPLE.kzt} />
      </>
    ),
    amount: <Money zec={SAMPLE.zec} size="inherit" />,
    address: SAMPLE.address,
    txid: SAMPLE.txid,
    number: t("val.number", { n: SAMPLE.number }),
    tg: SAMPLE.tg,
    time: <TimeValue clockHidden={dateOnly(viewer, "time")} delay={delayOf("time")} viewerName={viewerName} />,
    wallet: t("val.wallet"),
  };

  const n = SEES[viewer].length;
  const tpl =
    viewer === "you" ? t("countYou", { total: FIELDS.length }) : t("count", { viewer: viewerName, total: FIELDS.length });
  const [before, after = ""] = tpl.split("{n}");

  return (
    <GlassCard
      variant="solid"
      spotlight={false}
      role="group"
      aria-labelledby={`${id}-h`}
      data-slot="receipt"
      data-viewer={viewer}
      className={cn("grid min-w-0 content-start p-4 md:p-6", className)}
    >
      <div className="flex items-start justify-between gap-4">
        <div className="grid min-w-0 gap-1">
          <h3 id={`${id}-h`} className="text-h3">
            {t("receiptH")}
          </h3>
          <p className="text-small">{t("receiptSub")}</p>
        </div>
        <SampleTag />
      </div>

      <dl className="mt-4 border-t border-stroke">
        {FIELDS.map((f) => (
          <Row key={f} field={f} hidden={!sees(viewer, f)} delay={delayOf(f)} viewerName={viewerName}>
            {values[f]}
          </Row>
        ))}
      </dl>

      <p aria-live="polite" aria-atomic="true" className="border-t border-stroke pt-4 text-small">
        {before}
        <DigitRoll text={String(n)} className="font-medium text-ink" />
        {after}
      </p>
    </GlassCard>
  );
}

export function WhoSees() {
  const t = useT(whoSees);
  const fallback = useFallbackLang();
  const id = useId();
  // `from` is the previous viewer, so a switch knows which rows change.
  const [view, setView] = useState<{ viewer: Viewer; from: Viewer }>({ viewer: "telegram", from: "telegram" });
  const { viewer, from } = view;
  const choose = (v: Viewer) => setView((s) => (v === s.viewer ? s : { viewer: v, from: s.viewer }));

  return (
    <Section
      id="privacy"
      label={t("label")}
      title={t("h2")}
      lead={<span lang={fallback("lead")}>{t("lead")}</span>}
    >
      {/* Row A: the toggle, the receipt and the label card. */}
      <div
        data-slot="xray"
        data-viewer={viewer}
        className="mx-auto grid w-full max-w-read min-w-0 grid-cols-1 gap-4 lg:max-w-none lg:grid-cols-12 lg:gap-x-6"
      >
        <div className="grid min-w-0 gap-2 lg:col-span-7">
          <p id={`${id}-view-as`} className="text-label">
            {t("viewAs")}
          </p>
          {/* Below 640 the five chips wrap onto two rows inside the track (a sideways scroll cut "Esep AI" to "Ese"
              behind its fade at 390); from 640 they sit in one row. */}
          <div>
            <div className="w-full sm:w-max">
              <ToggleGroup
                type="single"
                value={viewer}
                onValueChange={(v) => v && choose(v as Viewer)}
                aria-labelledby={`${id}-view-as`}
                className="max-sm:w-full max-sm:flex-wrap"
              >
                {VIEWERS.map((v) => (
                  <ToggleGroupItem
                    key={v}
                    value={v}
                    data-viewer={v}
                    // The items are radios: an arrow key moves focus and checks the item, so the checked item is
                    // also the group's tab stop when focus comes back.
                    onFocus={() => choose(v)}
                    className="h-11 rounded-control px-3 max-sm:flex-auto sm:px-4"
                  >
                    {t(`v.${v}`)}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
            </div>
          </div>
        </div>

        <Receipt viewer={viewer} from={from} className="lg:col-span-7 lg:col-start-1 lg:row-start-2" />
        {/* Its own height, beside the taller receipt, and it follows the receipt while that scrolls by. The viewer's name
            is a visible h3, as on the Kepil cards below. */}
        <ViewerLabel viewer={viewer} heading className="lg:sticky lg:top-24 lg:col-span-5 lg:col-start-8 lg:row-start-2 lg:self-start" />
      </div>

      {/* Row B, 48 below: the Kepil cards. Row C, 24 below: the key note and the privacy link. */}
      <div className="mx-auto grid w-full max-w-read min-w-0 gap-6 lg:max-w-none">
        <details className="group rounded-card border border-stroke">
          <summary
            className={cn(
              "flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 rounded-card px-4 py-3 text-h3 [&::-webkit-details-marker]:hidden",
              "transition-colors duration-(--dur-ui) ease-q hover:bg-ink/[0.03]",
            )}
          >
            {t("kepilMore")}
            <ChevronDown
              aria-hidden
              className="size-4 shrink-0 text-ink-2 transition-transform duration-(--dur-ui) ease-q group-open:rotate-180 motion-reduce:transition-none"
            />
          </summary>
          <KepilLabels heading={false} className="px-4 pb-4 md:px-6 md:pb-6" />
        </details>
        <div className="flex flex-col items-start gap-x-6 gap-y-1 lg:flex-row lg:items-center lg:justify-between">
          <p className="flex items-start gap-2 text-small">
            <KeyRound aria-hidden className="mt-0.5 size-4 shrink-0 text-ink" strokeWidth={1.75} />
            <span lang={fallback("keys")}>{t("keys")}</span>
          </p>
          <Link
            href="/privacy"
            className={cn(
              "inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-chip text-small text-ink underline decoration-stroke-strong underline-offset-4",
              "transition-colors duration-(--dur-ui) ease-q hover:decoration-ink",
            )}
          >
            {t("link")}
            <ArrowRight aria-hidden className="size-3.5 shrink-0" />
          </Link>
        </div>
      </div>
    </Section>
  );
}

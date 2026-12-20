"use client";

// Section 07: Esep, the tax draft and what the AI is sent (.loop/web/landing-spec.md §8). No WebGL: the moment is the
// boundary, what the AI gets and what it never gets.
//
// Layout. From 1024, on the 12-column grid: the heading in columns 1–7; the draft card (1–7) beside the boundary card
// (8–12), both stretched to one height. Below 1024 one column centred at 680: the draft card, 16, the boundary card.
// At 390 the regime toggle is full width with three equal 44 px items; the table keeps its four columns and the
// Amount column shows the number only, with the unit in its header ("Amount, TAZ").
//
// Motion (§8.3). Nothing self-starts. A regime switch crossfades the rate and tax rows, the note and the sample
// explanation with a 4 px rise, 180 ms. Every regime's version is stacked in one grid cell (Swap), so the card's height
// is the same for all three: in Ledger only one muted line ("No rate or tax") fills the rate and tax rows' room.
// Out, then in (mode="wait"): the leaving version fades out in 90 ms; then the entering one fades in and rises 4 px in
// 180 ms, so the two never show over each other. Reduced motion (§8.4): no rise, only the opacity fades.
//
// The numbers are a sample (§1.9, under the SampleTag): December 2026, 196 payments, 412 000 ₸ at each day's rate.
// 196, not the spec's 206: buildEsepPayload sends per-payment rows only for 200 rows or fewer (esep.ts MAX_ROWS,
// docs/privacy.md), so with 206 the "What the AI is sent" table would show rows the AI never gets. The tax is white,
// never gold (gold means confirmed money only).

import { useId, useState } from "react";
import Link from "next/link";
import { ArrowRight, ArrowUpRight, Info } from "lucide-react";
import { PrivacyChip } from "@/components/landing/parts/privacy-labels";
import { SampleTag } from "@/components/landing/parts/sample-tag";
import { GlassCard } from "@/components/primitives/glass-card";
import { Money, Tenge } from "@/components/primitives/money";
import { useCoinUnit } from "@/components/primitives/network";
import { Section } from "@/components/primitives/section";
import { StatusChip } from "@/components/primitives/status-chip";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { formatKzt } from "@/lib/format";
import { useLang, useT } from "@/lib/i18n";
import { esep } from "@/lib/i18n/landing/esep";
import { shared } from "@/lib/i18n/landing/shared";
import { PROOF } from "@/lib/proof";
import { cn } from "@/lib/utils";

/** The regimes by their ids in packages/core/src/tax-kz.ts, in the toggle's order; Form 910 is the default. */
type Regime = "simplified" | "self_employed" | "general";
const REGIMES: readonly Regime[] = ["simplified", "self_employed", "general"] as const;

/** The base rate of form 910 and of self-employed, in percent. */
const RATE_PCT = 4; // keep in step with packages/core/src/tax-kz.ts
/** The range a local council may set for form 910, in percent. */
const RATE_910_MIN_PCT = 2; // keep in step with packages/core/src/tax-kz.ts
const RATE_910_MAX_PCT = 6; // keep in step with packages/core/src/tax-kz.ts
/** Self-employed: income limit per calendar month (300 MRP of 4 325 ₸). */
const SELF_EMPLOYED_MONTHLY_LIMIT_KZT = 1_297_500; // keep in step with packages/core/src/tax-kz.ts

/** The sample month: payments, income at each day's rate and the tax (412 000 × 4% = 16 480). */
const PAYMENTS = 196;
const INCOME_KZT = 412_000;
const TAX_KZT = (INCOME_KZT * RATE_PCT) / 100;

/**
 * Three of the rows the AI is sent (date, plan name, ZEC, tenge), days of December; the rest are counted, not shown.
 * The tenge follows each day's rate, as in the real valuation: 0.0064 is 2 000 ₸ on 1 Dec, as on the hero's sample
 * pass and the X-ray's receipt, and 2 080 ₸ on 2 Dec. The weekly pass is a quarter of the monthly one.
 */
const ROWS = [
  { day: 1, plan: "plan", zec: "0.0064", kzt: 2000 },
  { day: 1, plan: "planWeekly", zec: "0.0016", kzt: 500 },
  { day: 2, plan: "plan", zec: "0.0064", kzt: 2080 },
] as const;

/** What the AI never gets (docs/privacy.md, labels.ts): the chips, in this order. */
const NEVER = ["addresses", "txids", "tg", "numbers", "memos"] as const;

/** True when the KK dictionary has its own text at this path; otherwise the text shown is the RU fallback. */
function kkHas(path: string): boolean {
  let cur: unknown = esep.kk;
  for (const k of path.split(".")) {
    if (cur === null || typeof cur !== "object") return false;
    cur = (cur as Record<string, unknown>)[k];
  }
  return typeof cur === "string";
}

/** KK body text falls back to RU (§1.9, O6); that text is marked lang="ru" so a screen reader switches voice. */
function useFallbackLang() {
  const { lang } = useLang();
  return (path: string) => (lang === "kk" && !kkHas(path) ? "ru" : undefined);
}

/**
 * Every regime's version of a part, stacked in one grid cell: the cell is as tall as the tallest version, so a switch
 * never moves what is below it. The shown version is visible; the others are hidden from sight and from screen
 * readers. Leaving: opacity only, 90 ms, then it hides and drops back 4 px unseen. Entering, after those 90 ms:
 * opacity 0 → 1 and a 4 px rise, 180 ms.
 */
function Swap({ active, children, className }: { active: Regime; children: (r: Regime) => React.ReactNode; className?: string }) {
  return (
    <div className={cn("grid min-w-0", className)}>
      {REGIMES.map((r) => {
        const on = r === active;
        return (
          <div
            key={r}
            data-regime={r}
            aria-hidden={!on || undefined}
            className={cn(
              "col-start-1 row-start-1 min-w-0",
              on
                ? "visible translate-y-0 opacity-100 [transition:opacity_var(--dur-ui)_var(--ease-out-q)_90ms,translate_var(--dur-ui)_var(--ease-out-q)_90ms]"
                : "invisible translate-y-1 opacity-0 motion-reduce:translate-y-0 [transition:opacity_90ms_var(--ease-out-q),visibility_0s_90ms,translate_0s_90ms]",
            )}
          >
            {children(r)}
          </div>
        );
      })}
    </div>
  );
}

/** A row of the draft: the label left, the value right, 44 tall, a hairline below. */
function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex min-h-11 items-center justify-between gap-4 border-b border-stroke py-2">
      <dt className="shrink-0 text-small text-ink-3">{label}</dt>
      <dd className="min-w-0 text-right text-ink">{children}</dd>
    </div>
  );
}

/**
 * "4% (2–6%, set by your local council)": the rate at the amount size, the part in brackets smaller. When the row is
 * too narrow for both, the brackets go whole to a second line under the rate instead of breaking mid-phrase.
 */
function RateWithRange({ text }: { text: string }) {
  const cut = text.indexOf(" (");
  if (cut < 0) return <span className="text-amount">{text}</span>;
  return (
    <span className="inline-flex flex-wrap items-baseline justify-end gap-x-1.5">
      <span className="text-amount whitespace-nowrap">{text.slice(0, cut)}</span>{" "}
      <span className="text-small text-ink-2">{text.slice(cut + 1)}</span>
    </span>
  );
}

function DraftCard({ className }: { className?: string }) {
  const t = useT(esep);
  const { lang } = useLang();
  const fallback = useFallbackLang();
  const id = useId();
  const [regime, setRegime] = useState<Regime>("simplified");
  // The live region is there from the start and empty until the first switch; then each switch reads the regime and
  // its tax (a region that turns on in the same render as its first text can be missed).
  const [announce, setAnnounce] = useState(false);
  // "Tax draft · December 2026": below 640 the period takes its own line and the dot goes, so it never hangs at a line end.
  const [draftTitle, draftPeriod] = t("draftH").split(" · ");

  const vars = {
    n: PAYMENTS,
    income: formatKzt(INCOME_KZT),
    tax: formatKzt(TAX_KZT),
    limit: formatKzt(SELF_EMPLOYED_MONTHLY_LIMIT_KZT),
    rate: `${RATE_PCT}%`,
    min: RATE_910_MIN_PCT,
    max: RATE_910_MAX_PCT,
  };

  function pick(v: string) {
    if (!v) return; // a single toggle never goes empty
    setRegime(v as Regime);
    setAnnounce(true);
  }

  return (
    <GlassCard
      variant="solid"
      spotlight={false}
      role="group"
      aria-labelledby={`${id}-h`}
      data-slot="esep-draft"
      data-regime={regime}
      className={cn("grid min-w-0 content-start p-4 md:p-6", className)}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <h3 id={`${id}-h`} className="text-h3">
          {draftTitle}
          {draftPeriod && (
            <>
              <span className="max-sm:hidden"> · </span>
              <span className="max-sm:block">{draftPeriod}</span>
            </>
          )}
        </h3>
        <div className="flex items-center gap-2">
          <StatusChip tone="neutral" label={t("draftChip")} className="animate-none!" />
          <SampleTag />
        </div>
      </div>

      <div className="mt-6 grid gap-2">
        {/* amount-xl: the unit at 0.42em, weight 500, text-2, as Money size="xl" (contract §Money). */}
        <span className="w-fit whitespace-nowrap text-amount-xl text-ink">
          {formatKzt(INCOME_KZT).replace(/\u00A0₸$/, "")}
          <span className="amount-unit">₸</span>
        </span>
        <p className="text-small text-ink-3">{t("caption", { n: PAYMENTS })}</p>
      </div>

      <ToggleGroup
        type="single"
        value={regime}
        onValueChange={pick}
        aria-label={t("regimeAria")}
        // shadow: the rim only; the glass drop shadow would lay a haze over the rows below in the light theme.
        className="mt-6 w-full items-stretch shadow-(--glass-rim) lg:w-fit lg:items-center"
      >
        {REGIMES.map((r) => (
          <ToggleGroupItem
            key={r}
            value={r}
            // The items are radios: an arrow key moves focus and should check the item too.
            onFocus={() => r !== regime && pick(r)}
            className={cn(
              "h-auto min-h-11 min-w-0 px-1 py-1 text-center text-small leading-tight whitespace-normal",
              // Three equal items. In Russian "Самозанятый" is one word wider than a third of the row at 320: no item
              // goes below its longest word (min-w-auto), so there the other two give way and wrap. In Kazakh
              // "Өзін-өзі жұмыспен қамтыған" is long, so from 360 the two short items keep to one line at their own
              // width and only the long one shrinks; below 360 short items on one line would push the card past its
              // padding, so there all three share the row and wrap. The long one takes three lines (57 px) up to
              // about 375, two (44 px) from about 390.
              lang === "en"
                ? "flex-1 basis-0"
                : lang === "ru"
                  ? "min-w-auto flex-1 basis-0"
                  : r === "self_employed"
                    ? "flex-1 basis-0"
                    : "shrink-0 grow-0 basis-auto px-3 whitespace-nowrap max-[360px]:min-w-auto max-[360px]:flex-1 max-[360px]:basis-0 max-[360px]:px-1 max-[360px]:whitespace-normal",
              "lg:h-10 lg:min-h-0 lg:flex-none lg:basis-auto lg:px-4 lg:whitespace-nowrap",
            )}
          >
            {t(`regime.${r}`)}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>

      <dl className="mt-4 border-t border-stroke">
        <Row label={t("income")}>
          <Tenge kzt={INCOME_KZT} className="text-amount" />
        </Row>
      </dl>
      <Swap active={regime}>
        {(r) =>
          r === "general" ? (
            <p lang={fallback("noTaxRows")} className="flex h-full min-h-11 items-center border-b border-stroke py-2 text-small text-ink-3">
              {t("noTaxRows")}
            </p>
          ) : (
            <dl>
              <Row label={t("rate")}>
                {r === "simplified" ? <RateWithRange text={t("rate910", vars)} /> : <span className="text-amount">{vars.rate}</span>}
              </Row>
              <Row label={t("tax")}>
                <Tenge kzt={TAX_KZT} className="text-amount" />
              </Row>
            </dl>
          )
        }
      </Swap>

      <Swap active={regime} className="mt-3">
        {(r) => (
          <p className="flex items-start gap-2 text-small text-ink-2">
            <Info aria-hidden className="mt-[0.2em] size-3.5 shrink-0" strokeWidth={1.75} />
            <span lang={fallback(`note.${r}`)}>{t(`note.${r}`, vars)}</span>
          </p>
        )}
      </Swap>

      <div className="mt-4 grid gap-2 rounded-control border border-stroke p-4">
        <p className="text-label">{t("aiH")}</p>
        <Swap active={regime}>
          {(r) => (
            <p lang={fallback(`ai.${r}`)} className="text-small text-ink-2">
              {t(`ai.${r}`, vars)}
            </p>
          )}
        </Swap>
      </div>

      <p className="mt-4 flex items-start gap-2 text-small text-ink-3">
        <Info aria-hidden className="mt-[0.2em] size-3.5 shrink-0" strokeWidth={1.75} />
        <span lang={fallback("disclaimer")}>{t("disclaimer")}</span>
      </p>

      <p className="sr-only" aria-live="polite" aria-atomic="true">
        {announce
          ? regime === "general"
            ? t("liveNoTax", { regime: t(`regime.${regime}`) })
            : t("liveTax", { regime: t(`regime.${regime}`), tax: vars.tax })
          : ""}
      </p>
    </GlassCard>
  );
}

function BoundaryCard({ className }: { className?: string }) {
  const t = useT(esep);
  const ts = useT(shared);
  const fallback = useFallbackLang();
  const unit = useCoinUnit();
  const id = useId();

  return (
    <GlassCard
      variant="solid"
      spotlight={false}
      role="group"
      aria-labelledby={`${id}-h`}
      data-slot="esep-boundary"
      className={cn("flex min-w-0 flex-col p-4 md:p-6", className)}
    >
      <h3 id={`${id}-h`} className="text-h3">
        {t("seesH")}
      </h3>
      <p lang={fallback("seesLead")} className="mt-1 text-small text-ink-3">
        {t("seesLead")}
      </p>

      {/* text-label size on a phone, text-small from 640; the cells set their own colour. Below 640 the date, amount and
          tenge columns get just what "1 жел.", "Amount," and "2 080 ₸" need, so the plan column keeps "Недельный" whole
          at 320. */}
      <table aria-label={t("tableAria")} className="mt-3 w-full table-fixed border-collapse text-label sm:text-small">
        <thead>
          <tr className="h-9 border-b border-stroke text-left">
            <th scope="col" className="w-[20%] pr-2 font-medium text-ink-3 sm:w-[22%]">
              {t("col.date")}
            </th>
            <th scope="col" className="pr-2 font-medium text-ink-3">
              {t("col.plan")}
            </th>
            <th scope="col" className="w-[22%] pr-2 text-right font-medium text-ink-3 sm:w-auto">
              <span className="sm:hidden">{t("col.zecUnit", { unit })}</span>
              <span className="max-sm:hidden">{t("col.zec")}</span>
            </th>
            <th scope="col" className="w-[20%] text-right font-medium text-ink-3 sm:w-[24%]">
              {t("col.kzt")}
            </th>
          </tr>
        </thead>
        <tbody>
          {ROWS.map((row, i) => (
            <tr key={i} className="h-9 border-b border-stroke">
              <td className="truncate pr-2 text-ink-2 tabular-nums">{t("day", { d: row.day })}</td>
              <td className="truncate pr-2 text-ink-2">{t(row.plan)}</td>
              {/* The unit moves to the header below 640; Money keeps the digits and the network's unit. */}
              <td className="pr-2 text-right text-ink max-sm:[&_[data-slot=money]>span]:hidden">
                <Money zec={row.zec} size="inherit" />
              </td>
              <td className="text-right text-ink">
                <Tenge kzt={row.kzt} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-2 text-small text-ink-3">{t("more", { more: PAYMENTS - ROWS.length })}</p>

      {/* What "the month's totals" are: computed, by_plan and by_week in buildEsepPayload. */}
      <p id={`${id}-totals`} className="mt-5 text-label">
        {t("totalsH")}
      </p>
      <dl aria-labelledby={`${id}-totals`} className="mt-1 text-label sm:text-small">
        <div className="flex h-9 items-center justify-between gap-4 border-b border-stroke">
          <dt className="text-ink-3">{t("payments")}</dt>
          <dd className="text-ink tabular-nums">{PAYMENTS}</dd>
        </div>
        <div className="flex h-9 items-center justify-between gap-4 border-b border-stroke">
          <dt className="text-ink-3">{t("income")}</dt>
          <dd className="text-ink">
            <Tenge kzt={INCOME_KZT} />
          </dd>
        </div>
      </dl>
      <p lang={fallback("totalsMore")} className="mt-2 text-small text-ink-3">
        {t("totalsMore")}
      </p>

      {/* The boundary, drawn as a dashed line: above it what the AI is sent, below it what it never gets. */}
      <div className="mt-6 border-t border-dashed border-stroke-strong pt-4">
        <p id={`${id}-never`} className="text-label">
          {t("neverH")}
        </p>
        {/* role="list": Safari drops list semantics from a <ul> with list-style none. */}
        <ul role="list" aria-labelledby={`${id}-never`} className="mt-2 flex flex-wrap gap-2">
          {NEVER.map((k) => (
            <PrivacyChip key={k} kind="never" as="li">
              {t(`never.${k}`)}
            </PrivacyChip>
          ))}
        </ul>
      </div>

      {/* Beside the taller draft card the link sits on the card's bottom edge, level with the disclaimer. */}
      <p className="mt-6 lg:mt-auto lg:pt-6">
        <a
          href={PROOF.esep.runLog}
          target="_blank"
          rel="noopener noreferrer"
          className={cn(
            "inline-flex min-h-11 items-center rounded-chip text-small text-ink underline decoration-stroke-strong underline-offset-4",
            "transition-colors duration-(--dur-ui) ease-q hover:decoration-ink lg:min-h-0",
          )}
        >
          {/* One inline run, so when the text wraps the arrow follows the last word instead of the card's edge. */}
          <span>
            {t("realLink")}
            {"\u00A0"}
            <ArrowUpRight aria-hidden className="inline-block size-3.5 align-[-0.15em]" />
            <span className="sr-only"> ({ts("newTab")})</span>
          </span>
        </a>
      </p>
    </GlassCard>
  );
}

/** Esep for hire's price per report (packages/core/src/reports.ts DEFAULT_REPORT_PRICE_ZAT, README §2). */
const HIRE_PRICE_ZEC = "0.001";

/** `template` with a React node where `{key}` stands (any position). */
function fillNode(template: string, key: string, node: React.ReactNode): React.ReactNode {
  const at = template.indexOf(`{${key}}`);
  if (at < 0) return template;
  return (
    <>
      {template.slice(0, at)}
      {node}
      {template.slice(at + key.length + 2)}
    </>
  );
}

/**
 * Esep for hire, the paid AI product (the Overpay challenge entry): what it does, what our live order cost, and the
 * way in (/esep). Under the two cards, across the grid. The cost line is order no. 1 from lib/proof.ts (README §6);
 * the mainnet line is README's "Overpay challenge" arithmetic, and it says that today nothing has value.
 */
function HireCard({ className }: { className?: string }) {
  const t = useT(esep);
  const fallback = useFallbackLang();
  const unit = useCoinUnit();
  const id = useId();
  // "0.77" in English, "0,77" in Russian and Kazakh (not Intl, as the proof strip).
  const cost = PROOF.esepOrder.costCents.toFixed(2).replace(".", t.lang === "en" ? "." : ",");
  return (
    <GlassCard
      as="article"
      variant="solid"
      spotlight={false}
      aria-labelledby={`${id}-h`}
      data-slot="esep-hire"
      className={cn("grid min-w-0 gap-6 p-4 md:p-6 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end lg:gap-10", className)}
    >
      <div className="grid min-w-0 gap-3">
        <p className="text-label">{t("hireLabel")}</p>
        <h3 id={`${id}-h`} className="text-h3 text-balance">
          {t("hireH")}
        </h3>
        <p lang={fallback("hireBody")} className="max-w-[64ch] text-body text-ink-2 tabular-nums">
          {fillNode(t("hireBody"), "price", <Money zec={HIRE_PRICE_ZEC} unit={unit} size="inherit" />)}
        </p>
        <p lang={fallback("hireCost")} className="max-w-[64ch] text-small text-ink tabular-nums">
          {t("hireCost", { order: PROOF.esepOrder.number, cost })}
        </p>
        <p lang={fallback("hireMainnet")} className="max-w-[64ch] text-small text-ink-3 tabular-nums">
          {t("hireMainnet")}
        </p>
      </div>
      {/* The label may wrap below 1024: the RU one ("Попробовать Esep по запросу") is wider than a 320 screen's card. */}
      <Button asChild size="xl" className="h-auto min-h-12 w-full py-2.5 text-center whitespace-normal lg:w-auto lg:whitespace-nowrap">
        <Link href="/esep">
          {t("hireCta")}
          <ArrowRight aria-hidden className="size-4" />
        </Link>
      </Button>
    </GlassCard>
  );
}

export function Esep() {
  const t = useT(esep);
  const fallback = useFallbackLang();

  return (
    <Section id="esep" label={t("label")} title={t("h2")} lead={<span lang={fallback("lead")}>{t("lead")}</span>}>
      <div
        data-slot="esep"
        className="mx-auto grid w-full max-w-read min-w-0 grid-cols-1 gap-4 lg:max-w-none lg:grid-cols-12 lg:gap-6"
      >
        <DraftCard className="lg:col-span-7" />
        <BoundaryCard className="lg:col-span-5" />
        <HireCard className="lg:col-span-12" />
      </div>
    </Section>
  );
}

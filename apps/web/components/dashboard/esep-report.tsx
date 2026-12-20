"use client";

// EsepReport, the draft (flow spec §6.7, R30; job E2): what POST /api/admin/esep/report returned, in the report area
// on the right (≥ 1024) or under the Draft button (mobile). Top to bottom:
//   meta line        "Esep draft · 1–30 Nov 2026 · Sole proprietor, simplified declaration 910 (4%)" (text-small)
//   chips            not fallback: "Tenge amounts checked against the ledger" (neutral, Check; the server refuses an
//                    answer whose tenge figures don't match the payload and falls back to its template);
//                    fallback: "Template text: the AI service was unavailable"; simulated: "Sample AI answer";
//                    and the cost line "AI cost {x} USD via Overpay" (Overpay credits, never ZEC)
//   headline         text-h2; the summary in text-lead
//   tax box          solid, radius 20, padding 24: "Tax to set aside", the amount in text-amount-xl and text-1 (a
//                    liability, never gold), the formula "{base} ₸ × {rate}% = {tax} ₸" from the payload so it can be
//                    checked, the income in TAZ/ZEC, then the AI's explanation. Ledger only: "No tax computed".
// The AI's text goes through esepReportView: every tenge amount in it is written as the figures around it are
// ("81 712,90 ₸", never "81,712.90 ₸"), and the server's template (fallback) is replaced by words built here from the
// payload, in the report's language: a headline, the by-plan lines and the disclaimer; its bare summary ("30 / 12 /
// 18") and tax sentence are left out, since the chip says it is a template and the formula explains the tax.
//   insights         EsepInsights: 2–4 cards computed in the browser from the payload, each with its ledger link
//   highlights, flags (warn: attention rows with AlertCircle; info: neutral rows with Info), next steps (numbered),
//   the disclaimer and the three legal notes in text-small text-3, then the actions: "Print or save PDF" (stores
//   the run in sessionStorage[PRINT_KEY] and opens /dashboard/esep/print in a new tab) and "Copy text".
// The moment: on the session's first draft the tax amount counts up from 0 over 600 ms; a later draft rolls the
// digits that changed from the previous one (DigitRoll, 180 ms). Reduced motion: the final figure at once.
//
// Use (job E3): <EsepReport run={run} />, or with a preview's entrance: <EsepReport run={run} entrance="count" />.
// The words live in lib/i18n/flow/esep-report.ts; the regime labels and flag names in lib/i18n/flow/esep-input.ts.

import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { animate, useReducedMotionConfig } from "motion/react";
import { AlertCircle, Check, Copy, Info, Printer } from "lucide-react";
import { esepMonthLabel } from "@/components/dashboard/esep-controls";
import { esepPeriod } from "@/components/dashboard/payload-tree";
import { DigitRoll } from "@/components/primitives/digit-roll";
import { useCoinUnit } from "@/components/primitives/network";
import { StatusChip } from "@/components/primitives/status-chip";
import { Button } from "@/components/ui/button";
import { PRINT_KEY } from "@/lib/esep";
import { formatKztIn, kztInText, taxFormula } from "@/lib/flow/esep-insights";
import { formatZec } from "@/lib/format";
import { makeT, useT, type Lang, type TFunction } from "@/lib/i18n";
import { esepInput } from "@/lib/i18n/flow/esep-input";
import { esepReport } from "@/lib/i18n/flow/esep-report";
import { cn } from "@/lib/utils";
import type { EsepPayload, EsepRun } from "@/lib/view-types";
import { EsepInsights, esepKzt } from "./esep-insights";
import { useSampleMode } from "./use-admin";

/** A chip that may wrap on a narrow phone instead of clipping its words (StatusChip is one line by default). */
const CHIP_WRAP = "h-auto min-h-7 max-w-full whitespace-normal py-1 leading-tight";

/** The print page, opened in a new tab. */
export const ESEP_PRINT_HREF = "/dashboard/esep/print";
/** The last drafted tax figure in this tab: the next draft rolls from it; none yet means the first draft counts up. */
export const LAST_TAX_KEY = "qaqpa:esep:tax";

const KNOWN_FLAGS = ["stale_rate", "testnet_valuation", "self_employed_limit_exceeded", "ip910_limit_exceeded"] as const;
type KnownFlag = (typeof KNOWN_FLAGS)[number];
const isKnownFlag = (s: string): s is KnownFlag => (KNOWN_FLAGS as readonly string[]).includes(s);

/** "3 268,52" (EN "3 268.52"; no unit): whole tenge stay whole, tiyn show when there are any, as the payload has them. */
const kztDigits = (v: number, lang: Lang) => esepKzt(v, lang).replace(/\u00A0₸$/, "");

/**
 * A decimal in the reader's style without Intl: Node's and the browser's ICU data differ for kk-KZ, and a different
 * separator on the server and the client breaks hydration. EN "0.0066", RU and KK "0,0066".
 */
export function esepDecimal(n: number, lang: Lang, min: number, max: number): string {
  let s = n.toFixed(max);
  if (s.includes(".")) {
    const [int, frac] = s.split(".");
    const trimmed = frac.replace(/0+$/, "").padEnd(min, "0");
    s = trimmed ? `${int}.${trimmed}` : int;
  }
  return lang === "en" ? s : s.replace(".", ",");
}

/** 0.662 cents → "0.0066" USD (at least 2, at most 4 decimals). */
function usd(cents: number, lang: Lang): string {
  return esepDecimal(cents / 100, lang, 2, 4);
}

/** "0.26568021" → "0.2657" (inline coin amounts show at most 4 decimals, §1.2). */
function fourDecimals(zec: string): string {
  const n = Number(zec);
  if (!Number.isFinite(n)) return zec;
  return n.toFixed(4).replace(/\.?0+$/, "") || "0";
}

/** The regime label in the reader's language (tax-kz.ts REGIMES[id].label), whatever language the report is in. */
function regimeLabel(payload: Pick<EsepPayload, "regime">, lang: Lang): string {
  return makeT(esepInput, lang)(`controls.regimes.${payload.regime.id}`);
}

/** "81 712,90 ₸ × 4% = 3 268,52 ₸", or null in "Ledger only". */
export function esepFormulaText(payload: Pick<EsepPayload, "computed" | "regime">, lang: Lang): string | null {
  const f = taxFormula(payload);
  if (!f) return null;
  const rate = esepDecimal(f.ratePct, lang, 0, 2);
  return makeT(esepReport, lang)("report.tax.formula", { base: formatKztIn(lang, f.baseKzt, { tiyn: true }), rate, tax: formatKztIn(lang, f.taxKzt, { tiyn: true }) });
}

// ---------- the report's words: the AI's text tidied, or the template's built from the payload

/** What the screen, the copy and the paper show of a report, in the report's language. */
export interface EsepReportView {
  headline: string;
  /** Null for the template: the server's is counts without words ("30 / 12 / 18"). */
  summary: string | null;
  /** Null for the template: the formula under the tax figure already says it. */
  explanation: string | null;
  highlights: string[];
  /** Known flag codes in words; the rest as sent. */
  flags: { level: "info" | "warn"; text: string }[];
  nextSteps: string[];
  disclaimer: string;
}

type InputT = TFunction<(typeof esepInput)["en"]>;

/** The by_plan rows as the server sends them: price_kzt is null for "Kepil fees" and "Other income". */
type WirePlans = { by_plan: { plan: string; price_kzt?: number | null; income_kzt: number }[] };

/** "Kepil fees" and "Other income" arrive in English: they are written in the report's language. */
function planTitle(b: WirePlans["by_plan"][number], tin: InputT): string {
  if (b.price_kzt == null && b.plan === "Kepil fees") return tin("tree.names.kepilFees");
  if (b.price_kzt == null && b.plan === "Other income") return tin("tree.names.other");
  return b.plan;
}

/** "November 2026" for a whole calendar month, else "1–20 Dec 2026". */
function periodName(period: { from: string; to: string }, lang: Lang): string {
  const m = period.from.slice(0, 7);
  const [y, mo] = m.split("-").map(Number);
  const whole = period.from.endsWith("-01") && period.to.slice(0, 7) === m && Number(period.to.slice(8)) === new Date(Date.UTC(y, mo, 0)).getUTCDate();
  return whole ? esepMonthLabel({ id: m, to: period.to, current: false }, lang) : esepPeriod(period.from, period.to, lang);
}

/**
 * The report's words in `lang` (the report's language). An AI answer keeps its sentences, with every tenge amount
 * written the screen's way (kztInText); the server's template (`fallback`) gets a headline, highlights and a
 * disclaimer built from the payload, and no summary or tax sentence.
 */
export function esepReportView(run: EsepRun, lang: Lang): EsepReportView {
  const r = run.report;
  const t = makeT(esepReport, lang);
  const tin = makeT(esepInput, lang);
  const fix = (s: string) => kztInText(s, lang);
  const flags = r.flags.map((f) => ({ level: f.level, text: isKnownFlag(f.text) ? tin(`tree.flags.${f.text}`) : fix(f.text) }));
  if (!run.fallback) {
    return {
      headline: fix(r.headline),
      summary: r.summary.trim() ? fix(r.summary) : null,
      explanation: r.tax.explanation.trim() ? fix(r.tax.explanation) : null,
      highlights: r.highlights.map(fix),
      flags,
      nextSteps: r.next_steps.map(fix),
      disclaimer: fix(r.disclaimer),
    };
  }
  const p = run.payload;
  const plans = (p as unknown as WirePlans).by_plan;
  return {
    headline: t("report.fallbackHeadline", { month: periodName(p.period, lang), income: esepKzt(p.computed.income_kzt, lang) }),
    summary: null,
    explanation: null,
    highlights: plans.slice(0, 5).map((b) => t("report.planLine", { plan: planTitle(b, tin), income: esepKzt(b.income_kzt, lang) })),
    flags,
    nextSteps: [],
    disclaimer: t("report.disclaimer"),
  };
}

/** "Copy text": the headline, the summary, the tax line and the highlights, as plain text in the reader's language. */
export function esepReportText(run: EsepRun, lang: Lang): string {
  const t = makeT(esepReport, lang);
  const v = esepReportView(run, run.payload.lang ?? lang);
  const formula = esepFormulaText(run.payload, lang);
  const tax = formula ? t("report.copyTax", { tax: esepKzt(run.payload.computed.tax_kzt, lang), formula }) : t("report.tax.none");
  return [v.headline, v.summary, tax, v.highlights.map((h) => `• ${h}`).join("\n")].filter(Boolean).join("\n\n");
}

/**
 * What the print page reads from sessionStorage[PRINT_KEY]: the payload, the run, the period's words, and whether the
 * payments are the dashboard's sample data (the paper then says so in a bordered line under its header).
 */
export function storeEsepPrint(run: EsepRun, period: string, sample = false): void {
  try {
    sessionStorage.setItem(PRINT_KEY, JSON.stringify({ payload: run.payload, run, period, sample }));
  } catch {}
}

export type EsepEntrance = "auto" | "count" | "none";

export interface EsepReportProps {
  run: EsepRun;
  /**
   * How the tax amount arrives. "auto": the session's first draft counts up over 600 ms, a later one rolls the digits
   * that changed from the previous draft; "count": always count up (previews); "none": the figure at once.
   */
  entrance?: EsepEntrance;
  className?: string;
}

export function EsepReport({ run, entrance = "auto", className }: EsepReportProps) {
  const t = useT(esepReport);
  const lang = t.lang;
  const payload = run.payload;
  const reportLang: Lang = payload.lang ?? lang;
  const tr = useMemo(() => makeT(esepReport, reportLang), [reportLang]);
  const view = useMemo(() => esepReportView(run, reportLang), [run, reportLang]);
  const period = esepPeriod(payload.period.from, payload.period.to, lang);
  const formula = esepFormulaText(payload, lang);
  const unit = useCoinUnit();
  const headlineId = useId();

  return (
    <article aria-labelledby={headlineId} data-slot="esep-report" className={cn("grid min-w-0 gap-6", className)}>
      <div className="surface grid min-w-0 gap-6 rounded-hero p-6 sm:p-8">
        <header className="grid min-w-0 gap-4">
          <div className="grid gap-3">
            <p className="text-small">{t("report.meta", { period, regime: regimeLabel(payload, lang) })}</p>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              {run.fallback ? (
                <StatusChip tone="neutral" label={t("report.template")} className={CHIP_WRAP} />
              ) : (
                <StatusChip tone="neutral" icon={<Check aria-hidden />} label={t("report.checked")} className={CHIP_WRAP} />
              )}
              {run.simulated && <StatusChip tone="neutral" label={t("report.sample")} className={CHIP_WRAP} />}
              <p className="text-small">{run.simulated || !(run.costCents > 0) ? (run.simulated ? t("report.noCost") : null) : t("report.cost", { cost: usd(run.costCents, lang) })}</p>
            </div>
          </div>
          <h2 id={headlineId} className="text-h2 [overflow-wrap:anywhere]">
            {view.headline}
          </h2>
          {view.summary && <p className="text-lead [overflow-wrap:anywhere]">{view.summary}</p>}
        </header>

        <section aria-label={t("report.tax.label")} className="@container grid min-w-0 gap-3 rounded-card border border-stroke bg-surface-2 p-6">
          {formula ? (
            <>
              <p className="text-label">{t("report.tax.label")}</p>
              <TaxAmount kzt={payload.computed.tax_kzt} entrance={entrance} lang={lang} />
              <div className="grid gap-1">
                <p className="text-body text-ink-2 tabular-nums">{formula}</p>
                <p className="text-small text-ink-3 tabular-nums">
                  {t("report.tax.income", { coin: `${formatZec(fourDecimals(payload.computed.income_zec))}\u00A0${unit}` })}
                </p>
              </div>
              {view.explanation && <p className="text-small text-ink-2">{view.explanation}</p>}
            </>
          ) : (
            <>
              <p className="text-h3">{t("report.tax.none")}</p>
              <p className="text-small">{t("report.tax.noneBody")}</p>
            </>
          )}
        </section>
      </div>

      <EsepInsights payload={payload} />

      <div className="surface grid min-w-0 gap-6 p-6 sm:p-8">
        {view.highlights.length > 0 && (
          <section className="grid gap-3">
            <h3 className="text-label">{t("report.highlights")}</h3>
            <ul className="grid gap-2">
              {view.highlights.map((h, i) => (
                <li key={`${i}:${h}`} className="flex gap-3 text-body [overflow-wrap:anywhere]">
                  <span aria-hidden className="mt-[0.6em] size-1.5 shrink-0 rounded-full bg-ink-3" />
                  {h}
                </li>
              ))}
            </ul>
          </section>
        )}

        {view.flags.length > 0 && (
          <section className="grid gap-3">
            <h3 className="text-label">{t("report.flags")}</h3>
            <ul className="grid gap-2">
              {view.flags.map((f, i) => {
                const text = f.text;
                const warn = f.level === "warn";
                return (
                  <li
                    key={`${i}:${f.text}`}
                    data-level={f.level}
                    className={cn(
                      "flex gap-2.5 rounded-control border px-3 py-2.5 text-body [overflow-wrap:anywhere]",
                      warn ? "border-ink/30 bg-glass-strong text-ink" : "border-stroke text-ink-2",
                    )}
                  >
                    {warn ? <AlertCircle aria-hidden className="mt-[0.2em] size-4 shrink-0" /> : <Info aria-hidden className="mt-[0.2em] size-4 shrink-0" />}
                    <span className="min-w-0">{text}</span>
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        {view.nextSteps.length > 0 && (
          <section className="grid gap-3">
            <h3 className="text-label">{t("report.next")}</h3>
            <ol className="grid gap-2">
              {view.nextSteps.map((s, i) => (
                <li key={`${i}:${s}`} className="grid grid-cols-[1.5rem_minmax(0,1fr)] text-body [overflow-wrap:anywhere]">
                  <span aria-hidden className="text-ink-3 tabular-nums">
                    {i + 1}.
                  </span>
                  {s}
                </li>
              ))}
            </ol>
          </section>
        )}

        <footer className="grid gap-5 border-t border-stroke pt-5">
          <div className="grid gap-1.5 text-small text-ink-3">
            <p className="font-medium text-ink-2">{view.disclaimer}</p>
            <p>{tr("report.legal.guidance")}</p>
            <p>{tr("report.legal.payment")}</p>
            <p>{tr("report.legal.sale")}</p>
          </div>
          <ReportActions run={run} period={period} />
        </footer>
      </div>
    </article>
  );
}

// ---------- the tax amount and its entrance

const noopSubscribe = () => () => {};
function readLastTax(): string | null {
  try {
    return sessionStorage.getItem(LAST_TAX_KEY);
  } catch {
    return null;
  }
}
function writeLastTax(v: string): void {
  try {
    sessionStorage.setItem(LAST_TAX_KEY, v);
  } catch {}
}

const EASE = [0.2, 0.8, 0.2, 1] as [number, number, number, number];

/**
 * The tax figure in text-amount-xl, text-1. It fits its box: the font shrinks with the box width (container units)
 * for a long figure on a phone, never wraps. The entrance runs once per mount: count up (the session's first draft),
 * roll from the previous draft's digits (a later one), or nothing. While mounted, a new figure rolls its digits.
 */
function TaxAmount({ kzt, entrance, lang }: { kzt: number; entrance: EsepEntrance; lang: Lang }) {
  const reduced = useReducedMotionConfig() ?? false;
  const text = kztDigits(kzt, lang);
  const tiyn = !Number.isInteger(kzt);
  // false on the server and while hydrating (same markup as the server), true after: the entrance starts there.
  const client = useSyncExternalStore(noopSubscribe, () => true, () => false);
  // The previous draft's figure, read once when this figure mounts in the browser (undefined on the server).
  const [previous] = useState<string | null | undefined>(() => (typeof window === "undefined" ? undefined : readLastTax()));
  const mode: "count" | "roll" | "static" =
    !client || reduced || entrance === "none"
      ? "static"
      : entrance === "count" || previous === null || previous === undefined
        ? "count"
        : previous !== text
          ? "roll"
          : "static";

  // This figure becomes the one the next draft rolls from.
  useEffect(() => {
    writeLastTax(text);
  }, [text]);

  // Count: 0 → the figure over 600 ms, written straight into the DOM (no re-render per frame); then DigitRoll.
  const [counted, setCounted] = useState(false);
  const counting = mode === "count" && !counted;
  const countRef = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const el = countRef.current;
    if (!counting || !el) return;
    const fmt = (v: number) => formatKztIn(lang, v, { tiyn }).replace(/\u00A0₸$/, "");
    el.textContent = fmt(0);
    const controls = animate(0, kzt, {
      duration: 0.6,
      ease: EASE,
      onUpdate: (v) => {
        el.textContent = fmt(v);
      },
      onComplete: () => setCounted(true),
    });
    return () => controls.stop();
  }, [counting, kzt, tiyn, lang]);

  // Roll: mount DigitRoll with the previous figure, then hand it the new one on the next frame. `rolled` turns true
  // one frame after the first client render whatever the mode, so a new figure while mounted simply rolls.
  const [rolled, setRolled] = useState(false);
  useEffect(() => {
    if (!client || rolled) return;
    const id = requestAnimationFrame(() => setRolled(true));
    return () => cancelAnimationFrame(id);
  }, [client, rolled]);
  const rollText = mode === "roll" && !rolled && previous ? previous : text;

  // Characters (digits, separators) plus the unit at 0.42em and its 0.4em gap, each about 0.6em wide in Geist.
  const ems = Array.from(text).length * 0.6 + 0.9;
  return (
    <p className="text-amount-xl whitespace-nowrap text-ink" data-slot="esep-tax">
      <span className="inline-block" style={{ fontSize: `min(1em, ${(100 / ems).toFixed(2)}cqi)` }}>
        {counting ? (
          <>
            <span className="sr-only">{text}</span>
            <span ref={countRef} aria-hidden className="tabular-nums">
              {text}
            </span>
          </>
        ) : (
          <DigitRoll text={rollText} />
        )}
        <span className="amount-unit">₸</span>
      </span>
    </p>
  );
}

// ---------- actions

function ReportActions({ run, period }: { run: EsepRun; period: string }) {
  const sample = useSampleMode();
  const t = useT(esepReport);
  const [copy, setCopy] = useState<"idle" | "copied" | "failed">("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  async function copyText() {
    if (timer.current) clearTimeout(timer.current);
    try {
      await navigator.clipboard.writeText(esepReportText(run, t.lang));
      setCopy("copied");
      timer.current = setTimeout(() => setCopy("idle"), 1200);
    } catch {
      setCopy("failed");
    }
  }

  return (
    <div className="grid gap-2">
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
        <Button asChild variant="primary" size="lg" className="w-full sm:w-auto">
          {/* rel="opener": the new tab gets a copy of this tab's sessionStorage, where the run waits for it */}
          <a href={ESEP_PRINT_HREF} target="_blank" rel="opener" onClick={() => storeEsepPrint(run, period, sample)}>
            <Printer aria-hidden />
            {t("report.print")}
            <span className="sr-only"> ({t("report.newTab")})</span>
          </a>
        </Button>
        <Button variant="secondary" size="lg" className="w-full sm:w-auto" onClick={copyText}>
          <span className="relative grid size-[18px] place-items-center">
            <Copy aria-hidden className={cn("col-start-1 row-start-1 transition-opacity duration-(--dur-ui) ease-q", copy === "copied" && "opacity-0")} />
            <Check aria-hidden className={cn("col-start-1 row-start-1 transition-opacity duration-(--dur-ui) ease-q", copy !== "copied" && "opacity-0")} />
          </span>
          {t("report.copy")}
        </Button>
      </div>
      <p aria-live="polite" className={cn("text-small", copy === "failed" ? "text-ink" : "sr-only")}>
        {copy === "copied" ? t("report.copied") : copy === "failed" ? t("report.copyFailed") : ""}
      </p>
    </div>
  );
}

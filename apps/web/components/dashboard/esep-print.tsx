"use client";

// The Esep draft on paper (flow spec §6.8, §7.2; job E3): /dashboard/esep/print, opened in a new tab by the report's
// "Print or save PDF", which leaves the run in sessionStorage[PRINT_KEY] (lib/esep.ts; sign-out clears it,
// lib/admin-token.ts). A4 portrait, 18 mm margins, black on white in both themes, Geist; no shell, no banners.
//   header      "Esep draft", the period and the regime; "Generated {date} by Qaqpa" and the network
//   report      headline and summary, the tax box with its formula, the insights as plain rows, highlights, flags,
//               next steps (the on-screen order)
//   tables      by plan, by week (side by side from 768 px and on paper), payments (two halves on paper)
//   disclaimer  a bordered box: "This is a draft for your accountant, not a tax filing.", the AI's own line, the three
//               legal notes, and on testnet "Testnet: TAZ has no value; tenge figures are for practice."
//   footer      the valuation and its sources, and how the text was written (AI via Overpay, template or sample)
// The paper reads in the report's language (an accountant gets one language), the screen toolbar in the reader's.
// The page calls window.print() once the fonts are ready. No run in this tab: EmptyState "Nothing to print yet".
// On a phone the paper becomes the screen's width (no sideways scroll at 320 px); on paper it is A4.
//
// Use: <EsepPrint /> (the route), or <EsepPrint data={{ payload, run }} autoPrint={false} /> (the preview).

import Link from "next/link";
import { useEffect, useMemo, useRef, useSyncExternalStore, type ReactNode } from "react";
import { AlertCircle, ArrowLeft, FileText, Info, Printer } from "lucide-react";
import { useNow } from "@/components/preview/preview-frame";
import { EmptyState } from "@/components/primitives/empty-state";
import { useCoinUnit } from "@/components/primitives/network";
import { Button } from "@/components/ui/button";
import { PRINT_KEY } from "@/lib/esep";
import { esepInsights, weekInPeriod } from "@/lib/flow/esep-insights";
import { almatyParts, clockDate, clockTime } from "@/lib/flow/time";
import { formatZec } from "@/lib/format";
import { makeT, useT, type Lang, type TFunction } from "@/lib/i18n";
import { esepInput } from "@/lib/i18n/flow/esep-input";
import { esepReport } from "@/lib/i18n/flow/esep-report";
import { cn } from "@/lib/utils";
import type { EsepPayload, EsepRun } from "@/lib/view-types";
import { esepPage } from "./esep-page";
import { esepDayRange, esepKzt, insightViews } from "./esep-insights";
import { esepDecimal, esepFormulaText, esepReportView } from "./esep-report";
import { esepDay, esepPeriod } from "./payload-tree";

/** What the report's "Print or save PDF" leaves in sessionStorage[PRINT_KEY] (esep-report.tsx storeEsepPrint). */
export interface EsepPrintData {
  payload: EsepPayload;
  run: EsepRun;
  /** The period in the reader's words when it was stored; the paper writes its own in the report's language. */
  period?: string;
  /** The dashboard's sample data, not a wallet's payments: the paper says so under its header. */
  sample?: boolean;
}

const noSubscribe = () => () => {};
function readStored(): string | null {
  try {
    return window.sessionStorage.getItem(PRINT_KEY);
  } catch {
    return null;
  }
}

function parse(raw: string | null): EsepPrintData | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as Partial<EsepPrintData>;
    const payload = v.payload ?? v.run?.payload;
    return payload && v.run?.report ? { payload, run: v.run, period: v.period, sample: v.sample === true } : null;
  } catch {
    return null;
  }
}

export function EsepPrint({ data, autoPrint = true }: { data?: EsepPrintData | null; autoPrint?: boolean }) {
  // undefined: not read yet (the server, the hydrating render); null: nothing stored in this tab.
  const raw = useSyncExternalStore<string | null | undefined>(noSubscribe, readStored, () => undefined);
  const stored = useMemo(() => (raw === undefined ? undefined : parse(raw)), [raw]);
  const run = data !== undefined ? data : stored;

  if (run === undefined) return null;
  if (run === null) return <NothingToPrint />;
  return (
    <div data-slot="esep-print" className="esep-print min-h-dvh bg-[#d6d3d1] px-3 pt-safe pb-10 text-[#0a0a0a] sm:px-6 print:min-h-0 print:bg-white print:p-0">
      {/* in place, not hoisted (no href/precedence): it leaves with the page, so no other page prints on A4 rules */}
      <style>{PRINT_CSS}</style>
      <Paper data={run} autoPrint={autoPrint} />
    </div>
  );
}

/** A4, 18 mm margins; the page's own background and the dark theme's colours never reach the paper. On screen the
 *  desk colour runs to the bottom of any page length. */
const PRINT_CSS = `@page { size: A4 portrait; margin: 18mm; }
html:has(.esep-print), html:has(.esep-print) body { background: #d6d3d1; }
@media print {
  html:has(.esep-print), html:has(.esep-print) body { background: #fff !important; color: #0a0a0a !important; }
  html:has(.esep-print) body::before, html:has(.esep-print) body::after { display: none !important; }
  .esep-print table, .esep-print section, .esep-print li { break-inside: avoid; }
}`;

// ---------- no run in this tab

function NothingToPrint() {
  const t = useT(esepPage);
  const tr = useT(esepReport);
  return (
    <div data-slot="esep-print-empty" className="mx-auto grid min-h-dvh max-w-[480px] place-items-center px-gutter py-10">
      <h1 className="sr-only">{tr("report.region")}</h1>
      {/* The dashboard's own card, in its own theme: this is a screen, not paper. */}
      <EmptyState
        icon={FileText}
        title={t("print.empty.title")}
        body={t("print.empty.body")}
        action={
          <Button asChild variant="primary" size="lg">
            <Link href="/dashboard/esep">{t("print.empty.action")}</Link>
          </Button>
        }
        className="w-full"
      />
    </div>
  );
}

// ---------- the paper

/** "0.26568021" → "0.2657": inline coin amounts show at most 4 decimals (§1.2), with a dot in every language. */
function coin4(zec: string): string {
  const n = Number(zec);
  if (!Number.isFinite(n)) return zec;
  return formatZec(n.toFixed(4).replace(/\.?0+$/, "") || "0");
}

/** "20 Dec 2026, 14:00": a document always says the year. */
function generatedAt(now: number, lang: Lang): string {
  return `${clockDate(now, lang, Date.UTC(almatyParts(now).y - 1, 0, 1))}, ${clockTime(now)}`;
}

type InputT = TFunction<(typeof esepInput)["en"]>;

/** Names the server sends in English (lib/fixtures/esep.ts header), in the paper's language. */
function planName(plan: string, price: number | null, tin: InputT): string {
  if (price === null && plan === "Kepil fees") return tin("tree.names.kepilFees");
  if (price === null && plan === "Other income") return tin("tree.names.other");
  return plan;
}
function rowSource(plan: string | null, tin: InputT): string {
  if (plan === "deal_fee") return tin("tree.names.kepilFee");
  if (plan === "other") return tin("tree.names.other");
  return plan ?? tin("tree.names.pass");
}

/** The server's payload is wider than EsepPayload (see lib/fixtures/esep.ts): these fields are read tolerantly. */
interface WirePayload {
  by_plan: { plan: string; price_kzt: number | null; payments: number; income_kzt: number }[];
  by_week: { week: string; income_kzt: number }[];
  payments?: { date: string; plan: string | null; zec: string; kzt: number }[];
}

// Sizes: on screen a comfortable read; on paper one A4 page for a month like the fixture's (§6.9 check 12), so the
// print: variants step every size down (body 10.5 px ≈ 7.9 pt, tables 9.5 px) and the payments run in three columns.
const MUTED = "text-[#525252]";
const RULE = "border-[#d4d4d4]";
const LABEL = "text-[11px] leading-[1.3] font-medium text-[#525252] print:text-[9.5px]";
const H = "text-[12.5px] leading-[1.35] font-semibold print:text-[11.5px]";
const SM = "text-[11.5px] print:text-[10px]";
const XS = "text-[11px] print:text-[9.5px]";

function Paper({ data, autoPrint }: { data: EsepPrintData; autoPrint: boolean }) {
  const ui = useT(esepPage);
  const { payload, run } = data;
  const lang: Lang = payload.lang ?? ui.lang;
  const t = makeT(esepPage, lang);
  const tr = makeT(esepReport, lang);
  const tin = makeT(esepInput, lang);
  const unit = useCoinUnit();
  const now = useNow(60_000);
  const report = useMemo(() => esepReportView(run, lang), [run, lang]);
  const w = payload as unknown as WirePayload;
  const formula = esepFormulaText(payload, lang);
  const insights = useMemo(() => insightViews(esepInsights(payload), lang), [payload, lang]);
  const rows = w.payments ?? [];
  const testnet = payload.network === "testnet";

  // window.print() once, when the fonts are in (a second effect run in development must not print twice).
  const printed = useRef(false);
  useEffect(() => {
    if (!autoPrint) return;
    let alive = true;
    void document.fonts.ready.then(() => {
      if (!alive || printed.current) return;
      printed.current = true;
      window.print();
    });
    return () => {
      alive = false;
    };
  }, [autoPrint]);

  const aiLine = [
    run.fallback ? tr("report.template") : tr("report.checked"),
    run.simulated ? tr("report.sample") : null,
    run.simulated ? tr("report.noCost") : run.costCents > 0 ? tr("report.cost", { cost: esepDecimal(run.costCents / 100, lang, 2, 4) }) : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <>
      {/* the screen's toolbar, in the reader's language; never printed */}
      <div className="no-print mx-auto flex w-full max-w-[210mm] flex-wrap items-center justify-between gap-2 py-3 sm:py-5">
        <Link
          href="/dashboard/esep"
          className="inline-flex h-11 items-center gap-2 rounded-control px-3 text-[15px] font-medium text-[#262626] transition-colors duration-(--dur-ui) ease-q hover:bg-black/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0a0a0a] sm:h-10"
        >
          <ArrowLeft aria-hidden className="size-[18px]" /> {ui("print.back")}
        </Link>
        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex h-11 items-center gap-2 rounded-control bg-[#0a0a0a] px-4 text-[15px] font-medium text-white transition-[background-color,scale] duration-(--dur-ui) ease-q hover:bg-[#262626] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0a0a0a] active:scale-[0.98] sm:h-10"
        >
          <Printer aria-hidden className="size-[18px]" /> {ui("print.print")}
        </button>
      </div>

      <article
        lang={lang}
        aria-label={tr("report.region")}
        className="mx-auto grid w-full max-w-[210mm] gap-5 bg-white px-5 py-7 font-sans text-[12.5px] leading-[1.5] text-[#0a0a0a] tabular-nums shadow-[0_1px_2px_rgba(0,0,0,.08),0_20px_50px_-20px_rgba(0,0,0,.35)] sm:px-[14mm] sm:py-[16mm] print:max-w-none print:gap-[9px] print:p-0 print:text-[11px] print:leading-[1.4] print:shadow-none"
      >
        {/* header */}
        <header className={cn("flex flex-wrap items-end justify-between gap-x-6 gap-y-2 border-b pb-3 print:pb-2", RULE)}>
          <div className="grid min-w-0 gap-1 print:gap-0.5">
            <h1 className="text-[22px] leading-[1.15] font-semibold tracking-[-0.02em] print:text-[18px]">{tr("report.region")}</h1>
            <p className={cn("text-[12px] print:text-[11px]", MUTED)}>
              {esepPeriod(payload.period.from, payload.period.to, lang)} · {tin(`controls.regimes.${payload.regime.id}`)}
            </p>
          </div>
          <p className={cn(XS, "sm:text-right print:text-right", MUTED)}>
            {t("print.generated", { date: generatedAt(now, lang) })}
            <br />
            {tin(`tree.networks.${payload.network}`)} · {tin("tree.almaty")}
          </p>
        </header>

        {data.sample && (
          <p data-slot="esep-print-sample" className="rounded-[10px] border-2 border-[#0a0a0a] px-4 py-2 text-[13px] font-semibold print:py-1.5 print:text-[11.5px]">
            {t("print.sample")}
          </p>
        )}

        {/* the report, in its on-screen order */}
        <section className="grid gap-1.5 print:gap-1">
          <h2 className="text-[16px] leading-[1.3] font-semibold tracking-[-0.01em] [overflow-wrap:anywhere] print:text-[14px]">{report.headline}</h2>
          {report.summary && <p className="[overflow-wrap:anywhere]">{report.summary}</p>}
          <p className={cn(XS, MUTED)}>{aiLine}</p>
        </section>

        <section
          aria-label={tr("report.tax.label")}
          className="grid gap-x-8 gap-y-2 rounded-[10px] border border-[#0a0a0a] px-4 py-3 sm:grid-cols-[auto_minmax(0,1fr)] sm:items-center print:grid-cols-[auto_minmax(0,1fr)] print:items-center print:gap-x-6 print:py-2"
        >
          {formula ? (
            <>
              <div className="grid gap-0.5">
                <p className={LABEL}>{tr("report.tax.label")}</p>
                <p className="text-[26px] leading-[1.1] font-semibold tracking-[-0.03em] whitespace-nowrap print:text-[21px]">
                  {esepKzt(payload.computed.tax_kzt, lang).replace(/\u00A0₸$/, "")}
                  <span className="ml-[0.3em] text-[0.5em] font-medium text-[#525252]">₸</span>
                </p>
              </div>
              <div className="grid min-w-0 gap-0.5">
                <p className="font-medium">{formula}</p>
                <p className={cn(XS, MUTED)}>{tr("report.tax.income", { coin: `${coin4(payload.computed.income_zec)}\u00A0${unit}` })}</p>
                {report.explanation && <p className={cn(SM, "[overflow-wrap:anywhere]")}>{report.explanation}</p>}
              </div>
            </>
          ) : (
            <div className="grid gap-0.5 sm:col-span-2 print:col-span-2">
              <p className="font-semibold">{tr("report.tax.none")}</p>
              <p className={cn(SM, MUTED)}>{tr("report.tax.noneBody")}</p>
            </div>
          )}
        </section>

        <div className="grid gap-5 md:grid-cols-2 md:gap-x-8 print:grid-cols-2 print:gap-x-[8mm] print:gap-y-[9px]">
          {insights.length > 0 && (
            <Block title={tr("insights.title")}>
              <ul className="grid gap-1.5 print:gap-0.5">
                {insights.map((v, i) => (
                  <li key={i} className="grid grid-cols-[minmax(0,auto)_minmax(0,1fr)] items-baseline gap-x-2.5">
                    <span className="font-semibold whitespace-nowrap">{v.figure}</span>
                    <span className={cn(SM, "[overflow-wrap:anywhere]")}>{v.sentence}</span>
                  </li>
                ))}
              </ul>
            </Block>
          )}

          {report.highlights.length > 0 && (
            <Block title={tr("report.highlights")}>
              <ul className="grid gap-1 print:gap-0.5">
                {report.highlights.map((h, i) => (
                  <li key={i} className={cn(SM, "flex gap-2 [overflow-wrap:anywhere]")}>
                    <span aria-hidden className="mt-[0.6em] size-1 shrink-0 rounded-full bg-[#0a0a0a]" />
                    {h}
                  </li>
                ))}
              </ul>
            </Block>
          )}

          {report.flags.length > 0 && (
            <Block title={tr("report.flags")}>
              <ul className="grid gap-1 print:gap-0.5">
                {report.flags.map((f, i) => (
                  <li key={i} className={cn(SM, "flex gap-2 [overflow-wrap:anywhere]", f.level === "warn" && "font-medium")}>
                    {f.level === "warn" ? (
                      <AlertCircle aria-hidden className="mt-[0.15em] size-3.5 shrink-0 print:size-3" />
                    ) : (
                      <Info aria-hidden className="mt-[0.15em] size-3.5 shrink-0 print:size-3" />
                    )}
                    <span className="min-w-0">{f.text}</span>
                  </li>
                ))}
              </ul>
            </Block>
          )}

          {report.nextSteps.length > 0 && (
            <Block title={tr("report.next")}>
              <ol className="grid gap-1 print:gap-0.5">
                {report.nextSteps.map((s, i) => (
                  <li key={i} className={cn(SM, "grid grid-cols-[1.1rem_minmax(0,1fr)] [overflow-wrap:anywhere] print:grid-cols-[0.9rem_minmax(0,1fr)]")}>
                    <span aria-hidden className={MUTED}>
                      {i + 1}.
                    </span>
                    {s}
                  </li>
                ))}
              </ol>
            </Block>
          )}
        </div>

        {/* what Esep saw: the payload's tables */}
        <div className="grid gap-5 md:grid-cols-2 md:gap-x-8 print:grid-cols-2 print:gap-x-[8mm]">
          <Block title={tin("tree.byPlan.title")}>
            <Table
              head={[tin("tree.byPlan.plan"), t("print.price"), tin("tree.byPlan.payments"), tin("tree.byPlan.income")]}
              align={["l", "r", "r", "r"]}
              rows={w.by_plan.map((p) => [planName(p.plan, p.price_kzt, tin), p.price_kzt === null ? "" : esepKzt(p.price_kzt, lang), String(p.payments), esepKzt(p.income_kzt, lang)])}
              foot={[t("print.total"), "", "", esepKzt(payload.computed.income_kzt, lang)]}
            />
          </Block>
          <Block title={tin("tree.byWeek.title")}>
            <Table
              head={[tin("tree.byWeek.week"), tin("tree.byWeek.income")]}
              align={["l", "r"]}
              rows={w.by_week.map((wk) => {
                const days = weekInPeriod(wk.week, payload.period);
                return [esepDayRange(days.from, days.to, lang), esepKzt(wk.income_kzt, lang)];
              })}
            />
          </Block>
        </div>

        <Block title={`${tin("tree.rows.title")} · ${rows.length}`}>
          {rows.length === 0 ? (
            <p className={cn(SM, MUTED)}>{w.payments === undefined ? tin("tree.rows.capped") : tin("tree.none")}</p>
          ) : (
            <>
              {/* one table on a phone, two halves from 768 px, three thirds on paper */}
              <div className="md:hidden print:hidden">
                <PaymentsTable rows={rows} lang={lang} unit={unit} tin={tin} />
              </div>
              <Columns rows={rows} n={2} className="hidden gap-x-8 md:grid md:grid-cols-2 print:hidden" lang={lang} unit={unit} tin={tin} />
              <Columns rows={rows} n={3} className="hidden print:grid print:grid-cols-3 print:gap-x-[6mm]" lang={lang} unit={unit} tin={tin} />
            </>
          )}
        </Block>

        {/* the disclaimer box */}
        <section aria-label={t("print.disclaimer")} className="grid gap-1 rounded-[10px] border-[1.5px] border-[#0a0a0a] px-4 py-3 print:gap-0.5 print:py-2">
          <p className="text-[13px] font-semibold print:text-[12px]">{t("print.disclaimer")}</p>
          <p className={cn(XS, "font-medium [overflow-wrap:anywhere]")}>{report.disclaimer}</p>
          <p className="text-[10.5px] leading-[1.45] print:text-[9.5px] print:leading-[1.4]">
            {tr("report.legal.guidance")} {tr("report.legal.payment")} {tr("report.legal.sale")}
          </p>
          {testnet && <p className={cn(XS, "font-semibold")}>{t("print.testnet")}</p>}
        </section>

        <footer className={cn("border-t pt-2 text-[10.5px] leading-[1.45] print:pt-1.5 print:text-[9.5px]", RULE, MUTED)}>
          <p>
            {tin("tree.valuation")}: {tin("tree.valuationText")}.
          </p>
        </footer>
      </article>
    </>
  );
}

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="grid min-w-0 content-start gap-1.5 print:gap-1">
      <h2 className={H}>{title}</h2>
      {children}
    </section>
  );
}

const TD = "py-[3px] align-top print:py-px";

/** `wrap`: the one column that may break onto two lines (a name); every other cell stays on one line. */
function Table({ head, rows, align, foot, wrap = 0 }: { head: string[]; rows: string[][]; align: ("l" | "r")[]; foot?: string[]; wrap?: number }) {
  const a = (i: number) => (align[i] === "r" ? "text-right pl-3 print:pl-2" : "text-left pr-2 print:pr-1.5");
  return (
    <table className="w-full border-collapse text-[11.5px] leading-[1.45] print:text-[10px] print:leading-[1.35]">
      <thead>
        <tr className="border-b border-[#0a0a0a]">
          {head.map((h, i) => (
            <th key={i} scope="col" className={cn(TD, LABEL, a(i))}>
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((r, j) => (
          <tr key={j} className={cn("border-b", RULE)}>
            {r.map((c, i) => (
              <td key={i} className={cn(TD, a(i), i === wrap ? "[overflow-wrap:anywhere]" : "whitespace-nowrap")}>
                {c}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
      {foot && (
        <tfoot>
          <tr className="font-semibold">
            {foot.map((c, i) => (
              <td key={i} className={cn(TD, a(i), i !== wrap && "whitespace-nowrap")}>
                {c}
              </td>
            ))}
          </tr>
        </tfoot>
      )}
    </table>
  );
}

type PaymentRows = NonNullable<WirePayload["payments"]>;

/** The payments split into `n` tables side by side, top to bottom then left to right. */
function Columns({ rows, n, className, lang, unit, tin }: { rows: PaymentRows; n: number; className: string; lang: Lang; unit: string; tin: InputT }) {
  const size = Math.ceil(rows.length / n);
  const parts = Array.from({ length: n }, (_, i) => rows.slice(i * size, (i + 1) * size)).filter((p) => p.length > 0);
  return (
    <div className={className}>
      {parts.map((part, i) => (
        <PaymentsTable key={i} rows={part} lang={lang} unit={unit} tin={tin} />
      ))}
    </div>
  );
}

function PaymentsTable({ rows, lang, unit, tin }: { rows: PaymentRows; lang: Lang; unit: string; tin: InputT }) {
  return (
    <Table
      head={[tin("tree.rows.date"), tin("tree.rows.plan"), unit, "₸"]}
      align={["l", "l", "r", "r"]}
      wrap={1}
      rows={rows.map((r) => [esepDay(r.date, lang), rowSource(r.plan, tin), coin4(r.zec), esepKzt(r.kzt, lang).replace(/\u00A0₸$/, "")])}
    />
  );
}

"use client";

// Form 910.00 drafted from the ledger (packages/core/src/tax-form.ts; GET /api/admin/esep/form910).
//   Form910Card   on the Esep page, under the report: the half-year's tax, its two deadlines, "Open the draft form"
//   Form910Page   /dashboard/esep/form910: the half-year and rate controls, CSV, print, and the form as an A4 sheet
// Every figure is from code, never from the AI. Lines 005 to 010 (the person's own social payments) are not in the
// ledger, so the sheet leaves them blank and says so. Nothing is filed: the sheet says that too.
// The words live in lib/i18n/flow/form910.ts.

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, Download, FileText, Printer } from "lucide-react";
import { useNow } from "@/components/preview/preview-frame";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { LOCALE, makeT, useT, type Lang } from "@/lib/i18n";
import { esepInput } from "@/lib/i18n/flow/esep-input";
import { form910 as form910Dict } from "@/lib/i18n/flow/form910";
import { USE_MOCKS } from "@/lib/config";
import { cn } from "@/lib/utils";
import type { Form910, Form910LineCode } from "@/lib/view-types";
import { esepKzt } from "./esep-insights";
import { downloadText } from "./ledger-export";
import { useAdmin, useAdminApi, type AdminApi } from "./use-admin";

// ---------- helpers

type Half = { year: number; half: 1 | 2 };
const ALMATY_MS = 5 * 3_600_000;

/** The half-year now, then the one before it; none before 2026, when this form began. */
export function form910Halves(now: number): Half[] {
  const d = new Date(now + ALMATY_MS);
  const cur: Half = { year: d.getUTCFullYear(), half: d.getUTCMonth() < 6 ? 1 : 2 };
  const prev: Half = cur.half === 2 ? { year: cur.year, half: 1 } : { year: cur.year - 1, half: 2 };
  return [cur, prev].filter((h) => h.year >= 2026);
}

/** 4% by default; the local council may set 2 to 6%. In basis points. */
const RATES = [200, 300, 400, 500, 600];
const RATE_BPS = 400;

function useForm910(year: number, half: 1 | 2, rateBps: number) {
  const load = useCallback(({ get }: AdminApi) => get.form910({ year, half, rateBps }), [year, half, rateBps]);
  return useAdmin(load);
}

// Browsers without Kazakh month names print "2026 M07", so Kazakh dates are put together from our own words.
const KK_MONTHS = makeT(esepInput, "kk")("months").split(" ");
const kkDay = (date: string) => `${date.slice(0, 4)} ж. ${Number(date.slice(8, 10))} ${KK_MONTHS[Number(date.slice(5, 7)) - 1].toLowerCase()}`;

export const day = (date: string, lang: Lang) =>
  lang === "kk" ? kkDay(date) : new Intl.DateTimeFormat(LOCALE[lang], { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));
const monthName = (m: string, lang: Lang) =>
  lang === "kk" ? `${KK_MONTHS[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}` : new Intl.DateTimeFormat(LOCALE[lang], { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${m}-01T00:00:00Z`));
const num = (v: number, lang: Lang) => esepKzt(v, lang).replace(/\u00A0₸$/, "");
const pct = (r: number, lang: Lang) => `${(r * 100).toLocaleString(LOCALE[lang])}%`;

/** The lines, then the months, as CSV: plain digits, empty where the person fills in. */
export function form910Csv(f: Form910, name: (c: Form910LineCode) => string): string {
  const q = (s: string) => `"${s.replace(/"/g, '""')}"`;
  return (
    [
      "line,name,kzt",
      ...f.lines.map((l) => [l.code, q(name(l.code)), l.valueKzt ?? ""].join(",")),
      "",
      "month,income_kzt",
      ...f.months.map((m) => `${m.month},${m.incomeKzt}`),
    ].join("\r\n") + "\r\n"
  );
}

const taxOf = (f: Form910) => f.lines.find((l) => l.code === "910.00.004")?.valueKzt ?? 0;

// ---------- the card on the Esep page

export function Form910Card() {
  const t = useT(form910Dict);
  const now = useNow(60_000);
  const { year, half } = form910Halves(now)[0] ?? { year: 2026, half: 2 as const };
  const { data, error } = useForm910(year, half, RATE_BPS);
  if (error && !data) return null; // a server without the route: the page works without the card
  return (
    <section data-slot="form910-card" aria-label={t("card.title")} className="surface grid min-w-0 gap-5 p-5 sm:p-6 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center">
      <div className="grid min-w-0 gap-1.5">
        <h2 className="text-h3 text-balance text-ink">{t("card.title")}</h2>
        <p className="max-w-[60ch] text-small text-pretty text-ink-2">{t("card.body")}</p>
        {data ? (
          <dl className="mt-2 grid gap-0.5">
            <dt className="text-label">{t("card.tax", { half, year })}</dt>
            <dd className="text-h2 text-ink tabular-nums">{esepKzt(taxOf(data), t.lang)}</dd>
            <dd className="text-small text-ink-2 tabular-nums">{t("card.due", { file: day(data.due.file, t.lang), pay: day(data.due.pay, t.lang) })}</dd>
          </dl>
        ) : (
          <div className="mt-2 grid gap-2">
            <Skeleton className="h-4 w-40" />
            <Skeleton className="h-8 w-48" />
            <Skeleton className="h-4 w-56" />
          </div>
        )}
      </div>
      <Button asChild variant="secondary" size="lg">
        <Link href="/dashboard/esep/form910">
          <FileText aria-hidden /> {t("card.open")}
        </Link>
      </Button>
    </section>
  );
}

// ---------- the page

const PRINT_CSS = `@page { size: A4 portrait; margin: 16mm; }
html:has(.form910), html:has(.form910) body { background: #d6d3d1; }
@media print {
  html:has(.form910), html:has(.form910) body { background: #fff !important; color: #0a0a0a !important; }
  html:has(.form910) body::before, html:has(.form910) body::after { display: none !important; }
  .form910 table, .form910 section { break-inside: avoid; }
}`;

const TOOL =
  "inline-flex h-11 items-center gap-2 rounded-control px-3 text-[15px] font-medium transition-colors duration-(--dur-ui) ease-q focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0a0a0a] disabled:opacity-40";
const SELECT =
  "h-11 rounded-control border border-[#737373] bg-white px-3 text-[15px] text-[#0a0a0a] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0a0a0a]";

export function Form910Page() {
  const t = useT(form910Dict);
  const now = useNow(60_000);
  const halves = form910Halves(now);
  const [pick, setPick] = useState(0);
  const [rateBps, setRateBps] = useState(RATE_BPS);
  const { year, half } = halves[pick] ?? halves[0] ?? { year: 2026, half: 2 as const };
  const { data, error, refresh } = useForm910(year, half, rateBps);
  const { sample } = useAdminApi();
  // A direct link with ?sample=1: the first load runs during hydration, before the flag is read, and is refused.
  // This page has no dashboard shell to wait for the flag, so it loads again once sample mode is on.
  useEffect(() => { if (sample) void refresh(); }, [sample, refresh]);
  const shown = data && data.year === year && data.half === half && Math.round(data.rate * 10_000) === rateBps ? data : null;

  return (
    <div className="form910 min-h-dvh bg-[#d6d3d1] px-3 pt-safe pb-10 text-[#0a0a0a] sm:px-6 print:min-h-0 print:bg-white print:p-0">
      <style>{PRINT_CSS}</style>
      <div className="no-print mx-auto flex w-full max-w-[210mm] flex-wrap items-center gap-x-2 gap-y-3 py-3 sm:py-5">
        <Link href="/dashboard/esep" className={cn(TOOL, "mr-auto text-[#262626] hover:bg-black/5")}>
          <ArrowLeft aria-hidden className="size-[18px]" /> {t("page.back")}
        </Link>
        <select aria-label={t("page.half")} value={pick} onChange={(e) => setPick(Number(e.target.value))} className={SELECT}>
          {halves.map((h, i) => (
            <option key={`${h.year}-${h.half}`} value={i}>
              {t("page.halfName", { half: h.half, year: h.year })}
            </option>
          ))}
        </select>
        <select aria-label={t("page.rate")} value={rateBps} onChange={(e) => setRateBps(Number(e.target.value))} className={SELECT}>
          {RATES.map((r) => (
            <option key={r} value={r}>
              {t("page.rate")} {pct(r / 10_000, t.lang)}
            </option>
          ))}
        </select>
        <button
          type="button"
          disabled={!shown}
          className={cn(TOOL, "text-[#262626] hover:bg-black/5")}
          onClick={() => shown && downloadText(`qaqpa-form-910-${year}-${half}.csv`, form910Csv(shown, (c) => lineName(t, c)))}
        >
          <Download aria-hidden className="size-[18px]" /> {t("page.csv")}
        </button>
        <button type="button" disabled={!shown} onClick={() => window.print()} className={cn(TOOL, "bg-[#0a0a0a] px-4 text-white hover:bg-[#262626]")}>
          <Printer aria-hidden className="size-[18px]" /> {t("page.print")}
        </button>
      </div>
      {shown ? (
        <Form910Sheet form={shown} sample={sample || USE_MOCKS} now={now} />
      ) : (
        <div role="status" className="mx-auto grid min-h-[60dvh] w-full max-w-[210mm] place-items-center bg-white p-8 text-[15px] text-[#525252]">
          {error ? (
            <div className="grid justify-items-center gap-4 text-center">
              <p>{t("page.failed")}</p>
              <button type="button" onClick={() => void refresh()} className={cn(TOOL, "border border-[#737373] text-[#0a0a0a] hover:bg-black/5")}>
                {t("page.retry")}
              </button>
            </div>
          ) : (
            t("page.loading")
          )}
        </div>
      )}
    </div>
  );
}

type FormT = ReturnType<typeof useT<(typeof form910Dict)["en"]>>;
/** Dictionary keys cannot hold dots, so "910.00.004" is l004. */
const lineName = (t: FormT, c: Form910LineCode) => t(`lines.l${c.slice(-3) as "001"}`);

const CELL = "border border-[#a3a3a3] px-2.5 py-1.5 align-top";
const HEAD = cn(CELL, "bg-[#f5f5f5] text-left text-[11.5px] font-medium text-[#404040]");
const MUTED = "text-[11.5px] text-[#525252]";

export function Form910Sheet({ form: f, sample = false, now }: { form: Form910; sample?: boolean; now: number }) {
  const t = useT(form910Dict);
  const { lang } = t;
  const cols = [
    ["rate", pct(f.appendix.rate, lang)],
    ["income", num(f.appendix.incomeKzt, lang)],
    ["share", `${f.appendix.sharePct}%`],
    ["reduction", num(f.appendix.reductionKzt, lang)],
    ["base", num(f.appendix.baseKzt, lang)],
    ["tax", num(f.appendix.taxKzt, lang)],
  ] as const;
  return (
    <article
      lang={lang}
      className="mx-auto grid w-full max-w-[210mm] gap-5 bg-white px-4 py-7 text-[13px] leading-[1.45] tabular-nums shadow-[0_1px_2px_rgba(0,0,0,.08),0_20px_50px_-20px_rgba(0,0,0,.35)] sm:px-[14mm] sm:py-[14mm] print:max-w-none print:gap-3 print:p-0 print:text-[11px] print:shadow-none"
    >
      <header className="grid gap-1 border-b border-[#0a0a0a] pb-3">
        <h1 className="text-[22px] leading-[1.15] font-semibold tracking-[-0.02em] print:text-[19px]">{t("sheet.title")}</h1>
        <p>{t("sheet.sub", { from: day(f.from, lang), to: day(f.to, lang) })}</p>
        <p className="text-[#525252]">{t("sheet.generated", { date: day(new Date(now + ALMATY_MS).toISOString().slice(0, 10), lang) })}</p>
      </header>

      {sample && <p className="border-2 border-[#0a0a0a] px-3 py-2 font-semibold">{t("sheet.sample")}</p>}
      {!f.closed && <p className="font-medium">{t("sheet.running")}</p>}

      <table className="w-full border-collapse">
        <thead>
          <tr>
            <th className={HEAD}>{t("sheet.code")}</th>
            <th className={HEAD}>{t("sheet.what")}</th>
            <th className={cn(HEAD, "text-right")}>{t("sheet.amount")}</th>
          </tr>
        </thead>
        <tbody>
          {f.lines.map((l) => (
            <tr key={l.code} className={cn(l.code === "910.00.004" && "font-semibold")}>
              <td className={cn(CELL, "whitespace-nowrap")}>{l.code}</td>
              <td className={CELL}>
                {lineName(t, l.code)}
                {l.code === "910.00.002" && <span className={cn("block", MUTED)}>{t("sheet.check")}</span>}
              </td>
              <td className={cn(CELL, "text-right")}>{l.valueKzt === null ? <span className={MUTED}>{t("sheet.fill")}</span> : num(l.valueKzt, lang)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="grid gap-5 sm:grid-cols-2 print:grid-cols-2">
        <section className="grid min-w-0 content-start gap-2">
          <h2 className="font-semibold">{t("sheet.months")}</h2>
          <table className="w-full border-collapse">
            <tbody>
              {f.months.map((m) => (
                <tr key={m.month}>
                  <td className={CELL}>{monthName(m.month, lang)}</td>
                  <td className={cn(CELL, "text-right")}>{num(m.incomeKzt, lang)}</td>
                </tr>
              ))}
              <tr className="font-semibold">
                <td className={CELL}>{t("sheet.total")}</td>
                <td className={cn(CELL, "text-right")}>{num(f.appendix.incomeKzt, lang)}</td>
              </tr>
            </tbody>
          </table>
        </section>
        <section className="grid min-w-0 content-start gap-2">
          <h2 className="font-semibold">{t("sheet.appendix")}</h2>
          <table className="w-full border-collapse">
            <tbody>
              {cols.map(([k, v]) => (
                <tr key={k} className={cn(k === "tax" && "font-semibold")}>
                  <td className={CELL}>{t(`sheet.cols.${k}`)}</td>
                  <td className={cn(CELL, "text-right")}>{v}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>

      <section className="grid gap-1.5">
        <p className="font-medium">{t("sheet.due", { file: day(f.due.file, lang), pay: day(f.due.pay, lang) })}</p>
        <p>
          {t("sheet.notes")} {t("sheet.single")}
        </p>
        {f.flags.includes("ip910_limit_exceeded") && <p className="font-medium">{t("sheet.limit")}</p>}
        {f.flags.includes("stale_rate") && <p>{t("sheet.stale")}</p>}
      </section>
      <p className="border border-[#0a0a0a] px-3 py-2">
        {t("sheet.draft")}
        {f.testnet && ` ${t("sheet.testnet")}`}
      </p>
    </article>
  );
}

"use client";

// The finished Esep report on /esep/r/<token>: on glass on screen, black on white when printed (the shell's header,
// footer and every .no-print part are hidden by globals.css @media print).
import { useMemo } from "react";
import { Eye, Info, Printer, TriangleAlert } from "lucide-react";
import { makeT, useT } from "@/lib/i18n";
import { esepPublic } from "@/lib/i18n/esep-public";
import { formatDateTime, formatKzt } from "@/lib/format";
import { cn } from "@/lib/utils";
import { GlassCard } from "@/components/primitives/glass-card";
import { Button } from "@/components/ui/button";
import type { EsepReport, ReportOrderDTO } from "./api";

export function ReportView({ order, report }: { order: ReportOrderDTO; report: EsepReport }) {
  // In the report's own language, so a printed page reads as one document whatever language the site is in.
  const t = useMemo(() => makeT(esepPublic, order.lang), [order.lang]);
  const r = report;
  const ai = order.ai;
  return (
    <GlassCard as="article" spotlight={false} className="grid gap-5 p-5 print:border-0 print:bg-white print:p-0 print:text-black print:shadow-none sm:p-6" aria-labelledby="esep-headline">
      <div className="grid gap-2">
        {ai?.fallback && <p className="text-xs text-warn print:text-black">{t("order.report.fallback")}</p>}
        <h2 id="esep-headline" className="font-serif text-[30px] leading-[1.05] sm:text-[34px]">{r.headline}</h2>
        <p className="text-[15px] leading-relaxed text-ink-2 print:text-neutral-700">{r.summary}</p>
      </div>

      {r.highlights.length > 0 && (
        <ul className="grid gap-1.5 text-sm">
          {r.highlights.map((h) => (
            <li key={h} className="flex gap-2"><span aria-hidden className="mt-2 size-1.5 shrink-0 rounded-full bg-current opacity-60" />{h}</li>
          ))}
        </ul>
      )}

      <div className="grid gap-3 rounded-2xl border border-stroke-strong bg-glass p-4 print:border-neutral-400 print:bg-white">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <span className="eyebrow">{r.tax.regime_label}</span>
          <span className="text-xs text-ink-2 print:text-neutral-700">{t("order.report.estimate")}</span>
        </div>
        <dl className="grid grid-cols-2 gap-3">
          <div>
            <dt className="text-xs text-ink-2 print:text-neutral-700">{t("order.report.base")}</dt>
            <dd className="num font-mono text-2xl font-medium">{formatKzt(r.tax.base_kzt, { tiyn: true })}</dd>
          </div>
          <div>
            <dt className="text-xs text-ink-2 print:text-neutral-700">{t("order.report.tax")}</dt>
            <dd className="num font-mono text-2xl font-medium">{formatKzt(r.tax.tax_kzt, { tiyn: true })}</dd>
          </div>
        </dl>
        <p className="text-[13.5px] text-ink-2 print:text-neutral-700">{r.tax.explanation}</p>
      </div>

      {r.flags.length > 0 && (
        <ul className="grid gap-2">
          {r.flags.map((f) => (
            <li
              key={f.text}
              className={cn(
                "flex gap-2 rounded-xl px-3 py-2.5 text-[13.5px] print:border-neutral-400 print:bg-white",
                f.level === "warn" ? "border border-stroke-strong bg-glass-strong text-ink print:font-medium" : "border border-stroke",
              )}
            >
              {f.level === "warn" ? <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden /> : <Info className="mt-0.5 size-4 shrink-0" aria-hidden />}
              {f.text}
            </li>
          ))}
        </ul>
      )}

      {r.next_steps.length > 0 && (
        <div className="grid gap-1.5">
          <p className="eyebrow">{t("order.report.next")}</p>
          <ol className="grid list-decimal gap-1 pl-5 text-sm">{r.next_steps.map((s) => <li key={s}>{s}</li>)}</ol>
        </div>
      )}

      <div className="grid gap-1.5 border-t border-stroke pt-4 text-xs text-ink-3 print:border-neutral-400 print:text-neutral-700">
        <p className="font-medium">{r.disclaimer}</p>
        <p>{t("order.report.source")}</p>
        <p>{t("order.report.note1")}</p>
        <p>{t("order.report.note2")}</p>
        <p>{t("order.report.note3")}</p>
        {ai && (
          <p>{ai.simulated ? t("order.report.simulatedAi") : t("order.report.cost", { cents: ai.costCents, n: ai.attempts })}</p>
        )}
        {order.doneAt && <p>{t("order.report.made", { date: formatDateTime(order.doneAt, order.lang) })} · {t("order.report.deleteOn", { date: formatDateTime(order.deleteAt, order.lang) })}</p>}
      </div>

      <div className="no-print">
        <Button variant="outline" onClick={() => window.print()}>
          <Printer aria-hidden /> {t("order.report.print")}
        </Button>
      </div>
    </GlassCard>
  );
}

/** "What the AI sees": the exact JSON Esep sent (or will send), as on the dashboard's Esep page. */
export function PayloadPanel({ payload }: { payload: Record<string, unknown> | null }) {
  const t = useT(esepPublic);
  return (
    <GlassCard as="section" spotlight={false} aria-labelledby="esep-ai-sees" className="print:break-before-page print:border-0 print:bg-white print:text-black print:shadow-none">
      <div className="flex items-center justify-between border-b border-stroke px-4 py-3 print:border-neutral-400">
        <h2 id="esep-ai-sees" className="inline-flex items-center gap-2 text-[15px] font-medium"><Eye className="size-4" aria-hidden /> {t("order.ai.title")}</h2>
        <span className="font-mono text-[11px] text-ink-3">{t("order.ai.exact")}</span>
      </div>
      {payload ? (
        <pre className="max-h-[520px] overflow-auto px-4 py-3 font-mono text-[11.5px] leading-relaxed text-ink-2 print:max-h-none print:overflow-visible print:whitespace-pre-wrap print:text-black">{JSON.stringify(payload, null, 2)}</pre>
      ) : (
        <p className="px-4 py-3 text-sm text-ink-2">{t("order.ai.waiting")}</p>
      )}
      <p className="border-t border-stroke px-4 py-2.5 text-xs text-ink-3 print:border-neutral-400 print:text-neutral-700">{t("order.ai.never")}</p>
    </GlassCard>
  );
}

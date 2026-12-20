"use client";

// EsepInsights, "Insights you can check" (flow spec §6.7, R30; job E2): two to four cards computed in the browser
// from the payload (lib/flow/esep-insights.ts), never from the AI's text. Each card: the figure (text-h2, tabular),
// one sentence (text-body) and a link to its evidence (text-small, ArrowRight 14): the ledger for the month, the
// plan or the week ("from=…&to=…"), or how the self-employed limit works. Solid cards, radius 20, padding 20; one
// column below 640 px, two from there. No motion of their own: they arrive with the report, which carries the moment.
//
// Use (inside EsepReport, or alone): <EsepInsights payload={run.payload} />. Nothing renders without an insight.
// The words live in lib/i18n/flow/esep-report.ts (EN, RU, KK complete).

import Link from "next/link";
import { useId, useMemo } from "react";
import { ArrowRight } from "lucide-react";
import { NAV_FORWARD, NAV_TAB } from "@/components/flow/page-transition";
import { esepInsights, formatKztIn, type EsepInsight, type InsightPayload } from "@/lib/flow/esep-insights";
import { groupDigits } from "@/lib/format";
import { makeT, plural, useT, type Lang } from "@/lib/i18n";
import { esepReport } from "@/lib/i18n/flow/esep-report";
import { states } from "@/lib/i18n/flow/states";
import { cn } from "@/lib/utils";

/**
 * Tenge as the payload has it: whole tenge stay whole ("66 000 ₸"), tiyn show when there are any, after a dot in
 * English and a comma in RU and KK ("18 712.90 ₸", "18 712,90 ₸").
 */
export const esepKzt = (v: number, lang: Lang) => formatKztIn(lang, v, { tiyn: !Number.isInteger(v) });

/** "16–22 Nov", "30 Nov – 6 Dec" (RU "16–22 нояб.", KK "16–22 қар."): Almaty calendar days, no year. */
export function esepDayRange(from: string, to: string, lang: Lang): string {
  const months = makeT(states, lang)("clock.months").split(" ");
  const [, m1, d1] = from.split("-").map(Number);
  const [, m2, d2] = to.split("-").map(Number);
  if (m1 === m2) return d1 === d2 ? `${d1}\u00A0${months[m1 - 1]}` : `${d1}–${d2}\u00A0${months[m1 - 1]}`;
  return `${d1}\u00A0${months[m1 - 1]} – ${d2}\u00A0${months[m2 - 1]}`;
}

/** 60 → "60%", 1 250 → "1 250%" (whole percent; no Intl, whose kk-KZ data differs between Node and browsers). */
function pct(n: number): string {
  return `${groupDigits(String(Math.round(n)))}%`;
}

export interface InsightView {
  insight: EsepInsight;
  /** The big figure. */
  figure: string;
  /** The sentence under it. */
  sentence: string;
  /** The link's words; for an insight with no page to check it on (renewals), where its figure comes from. */
  link: string;
}

/** The figure, the sentence and the link words of each insight, in one language. Pure, for the cards and the copy. */
export function insightViews(insights: EsepInsight[], lang: Lang): InsightView[] {
  const t = makeT(esepReport, lang);
  const forms = {
    one: t("insights.payments.one"),
    few: t("insights.payments.few"),
    many: t("insights.payments.many"),
    other: t("insights.payments.other"),
  };
  return insights.map((insight) => {
    switch (insight.kind) {
      case "topPlan":
        return {
          insight,
          figure: esepKzt(insight.incomeKzt, lang),
          sentence: t("insights.topPlan", { plan: insight.plan, payments: insight.payments, total: insight.total, noun: plural(lang, insight.total, forms) }),
          link: t("insights.check"),
        };
      case "renewals":
        return {
          insight,
          figure: pct(insight.pct),
          sentence: t("insights.renewals", { renewals: insight.renewals, payments: insight.payments, noun: plural(lang, insight.payments, forms) }),
          link: t("insights.renewalsSource"),
        };
      case "bestWeek":
        return {
          insight,
          figure: esepKzt(insight.incomeKzt, lang),
          sentence: t("insights.bestWeek", { range: esepDayRange(insight.from, insight.to, lang) }),
          link: t("insights.check"),
        };
      case "limit":
        return {
          insight,
          figure: pct(insight.pct),
          sentence: t("insights.limit", { income: esepKzt(insight.incomeKzt, lang), limit: esepKzt(insight.limitKzt, lang) }),
          link: t("insights.limitLink"),
        };
    }
  });
}

export function EsepInsights({ payload, className }: { payload: InsightPayload; className?: string }) {
  const t = useT(esepReport);
  const lang = t.lang;
  const views = useMemo(() => insightViews(esepInsights(payload), lang), [payload, lang]);
  const titleId = useId();
  if (views.length === 0) return null;

  return (
    <section aria-labelledby={titleId} data-slot="esep-insights" className={cn("grid gap-4", className)}>
      <div className="grid gap-1">
        <h3 id={titleId} className="text-h3">
          {t("insights.title")}
        </h3>
        <p className="text-small">{t("insights.lead")}</p>
      </div>
      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {views.map((v) => (
          <InsightCard key={v.insight.kind} view={v} />
        ))}
      </ul>
    </section>
  );
}

function InsightCard({ view }: { view: InsightView }) {
  const { insight, figure, sentence, link } = view;
  const toLedger = insight.kind !== "limit";
  const sentenceId = useId();
  return (
    <li data-insight={insight.kind} className="surface flex min-w-0 flex-col gap-2 p-5 sm:last:odd:col-span-2">
      <p className="text-h2 tabular-nums">{figure}</p>
      <p id={sentenceId} className="text-body text-ink [overflow-wrap:anywhere]">
        {sentence}
      </p>
      {insight.href === null ? (
        <p className="mt-auto text-small text-pretty text-ink-3">{link}</p>
      ) : (
        <Link
          href={insight.href}
          transitionTypes={toLedger ? NAV_TAB : NAV_FORWARD}
          aria-describedby={sentenceId}
          className="mt-auto -mb-2 inline-flex min-h-11 w-fit items-center gap-1.5 rounded-chip text-small text-ink-2 underline decoration-stroke-strong underline-offset-4 transition-colors duration-(--dur-ui) ease-q hover:text-ink hover:decoration-ink"
        >
          {link}
          <ArrowRight aria-hidden className="size-3.5" />
        </Link>
      )}
    </li>
  );
}

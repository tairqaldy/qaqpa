"use client";

// The creator's view (.loop/web/miniapp-spec.md §1.2 `creator`): the month, the income in gold (money that has
// landed for the viewer, D3) with tenge under it, counted up once per session, four tiles, the recent payments
// and the plans with their join links (Share opens Telegram's share sheet, Copy copies). MainButton "Open
// dashboard" is wired by the app. No Telegram ids, tokens, addresses, memos or txids: the API sends none.
// Pure: props in, UI out.

import { useEffect, useRef } from "react";
import { AlertCircle, Copy, Share2, Users } from "lucide-react";
import { CountUp } from "@/components/primitives/count-up";
import { useCoinUnit } from "@/components/primitives/network";
import { Money, Tenge } from "@/components/primitives/money";
import { Button } from "@/components/ui/button";
import { formatKzt, formatZec, groupDigits, periodLabel } from "@/lib/format";
import { clockDateTime } from "@/lib/flow/time";
import { useT } from "@/lib/i18n";
import { tg } from "@/lib/i18n/tg";
import type { TgCreatorDTO } from "@/lib/tg/types";
import { monthTitle, roundZec } from "@/lib/tg/view";
import { cn } from "@/lib/utils";
import { chunk, PagedRows } from "../parts/paged-rows";
import { ScreenHead } from "../parts/screen-head";

const RECENT_PAGE = 5;

export interface CreatorScreenProps {
  view: TgCreatorDTO;
  now: number;
  /** Count the income up (first view this session); otherwise it shows the final number at once. */
  countUp: boolean;
  onShare: (plan: TgCreatorDTO["plans"][number]) => void;
  onCopy: (url: string) => void;
  /** Come from the checklist's "Share your link": scroll to the link and focus its Copy button. */
  focusLink?: boolean;
}

function Tile({ value, label }: { value: React.ReactNode; label: string }) {
  return (
    <div className="surface grid min-w-0 content-start gap-1 rounded-card p-4">
      <span className="truncate text-h2 text-ink tabular-nums">{value}</span>
      <span className="text-small text-ink-2">{label}</span>
    </div>
  );
}

function decimalsOf(zec: string): number {
  const frac = zec.split(".")[1] ?? "";
  return Math.min(8, Math.max(2, frac.replace(/0+$/, "").length));
}

export function CreatorScreen({ view, now, countUp, onShare, onCopy, focusLink = false }: CreatorScreenProps) {
  const t = useT(tg);
  const linkRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!focusLink || !linkRef.current) return;
    linkRef.current.scrollIntoView({ block: "center", behavior: "smooth" });
    linkRef.current.focus({ preventScroll: true });
  }, [focusLink]);
  const firstLink = view.plans.find((p) => p.joinUrl)?.slug;
  const unit = useCoinUnit();
  const revenue = Number(view.revenue.zec);
  const dec = decimalsOf(view.revenue.zec);
  const fmt = (n: number) => formatZec(n.toFixed(dec), { minDecimals: dec });

  return (
    <div className="grid min-w-0 gap-6">
      <ScreenHead eyebrow={t("creator.eyebrow")} title={monthTitle(view.month, t.lang)} />

      <section aria-labelledby="tg-income" className="glass-hero relative grid gap-2 overflow-hidden p-5">
        <h2 id="tg-income" className="text-label tracking-[0.02em] text-ink-2">
          {t("creator.income")}
        </h2>
        <p className="flex min-w-0 items-baseline gap-2 text-gold-ink">
          <span className="text-[2.5rem] leading-none font-semibold tracking-[-0.04em] tabular-nums">
            {countUp && Number.isFinite(revenue) ? <CountUp value={revenue} from={0} duration={700} delay={120} format={fmt} /> : formatZec(view.revenue.zec, { minDecimals: dec })}
          </span>
          <span className="text-body font-medium">{unit}</span>
        </p>
        <Tenge kzt={view.revenue.kzt} approx className="text-body text-ink-2" />
      </section>

      <div className="grid grid-cols-2 gap-3">
        <Tile value={view.activeMembers} label={t("creator.members")} />
        <Tile value={view.newMembers} label={t("creator.new")} />
        <Tile value={view.renewals} label={t("creator.renewals")} />
        <Tile value={<Money zec={view.dealFees.zec} size="inherit" className="[&>span]:text-small" />} label={t("creator.fees")} />
      </div>

      <section aria-labelledby="tg-recent" className="grid gap-2">
        <h2 id="tg-recent" className="px-1 text-label tracking-[0.02em] text-ink-2">
          {t("creator.recent")}
        </h2>
        {(() => {
          const rows = view.recent.map((r, i) => (
            <li key={`${r.at}:${i}`} className="grid gap-1.5 px-4 py-3">
              <div className="flex min-w-0 items-start justify-between gap-3">
                <div className="grid min-w-0 gap-0.5">
                  <span className="truncate text-body text-ink">
                    {r.passNumber !== null ? t("creator.pass", { n: r.passNumber }) : t("creator.esepReport")}
                    {r.plan && <span className="text-ink-2"> · {r.plan}</span>}
                  </span>
                  <span className="text-small text-ink-2">
                    <time dateTime={r.at} className="tabular-nums">
                      {clockDateTime(r.at, t.lang, now)}
                    </time>
                    {" · "}
                    <span className={cn(r.confirmations >= 1 ? "text-ink-2" : "text-ink")}>{t(r.confirmations >= 1 ? "creator.confirmed" : "creator.seen")}</span>
                  </span>
                </div>
                {/* 4 decimals so the column scans; the exact amount is in the title. Tenge is what a KZ creator reads. */}
                <span className="grid shrink-0 justify-items-end gap-0.5 text-right" title={r.zec}>
                  <Money zec={roundZec(r.zec)} size="sm" minDecimals={4} className="text-ink" />
                  <Tenge kzt={r.kzt} approx className="text-small text-ink-2" />
                </span>
              </div>
              {r.transparentFunded === true && (
                <p className="flex items-start gap-1.5 text-small text-ink">
                  <AlertCircle aria-hidden className="mt-[0.2em] size-3.5 shrink-0" />
                  <span className="min-w-0">{t("creator.transparent")}</span>
                </p>
              )}
            </li>
          ));
          // Up to ten payments: past five they become pages you swipe, with dots under the card.
          if (rows.length > RECENT_PAGE) return <PagedRows pages={chunk(rows, RECENT_PAGE)} pageLabel={(n, of) => t("home.page", { n, of })} />;
          return (
            <ul className="surface grid divide-y divide-stroke overflow-hidden rounded-card">
              {rows.length === 0 ? <li className="px-4 py-4 text-small text-ink-2">{t("creator.recentEmpty")}</li> : rows}
            </ul>
          );
        })()}
      </section>

      <section aria-labelledby="tg-plans" className="grid gap-2">
        <h2 id="tg-plans" className="px-1 text-label tracking-[0.02em] text-ink-2">
          {t("creator.plans")}
        </h2>
        <ul className="grid gap-3">
          {view.plans.map((p) => {
            const price = formatKzt(p.price.kzt, { lang: t.lang });
            return (
              <li key={p.slug} className="surface grid gap-3 rounded-card p-4">
                <div className="flex min-w-0 items-start justify-between gap-3">
                  <div className="grid min-w-0 gap-0.5">
                    <span className="truncate text-body font-medium text-ink">{p.title}</span>
                    <span className="text-small text-ink-2">
                      {p.periodDays === null ? t("creator.once", { price }) : t("creator.perPeriod", { price, period: periodLabel(1, p.periodDays, t.lang) })}
                    </span>
                  </div>
                  <span className="inline-flex shrink-0 items-center gap-1.5 text-small text-ink-2 tabular-nums">
                    <Users aria-hidden className="size-3.5" />
                    {t(p.members === 1 ? "creator.perPlanOne" : "creator.perPlan", { n: groupDigits(String(p.members)) })}
                  </span>
                </div>
                {p.joinUrl ? (
                  <div className="grid gap-2">
                    <span className="truncate rounded-control border border-stroke px-3 py-2 font-mono text-mono text-ink-2">{p.joinUrl.replace(/^https:\/\//, "")}</span>
                    {/* Two equal 48 px buttons with tight padding. Where "Поделиться" and "Копировать" would not fit side by side
                        (320 px), they stack. */}
                    <div className="grid grid-cols-[repeat(auto-fit,minmax(8.75rem,1fr))] gap-2">
                      <Button variant="secondary" size="lg" className="min-w-0 px-3" onClick={() => onShare(p)}>
                        <Share2 aria-hidden />
                        <span className="truncate">{t("creator.share")}</span>
                      </Button>
                      <Button ref={p.slug === firstLink ? linkRef : undefined} variant="ghost" size="lg" className="min-w-0 border border-stroke px-3" onClick={() => onCopy(p.joinUrl!)}>
                        <Copy aria-hidden />
                        <span className="truncate">{t("creator.copy")}</span>
                      </Button>
                    </div>
                  </div>
                ) : (
                  <p className="flex items-start gap-1.5 text-small text-ink">
                    <AlertCircle aria-hidden className="mt-[0.2em] size-3.5 shrink-0" />
                    <span className="min-w-0">{t("creator.noJoin")}</span>
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      <p className="px-1 text-center text-small text-ink-2">{t("creator.dashboardNote")}</p>
    </div>
  );
}

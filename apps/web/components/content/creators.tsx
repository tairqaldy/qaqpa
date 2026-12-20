"use client";

import { useId, useState } from "react";
import Link from "next/link";
import { ArrowRight, ArrowUpRight, Compass, FileText, Handshake, Info, KeyRound, RefreshCw } from "lucide-react";
import { NAV_FORWARD } from "@/components/flow/page-transition";
import { Tenge } from "@/components/primitives/money";
import { useCoinUnit } from "@/components/primitives/network";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { groupDigits } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { content } from "@/lib/i18n/content";
import { ContentHeader, ContentPage, ContentSection, KeepReading, OutLink } from "./blocks";
import { DOCS } from "./links";

const GET = [
  { key: "passes", icon: KeyRound },
  { key: "renewals", icon: RefreshCw },
  { key: "esep", icon: FileText },
  { key: "kepil", icon: Handshake },
] as const;
const START = ["open", "add", "price", "share"] as const;
const PRICING = ["passes", "kepil", "esep", "caps"] as const;

/**
 * "Creator sign-in" after "Look around with sample data" in the same tab: drop the tab's sample flag, so the dashboard
 * asks for the token instead of opening the sample again. The key and event are components/dashboard/use-admin.ts's
 * SAMPLE_KEY and SAMPLE_EVENT, written out so /creators doesn't load the dashboard's fixtures.
 */
function leaveSample() {
  try {
    window.sessionStorage.removeItem("qaqpa:sample");
  } catch {}
  window.dispatchEvent(new Event("qaqpa:sample"));
}

/** /creators: what a channel owner gets, how to start in the bot, pricing from the code, a dashboard preview. */
export function Creators() {
  const t = useT(content);
  // Kepil's minimum fee and caps in the network's coin: TAZ on testnet, ZEC on mainnet.
  const unit = useCoinUnit();
  return (
    <ContentPage>
      <ContentHeader label={t("creators.label")} title={t("creators.title")} lead={t("creators.lead")}>
        {/* The demo bot already has its creator (setup.ts, mayCreate), so the honest first step is your own server. */}
        <p className="flex items-start gap-2.5 text-body prose-width">
          <Info className="mt-[3px] size-4 shrink-0" aria-hidden />
          <span>{t("creators.demo")}</span>
        </p>
        <div className="flex flex-wrap gap-2 pt-2">
          <Button asChild size="xl">
            <a href={DOCS.deploy} target="_blank" rel="noopener noreferrer">
              {t("creators.start.deploy")} <ArrowUpRight aria-hidden />
            </a>
          </Button>
          <Button asChild size="xl" variant="secondary">
            <Link href="/start">
              {t("creators.tryIt")} <ArrowRight aria-hidden />
            </Link>
          </Button>
        </div>
      </ContentHeader>

      <ContentSection id="get" title={t("creators.get.title")}>
        <ul className="grid gap-3 sm:grid-cols-2">
          {GET.map(({ key, icon: Icon }) => (
            <li key={key} className="surface grid content-start gap-3 p-5 sm:p-6">
              <span className="grid size-10 place-items-center rounded-control border border-stroke-strong bg-glass">
                <Icon className="size-5" aria-hidden />
              </span>
              <h3 className="text-h3">{t(`creators.get.${key}.title`)}</h3>
              <p className="text-body text-ink-2">{t(`creators.get.${key}.body`)}</p>
            </li>
          ))}
        </ul>
      </ContentSection>

      <ContentSection id="start" title={t("creators.start.title")} lead={t("creators.start.lead")}>
        <ol className="grid gap-3 md:grid-cols-4">
          {START.map((k, i) => (
            <li key={k} className="surface grid content-start gap-3 p-5">
              <span
                aria-hidden
                className="grid size-7 place-items-center rounded-full border border-stroke-strong text-small font-medium text-ink tabular-nums"
              >
                {i + 1}
              </span>
              <h3 className="text-h3">{t(`creators.start.steps.${k}.title`)}</h3>
              <p className="text-body text-ink-2">{t(`creators.start.steps.${k}.body`)}</p>
            </li>
          ))}
        </ol>
        <p className="text-small prose-width">
          {t("creators.start.one")} <OutLink href={DOCS.deploy}>{t("creators.start.deploy")}</OutLink>
        </p>
      </ContentSection>

      <ContentSection id="pricing" title={t("creators.pricing.title")} lead={t("creators.pricing.lead")}>
        <dl className="surface grid">
          {PRICING.map((k) => (
            <div key={k} className="grid gap-1 border-b border-stroke px-5 py-5 last:border-b-0 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)_minmax(0,1.8fr)] sm:items-baseline sm:gap-6 sm:px-6">
              <dt className="text-body text-ink-2">{t(`creators.pricing.rows.${k}.what`)}</dt>
              <dd className="text-h3">{t(`creators.pricing.rows.${k}.value`, { unit })}</dd>
              <dd className="text-small">{t(`creators.pricing.rows.${k}.note`, { unit })}</dd>
            </div>
          ))}
        </dl>
      </ContentSection>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)] lg:items-start">
        <EarningsCalc />
        <DashboardPreview />
      </div>

      <KeepReading keys={["how", "privacy", "terms"]} />
    </ContentPage>
  );
}

/** Members × monthly price, in tenge (research R42). Not gold: nothing here is confirmed money. */
function EarningsCalc() {
  const t = useT(content);
  const id = useId();
  const [members, setMembers] = useState(100);
  const [price, setPrice] = useState(2000);
  const total = members * price;
  return (
    <section aria-labelledby={`${id}-title`} className="surface grid grid-cols-1 content-start gap-6 p-5 sm:p-6">
      <h2 id={`${id}-title`} className="text-h2">
        {t("creators.calc.title")}
      </h2>
      <Range id={`${id}-members`} label={t("creators.calc.members")} value={members} min={10} max={2000} step={10} onChange={setMembers} display={String(members)} />
      <Range
        id={`${id}-price`}
        label={t("creators.calc.price")}
        value={price}
        min={500}
        max={20000}
        step={500}
        onChange={setPrice}
        display={<Tenge kzt={price} />}
        // groupDigits, not Intl: Node and the browser group kk-KZ digits differently, which broke hydration.
        valueText={t("creators.calc.valueText", { n: groupDigits(String(price)) })}
      />
      <div className="grid gap-1 border-t border-stroke pt-5">
        <p className="text-label">{t("creators.calc.total")}</p>
        <Tenge kzt={total} className="text-amount-xl" />
      </div>
      <p className="text-small">{t("creators.calc.note")}</p>
    </section>
  );
}

function Range({
  id,
  label,
  value,
  min,
  max,
  step,
  onChange,
  display,
  valueText,
}: {
  id: string;
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (n: number) => void;
  display: React.ReactNode;
  /** What a screen reader says for the value, e.g. "2 000 ₸" instead of "2000". */
  valueText?: string;
}) {
  return (
    <div className="grid gap-2">
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={id} className="text-body text-ink-2">
          {label}
        </label>
        <span className="text-amount">{display}</span>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-valuetext={valueText}
        onChange={(e) => onChange(Number(e.target.value))}
        className="h-11 w-full cursor-pointer accent-ink"
      />
    </div>
  );
}

/** A static picture of the dashboard with sample numbers, labelled as such. */
const BARS = [38, 52, 61, 70, 96, 124]; // thousands of tenge, Jul to Dec
const RECENT = [
  { n: 1062, kzt: 2000, day: 19 },
  { n: 1061, kzt: 2000, day: 19 },
  { n: 1048, kzt: 4000, day: 18 },
  { n: 1059, kzt: 2000, day: 18 },
];

function DashboardPreview() {
  const t = useT(content);
  // Month letters and dates come from the dictionary, not Intl: Node and the browser ship different ICU data
  // for kk-KZ, and a mismatch breaks hydration.
  const letters = Array.from(t("creators.preview.monthLetters"));
  const max = Math.max(...BARS);
  return (
    <section aria-labelledby="preview-title" className="glass grid grid-cols-1 content-start gap-5 p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="grid gap-1">
          <h2 id="preview-title" className="text-h2">
            {t("creators.preview.title")}
          </h2>
          <p className="text-small">{t("creators.preview.lead")}</p>
        </div>
        <Badge variant="neutral">{t("shared.sampleData")}</Badge>
      </div>

      <div className="surface grid gap-4 p-4 sm:p-5">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="grid gap-1">
            <p className="text-label">{t("creators.preview.income")}</p>
            <Tenge kzt={124000} className="text-h1" />
          </div>
          <figure className="grid gap-1.5" aria-label={t("creators.preview.months")}>
            <div className="flex h-16 items-end gap-1.5" aria-hidden>
              {BARS.map((v, i) => (
                <span key={i} className={i === BARS.length - 1 ? "w-4 rounded-[4px] bg-ink" : "w-4 rounded-[4px] bg-stroke-strong"} style={{ height: `${(v / max) * 100}%` }} />
              ))}
            </div>
            <figcaption className="flex gap-1.5 text-label" aria-hidden>
              {BARS.map((_, i) => (
                <span key={i} className="w-4 text-center">
                  {letters[i] ?? ""}
                </span>
              ))}
            </figcaption>
          </figure>
        </div>
        <dl className="grid grid-cols-3 gap-3 border-t border-stroke pt-4">
          {([["members", 62], ["renewals", 41], ["newPasses", 21]] as const).map(([k, v]) => (
            <div key={k} className="grid gap-0.5">
              <dt className="text-label">{t(`creators.preview.${k}`)}</dt>
              <dd className="text-amount">{v}</dd>
            </div>
          ))}
        </dl>
      </div>

      <div className="grid gap-2">
        <p className="text-label">{t("creators.preview.recent")}</p>
        <ul className="surface grid">
          {RECENT.map((r) => (
            <li key={r.n} className="flex items-center justify-between gap-3 border-b border-stroke px-4 py-3 last:border-b-0">
              <span className="text-body">{t("creators.preview.pass", { n: r.n })}</span>
              <span className="flex items-baseline gap-3">
                <span className="text-small">{t("creators.preview.day", { d: r.day })}</span>
                <Tenge kzt={r.kzt} className="text-amount" />
              </span>
            </li>
          ))}
        </ul>
      </div>

      {/* Sign-in needs this server's admin token; the sample opens the same dashboard on fixtures in the browser
          (?sample=1: no token, no /api/admin request), so a reader without the token can look around. */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <Button asChild variant="secondary" className="w-fit">
          <Link href="/dashboard" transitionTypes={NAV_FORWARD} onClick={leaveSample}>
            {t("creators.signIn")} <ArrowRight aria-hidden />
          </Link>
        </Button>
        <Button asChild variant="secondary" className="w-fit">
          <Link href="/dashboard?sample=1" transitionTypes={NAV_FORWARD}>
            <Compass aria-hidden /> {t("creators.sample")}
          </Link>
        </Button>
        <span className="text-small">{t("creators.signInNote")}</span>
      </div>
    </section>
  );
}

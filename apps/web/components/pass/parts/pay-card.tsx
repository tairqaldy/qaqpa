"use client";

// The pass page's "Waiting for payment" card (flow spec §3.4, `card: "pay"`; job P2). Pure: props in, UI out.
// A solid hero panel (radius 28, padding 24 / 32) around the PayPanel:
//   period control (only when the plan has more than one period and isn't lifetime) · "Send exactly"
//   {quote.zec} {unit} · "2 000 ₸ · 30 days · Price held · 29:41" · "Pay {amount} {unit}" · …
// Picking a period calls `onPeriods(n)`; the data shell posts the quote and sets `quoting` until it lands. The
// control shows the pick at once, the amount shows a spinner while `quoting`, and the digits that change roll
// when the new quote arrives. If the request fails (`quoting` ends with the old quote), the control goes back and
// `quoteError` puts one line under it saying why (QuoteError: wait a minute, the connection, or the generic line).
// RateHold calls `onQuoteExpire` once at 0:00; the shell re-quotes and the footer says "New price…" for 3 s.
// The pass page owns the motion around it: `rise` on load, the `pay-card` morph from /start and /join, and
// the fold into the status card (the amount carries `layoutId`, default "pass-amount").

import { useState } from "react";
import type { PassDTO } from "@/lib/dto";
import { durationLabel, formatZec, periodLabel, periodOptions } from "@/lib/format";
import { useLang, useT } from "@/lib/i18n";
import { passPay } from "@/lib/i18n/flow/pass-pay";
import { cn } from "@/lib/utils";
import { useCoinUnit } from "@/components/primitives/network";
import { PayPanel, PriceFooter } from "@/components/primitives/pay-panel";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { QuoteError, type QuoteFailure } from "./notices";

export interface PayCardProps {
  pass: PassDTO;
  /** A period was picked: post `quote {periods}`. Without it the control is hidden. */
  onPeriods?: (periods: number) => void;
  /** A quote request is on its way. */
  quoting?: boolean;
  /** The price hold reached 0:00 (called once per quote). */
  onQuoteExpire: () => void;
  /** The last quote failed (not a paused plan): one line under the period control (above the amount without one). */
  quoteError?: QuoteFailure | null;
  /** Controlled clock in ms (previews); the live page leaves it out. */
  now?: number;
  layoutId?: string;
  className?: string;
}

/** "30 days", "3 × 30 days", "lifetime" (§3.4 footer). */
function usePeriodWords(pass: PassDTO): string {
  const t = useT(passPay);
  const { lang } = useLang();
  const days = pass.plan.periodDays;
  if (pass.lifetime || days === null) return t("pay.lifetime");
  const one = durationLabel(days, lang);
  return pass.quote.periods > 1 ? t("pay.times", { n: pass.quote.periods, period: one }) : one;
}

export function PayCard({ pass, onPeriods, quoting = false, onQuoteExpire, quoteError = null, now, layoutId = "pass-amount", className }: PayCardProps) {
  const t = useT(passPay);
  const { lang } = useLang();
  const unit = useCoinUnit();
  const { plan, quote } = pass;
  const words = usePeriodWords(pass);

  const options = periodOptions(plan.maxPeriods);
  const showPeriods = Boolean(onPeriods) && !pass.lifetime && plan.periodDays !== null && options.length > 1;

  // The pick shows at once; it follows the server's quote whenever that changes or a request ends.
  const [choice, setChoice] = useState(quote.periods);
  const [synced, setSynced] = useState({ periods: quote.periods, quoting });
  if (synced.periods !== quote.periods || synced.quoting !== quoting) {
    setSynced({ periods: quote.periods, quoting });
    if (!quoting) setChoice(quote.periods);
  }

  const pick = (v: string) => {
    const n = Number(v);
    if (!v || !Number.isFinite(n) || n === choice) return;
    setChoice(n);
    onPeriods?.(n);
  };

  const control = showPeriods ? (
    <ToggleGroup
      type="single"
      value={String(choice)}
      onValueChange={pick}
      aria-label={t("pay.period")}
      className="w-full"
      data-slot="period-control"
    >
      {options.map((n) => (
        <ToggleGroupItem
          key={n}
          value={String(n)}
          className="relative h-10 min-w-0 flex-auto px-2 tabular-nums before:absolute before:-inset-y-0.5 before:inset-x-0 before:content-[''] md:px-1.5 md:text-small"
        >
          {periodLabel(n, plan.periodDays, lang)}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  ) : null;
  const top =
    control || quoteError ? (
      <>
        {control}
        {quoteError && <QuoteError key={quoteError.n} error={quoteError.kind} className={control ? "mt-3" : undefined} />}
      </>
    ) : undefined;

  return (
    <div data-slot="pay-card" className={cn("surface rounded-hero p-6 md:p-8", className)}>
      <PayPanel
        title={t("pay.title")}
        label={t("pay.label")}
        zec={quote.zec}
        kzt={quote.kzt}
        footer={<PriceFooter words={words} expiresAt={quote.expiresAt} onExpire={onQuoteExpire} now={now} />}
        uri={quote.uri}
        address={pass.address}
        addressNote={t("pay.addressNote")}
        layoutId={layoutId}
        top={top}
        busy={quoting}
        buttonLabel={t("pay.button", { amount: formatZec(quote.zec), unit })}
      />
    </div>
  );
}

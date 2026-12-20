"use client";

// The lower half of the Kepil deal page (flow spec §4.3 order, §4.12, §4.13; job D2). Pure: props in, UI out.
//   "Terms" (text-h3)
//   12
//   terms card     solid, radius 20. A `dl`: What · Kind · Asset (when the deal has one) · Deliver by ·
//                  How it's accepted. Labels text-small, values text-body text-1. Below 480 px the label sits over
//                  its value (a long "What" keeps the full width); from 480 px, a label column and a value column.
//   16
//   amounts card   solid, radius 20. Price (with "≈ 15 804 ₸" under it, information only, hidden when the rate is
//                  missing) · Kepil fee, with "1%, minimum 0.0001 TAZ" under the label · a hairline · Seller gets.
//                  Amounts are exact (they add up: price − fee = seller gets), tabular, in the network unit
//                  (useCoinUnit: TAZ on testnet, never ZEC there). Never gold: nothing here is money landed.
//   16
//   my address     AddressField, read-only, the full address in groups of 4, copy 44×44. "Your payout address"
//                  (seller) / "Your refund address" (buyer). Left out while myAddress is null.
//   24
//   WhoSees pill   kind "deal": chain, Telegram, Kepil, AI, the sides paragraph and "Links are keys".
//   24
//   custodial note Lock 14 + text-small text-2: Kepil is custodial, the operator's wallet holds the money; on
//                  testnet "Testnet only." follows.
// One exported component; the page puts the help block after it (§4.3).

import { useId, useState, type ReactNode } from "react";
import { Lock } from "lucide-react";
import { AddressField } from "@/components/primitives/address-field";
import { Money, Tenge } from "@/components/primitives/money";
import { useCoinUnit } from "@/components/primitives/network";
import { WhoSees } from "@/components/primitives/who-sees";
import type { DealDTO } from "@/lib/dto";
import { clockDateTime } from "@/lib/flow/time";
import { groupDigits } from "@/lib/format";
import { plural, useT } from "@/lib/i18n";
import { dealInfo } from "@/lib/i18n/flow/deal-info";
import { cn } from "@/lib/utils";

/** The fee floor (packages/core config ESCROW_MIN_FEE_ZAT = 10 000 zatoshi), in coin units with a dot decimal. */
const FEE_FLOOR = "0.0001";

export interface DealTermsProps {
  deal: Pick<DealDTO, "role" | "terms" | "asset" | "price" | "fee" | "sellerGets" | "myAddress" | "testnet">;
  /** A frozen clock (ms) for fixtures: it decides whether a date prints its year. Left out, the time of mount. */
  now?: number;
  /** The section heading's element; the deal page uses h2 (the head is the h1). Shown as text-h3 either way. */
  headingAs?: "h2" | "h3";
  /** Open the "Who sees this deal" tray on mount (preview routes). */
  whoSeesOpen?: boolean;
  className?: string;
}

export function DealTerms({ deal, now, headingAs: Heading = "h2", whoSeesOpen = false, className }: DealTermsProps) {
  const t = useT(dealInfo);
  const unit = useCoinUnit();
  const id = useId();
  const [mountNow] = useState(() => Date.now());
  const clock = now ?? mountNow;
  const { terms } = deal;
  const SubHeading = Heading === "h2" ? "h3" : "h4";

  const assetText = assetLine(deal, (n) =>
    plural(t.lang, n, {
      one: t("terms.members.one", { n: groupDigits(String(n)) }),
      few: t("terms.members.few", { n: groupDigits(String(n)) }),
      many: t("terms.members.many", { n: groupDigits(String(n)) }),
      other: t("terms.members.other", { n: groupDigits(String(n)) }),
    }),
  );

  const rows: { key: string; label: string; value: ReactNode }[] = [
    // The deal's own words, in the deal's own language (terms.lang), which may differ from the page's.
    { key: "what", label: t("terms.what"), value: <span lang={terms.lang}>{terms.what}</span> },
    { key: "kind", label: t("terms.kind"), value: t(`terms.kinds.${terms.kind}`) },
    ...(assetText ? [{ key: "asset", label: t("terms.asset"), value: assetText }] : []),
    {
      key: "deliverBy",
      label: t("terms.deliverBy"),
      value: (
        <time dateTime={terms.deliverBy} className="whitespace-nowrap tabular-nums">
          {clockDateTime(terms.deliverBy, t.lang, clock)}
        </time>
      ),
    },
    { key: "acceptance", label: t("terms.acceptance"), value: t(`terms.accept.${terms.acceptance}`) },
  ];

  const addressLabel = t(deal.role === "seller" ? "address.seller" : "address.buyer");
  const addressNote = t(deal.role === "seller" ? "address.sellerNote" : "address.buyerNote");
  const custodial = deal.testnet ? `${t("custodial.body")} ${t("custodial.testnet")}` : t("custodial.body");

  return (
    <section aria-labelledby={`${id}-terms`} data-slot="deal-terms" className={cn("grid min-w-0", className)}>
      <Heading id={`${id}-terms`} className="text-h3">
        {t("terms.title")}
      </Heading>

      {/* Terms card */}
      <div data-slot="deal-terms-card" className="surface mt-3 min-w-0 px-5 py-1 sm:px-6">
        <dl className="grid min-w-0">
          {rows.map((r, i) => (
            <div
              key={r.key}
              data-term={r.key}
              className={cn(
                "grid min-w-0 gap-0.5 py-3 min-[480px]:grid-cols-[minmax(0,9.5rem)_minmax(0,1fr)] min-[480px]:items-baseline min-[480px]:gap-x-4",
                i > 0 && "border-t border-stroke",
              )}
            >
              <dt className="text-small">{r.label}</dt>
              <dd className="min-w-0 text-body [overflow-wrap:anywhere] text-ink">{r.value}</dd>
            </div>
          ))}
        </dl>
      </div>

      {/* Amounts card */}
      <section aria-labelledby={`${id}-amounts`} data-slot="deal-amounts" className="surface mt-4 min-w-0 px-5 py-1 sm:px-6">
        <SubHeading id={`${id}-amounts`} className="sr-only">
          {t("amounts.title")}
        </SubHeading>
        <dl className="grid min-w-0">
          <AmountRow k="price" label={t("amounts.price")}>
            <Money zec={deal.price.zec} />
            <Tenge kzt={deal.price.kztInfo} approx className="text-small" />
          </AmountRow>
          <AmountRow k="fee" label={t("amounts.fee")} note={t("amounts.feeNote", { floor: FEE_FLOOR, unit })} rule>
            <Money zec={deal.fee.zec} />
          </AmountRow>
          <AmountRow k="sellerGets" label={t("amounts.sellerGets")} strong rule>
            <Money zec={deal.sellerGets.zec} />
          </AmountRow>
        </dl>
      </section>

      {/* My address (hidden while the side has not given one) */}
      {deal.myAddress && <AddressField label={addressLabel} value={deal.myAddress} note={addressNote} className="mt-4" />}

      <div className="mt-6">
        {/* 44 px tall on a phone (touch target); the pill's own 36 px from 768 up */}
        <WhoSees kind="deal" defaultOpen={whoSeesOpen} className="min-h-11 md:min-h-0" />
      </div>

      <p data-slot="custodial-note" className="mt-6 grid grid-cols-[0.875rem_minmax(0,1fr)] items-baseline gap-2 text-small">
        <Lock aria-hidden className="size-3.5 translate-y-[2px] self-start pt-px" />
        <span>{custodial}</span>
      </p>
    </section>
  );
}

/** One amounts row: label (and its note) left, the amount right-aligned with the tenge line under it. */
function AmountRow({
  k,
  label,
  note,
  strong = false,
  rule = false,
  children,
}: {
  k: string;
  label: string;
  note?: string;
  strong?: boolean;
  rule?: boolean;
  children: ReactNode;
}) {
  return (
    <div data-amount={k} className={cn("flex min-w-0 items-baseline justify-between gap-4 py-3", rule && "border-t border-stroke")}>
      <dt className="grid min-w-0 gap-0.5">
        <span className={cn(strong ? "text-body font-medium text-ink" : "text-small")}>{label}</span>
        {note && <span className="text-small">{note}</span>}
      </dt>
      <dd className="grid shrink-0 justify-items-end gap-0.5 text-right">{children}</dd>
    </div>
  );
}

/**
 * "@demo_channel · Demo Channel · 1 240 members" from terms.assetRef and the pre-check snapshot. Parts that
 * repeat (a title equal to the handle) are left out; null when the deal has no asset (a service).
 */
function assetLine(deal: Pick<DealDTO, "terms" | "asset">, members: (n: number) => string): string | null {
  const parts: string[] = [];
  const add = (s: string | null | undefined) => {
    const v = s?.trim();
    if (v && !parts.some((p) => p.toLowerCase() === v.toLowerCase())) parts.push(v);
  };
  add(deal.terms.assetRef ?? deal.asset?.ref);
  add(deal.asset?.title);
  if (deal.asset && typeof deal.asset.members === "number" && deal.asset.members >= 0) add(members(deal.asset.members));
  return parts.length ? parts.join("\u00A0· ") : null;
}

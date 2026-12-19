"use client";

// The buyer's state card while a Kepil deal waits for money (flow spec §4.5, D15; job D4). Pure: props in, UI out.
// `view` comes from deriveDeal() (lib/flow/deal-view.ts); the card follows `view.card`:
//
//   pay      a solid hero card (radius 28) around the PayPanel of §1.4: "Pay into Kepil", the amount still to pay
//            (view.payZec, the `amount` of payTo.uri, so it equals the price before anything arrives), the tenge
//            line "≈ …" (information only, hidden when empty), then "Pay by {time} ({relative})", which turns to
//            attention (Clock 14, text-1) under 10 minutes. The two share a line joined by " · " while they fit;
//            when "Pay by …" wraps to its own line the dot goes with the break (TengeAndPayBy), so no line ends or
//            starts with a stray "·". The button "Pay {amount} {unit}" opens payTo.uri; the
//            address is payTo.address, "Made only for this deal. No memo needed." (deposits are matched by address).
//            Under the panel: "Or press “Pay right here” in the bot." No period control, no RateHold: deals are
//            priced in ZEC. The amount carries `layoutId` ("deal-amount") for the fold.
//   partial  the same panel (radius 20): "Still to pay", "Pay the rest · {amount} {unit}" → payTo.uri (it already
//            asks for the rest), the PartialBar "Paid {paid} of {price} {unit}" (paid = price − payZec, exact), and
//            the pay-by note with the refund rule.
//   seen     "Your payment is on its way": Kepil holds it from 1 confirmation (service) or 3 (channel and username
//            sales). No ConfirmRing: the DTO carries no confirmation count before Held (X2). The row under the body
//            shows the amount sent (the price: payTo is null once all of it is on the network) and "seen {t}".
//            `enter`: the card replaces the pay card on this page view (the fold, §3.6), so its content rises from
//            120 ms, 40 ms apart, and the amount moves in on `layoutId`. Reduced motion: a 150 ms fade, no move.
//
// Any other card renders nothing. The deal head above already shows the status chip; `withChip` repeats it at the
// top of the card (the kit page, or a card shown on its own).
//
// DealSeenLine is the line for the WatchLine slot under the state card while the buyer's card is `seen` or the
// seller's is `seenSeller`: "Seen on the network · Kepil holds it at 3 confirmations", with a LiveDot instead of
// the ring WatchLine draws in its seen state (§4.5: no count before Held).

import { useId, useState, type ReactNode } from "react";
import { motion, useReducedMotionConfig } from "motion/react";
import { Clock } from "lucide-react";
import { Money } from "@/components/primitives/money";
import { useCoinUnit } from "@/components/primitives/network";
import { PartialBar, PayPanel } from "@/components/primitives/pay-panel";
import { RelativeClock } from "@/components/primitives/relative-clock";
import { LiveDot, StatusChip } from "@/components/primitives/status-chip";
import type { DealDTO } from "@/lib/dto";
import type { DealView } from "@/lib/flow/deal-view";
import { clockDateTime } from "@/lib/flow/time";
import { formatKztApprox, formatZec } from "@/lib/format";
import { plural, useT } from "@/lib/i18n";
import { dealPay } from "@/lib/i18n/flow/deal-pay";
import { fillTemplate } from "@/lib/i18n/flow/pass-status";
import { cn } from "@/lib/utils";

const EASE = [0.2, 0.8, 0.2, 1] as const;
/** The fold (§3.6): the seen card's content rises from 120 ms, 40 ms apart (§1.3 `rise`). */
const AT = { chip: 120, title: 160, body: 200, row: 240 } as const;
/** The deal amount's shared-layout id: the pay card's AmountHero → the seen card's amount (§4.5, §1.5). */
export const DEAL_AMOUNT_ID = "deal-amount";

export type DealPayView = Pick<DealView, "card" | "payZec" | "paidZec" | "fundingConfs" | "payBySoon">;

export interface DealPayProps {
  deal: Pick<DealDTO, "role" | "price" | "payTo" | "payBy" | "timeline">;
  view: DealPayView;
  /** A frozen clock (ms) for fixtures; leave out for live relative times. */
  now?: number;
  /** `seen` only: this card replaces the pay card on this page view (the fold). Read at mount only. */
  enter?: boolean;
  /** The amount's shared-layout id; default "deal-amount". */
  layoutId?: string;
  /** Show the status chip at the top of the card. */
  withChip?: boolean;
  /** The seen card's heading level (the pay cards' name is a visually hidden h2 inside PayPanel). */
  headingAs?: "h2" | "h3";
  className?: string;
}

export function DealPay(props: DealPayProps) {
  switch (props.view.card) {
    case "pay":
      return <PayCard {...props} />;
    case "partial":
      return <PartialPayCard {...props} />;
    case "seen":
      return <SeenCard {...props} />;
    default:
      return null;
  }
}

/** "19 Dec, 20:50 (in 50 min)" in the words of `template`; Clock 14 and text-1 when under 10 minutes. */
function PayBy({ template, at, soon, now }: { template: string; at: string; soon: boolean; now?: number }) {
  const t = useT(dealPay);
  const time = clockDateTime(at, t.lang, now ?? Date.parse(at));
  return (
    // inline-block: the whole "Pay by … (…)" moves to the next line rather than splitting after "Pay by"; it still
    // wraps inside when even a line of its own is too narrow (Kazakh or Russian at 320 px).
    <span data-slot="pay-by" data-soon={soon || undefined} className={cn("inline-block max-w-full", soon && "text-ink")}>
      {soon && <Clock aria-hidden className="mr-1 inline size-3.5 -translate-y-px align-middle" />}
      {fillTemplate(template, { time: <span className="whitespace-nowrap">{time}</span>, relative: <RelativeClock to={at} now={now} /> })}
    </span>
  );
}

/** The width of the " · " between the tenge and "Pay by". */
const SEP = "w-[1.1em]";

/**
 * "≈ 15 804 ₸ · Pay by …" on one line while both fit; otherwise "Pay by …" on the next line with no dot anywhere.
 * Each part carries its separator in a padding on its left, and the row is pulled left by that much inside a box
 * that clips: the part that starts a line has its dot outside the box, so only a dot between two parts shows.
 */
function TengeAndPayBy({ kzt, children }: { kzt: string | number | null | undefined; children: ReactNode }) {
  const tenge = formatKztApprox(kzt);
  if (!tenge) return children;
  if (!children) return <span className="whitespace-nowrap">{tenge}</span>;
  const part = "relative min-w-0 pl-[1.1em]";
  const dot = <span aria-hidden className={cn("absolute top-0 left-0 text-center", SEP)}>·</span>;
  return (
    <span data-slot="tenge-pay-by" className="block overflow-hidden">
      <span className="-ml-[1.1em] flex flex-wrap items-baseline">
        <span className={cn(part, "whitespace-nowrap")}>
          {dot}
          {tenge}
        </span>
        <span className={part}>
          {dot}
          {children}
        </span>
      </span>
    </span>
  );
}

function PayCard({ deal, view, now, layoutId = DEAL_AMOUNT_ID, withChip = false, className }: DealPayProps) {
  const t = useT(dealPay);
  const unit = useCoinUnit();
  if (!deal.payTo) return null;
  const zec = view.payZec ?? deal.price.zec;
  return (
    <div data-slot="deal-pay" data-card="pay" className={cn("surface grid min-w-0 gap-4 rounded-hero p-6 md:p-8", className)}>
      {withChip && <StatusChip kind="deal" status="awaitingPayment" role={deal.role} className="justify-self-start" />}
      <PayPanel
        title={t("pay.title")}
        label={t("pay.label")}
        zec={zec}
        // The tenge goes in the footer with "Pay by", so the separator between them can drop at a wrap.
        footer={
          <TengeAndPayBy kzt={deal.price.kztInfo}>
            {deal.payBy ? <PayBy template={t("pay.payBy")} at={deal.payBy} soon={view.payBySoon} now={now} /> : null}
          </TengeAndPayBy>
        }
        uri={deal.payTo.uri}
        address={deal.payTo.address}
        addressNote={t("pay.addressNote")}
        layoutId={layoutId}
        buttonLabel={t("pay.button", { amount: formatZec(zec), unit })}
      />
      <InBot centered />
    </div>
  );
}

function PartialPayCard({ deal, view, now, layoutId = DEAL_AMOUNT_ID, withChip = false, className }: DealPayProps) {
  const t = useT(dealPay);
  const unit = useCoinUnit();
  if (!deal.payTo || !view.payZec) return null;
  const paid = view.paidZec ?? "0";
  return (
    <div data-slot="deal-pay" data-card="partial" className={cn("surface grid min-w-0 gap-4 rounded-card p-6 md:p-8", className)}>
      {withChip && <StatusChip kind="deal" status="partial" role={deal.role} className="justify-self-start" />}
      <PayPanel
        title={t("partial.title")}
        label={t("partial.label")}
        zec={view.payZec}
        uri={deal.payTo.uri}
        address={deal.payTo.address}
        addressNote={t("pay.addressNote")}
        layoutId={layoutId}
        extra={<PartialBar paid={paid} total={deal.price.zec} />}
        buttonLabel={t("partial.button", { amount: formatZec(view.payZec), unit })}
      />
      {deal.payBy && (
        <p data-slot="partial-note" className="text-small text-pretty">
          <PayBy template={t("partial.note")} at={deal.payBy} soon={view.payBySoon} now={now} />
        </p>
      )}
      <InBot />
    </div>
  );
}

/**
 * "Or press “Pay right here” in the bot." Under the pay panel it is centred across the whole card, under the address;
 * under the partial card's note it starts where the note starts.
 */
function InBot({ centered = false }: { centered?: boolean }) {
  const t = useT(dealPay);
  return (
    <p data-slot="pay-in-bot" className={cn("text-small text-balance", centered ? "text-center" : "-mt-2")}>
      {t("pay.inBot")}
    </p>
  );
}

/** One block of the fold's entry: y 8 → 0 and opacity, 320 ms, from `at` ms. With `on` false it renders still. */
function Rise({ at, on, inline = false, className, children }: { at: number; on: boolean; inline?: boolean; className?: string; children: ReactNode }) {
  const Tag = inline ? motion.span : motion.div;
  return (
    <Tag
      className={cn(inline && "inline-flex items-center", className)}
      data-rise-at={on ? at : undefined}
      initial={on ? { opacity: 0, y: 8 } : false}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: at / 1000, duration: 0.32, ease: EASE }}
    >
      {children}
    </Tag>
  );
}

function SeenCard({ deal, view, now, enter = false, layoutId = DEAL_AMOUNT_ID, withChip = false, headingAs: Heading = "h2", className }: DealPayProps) {
  const t = useT(dealPay);
  const id = useId();
  const reduced = useReducedMotionConfig() === true;
  const [entering] = useState(enter);
  const on = entering && !reduced;
  const morph = layoutId && !reduced ? layoutId : undefined;
  // payTo is null once everything is on the network (0+ confirmations), so what went out is the price.
  const amount = deal.payTo === null ? <Money zec={deal.price.zec} size="md" /> : null;
  let seenAt: string | null = null;
  for (let i = deal.timeline.length - 1; i >= 0; i--) {
    if (deal.timeline[i].type === "payment_seen") {
      seenAt = deal.timeline[i].at;
      break;
    }
  }

  return (
    <section
      aria-labelledby={id}
      data-slot="deal-pay"
      data-card="seen"
      data-confs={view.fundingConfs}
      className={cn("surface grid min-w-0 p-6 sm:p-8", entering && reduced && "animate-[q-fade_150ms_linear_both]", className)}
    >
      {withChip && (
        <Rise at={AT.chip} on={on} className="mb-3 justify-self-start">
          <StatusChip kind="deal" status="seen" role={deal.role} />
        </Rise>
      )}
      <Rise at={AT.title} on={on}>
        <Heading id={id} className="text-h2 text-balance break-words">
          {t("seen.title")}
        </Heading>
      </Rise>
      <Rise at={AT.body} on={on} className="mt-2">
        <p className="prose-width text-body text-pretty text-ink-2">{t(view.fundingConfs === 1 ? "seen.service" : "seen.transfer")}</p>
      </Rise>
      {(amount || seenAt) && (
        <div className="mt-4 flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
          {amount &&
            (morph ? (
              <motion.span layoutId={morph} transition={{ duration: 0.32, ease: EASE }} className="inline-flex text-ink">
                {amount}
              </motion.span>
            ) : (
              <Rise at={AT.row} on={on} inline className="text-ink">
                {amount}
              </Rise>
            ))}
          {seenAt && (
            <Rise at={AT.row} on={on} inline>
              <span className="text-small">{fillTemplate(t("seen.when"), { t: <RelativeClock to={seenAt} now={now} /> })}</span>
            </Rise>
          )}
        </div>
      )}
    </section>
  );
}

/**
 * The seen line for the WatchLine slot (§4.5): "Seen on the network · Kepil holds it at {n} confirmation(s)",
 * text-small, with a LiveDot (3 pulses, then holds) in WatchLine's 20 px icon slot. No ring, no count, no polling.
 * Not a live region: the head's chip announces the change.
 */
export function DealSeenLine({ confs, className }: { confs: number; className?: string }) {
  const t = useT(dealPay);
  const n = Math.max(1, Math.round(confs));
  const word = plural(t.lang, n, {
    one: t("seen.word.one"),
    few: t("seen.word.few"),
    many: t("seen.word.many"),
    other: t("seen.word.other"),
  });
  return (
    <div data-slot="deal-seen-line" data-confs={n} className={cn("flex min-h-6 min-w-0 items-center text-small", className)}>
      <p className="flex min-w-0 items-center gap-2">
        <span aria-hidden className="inline-flex size-5 shrink-0 items-center justify-center">
          <LiveDot />
        </span>
        <span className="min-w-0 tabular-nums">{t("seen.line", { n, word })}</span>
      </p>
    </div>
  );
}

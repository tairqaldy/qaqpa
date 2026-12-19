"use client";

// The seller's state card while a Kepil deal waits for money (flow spec §4.5, D15; job D4). Pure: props in, UI out.
// `view` comes from deriveDeal() (lib/flow/deal-view.ts); the card follows `view.card`:
//
//   waitBuyer   "Waiting for the buyer to pay" (h2) · 8 · "{price} {unit} by {payBy}. You'll be told here
//               and in the bot when Kepil holds it." When 0 < funded < price (view.key "partial": `funded` counts
//               only money at the deal's funding confirmations), a line with AlertCircle: "Kepil has {funded} of
//               {price} {unit} so far." The head's chip says "Partly paid". No address, no QR, no pay button: the
//               seller pays nothing.
//   seenSeller  "Payment seen" (the chip's words, D1) · 8 · the fact: a channel or username sale counts as paid at
//               3 confirmations, a service is held at 1 · 16 · what to do, in a glass-strong attention block with
//               a Lock icon: "Hand nothing over until this page says Held by Kepil." (transfer kinds) or "Start the
//               work when this page says Held by Kepil." (service). The hand-over steps come only once Kepil holds
//               the money (§4.6), never here.
//
// Any other card renders nothing. No motion of its own: the card arrives with the state card (`rise`) and the chip
// changes by poll in the head. `withChip` repeats the chip at the top of the card (the kit page). The title has no
// LiveDot of its own: the head's chip already pulses and the WatchLine under the card says the page is watching,
// so one viewport never shows three pulsing dots.

import { useId } from "react";
import { AlertCircle, Lock } from "lucide-react";
import { useCoinUnit } from "@/components/primitives/network";
import { StatusChip } from "@/components/primitives/status-chip";
import type { DealDTO } from "@/lib/dto";
import type { DealView } from "@/lib/flow/deal-view";
import { clockDateTime } from "@/lib/flow/time";
import { formatZec } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { dealPay } from "@/lib/i18n/flow/deal-pay";
import { cn } from "@/lib/utils";

export type SellerWaitView = Pick<DealView, "card" | "key">;

export interface SellerWaitProps {
  deal: Pick<DealDTO, "role" | "price" | "funded" | "payBy" | "terms">;
  view: SellerWaitView;
  /** A frozen clock (ms) for fixtures; only decides whether the pay-by date prints its year. */
  now?: number;
  /** Show the status chip at the top of the card. */
  withChip?: boolean;
  headingAs?: "h2" | "h3";
  className?: string;
}

export function SellerWait(props: SellerWaitProps) {
  if (props.view.card === "waitBuyer") return <WaitBuyer {...props} />;
  if (props.view.card === "seenSeller") return <SeenSeller {...props} />;
  return null;
}

function WaitBuyer({ deal, view, now, withChip = false, headingAs: Heading = "h2", className }: SellerWaitProps) {
  const t = useT(dealPay);
  const unit = useCoinUnit();
  const id = useId();
  const partial = view.key === "partial";
  const price = formatZec(deal.price.zec);
  const body = deal.payBy
    ? t("wait.body", { price, unit, time: clockDateTime(deal.payBy, t.lang, now ?? Date.parse(deal.payBy)) })
    : t("wait.bodyNoTime", { price, unit });

  return (
    <section
      aria-labelledby={id}
      data-slot="seller-wait"
      data-card="waitBuyer"
      data-partial={partial || undefined}
      className={cn("surface grid min-w-0 p-6 sm:p-8", className)}
    >
      {withChip && (
        <StatusChip kind="deal" status={partial ? "partial" : "awaitingPayment"} role={deal.role} className="mb-3 justify-self-start" />
      )}
      <Heading id={id} className="min-w-0 text-h2 text-balance break-words">
        {t("wait.title")}
      </Heading>
      <p className="mt-2 prose-width text-body text-pretty text-ink-2 tabular-nums">{body}</p>
      {partial && (
        <p data-slot="wait-partial" className="mt-3 flex min-w-0 items-start gap-2 text-body text-ink tabular-nums">
          <AlertCircle aria-hidden className="mt-[0.2em] size-4 shrink-0" />
          <span className="min-w-0">{t("wait.partial", { funded: formatZec(deal.funded.zec), price, unit })}</span>
        </p>
      )}
    </section>
  );
}

function SeenSeller({ deal, withChip = false, headingAs: Heading = "h2", className }: SellerWaitProps) {
  const t = useT(dealPay);
  const id = useId();
  const kind = deal.terms.kind;
  const service = kind === "service";
  const fact = t(kind === "tg_channel" ? "seenSeller.channel" : kind === "tg_username" ? "seenSeller.username" : "seenSeller.service");

  return (
    <section
      aria-labelledby={id}
      data-slot="seller-wait"
      data-card="seenSeller"
      data-kind={kind}
      className={cn("surface grid min-w-0 p-6 sm:p-8", className)}
    >
      {withChip && <StatusChip kind="deal" status="seen" role={deal.role} className="mb-3 justify-self-start" />}
      <Heading id={id} className="text-h2 text-balance break-words">
        {t("seenSeller.title")}
      </Heading>
      <p className="mt-2 prose-width text-body text-pretty text-ink-2">{fact}</p>
      <p
        data-slot="seen-seller-step"
        className="mt-4 flex min-w-0 items-start gap-2.5 rounded-lg border border-stroke-strong bg-glass-strong px-4 py-3 text-body text-pretty text-ink"
      >
        <Lock aria-hidden className="mt-[0.2em] size-4 shrink-0" />
        <span className="min-w-0">{t(service ? "seenSeller.start" : "seenSeller.holdOff")}</span>
      </p>
    </section>
  );
}

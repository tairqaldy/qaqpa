"use client";

// The deal page's state card once the seller marked a service delivered (flow spec §4.7, R14, W43; job D5). Pure:
// props in, UI out. Renders for `view.card === "delivered"`. The money is still held, so the card starts with the
// same "Kepil holds {funded} {unit}" line (HeldFrame, not gold).
//
//   Buyer                                                   Seller
//   [Lock] Kepil holds {funded} {unit}                      [Lock] Kepil holds {funded} {unit}
//   The seller marked it delivered (h2)                     Waiting for the buyer's answer (h2)
//   16 │ "Files sent in the bot chat"   (the delivered     You marked it delivered {3 h ago}. The buyer has until
//      Note from the seller             event's note)       {date} to confirm or report a problem. If they don't
//   12 [Clock] If you do nothing, Kepil releases the money  answer, Kepil releases the money to you then.
//      to the seller on {date} ({in 47 h}).
//   16 BotStep "verdict": the bot's two buttons, quoted (last in the card, §4.4a)
//
// The clock sits above the BotStep so it is in the first screen at 390 × 844 in every language (§4.14 check 14).
//
// The clock line is information, not an action (R14): text-small text-2, and text-1 (attention) once under 2 hours
// are left (`view.acceptBySoon`). Never red. No buttons on the live page: the verdict happens in the bot (D11).

import { Clock } from "lucide-react";
import { BotStep } from "@/components/deal/parts/bot-step";
import { DealDate, HeldFrame, HeldRise, NoteQuote, type HeldPartProps } from "@/components/deal/parts/held-card";
import { RelativeClock } from "@/components/primitives/relative-clock";
import type { DealEventDTO } from "@/lib/dto";
import { useT } from "@/lib/i18n";
import { dealHeld } from "@/lib/i18n/flow/deal-held";
import { fillTemplate } from "@/lib/i18n/flow/pass-status";
import { cn } from "@/lib/utils";

export function DeliveredCard(props: HeldPartProps) {
  if (props.view.card !== "delivered") return null;
  return props.deal.role === "buyer" ? <BuyerDelivered {...props} /> : <SellerDelivered {...props} />;
}

/** The latest event of a type, or null. */
function latestAt(timeline: readonly DealEventDTO[], type: DealEventDTO["type"]): string | null {
  for (let i = timeline.length - 1; i >= 0; i--) if (timeline[i].type === type) return timeline[i].at;
  return null;
}

function BuyerDelivered({ deal, view, now, enter, withChip, headingAs, className }: HeldPartProps) {
  const t = useT(dealHeld);
  const soon = view.acceptBySoon;
  return (
    <HeldFrame deal={deal} card="delivered" title={t("delivered.buyer.title")} enter={enter} withChip={withChip} headingAs={headingAs} className={className}>
      {view.deliveredNote && (
        <HeldRise i={2} className="mt-4">
          <NoteQuote note={view.deliveredNote} label={t("delivered.buyer.noteLabel")} />
        </HeldRise>
      )}
      {deal.acceptBy && (
        <HeldRise i={3} className="mt-3">
          <p
            data-slot="auto-release"
            data-soon={soon || undefined}
            className={cn("flex min-w-0 items-start gap-1.5 text-small text-pretty", soon && "text-ink")}
          >
            <Clock aria-hidden className="mt-[0.2em] size-3.5 shrink-0" />
            <span className="min-w-0">
              {fillTemplate(t("delivered.buyer.clock"), {
                acceptBy: <DealDate at={deal.acceptBy} now={now} />,
                relative: <RelativeClock to={deal.acceptBy} now={now} />,
              })}
            </span>
          </p>
        </HeldRise>
      )}
      {view.botStep === "verdict" && (
        <HeldRise i={4} className="mt-4">
          <BotStep step="verdict" role={deal.role} deal={deal} demo={deal.demo === true} />
        </HeldRise>
      )}
    </HeldFrame>
  );
}

function SellerDelivered({ deal, now, enter, withChip, headingAs, className }: HeldPartProps) {
  const t = useT(dealHeld);
  const markedAt = latestAt(deal.timeline, "delivered");
  const marked = markedAt
    ? fillTemplate(t("delivered.seller.marked"), { relative: <RelativeClock to={markedAt} now={now} /> })
    : t("delivered.seller.markedNoTime");
  return (
    <HeldFrame deal={deal} card="delivered" title={t("delivered.seller.title")} enter={enter} withChip={withChip} headingAs={headingAs} className={className}>
      <HeldRise i={2} className="mt-2">
        <p className="prose-width text-body text-pretty text-ink-2">
          {marked}
          {deal.acceptBy && (
            <>
              {" "}
              {fillTemplate(t("delivered.seller.until"), { acceptBy: <DealDate at={deal.acceptBy} now={now} /> })}
            </>
          )}
        </p>
      </HeldRise>
    </HeldFrame>
  );
}

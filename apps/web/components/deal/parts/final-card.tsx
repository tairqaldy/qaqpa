"use client";

// The Kepil deal's state card once the deal has ended (flow spec §4.10, D3; job D6). Pure: props in, UI out.
// `view` comes from deriveDeal() (lib/flow/deal-view.ts); the card follows `view.card`:
//
//   released  seller  "Released" (h2; read aloud as "Released · {sellerGets} {unit}") · 12 · the amount as a gold
//                     AmountHero with one sheen · 16 · "Kepil paid you. It shows in your wallet with a memo that
//                     starts “Kepil {id} release”." (the server's memo is `Kepil {id} release #{tag}`)
//             buyer   "Done" · "Kepil paid the seller {sellerGets} {unit}." No gold.
//   refunded  buyer   "Refunded" (read aloud with the amount) · the refund as a gold AmountHero with one sheen ·
//                     "Kepil returned your money with a memo that starts “Kepil {id} refund”." and, when Kepil kept a
//                     network fee back, "What arrived, minus a {fee} {unit} network fee."
//             seller  "Refunded to the buyer" · "The deal ended without a payout to you." No gold.
//   cancelled         "Cancelled" · why, from the `cancelled` event: no note (a side declined) "One side declined the
//                     offer."; "deadline too close to accept" (the sweep closes an offer 2 h 30 min before its deadline)
//                     "The offer wasn't accepted in time and closed on {event time}."; "deadline passed" "The deadline
//                     passed before both sides accepted." Each ends "Nothing was paid."
//   expired           "Expired" · "Nobody paid by {payBy}. If a payment arrives late, Kepil refunds it to the buyer."
//
// Gold (D3): only the side the money went to, and only on the digits; that side's chip is `quiet` (the head gets
// `quiet={finalHasGold(deal)}`; `withChip` here does the same). `settled` (default true) holds the digits white
// while the vault still plays the release or refund live; when it turns true the digits turn gold and the sheen
// sweeps once (AmountHero; none with reduced motion). Any other card renders nothing.

import { useId, type ReactNode } from "react";
import { AmountHero } from "@/components/primitives/amount-hero";
import { Money } from "@/components/primitives/money";
import { useCoinUnit } from "@/components/primitives/network";
import { StatusChip } from "@/components/primitives/status-chip";
import type { DealDTO, DealEventDTO } from "@/lib/dto";
import { DEAL_NOTES } from "@/lib/flow/deal-steps";
import type { DealView } from "@/lib/flow/deal-view";
import { clockDateTime } from "@/lib/flow/time";
import { formatZec } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { dealFinal } from "@/lib/i18n/flow/deal-final";
import { fillTemplate } from "@/lib/i18n/flow/pass-status";
import { cn } from "@/lib/utils";

export type FinalCardView = Pick<DealView, "card" | "key" | "networkFeeZec">;

export interface FinalCardProps {
  deal: Pick<DealDTO, "id" | "role" | "status" | "sellerGets" | "funded" | "payout" | "payBy" | "terms" | "timeline">;
  view: FinalCardView;
  /**
   * The vault has finished its release or refund motion (default true). While false the amount stays white; when
   * it turns true the digits turn gold and the sheen runs once.
   */
  settled?: boolean;
  /** A frozen clock (ms) for fixtures; only decides whether a date prints its year. */
  now?: number;
  /** Show the status chip at the top of the card (quiet where the card carries the gold). */
  withChip?: boolean;
  headingAs?: "h2" | "h3";
  className?: string;
}

/** D3: this viewer's final card shows their own money in gold (the seller's release, the buyer's refund). */
export function finalHasGold(deal: Pick<DealDTO, "status" | "role">): boolean {
  return (deal.status === "released" && deal.role === "seller") || (deal.status === "refunded" && deal.role === "buyer");
}

export function FinalCard(props: FinalCardProps) {
  const { deal, view } = props;
  switch (view.card) {
    case "released":
      return deal.role === "seller" ? <GoldCard {...props} kind="released" /> : <ReleasedBuyer {...props} />;
    case "refunded":
      return deal.role === "buyer" ? <GoldCard {...props} kind="refunded" /> : <PlainCard {...props} title="refunded.sellerTitle" body="refunded.sellerBody" />;
    case "cancelled":
      return <Cancelled {...props} />;
    case "expired":
      return <Expired {...props} />;
    default:
      return null;
  }
}

type PlainTitle = "refunded.sellerTitle" | "released.buyerTitle" | "cancelled.title" | "expired.title";
type PlainBody = "refunded.sellerBody";

/** The shared frame: a solid card, the optional chip, the heading, then the body. */
function Frame({
  card,
  gold = false,
  heading,
  chip,
  headingAs: Heading = "h2",
  className,
  children,
}: {
  card: DealView["card"];
  gold?: boolean;
  heading: ReactNode;
  chip?: ReactNode;
  headingAs?: "h2" | "h3";
  className?: string;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section
      aria-labelledby={id}
      data-slot="final-card"
      data-card={card}
      data-gold={gold || undefined}
      className={cn("surface grid min-w-0 p-6 sm:p-8", className)}
    >
      {chip && <div className="mb-3 justify-self-start">{chip}</div>}
      <Heading id={id} className="min-w-0 text-h2 text-balance break-words">
        {heading}
      </Heading>
      {children}
    </section>
  );
}

function GoldCard({
  deal,
  view,
  kind,
  settled = true,
  withChip = false,
  headingAs,
  className,
}: FinalCardProps & { kind: "released" | "refunded" }) {
  const t = useT(dealFinal);
  const unit = useCoinUnit();
  const zec = kind === "released" ? deal.sellerGets.zec : (deal.payout?.zec ?? deal.funded.zec);
  const spoken = `${formatZec(zec)}\u00A0${unit}`;
  const body = kind === "released" ? t("released.sellerBody", { id: deal.id }) : t("refunded.buyerBody", { id: deal.id });
  return (
    <Frame
      card={view.card}
      gold
      heading={
        <>
          <span aria-hidden>{t(kind === "released" ? "released.short" : "refunded.short")}</span>
          <span className="sr-only">{t(kind === "released" ? "released.title" : "refunded.title", { amount: spoken })}</span>
        </>
      }
      chip={withChip ? <StatusChip kind="deal" status={view.key} role={deal.role} quiet /> : null}
      headingAs={headingAs}
      className={className}
    >
      <AmountHero
        zec={zec}
        label=""
        confirmed={settled}
        sheen
        // No label: the heading above names the amount; the empty label line takes no room.
        className="mt-3 [&>span:first-child:empty]:hidden"
      />
      <p className="mt-4 prose-width text-body text-pretty text-ink-2">{body}</p>
      {kind === "refunded" && view.networkFeeZec && (
        <p data-slot="final-fee" className="mt-2 prose-width text-small text-pretty">
          {fillTemplate(t("refunded.fee"), { fee: <Money zec={view.networkFeeZec} size="inherit" /> })}
        </p>
      )}
    </Frame>
  );
}

function ReleasedBuyer({ deal, view, withChip = false, headingAs, className }: FinalCardProps) {
  const t = useT(dealFinal);
  return (
    <Frame
      card={view.card}
      heading={t("released.buyerTitle")}
      chip={withChip ? <StatusChip kind="deal" status={view.key} role={deal.role} /> : null}
      headingAs={headingAs}
      className={className}
    >
      <p className="mt-2 prose-width text-body text-pretty text-ink-2">
        {fillTemplate(t("released.buyerBody"), { amount: <Money zec={deal.sellerGets.zec} size="inherit" /> })}
      </p>
    </Frame>
  );
}

function PlainCard({
  deal,
  view,
  title,
  body,
  withChip = false,
  headingAs,
  className,
}: FinalCardProps & { title: PlainTitle; body: PlainBody }) {
  const t = useT(dealFinal);
  return (
    <Frame
      card={view.card}
      heading={t(title)}
      chip={withChip ? <StatusChip kind="deal" status={view.key} role={deal.role} /> : null}
      headingAs={headingAs}
      className={className}
    >
      <p className="mt-2 prose-width text-body text-pretty text-ink-2">{t(body)}</p>
    </Frame>
  );
}

/** A date in a sentence: one line, tabular figures. */
function When({ at, now }: { at: string; now?: number }) {
  const t = useT(dealFinal);
  return <span className="whitespace-nowrap tabular-nums">{clockDateTime(at, t.lang, now ?? Date.parse(at))}</span>;
}

/** The `cancelled` event: why the offer ended (its note, word for word as the server writes it) and when. */
function cancelReason(timeline: readonly DealEventDTO[]): { why: "declined" | "tooClose" | "passed" | "other"; at: string | null } {
  let e: DealEventDTO | null = null;
  for (let i = timeline.length - 1; i >= 0 && !e; i--) if (timeline[i].type === "cancelled") e = timeline[i];
  const note = e?.note?.trim();
  if (!note) return { why: "declined", at: e?.at ?? null };
  const key = DEAL_NOTES.cancelled?.[note];
  return { why: key === "tooClose" ? "tooClose" : key === "deadlinePassed" ? "passed" : "other", at: e?.at ?? null };
}

function Cancelled({ deal, view, now, withChip = false, headingAs, className }: FinalCardProps) {
  const t = useT(dealFinal);
  const { why, at } = cancelReason(deal.timeline);
  return (
    <Frame
      card={view.card}
      heading={t("cancelled.title")}
      chip={withChip ? <StatusChip kind="deal" status={view.key} role={deal.role} /> : null}
      headingAs={headingAs}
      className={className}
    >
      <p className="mt-2 prose-width text-body text-pretty text-ink-2">
        {why === "tooClose" && at
          ? fillTemplate(t("cancelled.tooClose"), { date: <When at={at} now={now} /> })
          : t(`cancelled.${why === "tooClose" ? "other" : why}`)}
      </p>
    </Frame>
  );
}

function Expired({ deal, view, now, withChip = false, headingAs, className }: FinalCardProps) {
  const t = useT(dealFinal);
  return (
    <Frame
      card={view.card}
      heading={t("expired.title")}
      chip={withChip ? <StatusChip kind="deal" status={view.key} role={deal.role} /> : null}
      headingAs={headingAs}
      className={className}
    >
      <p className="mt-2 prose-width text-body text-pretty text-ink-2">
        {deal.payBy ? fillTemplate(t("expired.body"), { date: <When at={deal.payBy} now={now} /> }) : t("expired.bodyNoDate")}
      </p>
    </Frame>
  );
}

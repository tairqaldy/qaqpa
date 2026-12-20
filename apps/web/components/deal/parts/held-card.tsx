"use client";

// The deal page's state card while Kepil holds a service deal's money (flow spec §4.6, W43; job D5). Pure: props in,
// UI out. `view` comes from deriveDeal() (lib/flow/deal-view.ts); this card renders for `view.card === "held"`:
//
//   [Lock 16] Kepil holds {funded} {unit}           text-amount, text-1, never gold (the vault's coin carries the gold)
//   12  title (h2)                                   buyer "The seller is working on it" · seller "Deliver by {date}"
//   8   body                                         text-body text-2
//   16  BotStep "deliver" (seller only)              the bot's "Delivered" button; the buyer has nothing to press
//   ── under the card: "Payouts wait until the deposit has 10 confirmations: about {n} more blocks." (W43; 3 on the
//      demo server, spendConfsOf), only while spendableInBlocks > 0
//
// A channel or username sale in `held` (status `funded`, which the server moves on in the same step) renders the
// hand-over card (./handover-card.tsx), as `awaiting_transfer` does.
//
// This file also holds the frame the four cards of job D5 share (HeldFrame: the "Kepil holds" line, the title, the
// deposit line under the card) and their entry motion (HeldRise). Motion (§4.6 vault moment): with `enter` (the deal
// turned held while the page watched), the content rises 180 ms after the vault starts closing, 40 ms apart, 320 ms
// each (§1.3 `rise`, at most 6 steps); reduced motion: the card fades in over 150 ms. `enter` is read at mount only.

import { createContext, useContext, useId, useState, type ReactNode } from "react";
import { motion, useReducedMotionConfig } from "motion/react";
import { Lock } from "lucide-react";
import { BotStep } from "@/components/deal/parts/bot-step";
import { HandoverCard } from "@/components/deal/parts/handover-card";
import { Money } from "@/components/primitives/money";
import { StatusChip } from "@/components/primitives/status-chip";
import type { DealDTO } from "@/lib/dto";
import { spendConfsOf, type DealCard, type DealView } from "@/lib/flow/deal-view";
import { clockDateTime } from "@/lib/flow/time";
import { plural, useT } from "@/lib/i18n";
import { dealHeld } from "@/lib/i18n/flow/deal-held";
import { fillTemplate } from "@/lib/i18n/flow/pass-status";
import { cn } from "@/lib/utils";

const EASE = [0.2, 0.8, 0.2, 1] as const;
/** §4.6: the card's content rises from 180 ms, 40 ms apart, at most 6 steps (§1.3). */
const RISE_FROM_S = 0.18;
const RISE_STEP_S = 0.04;
const RISE_MAX = 5;

/** The DTO fields the cards of job D5 read. */
export type HeldDeal = Pick<
  DealDTO,
  "role" | "status" | "terms" | "funded" | "spendableInBlocks" | "sellerGets" | "acceptBy" | "timeline" | "demo"
>;

/** The view fields the cards of job D5 read (from deriveDeal). */
export type HeldView = Pick<DealView, "card" | "transfer" | "botStep" | "deliveredNote" | "problemNote" | "acceptBySoon">;

export interface HeldPartProps {
  deal: HeldDeal;
  view: HeldView;
  /** A frozen clock (ms) for fixtures; leave out for live relative times. */
  now?: number;
  /** The deal turned to this card on this page view (the vault moment): the content rises. Read at mount only. */
  enter?: boolean;
  /** Show the status chip at the top of the card (the kit page, or a card shown on its own). */
  withChip?: boolean;
  headingAs?: "h2" | "h3";
  className?: string;
}

// ---------- shared by the D5 cards

const RiseOn = createContext(false);

/**
 * One block of the card's entry: y 8 → 0 and opacity, 320 ms, at 180 + 40·i ms. Still when the card doesn't enter.
 * min-w-0: a grid item, so a long unbroken note (a link) can't widen the card's column.
 */
export function HeldRise({
  i,
  as = "div",
  className,
  children,
  ...rest
}: {
  i: number;
  as?: "div" | "li";
  className?: string;
  children: ReactNode;
} & Record<`data-${string}`, string | number | undefined>) {
  const on = useContext(RiseOn);
  if (!on) {
    const Tag = as;
    return (
      <Tag className={cn("min-w-0", className)} {...rest}>
        {children}
      </Tag>
    );
  }
  const Tag = as === "li" ? motion.li : motion.div;
  return (
    <Tag
      className={cn("min-w-0", className)}
      data-rise-at={Math.round((RISE_FROM_S + RISE_STEP_S * Math.min(i, RISE_MAX)) * 1000)}
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: RISE_FROM_S + RISE_STEP_S * Math.min(i, RISE_MAX), duration: 0.32, ease: EASE }}
      {...rest}
    >
      {children}
    </Tag>
  );
}

/** "20 Dec, 20:00" (Almaty) as a node that doesn't wrap. Without `now` the year is never printed (no hydration gap). */
export function DealDate({ at, now }: { at: string; now?: number }) {
  const t = useT(dealHeld);
  return <span className="whitespace-nowrap tabular-nums">{clockDateTime(at, t.lang, now ?? Date.parse(at))}</span>;
}

/** The @username (or the bot's handle) inside a sentence: full contrast; a very long one may break rather than overflow. */
export function Ref({ children }: { children: ReactNode }) {
  return <span className="font-medium [overflow-wrap:anywhere] text-ink">{children}</span>;
}

/**
 * A note quoted from the deal's record: a 2 px rule, the note in text-body, its label under it. The note is the
 * side's own words, often a link to the work: `overflow-wrap: anywhere` lets it break at any character, so its
 * min-content stays narrow and it never widens the card on a phone (break-word wraps but keeps the URL's min width).
 */
export function NoteQuote({ note, label, className }: { note: string; label: string; className?: string }) {
  return (
    <figure data-slot="deal-note" className={cn("grid min-w-0 gap-1.5", className)}>
      <blockquote className="border-l-2 border-stroke-strong pl-3 text-body [overflow-wrap:anywhere] text-ink">{note}</blockquote>
      <figcaption className="pl-3.5 text-small">{label}</figcaption>
    </figure>
  );
}

/**
 * W43: "Payouts wait until the deposit has 10 confirmations: about {n} more blocks." Nothing unless n > 0. `confs` is
 * the deal's threshold (spendConfsOf: 10, or 3 on the demo server).
 */
export function DepositLine({ blocks, confs, className }: { blocks: number | null; confs: number; className?: string }) {
  const t = useT(dealHeld);
  if (typeof blocks !== "number" || !Number.isFinite(blocks) || blocks <= 0) return null;
  const n = Math.ceil(blocks);
  const word = plural(t.lang, n, {
    one: t("deposit.blocks.one"),
    few: t("deposit.blocks.few"),
    many: t("deposit.blocks.many"),
    other: t("deposit.blocks.other"),
  });
  return (
    <p data-slot="deposit-line" data-blocks={n} className={cn("text-small tabular-nums", className)}>
      {t("deposit.line", { n, blocks: word, confs })}
    </p>
  );
}

/**
 * The frame of every D5 card: a solid card (radius 20) that starts with "Kepil holds {funded} {unit}" (Lock 16,
 * text-amount, not gold), then the title, then `children`; the deposit line (W43) sits under the card.
 */
export function HeldFrame({
  deal,
  card,
  title,
  enter = false,
  withChip = false,
  headingAs: Heading = "h2",
  className,
  children,
}: {
  deal: HeldDeal;
  card: DealCard;
  title: ReactNode;
  enter?: boolean;
  withChip?: boolean;
  headingAs?: "h2" | "h3";
  className?: string;
  children?: ReactNode;
}) {
  const t = useT(dealHeld);
  const id = useId();
  const reduced = useReducedMotionConfig() === true;
  const [entering] = useState(enter);
  const rise = entering && !reduced;
  const fade = entering && reduced;

  const body = (
    <section
      aria-labelledby={id}
      data-slot="deal-held"
      data-card={card}
      data-role={deal.role}
      data-kind={deal.terms.kind}
      className="surface grid min-w-0 p-6 sm:p-8"
    >
      {withChip && (
        <HeldRise i={0} className="mb-3 justify-self-start">
          <StatusChip kind="deal" status={deal.status} role={deal.role} />
        </HeldRise>
      )}
      <HeldRise i={0}>
        <p data-slot="kepil-holds" className="flex min-w-0 items-center gap-2 text-amount text-ink">
          <Lock aria-hidden className="size-4 shrink-0" />
          <span className="min-w-0">
            {fillTemplate(t("holds"), { amount: <Money zec={deal.funded.zec} size="inherit" /> })}
          </span>
        </p>
      </HeldRise>
      <HeldRise i={1} className="mt-3">
        <Heading id={id} className="text-h2 text-balance break-words">
          {title}
        </Heading>
      </HeldRise>
      {children}
    </section>
  );

  return (
    <RiseOn.Provider value={rise}>
      <motion.div
        data-slot="held-frame"
        data-enter={entering || undefined}
        className={cn("grid min-w-0 gap-3", className)}
        initial={fade ? { opacity: 0 } : false}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.15, ease: "linear" }}
      >
        {body}
        <HeldRise i={RISE_MAX}>
          <DepositLine blocks={deal.spendableInBlocks} confs={spendConfsOf(deal)} className="px-6 sm:px-8" />
        </HeldRise>
      </motion.div>
    </RiseOn.Provider>
  );
}

// ---------- the held card

export function HeldCard(props: HeldPartProps) {
  const { deal, view } = props;
  if (view.card !== "held" && view.card !== "handover") return null;
  // A channel or username sale hands the asset over; `funded` turns into awaiting_transfer in the same server step.
  if (view.transfer) return <HandoverCard {...props} view={{ ...view, card: "handover" }} />;
  if (view.card !== "held") return null;
  return deal.role === "seller" ? <SellerHeld {...props} /> : <BuyerHeld {...props} />;
}

function BuyerHeld({ deal, view, now, enter, withChip, headingAs, className }: HeldPartProps) {
  const t = useT(dealHeld);
  return (
    <HeldFrame deal={deal} card={view.card} title={t("held.buyer.title")} enter={enter} withChip={withChip} headingAs={headingAs} className={className}>
      <HeldRise i={2} className="mt-2">
        <p className="prose-width text-body text-pretty text-ink-2">
          {fillTemplate(t("held.buyer.body"), { deliverBy: <DealDate at={deal.terms.deliverBy} now={now} /> })}
        </p>
      </HeldRise>
    </HeldFrame>
  );
}

function SellerHeld({ deal, view, now, enter, withChip, headingAs, className }: HeldPartProps) {
  const t = useT(dealHeld);
  const date = <DealDate at={deal.terms.deliverBy} now={now} />;
  return (
    <HeldFrame
      deal={deal}
      card={view.card}
      title={fillTemplate(t("held.seller.title"), { deliverBy: date })}
      enter={enter}
      withChip={withChip}
      headingAs={headingAs}
      className={className}
    >
      <HeldRise i={2} className="mt-2">
        <p className="prose-width text-body text-pretty text-ink-2">{fillTemplate(t("held.seller.body"), { deliverBy: date })}</p>
      </HeldRise>
      {view.botStep === "deliver" && (
        <HeldRise i={3} className="mt-4">
          <BotStep step="deliver" role={deal.role} deal={deal} demo={deal.demo === true} />
        </HeldRise>
      )}
    </HeldFrame>
  );
}

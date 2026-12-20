"use client";

// The Kepil deal's state card from "Received" until the money leaves Kepil (flow spec §4.9, W2, W32, W43; job D6).
// Pure: props in, UI out. `view` comes from deriveDeal() (lib/flow/deal-view.ts); the card follows `view.card`:
//
//   received      verified, the payout not sent yet. "Received" (h2) · 8 · "Kepil pays {sellerGets} to the seller
//                 once the deposit has 10 confirmations" (3 on the demo server: spendConfsOf; the seller reads
//                 "Kepil pays you …") · 8 · the W43 line
//                 "Payouts wait until the deposit has 10 confirmations: about {n} more blocks" while the server
//                 gives a count above 0. A payout that is already sent or confirmed adds the payout line below.
//   payout        releasing or refunding. A title that says who Kepil is paying, the amount line (release: the
//                 price minus the 1% fee; refund, W32: what arrived minus the network fee, named only when that
//                 fee is above 0), then one payout line with a status dot, polled every 3 s:
//                   pending    "Payout waiting for 10 confirmations · about {n} blocks" (LiveDot); with no count
//                              yet the count is left out; at 0 blocks "Payout going out now"
//                   sent       "Payout sent · final at 1 confirmation" (LiveDot)
//                   confirmed  "Payout confirmed" (Check); the status moves to released or refunded right after,
//                              so this shows only when a poll lands in between
//                 (refunds read "Refund …"), and the TxidChip with its explorer note once `payout.txid` is set.
//   payoutFailed  W2: any status with `payout.status === "failed"`. "The payout didn't go through" with an
//                 AlertTriangle in the danger colour, "The money is still held by Kepil. The operator sees this and
//                 will retry." and "There is nothing for you to do here." No button for either side.
//
// Any other card renders nothing. Motion: the card arrives with the state card (`rise`, in the screen); a payout
// line whose words change by poll swaps them with the `chip` motion (new words rise 4 px and fade in, 180 ms;
// reduced motion: a 150 ms fade), and the line is a polite live region, because the head's chip doesn't change
// between pending, sent and confirmed. `withChip` repeats the status chip at the top of the card (the kit page).

import { useId, type ReactNode } from "react";
import { AnimatePresence, motion, useReducedMotionConfig } from "motion/react";
import { AlertTriangle, Check } from "lucide-react";
import { Money } from "@/components/primitives/money";
import { LiveDot, StatusChip } from "@/components/primitives/status-chip";
import { TxidChip } from "@/components/primitives/txid-chip";
import type { DealDTO, DealRole } from "@/lib/dto";
import { spendConfsOf, type DealView } from "@/lib/flow/deal-view";
import { plural, useT, type TFunction } from "@/lib/i18n";
import { dealFinal } from "@/lib/i18n/flow/deal-final";
import { fillTemplate } from "@/lib/i18n/flow/pass-status";
import { cn } from "@/lib/utils";

const EASE = [0.2, 0.8, 0.2, 1] as const;

export type PayoutCardView = Pick<DealView, "card" | "key" | "networkFeeZec">;

export interface PayoutCardProps {
  deal: Pick<DealDTO, "role" | "status" | "fee" | "sellerGets" | "funded" | "payout" | "spendableInBlocks" | "testnet"> &
    Partial<Pick<DealDTO, "demo">>;
  view: PayoutCardView;
  /** Show the status chip at the top of the card (the head shows it on the deal page). */
  withChip?: boolean;
  headingAs?: "h2" | "h3";
  className?: string;
}

type PayoutKind = "release" | "refund";
type LineStatus = "pending" | "sent" | "confirmed";

export function PayoutCard(props: PayoutCardProps) {
  switch (props.view.card) {
    case "received":
      return <ReceivedCard {...props} />;
    case "payout":
      return <PayingCard {...props} />;
    case "payoutFailed":
      return <FailedCard {...props} />;
    default:
      return null;
  }
}

/** Release or refund: the payout row's own kind, else what the status says. */
function kindOf(deal: PayoutCardProps["deal"]): PayoutKind {
  return deal.payout?.kind ?? (deal.status === "refunding" || deal.status === "refunded" ? "refund" : "release");
}

/** A whole number of blocks, or null when the server sent none. */
function blocksOf(n: number | null): number | null {
  return typeof n === "number" && Number.isFinite(n) ? Math.max(0, Math.floor(n)) : null;
}

/** "block" / "blocks" (RU: «блока», «блоков») for this count. */
function blockWord(t: TFunction<(typeof dealFinal)["en"]>, n: number): string {
  return plural(t.lang, n, {
    one: t("payout.word.one"),
    few: t("payout.word.few"),
    many: t("payout.word.many"),
    other: t("payout.word.other"),
  });
}

/** The card frame every state shares: a solid card, the optional chip, the heading. */
function Frame({
  card,
  kind,
  title,
  icon,
  chip,
  headingAs: Heading = "h2",
  className,
  children,
}: {
  card: DealView["card"];
  kind?: PayoutKind;
  title: string;
  icon?: ReactNode;
  chip?: ReactNode;
  headingAs?: "h2" | "h3";
  className?: string;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section aria-labelledby={id} data-slot="payout-card" data-card={card} data-kind={kind} className={cn("surface grid min-w-0 p-6 sm:p-8", className)}>
      {chip && <div className="mb-3 justify-self-start">{chip}</div>}
      <div className="flex min-w-0 items-start gap-2.5">
        {icon}
        <Heading id={id} className="min-w-0 text-h2 text-balance break-words">
          {title}
        </Heading>
      </div>
      {children}
    </section>
  );
}

// ---------- received (§4.9)

function ReceivedCard({ deal, view, withChip = false, headingAs, className }: PayoutCardProps) {
  const t = useT(dealFinal);
  const n = blocksOf(deal.spendableInBlocks);
  const amount = <Money zec={deal.sellerGets.zec} size="inherit" />;
  const confs = spendConfsOf(deal);
  const body = t(deal.role === "seller" ? "received.bodySeller" : "received.bodyBuyer", { confs });
  const p = deal.payout;
  const showLine = p !== null && p.status !== "pending" && p.status !== "failed";
  return (
    <Frame
      card="received"
      kind="release"
      title={t("received.title")}
      chip={withChip ? <StatusChip kind="deal" status={view.key} role={deal.role} /> : null}
      headingAs={headingAs}
      className={className}
    >
      <p className="mt-2 prose-width text-body text-pretty text-ink-2">{fillTemplate(body, { amount })}</p>
      {n !== null && n > 0 && (
        <p data-slot="payout-blocks" className="mt-2 prose-width text-small text-pretty tabular-nums">
          {t("received.blocks", { n, word: blockWord(t, n), confs })}
        </p>
      )}
      {showLine && (
        <PayoutBlock kind={kindOf(deal)} status={p.status as LineStatus} blocks={n} confs={confs} txid={p.txid} testnet={deal.testnet} />
      )}
    </Frame>
  );
}

// ---------- payout: releasing, refunding (§4.9)

function payingTitle(kind: PayoutKind, role: DealRole) {
  if (kind === "release") return role === "seller" ? "payout.title.releaseSeller" : "payout.title.releaseBuyer";
  return role === "buyer" ? "payout.title.refundBuyer" : "payout.title.refundSeller";
}

function PayingCard({ deal, view, withChip = false, headingAs, className }: PayoutCardProps) {
  const t = useT(dealFinal);
  const kind = kindOf(deal);
  const p = deal.payout;
  const status: LineStatus = p && p.status !== "failed" ? p.status : "pending";
  const n = blocksOf(deal.spendableInBlocks);

  let amountLine: ReactNode;
  if (kind === "release") {
    const amount = <Money zec={p?.zec ?? deal.sellerGets.zec} size="inherit" />;
    const fee = <Money zec={deal.fee.zec} size="inherit" />;
    amountLine = fillTemplate(t(deal.role === "seller" ? "payout.amount.releaseSeller" : "payout.amount.releaseBuyer"), { amount, fee });
  } else {
    const amount = <Money zec={p?.zec ?? deal.funded.zec} size="inherit" />;
    amountLine = view.networkFeeZec
      ? fillTemplate(t("payout.amount.refundFee"), { amount, fee: <Money zec={view.networkFeeZec} size="inherit" /> })
      : fillTemplate(t("payout.amount.refundAll"), { amount });
  }

  return (
    <Frame
      card="payout"
      kind={kind}
      title={t(payingTitle(kind, deal.role))}
      chip={withChip ? <StatusChip kind="deal" status={view.key} role={deal.role} /> : null}
      headingAs={headingAs}
      className={className}
    >
      <p data-slot="payout-amount" data-fee={kind === "refund" ? (view.networkFeeZec ?? "0") : undefined} className="mt-2 prose-width text-body text-pretty text-ink-2">
        {amountLine}
      </p>
      <PayoutBlock kind={kind} status={status} blocks={n} confs={spendConfsOf(deal)} txid={p?.txid ?? null} testnet={deal.testnet} />
    </Frame>
  );
}

/** The payout line under a hairline, then the TxidChip (with its explorer note) once there is a txid. */
function PayoutBlock({
  kind,
  status,
  blocks,
  confs,
  txid,
  testnet,
}: {
  kind: PayoutKind;
  status: LineStatus;
  blocks: number | null;
  /** The deposit confirmations the payout waits for (spendConfsOf). */
  confs: number;
  txid: string | null;
  testnet: boolean;
}) {
  return (
    <div className="mt-5 grid min-w-0 gap-3 border-t border-stroke pt-4">
      <PayoutLine kind={kind} status={status} blocks={blocks} confs={confs} />
      {txid && <TxidChip txid={txid} network={testnet ? "testnet" : "mainnet"} />}
    </div>
  );
}

/** One line, text-body, with a status dot (§4.9 table). Its words swap with the `chip` motion when a poll changes them. */
function PayoutLine({ kind, status, blocks, confs }: { kind: PayoutKind; status: LineStatus; blocks: number | null; confs: number }) {
  const t = useT(dealFinal);
  const reduced = useReducedMotionConfig() === true;
  let text: string;
  if (status === "pending") {
    if (blocks === null) text = t(`payout.${kind}.pendingNoCount`, { confs });
    else if (blocks === 0) text = t(`payout.${kind}.ready`);
    else text = t(`payout.${kind}.pending`, { n: blocks, word: blockWord(t, blocks), confs });
  } else text = t(`payout.${kind}.${status}`);
  const ms = reduced ? 0.15 : 0.18;

  return (
    <p data-slot="payout-line" data-status={status} className="relative flex min-w-0 items-start gap-2.5 text-body text-ink tabular-nums">
      <span role="status" aria-live="polite" aria-atomic="true" className="sr-only">
        {text}
      </span>
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span
          key={text}
          aria-hidden
          className="flex min-w-0 items-start gap-2.5"
          initial={reduced ? { opacity: 0 } : { opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0, transition: { duration: ms, ease: EASE } }}
          exit={{ opacity: 0, transition: { duration: ms, ease: EASE } }}
        >
          {/* the dot or check sits on the first line's middle */}
          <span className="inline-flex h-[1.55em] w-4 shrink-0 items-center justify-center">
            {status === "confirmed" ? <Check className="size-4" /> : <LiveDot className="size-2" />}
          </span>
          <span className="min-w-0 text-pretty">{text}</span>
        </motion.span>
      </AnimatePresence>
    </p>
  );
}

// ---------- payout failed (§4.9, W2)

function FailedCard({ deal, view, withChip = false, headingAs, className }: PayoutCardProps) {
  const t = useT(dealFinal);
  const kind = kindOf(deal);
  return (
    <Frame
      card="payoutFailed"
      kind={kind}
      title={t(kind === "refund" ? "failed.titleRefund" : "failed.titleRelease")}
      icon={
        <span aria-hidden className="inline-flex h-[1.25em] shrink-0 items-center text-h2 text-danger">
          <AlertTriangle className="size-5" />
        </span>
      }
      chip={withChip ? <StatusChip kind="deal" status={view.key} role={deal.role} /> : null}
      headingAs={headingAs}
      className={className}
    >
      <p className="mt-2 prose-width text-body text-pretty text-ink-2">{t(kind === "refund" ? "failed.bodyRefund" : "failed.bodyRelease")}</p>
      <p className="mt-2 prose-width text-small text-pretty">{t("failed.nothing")}</p>
    </Frame>
  );
}

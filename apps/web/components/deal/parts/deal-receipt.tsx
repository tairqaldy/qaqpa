"use client";

// The receipt under a released or refunded Kepil deal (flow spec §4.10, R17; job D6). Pure: props in, UI out.
// A ReceiptCard (components/primitives/receipt-card.tsx): the title "Receipt", then the rows in the spec's order. The
// card's own AmountHero is hidden here: the final card right above already shows the amount (as the gold hero for the
// side the money went to, D3, or in its sentence), and the "Paid to the seller" / "Refunded" row states it again, so a
// second 56 px amount would only repeat it and dim the one gold moment. Rows:
//
//   Deal            Kepil #{id}
//   What            terms.what
//   Price           {price} {unit}
//   (Arrived in Kepil, refund only, when what arrived differs from the price)
//   Kepil fee (1%)  release: {fee} {unit}. Refund: "Not taken on a refund" (startRefund sends what arrived minus
//                   the network fee and keeps no 1% fee), then "Network fee {fee} {unit}" when that is above 0 (W32)
//   Paid to the seller {sellerGets} {unit}   or   Refunded {payout.zec} {unit}
//   Date            the time of the `released` or `refunded` event, with its year (a record)
//   Transaction     TxidChip (on paper: the full 64-character txid in mono; a demo server's simulated txid adds
//                   "Simulated, not on chain", as the chip does on screen, so a demo receipt never reads as real)
//   Network         Zcash testnet
//
// Footer: "Made from the Qaqpa server's records. Kepil is a custodial testnet service." and, for a real txid, the
// explorer note. "Save as PDF" prints this receipt alone, black on white (ReceiptCard's print rules). A row the
// DTO has nothing for (no event, no txid) is left out rather than shown empty. Any other status renders nothing.

import type { ReactNode } from "react";
import { Money } from "@/components/primitives/money";
import { ReceiptCard, type ReceiptRow } from "@/components/primitives/receipt-card";
import { TxidChip, TxidNote } from "@/components/primitives/txid-chip";
import type { DealDTO, DealEventDTO, DealEventType } from "@/lib/dto";
import { isRealTxid } from "@/lib/explorer";
import type { DealView } from "@/lib/flow/deal-view";
import { zecToZat } from "@/lib/flow/status";
import { clockDateTime } from "@/lib/flow/time";
import { useT } from "@/lib/i18n";
import { dealFinal } from "@/lib/i18n/flow/deal-final";
import { live } from "@/lib/i18n/flow/live";
import { cn } from "@/lib/utils";

/** clockDateTime prints the year when `now` is in another year; a receipt always prints it. */
const ALWAYS_WITH_YEAR = 0;

export interface DealReceiptProps {
  deal: Pick<DealDTO, "id" | "status" | "terms" | "price" | "fee" | "sellerGets" | "funded" | "payout" | "timeline" | "testnet">;
  view: Pick<DealView, "networkFeeZec">;
  titleAs?: "h2" | "h3" | "h4";
  className?: string;
}

function latest(timeline: readonly DealEventDTO[], types: readonly DealEventType[]): DealEventDTO | null {
  for (let i = timeline.length - 1; i >= 0; i--) if (types.includes(timeline[i].type)) return timeline[i];
  return null;
}

const sameAmount = (a: string, b: string) => {
  const x = zecToZat(a);
  const y = zecToZat(b);
  return x !== null && y !== null ? x === y : a === b;
};

export function DealReceipt({ deal, view, titleAs = "h3", className }: DealReceiptProps) {
  const t = useT(dealFinal);
  const tl = useT(live);
  if (deal.status !== "released" && deal.status !== "refunded") return null;
  const release = deal.status === "released";
  const money = (zec: string): ReactNode => <Money zec={zec} size="inherit" />;

  const amount = release ? deal.sellerGets.zec : (deal.payout?.zec ?? deal.funded.zec);
  const final = latest(deal.timeline, [release ? "released" : "refunded"]);
  const sent = latest(deal.timeline, [release ? "release_sent" : "refund_sent"]);
  const txid = deal.payout?.txid ?? final?.txid ?? sent?.txid ?? null;
  const network = deal.testnet ? "testnet" : "mainnet";

  const rows: ReceiptRow[] = [
    { label: t("receipt.rows.deal"), value: t("receipt.rows.dealValue", { id: deal.id }) },
    { label: t("receipt.rows.what"), value: <span className="[overflow-wrap:anywhere]">{deal.terms.what}</span> },
    { label: t("receipt.rows.price"), value: money(deal.price.zec) },
  ];
  if (release) {
    rows.push({ label: t("receipt.rows.fee"), value: money(deal.fee.zec) });
  } else {
    if (!sameAmount(deal.funded.zec, deal.price.zec)) rows.push({ label: t("receipt.rows.arrived"), value: money(deal.funded.zec) });
    rows.push({ label: t("receipt.rows.fee"), value: t("receipt.rows.feeNone") });
    if (view.networkFeeZec) rows.push({ label: t("receipt.rows.networkFee"), value: money(view.networkFeeZec) });
  }
  rows.push({ label: t(release ? "receipt.rows.paid" : "receipt.rows.refunded"), value: money(amount) });
  if (final) {
    rows.push({
      label: t("receipt.rows.date"),
      value: <span className="whitespace-nowrap">{clockDateTime(final.at, t.lang, ALWAYS_WITH_YEAR)}</span>,
    });
  }
  if (txid) {
    rows.push({
      label: t("receipt.rows.tx"),
      // The short txid stays on one line in the narrow value column (its "…" is a break opportunity otherwise).
      value: <TxidChip txid={txid} network={network} note={false} className="justify-items-end [&_[title]]:whitespace-nowrap" />,
      printValue: (
        <>
          <span className="font-mono text-small break-all">{txid}</span>
          {!isRealTxid(txid) && <span data-slot="receipt-simulated" className="text-small">{` · ${tl("txid.simulated")}`}</span>}
        </>
      ),
    });
  }
  rows.push({ label: t("receipt.rows.network"), value: t(`receipt.network.${network}`) });

  return (
    <div data-slot="deal-receipt" data-kind={release ? "release" : "refund"} className="min-w-0">
      <ReceiptCard
        title={t("receipt.title")}
        titleAs={titleAs}
        amount={{ zec: amount, confirmed: false, label: t(release ? "receipt.amountRelease" : "receipt.amountRefund") }}
        rows={rows}
        footer={
          <>
            <p className="prose-width text-pretty">{t(`receipt.footer.${network}`)}</p>
            {txid && isRealTxid(txid) && <TxidNote />}
          </>
        }
        printLabel={t("receipt.print")}
        // The amount row carries the figure (see above); the hero would be its third copy on the page.
        className={cn("[&_[data-slot=amount-hero]]:hidden", className)}
      />
    </div>
  );
}

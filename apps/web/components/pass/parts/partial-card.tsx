"use client";

// The pass page's "Partly paid" card (flow spec §3.7, R12, `card: "partial"`; job P2). Pure: props in, UI out.
// A solid card (radius 20, padding 24 / 32) around the PayPanel:
//   [chip "Partly paid"] · "Still to pay" {remaining.zec} {unit} (no tenge line) · "Price held · 29:41" ·
//   12 · PartialBar "Paid {paid} of {total} {unit}" · 16 · "Pay the rest · {remaining} {unit}" → remaining.uri ·
//   the same address · the QR button (remaining.uri) · 16 · the credit note.
// The bar's share is paid / (paid + remaining), counted in zatoshi. `paidZec` is the view model's sum of the
// payments (§3.2); without it the card sums `pass.payments` itself. The head of the pass page already shows
// the status chip; `withChip` repeats it at the top of the card (the kit page, or a card shown on its own).

import type { PassDTO } from "@/lib/dto";
import { formatZec } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { passPay } from "@/lib/i18n/flow/pass-pay";
import { cn } from "@/lib/utils";
import { useCoinUnit } from "@/components/primitives/network";
import { PartialBar, PayPanel, PriceFooter, zatToZecString, zecToZat } from "@/components/primitives/pay-panel";
import { StatusChip } from "@/components/primitives/status-chip";

export interface PartialCardProps {
  pass: PassDTO;
  /** The price hold reached 0:00 (called once per quote). */
  onQuoteExpire: () => void;
  /** The sum of the payments so far (PassView.paidZec); default: summed from `pass.payments`. */
  paidZec?: string;
  /** Controlled clock in ms (previews). */
  now?: number;
  layoutId?: string;
  /** Show the "Partly paid" chip at the top of the card. */
  withChip?: boolean;
  className?: string;
}

export function PartialCard({ pass, onQuoteExpire, paidZec, now, layoutId = "pass-amount", withChip = false, className }: PartialCardProps) {
  const t = useT(passPay);
  const unit = useCoinUnit();
  // `remaining` is set whenever the status is partial; the quote is only a fallback for a malformed DTO.
  const remaining = pass.remaining ?? { zec: pass.quote.zec, uri: pass.quote.uri };
  const paid = paidZec ?? zatToZecString(pass.payments.reduce((sum, p) => sum + zecToZat(p.zec), BigInt(0)));
  const total = zatToZecString(zecToZat(paid) + zecToZat(remaining.zec));

  return (
    <div data-slot="partial-card" className={cn("surface grid gap-4 rounded-card p-6 md:p-8", className)}>
      {withChip && <StatusChip kind="pass" status="partial" />}
      <PayPanel
        title={t("partial.title")}
        label={t("partial.label")}
        zec={remaining.zec}
        footer={<PriceFooter expiresAt={pass.quote.expiresAt} onExpire={onQuoteExpire} now={now} />}
        uri={remaining.uri}
        address={pass.address}
        addressNote={t("pay.addressNote")}
        layoutId={layoutId}
        extra={<PartialBar paid={paid} total={total} />}
        buttonLabel={t("partial.button", { amount: formatZec(remaining.zec), unit })}
      />
      <p className="text-small text-pretty">{t("partial.note")}</p>
    </div>
  );
}

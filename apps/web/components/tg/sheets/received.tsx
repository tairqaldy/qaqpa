"use client";

// "Release the money?" sheet: the confirm step of "Received, all good", the one action that can't be undone (it
// releases the escrow to the seller). On Telegram 6.2+ the native showConfirm window asks instead; this sheet is
// for older clients and the /styleguide/tg frames. The action is Telegram's MainButton ("Release to seller").

import type { ReactNode } from "react";
import { AlertTriangle } from "lucide-react";
import { Money } from "@/components/primitives/money";
import { Tray } from "@/components/primitives/tray";
import { useT } from "@/lib/i18n";
import { tg } from "@/lib/i18n/tg";

export function ReceivedSheet({
  open,
  onOpenChange,
  dealId,
  sellerGets,
  message,
  footer,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  dealId: number;
  /** ZEC the seller receives (the price minus Kepil's fee). */
  sellerGets: string;
  /** "Release 0.0297 TAZ to the seller? You can't undo this.": the same words as the native window. */
  message: string;
  /** The action in the page where Telegram draws no MainButton (a plain browser). */
  footer?: ReactNode;
}) {
  const t = useT(tg);
  return (
    <Tray open={open} onOpenChange={onOpenChange} title={t("sheets.received.title")} footer={footer}>
      <div className="grid gap-4 pt-1 pb-3">
        <div className="surface grid gap-1 rounded-card p-4">
          <span className="text-small text-ink-2">
            {t("deal.title", { id: dealId })} · {t("deal.terms.sellerGets")}
          </span>
          <Money zec={sellerGets} size="lg" className="text-ink" />
        </div>
        <p className="grid grid-cols-[1rem_minmax(0,1fr)] items-start gap-2.5 rounded-control border border-stroke-strong p-3.5 text-body text-pretty text-ink">
          <AlertTriangle aria-hidden className="mt-1 size-4 shrink-0" />
          <span className="grid gap-1">
            <span className="font-medium">{message}</span>
            <span className="text-small text-ink-2">{t("sheets.received.note")}</span>
          </span>
        </p>
      </div>
    </Tray>
  );
}

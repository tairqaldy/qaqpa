"use client";

// A pass's payments in the Mini App's own list style (ListGroup: the 12 px label over one card). One row per
// payment, oldest first: a check once it has 1 confirmation (the ring only while it is seen), the time, the word,
// and the amount over "≈ 2 000 ₸". A payment from a transparent address adds the warning line under its row
// (docs/privacy.md, Known limits). Words come from the web pass page's dictionary, so both say the same thing.
// Nothing when there are no payments. Pure: props in, UI out.

import { AlertCircle, Check } from "lucide-react";
import { ConfirmRing } from "@/components/primitives/confirm-ring";
import { Money, Tenge } from "@/components/primitives/money";
import { clockDateTime } from "@/lib/flow/time";
import { useT } from "@/lib/i18n";
import { passInfo } from "@/lib/i18n/flow/pass-info";
import type { TgPaymentDTO } from "@/lib/tg/types";
import { cn } from "@/lib/utils";
import { ListGroup } from "./list-row";

function oldestFirst(list: readonly TgPaymentDTO[]): TgPaymentDTO[] {
  return list
    .map((p, i) => ({ p, i, t: Date.parse(p.at) }))
    .sort((a, b) => (Number.isFinite(a.t) && Number.isFinite(b.t) && a.t !== b.t ? a.t - b.t : a.i - b.i))
    .map((x) => x.p);
}

export function PaymentsList({ payments, now }: { payments: readonly TgPaymentDTO[]; now: number }) {
  const t = useT(passInfo);
  if (payments.length === 0) return null;
  return (
    <ListGroup id="tg-payments" label={t("payments.title")}>
      {oldestFirst(payments).map((p, i) => {
        const confirmed = p.confirmations >= 1;
        return (
          <li key={`${p.at}:${p.zec}:${i}`} data-confirmations={p.confirmations} className="grid min-w-0 gap-2 px-4 py-3">
            <div className="flex min-w-0 items-center gap-3">
              <span aria-hidden className="grid size-7 shrink-0 place-items-center">
                {confirmed ? (
                  <span className="glass-strong grid size-7 place-items-center rounded-full text-ink">
                    <Check className="size-3.5" strokeWidth={2.25} />
                  </span>
                ) : (
                  <ConfirmRing have={0} need={1} size={20} />
                )}
              </span>
              <span className="grid min-w-0 flex-1 gap-0.5">
                <time dateTime={p.at} className="truncate text-body text-ink tabular-nums">
                  {clockDateTime(p.at, t.lang, now)}
                </time>
                <span className={cn("text-small", confirmed ? "text-ink-2" : "text-ink")}>
                  {t(confirmed ? "payments.confirmed" : "payments.seen")}
                  {p.simulated && <span className="text-ink-2"> · {t("payments.simulated")}</span>}
                </span>
              </span>
              <span className="grid shrink-0 justify-items-end gap-0.5 text-right">
                <Money zec={p.zec} size="sm" className="text-ink" />
                <Tenge kzt={p.kzt} approx className="text-small text-ink-2" />
              </span>
            </div>
            {p.transparent === true && (
              <p className="flex items-start gap-1.5 pl-10 text-small text-pretty text-ink">
                <AlertCircle aria-hidden className="mt-[0.2em] size-3.5 shrink-0" />
                <span className="min-w-0">{t("payments.transparent")}</span>
              </p>
            )}
          </li>
        );
      })}
    </ListGroup>
  );
}

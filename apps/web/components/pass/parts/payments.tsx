"use client";

// The pass page's payments receipt (flow spec §3.14, §3.13; job P4). Pure: props in, UI out.
//   "Payments" (h2 in the text-h3 step) · one row per payment, oldest first (the API's order; sorted again by
//   time so a reordered list still reads oldest first) · [the §3.13 credit line].
// A row: left the time ("19 Dec, 16:31", Almaty) and, for a demo payment, a neutral "Simulated" chip; right the
// amount (text-amount, the unit in text-2) over "≈ 2 000 ₸" (hidden when the rate is missing) and under them a
// 20 px mark with "Confirmed" (≥ 1) or "Seen" (0): Seen is the hollow ConfirmRing 0 of 1; Confirmed is a filled
// disc with a check (a full 1-of-1 ring at 20 px read as an empty radio button, told apart only by its stroke's
// brightness). A row that confirms while the page is open swaps the ring for the disc (scale 0.6 → 1 and a fade,
// 180 ms; reduced motion: a 150 ms fade). A payment the
// server marked as coming from a transparent address adds one attention line under the row (docs/privacy.md,
// Known limits): that sender and amount are public on the chain. No txids: the PassDTO has none, and the pass
// flow never shows them. Rows are hairline-separated, with no card around them: the state card above stays the
// page's one panel. Frequent data: nothing animates when a poll adds a row; only the mark of a row that confirms.
// Not rendered at all when there are no payments (§7.2).
// Also exported: LateRateNote, the §3.13 line the pass screen puts under the Partly paid card.

import { useId, useState } from "react";
import { AnimatePresence, motion, useReducedMotionConfig } from "motion/react";
import { AlertCircle, Check } from "lucide-react";
import { ConfirmRing } from "@/components/primitives/confirm-ring";
import { Money, Tenge } from "@/components/primitives/money";
import { StatusChip } from "@/components/primitives/status-chip";
import type { PaymentDTO } from "@/lib/dto";
import type { PassNote } from "@/lib/flow/pass-view";
import { clockDateTime } from "@/lib/flow/time";
import { useT } from "@/lib/i18n";
import { passInfo } from "@/lib/i18n/flow/pass-info";
import { cn } from "@/lib/utils";

export interface PaymentsProps {
  payments: readonly PaymentDTO[];
  /** PassView.note: "credit" adds the §3.13 line under the rows; anything else adds nothing here. */
  note?: PassNote | null;
  /** A frozen clock (ms) for fixtures: decides whether a date needs its year. */
  now?: number;
  headingAs?: "h2" | "h3";
  className?: string;
}

/** Oldest first; payments with the same (or an unreadable) time keep the API's order. */
function oldestFirst(list: readonly PaymentDTO[]): PaymentDTO[] {
  return list
    .map((p, i) => ({ p, i, t: Date.parse(p.at) }))
    .sort((a, b) => (Number.isFinite(a.t) && Number.isFinite(b.t) && a.t !== b.t ? a.t - b.t : a.i - b.i))
    .map((x) => x.p);
}

export function Payments({ payments, note = null, now, headingAs: Heading = "h2", className }: PaymentsProps) {
  const t = useT(passInfo);
  const id = useId();
  const [mountNow] = useState(() => Date.now());
  if (payments.length === 0) return null;
  const clock = now ?? mountNow;
  const rows = oldestFirst(payments);

  return (
    <section aria-labelledby={id} data-slot="pass-payments" className={cn("grid min-w-0 gap-3", className)}>
      <Heading id={id} className="text-h3">
        {t("payments.title")}
      </Heading>
      <ol className="grid min-w-0 divide-y divide-stroke border-y border-stroke">
        {rows.map((p, i) => {
          const confirmed = p.confirmations >= 1;
          return (
            <li
              key={`${p.at}:${p.zec}:${i}`}
              data-slot="payment"
              data-confirmations={p.confirmations}
              data-simulated={p.simulated || undefined}
              className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-2 py-3"
            >
              <div className="grid min-w-0 content-start justify-items-start gap-1">
                <time dateTime={p.at} className="text-body tabular-nums">
                  {clockDateTime(p.at, t.lang, clock)}
                </time>
                <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5">
                  <span className="inline-flex items-center gap-1.5 text-small whitespace-nowrap">
                    {/* The word says it; the ring is the picture of it, so it is hidden from screen readers. */}
                    <ConfirmMark confirmed={confirmed} />
                    <span className={cn(confirmed ? "text-ink-2" : "text-ink")}>
                      {t(confirmed ? "payments.confirmed" : "payments.seen")}
                    </span>
                  </span>
                  {p.simulated && <StatusChip tone="neutral" label={t("payments.simulated")} />}
                </div>
              </div>
              <div className="grid content-start justify-items-end gap-1 text-right">
                <Money zec={p.zec} size="md" className="text-ink" />
                <Tenge kzt={p.kzt} approx className="text-small" />
              </div>
              {p.transparent === true && (
                <p data-slot="payment-transparent" className="col-span-2 flex items-start gap-1.5 text-small text-ink">
                  <AlertCircle aria-hidden className="mt-0.5 size-3.5 shrink-0" />
                  <span className="min-w-0">{t("payments.transparent")}</span>
                </p>
              )}
            </li>
          );
        })}
      </ol>
      {note === "credit" && (
        <p data-slot="payments-credit" className="prose-width text-small">
          {t("payments.credit")}
        </p>
      )}
    </section>
  );
}

const EASE = [0.2, 0.8, 0.2, 1] as const;

/** Seen: the hollow 0-of-1 ring. Confirmed: a filled disc with a check. Decoration: the word next to it says it. */
function ConfirmMark({ confirmed }: { confirmed: boolean }) {
  const reduced = useReducedMotionConfig() === true;
  return (
    <span aria-hidden data-slot="confirm-mark" data-confirmed={confirmed || undefined} className="grid size-5 shrink-0 place-items-center">
      <AnimatePresence initial={false}>
        {confirmed ? (
          <motion.span
            key="confirmed"
            className="col-start-1 row-start-1 grid size-5 place-items-center rounded-full bg-ink text-ink-inverse"
            initial={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.6 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={reduced ? { duration: 0.15, ease: "linear" } : { duration: 0.18, ease: EASE }}
          >
            <Check className="size-3" strokeWidth={3} />
          </motion.span>
        ) : (
          <motion.span
            key="seen"
            className="col-start-1 row-start-1 inline-flex"
            exit={{ opacity: 0 }}
            transition={{ duration: reduced ? 0.15 : 0.18, ease: "linear" }}
          >
            <ConfirmRing have={0} need={1} size={20} />
          </motion.span>
        )}
      </AnimatePresence>
    </span>
  );
}

/**
 * §3.13: the line under the Partly paid card when a payment arrived short (PassView.note === "lateRate"):
 * "A payment that arrives after the price hold is valued at that day's rate." text-small, text-2.
 */
export function LateRateNote({ className }: { className?: string }) {
  const t = useT(passInfo);
  return (
    <p data-slot="late-rate-note" className={cn("prose-width text-small", className)}>
      {t("notes.lateRate")}
    </p>
  );
}

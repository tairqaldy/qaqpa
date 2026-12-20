"use client";

// Three plain lines of the pass page, in the attention style of the forget tray's notes (white text on glass-strong,
// AlertCircle; no hue):
//   TransparentNotice  once near the top while the pass gives access, when a payment came from a transparent address
//                      (PaymentDTO.transparent, G24). Each such payment row says it too (payments.tsx); the bot DMs the
//                      same warning once per pass.
//   PausedNotice       a quote answered 409 (packages/core/src/passes.ts PLAN_PAUSED): the channel no longer sells
//                      passes. Shown in the pay or partial card's place, in the renew tray and on a member card in
//                      Renew's place, with no retry.
//   QuoteError         a quote that failed otherwise (429, 500, no connection): the old amount and period stay, and
//                      this line under the period control says why the pick didn't take.

import { useEffect, useRef, type ReactNode, type Ref } from "react";
import { AlertCircle } from "lucide-react";
import { REQUEST_ERROR_KEY, type RequestError } from "@/lib/flow/pass-view";
import { useT } from "@/lib/i18n";
import { common } from "@/lib/i18n/common";
import { passInfo } from "@/lib/i18n/flow/pass-info";
import { passPay } from "@/lib/i18n/flow/pass-pay";
import { cn } from "@/lib/utils";

function Notice({
  slot,
  role,
  ref,
  tabIndex,
  className,
  children,
}: {
  slot: string;
  role?: "status" | "alert";
  ref?: Ref<HTMLParagraphElement>;
  tabIndex?: number;
  className?: string;
  children: ReactNode;
}) {
  return (
    <p
      ref={ref}
      data-slot={slot}
      role={role}
      tabIndex={tabIndex}
      className={cn(
        "grid grid-cols-[0.875rem_minmax(0,1fr)] items-start gap-2 rounded-control border border-stroke-strong bg-glass-strong p-3 text-left text-small text-pretty text-ink outline-none",
        className,
      )}
    >
      <AlertCircle aria-hidden className="mt-[0.2rem] size-3.5 shrink-0" />
      <span>{children}</span>
    </p>
  );
}

export function TransparentNotice({ className }: { className?: string }) {
  const t = useT(passInfo);
  return (
    <Notice slot="transparent-notice" className={className}>
      {t("notes.transparent")}
    </Notice>
  );
}

/**
 * Announced (role="status"): it appears in answer to a period pick, the price hold's end or the renew tray opening.
 * `takeFocus`, on mount, keeps the keyboard on the page when the line takes a control's place:
 *   "fromCard"  in a state card's place, when focus was in the card it replaces (the period control, the hold):
 *               focus is still in that leaving card, or was given up (a control disabled for the wait)
 *   "ifLost"    in Renew's place after the renew tray: focus was on Renew, now gone (focus is on <body>)
 */
export function PausedNotice({ takeFocus, className }: { takeFocus?: "fromCard" | "ifLost"; className?: string }) {
  const t = useT(passPay);
  const ref = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || !takeFocus) return;
    const a = document.activeElement;
    const lost = !a || a === document.body;
    // The pass page's state cards each sit in a [data-frame]; the leaving one keeps focus until it unmounts.
    const frame = a?.closest("[data-frame]");
    const inOldCard = !!frame && !frame.contains(el);
    if (lost || (takeFocus === "fromCard" && inOldCard)) el.focus({ preventScroll: true });
  }, [takeFocus]);
  return (
    <Notice ref={ref} slot="plan-paused" role="status" tabIndex={takeFocus ? -1 : undefined} className={className}>
      {t("paused")}
    </Notice>
  );
}

/** A failed quote, from the pass page (`quoteError`). Announced on mount; the screen remounts it for each new failure. */
export interface QuoteFailure {
  kind: RequestError;
  /** Counts the failures, as the line's key: the same error twice is announced twice. */
  n: number;
}

/**
 * A quote that failed for a reason other than a paused plan: the period control went back to the period on screen
 * and the amount stayed, so this says why ("Too many tries. Wait a minute and try again.", the connection, or the
 * generic line). Under the period control of the pay card and the renew tray; gone once a quote lands.
 */
export function QuoteError({ error, className }: { error: RequestError; className?: string }) {
  const tc = useT(common);
  return (
    <Notice slot="quote-error" role="alert" className={className}>
      {tc(REQUEST_ERROR_KEY[error])}
    </Notice>
  );
}

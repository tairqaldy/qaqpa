"use client";

// Demo controls on the pass page (README "Judge quick start": open the pass link and press "Simulate payment").
// Only when the server runs in demo mode (`pass.demo === true`, or the mock server): there it pays from an in-memory
// wallet, so the page can stand in for the wallet. The pass screen decides (`demo`); on a live server nothing renders.
//
// A solid card, radius 20, padding 20, under the state card (the same shape as the deal page's DemoActions):
//   "Demo controls" (text-label) · "Demo only: no real payment is made. …" (text-small)
//   secondary "Simulate payment" (StatefulButton) · ghost "Simulate underpayment" (half of what is owed: the demo
//   server gets it as the `zec` of POST /api/demo/simulate, the mock server as the fraction; the pass turns partial)
// While a payment is on the network (seen) or the pass is already paid, the card hides: another simulated payment
// would only overpay. `renewal`: the renew tray's copy of the card (an active, grace or expired pass), which pays the
// tray's quote (the pass's latest) and offers no underpayment; the tray hides it once the payment is seen.
// `onSimulate(fraction)` posts and resolves once the page has read the pass again; a failure shows one line under
// the buttons (white text, AlertCircle; never red: nothing is lost).

import { useId, useState } from "react";
import { AlertCircle, FlaskConical } from "lucide-react";
import { StatefulButton } from "@/components/primitives/stateful-button";
import type { PassDTO } from "@/lib/dto";
import { useT } from "@/lib/i18n";
import { common } from "@/lib/i18n/common";
import { passPay } from "@/lib/i18n/flow/pass-pay";
import { cn } from "@/lib/utils";

/** The statuses a simulated payment can move on: nothing paid yet, or paid in part. */
export const PAYABLE: ReadonlySet<PassDTO["status"]> = new Set(["awaiting", "partial"]);

export interface DemoPayProps {
  /** The pass page's card: shown while the pass waits for money (PAYABLE). Not needed with `renewal`. */
  pass?: Pick<PassDTO, "status">;
  /** The renew tray's card: shown whatever the status, "Simulate payment" only. */
  renewal?: boolean;
  /** A new quote is on its way (the tray's period pick): wait for it, so the payment matches the amount shown. */
  disabled?: boolean;
  /** Post a simulated payment (1 = what is owed in full; 0.5 = half of it) and read the pass again. */
  onSimulate?: (fraction: number) => Promise<void>;
  /** Offer "Simulate underpayment" (the demo server and the mock server both take a part payment). */
  underpay?: boolean;
  className?: string;
}

export function DemoPay({ pass, renewal = false, disabled = false, onSimulate, underpay = false, className }: DemoPayProps) {
  const t = useT(passPay);
  const tc = useT(common);
  const id = useId();
  const [failed, setFailed] = useState<"network" | "generic" | null>(null);
  if (!renewal && (!pass || !PAYABLE.has(pass.status))) return null;

  const run = (fraction: number) => async () => {
    setFailed(null);
    await onSimulate?.(fraction);
  };
  const fail = (e: unknown) => {
    const status = (e as { status?: unknown } | null)?.status;
    setFailed(status === 0 || e instanceof TypeError ? "network" : "generic");
  };

  return (
    <section data-slot="demo-pay" aria-labelledby={`${id}-title`} className={cn("surface grid min-w-0 gap-4 rounded-card p-5 text-ink", className)}>
      <div className="grid gap-1">
        <h2 id={`${id}-title`} className="text-label">
          {t("demo.title")}
        </h2>
        <p className="text-small text-pretty">{t("demo.line")}</p>
      </div>
      <div className="flex min-w-0 flex-col gap-3 min-[480px]:flex-row min-[480px]:flex-wrap min-[480px]:items-center">
        <StatefulButton
          type="button"
          size="lg"
          variant="secondary"
          className="w-full min-[480px]:w-auto"
          icon={<FlaskConical aria-hidden />}
          disabled={disabled}
          label={t("demo.pay")}
          doneLabel={t("demo.done")}
          aria-describedby={failed ? `${id}-error` : undefined}
          onAction={run(1)}
          onError={fail}
        />
        {underpay && !renewal && pass?.status === "awaiting" && (
          <StatefulButton
            type="button"
            size="lg"
            variant="ghost"
            className="w-full min-[480px]:w-auto"
            label={t("demo.under")}
            doneLabel={t("demo.done")}
            onAction={run(0.5)}
            onError={fail}
          />
        )}
      </div>
      {failed && (
        <p id={`${id}-error`} role="alert" className="flex items-start gap-1.5 text-small text-ink">
          <AlertCircle aria-hidden className="mt-[0.2em] size-3.5 shrink-0" />
          <span className="min-w-0">{tc(failed === "network" ? "error.network" : "error.generic")}</span>
        </p>
      )}
    </section>
  );
}

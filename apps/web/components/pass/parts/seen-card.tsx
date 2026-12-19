"use client";

import { useId, useState, type ReactNode } from "react";
import { motion, useReducedMotionConfig } from "motion/react";
import { ConfirmRing } from "@/components/primitives/confirm-ring";
import { Money } from "@/components/primitives/money";
import { RelativeClock } from "@/components/primitives/relative-clock";
import { StatusChip } from "@/components/primitives/status-chip";
import type { PaymentDTO } from "@/lib/dto";
import { useT } from "@/lib/i18n";
import { fillTemplate, passStatus } from "@/lib/i18n/flow/pass-status";
import { cn } from "@/lib/utils";

const EASE = [0.2, 0.8, 0.2, 1] as const;
/** The fold (§3.6): the content rises 120 ms after the pay card starts to close, 40 ms apart (§1.3 `rise`). */
const AT = { chip: 120, title: 160, body: 200, ring: 240, amount: 240, when: 280 } as const;

/** One block of the entry: y 8 → 0 and opacity, 320 ms, from `at` ms. With `on` false it renders still. */
function Rise({ at, on, inline = false, className, children }: { at: number; on: boolean; inline?: boolean; className?: string; children: ReactNode }) {
  const Tag = inline ? motion.span : motion.div;
  return (
    <Tag
      className={cn(inline && "inline-flex items-center", className)}
      data-rise-at={on ? at : undefined}
      initial={on ? { opacity: 0, y: 8 } : false}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: at / 1000, duration: 0.32, ease: EASE }}
    >
      {children}
    </Tag>
  );
}

/**
 * The Payment seen card (flow spec §3.6; `card: "seen"` of lib/flow/pass-view.ts): a solid card, radius 20.
 *   chip "Payment seen" (live) · 12 · title (h2) · 8 · body · 16 · ConfirmRing 0 of 1 + amount + "seen 40 s ago"
 * `payment` is the newest payment at 0 confirmations (PassView.seenPayment); without one the row shows only the ring.
 * `enter`: this card replaces the pay card on this page view (the fold), so its content rises from 120 ms on,
 * 40 ms apart. Read at mount only: a later prop change never replays it. Reduced motion: the card fades in
 * (150 ms) and nothing rises. `layoutId` ("pass-amount") pairs the amount with the pay card's AmountHero, so it
 * moves and scales from 56 to 17 px in 320 ms; it sits in no moving parent, and reduced motion drops it.
 * The head's aria-live line ("Payment seen. Waiting for 1 confirmation.") is the screen's: passStatus `announce.seen`.
 * `renewal`: the pass still gives access (a renewal paid during the period or the grace days), so the body says the
 * new time is added at 1 confirmation rather than that access opens.
 */
export function SeenCard({
  payment,
  now,
  enter = false,
  layoutId,
  chip = true,
  renewal = false,
  headingAs: Heading = "h2",
  className,
}: {
  payment: Pick<PaymentDTO, "at" | "zec"> | null;
  /** A frozen clock (ms) for fixtures; leave out for a live "seen … ago". */
  now?: number;
  enter?: boolean;
  layoutId?: string;
  /** The card's own status chip (§3.6); turn it off where the head already shows the same chip. */
  chip?: boolean;
  /** The pass already gives access: "Your new time is added at 1 confirmation". */
  renewal?: boolean;
  headingAs?: "h2" | "h3";
  className?: string;
}) {
  const t = useT(passStatus);
  const id = useId();
  const reduced = useReducedMotionConfig() === true;
  const [entering] = useState(enter);
  const on = entering && !reduced;
  const morph = layoutId && !reduced ? layoutId : undefined;
  const amount = payment ? <Money zec={payment.zec} size="md" /> : null;

  return (
    <section
      aria-labelledby={id}
      data-card="seen"
      className={cn("surface grid min-w-0 p-6 sm:p-8", entering && reduced && "animate-[q-fade_150ms_linear_both]", className)}
    >
      {chip && (
        <Rise at={AT.chip} on={on} className="mb-3">
          <StatusChip kind="pass" status="seen" />
        </Rise>
      )}
      <Rise at={AT.title} on={on}>
        <Heading id={id} className="text-h2 break-words">
          {t("seen.title")}
        </Heading>
      </Rise>
      <Rise at={AT.body} on={on} className="mt-2">
        <p className="prose-width text-body text-ink-2">{t(renewal ? "seen.bodyRenew" : "seen.body")}</p>
      </Rise>
      <div className="mt-4 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
        <Rise at={AT.ring} on={on} inline>
          <ConfirmRing have={0} need={1} size={28} />
        </Rise>
        {amount &&
          (morph ? (
            <motion.span layoutId={morph} transition={{ duration: 0.32, ease: EASE }} className="inline-flex text-ink">
              {amount}
            </motion.span>
          ) : (
            <Rise at={AT.amount} on={on} inline className="text-ink">
              {amount}
            </Rise>
          ))}
        {payment && (
          <Rise at={AT.when} on={on} inline>
            <span className="text-small">{fillTemplate(t("seen.when"), { t: <RelativeClock to={payment.at} now={now} /> })}</span>
          </Rise>
        )}
      </div>
    </section>
  );
}

"use client";

import { useId, useState, type ReactNode } from "react";
import Link from "next/link";
import { motion, useReducedMotionConfig } from "motion/react";
import { ArrowLeft, Blocks, ScanEye, Shield, Wallet } from "lucide-react";
import { Money } from "@/components/primitives/money";
import { WhoSees } from "@/components/primitives/who-sees";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/i18n";
import { passGuide } from "@/lib/i18n/flow/pass-guide";
import { fillTemplate } from "@/lib/i18n/flow/pass-status";
import { cn } from "@/lib/utils";

const EASE = [0.2, 0.8, 0.2, 1] as const;
/** §1.3 `fold` in reverse: height 0 → auto and opacity 0 → 1 in 320 ms. Reduced motion: opacity in 150 ms. */
const UNFOLD_S = 0.32;
const REDUCED_S = 0.15;

/** Where "Back to the guide" goes (§1.5: `nav-back` to the guide's "after" step). */
export const GUIDE_AFTER_HREF = "/start#after";

/**
 * "What just happened" (flow spec §3.16) under the You're in card of a pass opened from the guide: a solid card with
 * the title (h3) and three rows, then the buttons.
 *   1 Wallet   "You sent {amount} from your wallet to an address made only for this pass."
 *   2 Blocks   what the chain shows: a shielded transaction and its fee; paid from a shielded balance, not who paid
 *              or how much. No block number: the PassDTO has none, and the WatchLine height is the chain tip.
 *   3 ScanEye  Qaqpa's watch-only wallet saw it and the server opened the pass; that wallet cannot spend.
 *   primary "Back to the guide" (/start#after, nav-back) · secondary "Who sees what" (the pass's who-sees tray, §3.15)
 * `unfold` plays the entry once, at mount (the screen mounts this block when the You're in moment ends, or passes
 * `delay`): `fold` in reverse, height 0 → auto + opacity, 320 ms. Reduced motion: opacity only, 150 ms.
 * `onWhoSees`: open the page's own who-sees tray. Without it the button opens a tray of its own with the same parties
 * (WhoSees kind="pass", after payment), and focus comes back to the button when it closes.
 * Amounts use <Money>: the network unit (TAZ on testnet) and tabular figures.
 */
export function WhatHappened({
  paidZec,
  unfold = false,
  delay = 0,
  onWhoSees,
  headingAs: Heading = "h3",
  className,
}: {
  /** Sum of the pass's payments (PassView.paidZec). */
  paidZec: string;
  unfold?: boolean;
  /** Milliseconds before the unfold starts (only with `unfold`). */
  delay?: number;
  onWhoSees?: () => void;
  headingAs?: "h2" | "h3";
  className?: string;
}) {
  const t = useT(passGuide);
  const id = useId();
  const reduced = useReducedMotionConfig() === true;
  const [entering] = useState(unfold);
  // Clip only while the height moves, so focus rings are never cut off afterwards.
  const [clipping, setClipping] = useState(unfold && !reduced);
  // A fresh WhoSees (opened on mount) per press, when the page gives no tray of its own.
  const [ownTray, setOwnTray] = useState(0);

  const from = !entering ? false : reduced ? { opacity: 0 } : { opacity: 0, height: 0 };
  const to = reduced ? { opacity: 1 } : { opacity: 1, height: "auto" as const };

  return (
    <motion.section
      aria-labelledby={id}
      data-what-happened={entering ? "unfold" : "still"}
      initial={from}
      animate={to}
      transition={{ duration: reduced ? REDUCED_S : UNFOLD_S, delay: entering ? delay / 1000 : 0, ease: EASE }}
      onAnimationComplete={() => setClipping(false)}
      className={cn("min-w-0", clipping && "overflow-hidden", className)}
    >
      <div className="surface grid min-w-0 gap-5 p-5 sm:p-6">
        <Heading id={id} className="text-h3">
          {t("happened.title")}
        </Heading>
        <ol className="grid gap-4">
          <Row icon={<Wallet aria-hidden className="size-4" />} last={false}>
            {fillTemplate(t("happened.sent"), { amount: <Money zec={paidZec} size="inherit" className="font-medium text-ink" /> })}
          </Row>
          <Row icon={<Blocks aria-hidden className="size-4" />} last={false}>
            {t("happened.block")}
          </Row>
          <Row icon={<ScanEye aria-hidden className="size-4" />} last>
            {t("happened.watch")}
          </Row>
        </ol>
        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
          <Button asChild size="lg" className="w-full sm:w-auto">
            <Link href={GUIDE_AFTER_HREF} transitionTypes={["nav-back"]}>
              <ArrowLeft aria-hidden />
              {t("happened.back")}
            </Link>
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="lg"
            className="w-full sm:w-auto"
            aria-haspopup="dialog"
            onClick={() => (onWhoSees ? onWhoSees() : setOwnTray((n) => n + 1))}
          >
            <Shield aria-hidden />
            {t("happened.whoSees")}
          </Button>
          {!onWhoSees && ownTray > 0 && <OwnWhoSees key={ownTray} />}
        </div>
      </div>
    </motion.section>
  );
}

/** One row: the icon in a small ring on a rail (rows read as steps in order), then the sentence. */
function Row({ icon, last, children }: { icon: ReactNode; last: boolean; children: ReactNode }) {
  return (
    <li className="relative grid grid-cols-[2rem_minmax(0,1fr)] items-start gap-3">
      <span aria-hidden className="relative z-[1] grid size-8 place-items-center rounded-full border border-stroke-strong bg-surface-1 text-ink">
        {icon}
      </span>
      {!last && <span aria-hidden className="absolute top-8 bottom-[-1rem] left-4 w-px -translate-x-1/2 bg-stroke-strong" />}
      <p className="prose-width pt-1 text-body text-pretty text-ink-2">{children}</p>
    </li>
  );
}

/**
 * The who-sees tray of WhoSees (kind "pass", after payment), opened on mount; its pill stays hidden because the
 * "Who sees what" button above stands in for it. Remounted (new key) on every press, so each press opens it again,
 * and the Tray gives focus back to the button that was focused when it opened.
 */
function OwnWhoSees() {
  return <WhoSees kind="pass" after defaultOpen className="hidden" />;
}

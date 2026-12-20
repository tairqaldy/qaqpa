"use client";

// The head of the Kepil deal page (flow spec §4.3; job D2). Pure: props in, UI out.
//   label row   "Kepil #7 · You are the buyer"   text-label, text-2, tabular figures
//   4
//   title       terms.what                        text-h1, two lines at most, then an ellipsis; the full text is in
//                                                 `title` (and in the terms card further down, for keyboard and
//                                                 screen-reader users, who get the whole text anyway)
//   12
//   chip        the deal's status from the viewer's side (lib/flow/status.ts), with the `chip` motion
// The page always says which side you are (§4). The chip is `quiet` where the card below shows a gold amount
// (D3: one gold text per viewport). A polite live region announces each later change of the chip's words,
// except "Held by Kepil": the vault moment says "Kepil holds the money." at 900 ms (§4.6), and saying it twice
// would be noise. Left-aligned: the vault stage under it spans the column.

import { useState } from "react";
import { StatusChip } from "@/components/primitives/status-chip";
import type { DealDTO } from "@/lib/dto";
import { dealStatusKey, type DealStatusKey } from "@/lib/flow/status";
import { useT } from "@/lib/i18n";
import { dealInfo } from "@/lib/i18n/flow/deal-info";
import { states } from "@/lib/i18n/flow/states";
import { cn } from "@/lib/utils";

export interface DealHeadProps {
  deal: Pick<DealDTO, "id" | "role" | "status" | "terms"> & Partial<Pick<DealDTO, "payTo" | "price" | "funded" | "payout" | "timeline" | "asset">>;
  /** The chip's key, from deriveDeal (view.key). Left out, it is worked out from the deal (statusView rules). */
  statusKey?: DealStatusKey;
  /** The card below shows this side's gold amount (Released for the seller, Refunded for the buyer): the chip
   * turns neutral with a check (D3). */
  quiet?: boolean;
  /** Announce later chip changes in a polite live region (default on). */
  announce?: boolean;
  /** h1 on the page; kit and preview pages that have their own h1 pass h2 or h3. */
  headingAs?: "h1" | "h2" | "h3";
  className?: string;
}

export function DealHead({ deal, statusKey, quiet = false, announce = true, headingAs: Heading = "h1", className }: DealHeadProps) {
  const t = useT(dealInfo);
  const ts = useT(states);
  const key: DealStatusKey = statusKey ?? dealStatusKey(deal, { role: deal.role });
  const what = deal.terms.what.trim();
  // A channel sale's terms read like a sentence ("Channel @x with its username; ownership moves…"): the title names the
  // channel instead, and the full terms stay in `title` and in the terms card below.
  const ref = deal.asset?.ref.trim() ?? "";
  const headline = deal.asset ? t("head.channel", { name: ref.startsWith("@") ? ref : deal.asset.title || ref }) : what;

  // Announce the chip's words when they change after the first render (not on arrival: the page itself is read).
  const [said, setSaid] = useState<{ key: DealStatusKey; text: string }>({ key, text: "" });
  if (said.key !== key) setSaid({ key, text: key === "held" ? "" : ts(`deal.${key}`) });

  return (
    <header data-slot="deal-head" data-status={key} data-role={deal.role} className={cn("grid min-w-0 justify-items-start", className)}>
      <p className="text-label text-ink-2 tabular-nums">
        {`${t("head.label", { id: deal.id })}\u00A0· ${t(deal.role === "buyer" ? "head.role.buyer" : "head.role.seller")}`}
      </p>
      {/* The terms are in the deal's own language (terms.lang), which may differ from the page's: screen readers read
          them with the right voice. */}
      <Heading lang={deal.asset ? undefined : deal.terms.lang} title={what} className="mt-1 line-clamp-2 max-w-full text-h1 [overflow-wrap:anywhere]">
        {headline}
      </Heading>
      <StatusChip kind="deal" status={key} role={deal.role} quiet={quiet} className="mt-3" />
      {announce && (
        <p role="status" aria-live="polite" aria-atomic="true" className="sr-only">
          {said.text}
        </p>
      )}
    </header>
  );
}

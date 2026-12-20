"use client";

// Latest payments (flow spec §6.2 row 3, §6.5; job B4): the overview's card with the 5 newest ledger rows in the
// ledger's row style (ledger-row.tsx), each with its day ("Yesterday, 16:31"); a tap opens the same receipt sheet
// as the ledger. "See all" goes to the ledger tab (nav-tab crossfade). No payments yet: one quiet line.
// The overview (job B2) mounts it with the month's ledger it already loads:
//   <LatestPayments rows={monthLedger} now={now} className="lg:col-span-8" />

import Link from "next/link";
import { useId } from "react";
import { ArrowRight } from "lucide-react";
import { NAV_TAB } from "@/components/flow/page-transition";
import { useT } from "@/lib/i18n";
import { dashLedger } from "@/lib/i18n/flow/dash-ledger";
import { cn } from "@/lib/utils";
import { newestFirst, type LedgerRowView } from "./ledger-row";
import { LedgerTable } from "./ledger-table";

/** How many rows the card shows. */
export const LATEST_COUNT = 5;

export interface LatestPaymentsProps {
  /** Ledger rows in any order (the API sends oldest first); the 5 newest are shown. */
  rows: LedgerRowView[];
  /** The clock for "Today" / "Yesterday" (previews pass a frozen one). */
  now?: number;
  /** Where "See all" goes; the ledger keeps its own default period. */
  href?: string;
  className?: string;
}

export function LatestPayments({ rows, now, href = "/dashboard/ledger", className }: LatestPaymentsProps) {
  const t = useT(dashLedger);
  const titleId = useId();
  const latest = newestFirst(rows).slice(0, LATEST_COUNT);
  return (
    <section aria-labelledby={titleId} data-slot="latest-payments" className={cn("surface min-w-0 overflow-clip rounded-card p-0", className)}>
      <div className="flex min-h-14 items-center justify-between gap-3 border-b border-stroke py-2 pr-2 pl-4 sm:pl-5">
        <h2 id={titleId} className="text-h3">
          {t("latest.title")}
        </h2>
        <Link
          href={href}
          transitionTypes={NAV_TAB}
          className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-full px-3 text-small font-medium text-ink-2 transition-colors duration-(--dur-ui) ease-q hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--focus) focus-visible:outline-solid"
        >
          {t("latest.all")}
          <ArrowRight aria-hidden className="size-3.5" />
        </Link>
      </div>
      {latest.length > 0 ? (
        <LedgerTable rows={latest} compact now={now} />
      ) : (
        <p className="px-4 py-6 text-small sm:px-5">{t("latest.none")}</p>
      )}
    </section>
  );
}

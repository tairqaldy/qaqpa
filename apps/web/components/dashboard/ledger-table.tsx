"use client";

// The ledger's list (flow spec §6.5, R33; job B4). Newest first, grouped by day in Asia/Almaty:
//   one solid card (radius 20). Each day is a section with a sticky header (text-label on the page's L0 colour, so
//   it reads as a band across the card): "Today" / "Yesterday" / "18 Dec" on the left, the day's total in tenge on
//   the right. Under it the day's rows (ledger-row.tsx), 56 px each, divided by hairlines.
// The headers stick under the page header: top 0 from 1024 px (the dashboard has a sidebar there) and under the
// sticky glass bar with the tabs below 1024 px (56 px bar + 52 px tab row + its hairline). The card clips with
// `overflow: clip`, which keeps its corners round without making it a scroll box, so the headers stick to the page.
// `compact` (the overview's Latest payments and the older overview): no headers and no card, rows only, each with
// its day ("Yesterday, 16:31").
// A tap on a row opens its receipt (receipt-sheet.tsx); while it is open the arrow keys walk the rows in the order
// shown, and the open row keeps a fill so the reader sees where they are when the sheet closes. On close, focus goes
// back to the row of the receipt last shown.
// Exports kept for older importers: LedgerTable, LedgerRowView, rateKztPerZec.

import { useCallback, useId, useMemo, useState } from "react";
import type { LedgerRowDTO } from "@/lib/dto";
import { useT } from "@/lib/i18n";
import { dashLedger } from "@/lib/i18n/flow/dash-ledger";
import { cn } from "@/lib/utils";
import { LedgerRow, almatyDay, dayWord, ledgerKzt, ledgerRowKey, ledgerSums, newestFirst, type LedgerRowView } from "./ledger-row";
import { ReceiptSheet } from "./receipt-sheet";

export type { LedgerRowView } from "./ledger-row";

/** ₸ per ZEC on the payment's day = ZEC/USD (CoinGecko) × USD/KZT (NBK). */
export function rateKztPerZec(r: LedgerRowDTO["rate"]): number {
  return Number(r.zecUsd) * Number(r.usdKzt);
}

export interface LedgerDay {
  /** YYYY-MM-DD in Almaty. */
  day: string;
  rows: LedgerRowView[];
  /** The day's exact total in tenge, as "12345.67". */
  kzt: string;
}

/** Rows newest first, grouped by their Almaty day (newest day first). */
export function groupLedgerByDay(rows: readonly LedgerRowView[]): LedgerDay[] {
  const days: LedgerDay[] = [];
  for (const r of newestFirst(rows)) {
    const day = almatyDay(r.at);
    const last = days[days.length - 1];
    if (last && last.day === day) last.rows.push(r);
    else days.push({ day, rows: [r], kzt: "0" });
  }
  for (const d of days) d.kzt = ledgerSums(d.rows).kzt;
  return days;
}

/**
 * Sticky offset of the day headers: the dashboard's glass bar below 1024 px is h-14 (56) + the tab row
 * (h-11 + pb-2 = 52) + its 1 px hairline, under the safe area; from 1024 px there is no sticky bar.
 */
const STICKY_TOP = "top-[calc(env(safe-area-inset-top,0px)+6.8125rem)] lg:top-0";

export interface LedgerTableProps {
  rows: LedgerRowView[];
  /** Rows only (no day headers, no card), each with its day: Latest payments. */
  compact?: boolean;
  /** The clock for "Today" / "Yesterday". Defaults to now. */
  now?: number;
  /** Open this payment's receipt on mount (its `at`): the ledger-sheet preview. */
  openAt?: string | null;
  className?: string;
}

export function LedgerTable({ rows, compact = false, now: nowProp, openAt = null, className }: LedgerTableProps) {
  const t = useT(dashLedger);
  const headId = useId();
  // One clock per mount when none is given: day words don't need to tick while the page is open.
  const [mountedAt] = useState(() => Date.now());
  const now = nowProp ?? mountedAt;

  const days = useMemo(() => groupLedgerByDay(rows), [rows]);
  /** The rows in the order shown: what the arrow keys walk. */
  const order = useMemo(() => (compact ? newestFirst(rows) : days.flatMap((d) => d.rows)), [compact, rows, days]);

  const [openKey, setOpenKey] = useState<string | null>(() => {
    if (!openAt) return null;
    const r = rows.find((x) => x.at === openAt);
    return r ? ledgerRowKey(r) : null;
  });
  const [open, setOpen] = useState(openKey !== null);
  const index = openKey ? order.findIndex((r) => ledgerRowKey(r) === openKey) : -1;
  const current = index >= 0 ? order[index] : null;

  const onOpen = useCallback((r: LedgerRowView) => {
    setOpenKey(ledgerRowKey(r));
    setOpen(true);
  }, []);

  const step = useCallback(
    (dir: 1 | -1) => {
      if (index < 0) return;
      const next = order[index + dir];
      if (!next) return;
      setOpenKey(ledgerRowKey(next));
      // Keep the row in view behind the sheet, so closing lands where the reader is.
      const el = document.querySelector<HTMLElement>(`[data-row-key="${CSS.escape(ledgerRowKey(next))}"]`);
      el?.scrollIntoView({ block: "nearest" });
    },
    [index, order],
  );

  const sheet = (
    <ReceiptSheet
      row={current}
      open={open && current !== null}
      onOpenChange={(v) => setOpen(v)}
      onStep={step}
      position={index >= 0 ? { index, count: order.length } : null}
      now={now}
    />
  );

  if (compact) {
    return (
      <>
        <ul className={cn("grid min-w-0 divide-y divide-stroke", className)}>
          {order.map((r) => {
            const key = ledgerRowKey(r);
            return (
              <li key={key} className="min-w-0">
                <LedgerRow row={r} now={now} onOpen={onOpen} active={open && key === openKey} withDay />
              </li>
            );
          })}
        </ul>
        {sheet}
      </>
    );
  }

  return (
    <>
      <div data-slot="ledger-list" className={cn("surface min-w-0 overflow-clip p-0", className)}>
        {days.map((d, i) => {
          const id = `${headId}-${d.day}`;
          return (
            <section key={d.day} aria-labelledby={id} className={cn(i > 0 && "border-t border-stroke")}>
              <h2
                id={id}
                className={cn(
                  "sticky z-10 flex h-10 items-center justify-between gap-4 border-b border-stroke bg-[var(--bg)] px-4 text-label sm:px-5",
                  STICKY_TOP,
                )}
              >
                <span className="truncate">{dayWord(t, d.day, now)}</span>
                <span className="shrink-0 tabular-nums">
                  <span className="sr-only">{t("day.total")}: </span>
                  <span className="whitespace-nowrap tabular-nums">{ledgerKzt(d.kzt, t.lang)}</span>
                </span>
              </h2>
              <ul className="grid min-w-0 divide-y divide-stroke">
                {d.rows.map((r) => {
                  const key = ledgerRowKey(r);
                  return (
                    <li key={key} className="min-w-0">
                      <LedgerRow row={r} now={now} onOpen={onOpen} active={open && key === openKey} />
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
      </div>
      {sheet}
    </>
  );
}

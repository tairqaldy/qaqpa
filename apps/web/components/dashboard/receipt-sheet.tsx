"use client";

// A ledger payment's receipt (flow spec §6.5, R33, R17; job B4). Title "Payment".
//   from 768 px  a drawer on the right, 420 px wide, glass-strong (components/ui/sheet.tsx, side right): it slides
//                x 24 → 0 with a fade in 320 ms (motion `tray`, drawer). Its header has the title, "3 of 11", up
//                and down buttons and the close button (44 × 44); a line under the receipt says the arrow keys work.
//   below 768    the flow's Tray, a bottom sheet (primitives/tray.tsx).
// The body is the flow's ReceiptCard: the amount (at most 4 decimals; gold only when the payment is confirmed and
// real, so a simulated one never is), then Date and time · Source · Plan · Pass or Deal · Amount (exact) · Value
// · Rate used ("1 ZEC = … USD · 1 USD = … ₸ · 19 Dec") · Pool · Paid from · Confirmations · Simulated, and a footer
// that names the rate sources, says when the day's rate was missing, carries the t-addr hint, and on testnet says
// that TAZ is valued at the ZEC rate for practice. "Save as PDF" prints only the receipt.
// Arrow keys (↑ ↓, and ← →) move to the next or previous payment while it is open, in the list's order; the new
// payment is announced politely. Reduced motion: a fade only (globals.css zeroes the slide).

import { Fragment, useCallback, useEffect, useState, type CSSProperties } from "react";
import { ChevronDown, ChevronUp, XIcon } from "lucide-react";
import { useNetwork, useCoinUnit } from "@/components/primitives/network";
import { ReceiptCard, type ReceiptRow } from "@/components/primitives/receipt-card";
import { Tray, useIsDesktop } from "@/components/primitives/tray";
import { Button } from "@/components/ui/button";
import { Sheet, SheetClose, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { formatKztIn } from "@/lib/flow/esep-insights";
import { formatZec } from "@/lib/format";
import { clockDate, clockDateTime } from "@/lib/flow/time";
import { useT, type TFunction } from "@/lib/i18n";
import { common } from "@/lib/i18n/common";
import { dashLedger } from "@/lib/i18n/flow/dash-ledger";
import { cn } from "@/lib/utils";
import { hasTiyn, ledgerKzt, ledgerRowKey, ledgerRowTitle, poolName, type LedgerRowView } from "./ledger-row";

type LedgerT = TFunction<(typeof dashLedger)["en"]>;

/** x 24 → 0 + fade, 320 ms ease-q (sheet.tsx alone slides 2.5rem on the spring). */
const DRAWER_MOTION = {
  "--tw-enter-translate-x": "24px",
  "--tw-exit-translate-x": "24px",
  "--tw-duration": "var(--dur-enter)",
  "--tw-ease": "var(--ease-q)",
} as CSSProperties;

/** "612.92" → "612.92" with thin no-break spaces between thousands; the decimal stays a dot (D6). */
function usd(v: string): string {
  return formatZec(v);
}

function receiptRows(t: LedgerT, r: LedgerRowView, unit: string, now: number): ReceiptRow[] {
  const rows: ReceiptRow[] = [{ label: t("receipt.rows.when"), value: clockDateTime(r.at, t.lang, now) }];
  rows.push({ label: t("receipt.rows.source"), value: t(`receipt.source.${r.source}`) });
  if (r.plan) rows.push({ label: t("receipt.rows.plan"), value: r.plan });
  if (r.source === "pass" && r.passNumber !== null) rows.push({ label: t("receipt.rows.pass"), value: t("receipt.passNo", { n: r.passNumber }) });
  if (r.source === "deal_fee" && r.dealId !== null) rows.push({ label: t("receipt.rows.deal"), value: t("receipt.dealNo", { id: r.dealId }) });
  rows.push({ label: t("receipt.rows.amount"), value: <span className="whitespace-nowrap tabular-nums">{formatZec(r.zec, { unit })}</span> });
  rows.push({ label: t("receipt.rows.value"), value: <span className="whitespace-nowrap tabular-nums">{ledgerKzt(r.kzt, t.lang)}</span> });
  rows.push({
    label: t("receipt.rows.rate"),
    value: (
      // Each part on one line; a narrow sheet breaks only between them ("1 ZEC = 609.56 USD ·" / "1 USD = 517 ₸ · 19 Dec").
      <span className="tabular-nums">
        {t("receipt.rate", {
          zecUsd: usd(r.rate.zecUsd),
          usdKzt: formatKztIn(t.lang, r.rate.usdKzt, { tiyn: hasTiyn(Number(r.rate.usdKzt).toFixed(2)) }),
          date: clockDate(`${r.rate.date}T12:00:00+05:00`, t.lang, now),
        })
          .split(" · ")
          .map((part, i) => (
            <Fragment key={i}>
              {i > 0 && "\u00a0· "}
              <span className="whitespace-nowrap">{part}</span>
            </Fragment>
          ))}
      </span>
    ),
  });
  rows.push({ label: t("receipt.rows.pool"), value: r.pool ? poolName(r.pool) : t("receipt.noPool") });
  if (r.transparentFunded === true) rows.push({ label: t("receipt.rows.paidFrom"), value: t("receipt.transparent") });
  else if (r.transparentFunded === false) rows.push({ label: t("receipt.rows.paidFrom"), value: t("receipt.shielded") });
  rows.push({ label: t("receipt.rows.confirmations"), value: <span className="tabular-nums">{r.confirmations.toLocaleString("en-US").replace(/,/g, "\u202F")}</span> });
  if (r.simulated) rows.push({ label: t("receipt.rows.simulated"), value: t("receipt.simulatedYes") });
  return rows;
}

function Receipt({ row: r, now }: { row: LedgerRowView; now: number }) {
  const t = useT(dashLedger);
  const unit = useCoinUnit();
  const net = useNetwork();
  return (
    <ReceiptCard
      title={ledgerRowTitle(t, r)}
      amount={{ zec: r.zec, confirmed: r.confirmations > 0 && !r.simulated, exact: true }}
      rows={receiptRows(t, r, unit, now)}
      className="p-5 sm:p-6"
      footer={
        <>
          <p>{t("receipt.footer")}</p>
          {r.rate.stale && <p className="text-ink-2">{t("receipt.stale")}</p>}
          {r.transparentFunded && <p className="text-ink-2">{t("row.transparentHint")}</p>}
          {net.testnet && <p>{t("receipt.testnet")}</p>}
        </>
      }
    />
  );
}

export interface ReceiptSheetProps {
  /** The payment shown; null renders nothing. */
  row: LedgerRowView | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The arrow keys and the up/down buttons: 1 = the next row down the list (older), -1 = the one above. */
  onStep?: (dir: 1 | -1) => void;
  /** Where the row sits in the list, for "3 of 11" and to disable the ends. */
  position?: { index: number; count: number } | null;
  now: number;
}

export function ReceiptSheet({ row, open, onOpenChange, onStep, position, now }: ReceiptSheetProps) {
  const t = useT(dashLedger);
  const tc = useT(common);
  const desktop = useIsDesktop();
  const key = row ? ledgerRowKey(row) : null;
  // Set when the keys or the buttons move to another payment, so the new one is announced (the first one is read
  // with the title when the sheet opens). Cleared when the sheet closes.
  const [moved, setMoved] = useState(false);
  const go = useCallback(
    (dir: 1 | -1) => {
      setMoved(true);
      onStep?.(dir);
    },
    [onStep],
  );
  const change = (v: boolean) => {
    if (!v) setMoved(false);
    onOpenChange(v);
  };

  // Arrow keys while open: on the document, so they work wherever focus sits inside the sheet.
  useEffect(() => {
    if (!open || !onStep) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return;
      const dir = e.key === "ArrowDown" || e.key === "ArrowRight" ? 1 : e.key === "ArrowUp" || e.key === "ArrowLeft" ? -1 : 0;
      if (!dir) return;
      e.preventDefault();
      go(dir);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onStep, go]);

  if (!row) return null;

  const live = (
    <span className="sr-only" aria-live="polite">
      {moved ? t("receipt.moved", { title: ledgerRowTitle(t, row) }) : ""}
    </span>
  );
  const atStart = !position || position.index <= 0;
  const atEnd = !position || position.index >= position.count - 1;

  if (!desktop) {
    return (
      <Tray open={open} onOpenChange={change} title={t("receipt.title")}>
        <Receipt row={row} now={now} />
        {live}
      </Tray>
    );
  }

  return (
    <Sheet open={open} onOpenChange={change}>
      <SheetContent
        side="right"
        showCloseButton={false}
        aria-describedby={undefined}
        data-tray="drawer"
        style={DRAWER_MOTION}
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          (e.currentTarget as HTMLElement | null)?.focus({ preventScroll: true });
        }}
        onCloseAutoFocus={(e) => {
          // Back to the row of the receipt last shown (the arrow keys may have moved past the one that opened it).
          e.preventDefault();
          if (!key) return;
          document.querySelector<HTMLElement>(`[data-row-key="${CSS.escape(key)}"]`)?.focus({ preventScroll: false });
        }}
        className={cn(
          "gap-0 overflow-hidden outline-none",
          "data-[side=right]:w-[420px] data-[side=right]:max-w-[calc(100vw-2rem)] data-[side=right]:sm:max-w-[calc(100vw-2rem)]",
          "light:bg-[color-mix(in_srgb,var(--bg)_90%,transparent)]",
        )}
      >
        <div className="flex items-start justify-between gap-2 px-6 pt-5 pb-4">
          <div className="grid min-w-0 gap-1 pt-1.5">
            <SheetTitle className="text-h2">{t("receipt.title")}</SheetTitle>
            {position && position.count > 1 && (
              <p className="text-small tabular-nums">
                {position.index + 1} / {position.count}
              </p>
            )}
          </div>
          <div className="-my-1 -mr-2 flex shrink-0 items-center">
            {onStep && position && position.count > 1 && (
              <>
                <Button variant="ghost" size="icon" className="size-11 rounded-full sm:size-11" disabled={atStart} onClick={() => go(-1)} aria-label={t("receipt.prev")}>
                  <ChevronUp aria-hidden className="size-5" />
                </Button>
                <Button variant="ghost" size="icon" className="size-11 rounded-full sm:size-11" disabled={atEnd} onClick={() => go(1)} aria-label={t("receipt.next")}>
                  <ChevronDown aria-hidden className="size-5" />
                </Button>
              </>
            )}
            <SheetClose asChild>
              <Button variant="ghost" size="icon" className="size-11 rounded-full sm:size-11" aria-label={tc("button.close")}>
                <XIcon aria-hidden className="size-5" />
              </Button>
            </SheetClose>
          </div>
        </div>
        <div
          data-slot="tray-body"
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 pb-6 outline-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-solid focus-visible:outline-(--focus)"
        >
          <Receipt row={row} now={now} />
          {onStep && position && position.count > 1 && <p className="mt-4 text-small text-ink-3">{t("receipt.keys")}</p>}
          {live}
        </div>
      </SheetContent>
    </Sheet>
  );
}

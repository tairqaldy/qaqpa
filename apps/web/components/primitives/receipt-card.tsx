"use client";

// ReceiptCard (flow spec §1.4 and §4.10, R17; job F5): the record a finished Kepil deal leaves on its page.
//   a solid card · the title (text-label) · the amount (AmountHero: no copy action, at most 4 decimals)
//   · a dl of rows (label text-small text-2, value text-body on the right) · the footer (text-small text-3)
//   · a secondary "Save as PDF" button (Printer 18) that calls window.print().
// Print: while a ReceiptCard is on the page, printing (the button, Ctrl+P or ⌘P) shows only the receipt, black on
// white: everything that neither is a receipt nor holds one is hidden, the receipt's ancestors lose their
// backgrounds, borders and padding, and the receipt's colour tokens turn black. The button marks its own card,
// so with several receipts on a page it prints only that one. The rules live in one <style> that React hoists
// into <head> once, however many receipts render (app/globals.css stays untouched). Buttons inside the card
// (the TxidChip copy button, this button) don't print; a row's `printValue` replaces its value on paper (the
// full txid instead of the chip, for example).

import { useId, useRef, type ReactNode } from "react";
import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { defineDict, useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { AmountHero } from "./amount-hero";

const receiptCopy = defineDict({
  en: { print: "Save as PDF" },
  ru: { print: "Сохранить в PDF" },
  kk: { print: "PDF ретінде сақтау" },
});

/**
 * Print rules, scoped to pages that hold a receipt (`html:has([data-receipt])`), so other pages print as before.
 * Ancestors of the receipt stay displayed (they hold it) but are flattened to plain blocks; every other element
 * is display:none. When a button marked one card (data-printing), the other receipts hide too.
 */
const PRINT_CSS = `@media print{
@page{margin:16mm 16mm 18mm}
html:has([data-receipt]),html:has([data-receipt]) body{color-scheme:light!important;background:#fff!important;color:#000!important;min-height:0!important}
html:has([data-receipt])::before,html:has([data-receipt])::after,html:has([data-receipt]) body::before,html:has([data-receipt]) body::after,html:has([data-receipt]) body :has([data-receipt])::before,html:has([data-receipt]) body :has([data-receipt])::after{display:none!important}
html:has([data-receipt]) body *:not(:has([data-receipt])):not([data-receipt]):not([data-receipt] *){display:none!important}
html:has([data-receipt][data-printing]) [data-receipt]:not([data-printing]){display:none!important}
html:has([data-receipt]) body :has([data-receipt]){display:block!important;position:static!important;background:none!important;border:0!important;box-shadow:none!important;-webkit-backdrop-filter:none!important;backdrop-filter:none!important;filter:none!important;transform:none!important;opacity:1!important;animation:none!important;padding:0!important;margin:0!important;width:auto!important;max-width:none!important;min-height:0!important;height:auto!important;overflow:visible!important}
[data-receipt]{--text:#000;--text-2:#333;--text-3:#4d4d4d;--gold-ink:#000;--gold:#000;--stroke:rgba(0,0,0,.18);--stroke-strong:rgba(0,0,0,.4);--glass-strong:transparent;--glass-border:rgba(0,0,0,.4);--glass-rim:none;color:#000!important;background:#fff!important;border:0!important;border-radius:0!important;box-shadow:none!important;padding:0!important;margin:0 auto!important;max-width:170mm!important;break-inside:avoid;-webkit-print-color-adjust:exact;print-color-adjust:exact}
[data-receipt] button{display:none!important}
}`;

export interface ReceiptRow {
  label: string;
  value: ReactNode;
  /** Shown instead of `value` on paper, e.g. the full 64-character txid where the screen shows a TxidChip. */
  printValue?: ReactNode;
}

/**
 * <ReceiptCard title="Receipt" amount={{ zec: "0.0198", confirmed: true }} rows={[…]} footer="Made from …" />
 * - `amount.confirmed`: gold digits. Only for money confirmed for the viewer (D3: at most one gold text per
 *   viewport), so a receipt under a gold final card passes `confirmed: false`.
 * - `amount.exact`: all 8 decimals instead of at most 4 (a ledger receipt shows the exact amount).
 * - `amount.label`: an optional label over the amount ("Paid to the seller"); the title sits above it either way.
 * - `onPrint` replaces window.print() (the card still marks itself as the one to print).
 */
export function ReceiptCard({
  title,
  titleAs: Title = "h3",
  amount,
  rows,
  footer,
  onPrint,
  printLabel,
  className,
}: {
  title: string;
  titleAs?: "h2" | "h3" | "h4";
  amount: { zec: string; confirmed?: boolean; label?: string; exact?: boolean };
  rows: ReceiptRow[];
  footer?: ReactNode;
  onPrint?: () => void;
  /** Overrides "Save as PDF". */
  printLabel?: string;
  className?: string;
}) {
  const t = useT(receiptCopy);
  const titleId = useId();
  const ref = useRef<HTMLElement>(null);

  function print() {
    const el = ref.current;
    if (!el) return;
    for (const other of document.querySelectorAll<HTMLElement>("[data-receipt][data-printing]")) {
      if (other !== el) delete other.dataset.printing;
    }
    el.dataset.printing = "1";
    const clear = () => {
      delete el.dataset.printing;
      window.removeEventListener("afterprint", clear);
    };
    window.addEventListener("afterprint", clear);
    if (onPrint) onPrint();
    else window.print();
  }

  return (
    <section
      ref={ref}
      data-receipt=""
      data-slot="receipt-card"
      aria-labelledby={titleId}
      className={cn("surface grid min-w-0 gap-6 rounded-card p-6 sm:p-8", className)}
    >
      <style href="qaqpa-receipt-print" precedence="low">
        {PRINT_CSS}
      </style>
      <div className="grid min-w-0 gap-3">
        <Title id={titleId} className="text-label">
          {title}
        </Title>
        <AmountHero
          zec={amount.zec}
          exact={amount.exact ?? false}
          label={amount.label ?? ""}
          confirmed={amount.confirmed ?? false}
          copyable={false}
          // Without a label, AmountHero's empty label line takes no room.
          className="[&>span:first-child:empty]:hidden"
        />
      </div>

      <dl className="grid min-w-0">
        {rows.map((row, i) => (
          <div
            key={`${i}-${row.label}`}
            className="flex min-w-0 items-baseline justify-between gap-x-4 gap-y-1 border-t border-stroke py-3 last:pb-0 max-[359px]:flex-wrap"
          >
            <dt className="max-w-[48%] shrink-0 text-small text-pretty max-[359px]:max-w-none">{row.label}</dt>
            <dd className="flex min-w-0 flex-auto justify-end text-right text-body text-pretty tabular-nums">
              {row.printValue === undefined ? (
                row.value
              ) : (
                <>
                  <span className="contents print:hidden">{row.value}</span>
                  <span className="hidden min-w-0 print:inline">{row.printValue}</span>
                </>
              )}
            </dd>
          </div>
        ))}
      </dl>

      {footer && <div className="grid min-w-0 gap-2 border-t border-stroke pt-4 text-small text-ink-3">{footer}</div>}

      <div className="print:hidden">
        <Button type="button" variant="secondary" onClick={print}>
          <Printer aria-hidden className="size-[18px]" />
          {printLabel ?? t("print")}
        </Button>
      </div>
    </section>
  );
}

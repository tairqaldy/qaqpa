"use client";

// PayPanel (flow spec §1.4, §3.4, §2.2 b3; job P2): the one pay body of the pass page (§3.4), the partial card
// (§3.7), the renew tray (§3.12) and the Kepil buyer card (§4.5). It also exports PartialBar (§3.7), which the
// partial card and the deal's partial card (§4.5) put in its `extra` slot.
//
// Phone (< 768 px), and every width with layout="stacked":
//   top (period control) · 24 · AmountHero · [extra] · 16 · primary "Pay {amount} {unit}" (48, the first
//   control under the amount) · 8 · its note · 24 · "or copy" between hairlines · 16 · AddressField · 12 ·
//   secondary "Show QR for another device" (opens a Tray with the large QR).
//   Stacked from 768 px: the QR sits inline at 180 in place of that button (no tray inside a tray).
// Wide (≥ 768 px, layout="auto"): the same column, every row full width: top · 24 · AmountHero · [extra] · 24 ·
//   grid 180px | 1fr, gap 24, top-aligned: QrTile 180 (a tap enlarges it in a Tray) beside a column that fills its
//   height: secondary "Open in wallet" and its note · 12 · secondary "Copy payment link" · 16 · the address note
//   ("Made only for this pass. No memo needed."; there it leaves the AddressField) · 24 · "or copy" · 16 ·
//   AddressField. (Revision of §1.4's 216 | 1fr grid: in the 512 px card it
//   left the amount 200 px, so it shrank to 0.6 and the unit wrapped, and the address took 7 lines; full width the
//   amount stays at 1.0 on one line and the address takes 2 to 3.)
// The phone and wide controls are separate elements, and the one that doesn't apply is display:none, so it is
// out of the tab order and the accessibility tree; the order is plain DOM order, no CSS `order`.
//
// "No wallet opened?" (§2.2 b3): a tap on the pay link arms a 1500 ms timer. If the page went hidden meanwhile
// (the wallet took over), nothing happens; if it is still visible, the note under the button gives way to the
// hint, which rises (y 8 → 0 and a fade, 320 ms ease-q; reduced motion: a 150 ms fade) and is announced
// politely. The two sit in one grid cell, so nothing below moves.
// The amount carries `layoutId` for the pass page's fold (§3.6). Copy: lib/i18n/flow/pass-pay.ts.

import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion, useReducedMotionConfig } from "motion/react";
import { QrCode, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatZec } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { passPay } from "@/lib/i18n/flow/pass-pay";
import { cn } from "@/lib/utils";
import { AddressField } from "./address-field";
import { AmountHero } from "./amount-hero";
import { DigitRoll } from "./digit-roll";
import { useCoinUnit } from "./network";
import { CopyLinkButton, QrTile, QrTileLarge } from "./qr-tile";
import { RateHold } from "./rate-hold";
import { Tray } from "./tray";

/** How long the page must stay visible after the tap before the hint shows (§2.2 b3). */
export const NO_WALLET_MS = 1500;
const EASE = [0.2, 0.8, 0.2, 1] as const;

export interface PayPanelProps {
  /** The panel's accessible name: a visually hidden h2 ("Pay for your pass"). */
  title: string;
  /** The amount's label: "Send exactly", "Still to pay", "Pay into Kepil". */
  label: string;
  /** The amount to send, as the API gives it (dot decimal, up to 8 decimals). */
  zec: string;
  /** Tenge under the amount: exact from a plan price, or with `kztApprox` "≈ …" (hidden when empty). */
  kzt?: string | null;
  kztApprox?: boolean;
  /** After the tenge, joined by " · ": period words, RateHold, "Pay by …". */
  footer?: ReactNode;
  /** ZIP-321 URI: the pay button, "Open in wallet", the QR and "Copy payment link" all use it. */
  uri: string;
  address: string;
  addressNote: string;
  /** The amount's shared-layout id ("pass-amount", "deal-amount"): the fold moves it into the status card. */
  layoutId: string;
  /** Above the amount: the period control. */
  top?: ReactNode;
  /** The primary button's words: "Pay 0.0064 TAZ", "Pay the rest · 0.0023 TAZ". */
  buttonLabel: string;
  /** "auto": phone order below 768 px, QR left from 768. "stacked": phone order at every width (trays). */
  layout?: "auto" | "stacked";
  /** Under the amount, before the pay button: the PartialBar. */
  extra?: ReactNode;
  /** A new quote is on its way: a spinner by the amount; the digits that change roll when it lands. */
  busy?: boolean;
  /** Overrides "Address" (e.g. "Kepil's address for this deal"). */
  addressLabel?: string;
  className?: string;
}

/** "0.00641309" → 641309n. Exact; anything unparsable is 0. */
export function zecToZat(zec: string): bigint {
  const m = /^(\d+)(?:\.(\d*))?$/.exec(zec.trim());
  if (!m) return BigInt(0);
  return BigInt(m[1]) * BigInt(100_000_000) + BigInt((m[2] ?? "").slice(0, 8).padEnd(8, "0") || "0");
}

/** 641309n → "0.00641309" (trailing zeros trimmed). */
export function zatToZecString(zat: bigint): string {
  const neg = zat < BigInt(0);
  const abs = neg ? -zat : zat;
  const s = abs.toString().padStart(9, "0");
  const frac = s.slice(-8).replace(/0+$/, "");
  return (neg ? "-" : "") + s.slice(0, -8) + (frac ? "." + frac : "");
}

/**
 * Arms the "No wallet opened?" hint on a tap; shows it 1500 ms later only if the page never went hidden.
 * Each new tap starts again; leaving the page cancels.
 */
function useNoWalletHint(): { shown: boolean; arm: () => void } {
  const [shown, setShown] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hidden = useRef(false);
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState !== "hidden") return;
      hidden.current = true;
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
    };
    document.addEventListener("visibilitychange", onHide);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);
  const arm = useCallback(() => {
    hidden.current = document.visibilityState === "hidden";
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      timer.current = null;
      if (!hidden.current && document.visibilityState === "visible") setShown(true);
    }, NO_WALLET_MS);
  }, []);
  return { shown, arm };
}

/** The pay link and the line under it, which gives way to the no-wallet hint. */
function PayLink({
  uri,
  label,
  note,
  hint,
  primary,
  className,
}: {
  uri: string;
  label: string;
  note: string;
  hint: string;
  primary: boolean;
  className?: string;
}) {
  const reduced = useReducedMotionConfig();
  const { shown, arm } = useNoWalletHint();
  return (
    <div data-slot={primary ? "pay-button" : "open-wallet"} className={cn("grid min-w-0 gap-2", className)}>
      <Button
        asChild
        variant={primary ? "primary" : "secondary"}
        size={primary ? "lg" : "default"}
        className={cn(
          // A long label in a narrow column (Kazakh or Russian at 320 px) wraps to two lines; it is never cut.
          "h-auto w-full py-2 text-center whitespace-normal sm:h-auto",
          primary ? "min-h-12 px-4 md:min-h-11" : "min-h-11 px-3 sm:min-h-10",
        )}
      >
        <a href={uri} onClick={arm}>
          <Wallet aria-hidden />
          <span className="min-w-0 text-balance">{label}</span>
        </a>
      </Button>
      <div className="grid text-center">
        <p
          aria-hidden={shown || undefined}
          className={cn(
            "col-start-1 row-start-1 text-small text-balance transition-opacity duration-(--dur-ui) ease-q",
            shown && "opacity-0",
          )}
        >
          {note}
        </p>
        <div role="status" aria-live="polite" className="col-start-1 row-start-1">
          <AnimatePresence initial={false}>
            {shown && (
              <motion.p
                key="hint"
                data-slot="no-wallet"
                className="text-small text-balance text-ink"
                initial={reduced ? { opacity: 0 } : { opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={reduced ? { duration: 0.15, ease: "linear" } : { duration: 0.32, ease: EASE }}
              >
                {hint}
              </motion.p>
            )}
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}

export function PayPanel({
  title,
  label,
  zec,
  kzt,
  kztApprox = false,
  footer,
  uri,
  address,
  addressNote,
  layoutId,
  top,
  buttonLabel,
  layout = "auto",
  extra,
  busy = false,
  addressLabel,
  className,
}: PayPanelProps) {
  const t = useT(passPay);
  const unit = useCoinUnit();
  const id = useId();
  const [qrOpen, setQrOpen] = useState(false);
  const stacked = layout === "stacked";
  const qrLabel = t("pay.qrLabel", { amount: formatZec(zec), unit });
  const openQr = () => setQrOpen(true);

  return (
    <section aria-labelledby={`${id}-title`} data-slot="pay-panel" data-layout={layout} className={cn("flex min-w-0 flex-col", className)}>
      <h2 id={`${id}-title`} className="sr-only">
        {title}
      </h2>
      {top && <div className="mb-6 min-w-0">{top}</div>}
      <AmountHero
        label={label}
        zec={zec}
        exact
        kzt={kzt}
        kztApprox={kztApprox}
        footer={footer}
        layoutId={layoutId}
        busy={busy}
        renderDigits={(text) => <DigitRoll text={text} />}
      />
      {extra && <div className="mt-3 min-w-0">{extra}</div>}

      {/* Phone order: the pay button is the first control under the amount. */}
      <PayLink
        uri={uri}
        label={buttonLabel}
        note={t("pay.buttonNote")}
        hint={t("pay.noWallet")}
        primary
        className={cn("mt-4", !stacked && "md:hidden")}
      />
      {/* Wide order: the QR for a phone beside "Open in wallet" for a wallet on this computer. */}
      {!stacked && (
        <div data-slot="pay-wide" className="mt-6 hidden min-w-0 grid-cols-[180px_minmax(0,1fr)] items-start gap-6 md:grid">
          <QrTile uri={uri} label={qrLabel} size={180} onOpen={openQr} />
          <div className="grid min-w-0 content-start gap-3 pt-1">
            <PayLink uri={uri} label={t("pay.openWallet")} note={t("pay.buttonNote")} hint={t("pay.noWalletWide")} primary={false} />
            <CopyLinkButton uri={uri} size="default" className="h-auto min-h-11 w-full px-3 py-2 whitespace-normal sm:h-auto sm:min-h-10" />
            <p data-slot="address-note-wide" className="mt-1 text-center text-small text-balance text-ink-2">
              {addressNote}
            </p>
          </div>
        </div>
      )}
      <div aria-hidden className="mt-6 flex items-center gap-3">
        <span className="h-px flex-1 bg-stroke" />
        <span className="text-small text-ink-3">{t("pay.orCopy")}</span>
        <span className="h-px flex-1 bg-stroke" />
      </div>
      {/* The note sits under the address on phones and in trays; from 768 px (layout "auto") it is in the wide column. */}
      <AddressField label={addressLabel ?? t("pay.address")} value={address} note={stacked ? addressNote : undefined} className="mt-4" />
      {!stacked && <p className="mt-2 text-small md:hidden">{addressNote}</p>}
      <Button
        type="button"
        variant="secondary"
        size="md"
        onClick={openQr}
        aria-haspopup="dialog"
        className="mt-3 h-auto min-h-11 w-full px-3 py-2 text-center whitespace-normal sm:h-auto md:hidden"
      >
        <QrCode aria-hidden />
        <span className="min-w-0 text-balance">{t("pay.showQr")}</span>
      </Button>
      {stacked && <QrTile uri={uri} label={qrLabel} size={180} className="mt-4 hidden self-center md:grid" />}
      <Tray open={qrOpen} onOpenChange={setQrOpen} title={t("pay.qrTitle")}>
        <QrTileLarge uri={uri} label={qrLabel} />
      </Tray>
    </section>
  );
}

/**
 * The bar of a part payment (§3.7): a 6 px track, the paid share filled in text-1, and under it
 * "Paid {paid} of {total} {unit}". The fill grows from the left (scaleX, 640 ms ease-q) the first time it
 * shows only; later changes and reduced motion just set it. The bar is decoration: the words say it all.
 * `total` is the whole amount (the pass: paid + remaining; a deal: the price).
 */
export function PartialBar({ paid, total, className }: { paid: string; total: string; className?: string }) {
  const t = useT(passPay);
  const unit = useCoinUnit();
  const reduced = useReducedMotionConfig();
  const p = zecToZat(paid);
  const all = zecToZat(total);
  const ratio = all > BigInt(0) ? Math.min(1, Math.max(0, Number((p * BigInt(100_000)) / all) / 100_000)) : 0;
  return (
    <div data-slot="partial-bar" className={cn("grid min-w-0 gap-2", className)}>
      <div aria-hidden className="h-1.5 overflow-hidden rounded-full bg-stroke">
        <motion.div
          data-slot="partial-fill"
          className="h-full origin-left rounded-full bg-ink"
          style={{ width: `${ratio * 100}%` }}
          initial={reduced ? false : { scaleX: 0 }}
          animate={{ scaleX: 1 }}
          transition={{ duration: 0.64, ease: EASE }}
        />
      </div>
      <p className="text-small tabular-nums">{t("partial.progress", { paid: formatZec(paid), total: formatZec(total), unit })}</p>
    </div>
  );
}

/**
 * The price line after the tenge (§3.4): "30 days · Price held · 29:41". The dot before the timer goes away
 * while the timer has nothing to show (0:00, until the new quote lands), so the line never ends in " · ".
 */
export function PriceFooter({ words, expiresAt, onExpire, now }: { words?: string; expiresAt: string; onExpire: () => void; now?: number }) {
  return (
    <>
      {words}
      <span className="group/hold">
        {words && (
          <span aria-hidden className="group-has-[[data-state=expired]]/hold:hidden">
            {" · "}
          </span>
        )}
        <RateHold expiresAt={expiresAt} onExpire={onExpire} now={now} />
      </span>
    </>
  );
}

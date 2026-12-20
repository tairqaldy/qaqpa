"use client";

import { formatKzt, formatKztApprox, formatZec, zatToZec } from "@/lib/format";
import { useLang } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { useCoinUnit } from "./network";

/**
 * The one way to show a coin amount (contract §Money).
 *   <Money zec="0.0063" />               → "0.0063 TAZ" on testnet, "0.0063 ZEC" on mainnet
 *   <Money zat="632766" size="xl" />     → the big pay amount, unit at 0.42em
 *   <Money zec={x} confirmed />          → gold: ONLY for money that has landed
 *   <Money zec={x} kzt="12450" />        → adds "≈ 12 450 ₸" underneath (hidden when the rate is missing)
 * Trailing zeros are trimmed, at most 8 decimals, tabular figures. The unit comes from /api/health
 * through <NetworkProvider>; pass `unit` only to override it.
 */
export type MoneySize = "xl" | "lg" | "md" | "sm" | "inherit";

const SIZE: Record<MoneySize, string> = {
  xl: "text-amount-xl",
  lg: "text-h2 tabular-nums",
  md: "text-amount",
  sm: "text-small tabular-nums text-inherit",
  /** Takes the font size of the surrounding text (inline in a sentence). */
  inherit: "tabular-nums",
};

export function Money({
  zec,
  zat,
  unit,
  size = "md",
  confirmed = false,
  kzt,
  minDecimals,
  className,
}: {
  zec?: string | number | null;
  zat?: string | null;
  unit?: "TAZ" | "ZEC";
  size?: MoneySize;
  confirmed?: boolean;
  /** Tenge for information: shown as "≈ 12 450 ₸" on its own line; nothing when missing or 0. */
  kzt?: string | number | null;
  minDecimals?: number;
  className?: string;
}) {
  const netUnit = useCoinUnit();
  const u = unit ?? netUnit;
  const value = zat != null ? zatToZec(zat) : zec;
  const n = formatZec(value, { minDecimals });
  const approx = kzt !== undefined ? formatKztApprox(kzt) : null;
  const amount = (
    <span
      data-slot="money"
      className={cn("whitespace-nowrap tabular-nums", SIZE[size], confirmed && "text-gold-ink", kzt === undefined && className)}
    >
      {n}
      {size === "xl" ? <span className="amount-unit">{u}</span> : <span className={cn(confirmed ? "text-gold-ink" : "text-ink-2", "font-medium")}>{"\u00A0" + u}</span>}
    </span>
  );
  if (kzt === undefined) return amount;
  return (
    <span className={cn("inline-grid justify-items-start gap-1", className)}>
      {amount}
      {approx && <Tenge kzt={kzt} approx className={size === "xl" ? "text-lead" : "text-small"} />}
    </span>
  );
}

/**
 * Tenge: "12 450 ₸" with thin no-break spaces. `approx` prefixes "≈" and hides itself when the rate is missing.
 * `tiyn` keeps two decimals with the reader's decimal mark (formatKzt `lang`): "15 803.65 ₸" in EN, "15 803,65 ₸" in
 * RU and KK.
 */
export function Tenge({ kzt, approx = false, tiyn = false, className }: { kzt: string | number | null | undefined; approx?: boolean; tiyn?: boolean; className?: string }) {
  const { lang } = useLang();
  const text = approx ? formatKztApprox(kzt) : formatKzt(kzt, { tiyn, lang });
  if (!text) return null;
  return <span className={cn("whitespace-nowrap tabular-nums", className)}>{text}</span>;
}

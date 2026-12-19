"use client";

import { formatKzt } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Money } from "./money";

/**
 * Older helper kept for page files written before <Money>: a ZEC amount (now with the network's unit,
 * TAZ on testnet) or a tenge amount. New code uses <Money> and <Tenge> from ./money.
 */
export function MoneyText({
  zec,
  kzt,
  confirmed = false,
  minDecimals,
  className,
}: {
  zec?: string;
  kzt?: string | number;
  confirmed?: boolean;
  minDecimals?: number;
  className?: string;
}) {
  if (zec !== undefined) return <Money zec={zec} confirmed={confirmed} minDecimals={minDecimals} size="inherit" className={className} />;
  return <span className={cn("whitespace-nowrap tabular-nums", confirmed && "text-gold-ink", className)}>{formatKzt(kzt ?? 0)}</span>;
}

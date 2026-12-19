import { formatKzt, formatZec } from "@/lib/format";
import { cn } from "@/lib/utils";

/**
 * Money for people: "2 000 ₸" and "0.05 ZEC", tabular numerals, mono for ZEC.
 * `confirmed` turns it gold — use it ONLY for money that has actually landed (design.md §1).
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
  const text = zec !== undefined ? formatZec(zec, { unit: true, minDecimals }) : formatKzt(kzt ?? 0);
  return (
    <span className={cn("num whitespace-nowrap", zec !== undefined && "font-mono", confirmed && "text-gold-ink", className)}>
      {text}
    </span>
  );
}

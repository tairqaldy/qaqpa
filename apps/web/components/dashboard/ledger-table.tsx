"use client";

import type { LedgerRowDTO } from "@/lib/dto";
import { formatDateTime, formatKzt, formatZec } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { ledger } from "@/lib/i18n/ledger";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

/**
 * A ledger row as the server sends it: LedgerRowDTO plus `pool` (G11c) and `transparentFunded` (G24), see
 * packages/core/src/ledger.ts LedgerRow. Optional here so older servers and the mocks still type-check.
 */
export type LedgerRowView = LedgerRowDTO & { pool?: string | null; transparentFunded?: boolean | null };

/** ₸ per ZEC on the payment's day = ZEC/USD (CoinGecko) × USD/KZT (NBK). */
export function rateKztPerZec(r: LedgerRowDTO["rate"]): number {
  return Number(r.zecUsd) * Number(r.usdKzt);
}

function source(r: LedgerRowDTO) {
  if (r.source === "deal_fee") return `Kepil #${r.dealId} fee`;
  if (r.source === "pass") return `Pass ${r.passNumber}${r.plan ? ` · ${r.plan}` : ""}`;
  return r.plan ?? "Other income";
}

/** F-DASH-3: date, source, ZEC, rate, ₸, pool, confirmations. Amounts and dates only: no Telegram ids, no addresses, no txids. */
export function LedgerTable({ rows, compact = false, className }: { rows: LedgerRowView[]; compact?: boolean; className?: string }) {
  const t = useT(ledger);
  const anyStale = !compact && rows.some((r) => r.rate.stale);
  const heads = compact ? ["When", "Source", "ZEC", "₸", "Conf."] : ["When", "Source", "ZEC", "₸", "Rate ₸/ZEC", t("table.pool"), "Conf."];
  return (
    <div className={cn("grid", className)}>
      <div className="overflow-x-auto">
        <Table className={cn(compact ? "min-w-[520px]" : "min-w-[680px]", "text-[13px] [&_td]:px-2.5 [&_th]:px-2.5 [&_td:first-child]:pl-4 [&_th:first-child]:pl-4 [&_td:last-child]:pr-4 [&_th:last-child]:pr-4")}>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              {heads.map((h, i) => (
                <TableHead key={h} className={cn("font-mono text-[11px] tracking-[0.08em] text-ink-3 uppercase", i >= 2 && "text-right")}>
                  {h}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r, i) => (
              <TableRow key={`${r.at}-${i}`}>
                <TableCell className="whitespace-nowrap">{formatDateTime(r.at)}</TableCell>
                <TableCell>
                  <span className="inline-flex items-center gap-2">
                    <span aria-hidden className={cn("size-[7px] rounded-[2px]", r.source === "deal_fee" ? "border border-ink-2" : "bg-ink-2")} />
                    {source(r)}
                    {r.simulated && <span className="rounded border border-warn/60 px-1 text-[10px] text-warn uppercase">sim</span>}
                    {r.transparentFunded && (
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <button type="button" className="rounded border border-danger/60 px-1 text-[10px] text-danger">{t("table.transparent")}</button>
                        </TooltipTrigger>
                        <TooltipContent>{t("table.transparentHint")}</TooltipContent>
                      </Tooltip>
                    )}
                  </span>
                </TableCell>
                <TableCell className="text-right font-mono num">{formatZec(r.zec)}</TableCell>
                <TableCell className="text-right font-mono num whitespace-nowrap">{formatKzt(r.kzt).replace(/\s?₸$/, "")}</TableCell>
                {!compact && <TableCell className="text-right font-mono num whitespace-nowrap">
                  {formatKzt(rateKztPerZec(r.rate)).replace(/\s?₸$/, "")}
                  {r.rate.stale && (
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <button type="button" className="ml-1 text-warn" aria-label="Stale rate">*</button>
                      </TooltipTrigger>
                      <TooltipContent>The rate for {r.rate.date} didn&apos;t update; the cached value was used.</TooltipContent>
                    </Tooltip>
                  )}
                </TableCell>}
                {!compact && <TableCell className="text-right font-mono text-[12px] text-ink-2">{r.pool ?? "—"}</TableCell>}
                <TableCell className="text-right font-mono num">{r.confirmations.toLocaleString("ru-KZ")}</TableCell>
              </TableRow>
            ))}
            {rows.length === 0 && (
              <TableRow>
                <TableCell colSpan={heads.length}className="py-8 text-center text-ink-3">No payments in this period.</TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      {anyStale && <p className="border-t border-stroke px-4 py-2.5 text-xs text-ink-3">* stale rate: the cached value was used and is flagged in the Esep report.</p>}
    </div>
  );
}

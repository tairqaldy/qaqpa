"use client";

import { ArrowUpRight } from "lucide-react";
import type { Network } from "@/lib/dto";
import { explorerTxUrl, isRealTxid } from "@/lib/explorer";
import { common } from "@/lib/i18n/common";
import { useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { useNetwork } from "./network";

/**
 * A txid that opens on a public Zcash explorer (lib/explorer.ts: testnet.zcashexplorer.app, checked
 * against a live testnet payout). Simulated txids (demo mode, sample data) are not 64-hex and render as
 * plain mono text with "Simulated, not on chain". The visible text may shorten the txid (it is not an
 * address you pay to); the full value is in the title. The link is named by its content, an sr-only "View on
 * explorer: " and the visible txid, so its name holds what is on screen (WCAG 2.5.3, axe
 * label-content-name-mismatch: an aria-label with the full txid did not contain the shortened one).
 */
export function ExplorerLink({
  txid,
  network,
  full = false,
  className,
}: {
  txid: string;
  network?: Network;
  /** Show all 64 characters (wrapping) instead of 10…8. */
  full?: boolean;
  className?: string;
}) {
  const t = useT(common);
  const net = useNetwork();
  const url = explorerTxUrl(txid, network ?? net.network);
  const shown = full || txid.length <= 20 ? txid : `${txid.slice(0, 10)}…${txid.slice(-8)}`;
  if (!url) {
    return (
      <span className={cn("inline-flex flex-wrap items-baseline gap-x-2 gap-y-0.5", className)}>
        <span className="text-mono text-ink-2 [overflow-wrap:anywhere]">{shown}</span>
        {!isRealTxid(txid) && <span className="text-small">{t("tx.simulated")}</span>}
      </span>
    );
  }
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      title={`${t("button.viewOnExplorer")}: ${txid}`}
      className={cn(
        "inline-flex items-center gap-1 rounded-chip text-mono text-ink underline decoration-stroke-strong underline-offset-4 transition-colors hover:decoration-ink [overflow-wrap:anywhere]",
        className,
      )}
    >
      <span className="sr-only">{t("button.viewOnExplorer")}: </span>
      {shown}
      <ArrowUpRight className="size-3.5 shrink-0 text-ink-2" aria-hidden />
    </a>
  );
}

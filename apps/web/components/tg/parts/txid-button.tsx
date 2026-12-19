"use client";

// A transaction on the public explorer, as a button that calls WebApp.openLink (.loop/web/miniapp-spec.md §2.7:
// no new-tab anchors inside /tg). Simulated txids (demo mode, samples) have no explorer page: only the short
// id shows, without a button.

import { ExternalLink } from "lucide-react";
import type { Network } from "@/lib/dto";
import { explorerTxUrl } from "@/lib/explorer";
import { useT } from "@/lib/i18n";
import { tg } from "@/lib/i18n/tg";
import { shortTxid } from "@/lib/proof";
import { useTelegram } from "@/lib/tg/use-telegram";
import { cn } from "@/lib/utils";

export function TxidButton({ txid, network = "testnet", className }: { txid: string | null | undefined; network?: Network; className?: string }) {
  const t = useT(tg);
  const { openWeb } = useTelegram();
  if (!txid) return null;
  const url = explorerTxUrl(txid, network);
  if (!url) {
    return <span className={cn("font-mono text-label text-ink-3", className)}>{shortTxid(txid)}</span>;
  }
  return (
    <button
      type="button"
      onClick={() => openWeb(url)}
      className={cn(
        "relative inline-flex min-h-8 items-center gap-1.5 rounded-chip text-small text-ink underline decoration-stroke-strong underline-offset-4",
        "before:absolute before:-inset-y-1.5 before:-inset-x-1 before:content-[''] active:opacity-70",
        className,
      )}
    >
      {t("deal.payout.tx")}
      <span className="font-mono text-label text-ink-2 no-underline">{shortTxid(txid)}</span>
      <ExternalLink aria-hidden className="size-3.5 shrink-0" />
    </button>
  );
}

"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, Check, Copy } from "lucide-react";
import type { Network } from "@/lib/dto";
import { explorerTxUrl } from "@/lib/explorer";
import { useT } from "@/lib/i18n";
import { live } from "@/lib/i18n/flow/live";
import { cn } from "@/lib/utils";

const COPIED_MS = 1200;

/**
 * A 44 px target in the chip's row: its hover layer and focus ring sit on the drawn chip (8 px in from the top and
 * the bottom), so the bigger box stays invisible.
 */
const TARGET =
  "relative inline-flex h-full items-center transition-colors duration-(--dur-ui) ease-q before:absolute before:inset-x-0 before:inset-y-2 before:transition-colors before:duration-(--dur-ui) before:content-[''] hover:before:bg-[color-mix(in_srgb,var(--glass-strong),var(--text)_6%)] focus-visible:outline-offset-[-6px]";

/** "e06a17d9…1483": the first 8 and last 4 characters (a txid is not a pay field, so it may shorten). */
export function shortTxid(txid: string): string {
  return txid.length <= 13 ? txid : `${txid.slice(0, 8)}…${txid.slice(-4)}`;
}

/**
 * The note that goes under a TxidChip once per card (flow spec §1.4): what the explorer shows of a Kepil
 * payout. Kepil pays from its shielded escrow balance, so the sentence is true for every payout and refund.
 */
export function TxidNote({ className }: { className?: string }) {
  const t = useT(live);
  return <p className={cn("text-small text-ink-3 prose-width", className)}>{t("txid.note")}</p>;
}

/**
 * A Kepil payout or refund transaction (flow spec §1.4, R15, P36). Used only for Kepil's own payments.
 * - A chip, radius 8, 28 px tall, Geist Mono 12: "e06a17d9…1483" and an ArrowUpRight. The txid and arrow
 *   are one link to the explorer page of the full txid (lib/explorer.ts), in a new tab, noopener noreferrer.
 * - A copy button on the right copies all 64 characters (Copy → Check for 1200 ms, "copied" announced).
 * Both targets are real 44 px boxes (contract: touch targets 44 px): the row is 44 tall with the drawn chip (28) centred
 * in it, and a -8 px margin above and below keeps the chip taking 28 px of layout. The link is wider than 44 and the
 * copy button is 44 wide. Hover and the focus ring follow the drawn chip, not the bigger box.
 * - `note` (default on): the explorer note under the chip. A card with two chips turns it off on one.
 * A simulated txid (demo mode, sample data: not 64 hex characters) gets no link and no note, only
 * "Simulated, not on chain".
 */
export function TxidChip({
  txid,
  network,
  note = true,
  className,
}: {
  txid: string;
  network: Network;
  note?: boolean;
  className?: string;
}) {
  const t = useT(live);
  const url = explorerTxUrl(txid, network);
  const short = shortTxid(txid);

  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  async function copy() {
    try {
      await navigator.clipboard.writeText(txid);
      setFailed(false);
      setCopied(true);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), COPIED_MS);
    } catch {
      setFailed(true);
    }
  }

  const label = (
    <>
      {/* Geist Mono 12: the label step (12 px) in mono, regular weight, full-strength text */}
      <span className="relative text-label font-mono leading-none font-normal tracking-normal text-ink [font-variant-ligatures:none]">{short}</span>
      {url && <ArrowUpRight aria-hidden className="relative size-3.5 shrink-0 text-ink-2 transition-colors duration-(--dur-ui) ease-q group-hover/link:text-ink" />}
    </>
  );

  return (
    <div data-slot="txid-chip" className={cn("grid min-w-0 justify-items-start gap-2", className)}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="relative -my-2 inline-flex h-11 items-stretch">
          {/* The drawn chip: 28 px, centred in the 44 px row the two targets fill. */}
          <span aria-hidden className="pointer-events-none absolute inset-x-0 inset-y-2 rounded-chip border border-stroke-strong bg-glass-strong" />
          {url ? (
            <a
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              title={txid}
              aria-label={t("txid.open", { short })}
              className={cn(TARGET, "group/link gap-1.5 pr-2 pl-2.5 before:rounded-l-chip")}
            >
              {label}
            </a>
          ) : (
            <span title={txid} className="relative inline-flex items-center pr-2 pl-2.5">
              {label}
            </span>
          )}
          <span aria-hidden className="relative my-3.5 w-px bg-stroke" />
          <button
            type="button"
            onClick={copy}
            aria-label={t("txid.copy")}
            title={t("txid.copy")}
            className={cn(TARGET, "w-11 justify-center text-ink-2 before:rounded-r-chip hover:text-ink")}
          >
            <span className="relative grid">
              <Copy
                aria-hidden
                className={cn("col-start-1 row-start-1 size-3.5 transition-opacity duration-(--dur-ui) ease-q", copied && "opacity-0")}
              />
              <Check
                aria-hidden
                className={cn("col-start-1 row-start-1 size-3.5 text-ink opacity-0 transition-opacity duration-(--dur-ui) ease-q", copied && "opacity-100")}
              />
            </span>
          </button>
        </span>
        {!url && <span className="text-small">{t("txid.simulated")}</span>}
      </div>
      <span role="status" aria-live="polite" className={cn("text-small", failed ? "text-danger" : "sr-only")}>
        {failed ? t("txid.copyFailed") : copied ? t("txid.copied") : ""}
      </span>
      {url && note && <TxidNote />}
    </div>
  );
}

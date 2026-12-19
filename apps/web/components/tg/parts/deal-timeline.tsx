"use client";

// A Kepil deal's timeline in the Mini App (.loop/web/miniapp-spec.md §5.4: one label per event, 15 events).
// Oldest first, the newest marked by a filled dot. A note (the seller's delivery note, a problem report) shows
// as a quote under its event; a payout or refund txid as a button to the explorer, unless the payout card above
// already shows it (`hideTxid`). The end of the money reads from the viewer's side: "Paid to you" for the seller,
// "Refunded to you" for the buyer. Pure: props in, UI out.

import type { DealEventDTO, DealRole, Network } from "@/lib/dto";
import { clockDateTime } from "@/lib/flow/time";
import { useT } from "@/lib/i18n";
import { tg } from "@/lib/i18n/tg";
import { cn } from "@/lib/utils";
import { TxidButton } from "./txid-button";

export function DealTimeline({
  events,
  now,
  network = "testnet",
  role,
  hideTxid = null,
}: {
  events: readonly DealEventDTO[];
  now: number;
  network?: Network;
  /** The viewer's side, for "Paid to you" / "Refunded to you". */
  role?: DealRole;
  /** A txid the screen already shows (the payout card): not repeated here. */
  hideTxid?: string | null;
}) {
  const t = useT(tg);
  const label = (type: DealEventDTO["type"]) => {
    if (type === "released" && role === "seller") return t("deal.timeline.releasedYou");
    if (type === "refunded" && role === "buyer") return t("deal.timeline.refundedYou");
    return t(`deal.timeline.${type}`);
  };
  if (events.length === 0) return null;
  const rows = events
    .map((e, i) => ({ e, i, at: Date.parse(e.at) }))
    .sort((a, b) => (Number.isFinite(a.at) && Number.isFinite(b.at) && a.at !== b.at ? a.at - b.at : a.i - b.i))
    .map((x) => x.e);
  const last = rows.length - 1;
  return (
    <section aria-labelledby="tg-timeline" className="grid min-w-0 gap-2">
      <h2 id="tg-timeline" className="px-1 text-label tracking-[0.02em] text-ink-2">
        {t("deal.timeline.title")}
      </h2>
      <ol className="surface grid min-w-0 rounded-card px-4 py-2">
        {rows.map((e, i) => (
          <li key={`${e.type}:${e.at}:${i}`} className="relative grid grid-cols-[12px_minmax(0,1fr)] gap-x-3 py-2.5">
            {/* the rail: a hairline between dots */}
            {i < last && <span aria-hidden className="absolute top-[1.35rem] bottom-[-0.6rem] left-[5.5px] w-px bg-stroke-strong" />}
            <span
              aria-hidden
              className={cn(
                "relative z-[1] mt-[0.4rem] size-3 rounded-full border",
                i === last ? "border-ink bg-ink" : "border-stroke-strong bg-surface-1",
              )}
            />
            <div className="grid min-w-0 gap-0.5">
              <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-3">
                <span className={cn("text-body", i === last ? "font-medium text-ink" : "text-ink")}>{label(e.type)}</span>
                <time dateTime={e.at} className="text-small tabular-nums text-ink-3">
                  {clockDateTime(e.at, t.lang, now)}
                </time>
              </div>
              {e.note && <p className="border-l-2 border-stroke-strong pl-2.5 text-small text-pretty text-ink-2">{e.note}</p>}
              {e.txid && e.txid !== hideTxid && <TxidButton txid={e.txid} network={network} className="justify-self-start" />}
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

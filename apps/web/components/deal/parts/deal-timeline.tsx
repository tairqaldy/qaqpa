"use client";

// The Kepil deal's timeline, "What happens" (flow spec §4.11, R15, R56, P36; job D7). Pure: props in, UI out.
//   "What happens" (text-h3; the element is h2 by default, as the deal page's other sections)
//   12
//   surface card, radius 20, holding the Timeline primitive (components/primitives/timeline.tsx):
//     done      every DTO event, oldest first, with its time ("19 Dec, 18:05", the date only when the day changes).
//               Under the label: the amount that moved (Held by Kepil, Payout sent, Refund sent; network unit),
//               the note (a server note as a sentence; the seller's own delivery note as written, with a rule),
//               and a TxidChip for Kepil's payout or refund, once per transaction (on "Payout sent"; "Released"
//               names the same txid and doesn't repeat it). The explorer note shows once, under the last chip,
//               and not at all once the deal is released or refunded: the receipt below carries it then.
//     current   what the deal waits for now, from the viewer's side ("Waiting for your payment", "The seller is
//               working on it"); pulses 3 times, then holds. None in a disputed or final deal.
//     next      the steps still to come for this kind, ghosted at 60%, each with its due text on the right
//               ("by 20 Dec, 21:00", "auto 48 h after delivery", "after 10 confirmations": 3 on the demo server,
//               spendConfsOf; "final at 1 confirmation" once the payout is out or the deposit is deep enough). None
//               when final.
// Which rows show is decided in lib/flow/deal-steps.ts (unit-tested); the words are lib/i18n/flow/deal-timeline.ts.
// Rows keep their ids across polls, so a row that a poll adds rises and the line to it grows (the primitive does
// that, and only fades under reduced motion). Nothing here is gold: the timeline records money, it isn't the moment.

import { useId, useState, type ReactNode } from "react";
import { BOT_HANDLE } from "@/components/content/links";
import { Money } from "@/components/primitives/money";
import { Timeline, type TimelineRow } from "@/components/primitives/timeline";
import { TxidChip } from "@/components/primitives/txid-chip";
import type { DealDTO, Network } from "@/lib/dto";
import { dealEventRows, dealSteps, type DealDue, type DealEventRow, type DealStepsInput } from "@/lib/flow/deal-steps";
import { spendConfsOf } from "@/lib/flow/deal-view";
import { clockDateTime } from "@/lib/flow/time";
import { useT } from "@/lib/i18n";
import { dealTimeline } from "@/lib/i18n/flow/deal-timeline";
import { cn } from "@/lib/utils";

/** These statuses show the deal receipt (deal-receipt.tsx), which has the transaction's explorer note. */
const FINAL_WITH_RECEIPT: ReadonlySet<DealDTO["status"]> = new Set(["released", "refunded"]);

export interface DealTimelineProps {
  deal: DealStepsInput & Pick<DealDTO, "testnet"> & Partial<Pick<DealDTO, "demo">>;
  /** A frozen clock (ms) for fixtures: it decides whether a date prints its year. Left out, the time of mount. */
  now?: number;
  /** The section heading's element; the deal page uses h2 (the head is the h1). Shown as text-h3 either way. */
  headingAs?: "h2" | "h3" | "h4";
  className?: string;
}

export function DealTimeline({ deal, now, headingAs: Heading = "h2", className }: DealTimelineProps) {
  const t = useT(dealTimeline);
  const id = useId();
  const [mountNow] = useState(() => Date.now());
  const clock = now ?? mountNow;
  const network: Network = deal.testnet ? "testnet" : "mainnet";

  const events = dealEventRows(deal);
  const { current, next } = dealSteps(deal);
  // One chip per transaction: "Payout sent" carries it, "Released" (the same txid, now confirmed) doesn't repeat it.
  const seenTx = new Set<string>();
  const chipAt = events.map((e) => {
    if (!e.txid || seenTx.has(e.txid)) return false;
    seenTx.add(e.txid);
    return true;
  });
  // The explorer note once, under the last chip; a finished deal's receipt carries it instead.
  const lastTx = FINAL_WITH_RECEIPT.has(deal.status) ? -1 : chipAt.lastIndexOf(true);

  const date = (at: string) => clockDateTime(at, t.lang, clock);
  const dueText = (due: DealDue): string => {
    switch (due.kind) {
      case "by":
        return t("due.by", { date: date(due.at) });
      case "autoOn":
        return t("due.autoOn", { date: date(due.at) });
      case "confs":
        return t("due.confs", { confs: spendConfsOf(deal) });
      default:
        return t(`due.${due.kind}`);
    }
  };

  const rows: TimelineRow[] = [
    ...events.map(
      (e, i): TimelineRow => ({
        id: e.id,
        state: "done",
        label: t(`events.${e.type}`),
        at: e.at,
        sub: <EventSub event={chipAt[i] ? e : { ...e, txid: null }} network={network} explorerNote={i === lastTx} />,
      }),
    ),
    ...(current
      ? [
          {
            id: `now:${current.key}`,
            state: "current",
            label: t(`now.${current.key}`),
            sub: current.sub === "botChecks" ? <p className="text-pretty">{t("now.botChecks")}</p> : undefined,
          } satisfies TimelineRow,
        ]
      : []),
    ...next.map(
      (s): TimelineRow => ({
        id: `step:${s.key}`,
        state: "next",
        label: t(`steps.${s.key}`),
        due: s.due ? dueText(s.due) : undefined,
      }),
    ),
  ];

  return (
    <section aria-labelledby={`${id}-h`} data-slot="deal-timeline" className={cn("grid min-w-0", className)}>
      <Heading id={`${id}-h`} className="text-h3 text-balance">
        {t("title")}
      </Heading>
      <div data-slot="deal-timeline-card" className="surface mt-3 min-w-0 px-5 py-5 sm:px-6">
        <Timeline rows={rows} now={clock} labelledBy={`${id}-h`} />
      </div>
    </section>
  );
}

/** Under an event's label: the amount, the note, the transaction. Nothing when the event carries none. */
function EventSub({ event, network, explorerNote }: { event: DealEventRow; network: Network; explorerNote: boolean }): ReactNode {
  const t = useT(dealTimeline);
  const { amount, note, txid } = event;
  if (!amount && !note && !txid) return null;
  return (
    <>
      {amount && <Money zec={amount} size="sm" />}
      {note?.kind === "known" && <p className="prose-width text-pretty">{t(`notes.${note.key}`, { bot: BOT_HANDLE })}</p>}
      {note?.kind === "text" && (
        // The side's own words (the seller's delivery note) or a note this page doesn't know: shown as written. Often a
        // link: it breaks anywhere, so it can't widen the timeline on a phone.
        <p className="prose-width border-l-2 border-stroke-strong pl-2.5 text-pretty [overflow-wrap:anywhere]">{note.text}</p>
      )}
      {txid && <TxidChip txid={txid} network={network} note={explorerNote} className="mt-1" />}
    </>
  );
}

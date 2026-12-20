"use client";

// A Kepil deal in the Mini App (.loop/web/miniapp-spec.md §1.2 `deal`). The eyebrow says which deal and who you
// are in it ("Kepil #8 · You buy"), the title what it is about, the chip its status from your side. Then, first,
// what happens next in words (lib/tg/view.ts nextStep: every open status × role, strong when the step is yours);
// the channel snapshot; the terms; the payout with its transaction; the timeline; your own payout or refund
// address (labelled as such, and below the timeline without a copy button while you still have to pay, so it is
// never mistaken for the address to pay to). The primary action is Telegram's MainButton and "Report a problem"
// its SecondaryButton (both wired by the app); "Decline" and "Open in the bot" stay in the page. Never a payment
// address, URI or memo: the Mini App doesn't get them. Pure: props in, UI out.

import { useState } from "react";
import { AlertTriangle, ArrowUpRight, Check, CheckCircle2, Copy, Globe, Hourglass, Info, Package, Send, ShieldCheck, XCircle } from "lucide-react";
import { Money } from "@/components/primitives/money";
import { StatusChip } from "@/components/primitives/status-chip";
import { Button } from "@/components/ui/button";
import type { Network } from "@/lib/dto";
import { shortAddress } from "@/lib/format";
import { plural, useT } from "@/lib/i18n";
import { tg } from "@/lib/i18n/tg";
import type { TgDealDetailDTO } from "@/lib/tg/types";
import { spendConfsOf } from "@/lib/flow/deal-view";
import { clockDateTime } from "@/lib/flow/time";
import { blocksToMinutes, dealPaidViewer, hasAction, nextStep, tgDealKey, type NextIcon, type NextStep } from "@/lib/tg/view";
import { cn } from "@/lib/utils";
import { DealAsset, DealTerms } from "../parts/deal-terms";
import { DealTimeline } from "../parts/deal-timeline";
import { ScreenHead } from "../parts/screen-head";
import { TxidButton } from "../parts/txid-button";

export interface DealScreenProps {
  deal: TgDealDetailDTO;
  now: number;
  network: Network;
  onDecline: () => void;
  onOpenBot: () => void;
  onCopyAddress: (address: string) => void;
  /** Clients without Telegram's SecondaryButton (before 7.10): "Report a problem" as a page button. */
  onProblemInPage?: () => void;
}

const NEXT_ICON: Record<NextIcon, typeof Info> = {
  send: Send,
  hourglass: Hourglass,
  globe: Globe,
  package: Package,
  check: CheckCircle2,
  alert: AlertTriangle,
  shield: ShieldCheck,
};

/** RU needs the accusative after «через» ("через 1 минуту"); EN and KK take the words as they are. */
const MINUTES = {
  en: { one: "minute", other: "minutes" },
  ru: { one: "минуту", few: "минуты", many: "минут", other: "минуты" },
  kk: { other: "минут" },
} as const;

function Hint({ icon: Icon, children, tone = "plain" }: { icon: typeof Info; children: React.ReactNode; tone?: "plain" | "strong" }) {
  return (
    <p
      className={cn(
        "grid grid-cols-[1rem_minmax(0,1fr)] items-start gap-2.5 rounded-card p-4 text-body text-pretty",
        tone === "strong" ? "glass-strong text-ink" : "surface text-ink",
      )}
    >
      <Icon aria-hidden className="mt-1 size-4 shrink-0" />
      <span>{children}</span>
    </p>
  );
}

export function DealScreen({ deal, now, network, onDecline, onOpenBot, onCopyAddress, onProblemInPage }: DealScreenProps) {
  const t = useT(tg);
  const key = tgDealKey(deal);
  const [copied, setCopied] = useState(false);

  const date = (iso: string) => clockDateTime(iso, t.lang, now);
  const next: NextStep | null = nextStep(deal);
  const NextIconC = next ? NEXT_ICON[next.icon] : Info;
  const nextText = next
    ? next.parts.map((p) => t(`deal.next.${p.key}`, { date: p.date ? date(p.date) : "", note: p.note ?? "", confs: spendConfsOf(deal) })).join(" ")
    : null;

  const minutes = deal.spendableInBlocks !== null && deal.spendableInBlocks > 0 ? blocksToMinutes(deal.spendableInBlocks) : null;

  // Your own address is where Kepil sends money to you: the seller's payout, the buyer's refund. While you still
  // have to pay it goes below the timeline without a copy button, so it never reads as the address to pay to.
  const addressLabel = t(deal.role === "seller" ? "deal.payoutAddress" : "deal.refundAddress");
  const addressLate = deal.awaitingYourPayment;
  const address = deal.myAddress ? (
    <section aria-labelledby="tg-addr" className="grid gap-2">
      <h2 id="tg-addr" className="px-1 text-label tracking-[0.02em] text-ink-2">
        {addressLabel}
      </h2>
      {addressLate ? (
        <p className="surface flex min-h-13 w-full min-w-0 items-center rounded-card px-4">
          <span className="min-w-0 truncate font-mono text-mono text-ink-2">{shortAddress(deal.myAddress, 14, 8)}</span>
        </p>
      ) : (
        // The name starts with the visible address (WCAG 2.5.3), then says what the address is and that a tap copies it.
        <button
          type="button"
          onClick={() => {
            onCopyAddress(deal.myAddress!);
            setCopied(true);
            setTimeout(() => setCopied(false), 1400);
          }}
          className="surface flex min-h-13 w-full min-w-0 items-center justify-between gap-3 rounded-card px-4 text-left transition-colors duration-(--dur-press) ease-q active:bg-glass-strong"
        >
          <span className="min-w-0 truncate font-mono text-mono text-ink">{shortAddress(deal.myAddress, 14, 8)}</span>
          <span className="sr-only">
            {", "}
            {addressLabel}. {t("a11y.copy")}
          </span>
          <span className="inline-flex shrink-0 items-center gap-1.5 text-small text-ink-2">
            {copied ? <Check aria-hidden className="size-4" /> : <Copy aria-hidden className="size-4" />}
            {copied ? t("toasts.copied") : null}
          </span>
        </button>
      )}
      <p className="px-1 text-small text-pretty text-ink-2">{t("deal.addressNote")}</p>
    </section>
  ) : null;

  const payout = deal.payout;
  const paid = payout?.status === "confirmed" && dealPaidViewer(deal);
  // "Paid to you" for the seller of a release, "Refunded to you" for the buyer of a refund.
  const payoutYou = (payout?.kind === "release" && deal.role === "seller") || (payout?.kind === "refund" && deal.role === "buyer");
  const payoutLabel = payout ? t(payout.kind === "release" ? (payoutYou ? "deal.payout.releaseYou" : "deal.payout.release") : payoutYou ? "deal.payout.refundYou" : "deal.payout.refund") : "";

  return (
    <div className="grid min-w-0 gap-6">
      <ScreenHead
        eyebrow={`${t("deal.title", { id: deal.id })} · ${t(deal.role === "seller" ? "deal.sell" : "deal.buy")}`}
        title={<span className="text-pretty">{deal.terms.what}</span>}
        meta={<StatusChip kind="deal" status={key} role={deal.role} />}
      />

      {next && nextText && (
        <Hint icon={NextIconC} tone={next.strong ? "strong" : "plain"}>
          {nextText}
        </Hint>
      )}

      {minutes !== null && (
        <p className="flex items-center gap-2 px-1 text-small text-ink-2">
          <Hourglass aria-hidden className="size-3.5 shrink-0 text-ink" />
          {t("deal.spendable", { span: `${minutes} ${plural(t.lang, minutes, MINUTES[t.lang])}`, n: minutes })}
        </p>
      )}

      {deal.asset && <DealAsset asset={deal.asset} />}

      <DealTerms deal={deal} now={now} title={deal.terms.what} />

      {payout && (
        <section aria-labelledby="tg-payout" className="grid gap-2">
          <h2 id="tg-payout" className="px-1 text-label tracking-[0.02em] text-ink-2">
            {t("deal.payout.title")}
          </h2>
          <div className={cn("surface grid gap-3 rounded-card p-4", payout.status === "failed" && "border-danger/55")}>
            <div className="flex min-w-0 items-start justify-between gap-3">
              <div className="grid min-w-0 gap-0.5">
                <span className="text-body text-ink">{payoutLabel}</span>
                <span className={cn("text-small", payout.status === "failed" ? "text-danger" : "text-ink-2")}>{t(`deal.payout.${payout.status}`)}</span>
              </div>
              {/* gold only for money that reached this viewer (D3): the seller's release, the buyer's refund */}
              <Money zec={payout.zec} size="md" confirmed={paid} className={paid ? undefined : "text-ink"} />
            </div>
            {payout.txid && <TxidButton txid={payout.txid} network={network} className="justify-self-start" />}
          </div>
        </section>
      )}

      {!addressLate && address}

      <DealTimeline events={deal.timeline} now={now} network={network} role={deal.role} hideTxid={payout?.txid ?? null} />

      {addressLate && address}

      <div className="grid gap-2 pt-1">
        {onProblemInPage && hasAction(deal.actions, "problem") && (
          <Button variant="secondary" size="lg" className="w-full" onClick={onProblemInPage}>
            {t("deal.actions.problem")}
          </Button>
        )}
        {hasAction(deal.actions, "decline") && (
          <Button variant="destructive" size="lg" className="w-full" onClick={onDecline}>
            <XCircle aria-hidden />
            {t("deal.actions.decline")}
          </Button>
        )}
        <Button variant="ghost" size="lg" className="w-full" onClick={onOpenBot}>
          {t("deal.actions.openBot")}
          <ArrowUpRight aria-hidden className="size-4" />
        </Button>
      </div>
    </div>
  );
}

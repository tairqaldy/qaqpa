"use client";

import { AlertCircle, Check, Clock } from "lucide-react";
import type { DealStatus, PassStatus } from "@/lib/dto";
import { common } from "@/lib/i18n/common";
import { useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/*
 * Status chips: the contract's vocabulary and its four styles, the same words as the bot and docs.
 *   neutral   outline, quiet                       (Active, Expired, Declined, Received, Refunded)
 *   live      white dot that pulses 3 times, holds  (Waiting for payment, Payment seen, Releasing …)
 *   confirmed gold: confirmed money ONLY            (You're in, Held by Kepil, Released)
 *   problem   red outline + icon, never colour alone (Partly paid, Problem reported)
 * Grace is "attention": neutral with a clock icon (no amber anywhere).
 */
export type ChipTone = "neutral" | "live" | "confirmed" | "problem";

type PassChip = PassStatus | "youreIn";
type Key = `status.pass.${"awaiting" | "seen" | "partial" | "youreIn" | "active" | "grace" | "expired"}` | `status.deal.${keyof typeof common.en.status.deal}`;

export const PASS_STATUS: Record<PassChip, { key: Key; tone: ChipTone; icon?: "clock" }> = {
  awaiting: { key: "status.pass.awaiting", tone: "live" },
  seen: { key: "status.pass.seen", tone: "live" },
  partial: { key: "status.pass.partial", tone: "problem" },
  youreIn: { key: "status.pass.youreIn", tone: "confirmed" },
  active: { key: "status.pass.active", tone: "neutral" },
  grace: { key: "status.pass.grace", tone: "neutral", icon: "clock" },
  expired: { key: "status.pass.expired", tone: "neutral" },
};

/** Server deal states → the vocabulary. Several server states read the same to people. */
export const DEAL_STATUS: Record<DealStatus, { key: Key; tone: ChipTone }> = {
  offered: { key: "status.deal.offered", tone: "live" },
  cancelled: { key: "status.deal.declined", tone: "neutral" },
  awaiting_payment: { key: "status.deal.awaitingPayment", tone: "live" },
  expired: { key: "status.deal.expired", tone: "neutral" },
  funded: { key: "status.deal.held", tone: "confirmed" },
  awaiting_transfer: { key: "status.deal.held", tone: "confirmed" },
  in_progress: { key: "status.deal.held", tone: "confirmed" },
  delivered: { key: "status.deal.delivered", tone: "live" },
  verified: { key: "status.deal.received", tone: "neutral" },
  disputed: { key: "status.deal.disputed", tone: "problem" },
  releasing: { key: "status.deal.releasing", tone: "live" },
  released: { key: "status.deal.released", tone: "confirmed" },
  refunding: { key: "status.deal.refunding", tone: "live" },
  refunded: { key: "status.deal.refunded", tone: "neutral" },
};

const TONE: Record<ChipTone, string> = {
  neutral: "border-stroke-strong text-ink-2",
  live: "border-stroke-strong bg-glass-strong text-ink",
  confirmed: "border-gold/45 bg-gold-soft text-gold-ink",
  problem: "border-danger/60 text-danger",
};

/** The live dot: pulses three times, then holds (contract: loops stop). */
export function LiveDot({ className }: { className?: string }) {
  return <span aria-hidden className={cn("inline-block size-1.5 shrink-0 rounded-full bg-ink animate-[q-pulse_1.6s_var(--ease-out-q)_3]", className)} />;
}

type Props =
  | { kind: "pass"; status: PassChip; label?: string; tone?: never; icon?: never; className?: string }
  | { kind: "deal"; status: DealStatus; label?: string; tone?: never; icon?: never; className?: string }
  | { kind?: undefined; status?: never; label: string; tone: ChipTone; icon?: React.ReactNode; className?: string };

/**
 * <StatusChip kind="pass" status={pass.status} />, <StatusChip kind="deal" status={deal.status} />,
 * or a free one: <StatusChip tone="live" label="Checking the channel" />. `label` overrides the words.
 */
export function StatusChip(props: Props) {
  const t = useT(common);
  let tone: ChipTone;
  let text: string;
  let iconNode: React.ReactNode = null;
  if (props.kind === "pass") {
    const m = PASS_STATUS[props.status];
    tone = m.tone;
    text = props.label ?? t(m.key);
    if (m.icon === "clock") iconNode = <Clock aria-hidden />;
  } else if (props.kind === "deal") {
    const m = DEAL_STATUS[props.status];
    tone = m.tone;
    text = props.label ?? t(m.key);
  } else {
    tone = props.tone;
    text = props.label;
    iconNode = props.icon ?? null;
  }
  if (!iconNode) {
    if (tone === "live") iconNode = <LiveDot />;
    else if (tone === "confirmed") iconNode = <Check aria-hidden />;
    else if (tone === "problem") iconNode = <AlertCircle aria-hidden />;
  }
  return (
    // keyed by the words: a status change remounts the chip, so it crossfades in with a 4 px rise
    <span
      key={`${tone}:${text}`}
      data-slot="status-chip"
      data-tone={tone}
      className={cn(
        "inline-flex h-7 w-fit shrink-0 items-center gap-1.5 rounded-full border px-2.5 text-label leading-none whitespace-nowrap",
        "animate-rise [&>svg]:size-3.5 [&>svg]:shrink-0",
        TONE[tone],
        props.className,
      )}
    >
      {iconNode}
      {text}
    </span>
  );
}

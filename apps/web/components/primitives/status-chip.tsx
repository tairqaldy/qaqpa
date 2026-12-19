"use client";

import { AlertCircle, AlertTriangle, Check, Clock, Lock } from "lucide-react";
import { AnimatePresence, motion, useReducedMotionConfig } from "motion/react";
import type { DealRole, DealStatus } from "@/lib/dto";
import {
  DEAL_KEY_OF_STATUS,
  PASS_LOOK,
  dealLook,
  type DealStatusKey,
  type Look,
  type PassStatusKey,
  type StatusIcon,
  type StatusTone,
} from "@/lib/flow/status";
import { useT } from "@/lib/i18n";
import { states } from "@/lib/i18n/flow/states";
import { cn } from "@/lib/utils";

/*
 * Status chips: one vocabulary (lib/flow/status.ts, .loop/web/flow-spec.md §1.1), the same words as the bot
 * and docs (lib/i18n/flow/states.ts). Five looks, no amber anywhere:
 *   neutral   outline, text-2                                settled (Active, Expired, Cancelled, Received)
 *   live      glass-strong, a dot that pulses 3 times, holds   Waiting for payment, Payment seen, Releasing …
 *   attention glass-strong, AlertCircle / Clock, no hue        Partly paid, Grace period, Problem reported
 *   money     gold: money confirmed for the viewer ONLY        You're in, Released (seller), Refunded (buyer)
 *   danger    red outline + AlertTriangle, never colour alone   Payout delayed, load failed, link not found
 * `quiet` turns money into neutral + Check: the chip beside a gold amount (D3, one gold text per viewport).
 * The old tone names stay: `confirmed` = money, `problem` = danger.
 */
export type ChipTone = StatusTone | "confirmed" | "problem";

const CANON: Record<ChipTone, StatusTone> = {
  neutral: "neutral",
  live: "live",
  attention: "attention",
  money: "money",
  danger: "danger",
  confirmed: "money",
  problem: "danger",
};

type ChipLook = Look & { key: `pass.${PassStatusKey}` | `deal.${DealStatusKey}` };

/** Pass chip states (§1.1.1): the PassDTO status, plus "youreIn" for the moment this visit watched. */
export const PASS_STATUS = Object.fromEntries(
  (Object.keys(PASS_LOOK) as PassStatusKey[]).map((k) => [k, { key: `pass.${k}`, ...PASS_LOOK[k] }]),
) as Record<PassStatusKey, ChipLook>;

/**
 * Server deal states read with nothing else known (§1.1.2; the operator's list): several read the same
 * to people. No role, so nothing here is gold. Deal pages pass `role` (and a key from statusView()).
 */
export const DEAL_STATUS = Object.fromEntries(
  (Object.keys(DEAL_KEY_OF_STATUS) as DealStatus[]).map((s) => {
    const k = DEAL_KEY_OF_STATUS[s];
    return [s, { key: `deal.${k}`, ...dealLook(k) }];
  }),
) as Record<DealStatus, ChipLook>;

const TONE: Record<StatusTone, string> = {
  neutral: "border-stroke-strong text-ink-2",
  live: "border-stroke-strong bg-glass-strong text-ink",
  attention: "border-ink/30 bg-glass-strong text-ink",
  money: "border-gold/45 bg-gold-soft text-gold-ink",
  danger: "border-danger/55 text-danger",
};

/** The default icon of a free chip with this tone. */
const TONE_ICON: Record<StatusTone, StatusIcon | null> = {
  neutral: null,
  live: "dot",
  attention: "alert",
  money: "check",
  danger: "warning",
};

/** The live dot: pulses three times, then holds (contract: loops stop). */
export function LiveDot({ className }: { className?: string }) {
  // reduced motion (the OS setting, or ?rm=1 in a preview): a static dot
  return (
    <span
      aria-hidden
      data-slot="live-dot"
      className={cn(
        "inline-block size-1.5 shrink-0 rounded-full bg-ink animate-[q-pulse_1.6s_var(--ease-out-q)_3] motion-reduce:animate-none [[data-rm]_&]:animate-none",
        className,
      )}
    />
  );
}

function IconFor({ name }: { name: StatusIcon }) {
  switch (name) {
    case "dot":
      return <LiveDot />;
    case "check":
      return <Check aria-hidden />;
    case "clock":
      return <Clock aria-hidden />;
    case "alert":
      return <AlertCircle aria-hidden />;
    case "lock":
      return <Lock aria-hidden />;
    case "warning":
      return <AlertTriangle aria-hidden />;
  }
}

type Common = { label?: string; quiet?: boolean; className?: string };
type Props =
  | (Common & { kind: "pass"; status: PassStatusKey; tone?: never; icon?: never; role?: never })
  | (Common & { kind: "deal"; status: DealStatus | DealStatusKey; role?: DealRole; tone?: never; icon?: never })
  | { kind?: undefined; status?: never; role?: never; label: string; tone: ChipTone; icon?: React.ReactNode; quiet?: boolean; className?: string };

const EASE = [0.2, 0.8, 0.2, 1] as const;

/**
 * <StatusChip kind="pass" status={view.key} />, <StatusChip kind="deal" status={view.key} role={deal.role} />
 * (a server DealStatus works too), or a free one: <StatusChip tone="live" label="Checking the channel" />.
 * `label` overrides the words. A change of words swaps them with the `chip` motion (§1.3): the new words
 * rise 4 px and fade in, the old ones fade out, 180 ms; nothing moves on the first render. Reduced motion:
 * opacity only, 150 ms.
 */
export function StatusChip(props: Props) {
  const t = useT(states);
  // the OS setting or a MotionConfig reducedMotion="always" above (?rm=1 in a preview)
  const reduce = useReducedMotionConfig();
  let look: Look;
  let text: string;
  let iconNode: React.ReactNode = null;
  if (props.kind === "pass") {
    const m = PASS_STATUS[props.status];
    look = m;
    text = props.label ?? t(m.key);
  } else if (props.kind === "deal") {
    const k: DealStatusKey = props.status in DEAL_KEY_OF_STATUS ? DEAL_KEY_OF_STATUS[props.status as DealStatus] : (props.status as DealStatusKey);
    look = dealLook(k, props.role);
    text = props.label ?? t(`deal.${k}`);
  } else {
    const tone = CANON[props.tone];
    look = { tone, icon: props.icon ? null : TONE_ICON[tone] };
    text = props.label;
    iconNode = props.icon ?? null;
  }
  if (props.quiet && look.tone === "money") look = { tone: "neutral", icon: "check" };
  const { tone, icon } = look;
  if (!iconNode && icon) iconNode = <IconFor name={icon} />;
  const ms = reduce ? 0.15 : 0.18;

  return (
    <span
      data-slot="status-chip"
      data-tone={tone}
      className={cn(
        "relative inline-flex h-7 w-fit shrink-0 items-center overflow-hidden rounded-full border px-2.5 text-label leading-none whitespace-nowrap",
        "transition-[color,background-color,border-color] duration-(--dur-ui) ease-q",
        TONE[tone],
        props.className,
      )}
    >
      {/* one stable copy of the words for screen readers; the animated copies are decoration */}
      <span className="sr-only">{text}</span>
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span
          key={`${tone}:${text}`}
          aria-hidden
          className="inline-flex items-center gap-1.5 [&>svg]:size-3.5 [&>svg]:shrink-0"
          initial={reduce ? { opacity: 0 } : { opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0, transition: { duration: ms, ease: EASE } }}
          exit={{ opacity: 0, transition: { duration: ms, ease: EASE } }}
        >
          {iconNode}
          {text}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}

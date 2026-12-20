"use client";

// The renew tray (flow spec §3.12; job P4): a Tray (bottom sheet below 768 px, 480 px dialog from 768) titled
// "Renew {plan.title}". Pure apart from one call: when it opens it asks `onQuote(1)` once (§3.12 item 1).
//
// Body, by phase:
//   pay      the period control (as §3.4: only when the plan has more than one period) · the pay body of §3.4
//            (PayPanel layout="stacked": the phone order at every width, the QR inline at 180 from 768 px instead
//            of the "Show QR" button). Until the first quote of this opening arrives (`quote === null`), a
//            Delayed skeleton holds the amount's place (200 ms delay, 400 ms minimum); a later period pick keeps
//            the amount and shows PayPanel's spinner (`quoting`), then rolls the digits that changed.
//   seen     a payment at 0 confirmations while the tray is open (`seenPayment`): the pay body folds (height and
//            opacity to 0, 320 ms ease-q) into the seen block of §3.6 (SeenCard, without its card), and the amount
//            moves across on the shared layoutId "renew-amount".
//   done     the renewal landed (a later `pass.expiresAt` than the tray opened with, or `renewed` turning true
//            while open): Check 20 + "Renewed", announced, for 1200 ms; then the tray closes itself
//            (onOpenChange(false)) with the `tray` motion. Latched until the next opening.
//   paused   a quote answered 409 (PLAN_PAUSED, `paused`): the channel no longer sells passes. The pay body gives
//            way to that one line (PausedNotice), with no period control, no skeleton and no retry.
// Demo mode (`onSimulate`, the server's in-memory wallet): once a quote is on screen, the Demo controls card
// ("Simulate payment", DemoPay `renewal`) sits right under the amount, before the pay button (PayPanel's `extra`), so
// it shows without scrolling the tray at 390 (at 320 its bottom edge may meet the footer); it pays the tray's quote,
// so a renewal can be shown without a wallet; the seen and done phases follow from the page's polling as for a real
// payment.
// A quote that fails for another reason than a paused plan (`quoteError`: 429, 500, no connection) leaves the period
// control on the period on screen and puts one line under it saying why (QuoteError).
// Footer, in pay and seen: the WatchLine (waiting with the block height, seen with the ring, or offline), pinned
// under the scrolling body (§3.12 item 3). The data shell keeps polling while the tray is open and for 15 min
// after it closes; that, the page's date roll and the gate moment (§3.12 item 5) are the screen's, not the tray's.
// Description under the title: when the time paid for starts (packages/core/src/passes.ts: a renewal is added
// after the current end date, or from the moment it settles at 1 confirmation if the pass has already ended).
// Reduced motion: opacity only (no fold, no layoutId, no rise); the skeleton holds still.

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotionConfig } from "motion/react";
import { Check } from "lucide-react";
import { useCoinUnit } from "@/components/primitives/network";
import { PayPanel, PriceFooter } from "@/components/primitives/pay-panel";
import { Delayed } from "@/components/primitives/delayed";
import { Tray } from "@/components/primitives/tray";
import { WatchLine } from "@/components/primitives/watch-line";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Skeleton } from "@/components/ui/skeleton";
import type { PassDTO, PaymentDTO, QuoteDTO } from "@/lib/dto";
import { clockDateTime } from "@/lib/flow/time";
import { durationLabel, formatZec, periodLabel, periodOptions } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { passInfo } from "@/lib/i18n/flow/pass-info";
import { passPay } from "@/lib/i18n/flow/pass-pay";
import { cn } from "@/lib/utils";
import { DemoPay } from "./demo-pay";
import { PausedNotice, QuoteError, type QuoteFailure } from "./notices";
import { SeenCard } from "./seen-card";

/** How long "Renewed" stays before the tray closes (§3.12 item 5). */
export const RENEWED_MS = 1200;
const EASE = [0.2, 0.8, 0.2, 1] as const;
const LAYOUT_ID = "renew-amount";

export interface RenewTrayProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  pass: Pick<PassDTO, "plan" | "address" | "expiresAt" | "lifetime">;
  /** The renewal quote. Null until the first quote asked for on this opening arrives (the skeleton shows). */
  quote: QuoteDTO | null;
  /** A quote for another period, or a fresh one after the hold ran out, is on its way. */
  quoting?: boolean;
  /**
   * Post `quote {periods}`. Called once with 1 when the tray opens, then on each period pick and when the price
   * hold reaches 0:00 (with the period on screen).
   */
  onQuote: (periods: number) => void;
  /** The newest payment at 0 confirmations (PassView.seenPayment): the pay body folds into the seen block. */
  seenPayment?: Pick<PaymentDTO, "at" | "zec"> | null;
  /** PassView.renewed. Turning true while the tray is open shows "Renewed", as does a later expiresAt. */
  renewed?: boolean;
  /** The block height for the WatchLine (until its own /api/health poll answers). */
  height?: number | null;
  /** The pass poll is failing: the WatchLine says "Connection lost. Retrying…". */
  offline?: boolean;
  /** Let the WatchLine poll /api/health (default). Fixtures and the kit page pass false. */
  pollHealth?: boolean;
  /** A frozen clock (ms) for fixtures. */
  now?: number;
  /** The pass still gives access (active or grace): the seen block says the new time is added (SeenCard `renewal`). */
  accessOpen?: boolean;
  /** A quote answered 409 (PLAN_PAUSED): the pay body is the "no longer sells passes" line instead. */
  paused?: boolean;
  /** The last quote failed otherwise (429, 500, no connection): one line under the period control. */
  quoteError?: QuoteFailure | null;
  /**
   * Demo mode only: post a simulated payment of the current quote and read the pass again (the pass page's
   * onSimulate). Shows the Demo controls under the amount, before the pay button.
   */
  onSimulate?: (fraction: number) => Promise<void>;
}

type Phase = "pay" | "seen" | "done" | "paused";

interface Session {
  open: boolean;
  /** expiresAt when this opening started. */
  exp: string | null;
  /** `renewed` when this opening started: only a change to true counts. */
  renewed: boolean;
  done: boolean;
}

function later(a: string | null, b: string | null): boolean {
  if (!a || !b) return false;
  const x = Date.parse(a);
  const y = Date.parse(b);
  return Number.isFinite(x) && Number.isFinite(y) && x > y;
}

export function RenewTray({
  open,
  onOpenChange,
  pass,
  quote,
  quoting = false,
  onQuote,
  seenPayment = null,
  renewed = false,
  height = null,
  offline = false,
  pollHealth = true,
  now,
  accessOpen = false,
  paused = false,
  quoteError = null,
  onSimulate,
}: RenewTrayProps) {
  const t = useT(passInfo);
  const tp = useT(passPay);
  const unit = useCoinUnit();
  const reduced = useReducedMotionConfig() === true;
  const [mountNow] = useState(() => Date.now());
  const clock = now ?? mountNow;
  const { plan } = pass;

  // One opening = one session: what the pass looked like when it opened, and whether "Renewed" has shown.
  const [session, setSession] = useState<Session>(() => ({ open, exp: pass.expiresAt, renewed, done: false }));
  if (session.open !== open) {
    setSession(open ? { open, exp: pass.expiresAt, renewed, done: false } : { ...session, open });
  }
  if (session.open && open && !session.done && (later(pass.expiresAt, session.exp) || (renewed && !session.renewed))) {
    setSession({ ...session, done: true });
  }
  const done = session.done;

  // Opening posts quote {periods: 1} at once, once per opening (a ref, so Strict Mode's second effect is a no-op).
  const ask = useRef(onQuote);
  useEffect(() => {
    ask.current = onQuote;
  });
  const asked = useRef(false);
  useEffect(() => {
    if (!open) {
      asked.current = false;
      return;
    }
    if (asked.current) return;
    asked.current = true;
    ask.current(1);
  }, [open]);

  // "Renewed" for 1200 ms, then close.
  const close = useRef(onOpenChange);
  useEffect(() => {
    close.current = onOpenChange;
  });
  useEffect(() => {
    if (!done || !open) return;
    const id = setTimeout(() => close.current(false), RENEWED_MS);
    return () => clearTimeout(id);
  }, [done, open]);

  // The period pick shows at once and follows the server's quote whenever one lands (as the pass pay card).
  const quoted = quote?.periods ?? 1;
  const [choice, setChoice] = useState(quoted);
  const [synced, setSynced] = useState({ periods: quoted, quoting, open });
  if (synced.periods !== quoted || synced.quoting !== quoting || synced.open !== open) {
    setSynced({ periods: quoted, quoting, open });
    if (!quoting) setChoice(quoted);
  }
  const options = periodOptions(plan.maxPeriods);
  const showPeriods = !pass.lifetime && plan.periodDays !== null && options.length > 1;
  const pick = (v: string) => {
    const n = Number(v);
    if (!v || !Number.isFinite(n) || n === choice) return;
    setChoice(n);
    onQuote(n);
  };

  const phase: Phase = done ? "done" : seenPayment ? "seen" : paused ? "paused" : "pay";

  // When the time paid for starts, from the end date this opening started with.
  const start = session.open ? session.exp : pass.expiresAt;
  const description = pass.lifetime || phase === "paused"
    ? undefined
    : start && Date.parse(start) > clock
      ? t("renew.addsAfter", { date: clockDateTime(start, t.lang, clock) })
      : t("renew.startsOnConfirm");

  const periodWords = (q: QuoteDTO) => {
    if (plan.periodDays === null) return tp("pay.lifetime");
    const one = durationLabel(plan.periodDays, t.lang);
    return q.periods > 1 ? tp("pay.times", { n: q.periods, period: one }) : one;
  };

  const periodControl = showPeriods ? (
    <ToggleGroup
      type="single"
      value={String(choice)}
      onValueChange={pick}
      aria-label={tp("pay.period")}
      className={cn("w-full", quoteError ? "mb-3" : "mb-6")}
      data-slot="period-control"
    >
      {options.map((n) => (
        <ToggleGroupItem
          key={n}
          value={String(n)}
          className="relative h-10 min-w-0 flex-auto px-2 tabular-nums before:absolute before:-inset-y-0.5 before:inset-x-0 before:content-['']"
        >
          {periodLabel(n, plan.periodDays, t.lang)}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  ) : null;

  const payBody = quote ? (
    <PayPanel
      layout="stacked"
      title={tp("pay.title")}
      label={tp("pay.label")}
      zec={quote.zec}
      kzt={quote.kzt}
      footer={<PriceFooter words={periodWords(quote)} expiresAt={quote.expiresAt} onExpire={() => onQuote(choice)} now={now} />}
      uri={quote.uri}
      address={pass.address}
      addressNote={tp("pay.addressNote")}
      layoutId={LAYOUT_ID}
      busy={quoting}
      buttonLabel={tp("pay.button", { amount: formatZec(quote.zec), unit })}
      extra={onSimulate ? <DemoPay renewal disabled={quoting} onSimulate={onSimulate} headingAs="h3" className="mt-1" /> : undefined}
    />
  ) : null;

  // Each phase's wrapper: it fades in, and on its way out folds (height, its 4 px focus-ring room and opacity to
  // 0 in 320 ms) so what follows moves up in the same time. The seen block brings its own rise (SeenCard `enter`)
  // and its amount arrives on the shared layoutId, so its wrapper doesn't fade. Reduced motion: 150 ms fades.
  const fold = reduced
    ? { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 }, transition: { duration: 0.15, ease: "linear" as const } }
    : {
        initial: { opacity: 0 },
        animate: { opacity: 1 },
        exit: { opacity: 0, height: 0, paddingTop: 0, paddingBottom: 0 },
        transition: { duration: 0.32, ease: EASE },
      };
  const seenFold = reduced ? fold : { ...fold, initial: false as const };
  // overflow-hidden for the fold; -m-1 p-1 keeps room for the 2 px focus ring at its 2 px offset.
  const wrap = "-m-1 min-w-0 overflow-hidden p-1";

  const watch = phase === "done" || phase === "paused" ? undefined : (
    <WatchLine
      state={offline ? "offline" : phase === "seen" ? "seen" : "waiting"}
      height={height}
      confirmations={phase === "seen" ? { have: 0, need: 1 } : undefined}
      poll={pollHealth}
      className="w-full"
    />
  );

  return (
    <Tray open={open} onOpenChange={onOpenChange} title={t("renew.title", { plan: plan.title })} description={description} footer={watch}>
      <div data-slot="renew-tray" data-phase={quote || phase !== "pay" ? phase : "loading"} className="grid min-w-0">
        <AnimatePresence initial={false}>
          {phase === "pay" && (
            <motion.div key="pay" className={wrap} {...fold}>
              {periodControl}
              {quoteError && <QuoteError key={quoteError.n} error={quoteError.kind} className="mb-6" />}
              <Delayed show={quote === null} ready={payBody}>
                <PaySkeleton label={t("renew.loading")} />
              </Delayed>
            </motion.div>
          )}
          {phase === "paused" && (
            <motion.div key="paused" className={wrap} {...fold}>
              <PausedNotice />
            </motion.div>
          )}
          {phase === "seen" && (
            <motion.div key="seen" className={wrap} {...seenFold}>
              <SeenCard
                payment={seenPayment}
                now={now}
                enter
                layoutId={LAYOUT_ID}
                renewal={accessOpen}
                headingAs="h3"
                className="border-0 bg-transparent p-0 shadow-none sm:p-0"
              />
            </motion.div>
          )}
          {phase === "done" && (
            <motion.div key="done" className={wrap} {...fold}>
              <div role="status" data-slot="renewed" className="grid justify-items-center gap-3 py-8 text-center">
                <motion.span
                  aria-hidden
                  className="grid size-12 place-items-center rounded-full border border-stroke-strong bg-glass-strong text-ink"
                  initial={reduced ? false : { scale: 0.8, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={{ duration: 0.18, ease: EASE }}
                >
                  <Check className="size-5" />
                </motion.span>
                <p className="text-h2">{t("renew.done")}</p>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </Tray>
  );
}

/**
 * The stacked pay body's shape while the first quote is on its way: the label, the amount, the price line, the
 * pay button and its note, "or copy", the address (three lines) and the QR button (the 180 px QR from 768 px).
 * The blocks pulse three times and hold (contract: loops stop); reduced motion holds them still.
 */
function PaySkeleton({ label }: { label: string }) {
  // ink at 8%: a visible block on the dark and the light glass alike (surface-3 vanishes on light glass).
  const block = "bg-ink/8";
  return (
    <div data-slot="renew-skeleton" className="grid min-w-0">
      <span className="sr-only" role="status">
        {label}
      </span>
      <Skeleton className={cn("h-3 w-28 rounded-chip", block)} />
      <Skeleton className={cn("mt-3 h-11 w-3/4 md:h-14", block)} />
      <Skeleton className={cn("mt-3 h-3.5 w-1/2 rounded-chip", block)} />
      <Skeleton className={cn("mt-4 h-12 w-full", block)} />
      <Skeleton className={cn("mt-3 h-3 w-4/5 justify-self-center rounded-chip", block)} />
      <div aria-hidden className="mt-6 flex items-center gap-3">
        <span className="h-px flex-1 bg-stroke" />
        <Skeleton className={cn("h-3 w-14 rounded-chip", block)} />
        <span className="h-px flex-1 bg-stroke" />
      </div>
      <Skeleton className={cn("mt-4 h-3 w-16 rounded-chip", block)} />
      <Skeleton className={cn("mt-2 h-4 w-full rounded-chip", block)} />
      <Skeleton className={cn("mt-1.5 h-4 w-full rounded-chip", block)} />
      <Skeleton className={cn("mt-1.5 h-4 w-2/3 rounded-chip", block)} />
      <Skeleton className={cn("mt-3 h-11 w-full md:hidden", block)} />
      <Skeleton className={cn("mt-4 hidden size-[180px] justify-self-center rounded-card md:block", block)} />
    </div>
  );
}

"use client";

// A pass in the Mini App (.loop/web/miniapp-spec.md §1.2 `pass`). The state card says where the pass stands:
// access until a date, lifetime, grace, partly paid (with a bar), payment seen (the CSS coin turning slowly) or
// not paid yet (the plan's period; the price and the address stay on the web page). MainButton (wired by the app)
// is the one thing a member needs now (lib/tg/view.ts passMainAction): "Get an invite link" while access is
// safe, "Renew on the web" in grace or near the end, "Pay on the web" while unpaid. The other of invite and renew
// stays in the page. Payments use the Mini App's list style; "Delete my data" is the web's own part, reused.
// No address, QR, URI or amount to send. "You're in" (gold, the open coin fading in) shows only when this screen
// watched the pass become active. Pure: props in, UI out.

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ArrowUpRight, Globe, Infinity as InfinityIcon, Send } from "lucide-react";
import { CoinSpinner } from "@/components/coin/coin-spinner";
import { DeleteMyData } from "@/components/pass/parts/forget";
import { Tenge } from "@/components/primitives/money";
import { StatusChip } from "@/components/primitives/status-chip";
import { Button } from "@/components/ui/button";
import { countLabel, periodLabel } from "@/lib/format";
import { clockDateTime, clockRelative } from "@/lib/flow/time";
import { useT } from "@/lib/i18n";
import { states } from "@/lib/i18n/flow/states";
import { tg } from "@/lib/i18n/tg";
import type { TgPassDetailDTO } from "@/lib/tg/types";
import { daysLeft, paidZec, passMainAction, tgPassKey } from "@/lib/tg/view";
import { CoinStill } from "../parts/coin-still";
import { PaymentsList } from "../parts/payments-list";
import { ScreenHead } from "../parts/screen-head";

export interface PassScreenProps {
  pass: TgPassDetailDTO;
  now: number;
  /** This screen saw the pass turn active or grace (the "You're in" moment). */
  justIn: boolean;
  onInvite: () => void;
  /** Renew on the web, when MainButton is the invite. */
  onRenew: () => void;
  /** POST forget; resolves on 204. */
  onForget: () => Promise<void>;
  /** After the forget tray has closed. */
  onForgotten: () => void;
}

const EASE = [0.2, 0.8, 0.2, 1] as const;

/** The state card's headline: one step under the screen title (17 px, 600). */
const HEAD = "text-[1.0625rem] leading-snug font-semibold tracking-[-0.01em] text-ink text-balance";

function ratio(paid: string, price: string): number {
  const a = Number(paid);
  const b = Number(price);
  if (!Number.isFinite(a) || !Number.isFinite(b) || b <= 0) return 0;
  return Math.max(0, Math.min(1, a / b));
}

export function PassScreen({ pass, now, justIn, onInvite, onRenew, onForget, onForgotten }: PassScreenProps) {
  const t = useT(tg);
  const ts = useT(states);
  const reduce = useReducedMotion();
  const key = tgPassKey(pass.status, justIn);
  const live = pass.status === "active" || pass.status === "grace";
  const action = passMainAction(pass, now);
  const date = (iso: string) => clockDateTime(iso, t.lang, now);
  // "Ends in 12 days" in full words over a day; under it the clock's "in 5 h".
  const endsIn = (iso: string) => {
    const days = daysLeft(iso, now);
    return days === null ? t("pass.endsIn", { relative: clockRelative(iso, t.lang, now) }) : t("pass.endsInDays", { days: countLabel(days, "day", t.lang), n: days });
  };

  let card: React.ReactNode;
  if (live && pass.lifetime) {
    card = (
      <div className="flex items-center gap-3">
        <InfinityIcon aria-hidden className="size-6 shrink-0 text-ink" strokeWidth={1.75} />
        <p className={HEAD}>{t("pass.lifetime")}</p>
      </div>
    );
  } else if (pass.status === "grace" && pass.graceEndsAt) {
    card = (
      <div className="grid gap-1.5">
        <p className={HEAD}>{t("pass.grace", { date: date(pass.graceEndsAt) })}</p>
        <p className="text-small text-ink-2">{t("pass.graceNote")}</p>
      </div>
    );
  } else if (pass.status === "active" && pass.expiresAt) {
    card = (
      <div className="grid gap-1.5">
        <p className={HEAD}>{t("pass.until", { date: date(pass.expiresAt) })}</p>
        <p className="text-small text-ink-2">{endsIn(pass.expiresAt)}</p>
      </div>
    );
  } else if (pass.status === "partial" && pass.partial) {
    const r = ratio(pass.partial.paidKzt, pass.partial.priceKzt);
    card = (
      <div className="grid gap-3">
        <p className={HEAD}>
          {fill(t("pass.partial", { paid: "\u0000", price: "\u0001" }), [
            <Tenge key="a" kzt={pass.partial.paidKzt} />,
            <Tenge key="b" kzt={pass.partial.priceKzt} className="text-ink-2" />,
          ])}
        </p>
        <div
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(r * 100)}
          aria-label={ts("pass.partial")}
          className="h-1.5 overflow-hidden rounded-full bg-surface-3"
        >
          <span className="block h-full rounded-full bg-ink" style={{ width: `${Math.max(4, r * 100)}%` }} />
        </div>
        <p className="text-small text-pretty text-ink-2">{t("pass.partialNote")}</p>
      </div>
    );
  } else if (pass.status === "seen") {
    card = (
      <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-4">
        <CoinSpinner state="seen" size={44} decorative />
        <p className="text-body text-pretty text-ink">{t("pass.seen")}</p>
      </div>
    );
  } else if (pass.status === "awaiting") {
    card = (
      <div className="grid gap-1.5">
        <p className={HEAD}>{t("pass.awaiting")}</p>
        <p className="text-body text-ink">{pass.lifetime ? t("pass.lifetime") : t("pass.periodOf", { period: periodLabel(1, pass.plan.periodDays, t.lang) })}</p>
        <p className="text-small text-pretty text-ink-2">{t("pass.awaitingNote")}</p>
      </div>
    );
  } else {
    card = null;
  }

  return (
    <div className="grid min-w-0 gap-6">
      <ScreenHead
        eyebrow={pass.planTitle}
        title={t("pass.title", { number: pass.number })}
        meta={<StatusChip kind="pass" status={key} />}
      />

      <AnimatePresence initial={false}>
        {justIn && live && (
          <motion.div
            key="in"
            initial={{ opacity: 0, y: reduce ? 0 : 8 }}
            animate={{ opacity: 1, y: 0, transition: { duration: reduce ? 0.15 : 0.32, ease: EASE } }}
            className="glass-strong flex items-center gap-4 rounded-card p-4"
          >
            <CoinStill open size={56} />
            <p className="text-body font-medium text-pretty text-gold-ink">{t("pass.youreIn")}</p>
          </motion.div>
        )}
      </AnimatePresence>

      {card && <div className="surface rounded-card p-5">{card}</div>}

      {action === "invite" && (
        <div className="grid justify-items-center gap-1 text-center">
          <p className="px-1 text-small text-pretty text-ink-2">{t("pass.inviteNote")}</p>
          {!pass.lifetime && (
            <>
              <Button variant="secondary" size="lg" className="mt-1" onClick={onRenew}>
                {t("pass.renew")}
                <ArrowUpRight aria-hidden className="size-4" />
              </Button>
              <p className="px-1 text-small text-ink-2">{t("pass.whyWeb")}</p>
            </>
          )}
        </div>
      )}

      {(action === "pay" || action === "renew") && (
        <p className="flex items-start gap-2 px-1 text-small text-pretty text-ink-2">
          <Globe aria-hidden className="mt-[0.2em] size-3.5 shrink-0 text-ink" />
          {t("pass.whyWeb")}
        </p>
      )}

      {live && pass.channelUrl && action !== "invite" && (
        <div className="grid gap-2">
          <Button variant="secondary" size="lg" className="w-full" onClick={onInvite}>
            <Send aria-hidden />
            {t("pass.invite")}
          </Button>
          <p className="px-1 text-center text-small text-ink-2">{t("pass.inviteNote")}</p>
        </div>
      )}

      <PaymentsList payments={pass.payments} now={now} />

      {/* "Still confirming" alone reads like an error on a pass that is fine: the button comes back once it confirms.
          `telegram`: every pass here belongs to this Telegram account, so the tray says Qaqpa unlinks it. */}
      <DeleteMyData
        number={pass.number}
        canForget={pass.forget.allowed}
        reason={pass.forget.reason === "confirming" ? null : pass.forget.reason}
        paidZec={paidZec(pass.payments)}
        partial={pass.status === "partial"}
        telegram
        forget={onForget}
        onDeleted={onForgotten}
        className="pt-2"
      />
    </div>
  );
}

/** Puts React nodes where "\0" and "\1" stand in a translated sentence. */
function fill(text: string, nodes: React.ReactNode[]): React.ReactNode[] {
  return text.split(/([\u0000\u0001])/).map((part, i) => {
    if (part === "\u0000") return nodes[0];
    if (part === "\u0001") return nodes[1];
    return <span key={`s${i}`}>{part}</span>;
  });
}

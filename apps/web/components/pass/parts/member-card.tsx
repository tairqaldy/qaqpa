"use client";

import { useId, useState } from "react";
import { RotateCw, Send } from "lucide-react";
import { BOT_HANDLE, BOT_URL } from "@/components/content/links";
import { DigitRoll } from "@/components/primitives/digit-roll";
import { RelativeClock } from "@/components/primitives/relative-clock";
import { StatusChip } from "@/components/primitives/status-chip";
import { Button } from "@/components/ui/button";
import type { PassDTO } from "@/lib/dto";
import { accessUntil } from "@/lib/flow/pass-view";
import { clockDateTime } from "@/lib/flow/time";
import { useT } from "@/lib/i18n";
import { fillTemplate, passStatus } from "@/lib/i18n/flow/pass-status";
import { cn } from "@/lib/utils";
import { PausedNotice } from "./notices";
import { DEMO_TELEGRAM_URL } from "./youre-in";

export type MemberCardKind = "member" | "grace" | "expired";

/**
 * The settled pass cards (flow spec §3.9–§3.11; `card` of lib/flow/pass-view.ts): a solid card, radius 20,
 * left-aligned, for a visit after the pass opened.
 * - `member` (Active, §3.9): title "Active until {date}" and the relative time under it; "Open in Telegram"
 *   (primary) and "Renew" (secondary). A renewal rolls the date's changed digits (DigitRoll, §3.12).
 *   Lifetime: "Lifetime pass" and no Renew. The coin is already open (no moment).
 * - `grace` (§3.10): chip "Grace period" (attention, Clock); "Your pass ended on {expiresAt}"; access lasts until
 *   expiresAt + plan.graceDays (accessUntil of pass-view.ts) with the relative time; "Renew" (primary), "Open in
 *   Telegram" (secondary).
 * - `expired` (§3.11): chip "Expired" (neutral); "This pass has ended"; it ended at accessUntil; "Renew".
 *   No canvas here: the screen shows the coin still.
 * `onRenew` opens the renew tray (§3.12). `paused`: a quote answered 409 (the channel no longer sells passes), so the
 * "no longer sells passes" line stands in Renew's place ("focus": it replaced Renew after the renew tray, and takes the
 * keyboard if Renew had it). Dates are Almaty time (lib/flow/time.ts); `now` freezes the clock. `demo`: "Open in
 * Telegram" opens the Mini App on sample data, with the demo line under it (as YoureIn's DEMO_TELEGRAM_URL).
 */
export function MemberCard({
  card,
  pass,
  onRenew,
  paused = null,
  now,
  chip = true,
  bound = false,
  demo = false,
  headingAs: Heading = "h2",
  className,
}: {
  card: MemberCardKind;
  pass: Pick<PassDTO, "expiresAt" | "lifetime" | "telegramUrl" | "plan">;
  onRenew: () => void;
  /** The plan no longer sells passes: the paused line in Renew's place ("focus": after the renew tray closed). */
  paused?: "line" | "focus" | null;
  /** A frozen clock (ms) for fixtures; leave out for live relative words. */
  now?: number;
  /** The grace and expired chips (§3.10, §3.11); turn them off where the head already shows the same chip. */
  chip?: boolean;
  /** A Telegram account holds the pass (heldByTelegram); otherwise "Open in Telegram" says what the bot does first. */
  bound?: boolean;
  /** The server runs in demo mode: its bot isn't on Telegram, so the button opens the Mini App on sample data. */
  demo?: boolean;
  headingAs?: "h2" | "h3";
  className?: string;
}) {
  const t = useT(passStatus);
  const id = useId();
  const [mountNow] = useState(() => Date.now());
  const clockNow = now ?? mountNow;
  const lifetime = pass.lifetime || pass.plan.periodDays === null;
  const end = pass.expiresAt;
  const until = accessUntil(pass);
  const date = (iso: string) => <span className="whitespace-nowrap tabular-nums">{clockDateTime(iso, t.lang, clockNow)}</span>;
  const telegram = demo ? DEMO_TELEGRAM_URL : (pass.telegramUrl ?? BOT_URL);

  const open = (variant: "primary" | "secondary") => (
    <Button asChild variant={variant} size="lg" className="w-full sm:w-auto">
      <a href={telegram} target="_blank" rel="noopener noreferrer">
        <Send aria-hidden />
        {t("member.open")}
        <span className="sr-only"> ({t("newTab")})</span>
      </a>
    </Button>
  );
  // A paused plan: no Renew (the line goes under the actions instead).
  const renew = (variant: "primary" | "secondary") =>
    paused ? null : (
      <Button type="button" variant={variant} size="lg" aria-haspopup="dialog" onClick={onRenew} className="w-full sm:w-auto">
        <RotateCw aria-hidden />
        {t("member.renew")}
      </Button>
    );

  let head: React.ReactNode;
  let body: React.ReactNode = null;
  let actions: React.ReactNode;
  if (card === "member") {
    head = lifetime || !end ? t("member.lifetime") : fillTemplate(t("member.title"), { date: <DigitRoll text={clockDateTime(end, t.lang, clockNow)} /> });
    body = !lifetime && end ? <RelativeClock to={end} now={now} className="text-body text-ink-2" /> : null;
    actions = (
      <>
        {open("primary")}
        {!lifetime && renew("secondary")}
      </>
    );
  } else if (card === "grace") {
    head = end ? fillTemplate(t("grace.title"), { endDate: date(end) }) : t("expired.title");
    body = until ? (
      <p className="prose-width text-body text-ink-2">
        {fillTemplate(t(paused ? "grace.bodyPaused" : "grace.body"), { accessUntil: date(until), relative: <RelativeClock to={until} now={now} /> })}
      </p>
    ) : null;
    actions = (
      <>
        {renew("primary")}
        {open(paused ? "primary" : "secondary")}
      </>
    );
  } else {
    head = t("expired.title");
    body = (
      <p className="prose-width text-body text-ink-2">
        {until
          ? fillTemplate(t(paused ? "expired.bodyPaused" : "expired.body"), { accessUntil: date(until) })
          : t(paused ? "expired.bodyNoDatePaused" : "expired.bodyNoDate")}
      </p>
    );
    actions = renew("primary");
  }

  return (
    <section aria-labelledby={id} data-card={card} className={cn("surface grid min-w-0 p-6 sm:p-8", className)}>
      {chip && card !== "member" && <StatusChip kind="pass" status={card === "grace" ? "grace" : "expired"} className="mb-3" />}
      <Heading id={id} className="text-h2 break-words">
        {head}
      </Heading>
      {body && <div className={card === "member" ? "mt-1" : "mt-2"}>{body}</div>}
      {card === "expired" && paused ? null : <div className="mt-6 grid gap-3 sm:flex sm:flex-wrap">{actions}</div>}
      {paused && <PausedNotice takeFocus={paused === "focus" ? "ifLost" : undefined} className={card === "expired" ? "mt-6" : "mt-3"} />}
      {/* Where "Open in Telegram" shows and no account holds the pass yet: what the bot does when it opens. */}
      {card !== "expired" && (demo || !bound) && (
        <p className="mt-3 prose-width text-small text-pretty">{demo ? t("in.demo", { bot: BOT_HANDLE }) : t("in.joinedBot")}</p>
      )}
    </section>
  );
}

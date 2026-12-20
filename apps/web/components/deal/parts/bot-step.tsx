"use client";

// BotStep (.loop/web/flow-spec.md §4.4a, D11; job D3): the last block of the deal page's state card.
// Kepil actions happen in the bot, where the side's Telegram account proves who acts (`checkActor`); the page is a
// live mirror and a page link is only a key to look. So this block names the bot button to press, in quotes and
// word for word (lib/i18n/flow/deal-bot.ts `bot.*` = packages/core/src/texts.ts `btn.*`), and links to the bot.
//
//   hairline (the parent puts it 16 px below the card's previous block)
//   "In the bot"                                         text-label
//   8   one sentence naming the button                   text-body, crossfades (`chip`, 180 ms) when the step changes
//   16  [Send] Open the bot → t.me/atd_zcash_bot          new tab; primary, secondary for waitOther (nothing to press)
//   12  [Lock] Actions happen in the bot … only look.     text-small text-2
// On the demo server (`demo`) its bot is simulated: @atd_zcash_bot is the live server's bot and knows none of the demo
// deals, so there is no link (never a dead one). One line takes the button's place instead, as the pass page does with
// its Telegram button (passStatus `in.demo`): "Demo: the bot is simulated on this server, so the Demo controls … take
// its steps. On the live server this step happens in @atd_zcash_bot." (FlaskConical, text-small, the handle as text).
// A demo side that answered 401 (`DemoLocked`, set by the deal screen): a Telegram account holds it, so the page can't
// act for it, and the bot is still the simulated one. The Lock line says only that account can take the steps; still no
// link (focusable from script: the shell moves focus here when the demo controls go).
//
// Pure: props in, no fetch. `step` comes from deriveDeal(...).botStep (lib/flow/deal-view.ts).

import { createContext, useContext } from "react";
import { AnimatePresence, motion, useReducedMotionConfig } from "motion/react";
import { FlaskConical, Lock, Send } from "lucide-react";
import { BOT_HANDLE, BOT_URL } from "@/components/content/links";
import { Money } from "@/components/primitives/money";
import { Button } from "@/components/ui/button";
import type { DealDTO, DealRole } from "@/lib/dto";
import type { BotStepKind } from "@/lib/flow/deal-view";
import { useT } from "@/lib/i18n";
import { dealBot } from "@/lib/i18n/flow/deal-bot";
import { fillTemplate } from "@/lib/i18n/flow/pass-status";
import { cn } from "@/lib/utils";

export type { BotStepKind } from "@/lib/flow/deal-view";

export interface BotStepProps {
  step: BotStepKind;
  /** The viewer's side. */
  role: DealRole;
  /** The deal; only `sellerGets` is read (the verdict sentence). */
  deal: Pick<DealDTO, "sellerGets">;
  /**
   * deal.demo: the bot is simulated and the page can act too, so "Open the bot" (the live bot, which has no such deal)
   * and the "only look" line give way to the demo line.
   */
  demo: boolean;
  className?: string;
}

const EASE = [0.2, 0.8, 0.2, 1] as const;

/**
 * A demo deal whose side answered 401 (deal-page.tsx `locked`, provided by DealScreen): a Telegram account holds this
 * side. The bot is still the demo server's simulated one, so BotStep shows its locked line with no link to the live bot,
 * and the hand-over card drops its note about the demo control (the controls are gone).
 */
export const DemoLocked = createContext(false);

export function BotStep({ step, role, deal, demo, className }: BotStepProps) {
  const t = useT(dealBot);
  const locked = useContext(DemoLocked) && demo;
  const reduce = useReducedMotionConfig() === true;
  const s = reduce ? 0.15 : 0.18;
  const other: DealRole = role === "buyer" ? "seller" : "buyer";
  const waiting = step === "waitOther";

  const sentence = (() => {
    switch (step) {
      case "waitOther":
        return t("step.waitOther", { other: t(`step.other.${other}`) });
      case "accept":
        return t("step.accept", { accept: t("bot.accept"), kind: t(`step.kind.${role}`) });
      case "deliver":
        return t("step.deliver", { delivered: t("bot.delivered") });
      case "verdict":
        return fillTemplate(t("step.verdict", { received: t("bot.received"), problem: t("bot.problem") }), {
          amount: <Money zec={deal.sellerGets.zec} size="inherit" />,
        });
    }
  })();

  return (
    <div data-slot="bot-step" data-step={step} className={cn("grid min-w-0 border-t border-stroke pt-4", className)}>
      <p className="text-label">{t("step.label")}</p>
      <div className="relative mt-2 min-w-0">
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.p
            key={step}
            className="text-body text-ink"
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0, transition: { duration: s, ease: EASE } }}
            exit={{ opacity: 0, transition: { duration: s, ease: EASE } }}
          >
            {sentence}
          </motion.p>
        </AnimatePresence>
      </div>
      {locked ? (
        <p tabIndex={-1} className="mt-3 flex items-start gap-1.5 text-small text-pretty outline-none" data-bot-line="locked">
          <Lock aria-hidden className="mt-[0.2em] size-3.5 shrink-0" />
          <span className="min-w-0">{t("step.demoLocked")}</span>
        </p>
      ) : demo ? (
        <p className="mt-3 flex items-start gap-1.5 text-small text-pretty" data-bot-line="demo">
          <FlaskConical aria-hidden className="mt-[0.2em] size-3.5 shrink-0" />
          <span className="min-w-0">{t("step.demo", { bot: BOT_HANDLE })}</span>
        </p>
      ) : (
        <>
          <Button
            asChild
            variant={waiting ? "secondary" : "primary"}
            size="lg"
            className="mt-4 w-full sm:h-12 md:h-10 md:w-fit md:justify-self-start md:px-4"
          >
            <a href={BOT_URL} target="_blank" rel="noopener noreferrer" data-bot-link="">
              <Send aria-hidden />
              {t("step.open")}
              <span className="sr-only"> {t("step.newTab")}</span>
            </a>
          </Button>
          <p className="mt-3 flex items-start gap-1.5 text-small" data-bot-line="live">
            <Lock aria-hidden className="mt-[0.2em] size-3.5 shrink-0" />
            <span>{t("step.live")}</span>
          </p>
        </>
      )}
    </div>
  );
}

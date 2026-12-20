"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { motion, useReducedMotionConfig } from "motion/react";
import { Send } from "lucide-react";
import { BOT_HANDLE, BOT_URL } from "@/components/content/links";
import { GlassHero } from "@/components/primitives/glass-hero";
import { Money } from "@/components/primitives/money";
import { RelativeClock } from "@/components/primitives/relative-clock";
import { StatusChip } from "@/components/primitives/status-chip";
import { Button } from "@/components/ui/button";
import { clockDateTime } from "@/lib/flow/time";
import { useT } from "@/lib/i18n";
import { passStatus } from "@/lib/i18n/flow/pass-status";
import { cn } from "@/lib/utils";
import { headerBottom, scrollUnderHeader } from "./scroll";

const EASE = [0.2, 0.8, 0.2, 1] as const;
/**
 * The moment (flow spec §3.8), in ms from the poll that returned active: the card crossfades in at 0, then the
 * title, body, button and facts rise; the button takes focus at 520 and the screen reader line is said at 640.
 * The moment ends when the facts have risen (640 + 320). Reduced motion: one 150 ms crossfade, then focus and
 * the line at once.
 */
const AT = { title: 200, body: 320, button: 520, facts: 640, end: 960 } as const;
const REDUCED_AT = 150;
/** Room kept around the button when the moment scrolls it into view. */
const FOCUS_ROOM = 16;

/**
 * Demo mode: the bot is the server's in-process fake (no such account on Telegram), so "Open in Telegram" opens the
 * Mini App on sample data instead (docs/miniapp.md §5.1), and the line under it says so (passStatus `in.demo`).
 */
export const DEMO_TELEGRAM_URL = "/tg?mock=subscriber";

/** One block of the moment: y 8 → 0 and opacity, 320 ms, from `at` ms. With `on` false it renders still. */
function Rise({ at, on, className, children }: { at: number; on: boolean; className?: string; children: ReactNode }) {
  return (
    <motion.div
      className={className}
      data-rise-at={on ? at : undefined}
      initial={on ? { opacity: 0, y: 8 } : false}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: at / 1000, duration: 0.32, ease: EASE }}
    >
      {children}
    </motion.div>
  );
}

/**
 * The You're in card (flow spec §3.8, R6, R32; `card: "in"` of lib/flow/pass-view.ts): the page's one glass hero
 * (radius 28, centred). The chip "You're in" is its one gold text (D3); the paid amount stays text-1.
 *   chip · 16 · title (display-2) · 8 · body (lead, 40ch) · 24 · "Open in Telegram" (48, full width on mobile)
 *   · 8 · the Telegram line (a bound pass: the bot lets that account in; a pass bought on the web: the bot links
 *   it and sends a one-time invite) · 24 · facts: Active until / Paid · 16 · keep-this-link note
 * `play` runs the moment (PassView.playGate). It is read at mount only, so the parent may drop it once the
 * moment ended (markGatePlayed) without replaying or remounting anything; remount (a new `key`) to play again.
 * An unmount mid-moment (the poll returned another state) cancels every timer: the new state wins at once.
 * `announce` (default on): the moment moves focus to the button (preventScroll; if the button is off screen, it is
 * then scrolled into view) and says passStatus `announce.in` through the card's aria-live region. `onMomentEnd`
 * fires when the moment is over. `demo`: the button opens DEMO_TELEGRAM_URL, with the demo line under it.
 * The coin is the screen's (P6): it opens in the same moment from Coin.setState("confirmed").
 */
export function YoureIn({
  expiresAt,
  lifetime,
  paidZec,
  telegramUrl,
  bound = false,
  demo = false,
  play = false,
  announce = true,
  now,
  onMomentEnd,
  headingAs: Heading = "h2",
  className,
}: {
  expiresAt: string | null;
  lifetime: boolean;
  /** Sum of the pass's payments (PassView.paidZec). */
  paidZec: string;
  /** The bot's /start link (PassDTO.telegramUrl); the bot itself when the DTO has none. */
  telegramUrl: string | null;
  /** A Telegram account holds the pass (heldByTelegram): the line under the button says the bot lets it in. */
  bound?: boolean;
  /** The server runs in demo mode: its bot isn't on Telegram (see DEMO_TELEGRAM_URL). */
  demo?: boolean;
  play?: boolean;
  announce?: boolean;
  /** A frozen clock (ms) for fixtures; leave out for live relative words. */
  now?: number;
  onMomentEnd?: () => void;
  headingAs?: "h2" | "h3";
  className?: string;
}) {
  const t = useT(passStatus);
  const id = useId();
  const reduced = useReducedMotionConfig() === true;
  const [playing] = useState(play);
  const [mountNow] = useState(() => Date.now());
  const [said, setSaid] = useState("");
  const linkRef = useRef<HTMLAnchorElement>(null);
  const on = playing && !reduced;

  // The latest callback and words, read by the moment's timers without restarting them.
  const latest = useRef({ onMomentEnd, line: "" });
  useEffect(() => {
    latest.current = { onMomentEnd, line: t("announce.in") };
  });

  useEffect(() => {
    if (!playing) return;
    const at = (ms: number) => (reduced ? REDUCED_AT : ms);
    const ids: ReturnType<typeof setTimeout>[] = [];
    if (announce) {
      ids.push(
        setTimeout(() => {
          const link = linkRef.current;
          if (!link) return;
          link.focus({ preventScroll: true });
          // Focus never lands off screen: under the sticky header, or below the fold on a short window.
          const box = link.getBoundingClientRect();
          const top = headerBottom();
          if (box.top < top) scrollUnderHeader(box.top - FOCUS_ROOM, reduced);
          else if (box.bottom > window.innerHeight) scrollUnderHeader(box.bottom + FOCUS_ROOM - window.innerHeight + top, reduced);
        }, at(AT.button)),
      );
      ids.push(setTimeout(() => setSaid(latest.current.line), at(AT.facts)));
    }
    ids.push(setTimeout(() => latest.current.onMomentEnd?.(), at(AT.end)));
    return () => ids.forEach(clearTimeout);
  }, [playing, reduced, announce]);

  const noEnd = lifetime || !expiresAt;
  const clockNow = now ?? mountNow;

  return (
    <GlassHero
      as="section"
      aria-labelledby={id}
      data-card="in"
      data-moment={playing ? "play" : "still"}
      className={cn(
        "grid min-w-0 justify-items-center p-6 text-center sm:p-8",
        // opacity only (q-fade, components/flow/view-transitions.css): no transform even for a frame under ?rm=1
        playing && (reduced ? "animate-[q-fade_150ms_linear_both]" : "animate-[q-fade_180ms_var(--ease-out-q)_both]"),
        className,
      )}
    >
      <StatusChip kind="pass" status="youreIn" />
      <Rise at={AT.title} on={on} className="mt-4 max-w-full">
        <Heading id={id} className="text-display-2 break-words">
          {t("in.title")}
        </Heading>
      </Rise>
      <Rise at={AT.body} on={on} className="mt-2 max-w-[40ch]">
        <p className="text-lead text-balance">{t("in.body")}</p>
      </Rise>
      <Rise at={AT.button} on={on} className="mt-6 grid w-full justify-items-center gap-2">
        <Button asChild size="xl" className="w-full sm:w-auto">
          <a ref={linkRef} href={demo ? DEMO_TELEGRAM_URL : (telegramUrl ?? BOT_URL)} target="_blank" rel="noopener noreferrer">
            <Send aria-hidden />
            {t("in.button")}
            <span className="sr-only"> ({t("newTab")})</span>
          </a>
        </Button>
        <p className="max-w-[44ch] text-small text-balance">
          {demo ? t("in.demo", { bot: BOT_HANDLE }) : t(bound ? "in.joinedBound" : "in.joinedBot")}
        </p>
      </Rise>
      <Rise at={AT.facts} on={on} className="@container mt-6 grid w-full gap-4">
        {/* Two columns once both fit (the amount never wraps); one under 18rem (a 320 px phone). */}
        <dl className="grid grid-cols-1 gap-x-4 gap-y-4 border-t border-stroke pt-5 @min-[18rem]:grid-cols-2">
          <div className="grid min-w-0 content-start gap-1">
            <dt className="text-small">{t("in.until")}</dt>
            <dd className="grid gap-0.5 text-body text-ink">
              {noEnd ? (
                t("in.noEnd")
              ) : (
                <>
                  <span className="tabular-nums">{clockDateTime(expiresAt, t.lang, clockNow)}</span>
                  <RelativeClock to={expiresAt} now={now} className="text-small" />
                </>
              )}
            </dd>
          </div>
          <div className="grid min-w-0 content-start gap-1">
            <dt className="text-small">{t("in.paid")}</dt>
            <dd className="text-ink">
              <Money zec={paidZec} size="md" />
            </dd>
          </div>
        </dl>
        <p className="text-small text-ink-3">{t("in.keep")}</p>
      </Rise>
      <p role="status" className="sr-only">
        {said}
      </p>
    </GlassHero>
  );
}

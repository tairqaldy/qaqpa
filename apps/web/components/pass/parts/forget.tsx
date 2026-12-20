"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useReducedMotionConfig } from "motion/react";
import { AlertCircle, AlertTriangle, ArrowUpRight, House, Trash2 } from "lucide-react";
import { BOT_URL } from "@/components/content/links";
import { Money } from "@/components/primitives/money";
import { DONE_MS, StatefulButton } from "@/components/primitives/stateful-button";
import { Tray } from "@/components/primitives/tray";
import { Button } from "@/components/ui/button";
import { api, ApiError } from "@/lib/api";
import { forgetPassMemory } from "@/lib/flow/pass-memory";
import { forgetLineOf, type ForgetLine, type ForgetReason } from "@/lib/flow/pass-view";
import { useT } from "@/lib/i18n";
import { passGuide } from "@/lib/i18n/flow/pass-guide";
import { fillTemplate } from "@/lib/i18n/flow/pass-status";
import { cn } from "@/lib/utils";
import { focusIfLost, useAfterClose } from "./after-close";

/** The tray's own exit (§1.3 `tray`: 180 ms) plus a frame, before the page swaps to the done state. */
const CLOSE_MS = 200;

type Problem = "refused.access" | "refused.lifetime" | "refused.telegram" | "refused.confirming" | "error.notFound" | "error.failed";

/**
 * A failed POST /api/passes/:token/forget, as one of our lines. A 409 carries one of the server's FORGET_REFUSED_*
 * texts (packages/core/src/passes.ts), which only ever say "lifetime", "still confirming" or "still gives access";
 * the words on screen are ours, in the page's language, and for a pass no Telegram account holds the web variants
 * (forgetLineOf: the server's access and lifetime texts speak of "your Telegram account"). A 401 is
 * FORGET_REFUSED_TELEGRAM: a Telegram account holds the pass, so only the bot's /forget deletes it (AUTH-1);
 * retrying here never works. 404: the link is gone. Anything else: nothing changed.
 */
function problemOf(e: unknown): Problem {
  if (e instanceof ApiError) {
    if (e.code === "conflict" || e.status === 409) {
      const m = e.message.toLowerCase();
      if (m.includes("lifetime")) return "refused.lifetime";
      if (m.includes("confirming")) return "refused.confirming";
      return "refused.access";
    }
    if (e.code === "unauthorized" || e.status === 401) return "refused.telegram";
    if (e.code === "not_found" || e.status === 404) return "error.notFound";
  }
  return "error.failed";
}

export interface DeleteMyDataProps {
  /** pass.number: the device memory key to forget after a 204 (lib/flow/pass-memory.ts). */
  number: number;
  /** PassView.canForget (D8): awaiting or partly paid with nothing confirming, and expired; none held by Telegram. */
  canForget: boolean;
  /** PassView.forgetReason: the line shown in place of the button when it isn't allowed. */
  reason: ForgetReason | null;
  /**
   * PassDTO.heldByTelegram: a Telegram account holds the pass. It picks the access and lifetime words (the server's,
   * which speak of "your Telegram account", or the web variants for a pass bought here and never opened in the bot).
   */
  held?: boolean;
  /**
   * The Mini App: the pass belongs to this Telegram account, so the tray says Qaqpa unlinks it. Only the tray body
   * reads it (the refusal lines keep following `held`). Without it the body follows `held`: the web page opens the
   * tray only for a pass no Telegram account holds, whose body has no account to unlink (forget.bodyWeb).
   */
  telegram?: boolean;
  /** PassView.paidZec, for the partly-paid warning. */
  paidZec: string;
  /** The pass is partly paid (status "partial"): the tray warns that the paid amount can't be used afterwards. */
  partial?: boolean;
  /**
   * The request: resolve on 204, reject with the ApiError otherwise. The data shell passes one that also stops
   * polling (after a 204 the token is dead, and the next poll would 404). Without it: api.forgetPass(token).
   */
  forget?: () => Promise<void>;
  /** Used only when `forget` is not given. */
  token?: string;
  /** After a 204, once the done face has shown and the tray has closed: swap the page to <DataDeleted>. */
  onDeleted?: () => void;
  /** Open the tray on mount (the forget-confirm fixtures). */
  defaultOpen?: boolean;
  className?: string;
}

/**
 * Delete my data (flow spec §3.17, D8, P9), the last element of the pass page.
 * - Allowed (`canForget`): a ghost button, Trash2 16 + "Delete my data", that opens a Tray, the destructive
 *   confirmation: the title "Delete my data?", what Qaqpa clears and what the creator's books keep, the
 *   don't-send-here line, and for a partly paid pass the amount that can't be used afterwards. "Delete" (red outline,
 *   StatefulButton) commits on click, which fires on release, never on press; "Cancel" closes.
 *   204 → forgetPassMemory(number) → the done face ("Deleted", 1200 ms) → the tray closes → onDeleted().
 *   Closing the tray after the 204 goes straight to onDeleted(). A 409 or a 401 shows the refusal inline under the
 *   buttons (attention style) and the tray stays open; a 404 or a network failure shows a red line, nothing changed.
 *   A 401 never changes on a retry (a Telegram account holds the pass), so Delete goes, "Cancel" reads "Close" and
 *   focus moves to "Open the bot"; once the tray has closed, the telegram line takes the button's place (the data
 *   shell also reads the pass again, so `heldByTelegram` turns true).
 * - Not allowed: in place of the button, the line for `reason` (text-small, text-3): access, lifetime, telegram,
 *   confirming; access and lifetime in their web words when no Telegram account holds the pass (`held` false).
 *   The telegram line (and a 401 inline) comes with "Open the bot", where /forget deletes the pass. A reason that
 *   arrives while the tray is open (a poll) waits until the tray has gone (useAfterClose).
 */
export function DeleteMyData({
  number,
  canForget,
  reason,
  held = false,
  telegram,
  paidZec,
  partial = false,
  forget,
  token,
  onDeleted,
  defaultOpen = false,
  className,
}: DeleteMyDataProps) {
  const t = useT(passGuide);
  const [open, setOpen] = useState(defaultOpen && canForget);
  const [problem, setProblem] = useState<Problem | null>(null);
  // A 401 came back: a Telegram account holds the pass, whatever this page last read. Latched: a retry never works.
  const [botOnly, setBotOnly] = useState(false);
  // The tray has been opened on this page view: a line that takes the button's place after it may take focus.
  const [touched, setTouched] = useState(defaultOpen);
  const settled = useAfterClose(open);
  const problemId = useId();

  // After a 204: the timers that close the tray and swap the page, and a guard so onDeleted fires once.
  const deleted = useRef(false);
  const fired = useRef(false);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const latest = useRef(onDeleted);
  useEffect(() => {
    latest.current = onDeleted;
  });
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  const later = (fn: () => void, ms: number) => timers.current.push(setTimeout(fn, ms));
  const fire = () => {
    if (fired.current) return;
    fired.current = true;
    latest.current?.();
  };
  const closeAndFire = () => {
    setOpen(false);
    later(fire, CLOSE_MS);
  };

  async function run() {
    setProblem(null);
    if (forget) await forget();
    else if (token) await api.forgetPass(token);
    else throw new ApiError("unavailable", "No pass to forget.", 0);
    // 204: the server has forgotten the pass, so this device forgets it too (D14).
    forgetPassMemory(number);
    deleted.current = true;
    later(closeAndFire, DONE_MS);
  }

  function onError(e: unknown) {
    const p = problemOf(e);
    setProblem(p);
    if (p === "refused.telegram") setBotOnly(true);
  }

  function onOpenChange(next: boolean) {
    if (!next && deleted.current) {
      closeAndFire();
      return;
    }
    setOpen(next);
    if (next) {
      setTouched(true);
      setProblem(botOnly ? "refused.telegram" : null);
    }
  }

  // The line in place of the button: after a 401 the telegram line, else the view's reason when the pass can't be
  // forgotten. It shows once no tray is open or leaving (useAfterClose), so the tray's focus return has its target.
  const line: ForgetLine | null = botOnly ? "telegram" : canForget ? null : forgetLineOf(reason, held);
  if (settled && line) return <RefusedLine line={line} takeFocus={touched} className={className} />;
  if (settled && !canForget) return null;

  const refusal = problem?.startsWith("refused.") ?? false;
  // The refusal's line: a 409's access or lifetime in the words that fit this pass; a 401 is the telegram line.
  const problemLine: ForgetLine | null = refusal ? forgetLineOf(problem!.slice("refused.".length) as ForgetReason, held) : null;
  const amount = <Money zec={paidZec} size="inherit" className="font-medium text-ink" />;

  return (
    <div data-forget="allowed" className={cn("grid justify-items-center", className)}>
      <Button type="button" variant="ghost" aria-haspopup="dialog" aria-expanded={open} onClick={() => onOpenChange(true)}>
        <Trash2 aria-hidden className="size-4" />
        {t("forget.button")}
      </Button>

      <Tray
        open={open}
        onOpenChange={onOpenChange}
        title={t("forget.title")}
        footer={
          <div className="grid w-full gap-3">
            <div className="flex flex-col gap-3 md:flex-row-reverse md:justify-start">
              {/* After a 401 only the bot can delete this pass: no Delete to press again. */}
              {!botOnly && (
                <StatefulButton
                  variant="destructive"
                  size="lg"
                  className="w-full md:w-auto"
                  data-forget-delete=""
                  icon={<Trash2 aria-hidden />}
                  label={t("forget.delete")}
                  doneLabel={t("forget.deleted")}
                  aria-describedby={problem ? problemId : undefined}
                  onAction={run}
                  onError={onError}
                />
              )}
              <Button type="button" variant="ghost" size="lg" className="w-full md:w-auto" onClick={() => onOpenChange(false)}>
                {t(botOnly ? "forget.close" : "forget.cancel")}
              </Button>
            </div>
            {problem && (
              <div className="grid gap-1">
                <Note
                  id={problemId}
                  role="alert"
                  tone={refusal ? "attention" : "danger"}
                  data-forget-problem={problemLine ? `refused.${problemLine}` : problem}
                >
                  {problemLine ? t(`forget.refused.${problemLine}`) : t(`forget.${problem as Exclude<Problem, `refused.${string}`>}`)}
                </Note>
                {problemLine === "telegram" && (
                  <BotLink label={t("forget.openBot")} newTab={t("forget.newTab")} focusOnMount={botOnly} className="justify-self-center" />
                )}
              </div>
            )}
          </div>
        }
      >
        <div className="grid gap-4 pt-1">
          <p className="text-body text-pretty text-ink">{t((telegram ?? held) ? "forget.body" : "forget.bodyWeb")}</p>
          <p className="grid grid-cols-[0.875rem_minmax(0,1fr)] items-start gap-2 text-small text-ink-2" data-forget-after="">
            <AlertCircle aria-hidden className="mt-[0.2rem] size-3.5 shrink-0" />
            <span>{t("forget.after")}</span>
          </p>
          {partial && (
            <Note tone="attention" data-forget-partial="">
              {fillTemplate(t("forget.partial"), { amount })}
            </Note>
          )}
        </div>
      </Tray>
    </div>
  );
}

/**
 * The line in place of the button (text-small, text-3), with "Open the bot" under the telegram line. `takeFocus`:
 * it replaced the button after a tray on this page view, so if the keyboard was left with nowhere to be, it lands
 * here (on "Open the bot", else on the line itself).
 */
function RefusedLine({ line, takeFocus, className }: { line: ForgetLine; takeFocus: boolean; className?: string }) {
  const t = useT(passGuide);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = box.current;
    if (takeFocus && el) focusIfLost(el.querySelector<HTMLElement>("[data-forget-bot]") ?? el.querySelector("p"));
  }, [takeFocus]);
  return (
    <div ref={box} data-forget="refused" data-forget-reason={line} className={cn("grid justify-items-center gap-1 text-center", className)}>
      <p tabIndex={takeFocus ? -1 : undefined} className="max-w-[48ch] text-small text-pretty text-ink-3 outline-none">
        {t(`forget.refused.${line}`)}
      </p>
      {line === "telegram" && <BotLink label={t("forget.openBot")} newTab={t("forget.newTab")} />}
    </div>
  );
}

/**
 * "Open the bot" (a new tab): where /forget deletes a pass (or a deal side) a Telegram account holds. The system's
 * default button height: 44 px on phones, 40 px from 640 px. `focusOnMount`: it appears in answer to a press (a 401
 * in the tray), so the keyboard moves to it. Also used by the deal page's Delete my data
 * (components/deal/parts/deal-forget.tsx).
 */
export function BotLink({
  label,
  newTab,
  focusOnMount = false,
  className,
}: {
  label: string;
  newTab: string;
  focusOnMount?: boolean;
  className?: string;
}) {
  const link = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    if (focusOnMount) link.current?.focus({ preventScroll: true });
  }, [focusOnMount]);
  return (
    <Button asChild variant="ghost" size="default" data-forget-bot="" className={className}>
      <a ref={link} href={BOT_URL} target="_blank" rel="noopener noreferrer">
        {label}
        <ArrowUpRight aria-hidden />
        <span className="sr-only"> ({newTab})</span>
      </a>
    </Button>
  );
}

/** A line with an icon: attention (white text on glass-strong, AlertCircle; no hue) or danger (red outline). */
export function Note({
  tone,
  children,
  ...rest
}: { tone: "attention" | "danger"; children: ReactNode } & Omit<React.ComponentProps<"p">, "children">) {
  const Icon = tone === "danger" ? AlertTriangle : AlertCircle;
  return (
    <p
      {...rest}
      className={cn(
        "grid grid-cols-[0.875rem_minmax(0,1fr)] items-start gap-2 rounded-control border p-3 text-left text-small text-pretty",
        tone === "attention" ? "border-stroke-strong bg-glass-strong text-ink" : "border-danger/55 text-danger",
      )}
    >
      <Icon aria-hidden className="mt-[0.2rem] size-3.5 shrink-0" />
      <span>{children}</span>
    </p>
  );
}

/**
 * The pass page after a 204 (flow spec §3.17): it replaces the whole column with a 180 ms crossfade (150 ms linear
 * under reduced motion). The chrome coin still (no canvas) · 16 · "Done" (h1) · 8 · "This link no longer opens
 * anything…" · 24 · ghost "Home" (/). `focus` moves focus to the title on mount (the Delete button that had it is
 * gone); `coin` false when the screen keeps its own coin slot.
 */
export function DataDeleted({
  coin = true,
  focus = false,
  headingAs: Heading = "h1",
  className,
}: {
  coin?: boolean;
  focus?: boolean;
  headingAs?: "h1" | "h2" | "h3";
  className?: string;
}) {
  const t = useT(passGuide);
  const id = useId();
  const reduced = useReducedMotionConfig() === true;
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (focus) heading.current?.focus({ preventScroll: true });
  }, [focus]);

  return (
    <section
      aria-labelledby={id}
      data-forget-done=""
      className={cn(
        "grid min-w-0 justify-items-center text-center",
        reduced ? "animate-[q-fade_150ms_linear_both]" : "animate-[q-fade_180ms_var(--ease-out-q)_both]",
        className,
      )}
    >
      {coin && (
        // eslint-disable-next-line @next/next/no-img-element -- the chrome coin's fixed still (no canvas, D4)
        <img src="/coin/turn-00.png" alt="" draggable={false} className="pointer-events-none size-[88px] scale-[1.095] select-none md:size-[112px]" />
      )}
      <Heading id={id} ref={heading} tabIndex={-1} className={cn("text-h1 outline-none", coin && "mt-4")}>
        {t("forget.done.title")}
      </Heading>
      <p className="mt-2 max-w-[44ch] text-body text-pretty text-ink-2">{t("forget.done.body")}</p>
      <Button asChild variant="ghost" className="mt-6">
        <Link href="/" transitionTypes={["nav-back"]}>
          <House aria-hidden />
          {t("forget.done.home")}
        </Link>
      </Button>
    </section>
  );
}

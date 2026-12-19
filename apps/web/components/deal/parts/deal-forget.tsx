"use client";

// "Delete my data" for this side of a finished deal (PRIV-6; packages/core/src/deals.ts forgetDealSide), the last
// element of the deal page, and the face that replaces the page after it. The same shape as the pass page's
// (components/pass/parts/forget.tsx), whose Note, BotLink and useAfterClose it reuses:
// - Shown only once the deal is over (released, refunded, cancelled or expired) and the shell gives `forget`; the
//   fixed sample deal (/d/sample) and the previews without it show nothing.
// - Where the page can't act for this side (`here` false), the telegram line and "Open the bot" stand in place of the
//   button, as on a pass a Telegram account holds. That is every side on a live server: deals are made and joined only
//   in the bot, so a Telegram account holds both sides, and the server answers a bare page token 401 for a held side
//   unless it runs in demo mode with its in-memory wallet (deals.ts checkActor, bareTokensAct). The shell passes
//   `here` for a demo deal its page may still act for (deal.demo after no 401) and for the mock server.
// - Otherwise a ghost button, Trash2 16 + "Delete my data", opens a Tray: what Qaqpa clears and what Kepil's records
//   keep, the line for this side's address, then "Delete" (red outline, StatefulButton, commits on click) and "Cancel".
//   200 → forgetDealMemory(id, role) → the done face ("Deleted", 1200 ms) → the tray closes → onDeleted(result).
//   A 401 (a Telegram account holds this side after all) shows the /forget line and "Open the bot", Delete goes,
//   "Cancel" reads "Close" and focus moves to "Open the bot"; once the tray has closed the line takes the button's
//   place. A 409 shows why (not over yet, or a payout still on its way), in the attention style; a 404 or a network
//   failure a red line. The tray stays.

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { useReducedMotionConfig } from "motion/react";
import { AlertCircle, House, Trash2 } from "lucide-react";
import { focusIfLost, useAfterClose } from "@/components/pass/parts/after-close";
import { BotLink, Note } from "@/components/pass/parts/forget";
import { DONE_MS, StatefulButton } from "@/components/primitives/stateful-button";
import { Tray } from "@/components/primitives/tray";
import { Button } from "@/components/ui/button";
import { ApiError } from "@/lib/api";
import type { DealDTO, DealForgetResponse, DealStatus } from "@/lib/dto";
import { forgetDealMemory } from "@/lib/flow/deal-memory";
import { useT } from "@/lib/i18n";
import { dealForget } from "@/lib/i18n/flow/deal-forget";
import { cn } from "@/lib/utils";

/** The tray's own exit (§1.3 `tray`: 180 ms) plus a frame, before the page swaps to the done face. */
const CLOSE_MS = 200;

/** The statuses the server accepts (packages/core/src/deals.ts FINAL). */
export const DEAL_FORGET_STATUSES: ReadonlySet<DealStatus> = new Set(["released", "refunded", "cancelled", "expired"]);

type Problem = "refused.telegram" | "refused.open" | "refused.payout" | "error.notFound" | "error.failed";

/**
 * A failed POST /api/deals/:token/forget as one of our lines. A 409 carries DEAL_FORGET_REFUSED_OPEN ("not over yet")
 * or DEAL_FORGET_REFUSED_PAYOUT ("still on its way"); a 401 is a side a Telegram account holds (the bot's /forget
 * deletes it; retrying here never works); 404: the link is gone. Anything else: nothing changed.
 */
function problemOf(e: unknown): Problem {
  if (e instanceof ApiError) {
    if (e.code === "conflict" || e.status === 409) return /on its way|payout|refund of/i.test(e.message) ? "refused.payout" : "refused.open";
    if (e.code === "unauthorized" || e.status === 401) return "refused.telegram";
    if (e.code === "not_found" || e.status === 404) return "error.notFound";
  }
  return "error.failed";
}

export interface DealForgetProps {
  deal: Pick<DealDTO, "id" | "role" | "status">;
  /**
   * This page can delete this side: a demo server with its in-memory wallet (bare tokens act), or the mock server.
   * False: the telegram line and "Open the bot" in place of the button (every side on a live server).
   */
  here: boolean;
  /** POST forget: resolve with the 200's body, reject with the ApiError otherwise. */
  forget: () => Promise<DealForgetResponse>;
  /** After a 200, once the done face has shown and the tray has closed. */
  onDeleted?: (result: DealForgetResponse) => void;
  /** Open the tray on mount (previews). */
  defaultOpen?: boolean;
  className?: string;
}

export function DealForget({ deal, here, forget, onDeleted, defaultOpen = false, className }: DealForgetProps) {
  const t = useT(dealForget);
  const allowed = DEAL_FORGET_STATUSES.has(deal.status);
  const [open, setOpen] = useState(defaultOpen && allowed && here);
  const [problem, setProblem] = useState<Problem | null>(null);
  // A 401 came back: a Telegram account holds this side. Latched: a retry never works.
  const [botOnly, setBotOnly] = useState(false);
  // The tray has been opened on this page view: the line that takes the button's place after it may take focus.
  const [touched, setTouched] = useState(defaultOpen);
  const settled = useAfterClose(open);
  const problemId = useId();

  // After a 200: the timers that close the tray and swap the page, and a guard so onDeleted fires once.
  const result = useRef<DealForgetResponse | null>(null);
  const fired = useRef(false);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const latest = useRef(onDeleted);
  useEffect(() => {
    latest.current = onDeleted;
  });
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  const later = (fn: () => void, ms: number) => timers.current.push(setTimeout(fn, ms));
  const fire = () => {
    if (fired.current || !result.current) return;
    fired.current = true;
    latest.current?.(result.current);
  };
  const closeAndFire = () => {
    setOpen(false);
    later(fire, CLOSE_MS);
  };

  async function run() {
    setProblem(null);
    const r = await forget();
    // 200: the server has forgotten this side, so this device forgets it too.
    forgetDealMemory(deal.id, deal.role);
    result.current = r;
    later(closeAndFire, DONE_MS);
  }

  function onError(e: unknown) {
    const p = problemOf(e);
    setProblem(p);
    if (p === "refused.telegram") setBotOnly(true);
  }

  function onOpenChange(next: boolean) {
    if (!next && result.current) {
      closeAndFire();
      return;
    }
    if (next && !here) return;
    setOpen(next);
    if (next) {
      setTouched(true);
      setProblem(botOnly ? "refused.telegram" : null);
    }
  }

  if (!allowed) return null;
  // The bot's side: the line in place of the button, once no tray is open or leaving (useAfterClose).
  if (settled && (!here || botOnly)) return <BotLine takeFocus={touched} className={className} />;
  const refusal = problem?.startsWith("refused.") ?? false;

  return (
    <div data-forget="allowed" data-slot="deal-forget" className={cn("grid justify-items-center", className)}>
      <Button type="button" variant="ghost" aria-haspopup="dialog" aria-expanded={open} onClick={() => onOpenChange(true)}>
        <Trash2 aria-hidden className="size-4" />
        {t("button")}
      </Button>

      <Tray
        open={open}
        onOpenChange={onOpenChange}
        title={t("title")}
        footer={
          <div className="grid w-full gap-3">
            <div className="flex flex-col gap-3 md:flex-row-reverse md:justify-start">
              {/* After a 401 only the bot can delete this side: no Delete to press again. */}
              {!botOnly && (
                <StatefulButton
                  variant="destructive"
                  size="lg"
                  className="w-full md:w-auto"
                  data-forget-delete=""
                  icon={<Trash2 aria-hidden />}
                  label={t("delete")}
                  doneLabel={t("deleted")}
                  aria-describedby={problem ? problemId : undefined}
                  onAction={run}
                  onError={onError}
                />
              )}
              <Button type="button" variant="ghost" size="lg" className="w-full md:w-auto" onClick={() => onOpenChange(false)}>
                {t(botOnly ? "close" : "cancel")}
              </Button>
            </div>
            {problem && (
              <div className="grid gap-1">
                <Note id={problemId} role="alert" tone={refusal ? "attention" : "danger"} data-forget-problem={problem}>
                  {t(problem)}
                </Note>
                {problem === "refused.telegram" && (
                  <BotLink label={t("openBot")} newTab={t("newTab")} focusOnMount={botOnly} className="justify-self-center" />
                )}
              </div>
            )}
          </div>
        }
      >
        <div className="grid gap-4 pt-1">
          <p className="text-body text-pretty text-ink">{t("body")}</p>
          <p className="grid grid-cols-[0.875rem_minmax(0,1fr)] items-start gap-2 text-small text-ink-2" data-forget-address={deal.role}>
            <AlertCircle aria-hidden className="mt-[0.2rem] size-3.5 shrink-0" />
            <span>{t(deal.role)}</span>
          </p>
        </div>
      </Tray>
    </div>
  );
}

/**
 * The telegram line (text-small, text-3) and "Open the bot", in place of the button. `takeFocus`: it replaced the
 * button after a tray on this page view, so if the keyboard was left with nowhere to be, it lands on "Open the bot".
 */
function BotLine({ takeFocus, className }: { takeFocus: boolean; className?: string }) {
  const t = useT(dealForget);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (takeFocus) focusIfLost(box.current?.querySelector<HTMLElement>("[data-forget-bot]") ?? null);
  }, [takeFocus]);
  return (
    <div ref={box} data-forget="refused" data-forget-reason="telegram" data-slot="deal-forget" className={cn("grid justify-items-center gap-1 text-center", className)}>
      <p className="max-w-[48ch] text-small text-pretty text-ink-3">{t("refused.telegram")}</p>
      <BotLink label={t("openBot")} newTab={t("newTab")} />
    </div>
  );
}

/**
 * The deal page after a 200: it replaces the column with a 180 ms crossfade (150 ms linear under reduced motion).
 * "Done" (h1, focused on mount: the Delete button that had focus is gone) · 8 · "This link no longer opens the deal…"
 * · [8 · the refund address line, when the server kept it] · 24 · ghost "Home" (/).
 */
export function DealDataDeleted({
  refundAddressKept = false,
  focus = false,
  headingAs: Heading = "h1",
  className,
}: {
  refundAddressKept?: boolean;
  focus?: boolean;
  headingAs?: "h1" | "h2" | "h3";
  className?: string;
}) {
  const t = useT(dealForget);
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
      <Heading id={id} ref={heading} tabIndex={-1} className="text-h1 outline-none">
        {t("done.title")}
      </Heading>
      <p className="mt-2 max-w-[44ch] text-body text-pretty text-ink-2">{t("done.body")}</p>
      {refundAddressKept && (
        <p data-forget-kept="" className="mt-2 max-w-[44ch] text-small text-pretty text-ink-2">
          {t("done.kept")}
        </p>
      )}
      <Button asChild variant="ghost" className="mt-6">
        <Link href="/" transitionTypes={["nav-back"]}>
          <House aria-hidden />
          {t("done.home")}
        </Link>
      </Button>
    </section>
  );
}

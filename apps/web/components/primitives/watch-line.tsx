"use client";

import { useEffect, useState } from "react";
import { AlertCircle } from "lucide-react";
import { AnimatePresence, motion, useReducedMotionConfig } from "motion/react";
import { api } from "@/lib/api";
import { clockSpan } from "@/lib/flow/time";
import { groupDigits } from "@/lib/format";
import { plural, useT } from "@/lib/i18n";
import { live } from "@/lib/i18n/flow/live";
import { cn } from "@/lib/utils";
import { ConfirmRing } from "./confirm-ring";
import { DigitRoll } from "./digit-roll";
import { useNetwork } from "./network";
import { LiveDot } from "./status-chip";

export type WatchState = "waiting" | "seen" | "offline";

/** The server caches /api/health for 15 s, so asking more often would only repeat the same answer. */
export const HEALTH_POLL_MS = 15_000;
/** Zcash's target block time: the "about {eta}" of the seen line is the blocks still needed × 75 s. */
const BLOCK_S = 75;

const EASE = [0.2, 0.8, 0.2, 1] as const;

/** One request at a time for every WatchLine on the page (and for React's dev double-mount). */
let inflight: Promise<number | null> | null = null;
function askHeight(): Promise<number | null> {
  inflight ??= api
    .getHealth()
    .then((h) => (typeof h.zecd?.height === "number" ? h.zecd.height : null))
    .finally(() => {
      inflight = null;
    });
  return inflight;
}

/**
 * The "watching the chain" line under a pay or status card (flow spec §1.4, §3.5, D5): one line,
 * text-small text-2, no loop of its own (the turning coin is the page's only ambient motion).
 *   waiting  LiveDot (3 pulses, then holds) + "Watching the network · block 4 762 994"; the number rolls
 *            its changed digits when a new block arrives (DigitRoll)
 *   seen     ConfirmRing + "Seen on the network · 0 of 1 block, about 1 min"
 *   offline  AlertCircle + "Connection lost. Retrying…"
 * The block height: `GET /api/health` every 15 s while mounted, the tab is visible and the state is not
 * "seen" (fetched once at once, again when the tab comes back; nothing while hidden). Until the first
 * answer it shows `height`, else the height the server rendered the page with. `poll={false}` (fixtures,
 * previews, the style guide) never calls the API and shows `height` as given.
 * A state change crossfades with the chip motion (4 px rise, 180 ms; reduced motion: opacity only).
 * Not a live region: the page's status heading announces state changes, and a block every 75 s would
 * be noise for a screen reader.
 */
export function WatchLine({
  state,
  height,
  confirmations,
  poll = true,
  className,
}: {
  state: WatchState;
  height: number | null;
  confirmations?: { have: number; need: number };
  poll?: boolean;
  className?: string;
}) {
  const t = useT(live);
  const reduced = useReducedMotionConfig();
  const net = useNetwork();
  // undefined: no answer yet; null: the server answered without a height (its node is not ready).
  const [polled, setPolled] = useState<number | null | undefined>(undefined);

  const active = poll && state !== "seen";
  useEffect(() => {
    if (!active) return;
    let alive = true;
    let id: ReturnType<typeof setInterval> | undefined;
    const ask = () => {
      askHeight()
        .then((h) => {
          if (alive) setPolled(h);
        })
        .catch(() => {
          // Keep the last height; the page decides when the line says "offline".
        });
    };
    const restart = () => {
      clearInterval(id);
      id = undefined;
      if (document.hidden) return;
      ask();
      id = setInterval(ask, HEALTH_POLL_MS);
    };
    restart();
    document.addEventListener("visibilitychange", restart);
    return () => {
      alive = false;
      clearInterval(id);
      document.removeEventListener("visibilitychange", restart);
    };
  }, [active]);

  const shown = poll ? (polled !== undefined ? polled : (height ?? net.health?.zecd?.height ?? null)) : height;

  let icon: React.ReactNode;
  let text: React.ReactNode;
  if (state === "waiting") {
    icon = <LiveDot />;
    if (shown === null || shown === undefined) text = t("watch.waitingNoHeight");
    else {
      const [before, after = ""] = t("watch.waiting").split("{height}");
      text = (
        <>
          {before}
          <DigitRoll text={groupDigits(String(shown))} />
          {after}
        </>
      );
    }
  } else if (state === "seen") {
    const need = Math.max(1, confirmations?.need ?? 1);
    const have = Math.min(need, Math.max(0, confirmations?.have ?? 0));
    const blocks = plural(t.lang, need, { one: t("watch.blocks.one"), other: t("watch.blocks.many") });
    icon = <ConfirmRing have={have} need={need} size={20} />;
    text =
      have < need
        ? t("watch.seen", { have, need, blocks, eta: clockSpan((need - have) * BLOCK_S, t.lang) })
        : t("watch.seenDone", { have, need, blocks });
  } else {
    icon = <AlertCircle aria-hidden className="size-3.5 text-ink" />;
    text = t("watch.offline");
  }

  return (
    <div
      data-slot="watch-line"
      data-state={state}
      data-height={state === "waiting" && typeof shown === "number" ? shown : undefined}
      className={cn("relative flex min-h-6 min-w-0 items-center text-small", className)}
    >
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.p
          key={state}
          className={cn("flex min-w-0 items-center gap-2", state === "offline" && "text-ink")}
          initial={reduced ? { opacity: 0 } : { opacity: 0, y: 4 }}
          animate={reduced ? { opacity: 1 } : { opacity: 1, y: 0 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reduced ? 0.15 : 0.18, ease: EASE }}
        >
          {/* The words say everything the icon says (the ring's count included), so it stays silent. */}
          <span aria-hidden className="inline-flex size-5 shrink-0 items-center justify-center">
            {icon}
          </span>
          <span className="min-w-0">{text}</span>
        </motion.p>
      </AnimatePresence>
    </div>
  );
}

"use client";

// The inline load error (flow spec §7.4; job S1): for the dashboard and polled pages, once a reload has failed
// LOAD_ERROR_AFTER times in a row. One line, an AlertTriangle in red, "Couldn't load. {reason}" and "Try again";
// the last good data stays on screen beneath it, dimmed, so nothing the reader was looking at vanishes.
// Dimmed (§7.4 says 60%): icons, images and canvases go to 60%; text keeps full opacity and steps down to text-2,
// because 60% text-2 fails WCAG AA (about 2.8:1 on the light theme, 3.9:1 on dark) and text-2 itself passes.
//
//   <LoadError error={failures >= LOAD_ERROR_AFTER ? error : null} retry={refresh}>
//     {data && <LedgerTable rows={data} />}          // the last good data, or nothing on a first load
//   </LoadError>
//
// With no error the children render as they are (no line, full opacity), so the wrapper can stay mounted while
// a poll fails and recovers. The reason comes from the ApiError's code (lib/api.ts), in the reader's language;
// pass `reason` to say something more exact. The line appears with the `rise` motion (320 ms, opacity only under
// reduced motion) and is announced once (role="alert"); the dimming switches with it (no transition: a fade of
// every descendant's colour would fight their own transitions).

import { useState, type ReactNode } from "react";
import { AlertTriangle, RotateCcw } from "lucide-react";
import { Money } from "@/components/primitives/money";
import { Button } from "@/components/ui/button";
import { ApiError } from "@/lib/api";
import { clockDateTime } from "@/lib/flow/time";
import { useT, type TFunction } from "@/lib/i18n";
import { notFoundCopy } from "@/lib/i18n/flow/not-found";
import { cn } from "@/lib/utils";

/** Failed reloads in a row before the line shows (§7.4: "after 3 failed retries"); quieter blips stay silent. */
export const LOAD_ERROR_AFTER = 3;

/**
 * The stale look: non-text at 60%, every text node in text-2 (AA at full opacity). Media already hidden with
 * opacity-0 (AmountHero's and the copy buttons' "copied" checks) stay hidden: `.x :is(svg,…)` outranks `.opacity-0`,
 * so without the :not() every hidden check showed at 60% over the unit and the copy icon.
 */
const STALE = "[&_:is(svg,img,canvas,video,picture):not(.opacity-0)]:opacity-60 [&_*]:text-ink-2!";

type Copy = TFunction<(typeof notFoundCopy)["en"]>;

/** The reader's words for a failed load. A network failure (status 0) reads as no connection. */
export function loadErrorReason(error: unknown, t: Copy): string {
  if (!(error instanceof ApiError)) return t("load.reasons.generic");
  if (error.status === 0) return t("load.reasons.offline");
  switch (error.code) {
    case "unavailable":
      return t("load.reasons.unavailable");
    case "rate_limited":
      return t("load.reasons.rateLimited");
    case "unauthorized":
      return t("load.reasons.unauthorized");
    case "not_found":
      return t("load.reasons.notFound");
    default:
      return t("load.reasons.generic");
  }
}

export interface LoadErrorProps {
  /** The failure. null, undefined or false: no line, the children at full opacity. */
  error: unknown;
  /** Load again. The button shows a spinner until the promise settles. */
  retry: () => void | Promise<void>;
  /** Overrides the reason taken from the error. */
  reason?: string;
  /** The last good data. Stays beneath the line, dimmed (media at 60%, text in text-2). */
  children?: ReactNode;
  className?: string;
}

export function LoadError({ error, retry, reason, children, className }: LoadErrorProps) {
  const t = useT(notFoundCopy);
  const [busy, setBusy] = useState(false);
  const failed = Boolean(error);
  const hasData = children !== null && children !== undefined && children !== false;

  async function run() {
    if (busy) return;
    setBusy(true);
    try {
      await retry();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={cn("grid min-w-0 gap-4", className)}>
      {failed && (
        <div
          role="alert"
          className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-control border border-danger/55 py-2 pr-2 pl-3.5 animate-enter [[data-rm]_&]:animate-none max-sm:py-3"
        >
          <AlertTriangle className="size-[18px] shrink-0 text-danger" aria-hidden />
          <p className="min-w-0 flex-1 text-body text-pretty">{t("load.line", { reason: reason ?? loadErrorReason(error, t) })}</p>
          <Button variant="secondary" size="sm" loading={busy} onClick={() => void run()} className="max-sm:h-11 max-sm:px-4">
            <RotateCcw aria-hidden />
            {t("load.retry")}
          </Button>
        </div>
      )}
      {hasData && (
        <div
          data-stale={failed || undefined}
          className={cn("min-w-0", failed && STALE)}
        >
          {failed && (
            <p className="sr-only">
              {t("load.stale")}
            </p>
          )}
          {children}
        </div>
      )}
    </div>
  );
}

// ---------- the /styleguide/flow/states/load-error fixture

/** The fixture's clock (§1.6 default): the rows read "20 Dec, 14:58" and so on, without a year. */
const SAMPLE_NOW = Date.parse("2026-12-20T15:00:00Z");
const SAMPLE_ROWS = [
  { n: 41, zec: "0.0064", at: "2026-12-20T09:58:00Z" },
  { n: 40, zec: "0.0064", at: "2026-12-20T08:41:00Z" },
  { n: 39, zec: "0.0128", at: "2026-12-19T17:12:00Z" },
  { n: 38, zec: "0.0064", at: "2026-12-19T11:03:00Z" },
];

/**
 * LoadError over a polled list, as a dashboard card shows it after three failed reloads: the server answers
 * 503, "Try again" spins for a moment and fails again (the fixture has no server), the rows stay dimmed.
 */
export function LoadErrorPreview() {
  const t = useT(notFoundCopy);
  const error = new ApiError("unavailable", "Request failed (503).", 503);
  return (
    <div className="grid w-full gap-6 pt-6 sm:pt-10">
      <LoadError error={error} retry={() => new Promise<void>((resolve) => setTimeout(resolve, 900))}>
        <section aria-labelledby="sample-h" className="surface grid gap-1 p-2">
          <h2 id="sample-h" className="px-3 pt-3 pb-2 text-h3">
            {t("sample.title")}
          </h2>
          <ul className="grid divide-y divide-stroke">
            {SAMPLE_ROWS.map((row) => (
              <li key={row.n} className="flex min-h-14 items-center gap-4 px-3 py-3">
                <span className="grid min-w-0 flex-1 gap-0.5">
                  <span className="text-body">{t("sample.pass", { n: row.n })}</span>
                  <span className="text-small">
                    {t("sample.plan")} · <time dateTime={row.at}>{clockDateTime(row.at, t.lang, SAMPLE_NOW)}</time>
                  </span>
                </span>
                <Money zec={row.zec} />
              </li>
            ))}
          </ul>
        </section>
      </LoadError>
    </div>
  );
}

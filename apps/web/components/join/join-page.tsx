"use client";

// /join/[slug]: a pass from a plan link (flow spec §5, D7, D9, §1.5; job J1). Two halves in one file:
//   JoinScreen   pure: a plan in, the page out. The previews (/styleguide/flow/join/<fixture>) render it too.
//   JoinPage     the data half: the route's server read of GET /api/plans/:slug comes in as `initial`; the tap
//                posts POST /api/passes {planSlug, periods} and pushes /p/<token> with the `pay-card` morph.
//
// D7: nothing here creates a pass on load. Telegram, link previews and crawlers fetch the URL server-side; the
// route only reads the plan, and the one POST runs from a tap on "Get a pass".
//
// Layout (§5.2, the JoinSkeleton of components/flow/skeletons.tsx has the same boxes): column max-w-pay ·
// the chrome coin still (96, no canvas: D4) · 16 · label · 4 · plan title (h1) · 24 · the plan card (solid L1,
// radius 28, padding 24 / 32, view-transition name `pay-card`): tenge price (amount-xl) and its period words ·
// three facts with Check · the period control (only when the plan offers more than one period and isn't
// lifetime) · "Get a pass" (StatefulButton, full width, 48) · the inline error · "Next you'll see …". Under
// the card: the Telegram invite line (hidden when the plan has no joinUrl, and in demo mode, where the join link is
// the in-process fake bot's and opens nothing on Telegram) and, for the practice plan, the guide.
// Mobile 390 × 844: the button sits above 620 px (§5.4).
//
// Motion (§5.3): on load the coin fades in and label, title, card and the lines under it rise (y 8 → 0, 320 ms,
// 40 ms apart). The tap: the button spins until the pass page takes over; the card then grows into the pass
// page's pay card (`pay-card`, 320 ms; the pass page skips its own rise for ?from=join). While /p loads, its
// loading.tsx skeleton card carries the same name, so the card grows into it and then into the real one.
// Back after the tap finds the button idle again (the hold ends when this page is hidden or restored). Reduced motion:
// opacity only, and the morph is a 150 ms crossfade (view-transitions.css). Picking a period swaps the price
// with no motion (a frequent action, §1.3).
//
// Errors (§5.1): 429 → common error.rateLimited; 404 at create (the plan was taken off sale) → "This plan isn't
// on sale any more."; no connection → error.network; anything else → error.generic. Inline under the button in
// the attention tone (white on glass, AlertCircle; D2 keeps red for link-not-found and load failures), tied to
// the button with aria-describedby; the button is idle again.

import { useCallback, useEffect, useId, useRef, useState, ViewTransition, type ReactNode } from "react";
import Link from "next/link";
import { notFound, useRouter } from "next/navigation";
import { motion, useReducedMotionConfig } from "motion/react";
import { AlertCircle, ArrowRight, ArrowUpRight, Check, Ticket } from "lucide-react";
import { NotFoundView } from "@/components/content/not-found-view";
import { LoadError } from "@/components/flow/load-error";
import { NAV_FORWARD } from "@/components/flow/page-transition";
import { JoinSkeleton } from "@/components/flow/skeletons";
import { Delayed } from "@/components/primitives/delayed";
import { useCoinUnit, useNetwork } from "@/components/primitives/network";
import { StatefulButton } from "@/components/primitives/stateful-button";
import { PublicShell } from "@/components/shell/public-shell";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { api, ApiError } from "@/lib/api";
import type { PlanDTO } from "@/lib/dto";
import { durationLabel, formatKzt, NBSP, periodLabel, periodOptions } from "@/lib/format";
import { useLang, useT, type Lang } from "@/lib/i18n";
import { common } from "@/lib/i18n/common";
import { joinCopy } from "@/lib/i18n/flow/join";
import { cn } from "@/lib/utils";

/** The guide's own plan: its title is ours to translate, and the page links the guide under the card. */
export const PRACTICE_SLUG = "practice";
/** After router.push the button keeps spinning until the pass page replaces this one (or this long passes). */
const NAV_HOLD_MS = 10_000;

const EASE = [0.2, 0.8, 0.2, 1] as const;
const ENTER_S = 0.32;
const REDUCED_S = 0.15;
const STAGGER_S = 0.04;

// ---------------------------------------------------------------- errors

/** The inline error under "Get a pass". */
export type JoinError = "rateLimited" | "gone" | "network" | "generic";

/** What a failed POST /api/passes means for the reader. lib/api.ts throws ApiError with status 0 offline. */
export function joinErrorOf(e: unknown): JoinError {
  if (e instanceof ApiError) {
    if (e.status === 429 || e.code === "rate_limited") return "rateLimited";
    if (e.status === 404 || e.code === "not_found") return "gone";
    if (e.status === 0) return "network";
  }
  return "generic";
}

const COMMON_ERROR = {
  rateLimited: "error.rateLimited",
  network: "error.network",
  generic: "error.generic",
} as const;

// ---------------------------------------------------------------- words

/** Kazakh dative of the unit words lib/format.ts writes ("30 күн" → "30 күнге", "3 ай" → "3 айға"). */
const KK_DATIVE: Record<string, string> = { күн: "күнге", ай: "айға", сағат: "сағатқа", минут: "минутқа" };

/**
 * The length a price buys, ready for "per {period}" / "for {period}": "30 days", "day" (per day), "3 months";
 * RU «30 дней», «день», «3 месяца»; KK «30 күнге», «3 айға». One period uses the plan's length in days (§5.2
 * "per 30 days"); several use the period control's words ("3 months"), so the total reads "for 3 months".
 */
export function periodWords(periodDays: number, periods: number, lang: Lang): string {
  let s = periods > 1 ? periodLabel(periods, periodDays, lang) : durationLabel(periodDays, lang);
  if (lang === "kk") return s.replace(/\S+$/, (w) => KK_DATIVE[w] ?? w);
  if (periods === 1 && s.startsWith(`1${NBSP}`)) s = s.slice(2);
  if (lang === "ru") s = s.replace(/минута$/, "минуту");
  return s;
}

/** Whole tenge for `periods` periods, from the exact tiyn price (the server charges price × periods). */
function totalKzt(plan: PlanDTO, periods: number): number {
  return (Number(plan.price.tiyn) * periods) / 100;
}

// ---------------------------------------------------------------- the pure screen

export interface JoinScreenProps {
  plan: PlanDTO;
  /** Create the pass for `periods` and go to it. Reject (with the ApiError) to show the inline error. */
  onGet: (periods: number) => Promise<void>;
  /** An error shown from the first render (previews; ?error=). */
  initialError?: JoinError | null;
  /** The server runs in demo mode: its fake bot's join link opens nothing on Telegram, so the invite line hides. */
  demo?: boolean;
  className?: string;
}

export function JoinScreen({ plan, onGet, initialError = null, demo = false, className }: JoinScreenProps) {
  const t = useT(joinCopy);
  const tc = useT(common);
  const { lang } = useLang();
  const unit = useCoinUnit();
  const reduced = useReducedMotionConfig() ?? false;
  const errorId = useId();
  const [error, setError] = useState<JoinError | null>(initialError);

  const lifetime = plan.periodDays === null;
  const options = periodOptions(plan.maxPeriods);
  const showPeriods = !lifetime && options.length > 1;
  const [periods, setPeriods] = useState(1);

  const title = plan.slug === PRACTICE_SLUG ? t("practiceTitle") : plan.title;
  const [digits] = formatKzt(totalKzt(plan, periods)).split(NBSP);
  const words =
    plan.periodDays === null
      ? t("price.lifetime")
      : t(periods > 1 ? "price.for" : "price.per", { period: periodWords(plan.periodDays, periods, lang) });

  const rows = [
    t("rows.shielded", { unit }),
    t("rows.confirm"),
    ...(plan.graceDays > 0 ? [t("rows.grace", { days: durationLabel(plan.graceDays, lang) })] : []),
  ];

  const pick = (v: string) => {
    const n = Number(v);
    if (!v || !Number.isFinite(n)) return;
    setPeriods(n);
  };

  const errorText = error === null ? null : error === "gone" ? t("errors.gone") : tc(COMMON_ERROR[error]);
  const invite = demo ? null : plan.joinUrl;
  const guide = plan.slug === PRACTICE_SLUG;

  return (
    <div data-screen="join" data-plan={plan.slug} className={cn("grid min-w-0 pt-1 pb-10 md:px-2 md:pt-7", className)}>
      <motion.img
        src="/coin/turn-00.png"
        alt=""
        width={96}
        height={96}
        draggable={false}
        data-slot="join-coin"
        className="pointer-events-none mx-auto size-24 scale-[1.3] select-none"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: reduced ? REDUCED_S : ENTER_S, ease: EASE }}
      />

      <div className="mt-4 grid min-w-0 justify-items-center text-center">
        <Rise reduced={reduced}>
          <p className="text-label text-ink-2">{t("label")}</p>
        </Rise>
        <Rise reduced={reduced} delay={STAGGER_S} className="mt-1 max-w-full">
          <h1 className="text-h1 text-balance break-words">{title}</h1>
        </Rise>
      </div>

      <Rise reduced={reduced} delay={2 * STAGGER_S} className="mt-6 grid min-w-0">
        <ViewTransition name="pay-card" share="morph" default="none">
          <section aria-label={t("card")} data-slot="plan-card" className="surface min-w-0 rounded-hero p-6 md:p-8">
            <p aria-live="polite" aria-atomic="true" className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <span data-slot="plan-price" className="text-amount-xl whitespace-nowrap tabular-nums">
                {digits}
                {/* The unit at 0.42 em with its 0.4 em gap (amount-unit), as on the pay and deal pages. */}
                <span className="amount-unit">₸</span>
              </span>
              <span data-slot="plan-period" className="text-body text-ink-2">
                {words}
              </span>
            </p>

            <ul className="mt-4 grid gap-1.5">
              {rows.map((row) => (
                <li key={row} className="flex items-start gap-3 text-body">
                  <span aria-hidden className="flex h-[1lh] items-center">
                    <Check className="size-4 shrink-0 text-ink-2" />
                  </span>
                  <span className="min-w-0">{row}</span>
                </li>
              ))}
            </ul>

            {showPeriods && (
              <ToggleGroup
                type="single"
                value={String(periods)}
                onValueChange={pick}
                aria-label={t("period")}
                className="mt-4 w-full items-stretch"
                data-slot="period-control"
              >
                {options.map((n) => (
                  <ToggleGroupItem
                    key={n}
                    value={String(n)}
                    // a radio group (Radix renders role="radio"): the arrow keys move the choice, not only focus
                    onFocus={() => pick(String(n))}
                    className="relative h-auto min-h-10 min-w-0 flex-auto shrink px-1.5 py-1 text-center leading-tight text-balance whitespace-normal tabular-nums max-[379px]:text-small before:absolute before:-inset-y-0.5 before:inset-x-0 before:content-[''] md:text-small"
                  >
                    {/* a plain space, so "12 месяцев" can take two lines in a narrow card */}
                    {periodLabel(n, plan.periodDays, lang).replace(NBSP, " ")}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
            )}

            <StatefulButton
              size="lg"
              className={cn("h-12 w-full sm:h-12", showPeriods ? "mt-4" : "mt-6")}
              data-action="get-pass"
              icon={<Ticket aria-hidden />}
              label={t("button")}
              doneLabel={t("buttonDone")}
              aria-describedby={errorText ? errorId : undefined}
              onAction={async () => {
                setError(null);
                await onGet(periods);
              }}
              onError={(e) => setError(joinErrorOf(e))}
            />

            {errorText && (
              <p
                id={errorId}
                role="alert"
                data-join-error={error}
                className="mt-3 grid grid-cols-[0.875rem_minmax(0,1fr)] items-start gap-2 rounded-control border border-stroke-strong bg-glass-strong p-3 text-small text-pretty text-ink"
              >
                <AlertCircle aria-hidden className="mt-[0.2rem] size-3.5 shrink-0" />
                <span>{errorText}</span>
              </p>
            )}

            <p className="mt-3 text-small text-ink-2">{t("next", { unit })}</p>
          </section>
        </ViewTransition>
      </Rise>

      {(invite || guide) && (
        <Rise reduced={reduced} delay={3 * STAGGER_S} className="mt-6 grid min-w-0 justify-items-center gap-3 text-center">
          {invite && (
            <div className="grid justify-items-center">
              <p className="max-w-[48ch] text-small text-ink-2">{t("telegram")}</p>
              <a href={invite} target="_blank" rel="noopener noreferrer" className={LINK}>
                <span>
                  {t("openInvite")}
                  <ArrowUpRight aria-hidden className={LINK_ICON} />
                  <span className="sr-only"> ({t("newTab")})</span>
                </span>
              </a>
            </div>
          )}
          {guide && (
            <div className="grid justify-items-center">
              <p className="text-small text-ink-2">{t("guide.lead")}</p>
              <Link href="/start" transitionTypes={NAV_FORWARD} className={LINK}>
                <span>
                  {t("guide.link")}
                  <ArrowRight aria-hidden className={LINK_ICON} />
                </span>
              </Link>
            </div>
          )}
        </Rise>
      )}
    </div>
  );
}

/** A text link with a 44 px hit area; it may wrap, and its arrow follows the last word. */
const LINK =
  "inline-flex min-h-11 max-w-full items-center justify-center rounded-chip px-2 text-center text-small font-medium text-pretty text-ink underline decoration-stroke-strong underline-offset-4 transition-colors duration-(--dur-ui) ease-q hover:decoration-ink";
const LINK_ICON = "ml-1 inline size-3.5 align-[-0.125em]";

/**
 * §1.3 `rise`: y 8 → 0 and opacity, 320 ms; reduced motion: opacity, 150 ms. The initial state is the same on the
 * server and the client: the server can't know the reader's reduced-motion setting, so a reduced branch here rendered
 * a different transform than the server's HTML and failed hydration (the dev overlay's "1 Issue"). Under reduced
 * motion, MotionConfig reducedMotion="user" (components/providers.tsx) skips the y move and only the fade runs.
 */
function Rise({ delay = 0, reduced, className, children }: { delay?: number; reduced: boolean; className?: string; children: ReactNode }) {
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: reduced ? REDUCED_S : ENTER_S, delay: reduced ? 0 : delay, ease: EASE }}
    >
      {children}
    </motion.div>
  );
}

// ---------------------------------------------------------------- the data half

export interface JoinPageProps {
  /** The plan's slug from the URL. */
  slug: string;
  /** The route found no such plan (a bad slug shape, with no request, or the API's 404): notFound() in render. */
  missing?: boolean;
  /** The route's server read; null when the API didn't answer in time (the client then reads the plan list). */
  initial?: PlanDTO | null;
}

export function JoinPage({ missing = false, ...props }: JoinPageProps) {
  if (missing) notFound();
  return <JoinShell {...props} />;
}

function JoinShell({ slug, initial = null }: Omit<JoinPageProps, "missing">) {
  const router = useRouter();
  const { demo } = useNetwork();
  const [plan, setPlan] = useState<PlanDTO | null>(initial);
  const [gone, setGone] = useState(false);
  const [error, setError] = useState<unknown>(null);
  /** The pass a tap already made, so a second tap (a slow navigation) opens it instead of making another. */
  const made = useRef<{ periods: number; token: string } | null>(null);
  /** Ends the button's hold after router.push early: set while a tap waits for the pass page. */
  const release = useRef<(() => void) | null>(null);
  /** The page went off screen while a tap was holding the button. */
  const left = useRef(false);
  /** The screen's key: a new one gives a fresh, idle button. */
  const [visit, setVisit] = useState(0);

  // Back after the tap. Next keeps this page mounted but hidden (React Activity) once the pass page shows, which
  // runs this cleanup and StatefulButton's: the button then ignores the end of its hold and would spin on when the
  // page shows again. So the cleanup ends the hold and marks it, and the next show (this effect again) mounts a
  // fresh screen. A restore from the browser's back-forward cache runs no effects: pageshow does the same there.
  useEffect(() => {
    if (left.current) {
      left.current = false;
      setVisit((v) => v + 1); // back on screen after a tap: a fresh button
    }
    const onShow = (e: PageTransitionEvent) => {
      if (!e.persisted || !release.current) return;
      release.current();
      setVisit((v) => v + 1);
    };
    window.addEventListener("pageshow", onShow);
    return () => {
      window.removeEventListener("pageshow", onShow);
      if (!release.current) return;
      left.current = true;
      release.current();
    };
  }, []);

  // Without the server's read (the API was slow): the public plan list. lib/api.ts has no single-plan call.
  const load = useCallback(async () => {
    try {
      const found = (await api.plans()).find((p) => p.slug === slug);
      if (found) {
        setPlan(found);
        setError(null);
      } else setGone(true);
    } catch (e) {
      setError(e);
    }
  }, [slug]);

  useEffect(() => {
    if (initial) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read the plan once when the server couldn't
    void load();
  }, [initial, load]);

  const onGet = useCallback(
    async (periods: number) => {
      const reuse = made.current?.periods === periods ? made.current.token : null;
      const token = reuse ?? (await api.createPass(slug, periods > 1 ? periods : undefined)).token;
      made.current = { periods, token };
      // ?from=join: the pass page takes the card as the `pay-card` morph target instead of rising it.
      router.push(`/p/${encodeURIComponent(token)}?from=join`, { transitionTypes: NAV_FORWARD });
      await new Promise<void>((resolve) => {
        const done = () => {
          clearTimeout(timer);
          if (release.current === done) release.current = null;
          resolve();
        };
        const timer = setTimeout(done, NAV_HOLD_MS);
        release.current = done;
      });
    },
    [router, slug],
  );

  if (gone) {
    return (
      <PublicShell>
        <NotFoundView kind="plan" />
      </PublicShell>
    );
  }

  return (
    <PublicShell>
      {plan ? (
        <JoinScreen key={visit} plan={plan} onGet={onGet} demo={demo} />
      ) : (
        <LoadError error={error} retry={load}>
          {!error && (
            <Delayed show>
              <JoinSkeleton />
            </Delayed>
          )}
        </LoadError>
      )}
    </PublicShell>
  );
}

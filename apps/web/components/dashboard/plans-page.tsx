"use client";

// The Plans tab (flow spec §6.4, §7.2 plans empty state; job B6). Two halves (D9):
//   PlansPage     the data shell: GET /api/admin/plans and POST /api/admin/plans through useAdminApi() (sample mode
//                 answers from lib/fixtures/dash.ts and sends no request at all); a failed load tries again every
//                 3 s, three times, then the inline load error offers "Try again". ?new=1 (the setup checklist's
//                 "Create a plan", the ledger's empty state) opens the tray once and leaves the URL.
//   PlansScreen   the pure screen (props in, UI out): PlansPreview renders it from fixtures.
// Layout: the title row (text-h1, primary "New plan"), then one solid card, rows divided by hairlines, newest plan
// first and the guide's practice plan last with the "For the guide" chip. Each row: name and link name; "2 000 ₸ /
// 30 days" (lifetime "15 000 ₸ once") and "+2 days grace", then "Active now: 38" (activeMembers from GET
// /api/admin/plans) and "This month: 32 payments · 68 000 ₸" (from the ledger, a link to it), a line each; two copy buttons, "Telegram link" (the bot's join-request
// link; disabled with a tooltip while the bot can't invite to the channel, joinUrl null) and "Web link"
// ({origin}/join/{slug}). Below 640 px the row stacks and the buttons go full width. The note under the list says
// plans can't be edited. With no plan of the creator's own, the §7.2 empty state leads (its "New plan" is the
// screen's one primary) and the practice row stays under it.
// Motion: none on load or copy (frequent). The one moment is a new plan: when the tray has closed, its row rises at
// the top (y 8 → 0, opacity, 320 ms; opacity only under reduced motion) inside a 1 px text-1 outline that fades over
// 1200 ms, and its "Web link" takes focus.

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { motion, useReducedMotionConfig } from "motion/react";
import Link from "next/link";
import { Copy, Info, Plus, Ticket } from "lucide-react";
import { NAV_TAB } from "@/components/flow/page-transition";
import { LoadError, LOAD_ERROR_AFTER } from "@/components/flow/load-error";
import { useDelayed } from "@/components/primitives/delayed";
import { EmptyState } from "@/components/primitives/empty-state";
import { StatefulButton } from "@/components/primitives/stateful-button";
import { StatusChip } from "@/components/primitives/status-chip";
import { PageHead } from "@/components/shell/dashboard-shell";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiError, type NewPlanInput } from "@/lib/api";
import type { PlanDTO } from "@/lib/dto";
import { plural, useT, type Lang, type TFunction } from "@/lib/i18n";
import { common } from "@/lib/i18n/common";
import { dashLedger } from "@/lib/i18n/flow/dash-ledger";
import { dashPlans } from "@/lib/i18n/flow/dash-plans";
import { formatKztIn, ledgerHref } from "@/lib/flow/esep-insights";
import { PlanTray, slugFromTitle, type PlanDraft, type PlanField } from "./plan-tray";
import { monthRange } from "./ledger-page";
import { ledgerKzt, ledgerSums, type LedgerRowView } from "./ledger-row";
import { useAdminApi, type AdminPlanRow } from "./use-admin";

/** "32 payments" (RU "32 платежа", KK "32 төлем"), the ledger's words. */
function paymentsPhrase(tl: TFunction<(typeof dashLedger)["en"]>, n: number): string {
  return plural(tl.lang, n, {
    one: tl("payments.one", { n }),
    few: tl("payments.few", { n }),
    many: tl("payments.many", { n }),
    other: tl("payments.other", { n }),
  });
}

/** Kept for older imports: the link name a title suggests (now with Cyrillic and Kazakh letters spelled in Latin). */
export const slugify = slugFromTitle;

/** The guide's plan (/start): listed last, never counted as the creator's own. */
export const PRACTICE_SLUG = "practice";

const EASE = [0.2, 0.8, 0.2, 1] as const;
type PlansT = TFunction<(typeof dashPlans)["en"]>;

// ---------- words

/** "30 days", «30 дней», "10 min" (demo plans shorter than a day). */
function lengthWords(t: PlansT, days: number): string {
  if (Number.isInteger(days)) {
    return plural(t.lang, days, {
      one: t("list.days.one", { n: days }),
      few: t("list.days.few", { n: days }),
      many: t("list.days.many", { n: days }),
      other: t("list.days.other", { n: days }),
    });
  }
  const minutes = Math.round(days * 1440);
  return minutes % 60 === 0 ? t("list.hours", { n: minutes / 60 }) : t("list.minutes", { n: minutes });
}

/** A plan's price exactly as set: whole tenge, or with tiyn when it has them ("1 500,50 ₸", EN "1 500.50 ₸"). */
function planPrice(kzt: string, lang: Lang): string {
  return formatKztIn(lang, kzt, { tiyn: !/\.0*$/.test(kzt) && kzt.includes(".") });
}

/** Newest plan of the creator's first (the server lists by creation), the guide's practice plan last. */
export function orderPlans<P extends PlanDTO>(plans: readonly P[]): P[] {
  const own = plans.filter((p) => p.slug !== PRACTICE_SLUG).reverse();
  return [...own, ...plans.filter((p) => p.slug === PRACTICE_SLUG)];
}

// ---------- copy buttons

/** One copy button: "Copied" for 1200 ms; when the clipboard refuses, the link is printed for copying by hand. */
function CopyLink({
  label,
  said,
  plan,
  value,
  describedBy,
  onFail,
  ...rest
}: {
  label: string;
  said: string;
  plan: string;
  value: () => string;
  describedBy: string;
  onFail: (link: string) => void;
  "data-plan-web"?: string;
}) {
  const t = useT(dashPlans);
  return (
    <StatefulButton
      {...rest}
      variant="secondary"
      className="w-full sm:w-auto"
      icon={<Copy aria-hidden />}
      label={label}
      doneLabel={t("list.copied")}
      doneAnnouncement={said}
      aria-label={t("list.name", { link: label, plan })}
      aria-describedby={describedBy}
      onAction={async () => {
        await navigator.clipboard.writeText(value());
      }}
      onError={() => onFail(value())}
    />
  );
}

/**
 * "Telegram link" while the plan has no join link yet: it looks disabled and does nothing, but it stays focusable
 * and tappable, so the reason shows on hover, on keyboard focus and on a tap (touch screens have no hover).
 * `sampleMade`: a plan made in the sample, where no bot runs, so the reason is the sample, not the channel.
 */
function TelegramUnavailable({ label, plan, reasonId }: { label: string; plan: string; reasonId: string }) {
  const t = useT(dashPlans);
  return (
    <Button
      type="button"
      variant="secondary"
      aria-disabled="true"
      aria-label={t("list.name", { link: label, plan })}
      aria-describedby={reasonId}
      className="w-full cursor-not-allowed aria-disabled:pointer-events-auto sm:w-auto"
      onClick={(e) => e.preventDefault()}
    >
      <Copy aria-hidden />
      {label}
    </Button>
  );
}

/** A plan's pass payments in the month shown (the ledger's rows with its exact title). */
export interface PlanMonthStat {
  count: number;
  /** Tenge, as the ledger sums it ("68000.00"). */
  kzt: string;
}

/** The ledger rows of a month → each plan title's pass payments and tenge. */
export function planMonthStats(rows: readonly Pick<LedgerRowView, "source" | "plan" | "kzt" | "zec">[]): Map<string, PlanMonthStat> {
  const by = new Map<string, Pick<LedgerRowView, "kzt" | "zec">[]>();
  for (const r of rows) {
    if (r.source !== "pass" || !r.plan) continue;
    const list = by.get(r.plan) ?? [];
    list.push(r);
    by.set(r.plan, list);
  }
  return new Map([...by].map(([plan, list]) => [plan, { count: list.length, kzt: ledgerSums(list).kzt }]));
}

// ---------- one row

function PlanRow({
  plan,
  fresh,
  sampleMade,
  copiesId,
  stat,
  month,
}: {
  /** activeMembers: absent from servers built before 20 Dec (the line then shows the month alone). */
  plan: AdminPlanRow;
  fresh: boolean;
  sampleMade: boolean;
  copiesId: string;
  /** This month's pass payments: undefined while the month's ledger loads (or it failed), null with none. */
  stat?: PlanMonthStat | null;
  /** The month the stat counts (?from&to for the ledger link). */
  month?: { from: string; to: string };
}) {
  const t = useT(dashPlans);
  const tl = useT(dashLedger);
  const reduce = useReducedMotionConfig() ?? false;
  const [failed, setFailed] = useState<string | null>(null);
  const practice = plan.slug === PRACTICE_SLUG;
  const reasonId = useId();

  const price = planPrice(plan.price.kzt, t.lang);
  const active = typeof plan.activeMembers === "number" ? plan.activeMembers : null;
  const monthShown = stat !== undefined && month;
  const terms = plan.periodDays === null ? t("list.once", { price }) : t("list.perPeriod", { price, period: lengthWords(t, plan.periodDays) });
  const grace = plan.periodDays !== null && plan.graceDays > 0 ? t("list.grace", { days: lengthWords(t, plan.graceDays) }) : null;

  return (
    <motion.li
      data-plan={plan.slug}
      data-fresh={fresh || undefined}
      initial={fresh ? (reduce ? { opacity: 0 } : { opacity: 0, y: 8 }) : false}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: reduce ? 0.15 : 0.32, ease: EASE }}
      className="relative grid gap-3 px-4 py-4 sm:px-5 md:grid-cols-[minmax(0,1fr)_minmax(0,0.9fr)_auto] md:items-center md:gap-6"
    >
      {fresh && (
        // The new row's outline: 1 px text-1, fading over 1200 ms (opacity only, so reduced motion keeps it).
        <motion.span
          aria-hidden
          data-slot="fresh-outline"
          className="pointer-events-none absolute inset-1 rounded-[16px] border border-ink"
          initial={{ opacity: 1 }}
          animate={{ opacity: 0 }}
          transition={{ duration: 1.2, ease: "easeIn" }}
        />
      )}
      <div className="grid min-w-0 gap-0.5">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1.5">
          <h3 className="min-w-0 text-h3 text-pretty break-words">{plan.title}</h3>
          {practice && <StatusChip tone="neutral" label={t("list.practice")} />}
        </div>
        <p className="text-small break-all text-ink-3">{plan.slug}</p>
      </div>
      <div className="grid gap-0.5">
        <p className="text-body text-ink tabular-nums">{terms}</p>
        {grace && <p className="text-small text-ink-2 tabular-nums">{grace}</p>}
        {active !== null && (
          <p data-slot="plan-active" title={t("list.activeHint")} className="text-small text-ink-2 tabular-nums">
            {t("list.active", { n: active })}
            <span className="sr-only">{`. ${t("list.activeHint")}`}</span>
          </p>
        )}
        {monthShown && (
          <p data-slot="plan-month" className="text-small text-ink-2 tabular-nums">
            {stat ? (
              <Link
                href={ledgerHref({ ...month, source: "pass", plan: plan.title })}
                transitionTypes={NAV_TAB}
                aria-label={`${t("list.month", { payments: paymentsPhrase(tl, stat.count), kzt: ledgerKzt(stat.kzt, t.lang) })}. ${t("list.monthLink", { plan: plan.title })}`}
                className="underline decoration-stroke-strong underline-offset-4 transition-colors duration-(--dur-ui) ease-q hover:text-ink hover:decoration-ink"
              >
                {t("list.month", { payments: paymentsPhrase(tl, stat.count), kzt: ledgerKzt(stat.kzt, t.lang) })}
              </Link>
            ) : (
              t("list.monthNone")
            )}
          </p>
        )}
      </div>
      <div className="grid gap-2 sm:flex sm:flex-wrap sm:items-center md:justify-end">
        {plan.joinUrl ? (
          <CopyLink
            label={t("list.telegram")}
            said={t("list.saidTelegram")}
            plan={plan.title}
            value={() => plan.joinUrl ?? ""}
            describedBy={copiesId}
            onFail={setFailed}
          />
        ) : (
          <TelegramUnavailable label={t("list.telegram")} plan={plan.title} reasonId={reasonId} />
        )}
        <CopyLink
          data-plan-web={plan.slug}
          label={t("list.web")}
          said={t("list.saidWeb")}
          plan={plan.title}
          value={() => `${window.location.origin}/join/${plan.slug}`}
          describedBy={copiesId}
          onFail={setFailed}
        />
      </div>
      {!plan.joinUrl && (
        // Inline, not a tooltip: a phone has no hover, and the button only looks disabled.
        <p id={reasonId} data-slot="plan-no-telegram" className="flex items-start gap-1.5 text-small text-pretty text-ink-2 md:col-span-3 md:justify-self-end md:text-right">
          <Info aria-hidden className="mt-[0.2em] size-3.5 shrink-0" />
          <span>{t(sampleMade ? "list.noTelegramSample" : "list.noTelegram")}</span>
        </p>
      )}
      {failed && (
        <p role="alert" className="text-small text-ink-2 md:col-span-3">
          {t("list.copyFailed")} <span className="break-all text-ink select-all">{failed}</span>
        </p>
      )}
    </motion.li>
  );
}

// ---------- the pure screen

export interface PlansScreenProps {
  /** GET /api/admin/plans as the server sends it (creation order); null before the first load. */
  plans: AdminPlanRow[] | null;
  /** The first load is running (the skeleton shows only if it takes over 200 ms). */
  loading?: boolean;
  /** The load failed LOAD_ERROR_AFTER times in a row: the inline error over the last good list. */
  error?: unknown;
  onRetry?: () => void | Promise<void>;
  /** POST /api/admin/plans. */
  onCreate: (input: NewPlanInput) => Promise<AdminPlanRow>;
  /** Open the new-plan tray on mount (?new=1, the plan-tray previews). */
  openOnMount?: boolean;
  /** The tray's starting values and the server's errors under its fields (plan-tray-errors). */
  draft?: PlanDraft;
  draftErrors?: Partial<Record<PlanField, string>>;
  /** Sample data (sample mode, previews): a plan made here has no bot behind it, so no Telegram link. */
  sample?: boolean;
  /** This month's pass payments by plan title (planMonthStats), and the month; absent while loading or on a failure. */
  monthStats?: { from: string; to: string; byPlan: Map<string, PlanMonthStat> } | null;
}

export function PlansScreen({
  plans,
  loading = false,
  error = null,
  onRetry,
  onCreate,
  openOnMount = false,
  draft,
  draftErrors,
  sample = false,
  monthStats = null,
}: PlansScreenProps) {
  const t = useT(dashPlans);
  const tc = useT(common);
  const copiesId = useId();
  const skeleton = useDelayed(loading);
  const [open, setOpen] = useState(openOnMount);
  /** Plans made in this visit, newest first; their rows lead the list. */
  const [added, setAdded] = useState<AdminPlanRow[]>([]);
  /** The plan the server just made, held until the tray closes (however it closes). */
  const pending = useRef<AdminPlanRow | null>(null);
  const [fresh, setFresh] = useState<string | null>(null);
  const [said, setSaid] = useState("");

  const rows = useMemo(() => {
    const known = new Set(added.map((p) => p.slug));
    return [...added, ...orderPlans((plans ?? []).filter((p) => !known.has(p.slug)))];
  }, [plans, added]);
  const own = rows.filter((p) => p.slug !== PRACTICE_SLUG);
  const taken = useMemo(() => rows.map((p) => p.slug), [rows]);

  const onOpenChange = useCallback(
    (next: boolean) => {
      setOpen(next);
      if (next) return;
      const plan = pending.current;
      pending.current = null;
      if (!plan) return;
      setAdded((a) => [plan, ...a.filter((p) => p.slug !== plan.slug)]);
      setFresh(plan.slug);
      setSaid(t("list.created", { title: plan.title }));
    },
    [t],
  );

  // The new row's "Web link" takes focus once the tray is gone: the tray hands focus back to its opener when it
  // unmounts (a task after its exit animation), so wait for that, then move focus on.
  useEffect(() => {
    if (open || !fresh) return;
    let frame = 0;
    let timer = 0;
    const started = performance.now();
    const tick = () => {
      if (document.querySelector("[data-tray]") && performance.now() - started < 2000) {
        frame = requestAnimationFrame(tick);
        return;
      }
      timer = window.setTimeout(() => {
        document.querySelector<HTMLElement>(`[data-plan-web="${CSS.escape(fresh)}"]`)?.focus();
      }, 0);
    };
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    };
  }, [open, fresh]);

  const tray = (
    <PlanTray
      open={open}
      onOpenChange={onOpenChange}
      onCreate={onCreate}
      onCreated={(plan) => {
        pending.current = plan;
      }}
      takenSlugs={taken}
      initialDraft={draft}
      initialErrors={draftErrors}
    />
  );

  const newPlan = (
    <Button size="lg" onClick={() => setOpen(true)}>
      <Plus aria-hidden />
      {t("newPlan")}
    </Button>
  );

  const loaded = plans !== null || added.length > 0;
  const emptyLead = loaded && own.length === 0;
  const head = <PageHead title={tc("dashboard.nav.plans")} sub={t("sub")} actions={loaded && !emptyLead ? newPlan : null} />;

  if (!loaded) {
    return (
      <>
        {head}
        {error ? (
          <LoadError error={error} retry={onRetry ?? (() => {})} />
        ) : skeleton ? (
          <PlansSkeleton />
        ) : (
          <div aria-busy="true" className="min-h-[40dvh]" />
        )}
        {tray}
      </>
    );
  }

  return (
    <>
      {head}
      <LoadError error={error} retry={onRetry ?? (() => {})}>
        <div className="grid min-w-0 gap-4">
          {emptyLead && (
            <EmptyState
              icon={Ticket}
              title={t("empty.title")}
              body={t("empty.body")}
              action={
                <Button onClick={() => setOpen(true)}>
                  <Plus aria-hidden />
                  {t("newPlan")}
                </Button>
              }
            />
          )}
          {rows.length > 0 && (
            <ul aria-label={t("list.label")} data-slot="plans-list" className="surface grid min-w-0 divide-y divide-stroke overflow-hidden p-0">
              {rows.map((plan) => (
                <PlanRow
                  key={plan.slug}
                  plan={plan}
                  fresh={plan.slug === fresh}
                  sampleMade={sample && added.some((p) => p.slug === plan.slug)}
                  copiesId={copiesId}
                  stat={monthStats ? (monthStats.byPlan.get(plan.title) ?? null) : undefined}
                  month={monthStats ?? undefined}
                />
              ))}
            </ul>
          )}
          <p className="text-small text-ink-2 text-pretty">{t("list.note")}</p>
          <p id={copiesId} hidden>
            {t("list.copies")}
          </p>
        </div>
      </LoadError>
      <p className="sr-only" aria-live="polite">
        {said}
      </p>
      {tray}
    </>
  );
}

/** The list card while the first load is slow: three rows the height of the real ones. */
function PlansSkeleton() {
  const tc = useT(common);
  return (
    <div role="status" aria-busy="true" className="min-w-0">
      <span className="sr-only">{tc("loading")}</span>
      <div aria-hidden className="surface grid divide-y divide-stroke overflow-hidden p-0">
        {[0, 1, 2].map((row) => (
          <div key={row} className="grid gap-3 px-4 py-4 sm:px-5 md:grid-cols-[minmax(0,1fr)_minmax(0,0.9fr)_auto] md:items-center md:gap-6">
            <span className="grid gap-2">
              <Skeleton className="h-4 w-40 max-w-[70%] rounded-chip" />
              <Skeleton className="h-3 w-24 rounded-chip" />
            </span>
            <Skeleton className="h-4 w-36 rounded-chip" />
            <span className="grid gap-2 sm:flex">
              <Skeleton className="h-11 w-full rounded-control sm:h-10 sm:w-36" />
              <Skeleton className="h-11 w-full rounded-control sm:h-10 sm:w-28" />
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

// ---------- the data shell

/** ?new=1 on arrival (read only; the effect below removes it from the URL). */
function askedForTray(): boolean {
  return new URLSearchParams(window.location.search).get("new") === "1";
}

export function PlansPage() {
  const admin = useAdminApi();
  const [openOnMount] = useState(() => (typeof window === "undefined" ? false : askedForTray()));
  const [plans, setPlans] = useState<AdminPlanRow[] | null>(null);
  const [failed, setFailed] = useState<{ error: unknown; count: number } | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!askedForTray()) return;
    const url = new URL(window.location.href);
    url.searchParams.delete("new");
    window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
  }, []);

  useEffect(() => {
    let alive = true;
    admin.get.plans().then(
      (p) => {
        if (!alive) return;
        setPlans(p);
        setFailed(null);
      },
      (error: unknown) => {
        if (alive) setFailed((f) => ({ error, count: (f?.count ?? 0) + 1 }));
      },
    );
    return () => {
      alive = false;
    };
  }, [admin, attempt]);

  // A failed load tries again by itself every 3 s, three times; then the inline error offers "Try again".
  useEffect(() => {
    if (!failed || failed.count >= LOAD_ERROR_AFTER) return;
    if (failed.error instanceof ApiError && failed.error.code === "unauthorized") return;
    const id = window.setTimeout(() => setAttempt((a) => a + 1), 3000);
    return () => window.clearTimeout(id);
  }, [failed]);

  const showError = failed && failed.count >= LOAD_ERROR_AFTER ? failed.error : null;

  // This month's ledger, once: each row's "This month: 32 payments · 68 000 ₸". A failure only hides those lines.
  const [monthStats, setMonthStats] = useState<PlansScreenProps["monthStats"]>(null);
  useEffect(() => {
    let alive = true;
    const month = monthRange(Date.now());
    admin.get.ledger(month.from, month.to).then(
      (rows) => alive && setMonthStats({ ...month, byPlan: planMonthStats(rows) }),
      () => {},
    );
    return () => {
      alive = false;
    };
  }, [admin]);

  return (
    <PlansScreen
      monthStats={monthStats}
      plans={plans}
      loading={plans === null && !showError}
      error={showError}
      onRetry={() => {
        setFailed(null);
        setAttempt((a) => a + 1);
      }}
      onCreate={admin.post.createPlan}
      openOnMount={openOnMount}
      sample={admin.sample}
    />
  );
}

// ---------- previews

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * The Plans tab from fixtures, for /styleguide/flow/dash/plans, plan-tray and plan-tray-errors:
 *   <PlansPreview plans={f.plans} open={f.open?.kind === "plan-tray"} draft={f.planDraft} errors={f.planErrors} />
 * "Create plan" answers locally after 400 ms (no request), with no Telegram link, as sample mode does.
 */
export function PlansPreview({
  plans,
  open = false,
  draft,
  errors,
  monthStats = null,
}: {
  plans: AdminPlanRow[];
  open?: boolean;
  draft?: PlanDraft;
  errors?: Partial<Record<PlanField, string>>;
  monthStats?: PlansScreenProps["monthStats"];
}) {
  const create = useCallback(async (input: NewPlanInput): Promise<AdminPlanRow> => {
    await wait(400);
    const tiyn = Math.round(Number(input.priceKzt) * 100);
    return {
      slug: input.slug,
      title: input.title,
      price: { tiyn: String(tiyn), kzt: input.priceKzt },
      periodDays: input.periodDays,
      graceDays: input.graceDays,
      maxPeriods: input.maxPeriods,
      joinUrl: null,
      activeMembers: 0,
    };
  }, []);
  // The tray is a portal, so an open tray renders nothing on the server: no hydration mismatch.
  return <PlansScreen plans={plans} onCreate={create} openOnMount={open} draft={draft} draftErrors={errors} sample monthStats={monthStats} />;
}

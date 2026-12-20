"use client";

// The ledger tab (flow spec §6.5, §7.2, R33; job B4). Two halves (D9):
//   LedgerPage    the data shell: the filters live in the URL (?from&to&source&plan&renewal, YYYY-MM-DD, Asia/Almaty), so a
//                 bar on the overview, a plan's month line or Esep's top-plan and renewals insights can link here; it loads GET /api/admin/ledger?from&to for the period (sample mode:
//                 lib/fixtures/dash.ts through useAdminApi(), no request at all), retries a failed load 3 times,
//                 then shows the inline load error over the last good rows. Filter changes write the URL with
//                 history.replaceState (Next keeps useSearchParams in step; no server round trip, no history spam).
//   LedgerScreen  the pure screen (props in, UI out, a `now` prop for the clock): previews render it from fixtures.
// Layout: the title row (text-h1 and the wave-2 export menu: the ledger CSV with the Bearer header, and the auditor
// CSV with txids behind its confirm, components/dashboard/ledger-export.tsx), the filters (period chips "This
// month" · "Last month" · "Custom" with two date inputs, then source chips "All" · "Passes" · "Kepil fees", a client
// filter on `source`; with ?plan a removable "Plan: X" chip keeps only pass rows of that exact plan title; with
// ?renewal=1 a removable "Renewals" chip keeps only pass rows the server marks as renewals, `renewal: true`), the wallet
// check for the period (the same LiveReconcile / SampleReconcile as the Esep page), the totals line ("11 payments · 32 499,38 ₸ · 0.1073 TAZ", exact sums of the rows shown),
// then the list grouped by day (ledger-table.tsx). An empty period shows the §7.2 empty state with "Copy join link"
// and "Show all time"; a source filter that hides every row says so and offers "Show all".
// Motion: none on a filter change (a frequent action): the list swaps, and a skeleton (components/flow/skeletons.tsx
// LedgerSkeleton, through useDelayed: after 200 ms, for at least 400 ms) shows only when a load is slow. The active
// period chip carries the `ledger-month` view-transition name, the partner of the overview's month bar (§1.5).

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, ViewTransition, useEffect, useId, useMemo, useState, type ReactNode } from "react";
import { Copy, Inbox, ListFilter, Plus, X } from "lucide-react";
import { LoadError, LOAD_ERROR_AFTER } from "@/components/flow/load-error";
import { LedgerSkeleton } from "@/components/flow/skeletons";
import { useDelayed } from "@/components/primitives/delayed";
import { EmptyState } from "@/components/primitives/empty-state";
import { useCoinUnit } from "@/components/primitives/network";
import { StatefulButton } from "@/components/primitives/stateful-button";
import { PageHead } from "@/components/shell/dashboard-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ApiError } from "@/lib/api";
import type { PlanDTO } from "@/lib/dto";
import { formatZec } from "@/lib/format";
import { almatyParts } from "@/lib/flow/time";
import { plural, useT, type TFunction } from "@/lib/i18n";
import { common } from "@/lib/i18n/common";
import { dashLedger } from "@/lib/i18n/flow/dash-ledger";
import { cn } from "@/lib/utils";
import { EsepExportMenu, LiveReconcile, SampleReconcile } from "./esep-page";
import { LedgerExportMenu } from "./ledger-export";
import { almatyDay, ledgerKzt, ledgerSums, type LedgerRowView } from "./ledger-row";
import { LedgerTable } from "./ledger-table";
import { useAdminApi } from "./use-admin";

/** Kept here for older imports; it lives in ledger-export.tsx with the export menu. */
export { downloadText } from "./ledger-export";

// ---------- the filter, as the URL holds it

export type LedgerSource = "all" | "pass" | "deal_fee";
export interface LedgerFilter {
  /** YYYY-MM-DD, inclusive, Almaty. */
  from: string;
  to: string;
  source: LedgerSource;
  /**
   * One plan's payments only: the exact plan title (?plan=, as Esep's "top plan" insight links it). Exact, because one
   * title can start another ("Insider KZ" and "Insider KZ · forever"). Absent or null: every plan.
   */
  plan?: string | null;
  /**
   * Renewals only (?renewal=1, as Esep's renewals insight links it): pass rows with `renewal: true`, the payments that
   * extended a pass still active or in grace (packages/core/src/passes.ts applyReceipt). Absent or false: every payment.
   */
  renewal?: boolean;
}
export type LedgerPeriod = "this" | "last" | "custom";

/** "Show all time": the first day any Qaqpa ledger can hold (the product started in December 2026). */
export const LEDGER_ALL_FROM = "2025-01-01";

const DATE = /^\d{4}-\d{2}-\d{2}$/;

function isDate(v: string | null | undefined): v is string {
  if (!v || !DATE.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

/** The calendar month `offset` months from now's month in Almaty: { from: first day, to: last day }. */
export function monthRange(now: number, offset = 0): { from: string; to: string } {
  const { y, mo } = almatyParts(now);
  const first = new Date(Date.UTC(y, mo - 1 + offset, 1));
  const last = new Date(Date.UTC(y, mo + offset, 0));
  return { from: first.toISOString().slice(0, 10), to: last.toISOString().slice(0, 10) };
}

/**
 * ?from&to&source&plan&renewal → the filter; anything missing or malformed falls back to this month, all sources, every
 * plan, every payment.
 */
export function parseLedgerQuery(q: { get(name: string): string | null }, now: number): LedgerFilter {
  const month = monthRange(now);
  const from = q.get("from");
  const to = q.get("to");
  const source = q.get("source");
  const plan = q.get("plan")?.trim() ?? "";
  const renewal = q.get("renewal") === "1";
  return {
    from: isDate(from) ? from : month.from,
    to: isDate(to) ? to : month.to,
    // A plan and a renewal are pass payments only, so with ?source=deal_fee they would always be empty: they win.
    source: source === "pass" || (source === "deal_fee" && !plan && !renewal) ? source : "all",
    plan: plan && plan.length <= 120 ? plan : null,
    renewal,
  };
}

/** The filter narrows the rows (a source, a plan or renewals), so the screen filters on the client. */
export function ledgerFiltered(f: Pick<LedgerFilter, "source" | "plan" | "renewal">): boolean {
  return f.source !== "all" || !!f.plan || f.renewal === true;
}

/** The rows a filter shows: its source, then its plan (exact title), then renewals only. */
export function ledgerRowsShown<R extends Pick<LedgerRowView, "source" | "plan" | "renewal">>(
  rows: readonly R[],
  f: Pick<LedgerFilter, "source" | "plan" | "renewal">,
): R[] {
  return rows.filter(
    (r) =>
      (f.source === "all" || r.source === f.source) &&
      (!f.plan || (r.source === "pass" && r.plan === f.plan)) &&
      (!f.renewal || (r.source === "pass" && r.renewal === true)),
  );
}

/** Which period chip the range is: this month, last month, or anything else. */
export function ledgerPeriod(f: Pick<LedgerFilter, "from" | "to">, now: number): LedgerPeriod {
  const a = monthRange(now);
  if (f.from === a.from && f.to === a.to) return "this";
  const b = monthRange(now, -1);
  if (f.from === b.from && f.to === b.to) return "last";
  return "custom";
}

/** The month a range covers exactly ("2026-12-01".."2026-12-31" → { y: 2026, mo: 12 }), or null. */
function wholeMonth(f: Pick<LedgerFilter, "from" | "to">): { y: number; mo: number } | null {
  const [y, mo, d] = f.from.split("-").map(Number);
  if (d !== 1) return null;
  const last = new Date(Date.UTC(y, mo, 0)).toISOString().slice(0, 10);
  return f.to === last ? { y, mo } : null;
}

// ---------- pieces

/** A filter chip: 44 px on touch, 36 from md; the chosen one lifts onto glass. Frequent, so no motion beyond 180 ms colour. */
function Chip({ pressed, onClick, children }: { pressed: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className={cn(
        "inline-flex h-11 shrink-0 items-center rounded-full border px-4 text-ui font-medium whitespace-nowrap md:h-9 md:px-3.5",
        "transition-[color,background-color,border-color] duration-(--dur-ui) ease-q",
        "outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-(--focus)",
        pressed ? "border-stroke-strong bg-glass-strong text-ink shadow-(--glass-rim)" : "border-stroke text-ink-2 hover:border-stroke-strong hover:text-ink",
      )}
    >
      {children}
    </button>
  );
}

function Filters({
  filter,
  onFilter,
  now,
  customOpen,
  setCustomOpen,
}: {
  filter: LedgerFilter;
  onFilter: (f: LedgerFilter) => void;
  now: number;
  customOpen: boolean;
  setCustomOpen: (v: boolean) => void;
}) {
  const t = useT(dashLedger);
  const id = useId();
  const derived = ledgerPeriod(filter, now);
  const period: LedgerPeriod = customOpen ? "custom" : derived;
  const bad = filter.from > filter.to;

  const pick = (p: Exclude<LedgerPeriod, "custom">) => {
    setCustomOpen(false);
    onFilter({ ...filter, ...monthRange(now, p === "this" ? 0 : -1) });
  };
  // The chosen period chip is the partner of the overview's month bar (`ledger-month`, §1.5).
  const morph = (p: LedgerPeriod, chip: ReactNode) =>
    p === period ? (
      <ViewTransition name="ledger-month" share="morph" default="none">
        {chip}
      </ViewTransition>
    ) : (
      chip
    );

  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <div role="group" aria-label={t("filters.period")} className="flex flex-wrap items-center gap-2">
          {morph("this", <Chip pressed={period === "this"} onClick={() => pick("this")}>{t("filters.thisMonth")}</Chip>)}
          {morph("last", <Chip pressed={period === "last"} onClick={() => pick("last")}>{t("filters.lastMonth")}</Chip>)}
          {morph(
            "custom",
            <Chip pressed={period === "custom"} onClick={() => setCustomOpen(true)}>
              {t("filters.custom")}
            </Chip>,
          )}
        </div>
        <span aria-hidden className="mx-1 hidden h-6 w-px bg-stroke sm:block" />
        <div role="group" aria-label={t("filters.source")} className="flex flex-wrap items-center gap-2">
          {(
            [
              ["all", "filters.all"],
              ["pass", "filters.passes"],
              ["deal_fee", "filters.fees"],
            ] as const
          ).map(([s, key]) => (
            <Chip
              key={s}
              pressed={filter.source === s}
              onClick={() =>
                onFilter({ ...filter, source: s, plan: s === "deal_fee" ? null : filter.plan, renewal: s === "deal_fee" ? false : filter.renewal })
              }
            >
              {t(key)}
            </Chip>
          ))}
        </div>
        {filter.plan && (
          <FilterChip slot="ledger-plan-filter" label={t("filters.plan", { plan: filter.plan })} clear={t("filters.clearPlan", { plan: filter.plan })} onClear={() => onFilter({ ...filter, plan: null })} />
        )}
        {filter.renewal && (
          <FilterChip slot="ledger-renewal-filter" label={t("filters.renewals")} clear={t("filters.clearRenewals")} onClear={() => onFilter({ ...filter, renewal: false })} />
        )}
      </div>
      {period === "custom" && (
        <div className="grid gap-2">
          <div className="flex flex-wrap items-end gap-3">
            <label htmlFor={`${id}-from`} className="grid gap-1.5">
              <span className="text-label">{t("filters.from")}</span>
              <Input
                id={`${id}-from`}
                type="date"
                value={filter.from}
                max={filter.to}
                aria-invalid={bad || undefined}
                aria-describedby={bad ? `${id}-bad` : undefined}
                onChange={(e) => isDate(e.target.value) && onFilter({ ...filter, from: e.target.value })}
                className="w-[10.5rem] tabular-nums"
              />
            </label>
            <label htmlFor={`${id}-to`} className="grid gap-1.5">
              <span className="text-label">{t("filters.to")}</span>
              <Input
                id={`${id}-to`}
                type="date"
                value={filter.to}
                min={filter.from}
                aria-invalid={bad || undefined}
                aria-describedby={bad ? `${id}-bad` : undefined}
                onChange={(e) => isDate(e.target.value) && onFilter({ ...filter, to: e.target.value })}
                className="w-[10.5rem] tabular-nums"
              />
            </label>
          </div>
          {bad && (
            <p id={`${id}-bad`} role="alert" className="text-small text-ink">
              {t("filters.badRange")}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * A filter from a link (?plan= from Esep's "top plan" insight, ?renewal=1 from its renewals insight): a pressed chip
 * with its name and a 44 px remove button, so the reader sees why rows are missing and can bring them back.
 */
function FilterChip({ slot, label, clear, onClear }: { slot: string; label: string; clear: string; onClear: () => void }) {
  return (
    <span
      data-slot={slot}
      className="inline-flex h-11 max-w-full min-w-0 items-center rounded-full border border-stroke-strong bg-glass-strong pl-4 text-ui font-medium text-ink shadow-(--glass-rim) md:h-9 md:pl-3.5"
    >
      <span className="truncate">{label}</span>
      <button
        type="button"
        onClick={onClear}
        aria-label={clear}
        title={clear}
        className={cn(
          "ml-1 grid size-11 shrink-0 place-items-center rounded-full text-ink-2 md:size-9",
          "transition-colors duration-(--dur-ui) ease-q hover:text-ink",
          "outline-none focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-solid focus-visible:outline-(--focus)",
        )}
      >
        <X className="size-4" aria-hidden />
      </button>
    </span>
  );
}

/** "Copy join link": {origin}/join/{slug} of the first plan of the creator's own (not the guide's practice plan). */
function CopyJoinLink({ slug }: { slug: string }) {
  const t = useT(dashLedger);
  return (
    <StatefulButton
      variant="primary"
      icon={<Copy aria-hidden />}
      label={t("empty.copy")}
      doneLabel={t("empty.copied")}
      doneAnnouncement={t("empty.copiedSaid")}
      onAction={async () => {
        await navigator.clipboard.writeText(`${window.location.origin}/join/${slug}`);
      }}
    />
  );
}

function monthWord(t: TFunction<(typeof dashLedger)["en"]>, m: { y: number; mo: number }, now: number): string {
  const name = t("months").split(" ")[m.mo - 1] ?? "";
  return m.y === almatyParts(now).y ? name : `${name} ${m.y}`;
}

/** "маусым айында төлем жоқ" → "Маусым айында төлем жоқ" (a month leads the Kazakh sentence). */
const capital = (s: string) => s.charAt(0).toLocaleUpperCase() + s.slice(1);

// ---------- the pure screen

export interface LedgerScreenProps {
  filter: LedgerFilter;
  onFilter: (f: LedgerFilter) => void;
  /** The period's rows, every source, as the API sends them (oldest first); null before the first load. */
  rows: LedgerRowView[] | null;
  /** A load for `filter`'s period is running (the skeleton shows only if it takes over 200 ms). */
  loading?: boolean;
  /** The load failed LOAD_ERROR_AFTER times in a row: the inline error over the last good rows. */
  error?: unknown;
  onRetry?: () => void | Promise<void>;
  /** The clock: "This month", "Today" and "Yesterday" are counted from it. */
  now: number;
  /** For the empty state's "Copy join link"; null while unknown. */
  plans?: readonly Pick<PlanDTO, "slug" | "joinUrl">[] | null;
  /** The title row's actions (the export menu). */
  actions?: ReactNode;
  /** Open this payment's receipt on mount (its `at`): the ledger-sheet preview. */
  openAt?: string | null;
  /** The wallet check for the period (ReconcileBadge live, SampleReconcile in the sample), shown when it has rows. */
  wallet?: ReactNode;
}

export function LedgerScreen({ filter, onFilter, rows, loading = false, error = null, onRetry, now, plans = null, actions, openAt = null, wallet }: LedgerScreenProps) {
  const t = useT(dashLedger);
  const tc = useT(common);
  const unit = useCoinUnit();
  const [customOpen, setCustomOpen] = useState(() => ledgerPeriod(filter, now) === "custom");
  const skeleton = useDelayed(loading);

  const shown = useMemo(() => (rows && ledgerFiltered(filter) ? ledgerRowsShown(rows, filter) : rows), [rows, filter]);
  const sums = useMemo(() => (shown ? ledgerSums(shown) : null), [shown]);
  const own = plans?.find((p) => p.slug !== "practice") ?? null;

  const head = <PageHead title={tc("dashboard.nav.ledger")} sub={t("sub")} actions={actions} />;
  const filters = <Filters filter={filter} onFilter={onFilter} now={now} customOpen={customOpen} setCustomOpen={setCustomOpen} />;

  // The first load, or a slow one: the skeleton's totals line and card (the real chips stay usable above it).
  if (skeleton || (rows === null && !error)) {
    return (
      <>
        {head}
        {filters}
        {skeleton ? <LedgerSkeleton className="[&>div:first-child]:hidden" /> : <div aria-busy="true" className="min-h-[60dvh]" />}
      </>
    );
  }

  const whole = wholeMonth(filter);
  const showAllTime = () => {
    setCustomOpen(true);
    onFilter({ ...filter, from: LEDGER_ALL_FROM, to: almatyDay(now) });
  };

  let body: ReactNode = null;
  if (shown && sums) {
    if (rows && rows.length === 0) {
      body = (
        <EmptyState
          icon={Inbox}
          title={capital(whole ? t("empty.month", { month: monthWord(t, whole, now) }) : t("empty.period"))}
          body={t("empty.body")}
          action={
            plans === null ? null : own ? (
              <CopyJoinLink slug={own.slug} />
            ) : (
              <Button asChild>
                <Link href="/dashboard/plans?new=1">
                  <Plus aria-hidden /> {t("empty.newPlan")}
                </Link>
              </Button>
            )
          }
          secondary={
            filter.from !== LEDGER_ALL_FROM && (
              <Button variant="ghost" onClick={showAllTime}>
                {t("empty.allTime")}
              </Button>
            )
          }
        />
      );
    } else if (shown.length === 0) {
      const others = rows?.length ?? 0;
      body = (
        <EmptyState
          icon={ListFilter}
          title={t("empty.filtered")}
          body={plural(t.lang, others, {
            one: t("empty.filteredBody.one", { n: others }),
            few: t("empty.filteredBody.few", { n: others }),
            many: t("empty.filteredBody.many", { n: others }),
            other: t("empty.filteredBody.other", { n: others }),
          })}
          action={
            <Button variant="secondary" onClick={() => onFilter({ ...filter, source: "all", plan: null, renewal: false })}>
              {t("empty.showAll")}
            </Button>
          }
        />
      );
    } else {
      const count = plural(t.lang, sums.count, {
        one: t("payments.one", { n: sums.count }),
        few: t("payments.few", { n: sums.count }),
        many: t("payments.many", { n: sums.count }),
        other: t("payments.other", { n: sums.count }),
      });
      body = (
        <>
          <p data-slot="ledger-totals" className="text-body text-ink tabular-nums">
            {t("totals", { count, kzt: ledgerKzt(sums.kzt, t.lang), zec: formatZec(sums.zec, { unit }) })}
          </p>
          <LedgerTable rows={shown} now={now} openAt={openAt} />
        </>
      );
    }
  }

  return (
    <>
      {head}
      {filters}
      {wallet && rows && rows.length > 0 && (
        <div data-slot="ledger-wallet" className="min-w-0 rounded-control border border-stroke px-4 py-2.5">
          {wallet}
        </div>
      )}
      <LoadError error={error} retry={onRetry ?? (() => {})}>
        {body && <div className="grid min-w-0 gap-4">{body}</div>}
      </LoadError>
    </>
  );
}

// ---------- the data shell

type Loaded = { key: string; rows: LedgerRowView[] };
type Failed = { key: string; error: unknown; count: number };

function LedgerLive() {
  const params = useSearchParams();
  // One clock per visit: "This month" and "Today" don't need to tick while the tab is open.
  const [now] = useState(() => Date.now());
  const filter = useMemo(() => parseLedgerQuery(params, now), [params, now]);
  const admin = useAdminApi();
  const valid = filter.from <= filter.to;
  const key = `${admin.sample ? "sample" : "live"}|${filter.from}|${filter.to}`;

  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [failed, setFailed] = useState<Failed | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [plans, setPlans] = useState<PlanDTO[] | null>(null);

  useEffect(() => {
    if (!valid) return;
    let alive = true;
    admin.get.ledger(filter.from, filter.to).then(
      (rows) => {
        if (!alive) return;
        setLoaded({ key, rows });
        setFailed(null);
      },
      (error: unknown) => {
        if (!alive) return;
        setFailed((f) => ({ key, error, count: f?.key === key ? f.count + 1 : 1 }));
      },
    );
    return () => {
      alive = false;
    };
  }, [admin, filter.from, filter.to, key, valid, attempt]);

  // A failed load tries again by itself every 3 s, three times; then the inline error offers "Try again".
  const failedHere = failed?.key === key ? failed : null;
  useEffect(() => {
    if (!failedHere || failedHere.count >= LOAD_ERROR_AFTER) return;
    if (failedHere.error instanceof ApiError && failedHere.error.code === "unauthorized") return;
    const id = setTimeout(() => setAttempt((a) => a + 1), 3000);
    return () => clearTimeout(id);
  }, [failedHere]);

  // The empty state's "Copy join link" needs the creator's plans; load them only when the period is empty.
  const empty = loaded?.key === key && loaded.rows.length === 0;
  useEffect(() => {
    if (!empty || plans !== null) return;
    let alive = true;
    admin.get.plans().then(
      (p) => alive && setPlans(p),
      () => alive && setPlans([]),
    );
    return () => {
      alive = false;
    };
  }, [empty, plans, admin]);

  const showError = failedHere && failedHere.count >= LOAD_ERROR_AFTER ? failedHere.error : null;
  const loading = valid && loaded?.key !== key && !showError;

  const setFilter = (f: LedgerFilter) => {
    const url = new URL(window.location.href);
    url.searchParams.set("from", f.from);
    url.searchParams.set("to", f.to);
    if (f.source === "all") url.searchParams.delete("source");
    else url.searchParams.set("source", f.source);
    if (f.plan) url.searchParams.set("plan", f.plan);
    else url.searchParams.delete("plan");
    if (f.renewal) url.searchParams.set("renewal", "1");
    else url.searchParams.delete("renewal");
    window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
  };

  return (
    <LedgerScreen
      filter={filter}
      onFilter={setFilter}
      rows={loaded?.rows ?? null}
      loading={loading}
      error={showError}
      onRetry={() => {
        setFailed(null);
        setAttempt((a) => a + 1);
      }}
      now={now}
      plans={plans}
      // The wallet check for the period: the server's (GET /api/admin/reconcile), or the sample's with the live record.
      wallet={
        admin.sample ? (
          <SampleReconcile key={`${filter.from}:${filter.to}`} from={filter.from} to={filter.to} />
        ) : (
          <LiveReconcile key={`${filter.from}:${filter.to}`} from={filter.from} to={filter.to} />
        )
      }
      // In the sample both CSVs come from the fixtures (the auditor one explains instead: the sample has no txids), so
      // the export never reaches /api/admin, even when this tab also holds a real token.
      actions={
        admin.sample ? (
          <EsepExportMenu from={filter.from} to={filter.to} csv={admin.get.csv} />
        ) : (
          <LedgerExportMenu from={filter.from} to={filter.to} />
        )
      }
    />
  );
}

/** Before the URL is read (the server render): the title row and the skeleton. */
function LedgerFallback() {
  const t = useT(dashLedger);
  const tc = useT(common);
  return (
    <>
      <PageHead title={tc("dashboard.nav.ledger")} sub={t("sub")} />
      <LedgerSkeleton delay />
    </>
  );
}

export function LedgerPage() {
  return (
    <Suspense fallback={<LedgerFallback />}>
      <LedgerLive />
    </Suspense>
  );
}

/**
 * The ledger from fixture rows, for previews (/styleguide/flow/dash/ledger, -sheet, -empty): the filters work on the
 * given rows in the page (no request), the period starts at `range`, and `openAt` opens that payment's receipt.
 */
export function LedgerPreview({
  rows,
  range,
  now,
  plans = null,
  openAt = null,
}: {
  rows: LedgerRowView[];
  range: { from: string; to: string };
  now: number;
  plans?: readonly Pick<PlanDTO, "slug" | "joinUrl">[] | null;
  openAt?: string | null;
}) {
  const [filter, setFilter] = useState<LedgerFilter>({ ...range, source: "all", plan: null, renewal: false });
  const inRange = useMemo(
    () =>
      rows.filter((r) => {
        const d = almatyDay(r.at);
        return d >= filter.from && d <= filter.to;
      }),
    [rows, filter.from, filter.to],
  );
  return (
    <LedgerScreen
      filter={filter}
      onFilter={setFilter}
      rows={inRange}
      now={now}
      plans={plans}
      openAt={openAt}
      actions={<LedgerExportMenu from={filter.from} to={filter.to} />}
    />
  );
}

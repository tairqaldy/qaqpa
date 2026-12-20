"use client";

// The overview tab (flow spec §6.2, D9, D10, R22, R31; job B2). Two halves:
//   Overview        the data shell: six monthly summaries (the current month and the five before, in parallel),
//                   health, plans and the ledger of those six months, through useAdmin's `get` (sample mode answers
//                   from lib/fixtures/dash.ts and never calls /api/admin/*). Overpay credits load on their own, so an
//                   Overpay outage leaves the rest alone. The skeleton (OverviewSkeleton) shows only if a load takes
//                   over 200 ms; after LOAD_ERROR_AFTER failures in a row the inline load error takes its place.
//   OverviewScreen  the pure screen (props in, UI out): previews render it from fixtures (OverviewPreview).
// The ledger covers the six months (not only this one), so every bar's "9 payments" counts the same rows the ledger
// shows for that month, and Latest payments still has rows on the 1st of a month.
// Layout (12 columns, gap 24 from 1024 px; one column below 768 with the tiles 2 × 2; the skeleton's grid):
//   row 1  IncomeHero (8) · SetupChecklist (4), which shows the wave-2 HealthCard instead once setup was complete
//          when the page opened
//   row 2  four tiles (3 each): Active members, New this month, Renewals, Kepil fees (₸ and the coin amount)
//   row 3  Latest payments (8), with the HealthCard under it while the checklist holds row 1 · the AI column (4):
//          "AI spend {pct}% of this month's income" and the wave-2 CreditsTile (Overpay credits)
// No WebGL anywhere (D10). The one gold text is the hero amount (D3). Motion: the hero's moment on the first view
// in the session (useOverviewMoment), and the tiles rise 40 ms apart with it; later visits are still.

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { motion } from "motion/react";
import { RotateCcw } from "lucide-react";
import { LoadError, LOAD_ERROR_AFTER } from "@/components/flow/load-error";
import { OverviewSkeleton } from "@/components/flow/skeletons";
import { useDelayed } from "@/components/primitives/delayed";
import { useCoinUnit } from "@/components/primitives/network";
import { PageHead } from "@/components/shell/dashboard-shell";
import { Button } from "@/components/ui/button";
import type { HealthDTO, PlanDTO, SummaryDTO } from "@/lib/dto";
import { formatKzt, formatZec, groupDigits } from "@/lib/format";
import { almatyParts } from "@/lib/flow/time";
import { useT } from "@/lib/i18n";
import { common } from "@/lib/i18n/common";
import { dashOverview } from "@/lib/i18n/flow/dash-overview";
import { CreditsTile, type CreditsView } from "./credits-tile";
import { HealthCard } from "./health-card";
import { IncomeHero, useOverviewMoment, type IncomeMonth } from "./income-hero";
import { LatestPayments } from "./latest-payments";
import { almatyDay, type LedgerRowView } from "./ledger-row";
import { SetupChecklist, setupComplete, useEsepDrafted } from "./setup-checklist";
import { useAdmin, useSampleMode, type AdminApi } from "./use-admin";

const EASE = [0.2, 0.8, 0.2, 1] as const;

// ---------- months

const pad2 = (n: number) => String(n).padStart(2, "0");

/** The current month in Almaty and the five before it, oldest first: ["2026-07", …, "2026-12"]. */
export function lastSixMonths(now: number): string[] {
  const { y, mo } = almatyParts(now);
  return [5, 4, 3, 2, 1, 0].map((back) => {
    const d = new Date(Date.UTC(y, mo - 1 - back, 1));
    return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}`;
  });
}

/** "2026-11" → "2026-11-30" */
function lastDayOf(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return `${month}-${pad2(new Date(Date.UTC(y, m, 0)).getUTCDate())}`;
}

/** "2000.00" → 200000. Exact (no floats). */
function tiynOf(kzt: string): number {
  const m = /^(\d+)(?:\.(\d{1,2}))?$/.exec(kzt.trim());
  return m ? Number(m[1]) * 100 + Number((m[2] ?? "").padEnd(2, "0")) : 0;
}

/** The hero's months: income = passes and other income + Kepil fees, counted with the ledger's rows. */
export function incomeMonths(summaries: readonly SummaryDTO[], ledger: readonly LedgerRowView[]): IncomeMonth[] {
  const counts = new Map<string, number>();
  for (const r of ledger) {
    const m = almatyDay(r.at).slice(0, 7);
    counts.set(m, (counts.get(m) ?? 0) + 1);
  }
  return summaries.map((s) => ({
    month: s.month,
    tiyn: tiynOf(s.revenue.kzt) + tiynOf(s.dealFees.kzt),
    zat: Number(s.revenue.zat) + Number(s.dealFees.zat),
    payments: counts.get(s.month) ?? 0,
  }));
}

/** No payment ever: six empty months, nobody holding a pass, no ledger rows. */
export function isEmptyOverview(summaries: readonly SummaryDTO[], ledger: readonly LedgerRowView[]): boolean {
  return (
    ledger.length === 0 &&
    summaries.every((s) => s.activeMembers === 0 && Number(s.revenue.zat) === 0 && Number(s.dealFees.zat) === 0)
  );
}

// ---------- the pure screen

export interface OverviewData {
  /** Six monthly summaries, oldest first; the last one is the current month. */
  summaries: SummaryDTO[];
  health: HealthDTO;
  plans: PlanDTO[];
  /** The ledger of those six months (any order). */
  ledger: LedgerRowView[];
}

/** Overpay credits, loaded apart from the rest. */
export type CreditsSlotState =
  | { status: "loading" }
  | { status: "ready"; credits: CreditsView }
  | { status: "failed"; retry: () => void | Promise<void> };

export interface OverviewScreenProps {
  data: OverviewData;
  credits: CreditsSlotState;
  /** The clock for Latest payments ("Today", "Yesterday"); previews pass a frozen one. */
  now?: number;
  /** Sample mode: the hero's label says so. */
  sample?: boolean;
  /** Overrides localStorage["qaqpa:esep:drafted"] (previews). */
  esepDrafted?: boolean;
}

export function OverviewScreen({ data, credits, now, sample = false, esepDrafted }: OverviewScreenProps) {
  const { summaries, health, plans, ledger } = data;
  const months = useMemo(() => incomeMonths(summaries, ledger), [summaries, ledger]);
  const empty = useMemo(() => isEmptyOverview(summaries, ledger), [summaries, ledger]);
  const current = summaries[summaries.length - 1];
  const play = useOverviewMoment(months[months.length - 1].tiyn > 0 && !empty);

  // The checklist shows the health card in its slot when setup was complete as the page opened (its own rule);
  // otherwise the health card sits under Latest payments, so it is on the page in every state.
  const stored = useEsepDrafted();
  const [healthInSlot] = useState(() =>
    setupComplete({ health, plans, ledger, summaries, esepDrafted: esepDrafted ?? stored }),
  );

  // The wrapper is a grid so the card stretches to the row's height in the checklist slot.
  const healthCard = (slot: boolean) => (
    <div data-slot="health" className={slot ? "col-span-2 grid min-w-0 lg:col-span-4" : "grid min-w-0"}>
      <HealthCard health={health} />
    </div>
  );

  return (
    <>
      <OverviewHead />
      <div data-slot="overview" className="grid min-w-0 grid-cols-2 gap-4 md:gap-6 lg:grid-cols-12">
        <IncomeHero months={months} empty={empty} sample={sample} play={play} className="col-span-2 lg:col-span-8" />
        <SetupChecklist
          health={health}
          plans={plans}
          ledger={ledger}
          summaries={summaries}
          esepDrafted={esepDrafted}
          whenComplete={healthCard(true)}
          // 16 px sides in the 331 px column keep "The bot can manage your channel" on one line, so the
          // row stays at the skeleton's 300 px (§7.1 overlay check) instead of growing to 318.
          className="col-span-2 lg:col-span-4 lg:px-4"
        />
        <Tiles summary={current} play={play} />
        <div className="col-span-2 grid min-w-0 content-start gap-4 md:gap-6 lg:col-span-8">
          <LatestPayments rows={ledger} now={now} />
          {!healthInSlot && healthCard(false)}
        </div>
        <div className="col-span-2 grid min-w-0 content-start gap-4 md:gap-6 lg:col-span-4">
          <AiSpend summary={current} />
          <CreditsSlot state={credits} />
        </div>
      </div>
    </>
  );
}

function OverviewHead() {
  const t = useT(dashOverview);
  const tc = useT(common);
  return <PageHead title={tc("dashboard.nav.overview")} sub={t("sub")} />;
}

// ---------- row 2: the tiles

function Tiles({ summary: s, play }: { summary: SummaryDTO; play: boolean }) {
  const t = useT(dashOverview);
  const unit = useCoinUnit();
  const count = (n: number) => groupDigits(String(n));
  const tiles: { key: string; label: string; value: ReactNode }[] = [
    { key: "active", label: t("tiles.active"), value: count(s.activeMembers) },
    { key: "new", label: t("tiles.newMembers"), value: count(s.newMembers) },
    { key: "renewals", label: t("tiles.renewals"), value: count(s.renewals) },
    {
      key: "fees",
      label: t("tiles.fees"),
      value: (
        <>
          <span>{formatKzt(s.dealFees.kzt)}</span>
          <span className="text-small font-normal tracking-normal text-ink-2">{formatZec(s.dealFees.zec, { unit })}</span>
        </>
      ),
    },
  ];
  return (
    <>
      {tiles.map((tile, i) => (
        <motion.section
          key={`${tile.key}-${play ? "rise" : "still"}`}
          data-slot="tile"
          initial={play ? { opacity: 0, y: 8 } : false}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.32, ease: EASE, delay: play ? 0.12 + i * 0.04 : 0 }}
          aria-label={tile.label}
          // 16 px sides below 640 px with a 96 px floor: a third line (a wrapped KK label, or the coin amount under
          // the Kepil fees at 390 px) makes a tile 104 px, inside the skeleton's 96 ± 8 (§7.1 overlay check).
          className="surface col-span-1 grid min-h-24 min-w-0 content-start p-4 sm:p-5 lg:col-span-3"
        >
          <h3 className="text-small text-ink-2">{tile.label}</h3>
          <p className="flex flex-wrap items-baseline gap-x-2 text-h1 tabular-nums">{tile.value}</p>
        </motion.section>
      ))}
    </>
  );
}

// ---------- row 3, right: AI spend and Overpay credits

/** "0.4" (one decimal at most, in the reader's notation); null when the share rounds to 0 but AI was used. */
function aiShare(s: SummaryDTO, locale: string): string | null {
  if (s.aiSpendCents > 0 && s.aiShareOfRevenuePct < 0.1) return null;
  return s.aiShareOfRevenuePct.toLocaleString(locale, { maximumFractionDigits: 1 });
}

/** "$0.02"; sub-cent amounts keep two significant decimals ("$0.0064"), as the credits tile does. */
function usd(cents: number): string {
  const d = cents / 100;
  return `$${d >= 0.1 || d === 0 ? d.toFixed(2) : d.toFixed(4)}`;
}

/**
 * This month's AI spend (Overpay credits) as a share of this month's income. No spend says so instead of "0%", and
 * spend in a month with no income yet shows the dollars, since a share of nothing would be a false number.
 */
function AiSpend({ summary: s }: { summary: SummaryDTO }) {
  const t = useT(dashOverview);
  const locale = t.lang === "ru" ? "ru-RU" : t.lang === "kk" ? "kk-KZ" : "en-GB";
  const share = aiShare(s, locale);
  const income = Number(s.revenue.zat) + Number(s.dealFees.zat) > 0;
  return (
    <section data-slot="ai-spend" aria-label={t("ai.label")} className="surface grid min-w-0 content-start gap-1 p-5">
      <h3 className="text-small text-ink-2">{t("ai.label")}</h3>
      {s.aiSpendCents <= 0 ? (
        <p className="text-h3">{t("ai.none")}</p>
      ) : income ? (
        <>
          <p className="flex flex-wrap items-baseline gap-x-2">
            <span className="text-h1 tabular-nums">{share === null ? t("ai.under") : t("ai.value", { pct: share })}</span>
            <span className="text-small text-ink-2">{t("ai.of")}</span>
          </p>
          <p className="text-small text-ink-2 tabular-nums">{t("ai.credits", { usd: usd(s.aiSpendCents) })}</p>
        </>
      ) : (
        <>
          <p className="text-h1 tabular-nums">{usd(s.aiSpendCents)}</p>
          <p className="text-small text-ink-2">{t("ai.noIncome")}</p>
        </>
      )}
    </section>
  );
}

function CreditsSlot({ state }: { state: CreditsSlotState }) {
  const t = useT(dashOverview);
  if (state.status === "ready") return <CreditsTile credits={state.credits} />;
  if (state.status === "loading") {
    return (
      <div role="status" aria-busy="true" className="surface grid min-h-40 place-items-center p-5">
        <span className="text-small text-ink-2">{t("ai.loading")}</span>
      </div>
    );
  }
  return (
    <div className="surface flex flex-wrap items-center justify-between gap-3 p-4 sm:p-5">
      <p className="text-small text-ink-2">{t("ai.failed")}</p>
      <Button variant="secondary" size="sm" onClick={() => void state.retry()} className="max-sm:h-11 max-sm:px-4">
        <RotateCcw aria-hidden />
        {t("ai.retry")}
      </Button>
    </div>
  );
}

// ---------- the data shell

type Loaded = [SummaryDTO[], HealthDTO, PlanDTO[], LedgerRowView[]];

export function Overview() {
  const sample = useSampleMode();
  const [now] = useState(() => Date.now());
  const load = useCallback(
    ({ get }: AdminApi): Promise<Loaded> => {
      const months = lastSixMonths(now);
      return Promise.all([
        Promise.all(months.map((m) => get.summary(m))),
        get.health(),
        get.plans(),
        get.ledger(`${months[0]}-01`, lastDayOf(months[months.length - 1])),
      ]);
    },
    [now],
  );
  const { data, error, refresh } = useAdmin<Loaded>(load);
  const credits = useAdmin(useCallback(({ get }: AdminApi) => get.credits(), []));

  // Failed loads in a row (a new ApiError each time); the inline error waits for LOAD_ERROR_AFTER of them.
  const [failures, setFailures] = useState(0);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- counts the loader's failures as they arrive
    setFailures((n) => (error ? n + 1 : 0));
  }, [error]);
  const failed = !data && error && failures >= LOAD_ERROR_AFTER ? error : null;
  const skeleton = useDelayed(!data && !failed);

  if (failed) {
    return (
      <>
        <OverviewHead />
        <LoadError error={failed} retry={refresh} />
      </>
    );
  }
  if (!data || skeleton) {
    return (
      <>
        <OverviewHead />
        {skeleton ? <OverviewSkeleton /> : <div aria-busy="true" className="min-h-[60dvh]" />}
      </>
    );
  }

  const [summaries, health, plans, ledger] = data;
  const creditsState: CreditsSlotState = credits.data
    ? { status: "ready", credits: credits.data }
    : credits.error
      ? { status: "failed", retry: credits.refresh }
      : { status: "loading" };

  return (
    <OverviewScreen data={{ summaries, health, plans, ledger }} credits={creditsState} now={now} sample={sample} />
  );
}

/**
 * The overview from fixture data, for previews (/styleguide/flow/dash/overview, -empty, -complete):
 *   <OverviewPreview summaries={f.summaries} health={f.health} plans={f.plans} ledger={f.monthLedger}
 *     credits={f.credits} now={Date.parse(f.now)} esepDrafted={f.esepDrafted} sample />
 */
export function OverviewPreview({
  credits,
  now,
  sample = false,
  esepDrafted,
  ...data
}: OverviewData & { credits: CreditsView; now?: number; sample?: boolean; esepDrafted?: boolean }) {
  return <OverviewScreen data={data} credits={{ status: "ready", credits }} now={now} sample={sample} esepDrafted={esepDrafted} />;
}

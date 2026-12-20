"use client";

// /styleguide/flow/dash/<fixture> (flow spec §6.9, §1.6, D9, D10; job B7): the creator dashboard's pure screens inside
// the real DashboardShell, fed by lib/fixtures/dash.ts. No network: nothing here reaches /api/admin/*.
//   signin, signin-refused        the sign-in card (the refused one with the 401 line under the field); Sign in and
//                                 "Look around with sample data" send nothing
//   overview, -empty, -complete   OverviewScreen with six months of summaries and their ledger, as the data shell loads
//                                 it (each bar counts its own month's payments); -complete has Esep drafted, so the
//                                 health card holds the checklist's slot
//   plans, plan-tray, -errors     PlansScreen; "Create plan" answers locally after 400 ms (PlansPreview); -errors opens
//                                 the tray with the server's slug and price answers under their fields
//   ledger, -sheet, -empty        LedgerScreen over the sample ledger: the fixture's rows for its period, and the same
//                                 ledger the sample mode reads for any other period the filters pick; Export builds its
//                                 CSV from those rows; -sheet opens the stale-rate payment's receipt
//   deals-needs-you, -resolve-tray  DealsScreen; decisions follow the server's rules locally (DealsPreview); the tray
//                                 fixture opens the release tray of the dispute
// The tabs render in the browser only, as they do live (the dashboard loads its data after mount, so its screens never
// come from the server): a server render of the fixtures would format dates with the server's ICU data, which can differ
// from the browser's (the KK date in the Overpay credits tile does) and break hydration.
// Query (read by PreviewFrame, lib/flow/preview.ts): ?now=<ISO> moves the frozen clock (default: the fixture's `now`),
// ?rm=1 reduced motion, ?lang=ru|kk the language.

import { Suspense, use, useMemo, useState, useSyncExternalStore } from "react";
import { notFound } from "next/navigation";
import { DealsPreview } from "@/components/dashboard/deals-page";
import { EsepExportMenu } from "@/components/dashboard/esep-page";
import { LedgerScreen, type LedgerFilter } from "@/components/dashboard/ledger-page";
import { OverviewPreview } from "@/components/dashboard/overview";
import { planMonthStats, PlansPreview } from "@/components/dashboard/plans-page";
import type { CsvFormat } from "@/components/dashboard/use-admin";
import { PreviewFrame, useNow } from "@/components/preview/preview-frame";
import { DashboardShell } from "@/components/shell/dashboard-shell";
import {
  almatyDate,
  DASH_FIXTURES,
  DASH_LEDGER_ALL,
  isDashFixtureName,
  ledgerBetween,
  type DashFixture,
  type DashFixtureName,
  type DashLedgerRow,
} from "@/lib/fixtures/dash";

type SearchParams = Record<string, string | string[] | undefined>;
type Props = { params: Promise<{ fixture: string }>; searchParams: Promise<SearchParams> };

export default function DashFixturePage({ params, searchParams }: Props) {
  return (
    <Suspense fallback={null}>
      <Preview params={params} searchParams={searchParams} />
    </Suspense>
  );
}

function Preview({ params, searchParams }: Props) {
  const { fixture } = use(params);
  const query = use(searchParams);
  if (!isDashFixtureName(fixture)) notFound();
  const f = DASH_FIXTURES[fixture];

  if (fixture === "signin" || fixture === "signin-refused") {
    // Signed out, the frame draws only its sign-in card (no children), so the preview frame goes around it and its
    // label follows the shell: below 1024 px it gets the page's side gutter.
    return (
      <PreviewFrame area="dash" fixture={fixture} query={query} now={f.now}>
        <style>{LABEL_AFTER_SHELL}</style>
        <DashboardShell preview={{ gate: "signin", error: f.signInError }}>{null}</DashboardShell>
      </PreviewFrame>
    );
  }
  return (
    <DashboardShell preview={{ gate: "app" }}>
      <PreviewFrame area="dash" fixture={fixture} query={query} now={f.now}>
        <style>{LABEL_IN_MAIN}</style>
        <FixtureScreen name={fixture} f={f} />
      </PreviewFrame>
    </DashboardShell>
  );
}

// The preview label (PreviewFrame) is fixed bottom-left from 1024 px, where public pages leave the gutter empty. Here the
// sidebar keeps its language and theme switches there, so from 1024 px the label stays in the page flow, after the
// screen, as it does on phones. Unlayered rules, so they win over the label's Tailwind utilities.
const LABEL_IN_MAIN = "@media (min-width:1024px){[data-preview]{position:static;margin-top:2.5rem}}";
const LABEL_AFTER_SHELL = "@media (max-width:1023.98px){[data-preview]{margin:0 1rem 1rem}}";

const noSubscribe = () => () => {};

function FixtureScreen({ name, f }: { name: DashFixtureName; f: DashFixture }) {
  const now = useNow();
  const inBrowser = useSyncExternalStore(noSubscribe, () => true, () => false);
  // The live tabs' placeholder while their data loads (deals-page.tsx, overview.tsx).
  if (!inBrowser) return <div aria-busy="true" className="min-h-[60dvh]" />;
  switch (name) {
    case "overview":
    case "overview-empty":
    case "overview-complete":
      return (
        <OverviewPreview
          summaries={f.summaries}
          health={f.health}
          plans={f.plans}
          // The data shell loads the six months' ledger, not only this month's: the bars count their payments from it.
          ledger={f.monthLedger.length === 0 ? [] : DASH_LEDGER_ALL}
          credits={f.credits}
          now={now}
          esepDrafted={f.esepDrafted}
        />
      );
    case "plans":
    case "plan-tray":
    case "plan-tray-errors":
      return (
        <PlansPreview
          plans={f.plans}
          open={f.open?.kind === "plan-tray"}
          draft={f.planDraft}
          errors={f.planErrors}
          monthStats={{ ...f.range, byPlan: planMonthStats(f.monthLedger) }}
        />
      );
    case "ledger":
    case "ledger-sheet":
    case "ledger-empty":
      return <FixtureLedger f={f} now={now} />;
    case "deals-needs-you":
    case "deals-resolve-tray":
      return (
        // As the live tab lays it out (deals-page.tsx DealsPage).
        <div className="grid min-w-0 gap-6">
          <DealsPreview
            deals={f.deals}
            health={f.health}
            now={now}
            openTray={f.open?.kind === "resolve" ? { dealId: f.open.dealId, action: f.open.action } : null}
          />
        </div>
      );
    default:
      return null;
  }
}

// ---------- the ledger over the sample ledger

/** The period's rows: the fixture's own for its period, else the sample ledger (as sample mode answers). */
function rowsFor(f: DashFixture, from: string, to: string): DashLedgerRow[] {
  return from === f.range.from && to === f.range.to ? f.ledger : ledgerBetween(from, to);
}

function cell(v: string | number | boolean | null): string {
  const s = v === null ? "" : typeof v === "boolean" ? (v ? "1" : "0") : String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** The export menu's CSV, in the server's columns (the sample ledger holds no txids, so the auditor CSV is its header). */
function csvFor(f: DashFixture) {
  return async (from: string, to: string, format: CsvFormat = "ledger"): Promise<string> => {
    if (format === "auditor") return "date,txid,block_height,pool,zec\r\n";
    const head = "date,source,plan,pass_number,deal_id,zec,zec_usd,usd_kzt,rate_date,rate_stale,kzt,confirmations,simulated,pool";
    const rows = rowsFor(f, from, to).map((r) =>
      [almatyDate(r.at), r.source, r.plan, r.passNumber, r.dealId, r.zec, r.rate.zecUsd, r.rate.usdKzt, r.rate.date, r.rate.stale, r.kzt, r.confirmations, r.simulated, r.pool]
        .map(cell)
        .join(","),
    );
    return [head, ...rows].join("\r\n") + "\r\n";
  };
}

function FixtureLedger({ f, now }: { f: DashFixture; now: number }) {
  const [filter, setFilter] = useState<LedgerFilter>({ ...f.range, source: "all" });
  const rows = useMemo(() => (filter.from <= filter.to ? rowsFor(f, filter.from, filter.to) : []), [f, filter.from, filter.to]);
  const csv = useMemo(() => csvFor(f), [f]);
  return (
    <LedgerScreen
      filter={filter}
      onFilter={setFilter}
      rows={rows}
      now={now}
      plans={f.plans}
      openAt={f.open?.kind === "receipt" ? f.open.at : null}
      actions={<EsepExportMenu from={filter.from} to={filter.to} csv={csv} />}
    />
  );
}

"use client";

// /styleguide/flow/esep/<fixture> (flow spec §6.9, §6.8, §1.6, D9; job E3): the Esep page's screen
// (components/dashboard/esep-page.tsx EsepWorkbench) inside the real dashboard frame, and the print page, fed by
// lib/fixtures/esep.ts. No network: a change of month, regime or language recomputes the payload from the sample
// ledger, "Draft with Esep" answers with the sample draft after 1.6 s (as sample mode does), the wallet check is the
// fixture's answer and the export menu builds its CSV from the sample ledger.
//   esep-ready             the controls and "What Esep sees" for November, before a draft
//   esep-steps             the step loader frozen at step 3 (two steps checked, the third spinning)
//   esep-report            the AI draft for November (tenge amounts checked against the ledger)
//   esep-report-fallback   the server's template, after the AI couldn't be reached
//   esep-no-income         June: no income, so the Draft button is off
//   print                  the November draft on paper (A4, black on white), without window.print()
// Query (PreviewFrame, lib/flow/preview.ts): ?now=<ISO> moves the clock, ?rm=1 reduced motion, ?lang=ru|kk the UI
// language, which is also the report's language here (the fixture is built in it).

import { Suspense, use, useMemo } from "react";
import { notFound } from "next/navigation";
import { EsepExportMenu, EsepWorkbench, ReconcileView, type EsepSource } from "@/components/dashboard/esep-page";
import { EsepPrint } from "@/components/dashboard/esep-print";
import type { CsvFormat } from "@/components/dashboard/use-admin";
import { PreviewFrame } from "@/components/preview/preview-frame";
import { DashboardShell } from "@/components/shell/dashboard-shell";
import { almatyDate, ledgerBetween, reconcileFor } from "@/lib/fixtures/dash";
import { esepFixture, esepPayloadFor, esepRunFor, isEsepFixtureName, type EsepFixture } from "@/lib/fixtures/esep";
import { useLang } from "@/lib/i18n";
import type { EsepLang } from "@/lib/view-types";

type SearchParams = Record<string, string | string[] | undefined>;
type Props = { params: Promise<{ fixture: string }>; searchParams: Promise<SearchParams> };

/** As sample mode's POST (use-admin.ts SAMPLE_REPORT_MS): long enough to read the four steps. */
const DRAFT_MS = 1600;
const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** The fixtures' data, with no network. */
const FIXTURE_SOURCE: EsepSource = {
  payload: async (p) => esepPayloadFor(p),
  report: async (p) => {
    await wait(DRAFT_MS);
    return esepRunFor(p);
  },
};

function cell(v: string | number | boolean | null): string {
  const s = v === null ? "" : typeof v === "boolean" ? (v ? "1" : "0") : String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** The export menu's CSV from the sample ledger (the server's columns; the auditor CSV has no txids to give). */
async function fixtureCsv(from: string, to: string, format: CsvFormat = "ledger"): Promise<string> {
  if (format === "auditor") return "date,txid,block_height,pool,zec\r\n";
  const head = "date,source,plan,pass_number,deal_id,zec,zec_usd,usd_kzt,rate_date,rate_stale,kzt,confirmations,simulated,pool";
  const rows = ledgerBetween(from, to).map((r) =>
    [almatyDate(r.at), r.source, r.plan, r.passNumber, r.dealId, r.zec, r.rate.zecUsd, r.rate.usdKzt, r.rate.date, r.rate.stale, r.kzt, r.confirmations, r.simulated, r.pool]
      .map(cell)
      .join(","),
  );
  return [head, ...rows].join("\r\n") + "\r\n";
}

export default function EsepFixturePage({ params, searchParams }: Props) {
  return (
    <Suspense fallback={null}>
      <Preview params={params} searchParams={searchParams} />
    </Suspense>
  );
}

function Preview({ params, searchParams }: Props) {
  const { fixture } = use(params);
  const query = use(searchParams);
  const { lang } = useLang();
  if (!isEsepFixtureName(fixture)) notFound();
  return <FixturePreview name={fixture} lang={lang as EsepLang} query={query} />;
}

function FixturePreview({ name, lang, query }: { name: Parameters<typeof esepFixture>[0]; lang: EsepLang; query: SearchParams }) {
  const f = useMemo(() => esepFixture(name, lang), [name, lang]);
  if (name === "print") {
    // The paper has no frame of its own (§6.8: no shell, no banners).
    return (
      <PreviewFrame area="esep" fixture={name} query={query} now={f.now}>
        {/* fixture data, so the paper carries the "Sample data" line a printed sample from the dashboard has */}
        <EsepPrint data={f.run ? { payload: f.payload, run: f.run, sample: true } : null} autoPrint={false} />
      </PreviewFrame>
    );
  }
  return (
    <DashboardShell preview={{ gate: "app" }}>
      <PreviewFrame area="esep" fixture={name} query={query} now={f.now}>
        {/* a new language rebuilds the fixture, so the screen starts again in it */}
        <FixtureScreen key={`${name}:${lang}`} f={f} />
      </PreviewFrame>
    </DashboardShell>
  );
}

function FixtureScreen({ f }: { f: EsepFixture }) {
  return (
    <EsepWorkbench
      source={FIXTURE_SOURCE}
      initialParams={f.params}
      initialPayload={f.payload}
      initialRun={f.run}
      frozenStep={f.step}
      entrance="count"
      wallet={({ from, to }) => <ReconcileView data={from === f.params.from && to === f.params.to ? f.reconcile : reconcileFor({ from, to })} />}
      actions={({ from, to }) => <EsepExportMenu from={from} to={to} csv={fixtureCsv} />}
    />
  );
}

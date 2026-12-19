"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Eye, Printer, Sparkles, TriangleAlert, Info } from "lucide-react";
import { toast } from "sonner";
import { api, ApiError } from "@/lib/api";
import type { EsepRun } from "@/lib/view-types";
import { FIXED_NOTES, LANGS, PRINT_KEY, REGIMES, periodOptions, type EsepParams } from "@/lib/esep";
import { formatKzt } from "@/lib/format";
import { cn } from "@/lib/utils";
import { PageHead } from "@/components/shell/dashboard-shell";
import { GlassCard } from "@/components/primitives/glass-card";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { LedgerExportMenu } from "./ledger-export";
import { ReconcileBadge } from "./ledger-reconcile";
import { useAdmin } from "./use-admin";

// The demo data is December 2026; a real instance would start from the current month.
const PERIODS = periodOptions("2026-12");

export function EsepPage() {
  const [periodId, setPeriodId] = useState(PERIODS[0].id);
  const [regime, setRegime] = useState<EsepParams["regime"]>("self_employed");
  const [lang, setLang] = useState<EsepParams["lang"]>("ru");
  const period = PERIODS.find((p) => p.id === periodId) ?? PERIODS[0];
  const params: EsepParams = { from: period.from, to: period.to, regime, lang };
  const key = JSON.stringify(params);

  const load = useCallback(() => api.admin.esepPayload(JSON.parse(key) as EsepParams), [key]);
  const { data: payload, error, refresh } = useAdmin(load);
  // useAdmin loads once on mount; a new period, regime or language loads the payload again.
  const loadedKey = useRef(key);
  useEffect(() => {
    if (loadedKey.current === key) return;
    loadedKey.current = key;
    void refresh();
  }, [key, refresh]);

  const [run, setRun] = useState<{ key: string; run: EsepRun } | null>(null);
  const [running, setRunning] = useState(false);
  const current = run?.key === key ? run.run : null;

  async function generate() {
    setRunning(true);
    try {
      setRun({ key, run: await api.admin.esepReport(params) });
    } catch (e) {
      // AppError messages (e.g. "AI credits are empty") are written for people; an unhandled 500 is not.
      toast.error(e instanceof ApiError && e.status !== 500 ? e.message : "Esep couldn't make the report. Try again in a moment.");
    } finally {
      setRunning(false);
    }
  }

  function toPrint() {
    if (!payload || !current) return;
    try {
      sessionStorage.setItem(PRINT_KEY, JSON.stringify({ payload, run: current, period: period.label }));
    } catch {}
  }

  return (
    <>
      <PageHead
        title="Esep"
        sub="Your shielded income as a tenge report and a tax draft. You see exactly what the AI sees before it runs."
        actions={
          <>
            <LedgerExportMenu from={period.from} to={period.to} name="qaqpa" />
            <Button variant="outline" asChild disabled={!current}>
              <Link href="/dashboard/esep/print" onClick={toPrint} aria-disabled={!current} className={cn(!current && "pointer-events-none opacity-50")}>
                <Printer aria-hidden /> Print
              </Link>
            </Button>
          </>
        }
      />

      <div className="flex flex-wrap items-end gap-4">
        <div className="grid gap-1.5">
          <Label htmlFor="period">Period</Label>
          <Select value={periodId} onValueChange={setPeriodId}>
            <SelectTrigger id="period" className="w-56"><SelectValue /></SelectTrigger>
            <SelectContent>{PERIODS.map((p) => <SelectItem key={p.id} value={p.id}>{p.label}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="regime">Tax regime</Label>
          <Select value={regime} onValueChange={(v) => setRegime(v as EsepParams["regime"])}>
            <SelectTrigger id="regime" className="w-64"><SelectValue /></SelectTrigger>
            <SelectContent>
              {REGIMES.map((r) => (
                <SelectItem key={r.id} value={r.id}>{r.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="grid gap-1.5">
          <span className="text-sm font-medium">Language</span>
          <ToggleGroup type="single" value={lang} onValueChange={(v) => v && setLang(v as EsepParams["lang"])} variant="outline" aria-label="Report language">
            {LANGS.map((l) => <ToggleGroupItem key={l.id} value={l.id} className="px-3">{l.label}</ToggleGroupItem>)}
          </ToggleGroup>
        </div>
        <Button size="lg" className="ml-auto" onClick={generate} disabled={running || !payload}>
          <Sparkles aria-hidden /> {running ? "Esep is reading…" : current ? "Generate again" : "Generate report"}
        </Button>
      </div>

      {/* G11b: does this period's ledger equal what the watch-only wallet received? Remounts per period. */}
      <ReconcileBadge key={`${period.from}:${period.to}`} from={period.from} to={period.to} />

      <div className="grid gap-3.5 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:items-start">
        <GlassCard as="section" spotlight={false} aria-labelledby="ai-sees">
          <div className="flex items-center justify-between border-b border-stroke px-4 py-3">
            <h2 id="ai-sees" className="inline-flex items-center gap-2 text-[15px] font-medium"><Eye className="size-4" aria-hidden /> What the AI sees</h2>
            <span className="font-mono text-[11px] text-ink-3">exact payload</span>
          </div>
          {payload ? (
            <pre className="max-h-[520px] overflow-auto px-4 py-3 font-mono text-[11.5px] leading-relaxed text-ink-2">{JSON.stringify(payload, null, 2)}</pre>
          ) : error ? (
            <p className="p-4 text-sm text-danger">{error.message}</p>
          ) : (
            <Skeleton className="m-4 h-80" />
          )}
          <p className="border-t border-stroke px-4 py-2.5 text-xs text-ink-3">
            Never sent: addresses, txids, pass tokens, Telegram ids or usernames, memos, your name. Tax is computed by code; the AI only explains it.
          </p>
        </GlassCard>

        <section aria-live="polite" aria-busy={running}>
          {running ? (
            <GlassCard className="grid gap-3 p-6" spotlight={false}>
              <Skeleton className="h-9 w-3/4" />
              <Skeleton className="h-20" />
              <Skeleton className="h-28" />
              <p className="text-sm text-ink-2">Esep is reading the payload. Up to 2 calls of at most 5 US cents each (our live reports cost 0.6 to 1.3 cents), paid from Overpay credits.</p>
            </GlassCard>
          ) : current ? (
            <ReportCard run={current} />
          ) : (
            <div className="grid min-h-[320px] place-items-center rounded-[18px] border border-dashed border-stroke-strong p-8 text-center">
              <div className="grid max-w-sm gap-2">
                <p className="font-serif text-3xl leading-none">No report yet</p>
                <p className="text-sm text-ink-2">Check the payload on the left, then press Generate. The report is a draft for your accountant, not a tax return.</p>
              </div>
            </div>
          )}
        </section>
      </div>
    </>
  );
}

export function ReportCard({ run, paper = false }: { run: EsepRun; paper?: boolean }) {
  const { report: r } = run;
  const muted = paper ? "text-neutral-600" : "text-ink-2";
  const body = (
    <>
      <div className="grid gap-2">
        {run.fallback && <p className="text-xs text-warn">AI explanation unavailable: showing the numbers with fixed text.</p>}
        <h2 className="font-serif text-[32px] leading-[1.05]">{r.headline}</h2>
        <p className={cn("text-[15px] leading-relaxed", muted)}>{r.summary}</p>
      </div>

      {r.highlights.length > 0 && (
        <ul className="grid gap-1.5 text-sm">
          {r.highlights.map((h) => (
            <li key={h} className="flex gap-2"><span aria-hidden className="mt-2 size-1.5 shrink-0 rounded-full bg-current opacity-60" />{h}</li>
          ))}
        </ul>
      )}

      <div className={cn("grid gap-3 rounded-2xl border p-4", paper ? "border-neutral-300" : "border-stroke-strong bg-glass")}>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <span className="eyebrow">{r.tax.regime_label}</span>
          <span className={cn("text-xs", muted)}>estimate</span>
        </div>
        <dl className="grid grid-cols-2 gap-3">
          <div>
            <dt className={cn("text-xs", muted)}>Income (tax base)</dt>
            <dd className="font-mono text-2xl font-medium num">{formatKzt(r.tax.base_kzt)}</dd>
          </div>
          <div>
            <dt className={cn("text-xs", muted)}>Tax to pay</dt>
            <dd className="font-mono text-2xl font-medium num">{formatKzt(r.tax.tax_kzt)}</dd>
          </div>
        </dl>
        <p className={cn("text-[13.5px]", muted)}>{r.tax.explanation}</p>
      </div>

      {r.flags.length > 0 && (
        <ul className="grid gap-2">
          {r.flags.map((f) => (
            <li key={f.text} className={cn("flex gap-2 rounded-xl px-3 py-2.5 text-[13.5px]", f.level === "warn" ? (paper ? "border border-neutral-900 font-medium text-neutral-900" : "border border-stroke-strong bg-glass-strong text-ink") : paper ? "border border-neutral-300" : "border border-stroke")}>
              {f.level === "warn" ? <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden /> : <Info className="mt-0.5 size-4 shrink-0" aria-hidden />}
              {f.text}
            </li>
          ))}
        </ul>
      )}

      {r.next_steps.length > 0 && (
        <div className="grid gap-1.5">
          <p className="eyebrow">Next steps</p>
          <ol className="grid list-decimal gap-1 pl-5 text-sm">{r.next_steps.map((s) => <li key={s}>{s}</li>)}</ol>
        </div>
      )}

      <div className={cn("grid gap-1.5 border-t pt-4 text-xs", paper ? "border-neutral-300 text-neutral-600" : "border-stroke text-ink-3")}>
        <p className="font-medium">{r.disclaimer}</p>
        {FIXED_NOTES.map((n) => <p key={n}>{n}</p>)}
        <p>
          {run.simulated
            ? "Written by a simulated AI (no Overpay key set): no credits were spent."
            : `Written through Overpay · cost $${(run.costCents / 100).toFixed(2)}, paid from Overpay credits`}
        </p>
      </div>
    </>
  );
  return paper ? (
    <article className="grid gap-5">{body}</article>
  ) : (
    <GlassCard as="article" className="grid gap-5 p-6" spotlight={false}>
      {body}
    </GlassCard>
  );
}

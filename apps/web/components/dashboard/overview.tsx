"use client";

import Link from "next/link";
import { useCallback, useState } from "react";
import { ArrowRight } from "lucide-react";
import { api } from "@/lib/api";
import type { HealthDTO, LedgerRowDTO, SummaryDTO } from "@/lib/dto";
import { formatKzt, formatZec } from "@/lib/format";
import { cn } from "@/lib/utils";
import { PageHead } from "@/components/shell/dashboard-shell";
import { GlassCard } from "@/components/primitives/glass-card";
import { Skeleton } from "@/components/ui/skeleton";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { LedgerTable } from "./ledger-table";
import { HealthCard } from "./health-card";
import { CreditsTile } from "./credits-tile";
import { useAdmin } from "./use-admin";
import { LoadError } from "./load-error";

function currentMonth() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Almaty", year: "numeric", month: "2-digit" }).format(new Date()).slice(0, 7);
}

function monthName(m: string) {
  const [y, mo] = m.split("-").map(Number);
  return new Intl.DateTimeFormat("en-GB", { month: "long", timeZone: "UTC" }).format(new Date(Date.UTC(y, mo - 1, 1)));
}

export function Overview() {
  const load = useCallback(
    () => {
      const m = currentMonth();
      const [y, mo] = m.split("-").map(Number);
      const last = new Date(Date.UTC(y, mo, 0)).getUTCDate();
      return Promise.all([api.admin.summary(m), api.admin.ledger(`${m}-01`, `${m}-${String(last).padStart(2, "0")}`), api.admin.health()]);
    },
    [],
  );
  const { data, error, refresh } = useAdmin<[SummaryDTO, LedgerRowDTO[], HealthDTO]>(load);
  const [unit, setUnit] = useState<"kzt" | "zec">("kzt");

  if (!data) return error ? <LoadError error={error} retry={refresh} /> : <OverviewSkeleton />;
  const [s, ledger, health] = data;

  return (
    <>
      <PageHead
        title={monthName(s.month)}
        sub="Rates from the National Bank of Kazakhstan and CoinGecko, for each payment's day"
        actions={
          <ToggleGroup type="single" value={unit} onValueChange={(v) => v && setUnit(v as "kzt" | "zec")} variant="outline" aria-label="Currency">
            <ToggleGroupItem value="kzt" className="px-3">₸</ToggleGroupItem>
            <ToggleGroupItem value="zec" className="px-3">ZEC</ToggleGroupItem>
          </ToggleGroup>
        }
      />

      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
        <Tile label="Active members" value={s.activeMembers.toLocaleString("ru-KZ")} sub={`+${s.newMembers} new · ${s.renewals} renewals`} />
        <Tile
          label="Pass revenue"
          gold
          value={unit === "kzt" ? formatKzt(s.revenue.kzt) : `${formatZec(s.revenue.zec)} ZEC`}
          sub={unit === "kzt" ? `${formatZec(s.revenue.zec)} ZEC` : formatKzt(s.revenue.kzt)}
        />
        <Tile
          label="Kepil fees"
          gold
          value={unit === "kzt" ? formatKzt(s.dealFees.kzt) : `${formatZec(s.dealFees.zec)} ZEC`}
          sub={unit === "kzt" ? `${formatZec(s.dealFees.zec)} ZEC` : formatKzt(s.dealFees.kzt)}
        />
        <Tile label="AI spend vs revenue" value={`${s.aiShareOfRevenuePct.toLocaleString("ru-KZ")}%`} sub={`$${(s.aiSpendCents / 100).toFixed(2)} in Overpay credits`}>
          <div
            className="h-1.5 overflow-hidden rounded-full bg-stroke"
            role="meter"
            aria-valuenow={s.aiShareOfRevenuePct}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label={`AI spend is ${s.aiShareOfRevenuePct}% of revenue`}
          >
            <span className="block h-full bg-ink-2" style={{ width: `${Math.min(100, Math.max(2, s.aiShareOfRevenuePct))}%` }} />
          </div>
        </Tile>
      </div>

      <div className="grid gap-3.5 lg:grid-cols-[1fr_340px] lg:items-start">
        <GlassCard spotlight={false}>
          <div className="flex items-center justify-between border-b border-stroke px-4 py-3.5">
            <h2 className="text-[15px] font-medium">Latest payments</h2>
            <Link href="/dashboard/ledger" className="inline-flex items-center gap-1 text-[13px] text-ink-2 hover:text-ink">
              Full ledger <ArrowRight className="size-3.5" aria-hidden />
            </Link>
          </div>
          <LedgerTable rows={ledger.slice(0, 6)} compact />
        </GlassCard>
        <div className="grid gap-3.5">
          <HealthCard health={health} />
          <CreditsSlot />
          <GlassCard className="grid gap-2 p-4 text-[13px] text-ink-2" spotlight={false}>
            <p className="font-medium text-ink">Need a report?</p>
            <p>Esep turns this month into a tenge summary and a tax draft for your accountant.</p>
            <Link href="/dashboard/esep" className="inline-flex items-center gap-1 text-ink underline underline-offset-4">
              Open Esep <ArrowRight className="size-3.5" aria-hidden />
            </Link>
          </GlassCard>
        </div>
      </div>
    </>
  );
}

/** Overpay credits load on their own: an Overpay outage hides this tile and leaves the overview alone. */
function CreditsSlot() {
  const { data } = useAdmin(api.admin.credits);
  return data ? <CreditsTile credits={data} /> : null;
}

function Tile({ label, value, sub, gold, children }: { label: string; value: string; sub: string; gold?: boolean; children?: React.ReactNode }) {
  return (
    <GlassCard className="grid content-start gap-2 px-[18px] py-4">
      <span className="eyebrow">{label}</span>
      <span className={cn("font-mono text-[28px] leading-[1.05] font-medium tracking-tight num", gold && "text-gold-ink")}>{value}</span>
      {children}
      <span className="text-[12.5px] text-ink-2">{sub}</span>
    </GlassCard>
  );
}

function OverviewSkeleton() {
  return (
    <div className="grid gap-5" aria-busy="true" aria-label="Loading">
      <Skeleton className="h-10 w-48" />
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-28 rounded-[18px]" />)}
      </div>
      <Skeleton className="h-80 rounded-[18px]" />
    </div>
  );
}

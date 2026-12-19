"use client";

import { useCallback, useState } from "react";
import { api } from "@/lib/api";
import { formatKzt, formatZec } from "@/lib/format";
import { PageHead } from "@/components/shell/dashboard-shell";
import { GlassCard } from "@/components/primitives/glass-card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { LedgerExportMenu } from "./ledger-export";
import { LedgerTable } from "./ledger-table";
import { LoadError } from "./load-error";
import { useAdmin } from "./use-admin";

/** Kept here for older imports; it lives in ledger-export.tsx with the export menu. */
export { downloadText } from "./ledger-export";

export function LedgerPage() {
  const [from, setFrom] = useState("2026-12-01");
  const [to, setTo] = useState("2026-12-31");
  const load = useCallback(() => api.admin.ledger(from, to), [from, to]);
  const { data: rows, error, refresh } = useAdmin(load);

  const totalKzt = rows?.reduce((a, r) => a + Number(r.kzt), 0) ?? 0;
  const totalZec = rows?.reduce((a, r) => a + Number(r.zec), 0) ?? 0;

  return (
    <>
      <PageHead
        title="Ledger"
        sub="Every payment and Kepil fee in tenge at the day's rate, with the shielded pool it arrived in. Amounts and dates only."
        actions={<LedgerExportMenu from={from} to={to} />}
      />
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          void refresh();
        }}
      >
        <div className="grid gap-1.5">
          <Label htmlFor="from">From</Label>
          <Input id="from" type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} className="w-40" />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="to">To</Label>
          <Input id="to" type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} className="w-40" />
        </div>
        {rows && (
          <p className="ml-auto text-sm text-ink-2 num">
            {rows.length} rows · <span className="text-gold-ink">{formatKzt(totalKzt)}</span> · {formatZec(totalZec.toFixed(8))} ZEC
          </p>
        )}
      </form>
      <GlassCard spotlight={false}>
        {rows ? <LedgerTable rows={rows} /> : error ? <div className="p-4"><LoadError error={error} retry={refresh} /></div> : <Skeleton className="m-4 h-64" />}
      </GlassCard>
    </>
  );
}

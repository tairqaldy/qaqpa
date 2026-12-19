"use client";

import { useCallback, useState } from "react";
import { Download } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { formatKzt, formatZec } from "@/lib/format";
import { PageHead } from "@/components/shell/dashboard-shell";
import { GlassCard } from "@/components/primitives/glass-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { LedgerTable } from "./ledger-table";
import { LoadError } from "./load-error";
import { useAdmin } from "./use-admin";

/** Download text as a file without leaving the page. */
export function downloadText(name: string, text: string, type = "text/csv;charset=utf-8") {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function LedgerPage() {
  const [from, setFrom] = useState("2026-12-01");
  const [to, setTo] = useState("2026-12-31");
  const load = useCallback(() => api.admin.ledger(from, to), [from, to]);
  const { data: rows, error, refresh } = useAdmin(load);
  const [busy, setBusy] = useState(false);

  const totalKzt = rows?.reduce((a, r) => a + Number(r.kzt), 0) ?? 0;
  const totalZec = rows?.reduce((a, r) => a + Number(r.zec), 0) ?? 0;

  return (
    <>
      <PageHead
        title="Ledger"
        sub="Every payment and Kepil fee in tenge at the day's rate. Amounts and dates only."
        actions={
          <Button
            variant="outline"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                downloadText(`qaqpa-ledger-${from}-${to}.csv`, await api.admin.exportCsv(from, to));
              } catch {
                toast.error("Export failed. Try again.");
              } finally {
                setBusy(false);
              }
            }}
          >
            <Download aria-hidden /> Export CSV
          </Button>
        }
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

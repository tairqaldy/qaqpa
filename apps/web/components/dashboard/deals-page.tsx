"use client";

import { useCallback, useMemo, useState } from "react";
import { api } from "@/lib/api";
import type { DealStatus, HealthDTO } from "@/lib/dto";
import type { AdminDealRow } from "@/lib/view-types";
import { formatDateTime, formatZec, zatToZec } from "@/lib/format";
import { cn } from "@/lib/utils";
import { PageHead } from "@/components/shell/dashboard-shell";
import { GlassCard } from "@/components/primitives/glass-card";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { LoadError } from "./load-error";
import { useAdmin } from "./use-admin";

const OPEN: ReadonlySet<DealStatus> = new Set([
  "offered", "awaiting_payment", "funded", "awaiting_transfer", "in_progress", "delivered", "verified", "disputed", "releasing", "refunding",
]);
/** Money Kepil is holding right now. */
const HELD: ReadonlySet<DealStatus> = new Set(["funded", "awaiting_transfer", "in_progress", "delivered", "verified", "disputed", "releasing", "refunding"]);

const STATUS_LABEL: Record<DealStatus, string> = {
  offered: "Offered", cancelled: "Cancelled", awaiting_payment: "Awaiting payment", expired: "Expired", funded: "Funded",
  awaiting_transfer: "Awaiting transfer", in_progress: "In progress", delivered: "Delivered", verified: "Verified",
  disputed: "Disputed", releasing: "Releasing", released: "Released", refunding: "Refunding", refunded: "Refunded",
};

function statusTone(s: DealStatus) {
  if (s === "disputed") return "border-warn text-warn";
  if (s === "released") return "border-gold bg-gold-soft text-gold-ink";
  if (HELD.has(s)) return "border-stroke-strong text-ink";
  return "border-stroke text-ink-3";
}

// The admin list has no free-text terms (they stay in the bot chat), so rows are named by kind.
const KIND_LABEL: Record<AdminDealRow["kind"], string> = {
  tg_channel: "Channel sale",
  tg_username: "Username sale",
  service: "Service",
};

type Filter = "all" | "open" | "disputed" | "closed";

export function DealsPage() {
  const load = useCallback(() => Promise.all([api.admin.deals(), api.admin.health()]), []);
  const { data, error, refresh } = useAdmin<[AdminDealRow[], HealthDTO]>(load);
  const [filter, setFilter] = useState<Filter>("all");

  const rows = useMemo(() => {
    const disputed = (d: AdminDealRow) => (d.status === "disputed" ? 1 : 0);
    const list = [...(data?.[0] ?? [])].sort((a, b) => disputed(b) - disputed(a) || b.createdAt.localeCompare(a.createdAt));
    return list.filter((d) =>
      filter === "all" ? true : filter === "open" ? OPEN.has(d.status) : filter === "disputed" ? d.status === "disputed" : !OPEN.has(d.status),
    );
  }, [data, filter]);

  if (!data) return error ? <LoadError error={error} retry={refresh} /> : <Skeleton className="h-96 rounded-[18px]" />;
  const [deals, health] = data;
  const heldZec = deals.filter((d) => HELD.has(d.status)).reduce((a, d) => a + Number(d.priceZec), 0);
  const feesZec = deals.filter((d) => d.status === "released").reduce((a, d) => a + Number(d.feeZec), 0);
  const disputes = deals.filter((d) => d.status === "disputed").length;
  const escrow = health.escrow;
  const short = escrow && Number(escrow.spendableZec) < Number(escrow.openDealsZec);

  return (
    <>
      <PageHead title="Deals" sub="Kepil escrow: what's open, what's held and what Kepil earned." />

      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Escrow wallet" value={escrow ? `${formatZec(escrow.spendableZec)} ZEC` : "—"} sub={escrow ? `against ${formatZec(escrow.openDealsZec)} ZEC in open deals` : "Escrow is off"} warn={Boolean(short)} />
        <Stat label="Held now" value={`${formatZec(heldZec.toFixed(8))} ZEC`} sub={`${deals.filter((d) => HELD.has(d.status)).length} funded deals`} />
        <Stat label="Fees earned" value={`${formatZec(feesZec.toFixed(8))} ZEC`} sub={`${deals.filter((d) => d.status === "released").length} deals released`} gold />
        <Stat label="Disputes" value={String(disputes)} sub={disputes ? "Needs a decision" : "Nothing to review"} warn={disputes > 0} />
      </div>
      {short && (
        <p className="rounded-xl border border-warn/50 bg-warn/10 px-3 py-2.5 text-[13px] text-warn">
          The escrow wallet holds less than the open deals. Check zecd-escrow before releasing anything.
        </p>
      )}

      <GlassCard spotlight={false}>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stroke px-4 py-3">
          <h2 className="text-[15px] font-medium">All deals</h2>
          <ToggleGroup type="single" value={filter} onValueChange={(v) => v && setFilter(v as Filter)} variant="outline" size="sm" aria-label="Filter deals">
            <ToggleGroupItem value="all" className="px-2.5">All</ToggleGroupItem>
            <ToggleGroupItem value="open" className="px-2.5">Open</ToggleGroupItem>
            <ToggleGroupItem value="disputed" className="px-2.5">Disputed</ToggleGroupItem>
            <ToggleGroupItem value="closed" className="px-2.5">Closed</ToggleGroupItem>
          </ToggleGroup>
        </div>
        <div className="overflow-x-auto">
          <Table className="min-w-[680px] text-[13px] [&_td:first-child]:pl-4 [&_th:first-child]:pl-4 [&_td:last-child]:pr-4 [&_th:last-child]:pr-4">
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                {["Deal", "What", "Status", "Price", "Fee", "Deadline"].map((h, i) => (
                  <TableHead key={h} className={cn("font-mono text-[11px] tracking-[0.08em] text-ink-3 uppercase", (i === 3 || i === 4) && "text-right")}>{h}</TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((d) => (
                <TableRow key={d.id}>
                  <TableCell className="font-mono whitespace-nowrap">#{d.id}</TableCell>
                  <TableCell className="max-w-[280px]">
                    <span className="block truncate">{KIND_LABEL[d.kind]}</span>
                    <span className="text-xs text-ink-3">
                      Opened {formatDateTime(d.createdAt)}
                      {d.lateZat !== "0" && <span className="text-warn"> · late payment {formatZec(zatToZec(d.lateZat))} ZEC to refund</span>}
                    </span>
                  </TableCell>
                  <TableCell>
                    <span className={cn("inline-block rounded-full border px-2 py-0.5 font-mono text-[10.5px] tracking-[0.04em] whitespace-nowrap uppercase", statusTone(d.status))}>
                      {STATUS_LABEL[d.status]}
                    </span>
                  </TableCell>
                  <TableCell className="text-right font-mono num">{formatZec(d.priceZec)}</TableCell>
                  <TableCell className={cn("text-right font-mono num", d.status === "released" ? "text-gold-ink" : "text-ink-2")}>{formatZec(d.feeZec)}</TableCell>
                  <TableCell className="whitespace-nowrap text-ink-2">{d.deliverBy ? formatDateTime(d.deliverBy) : "—"}</TableCell>
                </TableRow>
              ))}
              {rows.length === 0 && (
                <TableRow><TableCell colSpan={6} className="py-8 text-center text-ink-3">No deals here.</TableCell></TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      </GlassCard>
      <p className="text-xs text-ink-3">Disputes are resolved from the bot for now. The dispute view with the AI summary and Release / Refund buttons is P1.</p>
    </>
  );
}

function Stat({ label, value, sub, gold, warn }: { label: string; value: string; sub: string; gold?: boolean; warn?: boolean }) {
  return (
    <GlassCard className="grid content-start gap-2 px-[18px] py-4">
      <span className="eyebrow">{label}</span>
      <span className={cn("font-mono text-[24px] leading-[1.05] font-medium num", gold && "text-gold-ink", warn && "text-warn")}>{value}</span>
      <span className="text-[12.5px] text-ink-2">{sub}</span>
    </GlassCard>
  );
}

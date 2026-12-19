"use client";

import { useCallback } from "react";
import { Check, CircleHelp, Clock, RotateCw } from "lucide-react";
import { ApiError } from "@/lib/api";
import { getAdminToken, noteAdminRefused } from "@/lib/admin-token";
import { USE_MOCKS } from "@/lib/config";
import { useT } from "@/lib/i18n";
import { ledger } from "@/lib/i18n/ledger";
import { StatusChip } from "@/components/primitives/status-chip";
import { Button } from "@/components/ui/button";
import { useAdmin } from "./use-admin";

/** GET /api/admin/reconcile (packages/core/src/reconcile.ts ReconcileDTO). Zatoshi as strings. */
export interface ReconcileDTO {
  month: string | null;
  from: string;
  to: string;
  walletZat: string | null;
  ledgerZat: string;
  match: boolean | null;
  diff: string | null;
  checkedAt: string;
  missing: string[];
  extra: string[];
  waitingForRate: string[];
  /** Mined in the last few blocks, not stored by the server yet. Absent from servers before this field. */
  waitingForPoll?: string[];
  walletOutputs: number;
  ledgerOutputs: number;
  reason: "zecd_unreachable" | "simulated" | "pending" | null;
}

/** One admin GET. The mock server has no such route, so with mocks the check reads "not checked". */
export async function fetchReconcile(q: { month: string } | { from: string; to: string }): Promise<ReconcileDTO> {
  if (USE_MOCKS) throw new ApiError("not_found", "No wallet in the mock data.", 404);
  const t = getAdminToken();
  if (!t) throw new ApiError("unauthorized", "Sign in again.", 401);
  let res: Response;
  try {
    res = await fetch(`/api/admin/reconcile?${new URLSearchParams(q)}`, { headers: { authorization: `Bearer ${t}` }, cache: "no-store" });
  } catch {
    throw new ApiError("unavailable", "Can't reach the server.", 0);
  }
  if (!res.ok) {
    if (res.status === 401) noteAdminRefused();
    throw new ApiError(res.status === 401 ? "unauthorized" : res.status === 404 ? "not_found" : "unavailable", "Wallet check failed.", res.status);
  }
  return (await res.json()) as ReconcileDTO;
}

/** The month a period covers, if it is exactly one calendar month (YYYY-MM-01 … last day). */
function wholeMonth(from: string, to: string): string | null {
  const m = from.slice(0, 7);
  if (!from.endsWith("-01") || to.slice(0, 7) !== m) return null;
  const [y, mo] = m.split("-").map(Number);
  return Number(to.slice(8)) === new Date(Date.UTC(y, mo, 0)).getUTCDate() ? m : null;
}

/**
 * G11b on the Esep page: does the period's ledger equal what the watch-only wallet received?
 * Match: neutral chip with a check. Mismatch: red chip with the number of transactions that differ. Unknown, or only
 * new payments still on their way into the ledger (next poll, the day's rate): muted. Counts only; the txids stay in
 * the admin API response.
 */
export function ReconcileBadge({ from, to }: { from: string; to: string }) {
  const t = useT(ledger);
  const month = wholeMonth(from, to);
  const load = useCallback(() => fetchReconcile(month ? { month } : { from, to }), [month, from, to]);
  const { data, error, loading, refresh } = useAdmin(load);

  const muted = "border-stroke text-ink-3";
  const waiting = data ? data.waitingForRate.length + (data.waitingForPoll?.length ?? 0) : 0;
  let chip: React.ReactNode;
  let hint: string;
  if (loading && !data) {
    chip = <StatusChip tone="live" label={t("reconcile.checking")} />;
    hint = "";
  } else if (data && data.match === true) {
    chip = <StatusChip tone="neutral" label={t("reconcile.match")} icon={<Check aria-hidden />} />;
    hint = t("reconcile.matchHint", { n: data.ledgerOutputs });
  } else if (data && data.match === false) {
    const n = Math.max(1, data.missing.length + data.extra.length);
    chip = <StatusChip tone="problem" label={t("reconcile.mismatch", { n })} />;
    hint = t("reconcile.mismatchHint", { missing: data.missing.length, extra: data.extra.length });
    if (waiting > 0) hint += ` ${t("reconcile.waitingHint", { n: waiting })}`;
  } else if (data && data.reason === "pending") {
    chip = <StatusChip tone="neutral" label={t("reconcile.pending")} icon={<Clock aria-hidden />} className={muted} />;
    hint = t("reconcile.pendingHint", { n: Math.max(1, waiting) });
  } else {
    chip = <StatusChip tone="neutral" label={t("reconcile.unknown")} icon={<CircleHelp aria-hidden />} className={muted} />;
    hint = data?.reason === "simulated" ? t("reconcile.simulatedHint") : data?.reason === "zecd_unreachable" ? t("reconcile.zecdHint") : t("reconcile.errorHint");
  }

  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5" aria-live="polite">
      <span className="eyebrow">{t("reconcile.label")}</span>
      {chip}
      {hint && <p className="min-w-0 basis-full text-xs text-ink-3 sm:basis-auto sm:flex-1">{hint}</p>}
      {!loading && !(error && (error.code === "not_found" || error.code === "unauthorized")) && (
        <Button variant="ghost" size="icon-sm" onClick={() => void refresh()} aria-label={t("reconcile.recheck")} title={t("reconcile.recheck")}>
          <RotateCw aria-hidden />
        </Button>
      )}
    </div>
  );
}

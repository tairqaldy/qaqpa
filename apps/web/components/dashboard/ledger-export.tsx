"use client";

import { useState } from "react";
import { ChevronDown, Download } from "lucide-react";
import { toast } from "sonner";
import { api, ApiError } from "@/lib/api";
import { getAdminToken, noteAdminRefused } from "@/lib/admin-token";
import { USE_MOCKS } from "@/lib/config";
import { useT } from "@/lib/i18n";
import { ledger } from "@/lib/i18n/ledger";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

/** Download text as a file without leaving the page. */
export function downloadText(name: string, text: string, type = "text/csv;charset=utf-8") {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** G11d: GET /api/admin/export.csv?format=auditor (ledger.ts auditorCsv): date, txid, block height, pool, ZEC. */
export async function fetchAuditorCsv(from: string, to: string): Promise<string> {
  if (USE_MOCKS) throw new ApiError("not_found", "No auditor export in the mock data.", 404);
  const t = getAdminToken();
  if (!t) throw new ApiError("unauthorized", "Sign in again.", 401);
  const res = await fetch(`/api/admin/export.csv?${new URLSearchParams({ from, to, format: "auditor" })}`, {
    headers: { authorization: `Bearer ${t}` },
    cache: "no-store",
  });
  if (!res.ok) {
    if (res.status === 401) noteAdminRefused();
    throw new ApiError(res.status === 401 ? "unauthorized" : "unavailable", "Export failed.", res.status);
  }
  return res.text();
}

/**
 * Export menu for the ledger and Esep pages: the ledger CSV (amounts, dates and pool, no txids) and, opt-in after a
 * confirmation that says what it holds, the auditor CSV with txids.
 */
export function LedgerExportMenu({ from, to, name = "qaqpa-ledger" }: { from: string; to: string; name?: string }) {
  const t = useT(ledger);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);

  async function run(kind: "csv" | "auditor") {
    setBusy(true);
    try {
      if (kind === "csv") downloadText(`${name}-${from}-${to}.csv`, await api.admin.exportCsv(from, to));
      else downloadText(`qaqpa-auditor-${from}-${to}.csv`, await fetchAuditorCsv(from, to));
    } catch {
      toast.error(t("export.failed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" disabled={busy}>
            <Download aria-hidden /> {t("export.menu")} <ChevronDown aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuItem onSelect={() => void run("csv")}>{t("export.csv")}</DropdownMenuItem>
          <DropdownMenuItem onSelect={() => setAsking(true)}>{t("export.auditor")}</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <AlertDialog open={asking} onOpenChange={setAsking}>
        <AlertDialogContent>
          <AlertDialogHeader className="place-items-start text-left">
            <AlertDialogTitle>{t("export.auditorTitle")}</AlertDialogTitle>
            <AlertDialogDescription>{t("export.auditorBody")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("export.cancel")}</AlertDialogCancel>
            <AlertDialogAction onClick={() => void run("auditor")}>{t("export.auditorConfirm")}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

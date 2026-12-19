"use client";

import Link from "next/link";
import { useMemo, useSyncExternalStore } from "react";
import { ArrowLeft, Printer } from "lucide-react";
import type { EsepPayload, EsepRun } from "@/lib/view-types";
import { PRINT_KEY } from "@/lib/esep";
import { formatDateTime, formatKzt, formatZec } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { ReportCard } from "./esep-page";

const noop = () => () => {};
function readPrint(): string | null {
  try {
    return sessionStorage.getItem(PRINT_KEY);
  } catch {
    return null;
  }
}

/** F-ESEP-5: white paper, serif, a table and a footer with rates and sources. Save as PDF from the browser. */
export function EsepPrint() {
  const raw = useSyncExternalStore(noop, readPrint, () => null);
  const data = useMemo(() => {
    try {
      return raw ? (JSON.parse(raw) as { payload: EsepPayload; run: EsepRun; period: string }) : null;
    } catch {
      return null;
    }
  }, [raw]);

  if (!data) {
    return (
      <div className="grid min-h-dvh place-items-center bg-white p-6 text-center text-neutral-900">
        <div className="grid gap-3">
          <p className="font-serif text-3xl">Nothing to print yet</p>
          <p className="text-sm text-neutral-600">Generate a report in Esep first, then press Print.</p>
          <Link href="/dashboard/esep" className="text-sm underline underline-offset-4">Back to Esep</Link>
        </div>
      </div>
    );
  }
  const { payload: p, run, period } = data;

  return (
    <div className="min-h-dvh bg-neutral-200 py-8 text-neutral-900 print:bg-white print:py-0">
      <div className="no-print mx-auto mb-4 flex max-w-[210mm] justify-between px-4">
        <Button asChild variant="ghost" className="text-neutral-700 hover:bg-neutral-300 hover:text-neutral-900">
          <Link href="/dashboard/esep"><ArrowLeft aria-hidden /> Back</Link>
        </Button>
        <Button onClick={() => window.print()} className="bg-neutral-900 text-white hover:bg-neutral-700">
          <Printer aria-hidden /> Print or save as PDF
        </Button>
      </div>
      <main className="mx-auto grid max-w-[210mm] gap-8 bg-white px-[18mm] py-[16mm] shadow-xl print:shadow-none">
        <header className="flex items-end justify-between border-b border-neutral-300 pb-4">
          <div>
            <p className="font-mono text-[11px] tracking-[0.1em] text-neutral-500 uppercase">Esep · Qaqpa</p>
            <h1 className="font-serif text-4xl leading-none">Income report, {period}</h1>
          </div>
          <p className="text-right text-xs text-neutral-500">
            {p.period.from} – {p.period.to}
            <br />
            {p.period.timezone} · {p.network}
          </p>
        </header>

        <ReportCard run={run} paper />

        <section className="grid gap-3">
          <h2 className="font-serif text-2xl">By plan</h2>
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="border-b border-neutral-400 text-left text-xs text-neutral-500">
                <th className="py-1.5 font-medium">Plan</th>
                <th className="py-1.5 text-right font-medium">Price</th>
                <th className="py-1.5 text-right font-medium">Payments</th>
                <th className="py-1.5 text-right font-medium">Income</th>
              </tr>
            </thead>
            <tbody>
              {p.by_plan.map((r) => (
                <tr key={r.plan} className="border-b border-neutral-200">
                  <td className="py-1.5">{r.plan}</td>
                  <td className="py-1.5 text-right font-mono">{formatKzt(r.price_kzt)}</td>
                  <td className="py-1.5 text-right font-mono">{r.payments}</td>
                  <td className="py-1.5 text-right font-mono">{formatKzt(r.income_kzt)}</td>
                </tr>
              ))}
              <tr className="font-medium">
                <td className="py-1.5">Total</td>
                <td />
                <td className="py-1.5 text-right font-mono">{p.computed.payments}</td>
                <td className="py-1.5 text-right font-mono">{formatKzt(p.computed.income_kzt)}</td>
              </tr>
            </tbody>
          </table>
        </section>

        <section className="grid gap-3">
          <h2 className="font-serif text-2xl">Payments</h2>
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="border-b border-neutral-400 text-left text-xs text-neutral-500">
                <th className="py-1.5 font-medium">Date</th>
                <th className="py-1.5 font-medium">Plan</th>
                <th className="py-1.5 font-medium">Type</th>
                <th className="py-1.5 text-right font-medium">ZEC</th>
                <th className="py-1.5 text-right font-medium">₸</th>
              </tr>
            </thead>
            <tbody>
              {p.payments.map((r, i) => (
                <tr key={`${r.date}-${i}`} className="border-b border-neutral-200">
                  <td className="py-1.5 font-mono">{r.date}</td>
                  <td className="py-1.5">{r.plan}</td>
                  <td className="py-1.5">{r.renewal ? "Renewal" : "New"}</td>
                  <td className="py-1.5 text-right font-mono">{formatZec(r.zec)}</td>
                  <td className="py-1.5 text-right font-mono">{formatKzt(r.kzt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {p.payments.length < p.computed.payments && (
            <p className="text-xs text-neutral-500">Showing {p.payments.length} of {p.computed.payments} payments; the CSV export has all of them.</p>
          )}
        </section>

        <footer className="grid gap-1 border-t border-neutral-300 pt-4 text-[11px] text-neutral-500">
          <p>Valuation: {p.valuation}.</p>
          <p>Sources: National Bank of Kazakhstan (USD/KZT, official), CoinGecko (ZEC/USD, daily). Tax rules: ai-and-tax.md, checked Dec 2026.</p>
          <p>Printed {formatDateTime(new Date().toISOString())}. Draft for your accountant, not a tax return.{p.network === "testnet" ? " Testnet: tenge values are illustrative." : ""}</p>
        </footer>
      </main>
    </div>
  );
}

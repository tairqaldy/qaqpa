// Small helpers for the Esep page (ai-and-tax.md). Numbers come from the API; we only pick periods and labels.

import type { EsepLang, EsepRegimeId } from "./view-types";

export interface EsepParams { from: string; to: string; regime: EsepRegimeId; lang: EsepLang }

export const REGIMES: { id: EsepRegimeId; label: string; hint: string }[] = [
  { id: "self_employed", label: "Self-employed, 4%", hint: "No ИП; limit 1 297 500 ₸ a month" },
  { id: "ip_910", label: "ИП, simplified (910.00)", hint: "4% by default; 2–6% by local council" },
  { id: "ledger_only", label: "Ledger only", hint: "No tax estimate" },
];

export const LANGS: { id: EsepLang; label: string }[] = [
  { id: "ru", label: "Рус" },
  { id: "kk", label: "Қаз" },
  { id: "en", label: "Eng" },
];

/** Fixed notes shown with every report (ai-and-tax.md §2). */
export const FIXED_NOTES = [
  "There is no official guidance on how an ИП records income received in crypto; experts call it a legal vacuum.",
  "Unbacked crypto is not recognised as a means of payment in Kazakhstan (Law on Digital Assets, Art. 12-1(2)).",
  "Selling ZEC later is property income (form 270.00). Esep doesn't compute that; it only mentions it.",
];

const pad = (n: number) => String(n).padStart(2, "0");
const lastDay = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();

export type PeriodKind = "month" | "quarter" | "half";

/** Period options around a given month ("2026-12"): this month, the quarter and the half-year it's in. */
export function periodOptions(month: string): { id: string; label: string; from: string; to: string; kind: PeriodKind }[] {
  const [y, m] = month.split("-").map(Number);
  const q = Math.ceil(m / 3);
  const h = m <= 6 ? 1 : 2;
  const monthName = new Intl.DateTimeFormat("en-GB", { month: "long", timeZone: "UTC" }).format(new Date(Date.UTC(y, m - 1, 1)));
  const qStart = (q - 1) * 3 + 1;
  const hStart = h === 1 ? 1 : 7;
  return [
    { id: `m-${y}-${m}`, kind: "month", label: `${monthName} ${y}`, from: `${y}-${pad(m)}-01`, to: `${y}-${pad(m)}-${pad(lastDay(y, m))}` },
    { id: `q-${y}-${q}`, kind: "quarter", label: `Q${q} ${y}`, from: `${y}-${pad(qStart)}-01`, to: `${y}-${pad(qStart + 2)}-${pad(lastDay(y, qStart + 2))}` },
    { id: `h-${y}-${h}`, kind: "half", label: `${h === 1 ? "First" : "Second"} half ${y} (910.00)`, from: `${y}-${pad(hStart)}-01`, to: `${y}-${pad(hStart + 5)}-${pad(lastDay(y, hStart + 5))}` },
  ];
}

export const PRINT_KEY = "qaqpa.esep.print";

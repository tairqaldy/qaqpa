// Shapes the web uses that are NOT in spec/api-contract.md yet.
// - EsepPayload and EsepReport follow spec/ai-and-tax.md §3 and §5 (the zod schema lives in core/esep.ts).
// - AdminDealRow is PROVISIONAL: deals.md §9 lists GET /api/admin/deals but no response type.
//   It is raised with Tair in the PR; until it's agreed, only the mocks produce it.

import type { DealKind, DealStatus } from "./dto";

export type EsepRegimeId = "self_employed" | "ip_910" | "ledger_only";
export type EsepLang = "ru" | "kk" | "en";

export interface EsepPayload {
  lang: EsepLang;
  period: { from: string; to: string; timezone: string };
  network: "testnet" | "mainnet";
  valuation: string;
  regime: { id: EsepRegimeId; rate: number; monthly_limit_kzt?: number; filing: string };
  computed: {
    income_kzt: number;
    income_zec: string;
    tax_kzt: number;
    payments: number;
    new_passes: number;
    renewals: number;
    active_members_end: number;
    other_income_kzt: number;
    flags: string[];
  };
  by_plan: { plan: string; price_kzt: number; payments: number; income_kzt: number }[];
  by_week: { week: string; income_kzt: number }[];
  payments: { date: string; plan: string; zec: string; kzt: number; renewal: boolean }[];
}

export interface EsepReport {
  headline: string;
  summary: string;
  highlights: string[];
  tax: { base_kzt: number; tax_kzt: number; regime_label: string; explanation: string };
  flags: { level: "info" | "warn"; text: string }[];
  next_steps: string[];
  disclaimer: string;
}

/** What POST /api/admin/esep/report returns to the page (report + the AI run record, F-ESEP-7). PROVISIONAL. */
export interface EsepRun {
  report: EsepReport;
  ai: { model: string; costCents: number; at: string; fallback: boolean };
}

/** PROVISIONAL row for /dashboard/deals. */
export interface AdminDealRow {
  id: number;
  kind: DealKind;
  status: DealStatus;
  what: string;
  priceZec: string;
  feeZec: string;
  deliverBy: string;
  createdAt: string;
  disputed: boolean;
}

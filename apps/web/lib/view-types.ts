// Response shapes the web uses that are NOT in packages/core/src/dto.ts.
// They mirror what apps/server actually returns (see docs/api-examples and the core functions named
// below). If the server adds them to dto.ts, import them from there instead.

import type { DealKind, DealStatus } from "./dto";

/** core/tax-kz.ts RegimeId: "simplified" = ИП 910, "general" = ledger only (no tax). */
export type EsepRegimeId = "self_employed" | "simplified" | "general";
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

/** POST /api/admin/esep/report (core/esep.ts runEsepReport). */
export interface EsepRun {
  report: EsepReport;
  payload: EsepPayload;
  costCents: number;
  simulated: boolean;
  fallback: boolean;
}

/** GET /api/admin/deals (core/deals.ts listDealsAdmin). */
export interface AdminDealRow {
  id: number;
  status: DealStatus;
  kind: DealKind;
  priceZec: string;
  feeZec: string;
  deliverBy: string | null;
  createdAt: string;
  lateZat: string;
  /** The AI cost of drafting this deal's terms; absent in older mocks, null when unknown. */
  ai?: DealAiCostDTO | null;
}

/** GET /api/admin/credits (packages/core/src/credits.ts CreditsDTO): Overpay credits, the allowance top-up address, AI spend against deal fees. */
export interface AdminCreditsDTO {
  simulated: boolean;
  /** Overpay credits are loaded with mainnet ZEC only, whatever network the passes run on. */
  network: "mainnet";
  balanceCents: number | null;
  allowanceLeftCents: number | null;
  resetsAt: string | null;
  topUp: { address: string; uri: string; requiredConfirmations: number | null } | null;
  ai: { cents: number; runs: number; byKind: Record<string, { cents: number; runs: number }> };
  fees: { zat: string; zec: string; usdCents: number | null; deals: number };
  aiShareOfFeesPct: number | null;
  reload: {
    enabled: boolean; minCents: number; topUpZec: string; maxTopUpZec: string; maxDayZec: string;
    sentTodayZec: string; pending: boolean; last: { at: string; zec: string; txid: string | null } | null;
  };
  fetchedAt: string;
}

/** AI cost of a deal's terms card (packages/core/src/terms.ts DealAiCost), on each row of GET /api/admin/deals. */
export interface DealAiCostDTO {
  dealId: number;
  /** recorded: linked by the bot; matched: the confirmed draft whose output equals the deal's terms; none. */
  linked: "recorded" | "matched" | "none";
  runs: number;
  costCents: number;
  promptTokens: number | null;
  completionTokens: number | null;
  reasoningTokens: number | null;
  simulated: boolean;
  feeZat: number;
  feeUsdCents: number | null;
  aiShareOfFeePct: number | null;
}

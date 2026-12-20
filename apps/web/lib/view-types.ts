// Response shapes the web uses that are NOT in packages/core/src/dto.ts.
// They mirror what apps/server actually returns (see docs/api-examples and the core functions named
// below). If the server adds them to dto.ts, import them from there instead.

import type { AdminPayoutDTO, DealKind, DealStatus } from "./dto";

/** core/tax-kz.ts RegimeId: "simplified" = ИП 910, "general" = ledger only (no tax). */
export type EsepRegimeId = "self_employed" | "simplified" | "general";
export type EsepLang = "ru" | "kk" | "en";

export interface EsepPayload {
  lang: EsepLang;
  period: { from: string; to: string; timezone: string };
  network: "testnet" | "mainnet";
  valuation: string;
  /** label is in the report language; monthly_limit_kzt is null outside the self-employed regime. */
  regime: { id: EsepRegimeId; label: string; rate: number; monthly_limit_kzt?: number | null; filing: string };
  computed: {
    income_kzt: number;
    income_zec: string;
    tax_kzt: number;
    payments: number;
    new_passes: number;
    renewals: number;
    active_members_end: number;
    other_income_kzt: number;
    deal_fees_kzt: number;
    flags: string[];
  };
  /** price_kzt is null for "Kepil fees" and "Other income". */
  by_plan: { plan: string; price_kzt: number | null; payments: number; income_kzt: number }[];
  by_week: { week: string; income_kzt: number }[];
  /** No renewal flag (computed.renewals counts them); plan is "deal_fee" or "other" for non-pass rows; absent beyond 200 rows. */
  payments?: { date: string; plan: string; zec: string; kzt: number }[];
  notes: string[];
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

/** GET /api/admin/esep/form910 (core/tax-form.ts buildForm910). valueKzt null: the person fills it in. */
export type Form910LineCode =
  | "910.00.001" | "910.00.002" | "910.00.003" | "910.00.004" | "910.00.005"
  | "910.00.006" | "910.00.007" | "910.00.008" | "910.00.009" | "910.00.010";
export interface Form910 {
  form: "910.00";
  year: number;
  half: 1 | 2;
  from: string;
  to: string;
  closed: boolean;
  testnet: boolean;
  rate: number;
  payments: number;
  months: { month: string; incomeKzt: number }[];
  lines: { code: Form910LineCode; valueKzt: number | null; source: "ledger" | "computed" | "you" }[];
  appendix: { rate: number; incomeKzt: number; sharePct: number; reductionKzt: number; baseKzt: number; taxKzt: number };
  due: { file: string; pay: string };
  flags: string[];
}

/** POST /api/admin/esep/report (core/esep.ts runEsepReport). */
export interface EsepRun {
  report: EsepReport;
  payload: EsepPayload;
  costCents: number;
  simulated: boolean;
  fallback: boolean;
}

/** GET /api/admin/deals (core/deals.ts listDealsAdmin; core dto.ts AdminDealRowDTO plus what the route adds). */
export interface AdminDealRow {
  id: number;
  status: DealStatus;
  kind: DealKind;
  priceZec: string;
  feeZec: string;
  deliverBy: string | null;
  createdAt: string;
  lateZat: string;
  /**
   * The deal's payout (core deals.ts adminPayout): kind, status none · pending · sending · sent · confirmed · failed,
   * the txid with sent and confirmed, and abandonable (sent and unmined 3 h after sending). Absent from servers built
   * before 20 Dec: the page then reads the deal's status alone.
   */
  payout?: AdminPayoutDTO;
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

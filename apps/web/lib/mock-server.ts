// In-browser stand-in for the API while the real routes don't exist (NEXT_PUBLIC_USE_MOCKS=1).
// It serves the api-contract fixtures and plays the demo flows forward:
//   pass: awaiting → seen (mempool) → active a few seconds later
//   deal: awaiting_payment → funded → awaiting_transfer → verified → releasing → released
// Everything it produces is labelled simulated, like DEMO_MODE (F-DEMO-1, F-DEAL-14).

import type { CreatePassResponse, DealDTO, DealEventDTO, HealthDTO, LedgerRowDTO, PassDTO, PlanDTO, PublicHealthDTO, QuoteDTO, SummaryDTO } from "./dto";
import type { AdminCreditsDTO, AdminDealRow, EsepPayload, EsepRun } from "./view-types";
import { zatToZec } from "./format";

import passAwaiting from "@/mocks/pass-awaiting.json";
import passSeen from "@/mocks/pass-seen.json";
import passPartial from "@/mocks/pass-partial.json";
import passActive from "@/mocks/pass-active.json";
import passGrace from "@/mocks/pass-grace.json";
import passExpired from "@/mocks/pass-expired.json";
import passLifetime from "@/mocks/pass-lifetime.json";
import dealBuyerAwaiting from "@/mocks/deal-buyer-awaiting-payment.json";
import dealSellerFunded from "@/mocks/deal-seller-funded.json";
import dealSellerTransfer from "@/mocks/deal-seller-awaiting-transfer.json";
import dealBuyerDelivered from "@/mocks/deal-buyer-delivered.json";
import dealSellerReleased from "@/mocks/deal-seller-released.json";
import dealBuyerRefunded from "@/mocks/deal-buyer-refunded.json";
import dealBuyerDisputed from "@/mocks/deal-buyer-disputed.json";
import summary from "@/mocks/summary.json";
import ledger from "@/mocks/ledger.json";
import health from "@/mocks/health.json";
import adminHealth from "@/mocks/admin-health.json";
import adminCredits from "@/mocks/admin-credits.json";
import plans from "@/mocks/plans.json";
import esepPayload from "@/mocks/esep-payload.json";
import esepReport from "@/mocks/esep-report.json";
import adminDeals from "@/mocks/admin-deals.json";

/** Demo links: /p/<token> and /d/<token>. "demo" and "demo-buyer"/"demo-seller" start a live flow. */
export const MOCK_PASSES: Record<string, PassDTO> = {
  demo: passAwaiting as PassDTO,
  "demo-awaiting": passAwaiting as PassDTO,
  "demo-seen": passSeen as PassDTO,
  "demo-partial": passPartial as PassDTO,
  "demo-active": passActive as PassDTO,
  "demo-grace": passGrace as PassDTO,
  "demo-expired": passExpired as PassDTO,
  "demo-lifetime": passLifetime as PassDTO,
};

export const MOCK_DEALS: Record<string, DealDTO> = {
  "demo-buyer": dealBuyerAwaiting as DealDTO,
  "demo-seller": dealSellerTransfer as DealDTO,
  "demo-buyer-awaiting-payment": dealBuyerAwaiting as DealDTO,
  "demo-seller-funded": dealSellerFunded as DealDTO,
  "demo-seller-awaiting-transfer": dealSellerTransfer as DealDTO,
  "demo-buyer-delivered": dealBuyerDelivered as DealDTO,
  "demo-seller-released": dealSellerReleased as DealDTO,
  "demo-buyer-refunded": dealBuyerRefunded as DealDTO,
  "demo-buyer-disputed": dealBuyerDisputed as DealDTO,
};

export class MockNotFound extends Error {
  name = "MockNotFound";
}

const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
const nowIso = (ms = Date.now()) => new Date(ms).toISOString().replace(/\.\d{3}Z$/, "Z");
const SEEN_TO_ACTIVE_MS = 6000;
const STEP_MS = 3500;

interface PassState { dto: PassDTO; zatPerPeriod: bigint; seenAt?: number }
interface DealState { dto: DealDTO; stepAt?: number }

const passes = new Map<string, PassState>();
const deals = new Map<string, DealState>();

function passState(token: string): PassState {
  let s = passes.get(token);
  if (!s) {
    const fx = MOCK_PASSES[token];
    if (!fx) throw new MockNotFound(token);
    const dto = clone(fx);
    // Fixture quotes carry a fixed time; give the demo a fresh 30-minute window.
    dto.quote.expiresAt = nowIso(Date.now() + 30 * 60_000);
    s = { dto, zatPerPeriod: BigInt(dto.quote.zat) / BigInt(Math.max(1, dto.quote.periods)) };
    passes.set(token, s);
  }
  return s;
}

function memoFor(n: number) {
  return typeof btoa === "function" ? btoa(`Pass ${n}`).replace(/=+$/, "") : "";
}

export function getPass(token: string): PassDTO {
  const s = passState(token);
  const d = s.dto;
  if (d.status === "seen" && s.seenAt && Date.now() - s.seenAt > SEEN_TO_ACTIVE_MS) {
    d.status = "active";
    d.payments = d.payments.map((p) => ({ ...p, confirmations: Math.max(1, p.confirmations) }));
    d.expiresAt = d.plan.periodDays === null ? null : nowIso(Date.now() + d.quote.periods * d.plan.periodDays * 86_400_000);
    d.telegramUrl = d.plan.joinUrl ?? "https://t.me/+PLACEHOLDER";
    d.remaining = null;
  }
  return clone(d);
}

export function quotePass(token: string, periods: number): QuoteDTO {
  const s = passState(token);
  const d = s.dto;
  const p = d.plan.periodDays === null ? 1 : Math.max(1, Math.min(periods, d.plan.maxPeriods));
  const zat = s.zatPerPeriod * BigInt(p);
  const zec = zatToZec(zat.toString());
  d.quote = {
    zat: zat.toString(),
    zec,
    kzt: (Number(d.plan.price.kzt) * p).toFixed(2),
    periods: p,
    uri: `zcash:${d.address}?amount=${zec}&memo=${memoFor(d.number)}`,
    expiresAt: nowIso(Date.now() + 30 * 60_000),
  };
  return clone(d.quote);
}

/** "Simulate payment" (DEMO_MODE). `fraction` < 1 simulates an underpayment (F-PASS-5). */
export function simulatePass(token: string, fraction = 1): PassDTO {
  const s = passState(token);
  const d = s.dto;
  const owed = d.remaining ? BigInt(d.remaining.zat) : BigInt(d.quote.zat);
  const paidZat = fraction >= 1 ? owed : (owed * BigInt(Math.round(fraction * 1000))) / BigInt(1000);
  const kztPerZat = Number(d.quote.kzt) / Number(d.quote.zat);
  d.payments = [
    { at: nowIso(), zec: zatToZec(paidZat.toString()), kzt: (Number(paidZat) * kztPerZat).toFixed(2), confirmations: 0, simulated: true },
    ...d.payments,
  ];
  if (paidZat < owed) {
    const rest = owed - paidZat;
    const restZec = zatToZec(rest.toString());
    d.status = "partial";
    d.remaining = { zat: rest.toString(), zec: restZec, uri: `zcash:${d.address}?amount=${restZec}&memo=${memoFor(d.number)}` };
  } else {
    d.status = "seen";
    d.remaining = null;
    s.seenAt = Date.now();
  }
  return clone(d);
}

/** The server has no forget route yet (architecture.md: P1), so the mock answers 404 like it does. */
export function forgetPass(token: string): never {
  void token;
  throw new MockNotFound("Not found");
}

/** POST /api/passes { planSlug }: a fresh awaiting pass. In the mock every plan opens the demo checkout. */
export function createPass(planSlug: string): CreatePassResponse {
  if (!planList.some((p) => p.slug === planSlug)) throw new MockNotFound("Plan not found");
  return { token: "demo", url: "/p/demo" };
}

// ---------- deals

function dealState(token: string): DealState {
  let s = deals.get(token);
  if (!s) {
    const fx = MOCK_DEALS[token];
    if (!fx) throw new MockNotFound(token);
    s = { dto: clone(fx) };
    if (s.dto.payBy) s.dto.payBy = nowIso(Date.now() + 60 * 60_000);
    deals.set(token, s);
  }
  return s;
}

const ev = (type: DealEventDTO["type"], extra: Partial<DealEventDTO> = {}): DealEventDTO => ({ at: nowIso(), type, ...extra });

export function getDeal(token: string): DealDTO {
  const s = dealState(token);
  const d = s.dto;
  const due = s.stepAt !== undefined && Date.now() - s.stepAt > STEP_MS;
  if (due) {
    s.stepAt = Date.now();
    if (d.status === "funded") {
      d.spendableInBlocks = null;
      if (d.terms.kind === "service") { d.status = "in_progress"; s.stepAt = undefined; }
      else { d.status = "awaiting_transfer"; s.stepAt = undefined; }
    } else if (d.status === "verified") {
      d.status = "releasing";
      d.payout = { kind: "release", status: "sent", zec: d.sellerGets.zec, txid: "SIMULATEDtxid" };
      d.timeline.push(ev("release_sent", { txid: "SIMULATEDtxid" }));
    } else if (d.status === "releasing") {
      d.status = "released";
      d.payout = { kind: "release", status: "confirmed", zec: d.sellerGets.zec, txid: "SIMULATEDtxid" };
      d.timeline.push(ev("released", { txid: "SIMULATEDtxid" }));
      s.stepAt = undefined;
    }
  }
  return clone(d);
}

/** DEMO_MODE: POST /api/demo/deals/:token/simulate { step } (deals.md §9). */
export function simulateDeal(token: string, step: "payment" | "transfer"): DealDTO {
  const s = dealState(token);
  const d = s.dto;
  if (step === "payment" && d.status === "awaiting_payment") {
    d.status = "funded";
    d.funded = { ...d.price };
    d.payTo = null;
    d.payBy = null;
    d.spendableInBlocks = 1;
    d.timeline.push(ev("payment_seen", { note: "simulated" }), ev("funded"));
    s.stepAt = Date.now();
  } else if (step === "transfer" && d.status === "awaiting_transfer") {
    d.status = "verified";
    d.timeline.push(ev("owner_checked", { note: "new owner: buyer (simulated)" }));
    s.stepAt = Date.now();
  }
  return clone(d);
}

// ---------- creator / operator

export const getSummary = (): SummaryDTO => clone(summary as SummaryDTO);
export const getLedger = (): LedgerRowDTO[] => clone(ledger as LedgerRowDTO[]);
/** Public GET /api/health: ok flags only (docs/api-examples/health.json). */
export const getHealth = (): PublicHealthDTO => clone(health as PublicHealthDTO);
/** GET /api/admin/health: balances and the Overpay credit (docs/api-examples/admin-health.json). */
export const getAdminHealth = (): HealthDTO => clone(adminHealth as HealthDTO);
export const getAdminDeals = (): AdminDealRow[] => clone(adminDeals as AdminDealRow[]);
/** GET /api/admin/credits in sample mode: the shape of docs/api-examples/overpay-credits.json, simulated, no top-up address. */
export const getAdminCredits = (): AdminCreditsDTO => clone(adminCredits as AdminCreditsDTO);

const planList: PlanDTO[] = clone(plans as PlanDTO[]);
export const getPlans = (): PlanDTO[] => clone(planList);
export function createPlan(input: { slug: string; title: string; priceKzt: string; periodDays: number | null; graceDays: number; maxPeriods: number }): PlanDTO {
  if (planList.some((p) => p.slug === input.slug)) throw new Error("conflict");
  const tiyn = Math.round(Number(input.priceKzt) * 100);
  const plan: PlanDTO = {
    slug: input.slug,
    title: input.title,
    price: { tiyn: String(tiyn), kzt: (tiyn / 100).toFixed(2) },
    periodDays: input.periodDays,
    graceDays: input.graceDays,
    maxPeriods: input.maxPeriods,
    joinUrl: "https://t.me/+SIMULATED",
  };
  planList.push(plan);
  return clone(plan);
}

export function getEsepPayload(params: { from: string; to: string; regime: string; lang: string }): EsepPayload {
  const p = clone(esepPayload as unknown as EsepPayload);
  p.period = { ...p.period, from: params.from, to: params.to };
  p.lang = params.lang as EsepPayload["lang"];
  const rate = params.regime === "general" ? 0 : 0.04;
  p.regime = {
    id: params.regime as EsepPayload["regime"]["id"],
    rate,
    ...(params.regime === "self_employed" ? { monthly_limit_kzt: 1297500 } : {}),
    filing: params.regime === "simplified" ? "ФНО 910.00" : params.regime === "self_employed" ? "self-employed regime" : "none",
  };
  p.computed.tax_kzt = Math.round(p.computed.income_kzt * rate);
  return p;
}

export function getEsepRun(params: { from: string; to: string; regime: string; lang: string }): EsepRun {
  const r = clone(esepReport as unknown as EsepRun);
  r.payload = getEsepPayload(params);
  if (params.regime === "general") {
    r.report.tax = { ...r.report.tax, tax_kzt: 0, regime_label: "Только учёт", explanation: "Налог не считается: выбран режим «только учёт»." };
    r.report.headline = "Декабрь: 96 000 ₸ дохода";
  } else if (params.regime === "simplified") {
    r.report.tax = { ...r.report.tax, regime_label: "ИП, упрощённая декларация 910 (4%)", explanation: "ИП на упрощённой декларации: 4% по умолчанию, маслихат может установить от 2 до 6%. Декларация 910.00 подаётся раз в полугодие." };
  }
  return r;
}

/** Simple ₸ ledger CSV (F-ESEP-5), built from the ledger fixture. */
export function ledgerCsv(): string {
  const head = "date,source,plan,pass,deal,zec,kzt,zec_usd,usd_kzt,rate_date,rate_stale,confirmations,simulated";
  const rows = getLedger().map((r) =>
    [r.at, r.source, r.plan ?? "", r.passNumber ?? "", r.dealId ?? "", r.zec, r.kzt, r.rate.zecUsd, r.rate.usdKzt, r.rate.date, r.rate.stale, r.confirmations, r.simulated]
      .map((v) => (/[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v)))
      .join(","),
  );
  return [head, ...rows].join("\n") + "\n";
}

/** Clears the simulated state (tests, "Reset demo"). */
export function resetMocks() {
  passes.clear();
  deals.clear();
}

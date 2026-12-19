// Overpay client (@overpay/sdk 0.0.2) and FakeOverpay. Owner: W-AI. Spec: research/overpay.md §5, architecture.md §8.4.
import { Client, InsufficientCredits, SpendLimitReached } from "@overpay/sdk";
import type { AiCompletion, OverpayPort } from "./ports.ts";
import { AppError } from "./common.ts";

/** The inference listing from architecture.md §8.4. */
export const AI_INFERENCE_LISTING = "7d695e95-6c9c-5a26-a685-57fec7f8bfad";

/** The part of the SDK client we use; tests pass a stub. */
export interface OverpayClientLike {
  placeAndPay(o: { listingId: string; buyerNote: object; authorizationCents: number }): Promise<{ orderId: string; amountRedeemedCents?: number | null }>;
  stream(orderId: string, onDelta: (d: string) => unknown): Promise<{ order: { fulfillment_status?: string; delivered_content?: string | null } }>;
  wallet(): { coreBalanceCents(): Promise<number> };
}

// gpt-5-mini spends part of max_tokens on hidden reasoning (128 of 186 tokens for a one-word reply on
// 2026-12-19), so the caps leave room for it; at ~0.05 ¢ per short call this stays far under the per-call cap.
// deal_terms was 1500: on the live testnet a plain English deal text used it all on reasoning twice
// and returned no JSON (0.45 ¢ for nothing), so it now has the same room as the dispute summary.
const MAX_TOKENS: Record<string, number> = { esep: 4000, deal_terms: 3000, dispute_summary: 2500 };

export function createOverpay(opts: { baseUrl: string; token: string; model: string; maxCentsPerCall: number; client?: OverpayClientLike }): OverpayPort {
  const client: OverpayClientLike = opts.client ?? (new Client({ baseUrl: opts.baseUrl, token: opts.token }) as unknown as OverpayClientLike);

  async function once(p: { system: string; user: string; kind: string }, cents: number): Promise<{ result: Record<string, unknown> | null; hold: number | null }> {
    const paid = await client.placeAndPay({
      listingId: AI_INFERENCE_LISTING,
      buyerNote: {
        model: opts.model,
        messages: [{ role: "system", content: p.system }, { role: "user", content: p.user }],
        max_tokens: MAX_TOKENS[p.kind] ?? 600,
      },
      authorizationCents: cents,
    });
    const done = await client.stream(paid.orderId, () => {});
    if (done.order.fulfillment_status !== "delivered") throw new AppError("unavailable", "AI request did not complete");
    // Checked live 2026-12-19: delivered_content is JSON { description, model, tool_calls, usage, charged_cents },
    // charged_cents fractional (0.0457). UNVERIFIED: the error form { error, reason_code, required_authorization_cents }.
    let result: Record<string, unknown> | null = null;
    try { result = JSON.parse(done.order.delivered_content ?? "{}") as Record<string, unknown>; } catch { result = null; }
    return { result, hold: paid.amountRedeemedCents ?? null };
  }

  return {
    simulated: false,
    async complete(p): Promise<AiCompletion> {
      const cap = Math.max(1, Math.min(p.maxCents, opts.maxCentsPerCall));
      try {
        let { result, hold } = await once(p, cap);
        if (result && result.error) {
          // UNVERIFIED: "authorization_too_low" with required_authorization_cents; one retry, never above our own cap.
          const need = Number(result.required_authorization_cents);
          if (result.reason_code === "authorization_too_low" && Number.isFinite(need) && need > cap && need <= opts.maxCentsPerCall) {
            ({ result, hold } = await once(p, Math.ceil(need)));
          }
        }
        if (!result || result.error || typeof result.description !== "string") throw new AppError("unavailable", "AI request was refused");
        // charged_cents is fractional; keep 4 decimals so tiny calls don't round to 0.
        const charged = Number(result.charged_cents ?? hold ?? cap);
        return {
          text: result.description,
          chargedCents: Number.isFinite(charged) ? Math.max(0, Math.round(charged * 10000) / 10000) : cap,
          model: typeof result.model === "string" ? result.model : opts.model,
          simulated: false,
        };
      } catch (e) {
        if (e instanceof AppError) throw e;
        if (e instanceof InsufficientCredits) throw new AppError("unavailable", "AI credits are empty");
        if (e instanceof SpendLimitReached) throw new AppError("unavailable", "AI spend limit reached");
        throw new AppError("unavailable", "AI is unavailable");
      }
    },
    async creditCents(): Promise<number | null> {
      try { return await client.wallet().coreBalanceCents(); } catch { return null; }
    },
  };
}

/** DEMO_MODE and CI: deterministic answers shaped like the real ones, chargedCents 0, simulated = true. */
export function createFakeOverpay(): OverpayPort {
  return {
    simulated: true,
    async complete(p): Promise<AiCompletion> {
      let text = "{}";
      if (p.kind === "esep") text = fakeEsepAnswer(p.user);
      else if (p.kind === "deal_terms") text = fakeTermsAnswer(p.user);
      return { text, chargedCents: 0, model: "fake-overpay", simulated: true };
    },
    async creditCents() { return 5000; },
  };
}

// ---------------------------------------------------------------- FakeOverpay answers

type Lang = "ru" | "en" | "kk";
const T = {
  headline: { ru: (k: string) => `Доход за период: ${k} ₸`, en: (k: string) => `Income for the period: ${k} KZT`, kk: (k: string) => `Кезең табысы: ${k} ₸` },
  summary: {
    ru: (k: string, n: number, a: number, r: number) => `За период получено ${k} ₸. Платежей: ${n}, из них новых подписок: ${a}, продлений: ${r}.`,
    en: (k: string, n: number, a: number, r: number) => `You received ${k} KZT over the period (${n} payments: ${a} new, ${r} renewals).`,
    kk: (k: string, n: number, a: number, r: number) => `Кезеңде ${k} ₸ алынды (${n} төлем: ${a} жаңа, ${r} жаңарту).`,
  },
  taxExp: {
    ru: (t: string, l: string) => `Налог по режиму «${l}»: ${t} ₸. Это черновик для бухгалтера.`,
    en: (t: string, l: string) => `Tax under "${l}": ${t} KZT. This is a draft for your accountant.`,
    kk: (t: string, l: string) => `«${l}» режимі бойынша салық: ${t} ₸. Бұл бухгалтерге арналған жоба.`,
  },
  testnet: { ru: "Тестовая сеть: суммы в тенге условные.", en: "Testnet: tenge values are illustrative.", kk: "Тест желісі: теңге сомалары шартты." },
  flag: { ru: "Проверьте отмеченные ограничения с бухгалтером.", en: "Check the flagged limits with your accountant.", kk: "Белгіленген шектеулерді бухгалтермен тексеріңіз." },
  next: { ru: "Покажите отчёт бухгалтеру.", en: "Show this report to your accountant.", kk: "Есепті бухгалтерге көрсетіңіз." },
  disclaimer: { ru: "Черновик для бухгалтера, не налоговая консультация.", en: "Draft for your accountant, not tax advice.", kk: "Бухгалтерге арналған жоба, салық кеңесі емес." },
};

function fmtNum(n: number): string { return Number.isInteger(n) ? String(n) : n.toFixed(2); }

/** Builds a valid Esep report from the payload in the user message, copying the numbers (so the code's check passes). */
function fakeEsepAnswer(user: string): string {
  const first = user.split("\n\n")[0] ?? "{}";
  let pl: any = {};
  try { pl = JSON.parse(first); } catch { pl = {}; }
  const lang: Lang = pl.lang === "en" || pl.lang === "kk" ? pl.lang : "ru";
  const c = pl.computed ?? {};
  const income = Number(c.income_kzt ?? 0), tax = Number(c.tax_kzt ?? 0);
  const label = String(pl.regime?.label ?? pl.regime?.id ?? "");
  const flags: { level: "info" | "warn"; text: string }[] = [];
  for (const f of (c.flags ?? []) as string[]) flags.push({ level: f === "testnet_valuation" || f === "stale_rate" ? "info" : "warn", text: f === "testnet_valuation" ? T.testnet[lang] : `${f}: ${T.flag[lang]}` });
  return JSON.stringify({
    headline: T.headline[lang](fmtNum(income)),
    summary: T.summary[lang](fmtNum(income), Number(c.payments ?? 0), Number(c.new_passes ?? 0), Number(c.renewals ?? 0)),
    highlights: ((pl.by_plan ?? []) as any[]).slice(0, 5).map((r) => `${r.plan}: ${fmtNum(Number(r.income_kzt))} ${lang === "en" ? "KZT" : "₸"}`),
    tax: { base_kzt: income, tax_kzt: tax, regime_label: label, explanation: T.taxExp[lang](fmtNum(tax), label) },
    flags: flags.slice(0, 6),
    next_steps: [T.next[lang]],
    disclaimer: T.disclaimer[lang],
  });
}

/** Parses a price, an @channel and a simple deadline out of the free text in the user message. */
function fakeTermsAnswer(user: string): string {
  let inp: any = {};
  try { inp = JSON.parse(user.split("\n\n")[0] ?? "{}"); } catch { inp = {}; }
  const text = String(inp.text ?? "");
  const lang: Lang = inp.lang === "en" || inp.lang === "kk" ? inp.lang : "ru";
  const price = /(\d+(?:[.,]\d+)?)\s*(?:zec|taz|зек|ZEC|TAZ)/i.exec(text) ?? /(?:за|for|price|цена)\s*(\d+(?:[.,]\d+)?)/i.exec(text);
  const chan = /@[A-Za-z0-9_]{5,32}/.exec(text);
  const missing: string[] = [];
  const Q = {
    price: { ru: "Какая цена в ZEC?", en: "What is the price in ZEC?", kk: "ZEC бағасы қанша?" },
    deadline: { ru: "До какого времени передать?", en: "By when should it be delivered?", kk: "Қашанға дейін тапсыру керек?" },
    asset: { ru: "Какой канал (@имя)?", en: "Which channel (@name)?", kk: "Қай арна (@аты)?" },
  };
  const kind = chan ? "tg_channel" : "service";
  const todayIso = String(inp.today ?? "2026-12-19T15:00:00+05:00");
  const base = todayIso.slice(0, 10);
  let deadline: string | null = null;
  const hm = /(?:до|by|before|до\s*)\s*(\d{1,2})[:.](\d{2})/i.exec(text);
  const dayShift = /(tomorrow|завтра|ертең)/i.test(text) ? 1 : /(today|сегодня|бүгін)/i.test(text) ? 0 : hm ? 0 : null;
  if (dayShift !== null) {
    const d = new Date(`${base}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + dayShift);
    const hh = hm ? hm[1]!.padStart(2, "0") : "20";
    const mm = hm ? hm[2]! : "00";
    deadline = `${d.toISOString().slice(0, 10)}T${hh}:${mm}:00+05:00`;
  }
  if (!price) missing.push(Q.price[lang]);
  if (!deadline) missing.push(Q.deadline[lang]);
  return JSON.stringify({
    kind,
    asset_ref: chan ? chan[0] : null,
    what: text.slice(0, 160) || null,
    price_zec: price ? price[1]!.replace(",", ".") : null,
    deliver_by: deadline,
    acceptance: kind === "tg_channel" ? "bot_owner_check" : "buyer_confirms",
    missing,
    lang,
  });
}

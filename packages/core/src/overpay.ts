// Overpay client (@overpay/sdk 0.0.2) and FakeOverpay. Owner: W-AI. Spec: research/overpay.md §5, architecture.md §8.4.
import { Client, InsufficientCredits, SpendLimitReached } from "@overpay/sdk";
import type { AiCompletion, OverpayPort } from "./ports.ts";
import { AppError } from "./common.ts";
import { flagText, formatKztText, incomeName, ledgerOnlyText } from "./tax-kz.ts";

/** The inference listing from architecture.md §8.4. */
export const AI_INFERENCE_LISTING = "7d695e95-6c9c-5a26-a685-57fec7f8bfad";

/** The part of the SDK client we use; tests pass a stub. */
export interface OverpayClientLike {
  placeAndPay(o: { listingId: string; buyerNote: object; authorizationCents: number }): Promise<{ orderId: string; amountRedeemedCents?: number | null }>;
  stream(orderId: string, onDelta: (d: string) => unknown): Promise<{ order: { fulfillment_status?: string; delivered_content?: string | null } }>;
  wallet(): { coreBalanceCents(): Promise<number> };
}

/** Tokens of one call, from the delivered `usage` (the listing calls it "your receipt"). Null where Overpay gave nothing. */
export interface AiUsage {
  promptTokens: number | null;
  completionTokens: number | null;   // includes hidden reasoning tokens
  reasoningTokens: number | null;
  totalTokens: number | null;
  maxTokens: number | null;          // the max_tokens we asked for, to spot a cut-off answer
}

/** What createOverpay returns: AiCompletion plus the tokens. ports.ts keeps AiCompletion small; read it with usageOf(). */
export type AiCompletionWithUsage = AiCompletion & { usage?: AiUsage; toolCalls?: AiToolCall[] };

/** One AI request; `maxTokens` overrides the per-kind cap (esep.ts asks for more after a cut-off answer). */
export type AiRequest = Parameters<OverpayPort["complete"]>[0] & {
  maxTokens?: number;
  /** Another model of the same listing than OVERPAY_MODEL (the assistant's smaller one). */
  model?: string;
  /** Earlier turns, between the system and the user message. */
  history?: AiTurn[];
  /** Functions the model may call; read the calls with toolCallsOf(). */
  tools?: AiTool[];
};
export interface AiTurn { role: "user" | "assistant"; content: string }
export interface AiTool { type: "function"; function: { name: string; description: string; parameters: Record<string, unknown> } }
export interface AiToolCall { name: string; args: Record<string, unknown> }

/** The listing's delivered `tool_calls` ([{ function: { name, arguments: "<json>" } }]); anything malformed is left out. */
export function parseToolCalls(raw: unknown): AiToolCall[] {
  if (!Array.isArray(raw)) return [];
  const out: AiToolCall[] = [];
  for (const c of raw as { name?: unknown; arguments?: unknown; input?: unknown; function?: { name?: unknown; arguments?: unknown } }[]) {
    const name = c?.function?.name ?? c?.name;
    let args = c?.function?.arguments ?? c?.arguments ?? c?.input ?? {};
    if (typeof args === "string") { try { args = JSON.parse(args || "{}") as object; } catch { continue; } }
    if (typeof name === "string" && args && typeof args === "object" && !Array.isArray(args)) out.push({ name, args: args as Record<string, unknown> });
  }
  return out;
}

export function toolCallsOf(out: AiCompletion): AiToolCall[] {
  return (out as AiCompletionWithUsage).toolCalls ?? [];
}

export function usageOf(out: AiCompletion): AiUsage | null {
  return (out as AiCompletionWithUsage).usage ?? null;
}

/** True when the answer is empty or used every token it was allowed: hidden reasoning ate the budget. */
export function looksCutOff(out: AiCompletion): boolean {
  if (!out.text.trim()) return true;
  const u = usageOf(out);
  return !!(u && u.completionTokens !== null && u.maxTokens !== null && u.completionTokens >= u.maxTokens);
}

/** Sums usage over several calls (retries), null fields stay null only when every call had null. */
export function addUsage(a: AiUsage | null, b: AiUsage | null): AiUsage | null {
  if (!a) return b;
  if (!b) return a;
  const add = (x: number | null, y: number | null) => (x === null && y === null ? null : (x ?? 0) + (y ?? 0));
  return { promptTokens: add(a.promptTokens, b.promptTokens), completionTokens: add(a.completionTokens, b.completionTokens),
    reasoningTokens: add(a.reasoningTokens, b.reasoningTokens), totalTokens: add(a.totalTokens, b.totalTokens), maxTokens: b.maxTokens };
}

const tok = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.round(v) : null);

/** Reads OpenAI-style (prompt_tokens …) or Anthropic-style (input_tokens …) usage; anything else gives nulls. */
export function parseUsage(raw: unknown, maxTokens: number | null): AiUsage | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const u = raw as Record<string, unknown>;
  const det = (k: string) => (u[k] && typeof u[k] === "object" ? (u[k] as Record<string, unknown>) : {});
  const promptTokens = tok(u.prompt_tokens) ?? tok(u.input_tokens);
  const completionTokens = tok(u.completion_tokens) ?? tok(u.output_tokens);
  const reasoningTokens = tok(det("completion_tokens_details").reasoning_tokens) ?? tok(det("output_tokens_details").reasoning_tokens) ?? tok(u.reasoning_tokens);
  const totalTokens = tok(u.total_tokens) ?? (promptTokens !== null && completionTokens !== null ? promptTokens + completionTokens : null);
  return { promptTokens, completionTokens, reasoningTokens, totalTokens, maxTokens };
}

// gpt-5-mini spends part of max_tokens on hidden reasoning (128 of 186 tokens for a one-word reply on
// 2026-12-19), and the inference listing's buyer_note_schema has no reasoning-effort or response-format field
// (checked against the public listing JSON 2026-12-19), so the only lever is room. At gpt-5-mini's rate card
// (output 200 ¢/Mtok + 20%) 8000 tokens cost at most 1.92 ¢, under the 5 ¢ per-call authorization. UNVERIFIED how
// Overpay treats a max_tokens the authorization would not cover: research/overpay.md §5 says a too-low
// authorization is refused with authorization_too_low, so keep MAX_TOKENS × rate under OVERPAY_MAX_CENTS_PER_CALL.
// Live runs used ~2,400 (Esep) and ~1,400 (terms card); the first terms card was cut off at 1500, and the first
// Esep run probably at 900 (its answer was not logged).
export const MAX_TOKENS: Record<string, number> = { esep: 8000, deal_terms: 4000, dispute_summary: 2500, assistant: 800 };
const MAX_TOKENS_CEILING = 16_000;

/** What a paid order said about the key: Core balance and the developer key's spend allowance. UNVERIFIED field names
 * (overpay.md §4: "every order paid from credits carries balance_cents, allowance_left_cents and resets_at"). */
export interface PaymentReading { balanceCents: number | null; allowanceLeftCents: number | null; resetsAt: string | null; at: number }

let lastReading: PaymentReading | null = null;
/** The newest PaymentReading this process saw (credits.ts shows it). */
export function lastPaymentReading(): PaymentReading | null { return lastReading; }
/** Tests only. */
export function resetPaymentReading(): void { lastReading = null; }

const cents = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && /^-?\d+(\.\d+)?$/.test(v) ? Number(v) : null);

/** Picks the balance fields out of an orders response or a 402 body, wherever they sit; null when there are none. */
export function readPayment(body: unknown, now = Date.now()): PaymentReading | null {
  if (!body || typeof body !== "object") return null;
  const b = body as Record<string, unknown>;
  const spots = [b.payment, b, b.data, (b.data as Record<string, unknown> | undefined)?.payment, b.error && typeof b.error === "object" ? b.error : null]
    .filter((x): x is Record<string, unknown> => !!x && typeof x === "object");
  let balanceCents: number | null = null, allowanceLeftCents: number | null = null, resetsAt: string | null = null;
  for (const s of spots) {
    balanceCents ??= cents(s.balance_cents) ?? cents(s.credit_balance_cents);
    allowanceLeftCents ??= cents(s.allowance_left_cents) ?? cents(s.remaining_cents);
    resetsAt ??= typeof s.resets_at === "string" ? s.resets_at.slice(0, 40) : null;
  }
  if (balanceCents === null && allowanceLeftCents === null) return null;
  return { balanceCents, allowanceLeftCents, resetsAt, at: Math.floor(now / 1000) };
}

/** fetch that also reads the balance fields of every order this client places. Never changes the response. */
function meteredFetch(base: typeof fetch, onPayment: (r: PaymentReading) => void): typeof fetch {
  return async (input, init) => {
    const res = await base(input, init);
    try {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      const method = (init?.method ?? (typeof input === "object" && "method" in input ? input.method : "GET")).toUpperCase();
      if (method === "POST" && /\/api\/v1\/orders(?:\?|$)/.test(url)) {
        void res.clone().json().then((j) => { const r = readPayment(j); if (r) onPayment(r); }, () => {});
      }
    } catch { /* metering is best effort */ }
    return res;
  };
}

export function createOverpay(opts: {
  baseUrl: string; token: string; model: string; maxCentsPerCall: number; client?: OverpayClientLike;
  /** Extra buyer_note fields for experiments (scripts/esep-live-runs.ts). Never overrides model, messages or max_tokens. */
  noteExtra?: Record<string, unknown>;
  /** Called with the balance fields of each paid order; default: kept for lastPaymentReading(). */
  onPayment?: (r: PaymentReading) => void;
}): OverpayPort {
  const onPayment = opts.onPayment ?? ((r: PaymentReading) => { lastReading = r; });
  const client: OverpayClientLike = opts.client
    ?? (new Client({ baseUrl: opts.baseUrl, token: opts.token, fetch: meteredFetch(globalThis.fetch.bind(globalThis), onPayment) }) as unknown as OverpayClientLike);

  async function once(p: AiRequest, cents: number, maxTokens: number): Promise<{ result: Record<string, unknown> | null; hold: number | null }> {
    const paid = await client.placeAndPay({
      listingId: AI_INFERENCE_LISTING,
      buyerNote: {
        ...(opts.noteExtra ?? {}),
        model: p.model ?? opts.model,
        messages: [{ role: "system", content: p.system }, ...(p.history ?? []), { role: "user", content: p.user }],
        max_tokens: maxTokens,
        ...(p.tools?.length ? { tools: p.tools, tool_choice: "auto" } : {}),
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
    async complete(p: AiRequest): Promise<AiCompletion> {
      const cap = Math.max(1, Math.min(p.maxCents, opts.maxCentsPerCall));
      const asked = Number.isInteger(p.maxTokens) && p.maxTokens! > 0 ? Math.min(p.maxTokens!, MAX_TOKENS_CEILING) : null;
      const maxTokens = asked ?? MAX_TOKENS[p.kind] ?? 600;
      try {
        let { result, hold } = await once(p, cap, maxTokens);
        if (result && result.error) {
          // UNVERIFIED: "authorization_too_low" with required_authorization_cents; one retry, never above our own cap.
          const need = Number(result.required_authorization_cents);
          if (result.reason_code === "authorization_too_low" && Number.isFinite(need) && need > cap && need <= opts.maxCentsPerCall) {
            ({ result, hold } = await once(p, Math.ceil(need), maxTokens));
          }
        }
        // A turn that only calls tools may come without text.
        const toolCalls = p.tools?.length ? parseToolCalls(result?.tool_calls) : [];
        if (result && toolCalls.length && typeof result.description !== "string") result.description = "";
        if (!result || result.error || typeof result.description !== "string") throw new AppError("unavailable", "AI request was refused");
        // charged_cents is fractional; keep 4 decimals so tiny calls don't round to 0.
        const charged = Number(result.charged_cents ?? hold ?? cap);
        const out: AiCompletionWithUsage = {
          text: result.description as string,
          chargedCents: Number.isFinite(charged) ? Math.max(0, Math.round(charged * 10000) / 10000) : cap,
          model: typeof result.model === "string" ? result.model : (p.model ?? opts.model),
          simulated: false,
          ...(toolCalls.length ? { toolCalls } : {}),
        };
        const usage = parseUsage(result.usage, maxTokens);
        if (usage) out.usage = usage;
        return out;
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
// Amounts arrive formatted with their "₸" (formatKztText: "2 121 273,59 ₸", as the web shows them).
const T = {
  headline: { ru: (k: string) => `Доход за период: ${k}`, en: (k: string) => `Income for the period: ${k}`, kk: (k: string) => `Кезең табысы: ${k}` },
  summary: {
    ru: (k: string, n: number, a: number, r: number) => `За период получено ${k}. Платежей: ${n}, из них новых подписок: ${a}, продлений: ${r}.`,
    en: (k: string, n: number, a: number, r: number) => `You received ${k} over the period (${n} payments: ${a} new, ${r} renewals).`,
    kk: (k: string, n: number, a: number, r: number) => `Кезеңде ${k} алынды (${n} төлем: ${a} жаңа, ${r} ұзарту).`, // KK: proofread
  },
  // An uploaded list (reports.ts) has no pass data: no new members or renewals to count.
  summaryList: {
    ru: (k: string, n: number) => `За период получено ${k}. Платежей: ${n}.`,
    en: (k: string, n: number) => `You received ${k} over the period (${n} payments).`,
    kk: (k: string, n: number) => `Кезеңде ${k} алынды (${n} төлем).`,
  },
  taxExp: {
    ru: (t: string, l: string) => `Налог по режиму «${l}»: ${t}. Это черновик для бухгалтера.`,
    en: (t: string, l: string) => `Tax under "${l}": ${t}. This is a draft for your accountant.`,
    kk: (t: string, l: string) => `«${l}» режимі бойынша салық: ${t}. Бұл бухгалтерге арналған жоба.`,
  },
  // Regime "general" (ledger only): no tax is computed, so no amount is written (tax-kz.ts ledgerOnlyText).
  draft: { ru: "Это черновик для бухгалтера.", en: "This is a draft for your accountant.", kk: "Бұл бухгалтерге арналған жоба." },
  next: { ru: "Покажите отчёт бухгалтеру.", en: "Show this report to your accountant.", kk: "Есепті бухгалтерге көрсетіңіз." },
  disclaimer: { ru: "Черновик для бухгалтера, не налоговая консультация.", en: "Draft for your accountant, not tax advice.", kk: "Бухгалтерге арналған жоба, салық кеңесі емес." },
};

/** Builds a valid Esep report from the payload in the user message, copying the numbers (so the code's check passes). */
function fakeEsepAnswer(user: string): string {
  const first = user.split("\n\n")[0] ?? "{}";
  let pl: any = {};
  try { pl = JSON.parse(first); } catch { pl = {}; }
  const lang: Lang = pl.lang === "en" || pl.lang === "kk" ? pl.lang : "ru";
  const c = pl.computed ?? {};
  const income = Number(c.income_kzt ?? 0), tax = Number(c.tax_kzt ?? 0);
  const label = String(pl.regime?.label ?? pl.regime?.id ?? "");
  const limit = typeof pl.regime?.monthly_limit_kzt === "number" ? pl.regime.monthly_limit_kzt : null;
  const flags: { level: "info" | "warn"; text: string }[] = [];
  for (const f of (c.flags ?? []) as string[]) flags.push({ level: f === "testnet_valuation" || f === "stale_rate" ? "info" : "warn", text: flagText(f, lang, limit) });
  return JSON.stringify({
    headline: T.headline[lang](formatKztText(income)),
    summary: c.new_passes === undefined
      ? T.summaryList[lang](formatKztText(income), Number(c.payments ?? 0))
      : T.summary[lang](formatKztText(income), Number(c.payments ?? 0), Number(c.new_passes ?? 0), Number(c.renewals ?? 0)),
    highlights: ((pl.by_plan ?? []) as any[]).slice(0, 5).map((r) => `${incomeName(String(r.plan), lang)}: ${formatKztText(Number(r.income_kzt))}`),
    tax: {
      base_kzt: income, tax_kzt: tax, regime_label: label,
      explanation: pl.regime?.id === "general" ? `${ledgerOnlyText(lang)} ${T.draft[lang]}` : T.taxExp[lang](formatKztText(tax), label),
    },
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
  // "username" with no channel or group in the text: a personal username; "channel @x with its username" stays a channel.
  const personal = /username|юзернейм|никнейм|пайдаланушы аты/i.test(text) && !/channel|group|канал|групп|арна/i.test(text);
  const kind = chan ? (personal ? "tg_username" : "tg_channel") : "service";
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
    acceptance: kind === "tg_channel" ? "bot_owner_check" : kind === "tg_username" ? "bot_username_check" : "buyer_confirms",
    missing,
    lang,
  });
}

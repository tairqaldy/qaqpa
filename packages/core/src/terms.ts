// AI terms card for deals: free text → structured terms, validated. Owner: W-AI. Spec: ai-and-tax.md §9, deals.md §12.
import { z } from "zod";
import type { Ctx } from "./ports.ts";
import type { DealKind, DealRole } from "./dto.ts";
import { AppError, sha256 } from "./common.ts";
import { all, kvGet, kvSet, one, run } from "./db.ts";
import { almatyDate, zecToZat } from "./money.ts";
import { secretKind } from "./seed-phrase.ts";
import { t } from "./texts.ts";
import { minDeadlineSec } from "./deals.ts";
import { addUsage, looksCutOff, MAX_TOKENS, usageOf, type AiRequest, type AiUsage } from "./overpay.ts";

export interface TermsDraft {
  kind: DealKind | null;
  assetRef: string | null;
  what: string | null;
  priceZat: number | null;
  deliverBy: number | null;      // Unix seconds
  acceptance: "bot_owner_check" | "buyer_confirms" | "bot_username_check" | null;
  missing: string[];             // questions to ask; empty = ready to confirm
  costCents: number;
  simulated: boolean;
  /** Tokens over this draft's AI calls (Overpay's usage report); null for FakeOverpay. */
  usage: AiUsage | null;
  /** The ai_runs row of this draft; recordDealAiRuns links it to the deal it led to. */
  aiRunId: number;
  /** The AI could not be reached, so the terms were read from the text without it (localTerms); the user checks the card. */
  offline?: boolean;
}

/** Kinds the card accepts. */
const KINDS: DealKind[] = ["tg_channel", "tg_username", "service"];
const MAX_DELIVER_SEC = 14 * 86_400;

const Raw = z.object({
  kind: z.string().nullish(),
  asset_ref: z.string().nullish(),
  what: z.string().nullish(),
  price_zec: z.union([z.string(), z.number()]).nullish(),
  deliver_by: z.string().nullish(),
  acceptance: z.string().nullish(),
  missing: z.array(z.string()).nullish(),
});

const SYSTEM = `You extract deal terms for an escrow service. Never invent a price, a date or a username.
If one is missing in the user's text, set its field to null and put a one-line question in "missing", in the user's language ("lang": ru, en or kk).
Allowed kinds: tg_channel (a Telegram channel changes hands), tg_username (a personal @username, with no channel or group, moves to the buyer's account), service (work is delivered). Dates are Asia/Almaty (UTC+5); "today" is given in the input.
Reply with JSON only: {"kind","asset_ref","what","price_zec","deliver_by","acceptance","missing"}.
"price_zec" is a decimal string copied from the text; "deliver_by" is ISO 8601 with +05:00; "acceptance" is bot_owner_check for tg_channel, bot_username_check for tg_username and buyer_confirms for service.`;

type Lang = "ru" | "en" | "kk";
const Q: Record<string, Record<Lang, string>> = {
  kind: { ru: "Что продаётся: канал, юзернейм или услуга?", en: "What is being sold: a channel, a username or a service?", kk: "Не сатылады: арна ма, юзернейм бе, қызмет пе?" },
  asset: { ru: "Какой канал (@имя)?", en: "Which channel (@name)?", kk: "Қай арна (@аты)?" },
  username: { ru: "Какой юзернейм (@имя)?", en: "Which username (@name)?", kk: "Қай юзернейм (@аты)?" }, // KK: proofread
  what: { ru: "Что именно передаётся?", en: "What exactly is delivered?", kk: "Нақты не тапсырылады?" },
  price: { ru: "Какая цена в ZEC?", en: "What is the price in ZEC?", kk: "ZEC бағасы қанша?" },
  // {h}: the earliest deadline in hours (deals.ts minDeadlineSec: time to pay, then time to deliver). KK: proofread
  deadline: { ru: "До какого срока? Не раньше чем через {h} ч (время на оплату и передачу) и не позже чем через 14 дней.", en: "By when? At least {h} hours from now (time to pay, then to deliver) and 14 days at most.", kk: "Қашанға дейін? Кемінде {h} сағаттан кейін (төлеуге және тапсыруға уақыт) және 14 күннен аспайды." },
};

function almatyIso(sec: number): string {
  return new Date((sec + 5 * 3600) * 1000).toISOString().slice(0, 19) + "+05:00";
}

function extractJson(text: string): unknown {
  try { return JSON.parse(text); } catch { /* try the first {…} block */ }
  const a = text.indexOf("{"), b = text.lastIndexOf("}");
  if (a < 0 || b <= a) return null;
  try { return JSON.parse(text.slice(a, b + 1)); } catch { return null; }
}

/** Every number the user typed, as zat where it parses as a ZEC amount ("0,05" and "0.05" are the same). */
function typedAmounts(text: string): Set<number> {
  const out = new Set<number>();
  for (const m of text.matchAll(/\d+(?:[.,]\d+)?/g)) {
    try { out.add(zecToZat(m[0].replace(",", "."))); } catch { /* not a ZEC amount */ }
  }
  return out;
}

const TOMORROW = /(?<![\p{L}\d_])(tomorrow|завтра|ертең)(?![\p{L}\d_])/iu;
const CHANNEL = /(channel|канал|арна)/iu;

/**
 * Terms read from the text without the AI, for when Overpay cannot serve the request: a price written as
 * "0.05 ZEC", a deadline as "by 21:00" (today in Almaty, tomorrow if that time has passed or the text says
 * tomorrow) or "in 3 days" / "3 дня" / "3 күн", and an @name for a channel. The result goes through the same
 * checks as the AI's answer (the price must be a number the user typed, the deadline in range), and whatever is
 * missing is asked, as with the AI.
 */
export function localTerms(text: string, now: number): z.infer<typeof Raw> {
  const price = /(\d+(?:[.,]\d+)?)\s*(?:zec|taz)\b/iu.exec(text);
  const ref = /@[A-Za-z0-9_]{5,32}/.exec(text)?.[0] ?? null;
  const kind = CHANNEL.test(text) ? "tg_channel" : "service";
  let deliverBy: number | null = null;
  const hm = /(?<![\d.,])(\d{1,2}):(\d{2})(?!\d)/.exec(text);
  const days = /(\d{1,2})\s*(?:days?|дн(?:я|ей|ь)?|күн)/iu.exec(text);
  if (hm && Number(hm[1]) < 24 && Number(hm[2]) < 60) {
    const dayStart = Math.floor((now + 5 * 3600) / 86_400) * 86_400 - 5 * 3600;
    deliverBy = dayStart + Number(hm[1]) * 3600 + Number(hm[2]) * 60;
    if (TOMORROW.test(text) || deliverBy <= now) deliverBy += 86_400;
  } else if (days && Number(days[1]) > 0) {
    deliverBy = Math.ceil((now + Number(days[1]) * 86_400) / 3600) * 3600;
  } else if (TOMORROW.test(text)) {
    deliverBy = Math.ceil((now + 86_400) / 3600) * 3600;
  }
  const what = text
    .replace(/\s*(?:for|за|по)?\s*\d+(?:[.,]\d+)?\s*(?:zec|taz)\b/giu, "")
    .replace(/[,;]?\s*(?:(?<!\p{L})(?:delivered|deliver|handover|done|сдать|сдам|передача|передам|готово|тапсыру)\s+)?(?:(?<!\p{L})(?:by|until|до|к)\s+)?(?:(?<!\p{L})(?:tomorrow|завтра|ертең)\s+)?(?:(?<!\p{L})(?:at|в)\s+)?\d{1,2}:\d{2}/giu, "")
    .replace(/[,;]?\s*(?:(?<!\p{L})(?:in|за|через)\s+)?\d{1,2}\s*(?:days?|дн(?:я|ей|ь)?|күн)(?!\p{L})/giu, "")
    .replace(/\s+/g, " ").replace(/^[\s,;:.-]+|[\s,;:.-]+$/g, "").slice(0, 200);
  return {
    kind, asset_ref: ref, what: what || null, price_zec: price ? price[1] : null,
    deliver_by: deliverBy === null ? null : almatyIso(deliverBy),
    acceptance: kind === "tg_channel" ? "bot_owner_check" : "buyer_confirms", missing: [],
  };
}

/** AI spend of every kind (Esep, deal terms, the assistant) recorded in ai_runs over the last hour, in cents. */
export function aiCentsLastHour(ctx: Ctx, now: number): number {
  return one<{ s: number | null }>(ctx.db, "SELECT SUM(cost_cents) AS s FROM ai_runs WHERE created_at > ?", now - 3600)?.s ?? 0;
}

/**
 * The earliest deadline a draft takes, from now: createDeal's minimum (deals.ts minDeadlineSec, 3 hours by default) plus
 * DRAFT_DEADLINE_MARGIN_SEC, rounded up to whole hours (4 by default), so a deadline confirmed on the card still passes
 * createDeal when the address comes some minutes later. A slower answer is sent back to the deadline question (handlers.ts).
 */
export const DRAFT_DEADLINE_MARGIN_SEC = 15 * 60;
export const draftMinDeadlineSec = (ctx: Ctx): number => Math.ceil((minDeadlineSec(ctx) + DRAFT_DEADLINE_MARGIN_SEC) / 3600) * 3600;

/**
 * The price must equal a number the user typed; deliver_by in the future and ≤ 14 days; @username format; caps.
 * A text that seems to hold a seed phrase, a private key or a token is refused whole, before any AI call or record:
 * nothing is cut out and sent on.
 * Refused with rate_limited (no AI call) once the whole server has spent AI_MAX_CENTS_PER_HOUR in the last hour.
 */
export async function draftDealTerms(ctx: Ctx, p: { text: string; role: DealRole; lang: "ru" | "en" | "kk" }): Promise<TermsDraft> {
  // The whole text, before the cut below: a phrase lying across the cut must not go out in part.
  const secret = secretKind(p.text);
  if (secret) throw new AppError("invalid", t(p.lang, secret === "seed" ? "deal.seed" : "deal.key"));
  const text = p.text.trim().slice(0, 1000);
  if (!text) throw new AppError("invalid", "Describe the deal first");
  const now = ctx.clock.now();
  if (aiCentsLastHour(ctx, now) >= ctx.cfg.AI_MAX_CENTS_PER_HOUR) throw new AppError("rate_limited", t(p.lang, "deal.ai_cap_hour"));
  const user = JSON.stringify({ text, role: p.role, today: almatyIso(now), network: ctx.cfg.NETWORK, kinds: KINDS, lang: p.lang });

  let cost = 0, simulated = ctx.ai.simulated, model: string | null = null, usage: AiUsage | null = null, cutOff = false;
  let raw: z.infer<typeof Raw> | null = null;
  let offline = false;
  const record = (stored: unknown, ok: boolean): number => run(ctx.db,
    "INSERT INTO ai_runs(kind, lang, model, payload_sha256, output_json, cost_cents, simulated, ok, created_at) VALUES ('deal_terms',?,?,?,?,?,?,?,?)",
    p.lang, model, sha256(user), JSON.stringify(stored), cost, simulated ? 1 : 0, ok ? 1 : 0, now).lastId;
  for (let attempt = 0; attempt < 2 && !raw; attempt++) {
    // A cut-off answer (hidden reasoning used every token) is asked again with twice the room, not the same cap.
    const req: AiRequest = {
      kind: "deal_terms", system: SYSTEM, user: attempt === 0 ? user : `${user}\n\nReply with JSON only.`, maxCents: ctx.cfg.OVERPAY_MAX_CENTS_PER_CALL,
      ...(cutOff ? { maxTokens: 2 * (MAX_TOKENS.deal_terms ?? 4000) } : {}),
    };
    let out: Awaited<ReturnType<typeof ctx.ai.complete>>;
    try {
      out = await ctx.ai.complete(req);
    } catch (e) {
      const err = e instanceof AppError ? e : new AppError("unavailable", "AI is unavailable");
      // The first draft was paid for: record its cost and tokens (the hourly cap and the credits tile count it).
      if (attempt > 0) record({ error: err.code, usage }, false);
      if (err.code === "rate_limited") throw err;
      // The AI is down (Overpay "upstream_unavailable", no credit, a timeout): read the terms without it.
      raw = localTerms(text, now); offline = true;
      break;
    }
    cost += out.chargedCents; simulated = out.simulated; model = out.model;
    usage = addUsage(usage, usageOf(out));
    cutOff = looksCutOff(out);
    const parsed = Raw.safeParse(extractJson(out.text));
    if (parsed.success) raw = parsed.data;
  }

  let draft: TermsDraft;
  if (!raw) {
    draft = { kind: null, assetRef: null, what: null, priceZat: null, deliverBy: null, acceptance: null, missing: Object.entries(Q).filter(([k]) => k !== "username").map(([, q]) => q[p.lang]), costCents: cost, simulated, usage, aiRunId: 0 };
  } else {
    const kind = KINDS.find((k) => k === raw!.kind) ?? null;

    let assetRef: string | null = null;
    const ref = raw.asset_ref?.trim();
    if ((kind === "tg_channel" || kind === "tg_username") && ref && /^@[A-Za-z0-9_]{5,32}$/.test(ref) && text.toLowerCase().includes(ref.toLowerCase())) assetRef = ref;

    let priceZat: number | null = null;
    if (raw.price_zec !== null && raw.price_zec !== undefined) {
      const s = String(raw.price_zec).trim().replace(/\s*(zec|taz)\s*$/i, "").replace(",", ".");
      try {
        const z = zecToZat(s);
        if (z > 0 && z <= ctx.cfg.ESCROW_MAX_DEAL_ZAT && typedAmounts(text).has(z)) priceZat = z;
      } catch { /* invalid amount */ }
    }

    let deliverBy: number | null = null;
    if (raw.deliver_by && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(raw.deliver_by) && /(Z|[+-]\d{2}:?\d{2})$/.test(raw.deliver_by)) {
      const t = Date.parse(raw.deliver_by);
      if (Number.isFinite(t)) {
        const sec = Math.floor(t / 1000);
        // MONEY-1: createDeal refuses a nearer deadline, so the card asks for another one instead.
        if (sec >= now + draftMinDeadlineSec(ctx) && sec <= now + MAX_DELIVER_SEC) deliverBy = sec;
      }
    }

    const what = raw.what?.trim().slice(0, 200) || null;
    const acceptance = kind === "tg_channel" ? "bot_owner_check" : kind === "tg_username" ? "bot_username_check" : kind === "service" ? "buyer_confirms" : null;

    const missing: string[] = [];
    if (!kind) missing.push(Q.kind![p.lang]);
    if (kind === "tg_channel" && !assetRef) missing.push(Q.asset![p.lang]);
    if (kind === "tg_username" && !assetRef) missing.push(Q.username![p.lang]);
    if (!what) missing.push(Q.what![p.lang]);
    if (priceZat === null) missing.push(Q.price![p.lang]);
    if (deliverBy === null) missing.push(Q.deadline![p.lang].replace("{h}", String(draftMinDeadlineSec(ctx) / 3600)));
    // Fields are fine but the model still has questions: keep them, so Accept stays hidden.
    if (missing.length === 0) for (const q of raw.missing ?? []) { const t = q.trim().slice(0, 160); if (t) missing.push(t); }

    draft = { kind, assetRef, what, priceZat, deliverBy, acceptance, missing: missing.slice(0, 5), costCents: cost, simulated, usage, aiRunId: 0 };
  }

  // No AI call answered, so there is no ai_runs row for this draft (a paid first attempt was recorded above).
  if (offline) return { ...draft, offline: true };
  const { aiRunId: _id, ...stored } = draft;
  draft.aiRunId = record(stored, !!raw);
  return draft;
}

// ---------------------------------------------------------------- AI cost per deal (G9a)
// A terms card takes one or more drafts (each an ai_runs row) before the deal exists. The bot keeps each draft's
// aiRunId in its conversation state (memory only, nothing about the user is stored) and calls recordDealAiRuns right
// after createDeal. A deal with no link falls back to the confirmed draft whose terms equal the deal's.

const DEAL = "terms_runs:deal:";
const MATCH_WINDOW_SEC = 2 * 3600;

/** Links ai_runs rows (deal_terms) to a deal; adds to any already linked. Only ids, no personal data. */
export function recordDealAiRuns(ctx: Ctx, dealId: number, runIds: number[]): void {
  const ids = runIds.filter((x) => Number.isSafeInteger(x) && x > 0);
  if (!ids.length || !Number.isSafeInteger(dealId) || dealId <= 0) return;
  const had = (kvGet(ctx.db, DEAL + dealId) ?? "").split(",").filter(Boolean).map(Number);
  kvSet(ctx.db, DEAL + dealId, [...new Set([...had, ...ids])].slice(-20).join(","));
}

export interface DealAiCost {
  dealId: number;
  /** recorded: linked by the bot; matched: no link, so the confirmed draft whose output equals the deal's terms; none. */
  linked: "recorded" | "matched" | "none";
  runs: number;
  costCents: number;
  promptTokens: number | null;
  completionTokens: number | null;
  reasoningTokens: number | null;
  simulated: boolean;
  feeZat: number;
  /** The fee at the stored ZEC/USD rate of the deal's day (rates table); null when no rate is stored. */
  feeUsdCents: number | null;
  /** AI cost as a share of the fee, %; null without a fee in USD. */
  aiShareOfFeePct: number | null;
}

interface RunRow { id: number; cost_cents: number; simulated: number; output_json: string | null; created_at: number }

/** AI cost of every deal's terms card, by deal id. Few rows: fine for the admin list. */
export function dealAiCosts(ctx: Ctx): Map<number, DealAiCost> {
  const deals = all<{ id: number; fee_zat: number; created_at: number; terms_json: string }>(ctx.db, "SELECT id, fee_zat, created_at, terms_json FROM deals");
  const runs = all<RunRow>(ctx.db, "SELECT id, cost_cents, simulated, output_json, created_at FROM ai_runs WHERE kind = 'deal_terms'");
  const byId = new Map(runs.map((r) => [r.id, r]));
  const out = new Map<number, DealAiCost>();
  for (const d of deals) {
    const ids = (kvGet(ctx.db, DEAL + d.id) ?? "").split(",").filter(Boolean).map(Number);
    let picked = ids.map((i) => byId.get(i)).filter((r): r is RunRow => !!r);
    let linked: DealAiCost["linked"] = picked.length ? "recorded" : "none";
    if (!picked.length) {
      const m = matchConfirmedDraft(d, runs);
      if (m) { picked = [m]; linked = "matched"; }
    }
    let usage: AiUsage | null = null;
    for (const r of picked) usage = addUsage(usage, storedUsage(r.output_json));
    const costCents = Math.round(picked.reduce((a, r) => a + Number(r.cost_cents || 0), 0) * 10000) / 10000;
    const feeUsdCents = usdCentsOn(ctx, d.fee_zat, almatyDate(d.created_at));
    out.set(d.id, {
      dealId: d.id, linked, runs: picked.length, costCents,
      promptTokens: usage?.promptTokens ?? null, completionTokens: usage?.completionTokens ?? null, reasoningTokens: usage?.reasoningTokens ?? null,
      simulated: picked.length > 0 && picked.every((r) => r.simulated === 1),
      feeZat: d.fee_zat, feeUsdCents,
      aiShareOfFeePct: feeUsdCents ? Math.round((costCents / feeUsdCents) * 1000) / 10 : null,
    });
  }
  return out;
}

export function dealAiCost(ctx: Ctx, dealId: number): DealAiCost | null {
  return dealAiCosts(ctx).get(dealId) ?? null;
}

function storedUsage(json: string | null): AiUsage | null {
  try {
    const u = (JSON.parse(json ?? "{}") as { usage?: AiUsage | null }).usage;
    return u && typeof u === "object" ? u : null;
  } catch { return null; }
}

/** The newest successful draft made before the deal whose kind, price, deadline and text equal the deal's terms. */
function matchConfirmedDraft(d: { created_at: number; terms_json: string }, runs: RunRow[]): RunRow | null {
  let terms: { kind?: unknown; priceZat?: unknown; deliverBy?: unknown; what?: unknown };
  try { terms = JSON.parse(d.terms_json); } catch { return null; }
  let best: RunRow | null = null;
  for (const r of runs) {
    if (r.created_at > d.created_at || r.created_at < d.created_at - MATCH_WINDOW_SEC) continue;
    let o: Record<string, unknown>;
    try { o = JSON.parse(r.output_json ?? "{}"); } catch { continue; }
    if (o.kind === terms.kind && o.priceZat === terms.priceZat && o.deliverBy === terms.deliverBy && o.what === terms.what && (!best || r.created_at >= best.created_at)) best = r;
  }
  return best;
}

/** zat × ZEC/USD (micros) of the newest stored rate on or before `date`, in cents, half up; null without a rate. */
function usdCentsOn(ctx: Ctx, zat: number, date: string): number | null {
  const r = one<{ v: number }>(ctx.db, "SELECT value_micros AS v FROM rates WHERE pair = 'ZECUSD' AND date <= ? ORDER BY date DESC LIMIT 1", date)
    ?? one<{ v: number }>(ctx.db, "SELECT value_micros AS v FROM rates WHERE pair = 'ZECUSD' ORDER BY date DESC LIMIT 1");
  if (!r?.v) return null;
  const num = BigInt(zat) * BigInt(r.v), den = 10n ** 12n;
  return Number((num * 10000n + den / 2n) / den) / 10000;
}

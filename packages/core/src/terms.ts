// AI terms card for deals: free text → structured terms, validated. Owner: W-AI. Spec: ai-and-tax.md §9, deals.md §12.
import { z } from "zod";
import type { Ctx } from "./ports.ts";
import type { DealKind, DealRole } from "./dto.ts";
import { AppError, sha256 } from "./common.ts";
import { one, run } from "./db.ts";
import { zecToZat } from "./money.ts";
import { t } from "./texts.ts";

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
}

/** Kinds the card accepts now; tg_username arrives with P1. */
const KINDS: DealKind[] = ["tg_channel", "service"];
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
Allowed kinds: tg_channel (a Telegram channel changes hands), service (work is delivered). Dates are Asia/Almaty (UTC+5); "today" is given in the input.
Reply with JSON only: {"kind","asset_ref","what","price_zec","deliver_by","acceptance","missing"}.
"price_zec" is a decimal string copied from the text; "deliver_by" is ISO 8601 with +05:00; "acceptance" is bot_owner_check for tg_channel and buyer_confirms for service.`;

type Lang = "ru" | "en" | "kk";
const Q: Record<string, Record<Lang, string>> = {
  kind: { ru: "Что продаётся: канал или услуга?", en: "What is being sold: a channel or a service?", kk: "Не сатылады: арна ма, қызмет пе?" },
  asset: { ru: "Какой канал (@имя)?", en: "Which channel (@name)?", kk: "Қай арна (@аты)?" },
  what: { ru: "Что именно передаётся?", en: "What exactly is delivered?", kk: "Нақты не тапсырылады?" },
  price: { ru: "Какая цена в ZEC?", en: "What is the price in ZEC?", kk: "ZEC бағасы қанша?" },
  deadline: { ru: "До какого срока (не более 14 дней)?", en: "By when (14 days at most)?", kk: "Қашанға дейін (14 күннен аспайды)?" },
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

/** AI spend of every kind (Esep, deal terms) recorded in ai_runs over the last hour, in cents. */
function aiCentsLastHour(ctx: Ctx, now: number): number {
  return one<{ s: number | null }>(ctx.db, "SELECT SUM(cost_cents) AS s FROM ai_runs WHERE created_at > ?", now - 3600)?.s ?? 0;
}

/**
 * The price must equal a number the user typed; deliver_by in the future and ≤ 14 days; @username format; caps.
 * Refused with rate_limited (no AI call) once the whole server has spent AI_MAX_CENTS_PER_HOUR in the last hour.
 */
export async function draftDealTerms(ctx: Ctx, p: { text: string; role: DealRole; lang: "ru" | "en" | "kk" }): Promise<TermsDraft> {
  const text = p.text.trim().slice(0, 1000);
  if (!text) throw new AppError("invalid", "Describe the deal first");
  const now = ctx.clock.now();
  if (aiCentsLastHour(ctx, now) >= ctx.cfg.AI_MAX_CENTS_PER_HOUR) throw new AppError("rate_limited", t(p.lang, "deal.ai_cap_hour"));
  const user = JSON.stringify({ text, role: p.role, today: almatyIso(now), network: ctx.cfg.NETWORK, kinds: KINDS, lang: p.lang });

  let cost = 0, simulated = ctx.ai.simulated, model: string | null = null;
  let raw: z.infer<typeof Raw> | null = null;
  for (let attempt = 0; attempt < 2 && !raw; attempt++) {
    const out = await ctx.ai.complete({ kind: "deal_terms", system: SYSTEM, user: attempt === 0 ? user : `${user}\n\nReply with JSON only.`, maxCents: ctx.cfg.OVERPAY_MAX_CENTS_PER_CALL })
      .catch((e: unknown) => { throw e instanceof AppError ? e : new AppError("unavailable", "AI is unavailable"); });
    cost += out.chargedCents; simulated = out.simulated; model = out.model;
    const parsed = Raw.safeParse(extractJson(out.text));
    if (parsed.success) raw = parsed.data;
  }

  let draft: TermsDraft;
  if (!raw) {
    draft = { kind: null, assetRef: null, what: null, priceZat: null, deliverBy: null, acceptance: null, missing: Object.values(Q).map((q) => q[p.lang]), costCents: cost, simulated };
  } else {
    const kind = KINDS.find((k) => k === raw!.kind) ?? null;

    let assetRef: string | null = null;
    const ref = raw.asset_ref?.trim();
    if (kind === "tg_channel" && ref && /^@[A-Za-z0-9_]{5,32}$/.test(ref) && text.toLowerCase().includes(ref.toLowerCase())) assetRef = ref;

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
        if (sec > now && sec <= now + MAX_DELIVER_SEC) deliverBy = sec;
      }
    }

    const what = raw.what?.trim().slice(0, 200) || null;
    const acceptance = kind === "tg_channel" ? "bot_owner_check" : kind === "service" ? "buyer_confirms" : null;

    const missing: string[] = [];
    if (!kind) missing.push(Q.kind![p.lang]);
    if (kind === "tg_channel" && !assetRef) missing.push(Q.asset![p.lang]);
    if (!what) missing.push(Q.what![p.lang]);
    if (priceZat === null) missing.push(Q.price![p.lang]);
    if (deliverBy === null) missing.push(Q.deadline![p.lang]);
    // Fields are fine but the model still has questions: keep them, so Accept stays hidden.
    if (missing.length === 0) for (const q of raw.missing ?? []) { const t = q.trim().slice(0, 160); if (t) missing.push(t); }

    draft = { kind, assetRef, what, priceZat, deliverBy, acceptance, missing: missing.slice(0, 5), costCents: cost, simulated };
  }

  run(ctx.db,
    "INSERT INTO ai_runs(kind, lang, model, payload_sha256, output_json, cost_cents, simulated, ok, created_at) VALUES ('deal_terms',?,?,?,?,?,?,?,?)",
    p.lang, model, sha256(user), JSON.stringify(draft), cost, simulated ? 1 : 0, raw ? 1 : 0, now);
  return draft;
}

// Esep: the AI accountant. Owner: W-AI. Spec: ai-and-tax.md §1–6.
import type { Ctx } from "./ports.ts";

export type Regime = "self_employed" | "simplified" | "general";
export type Lang = "ru" | "en" | "kk";

/** The exact JSON the AI sees (F-ESEP-1). No addresses, txids, Telegram ids or memos. */
export function buildEsepPayload(ctx: Ctx, p: { from: string; to: string; regime: Regime; lang: Lang }): Record<string, unknown> { throw new Error("not implemented"); }

/** Runs the report through ctx.ai, validates it (numbers must match the payload), records ai_runs. Falls back to a labelled deterministic report. */
export async function runEsepReport(ctx: Ctx, p: { from: string; to: string; regime: Regime; lang: Lang }): Promise<{ report: unknown; payload: Record<string, unknown>; costCents: number; simulated: boolean; fallback: boolean }> { throw new Error("not implemented"); }

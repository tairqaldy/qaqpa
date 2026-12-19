// AI terms card for deals: free text → structured terms, validated. Owner: W-AI. Spec: ai-and-tax.md §9, deals.md §12.
import type { Ctx } from "./ports.ts";
import type { DealKind, DealRole } from "./dto.ts";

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

/** The price must equal a number the user typed; deliver_by in the future and ≤ 14 days; @username format; caps. */
export async function draftDealTerms(ctx: Ctx, p: { text: string; role: DealRole; lang: "ru" | "en" | "kk" }): Promise<TermsDraft> { throw new Error("not implemented"); }

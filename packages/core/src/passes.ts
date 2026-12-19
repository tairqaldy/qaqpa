// Passes: plans, checkout quotes, settling payments, and the pass lifecycle. Owner: W-PASS.
// Spec: architecture.md §3, §4, §5 and tz.md F-PASS-*. Money rules are in architecture.md §5.
import type { Ctx } from "./ports.ts";
import type { PassDTO, PlanDTO, QuoteDTO } from "./dto.ts";

export interface NewPlan { slug: string; title: string; chatId: string; priceTiyn: number; periodSec: number | null; graceSec: number; maxPeriods: number }
export interface PlanRow { id: number; slug: string; title: string; chat_id: string; invite_link: string | null; price_tiyn: number; period_sec: number | null; grace_sec: number; max_periods: number; active: number; created_at: number }
export interface PassRow { id: number; plan_id: number; addr_index: number; address: string; token: string; tg_user_id: string | null; tg_user_chat_id: string | null; join_request_pending: number; status: string; expires_at: number | null; credit_tiyn: number; reminders_sent: string; created_at: number; updated_at: number }

/** Creates a plan; asks Telegram for its join-request link (stored in plans.invite_link). Slug: [a-z0-9-]{2,40}. */
export async function createPlan(ctx: Ctx, p: NewPlan): Promise<PlanDTO> { throw new Error("not implemented"); }
export function listPlans(ctx: Ctx): PlanDTO[] { throw new Error("not implemented"); }
export function getPlan(ctx: Ctx, slug: string): PlanDTO | null { throw new Error("not implemented"); }
export function planDTO(ctx: Ctx, row: PlanRow): PlanDTO { throw new Error("not implemented"); }

/**
 * Creates a pass with its own address (next free index ≥ ADDRESS_INDEX_OFFSET + 1) and a quote for `periods`.
 * From the bot (join request): tgUserId, tgUserChatId and joinRequest = true. From the web (/join/<slug>): none.
 * Throws AppError("not_found") for an unknown or inactive plan, ("invalid") for periods outside 1..maxPeriods.
 */
export async function createPass(ctx: Ctx, p: { planSlug: string; periods?: number; tgUserId?: string; tgUserChatId?: string; joinRequest?: boolean }): Promise<{ passId: number; token: string; number: number; url: string }> { throw new Error("not implemented"); }

export function passByToken(ctx: Ctx, token: string): PassRow | null { throw new Error("not implemented"); }
export function passById(ctx: Ctx, id: number): PassRow | null { throw new Error("not implemented"); }

/** The checkout/pass page. Refreshes an expired quote (same periods) before answering. null = unknown token. */
export async function getPassDTO(ctx: Ctx, token: string): Promise<PassDTO | null> { throw new Error("not implemented"); }

/** New 30-minute quote for `periods` (1..maxPeriods; lifetime plans: always 1). */
export async function newQuote(ctx: Ctx, token: string, periods: number): Promise<QuoteDTO> { throw new Error("not implemented"); }

/**
 * /start <token> in the bot: binds the Telegram user to a pass made on the web (F-BOT-6).
 * Returns the pass and, if it is active, a single-use invite link (1 h). A pass already bound to
 * another Telegram user is refused (AppError "conflict").
 */
export async function bindTelegram(ctx: Ctx, token: string, tg: { userId: string; chatId: string }): Promise<{ passId: number; status: string; inviteLink: string | null }> { throw new Error("not implemented"); }

/** Applies watch-wallet receipts with ≥ 1 confirmation that are not applied yet (money rules §5); sets "seen" for 0-conf ones. Emits outbox messages. Idempotent. */
export async function settlePasses(ctx: Ctx): Promise<void> { throw new Error("not implemented"); }

/** active → grace → expired, reminders, removal (forget Telegram ids). Idempotent; run every 30 s. */
export function runPassLifecycle(ctx: Ctx): void { throw new Error("not implemented"); }

/** DEMO_MODE: a simulated payment to the pass's index (default: the open quote's amount, or the remaining amount). */
export function simulatePassPayment(ctx: Ctx, token: string, zec?: string): { txid: string } { throw new Error("not implemented"); }

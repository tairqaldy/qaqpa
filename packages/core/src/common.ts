// Errors, tokens, audit events and the Telegram outbox: shared by every core module.
import { randomBytes, createHash } from "node:crypto";
import type { Ctx } from "./ports.ts";
import { run } from "./db.ts";

export type ErrorCode = "not_found" | "rate_limited" | "invalid" | "conflict" | "unavailable" | "unauthorized";
const STATUS: Record<ErrorCode, number> = { not_found: 404, rate_limited: 429, invalid: 400, conflict: 409, unavailable: 503, unauthorized: 401 };

/** Throw this from core; the HTTP layer turns it into { error: { code, message } } with the right status. */
export class AppError extends Error {
  constructor(public code: ErrorCode, message: string) { super(message); }
  get status(): number { return STATUS[this.code]; }
}

/** 22-char URL-safe token (128 bits). Fits Telegram's /start parameter (≤ 64 chars, [A-Za-z0-9_-]). */
export function newToken(): string { return randomBytes(16).toString("base64url"); }
export function sha256(s: string): string { return createHash("sha256").update(s).digest("hex"); }

/** Audit trail. Never put Telegram ids, addresses or memos in `data`. */
export function logEvent(ctx: Ctx, e: { type: string; passId?: number | null; dealId?: number | null; data?: Record<string, unknown> }): void {
  run(ctx.db, "INSERT INTO events(ts, type, pass_id, deal_id, data) VALUES (?, ?, ?, ?, ?)",
    ctx.clock.now(), e.type, e.passId ?? null, e.dealId ?? null, e.data ? JSON.stringify(e.data) : null);
}

// ---------------------------------------------------------------- outbox: Telegram side effects
// Core writes an outbox row in the same transaction as the state change; the bot's notifier
// delivers it (approve, DM, kick) and marks it sent. That survives restarts and Telegram errors.
export type OutboxMsg =
  | { kind: "pass_seen"; passId: number }               // DM: payment seen, waiting for 1 confirmation
  | { kind: "pass_activated"; passId: number }          // approve the join request if pending, DM welcome + expiry + link
  | { kind: "pass_renewed"; passId: number }            // DM: renewed until …
  | { kind: "pass_partial"; passId: number }            // DM: received part, remaining amount + link
  | { kind: "pass_reminder"; passId: number; offsetSec: number }
  | { kind: "pass_grace"; passId: number }
  | { kind: "pass_transparent"; passId: number }        // DM once: the payment came from a transparent address (receipts.ts)
  | { kind: "pass_removed"; passId: number; chatId: string; tgUserId: string; tgUserChatId: string | null; intruder?: boolean } // kick + DM; ids scrubbed after delivery. intruder: someone who joined through this pass's direct invite (BOT-1): kick only
  | { kind: "deal_accepted"; dealId: number }           // both sides: deal is live, buyer gets the pay link
  | { kind: "deal_cancelled"; dealId: number; reason?: "too_late" } // too_late: the offer's deadline got too close to accept (MONEY-1)
  | { kind: "deal_payment_seen"; dealId: number }
  | { kind: "deal_funded"; dealId: number }             // seller: transfer steps / start work; buyer: money held
  | { kind: "deal_owner_confirmed"; dealId: number }
  | { kind: "deal_seller_still_admin"; dealId: number; others?: number } // both sides, once per case: the buyer owns the channel, but `others` admins besides the buyer and the bot remain (BOT-6)
  | { kind: "deal_refund_started"; dealId: number }    // both sides: the buyer is being refunded; the seller hands nothing over (MONEY-1)
  | { kind: "deal_delivered"; dealId: number }          // buyer: "Received, all good" / "Problem" buttons
  | { kind: "deal_disputed"; dealId: number }
  | { kind: "deal_released"; dealId: number; txid: string }
  | { kind: "deal_refunded"; dealId: number; txid: string }
  | { kind: "deal_expired"; dealId: number }
  // Written by the invite migration in db.ts (raw SQL there: db.ts cannot import this file) for deals made before invites.
  | { kind: "deal_relinked"; dealId: number; role: "seller" | "buyer" } // that side, already in Telegram: its new page link
  | { kind: "deal_invite"; dealId: number };                            // the creator of an open offer: a new share link

export function enqueue(ctx: Ctx, msg: OutboxMsg): void {
  const { kind, ...payload } = msg;
  run(ctx.db, "INSERT INTO outbox(kind, payload, created_at) VALUES (?, ?, ?)", kind, JSON.stringify(payload), ctx.clock.now());
}

/** Links that go into messages. Tokens only ever travel in the path. */
export const links = {
  pass: (ctx: Ctx, token: string) => `${ctx.cfg.PUBLIC_BASE_URL}/p/${token}`,
  deal: (ctx: Ctx, token: string) => `${ctx.cfg.PUBLIC_BASE_URL}/d/${token}`,
  join: (ctx: Ctx, slug: string) => `${ctx.cfg.PUBLIC_BASE_URL}/join/${slug}`,
  botStart: (ctx: Ctx, param: string) => `https://t.me/${ctx.tg.botUsername()}?start=${param}`,
};

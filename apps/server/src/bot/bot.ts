// grammY wiring: long polling, updates → handlers. main.ts calls createBot(ctx, token) and start()/stop().
import { Bot, type BotConfig, type Context } from "grammy";
import type { Ctx } from "@qaqpa/core/ports";
import { handleCancel, handleConvCallback, handleDealCallback, handleDealCommand, handleDeals, handleHelp, handleJoinRequest, handleStart, handlePassCallback, handleText, handleWelcomeCallback } from "./handlers.ts";
import { handleBotAdded, handleSetupCallback } from "./setup.ts";
import { applyProfile } from "./profile.ts";
import { handleEsepCommand } from "./report-flow.ts";

export const ALLOWED_UPDATES = ["chat_join_request", "chat_member", "my_chat_member", "message", "callback_query"] as const;

/** An error as one short log line, with anything shaped like a bot token cut out. */
export function botError(e: unknown): string {
  return e instanceof Error ? e.message.replace(/\d{6,}:[\w-]{20,}/g, "<token>").slice(0, 120) : "unknown";
}

/** For GET /api/health. Times are ctx.clock seconds; null until it happens. */
export interface BotLiveness {
  /** When start() was called. */
  startedAt: number | null;
  /** When Telegram last answered getUpdates. A long poll answers within 30 s even when nothing happened. */
  lastPollAt: number | null;
  /** Polling ended without stop(); the process is on its way out (onFatal). */
  stopped: boolean;
}

export interface BotOptions {
  /**
   * Polling ended for good: grammY gives up on 401 (token revoked), 409 (a second poller on the same token) and on
   * errors thrown by the error handler, and never retries. Default: exit with code 1, so the supervisor
   * (`restart: unless-stopped`) starts the server again and it takes the poll back.
   */
  onFatal?: (e: unknown) => void;
  /** grammY's API client settings; tests pass a fake `fetch`. */
  client?: BotConfig<Context>["client"];
}

export function createBot(ctx: Ctx, token: string, opts: BotOptions = {}): {
  bot: Bot; start(): Promise<void>; stop(): Promise<void>; liveness(): BotLiveness;
} {
  const bot = new Bot(token, opts.client ? { client: opts.client } : undefined);
  const fail = (e: unknown) => ctx.log.error("bot update failed", { error: botError(e) });
  const onFatal = opts.onFatal ?? (() => process.exit(1));
  let startedAt: number | null = null, lastPollAt: number | null = null, stopping = false, stopped = false;

  // Liveness: note every getUpdates that Telegram answered (installed first, so it sees the raw result).
  bot.api.config.use(async (prev, method, payload, signal) => {
    const res = await prev(method, payload, signal);
    if (method === "getUpdates" && res.ok) lastPollAt = ctx.clock.now();
    return res;
  });

  bot.on("chat_join_request", async (c) => {
    try {
      await handleJoinRequest(ctx, {
        chatId: String(c.chatJoinRequest.chat.id),
        userId: String(c.chatJoinRequest.from.id),
        userChatId: String(c.chatJoinRequest.user_chat_id),
        inviteLink: c.chatJoinRequest.invite_link?.invite_link ?? null,
        langCode: c.chatJoinRequest.from.language_code,
      });
    } catch (e) { fail(e); }
  });

  // Private chats only below.
  const priv = bot.chatType("private");
  const who = (c: { from?: { id: number; language_code?: string }; chat?: { id: number } }) =>
    c.from && c.chat ? { userId: String(c.from.id), chatId: String(c.chat.id), langCode: c.from.language_code } : null;

  priv.command("start", async (c) => { const i = who(c); if (i) await handleStart(ctx, { ...i, param: c.match }); });
  priv.command("deal", async (c) => { const i = who(c); if (i) await handleDealCommand(ctx, i); });
  priv.command("deals", async (c) => { const i = who(c); if (i) await handleDeals(ctx, i); });
  priv.command("cancel", async (c) => { const i = who(c); if (i) await handleCancel(ctx, i); });
  priv.command("help", async (c) => { const i = who(c); if (i) await handleHelp(ctx, i); });
  priv.command("esep", async (c) => { const i = who(c); if (i) await handleEsepCommand(ctx, i); });
  priv.on("message:text", async (c) => {
    const i = who(c);
    if (i && !c.message.text.startsWith("/")) await handleText(ctx, { ...i, text: c.message.text });
  });

  bot.on("callback_query:data", async (c) => {
    const i = who({ from: c.from, chat: c.callbackQuery.message?.chat ?? { id: c.from.id } });
    await c.answerCallbackQuery().catch(() => undefined);
    if (!i) return;
    const data = c.callbackQuery.data;
    if (data.startsWith("n:")) await handleConvCallback(ctx, { ...i, data });
    else if (data.startsWith("d:")) await handleDealCallback(ctx, { ...i, data });
    else if (data.startsWith("w:")) await handleWelcomeCallback(ctx, { ...i, data });
    else if (data.startsWith("s:")) await handleSetupCallback(ctx, { ...i, data });
    else if (data.startsWith("p:")) await handlePassCallback(ctx, { ...i, data });
  });

  // The bot became an admin of a channel: the person who added it is the candidate creator.
  bot.on("my_chat_member", async (c) => {
    try {
      const u = c.myChatMember;
      const now = u.new_chat_member;
      if (now.status !== "administrator" || (u.chat.type !== "channel" && u.chat.type !== "supergroup")) return;
      const wasAdmin = u.old_chat_member.status === "administrator";
      if (u.old_chat_member.status === "administrator" && u.old_chat_member.can_invite_users === now.can_invite_users
        && u.old_chat_member.can_restrict_members === now.can_restrict_members) return;
      await handleBotAdded(ctx, {
        channelId: String(u.chat.id),
        title: u.chat.title ?? "",
        fromId: String(u.from.id),
        langCode: u.from.language_code,
        canInviteUsers: now.can_invite_users === true,
        canRestrictMembers: now.can_restrict_members === true,
        wasAdmin,
      });
    } catch (e) { fail(e); }
  });

  // chat_member is delivered (allowed_updates) but needs no action: approvals come from the outbox.
  bot.catch((e) => fail(e.error));

  // The polling loop ended. After stop() that is the plan; otherwise the bot is deaf until the process restarts.
  const pollingEnded = (e?: unknown) => {
    if (stopping) return;
    stopped = true;
    ctx.log.error("bot polling stopped", { error: e === undefined ? "the polling loop ended" : botError(e) });
    onFatal(e);
  };

  return {
    bot,
    /** Resolves once getMe answered and polling began; rejects when getMe fails (bad token, no network). */
    async start() {
      startedAt = ctx.clock.now();
      await bot.init();
      void applyProfile(ctx, bot.api);
      bot.start({ allowed_updates: [...ALLOWED_UPDATES], drop_pending_updates: false }).then(() => pollingEnded(), pollingEnded);
    },
    async stop() { stopping = true; await bot.stop(); },
    liveness: () => ({ startedAt, lastPollAt, stopped }),
  };
}

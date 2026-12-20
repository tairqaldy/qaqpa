// grammY wiring: long polling, updates → handlers. main.ts calls createBot(ctx, token) and start()/stop().
import { Bot, type BotConfig, type Context } from "grammy";
import type { Ctx } from "@qaqpa/core/ports";
import {
  handleCancel, handleConvCallback, handleDealCallback, handleDealCommand, handleDeals, handleDelivered, handleForget, handleForgetCallback, handleHelp, handleSetupCommand,
  handleAssistantCallback, handleJoinRequest, handleMemberJoined, handleStart, handlePassCallback, handleText, handleWelcomeCallback, sweepHourlyLimits,
} from "./handlers.ts";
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

/**
 * Per-key queues (BOT-5). grammY's polling handles one update at a time and waits for it, so one slow handler (an AI
 * draft can take minutes) would hold every other user's join requests and buttons. Each update runs on its key's queue
 * instead: one user's updates stay in order (conversation state, find-or-create of a pass), different users never wait
 * for each other, and the middleware returns at once.
 */
export function createLanes(fail: (e: unknown) => void): { run(key: string, fn: () => Promise<void>): Promise<void>; idle(): Promise<void> } {
  const lanes = new Map<string, Promise<void>>();
  return {
    run(key, fn) {
      const next = (lanes.get(key) ?? Promise.resolve()).then(fn).catch(fail).finally(() => { if (lanes.get(key) === next) lanes.delete(key); });
      lanes.set(key, next);
      return next;
    },
    async idle() { while (lanes.size) await Promise.allSettled([...lanes.values()]); },
  };
}

export function createBot(ctx: Ctx, token: string, opts: BotOptions = {}): {
  bot: Bot; start(): Promise<void>; stop(): Promise<void>; liveness(): BotLiveness;
} {
  const bot = new Bot(token, opts.client ? { client: opts.client } : undefined);
  const fail = (e: unknown) => ctx.log.error("bot update failed", { error: botError(e) });
  const lanes = createLanes(fail);
  /** Queues fn on the user's lane and returns at once (BOT-5). */
  const queue = (key: string, fn: () => Promise<void>) => { void lanes.run(key, fn); };
  const onFatal = opts.onFatal ?? (() => process.exit(1));
  let startedAt: number | null = null, lastPollAt: number | null = null, stopping = false, stopped = false;

  // Liveness: note every getUpdates that Telegram answered (installed first, so it sees the raw result).
  bot.api.config.use(async (prev, method, payload, signal) => {
    const res = await prev(method, payload, signal);
    if (method === "getUpdates" && res.ok) lastPollAt = ctx.clock.now();
    return res;
  });

  // A join request has its own lane per user: it is answered within Telegram's 5-minute window even while that user's
  // own AI draft runs.
  bot.on("chat_join_request", (c) => {
    const r = c.chatJoinRequest;
    queue(`jr:${r.from.id}`, async () => {
      await handleJoinRequest(ctx, {
        chatId: String(r.chat.id),
        userId: String(r.from.id),
        userChatId: String(r.user_chat_id),
        inviteLink: r.invite_link?.invite_link ?? null,
        langCode: r.from.language_code,
      });
    });
  });

  // Someone joined through a link: a pass's direct invite lets in only the account it was made for (BOT-1).
  bot.on("chat_member", (c) => {
    const u = c.chatMember;
    const inChat = (m: typeof u.new_chat_member) => m.status === "member" || m.status === "administrator" || m.status === "creator" || (m.status === "restricted" && m.is_member);
    const joined = inChat(u.new_chat_member) && !inChat(u.old_chat_member);
    const link = u.invite_link?.invite_link ?? null;
    if (!joined || !link) return;
    queue(`jr:${u.new_chat_member.user.id}`, async () => {
      await handleMemberJoined(ctx, { chatId: String(u.chat.id), userId: String(u.new_chat_member.user.id), inviteLink: link });
    });
  });

  // Private chats only below.
  const priv = bot.chatType("private");
  const who = (c: { from?: { id: number; language_code?: string; username?: string }; chat?: { id: number } }) =>
    c.from && c.chat ? { userId: String(c.from.id), chatId: String(c.chat.id), langCode: c.from.language_code, username: c.from.username } : null;

  // Commands, text and buttons: on the user's own lane, in the order they came.
  const onLane = (i: { userId: string } | null, fn: () => Promise<void>) => { if (i) queue(`u:${i.userId}`, fn); };
  priv.command("start", (c) => { const i = who(c); const param = c.match; onLane(i, () => handleStart(ctx, { ...i!, param })); });
  priv.command("setup", (c) => { const i = who(c); onLane(i, () => handleSetupCommand(ctx, i!)); });
  priv.command("deal", (c) => { const i = who(c); onLane(i, () => handleDealCommand(ctx, i!)); });
  priv.command("deals", (c) => { const i = who(c); onLane(i, () => handleDeals(ctx, i!)); });
  priv.command("delivered", (c) => { const i = who(c); const param = c.match; onLane(i, () => handleDelivered(ctx, { ...i!, param })); });
  priv.command("cancel", (c) => { const i = who(c); onLane(i, () => handleCancel(ctx, i!)); });
  priv.command("help", (c) => { const i = who(c); onLane(i, () => handleHelp(ctx, i!)); });
  priv.command("esep", (c) => { const i = who(c); onLane(i, () => handleEsepCommand(ctx, i!)); });
  priv.command("forget", (c) => { const i = who(c); onLane(i, () => handleForget(ctx, i!)); });
  priv.on("message:text", (c) => {
    const i = who(c);
    const text = c.message.text;
    if (i && !text.startsWith("/")) onLane(i, () => handleText(ctx, { ...i, text }));
  });

  bot.on("callback_query:data", async (c) => {
    const i = who({ from: c.from, chat: c.callbackQuery.message?.chat ?? { id: c.from.id } });
    await c.answerCallbackQuery().catch(() => undefined);
    if (!i) return;
    const data = c.callbackQuery.data;
    onLane(i, async () => {
      if (data.startsWith("n:")) await handleConvCallback(ctx, { ...i, data });
      else if (data.startsWith("d:")) await handleDealCallback(ctx, { ...i, data });
      else if (data.startsWith("w:")) await handleWelcomeCallback(ctx, { ...i, data });
      else if (data.startsWith("s:")) await handleSetupCallback(ctx, { ...i, data });
      else if (data.startsWith("p:")) await handlePassCallback(ctx, { ...i, data });
      else if (data.startsWith("f:")) await handleForgetCallback(ctx, { ...i, data });
      else if (data.startsWith("a:")) {
        // "Send" or "Don't send" is answered once: the buttons go, the "Who sees what" link stays.
        const link = c.callbackQuery.message?.reply_markup?.inline_keyboard.flat().filter((b) => "url" in b) ?? [];
        await c.editMessageReplyMarkup({ reply_markup: { inline_keyboard: link.length ? [link] : [] } }).catch(() => undefined);
        await handleAssistantCallback(ctx, { ...i, data });
      }
    });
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
      try { sweepHourlyLimits(ctx); } catch (e) { fail(e); } // rows a quiet server would otherwise keep (PRIV-7)
      await bot.init();
      void applyProfile(ctx, bot.api);
      bot.start({ allowed_updates: [...ALLOWED_UPDATES], drop_pending_updates: false }).then(() => pollingEnded(), pollingEnded);
    },
    async stop() { stopping = true; await bot.stop(); await lanes.idle(); },
    liveness: () => ({ startedAt, lastPollAt, stopped }),
  };
}

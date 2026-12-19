// grammY wiring: long polling, updates → handlers. The herder calls createBot(ctx, token) and start()/stop().
import { Bot } from "grammy";
import type { Ctx } from "@qaqpa/core/ports";
import { handleCancel, handleConvCallback, handleDealCallback, handleDealCommand, handleDeals, handleHelp, handleJoinRequest, handleStart, handleText } from "./handlers.ts";

export const ALLOWED_UPDATES = ["chat_join_request", "chat_member", "my_chat_member", "message", "callback_query"] as const;

export function createBot(ctx: Ctx, token: string): { bot: Bot; start(): Promise<void>; stop(): Promise<void> } {
  const bot = new Bot(token);
  const fail = (e: unknown) => ctx.log.error("bot update failed", { error: e instanceof Error ? e.message.replace(/\d{6,}:[\w-]{20,}/g, "<token>").slice(0, 120) : "unknown" });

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
  });

  // chat_member and my_chat_member are delivered (allowed_updates) but P0 needs no action: approvals come from the outbox.
  bot.catch((e) => fail(e.error));

  return {
    bot,
    async start() {
      await bot.init();
      void bot.start({ allowed_updates: [...ALLOWED_UPDATES], drop_pending_updates: false }).catch(fail);
    },
    async stop() { await bot.stop(); },
  };
}

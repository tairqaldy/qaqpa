// grammY wiring: long polling, updates → handlers. The herder calls createBot(ctx, token) and start()/stop().
import { Bot } from "grammy";
import type { Ctx } from "@qaqpa/core/ports";
import { handleCancel, handleConvCallback, handleDealCallback, handleDealCommand, handleDeals, handleHelp, handleJoinRequest, handleStart, handlePassCallback, handleText, handleWelcomeCallback } from "./handlers.ts";
import { handleBotAdded, handleSetupCallback } from "./setup.ts";
import { applyProfile } from "./profile.ts";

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

  return {
    bot,
    async start() {
      await bot.init();
      void applyProfile(ctx, bot.api);
      void bot.start({ allowed_updates: [...ALLOWED_UPDATES], drop_pending_updates: false }).catch(fail);
    },
    async stop() { await bot.stop(); },
  };
}

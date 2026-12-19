// TelegramPort over grammY's Api. 400/403 from Telegram become `false` / null; anything else (429, network) throws
// so the notifier counts an attempt and retries. Never logs ids or the token.
import { Api, GrammyError } from "grammy";
import type { TelegramPort, TgButton } from "@qaqpa/core/ports";

const chatArg = (id: string): number | string => (/^-?\d+$/.test(id) ? Number(id) : id);

/** 400 and 403 mean "Telegram refused": the caller gets false, not an exception. */
function refused(e: unknown): boolean {
  return e instanceof GrammyError && (e.error_code === 400 || e.error_code === 403);
}

export function createGrammyTelegram(api: Api, botUsername: string): TelegramPort {
  let botId: number | null = null;
  const myId = async () => (botId ??= (await api.getMe()).id);

  async function guard<T>(fn: () => Promise<T>, onRefused: T): Promise<T> {
    try { return await fn(); } catch (e) { if (refused(e)) return onRefused; throw e; }
  }

  return {
    simulated: false,
    botUsername: () => botUsername,

    sendMessage(chatId, text, opts) {
      const { buttons, body } = moveLocalLinksToText(opts?.buttons ?? [], text, !!opts?.html);
      const rows = buttons.map((row) => row.map(toInline));
      return guard(async () => {
        await api.sendMessage(chatArg(chatId), body, {
          ...(opts?.html ? { parse_mode: "HTML" as const } : {}),
          link_preview_options: { is_disabled: true },
          ...(rows.length ? { reply_markup: { inline_keyboard: rows } } : {}),
        });
        return true;
      }, false);
    },

    approveJoinRequest: (chatId, userId) => guard(async () => { await api.approveChatJoinRequest(chatArg(chatId), Number(userId)); return true; }, false),
    declineJoinRequest: (chatId, userId) => guard(async () => { await api.declineChatJoinRequest(chatArg(chatId), Number(userId)); return true; }, false),

    async createJoinRequestLink(chatId, name) {
      const l = await api.createChatInviteLink(chatArg(chatId), { name: name.slice(0, 32), creates_join_request: true });
      return l.invite_link;
    },

    async createSingleUseInvite(chatId, expireAt) {
      const l = await api.createChatInviteLink(chatArg(chatId), { member_limit: 1, expire_date: expireAt });
      return l.invite_link;
    },

    removeMember: (chatId, userId) => guard(async () => {
      await api.banChatMember(chatArg(chatId), Number(userId), { until_date: Math.floor(Date.now() / 1000) + 60 });
      await api.unbanChatMember(chatArg(chatId), Number(userId), { only_if_banned: true });
      return true;
    }, false),

    getChatInfo: (ref) => guard(async () => {
      const chat = await api.getChat(chatArg(ref));
      const members = await api.getChatMemberCount(chat.id).catch(() => null);
      const title = "title" in chat && chat.title ? chat.title : ("first_name" in chat && chat.first_name ? chat.first_name : "");
      const username = "username" in chat && chat.username ? chat.username : null;
      return { id: String(chat.id), title, username, members };
    }, null),

    getChatOwner: (chatId) => guard(async () => {
      const admins = await api.getChatAdministrators(chatArg(chatId));
      const me = await myId();
      const owner = admins.find((a) => a.status === "creator");
      return { ownerId: owner ? String(owner.user.id) : null, botIsAdmin: admins.some((a) => a.user.id === me) };
    }, { ownerId: null, botIsAdmin: false }),
  };
}

/** Telegram answers 400 to an inline button whose URL is localhost or a loopback address, and the whole
 * message is lost (seen live on 19 Dec 2026: a Kepil share message with PUBLIC_BASE_URL=http://localhost:3100).
 * Such buttons become a line of text instead, unless the text already holds that link. */
export function moveLocalLinksToText(rows: TgButton[][], text: string, html: boolean): { buttons: TgButton[][]; body: string } {
  const lines: string[] = [];
  const buttons = rows
    .map((row) => row.filter((b) => {
      if (!b.url || !isLocalUrl(b.url)) return true;
      if (!text.includes(b.url)) lines.push(`${b.text}: ${html ? b.url.replace(/&/g, "&amp;") : b.url}`);
      return false;
    }))
    .filter((row) => row.length > 0);
  return { buttons, body: lines.length ? `${text}\n\n${lines.join("\n")}` : text };
}

export function isLocalUrl(url: string): boolean {
  try {
    const h = new URL(url).hostname.toLowerCase();
    return h === "localhost" || h.endsWith(".localhost") || h === "0.0.0.0" || h === "[::1]" || /^127\./.test(h);
  } catch { return true; }
}

function toInline(b: TgButton) {
  if (b.url) return { text: b.text, url: b.url };
  if (b.copy) return { text: b.text, copy_text: { text: b.copy.slice(0, 256) } };
  return { text: b.text, callback_data: b.data ?? "noop" };
}

/** Resolves the bot's username with getMe and builds the port. Throws if the token is wrong. */
export async function createRealTelegram(token: string): Promise<TelegramPort> {
  const api = new Api(token);
  const me = await api.getMe();
  if (!me.username) throw new Error("bot has no username");
  return createGrammyTelegram(api, me.username);
}

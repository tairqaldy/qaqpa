// TelegramPort over grammY's Api. 400/403 from Telegram become `false` / null; anything else (429, network) throws
// so the notifier counts an attempt and retries. Never logs ids or the token.
import { Api, GrammyError } from "grammy";
import type { TelegramPort, TgButton } from "@qaqpa/core/ports";
import type { LiveTelegramPort } from "./live-message.ts";

const chatArg = (id: string): number | string => (/^-?\d+$/.test(id) ? Number(id) : id);

/** editMessageText 400s that mean the message itself is no longer there to edit. */
const EDIT_GONE = /message to edit not found|message can't be edited|MESSAGE_ID_INVALID|chat not found|bot was blocked|user is deactivated|bot was kicked|have no rights to send/i;

/** banChatMember 400s that mean there is nobody to remove: already gone, or an admin or the owner (a bot cannot ban them). */
const NOT_MEMBER = /USER_NOT_PARTICIPANT|PARTICIPANT_ID_INVALID|user not found|USER_ID_INVALID|can't remove chat owner|user is an administrator/i;

/** 400 and 403 mean "Telegram refused": the caller gets false, not an exception. */
function refused(e: unknown): boolean {
  return e instanceof GrammyError && (e.error_code === 400 || e.error_code === 403);
}

/** How long getChatOwner's admin list may answer the getChatAdminIds that follows it (verifyDeals, same channel). */
const ADMIN_LIST_REUSE_MS = 5000;

/** getChatAdministrators as user ids (G19). Declared here until ports.ts carries it as an optional TelegramPort method. */
export interface ChatAdminIdsPort { getChatAdminIds(chatId: string): Promise<string[] | null> }

export function createGrammyTelegram(api: Api, botUsername: string): TelegramPort & LiveTelegramPort & ChatAdminIdsPort {
  let botId: number | null = null;
  const myId = async () => (botId ??= (await api.getMe()).id);

  async function guard<T>(fn: () => Promise<T>, onRefused: T): Promise<T> {
    try { return await fn(); } catch (e) { if (refused(e)) return onRefused; throw e; }
  }

  // verifyDeals asks for a channel's owner and then for its admins (G19): one getChatAdministrators answers both, so
  // the two checks read the same moment and Telegram gets one call. Kept for one channel, a few seconds, used once.
  let lastAdmins: { chatId: string; at: number; ids: string[] } | null = null;
  const takeAdmins = (chatId: string): string[] | null => {
    const m = lastAdmins;
    lastAdmins = null;
    return m && m.chatId === chatId && Date.now() - m.at < ADMIN_LIST_REUSE_MS ? m.ids : null;
  };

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

    // Live pay messages (live-message.ts): the same local-link rule as sendMessage, for the edit's keyboard too.
    sendTracked(chatId, text, opts) {
      const { buttons, body } = moveLocalLinksToText(opts?.buttons ?? [], text, false);
      const rows = buttons.map((row) => row.map(toInline));
      return guard(async () => {
        const m = await api.sendMessage(chatArg(chatId), body, {
          link_preview_options: { is_disabled: true },
          ...(rows.length ? { reply_markup: { inline_keyboard: rows } } : {}),
        });
        return m.message_id;
      }, null);
    },

    async editTracked(chatId, messageId, text, opts) {
      const { buttons, body } = moveLocalLinksToText(opts?.buttons ?? [], text, false);
      const rows = buttons.map((row) => row.map(toInline));
      try {
        // Always a reply_markup: an empty keyboard removes the old buttons (Pay after the payment).
        await api.editMessageText(chatArg(chatId), messageId, body, {
          link_preview_options: { is_disabled: true },
          reply_markup: { inline_keyboard: rows },
        });
        return "ok";
      } catch (e) {
        if (!(e instanceof GrammyError)) throw e;
        if (e.error_code === 400 && /message is not modified/i.test(e.description)) return "unchanged";
        // Deleted, can't be edited, chat closed, bot blocked: the caller sends a new message.
        if (e.error_code === 403 || (e.error_code === 400 && EDIT_GONE.test(e.description))) return "gone";
        // Any other 400 is about this content (a bad button): a new message would fail the same way.
        if (e.error_code === 400) return "invalid";
        throw e;
      }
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

    // Three answers (BOT-3): a refusal is not a removal. The caller keeps the ids and tries again later.
    async removeMember(chatId, userId) {
      try {
        await api.banChatMember(chatArg(chatId), Number(userId), { until_date: Math.floor(Date.now() / 1000) + 60 });
      } catch (e) {
        if (!refused(e)) throw e;
        return NOT_MEMBER.test((e as GrammyError).description) ? "not_member" : "refused";
      }
      // Banned: the person is out. The unban only lets them pay and come back; the ban itself ends in 60 s anyway.
      await api.unbanChatMember(chatArg(chatId), Number(userId), { only_if_banned: true }).catch(() => undefined);
      return "removed";
    },

    getMemberStatus: (chatId, userId) => guard(async () => {
      const m = await api.getChatMember(chatArg(chatId), Number(userId));
      if (m.status === "left" || m.status === "kicked") return "not_member" as const;
      if (m.status === "restricted" && !m.is_member) return "not_member" as const;
      return "member" as const;
    }, null),

    getChatInfo: (ref) => guard(async () => {
      const chat = await api.getChat(chatArg(ref));
      const members = await api.getChatMemberCount(chat.id).catch(() => null);
      const title = "title" in chat && chat.title ? chat.title : ("first_name" in chat && chat.first_name ? chat.first_name : "");
      const username = "username" in chat && chat.username ? chat.username : null;
      const joinByRequest = "join_by_request" in chat && chat.join_by_request === true;
      return { id: String(chat.id), title, username, members, type: chat.type, joinByRequest };
    }, null),

    getChatOwner: (chatId) => guard(async () => {
      const admins = await api.getChatAdministrators(chatArg(chatId));
      lastAdmins = { chatId, at: Date.now(), ids: admins.map((a) => String(a.user.id)) };
      const me = await myId();
      const owner = admins.find((a) => a.status === "creator");
      return { ownerId: owner ? String(owner.user.id) : null, botIsAdmin: admins.some((a) => a.user.id === me) };
    }, { ownerId: null, botIsAdmin: false }),

    // Refused (400/403: the bot was removed, the chat is gone) is null, "unknown": deals.ts never reads it as "not an admin".
    getChatAdminIds: (chatId) => guard(async () => {
      const reused = takeAdmins(chatId);
      if (reused) return reused;
      const admins = await api.getChatAdministrators(chatArg(chatId));
      return admins.map((a) => String(a.user.id));
    }, null),
  };
}

/** Telegram answers 400 to an inline button whose URL is localhost or a loopback address, and the whole
 * message is lost (seen live on 19 Dec 2026: a Kepil share message with PUBLIC_BASE_URL=http://localhost:3100).
 * The same goes for plain http and private hosts (http://homeserver:3100, a Tailscale 100.x address).
 * Such buttons become a line of text instead, unless the text already holds that link. In HTML mode the text holds
 * the link escaped ("&amp;"), so that is what it is compared with, and the label is escaped too. */
export function moveLocalLinksToText(rows: TgButton[][], text: string, html: boolean): { buttons: TgButton[][]; body: string } {
  const lines: string[] = [];
  const esc = (s: string) => (html ? escapeHtml(s) : s);
  const buttons = rows
    .map((row) => row.filter((b) => {
      if (!b.url || !isRefusedButtonUrl(b.url)) return true;
      const url = esc(b.url);
      if (!text.includes(url)) lines.push(`${esc(b.text)}: ${url}`);
      return false;
    }))
    .filter((row) => row.length > 0);
  return { buttons, body: lines.length ? `${text}\n\n${lines.join("\n")}` : text };
}

/** The three characters Telegram's HTML parse mode needs escaped outside tags, plus the quote for attributes. */
function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

const PRIVATE_SUFFIXES = [".localhost", ".local", ".internal", ".lan", ".home.arpa"];

/** True unless the URL is https on a public host name: Telegram refuses the rest as button URLs. */
export function isRefusedButtonUrl(url: string): boolean {
  let u: URL;
  try { u = new URL(url); } catch { return true; }
  if (u.protocol !== "https:") return true;
  const h = u.hostname.toLowerCase().replace(/\.$/, "");
  if (h.startsWith("[")) return true; // IPv6 literal
  if (!h.includes(".")) return true;  // bare name: localhost, homeserver
  if (PRIVATE_SUFFIXES.some((s) => h.endsWith(s))) return true;
  const ip = /^(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(h);
  if (!ip) return false;
  const [a, b] = [Number(ip[1]), Number(ip[2])];
  return a === 0 || a === 10 || a === 127 || a >= 224
    || (a === 100 && b >= 64 && b <= 127)  // CGNAT, Tailscale
    || (a === 169 && b === 254)            // link-local
    || (a === 172 && b >= 16 && b <= 31)
    || (a === 192 && b === 168);
}

function toInline(b: TgButton) {
  if (b.webApp) return { text: b.text, web_app: { url: b.webApp } };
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

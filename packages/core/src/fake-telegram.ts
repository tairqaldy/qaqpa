// Telegram stand-in for DEMO_MODE without a bot token, and for tests. Records every call.
import type { RemoveResult, TelegramPort, TgButton } from "./ports.ts";

export type TgCall =
  | { op: "send"; chatId: string; text: string; buttons?: TgButton[][] }
  | { op: "approve" | "decline" | "remove"; chatId: string; userId: string }
  | { op: "join_link"; chatId: string }
  | { op: "invite"; chatId: string; expireAt?: number };

export class FakeTelegram implements TelegramPort {
  readonly simulated = true;
  calls: TgCall[] = [];
  /** Channels the bot can see, by id and by "@username". Tests and the demo set these. `admins`: admins besides the owner. */
  chats = new Map<string, { id: string; title: string; username: string | null; members: number | null; ownerId: string | null; botIsAdmin: boolean; admins?: string[]; type?: string; joinByRequest?: boolean }>();
  /** User ids that never started the bot: DMs to them fail. */
  unreachable = new Set<string>();
  /** Who is in which chat, as "chatId|userId": an approved join request adds, a removal takes away. Tests may add. */
  inChat = new Set<string>();
  /** What removeMember answers (after taking the person out on "removed"). Tests set "refused" or "not_member". */
  removeAnswer: RemoveResult = "removed";

  botUsername() { return "qaqpa_demo_bot"; }

  addChat(c: { id: string; title: string; username: string | null; members?: number | null; ownerId: string | null; botIsAdmin?: boolean; admins?: string[]; type?: string; joinByRequest?: boolean }) {
    const v = { members: null, botIsAdmin: true, ...c };
    this.chats.set(c.id, v);
    if (c.username) this.chats.set(`@${c.username.toLowerCase()}`, v);
  }

  async sendMessage(chatId: string, text: string, opts?: { buttons?: TgButton[][] }) {
    this.calls.push({ op: "send", chatId, text, buttons: opts?.buttons });
    return !this.unreachable.has(chatId);
  }
  async approveJoinRequest(chatId: string, userId: string) { this.calls.push({ op: "approve", chatId, userId }); this.inChat.add(`${chatId}|${userId}`); return true; }
  async declineJoinRequest(chatId: string, userId: string) { this.calls.push({ op: "decline", chatId, userId }); return true; }
  async createJoinRequestLink(chatId: string) { this.calls.push({ op: "join_link", chatId }); return `https://t.me/+demoJoin${chatId.replace(/\D/g, "").slice(-6)}`; }
  private inviteSeq = 0;
  async createSingleUseInvite(chatId: string, expireAt?: number) { this.calls.push({ op: "invite", chatId, expireAt }); return `https://t.me/+demoInvite${Date.now().toString(36)}${++this.inviteSeq}`; }
  async removeMember(chatId: string, userId: string): Promise<RemoveResult> {
    this.calls.push({ op: "remove", chatId, userId });
    if (this.removeAnswer === "removed") this.inChat.delete(`${chatId}|${userId}`);
    return this.removeAnswer;
  }
  async getMemberStatus(chatId: string, userId: string): Promise<"member" | "not_member"> {
    return this.inChat.has(`${chatId}|${userId}`) ? "member" : "not_member";
  }
  async getChatInfo(ref: string) {
    const c = this.chats.get(ref.startsWith("@") ? ref.toLowerCase() : ref);
    return c ? { id: c.id, title: c.title, username: c.username, members: c.members, type: c.type ?? "channel", joinByRequest: c.joinByRequest ?? false } : null;
  }
  async getChatOwner(chatId: string) {
    const c = this.chats.get(chatId.startsWith("@") ? chatId.toLowerCase() : chatId);
    return c ? { ownerId: c.ownerId, botIsAdmin: c.botIsAdmin } : { ownerId: null, botIsAdmin: false };
  }
  /** Every admin's user id, the owner first; null when the bot cannot see the chat (like a refused getChatAdministrators). */
  async getChatAdminIds(chatId: string): Promise<string[] | null> {
    const c = this.chats.get(chatId.startsWith("@") ? chatId.toLowerCase() : chatId);
    return c ? [...new Set([...(c.ownerId ? [c.ownerId] : []), ...(c.admins ?? [])])] : null;
  }

  /** Messages sent to one chat, newest last. */
  sentTo(chatId: string): string[] {
    return this.calls.flatMap((c) => (c.op === "send" && c.chatId === chatId ? [c.text] : []));
  }
}

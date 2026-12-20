// The bot's public profile: the command menu and the "What can this bot do?" text a new user sees
// before pressing Start. Set on every start (the calls are idempotent); failures only log.
import type { Api } from "grammy";
import type { LanguageCode } from "grammy/types";
import type { Ctx } from "@qaqpa/core/ports";
import { t, type Lang, type TextKey } from "@qaqpa/core/texts";

/** In the order a new user needs them: the menu first, then the three things Qaqpa does, then the rest. */
export const COMMANDS = ["start", "setup", "deal", "deals", "esep", "help", "delivered", "cancel", "forget"] as const;

/** Telegram language codes → our texts. "" is the default for every other language. Kazakh uses RU for now. */
const LOCALES: { code: LanguageCode | ""; lang: Lang }[] = [
  { code: "", lang: "en" }, { code: "ru", lang: "ru" }, { code: "kk", lang: "kk" },
];

export function profileFor(lang: Lang) {
  return {
    short: t(lang, "profile.short"),
    description: t(lang, "profile.description"),
    commands: COMMANDS.map((c) => ({ command: c, description: t(lang, `cmd.${c}` as TextKey) })),
  };
}

export async function applyProfile(ctx: Ctx, api: Pick<Api, "setMyCommands" | "setMyDescription" | "setMyShortDescription">): Promise<void> {
  for (const { code, lang } of LOCALES) {
    const p = profileFor(lang);
    const opt: { language_code?: LanguageCode } = code ? { language_code: code } : {};
    try {
      await api.setMyCommands(p.commands, { scope: { type: "all_private_chats" }, ...opt });
      await api.setMyDescription(p.description, opt);
      await api.setMyShortDescription(p.short, opt);
    } catch (e) {
      ctx.log.warn("bot profile not set", { lang, error: e instanceof Error ? e.message.slice(0, 120) : "unknown" });
    }
  }
}

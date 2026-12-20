// The "landing/hero" namespace: section 01, the hero (.loop/web/landing-spec.md §2.1). The sample pass card's
// words are in hero-card.ts, the Replay button's visible word in shared.ts.
// EN, RU and KK are complete (the spec let the KK lead fall back to RU, open item O6; it is written here in the
// words the other KK pages use: рұқсатнама, мәміле, салық жобасы, экрандалған). KK needs a native proofread (Amina).
//
// The lead's privacy claim carries its condition, as README §3 and docs/privacy.md say it: the chain hides who
// paid whom and how much only when the payer pays from a shielded balance (a payment from a transparent address
// shows that address and the amount). Every pass address is shielded (the label says so), so the lead names only
// the payer's side of the condition. Kept to two sentences: what Qaqpa does, then what the chain doesn't show.
// Kepil holds the money itself (custodial), hence "holds the money", never a contract or a guarantee.
// `note` matches /start ("About 15 minutes, free test coins"): "no sign-up", never "no account" or "no KYC".
// The hero never says "testnet": the shell's banner does (spec §1.9).
//
// RU strings keep a no-break space after one-letter words (в, и, с) so none hangs at a line end.

import { defineDict } from "../core";

export const hero = defineDict({
  en: {
    /** The page title after "Qaqpa · " (app/(public)/page.tsx); the description is the lead. */
    title: "Private access, provable income",
    label: "Telegram bot · shielded Zcash payments",
    /** The h1, two lines: the first in ink, the second in text-2. */
    h1a: "Private access.",
    h1b: "Provable income.",
    lead: "Qaqpa sells passes to private Telegram channels, holds the money in a deal until the other side delivers, and turns a month of payments into a tax draft. When you pay from a shielded Zcash balance, the chain doesn’t show who paid whom, or how much.",
    ctaBot: "Open the bot",
    ctaStart: "Make a test payment",
    note: "Free test coins, about 15 minutes, no sign-up.",
    /** Accessible name of the Replay button; it starts with the button's visible word (WCAG 2.5.3). */
    replayAria: "Replay the sample payment",
  },
  ru: {
    title: "Закрытый доступ, доход, который можно подтвердить",
    label: "Telegram-бот · экранированные платежи Zcash",
    h1a: "Закрытый доступ.",
    h1b: "Доход, который можно подтвердить.",
    lead: "Qaqpa продаёт пропуска в\u00A0закрытые Telegram-каналы, держит деньги в\u00A0сделке, пока другая сторона не\u00A0выполнит условия, и\u00A0превращает месяц платежей в\u00A0черновик налога. Если платить с\u00A0экранированного баланса Zcash, блокчейн не\u00A0показывает, кто кому заплатил и\u00A0сколько.",
    ctaBot: "Открыть бота",
    ctaStart: "Сделать тестовый платёж",
    note: "Бесплатные тестовые монеты, около 15 минут, без регистрации.",
    replayAria: "Повторить пример платежа",
  },
  kk: {
    title: "Жабық қолжетімділік, дәлелденетін табыс",
    label: "Telegram-бот · экрандалған Zcash төлемдері",
    h1a: "Жабық қолжетімділік.",
    h1b: "Дәлелденетін табыс.",
    lead: "Qaqpa жабық Telegram арналарына рұқсатнама сатады, екінші тарап шартын орындағанша ақшаны мәміледе ұстайды және бір айлық төлемдерді салық жобасына айналдырады. Zcash экрандалған балансынан төлесеңіз, блокчейн кімнің кімге қанша төлегенін көрсетпейді.",
    ctaBot: "Ботты ашу",
    ctaStart: "Сынақ төлемін жасау",
    note: "Тегін тестілік монеталар, шамамен 15 минут, тіркелусіз.",
    replayAria: "Төлем үлгісін қайталау",
  },
});

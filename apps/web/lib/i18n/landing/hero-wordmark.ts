// The "landing/hero-wordmark" namespace: the wordmark hero (sections/01-hero-wordmark.tsx), the second hero
// variant after Amina's "peak" mockup. EN, RU and KK are complete. KK needs a native proofread (Amina): the
// tagline, the lead, both buttons and the card.
//
// The wordmark itself is not here: it is "Qaqpa" in every language (shown as QAQPA).
// Facts behind the card (docs/how-it-works.md): the subscriber asks to join the channel, pays one QR code
// (ZIP-321, one per pass), and the bot approves the join request at 1 confirmation. Testnet only; the shell
// banner says so, the hero does not repeat it.
//
// Typography: no "→" glyph (the arrows are lucide icons); RU and KK quotes « »; a no-break space ties short
// RU prepositions and "1" to the next word, and a word joiner (U+2060) after a hyphen keeps "QR-код" and
// "Telegram-каналы" on one line, so no line starts with a lone word or half a compound. EN writes "QR code",
// as everywhere else on the site.

import { defineDict } from "../core";

export const heroWordmark = defineDict({
  en: {
    /** Top left, small. Two sentences: a narrow screen breaks between them, never inside one. */
    tagline: { a: "Private access.", b: "Provable income." },
    /** Screen-reader name of the h1 (the letters are drawn one by one and hidden from assistive tech). */
    name: "Qaqpa",
    // Kepil is custodial and unaudited (the operator holds the money), so never "safe" deals: say what it is.
    lead: "Paid Telegram channels, custodial escrow deals between people, and an AI accountant. Payments in shielded Zcash, records in tenge.",
    /** Primary button, goes to /start. The arrow is an icon. */
    see: "See a payment",
    /** Secondary button, goes to /creators. */
    creators: "For creators",
    /** The glass card, bottom right. */
    card: {
      body: "Qaqpa is Kazakh for “gate”. Ask to join the channel, scan and pay one QR\u00a0code, and the bot lets you in after 1\u00a0confirmation.",
      link: "How it works",
    },
    /** Accessible name of the card (role="note"). */
    cardAria: "What the name means",
  },
  ru: {
    tagline: { a: "Доступ — приватно.", b: "Доход — доказуемо." },
    lead: "Платные Telegram-\u2060каналы, кастодиальные эскроу-\u2060сделки между людьми и\u00a0ИИ-\u2060бухгалтер. Оплата в\u00a0защищённом Zcash, учёт в\u00a0тенге.",
    see: "Посмотреть оплату",
    creators: "Авторам",
    card: {
      body: "Qaqpa по-казахски «ворота». Попроситесь в\u00a0канал, оплатите один QR-\u2060код, и\u00a0бот впустит вас после 1\u00a0подтверждения.",
      link: "Как это работает",
    },
    cardAria: "Что значит название",
  },
  kk: {
    // Amina: proofread. "Доступ — приватно. Доход — доказуемо." in two short Kazakh sentences.
    tagline: { a: "Жабық қолжетімділік.", b: "Дәлелденетін табыс." },
    // Amina: proofread. ЖИ-бухгалтер as on /esep (lib/i18n/content.ts).
    // KK: proofread. "кастодиалды" as in the Kepil section, the bot and the deal pages; "эскроу мәмілелері" as in the
    // site description (lib/i18n/common.ts), which still says "кастодиалдық" there: the team should keep one form.
    lead: "Ақылы Telegram-\u2060арналар, адамдар арасындағы кастодиалды эскроу мәмілелері және ЖИ-\u2060бухгалтер. Төлем экрандалған Zcash-пен, есеп теңгемен.",
    see: "Төлемді көру",
    creators: "Авторларға",
    card: {
      body: "Qaqpa — қазақша «қақпа». Арнаға сұраныс жіберіңіз, бір QR-\u2060кодпен төлеңіз, бот 1\u00a0растаудан кейін кіргізеді.",
      link: "Бұл қалай жұмыс істейді",
    },
    cardAria: "Атаудың мағынасы",
  },
});

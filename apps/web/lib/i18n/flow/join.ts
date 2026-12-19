// Words of the plan link page, /join/[slug] (flow spec §5, D7; job J1): components/join/join-page.tsx, its route
// and its previews (/styleguide/flow/join/<fixture>). EN, RU and KK are complete, including the body lines the
// spec leaves to Amina (§5.5): nothing here falls back to RU on a Kazakh screen. The KK word for "pass" is
// «рұқсатнама» (D13). The coin unit arrives as {unit} (TAZ on testnet, ZEC on mainnet), never hard-coded.
// The period words ({period}, {days}) come from lib/format.ts in the reader's language; join-page.tsx puts the
// Kazakh ones in the dative case ("30 күнге") before they land here.
// The action errors that every page shares (rate limited, no connection, something went wrong) are common.ts
// error.*; only the one that belongs to this page lives here.
// Truth: the pass address is shielded; whether the chain also hides the payer and the amount depends on the
// wallet paying from a shielded balance, so the row says the address is shielded, not the payment. A number
// and its unit never part at a line end (U+00A0).

import { defineDict } from "../core";

export const joinCopy = defineDict({
  en: {
    meta: { title: "Get a pass" },
    label: "Private channel pass",
    /** The guide's own plan (slug "practice"); other plans keep the title their creator gave them. */
    practiceTitle: "Practice pass",
    card: "Price and what you get",
    price: {
      per: "per {period}",
      for: "for {period}",
      lifetime: "once, for lifetime",
    },
    rows: {
      shielded: "Paid in {unit} to a shielded address made only for your pass",
      confirm: "Access opens at 1\u00A0confirmation, usually within 2\u00A0minutes",
      grace: "{days} of grace after it ends",
    },
    period: "Period",
    button: "Get a pass",
    buttonDone: "Opening your pass",
    next: "Next you'll see the exact amount in {unit} and a QR for your wallet. Nothing is charged until you pay from your wallet.",
    telegram: "Have Telegram? Joining through the channel's invite link does the same, with the bot.",
    openInvite: "Open the invite",
    newTab: "opens in a new tab",
    guide: {
      lead: "New to Zcash?",
      link: "The guide walks you through it.",
    },
    errors: {
      gone: "This plan isn't on sale any more.",
    },
  },
  ru: {
    meta: { title: "Получить пропуск" },
    label: "Пропуск в закрытый канал",
    practiceTitle: "Учебный пропуск",
    card: "Цена и что входит",
    price: {
      per: "за {period}",
      for: "за {period}",
      lifetime: "один раз, навсегда",
    },
    rows: {
      shielded: "Оплата в {unit} на экранированный адрес только для вашего пропуска",
      confirm: "Доступ откроется после 1\u00A0подтверждения, обычно за 2\u00A0минуты",
      grace: "Льготный период: {days}",
    },
    period: "Срок",
    button: "Получить пропуск",
    buttonDone: "Открываем пропуск",
    next: "Дальше вы увидите точную сумму в {unit} и QR для кошелька. Ничего не списывается, пока вы не заплатите сами.",
    telegram: "Есть Telegram? Вход по приглашению канала делает то же самое, через бота.",
    openInvite: "Открыть приглашение",
    newTab: "откроется в новой вкладке",
    guide: {
      lead: "Впервые с Zcash?",
      link: "Гид проведёт вас по шагам.",
    },
    errors: {
      gone: "Этот тариф больше не продаётся.",
    },
  },
  kk: {
    meta: { title: "Рұқсатнама алу" },
    label: "Жабық арнаға рұқсатнама",
    practiceTitle: "Сынақ рұқсатнамасы",
    card: "Бағасы және не кіреді",
    price: {
      per: "{period}",
      for: "{period}",
      lifetime: "бір рет, мерзімсіз",
    },
    rows: {
      shielded: "{unit} тек рұқсатнамаңызға арналған экрандалған мекенжайға төленеді",
      confirm: "Қолжетімділік 1\u00A0растаудан кейін ашылады, әдетте 2\u00A0минут ішінде",
      grace: "Жеңілдік кезеңі: {days}",
    },
    period: "Мерзім",
    button: "Рұқсатнама алу",
    buttonDone: "Рұқсатнама ашылуда",
    next: "Келесі бетте {unit} түріндегі нақты соманы және әмиянға арналған QR-кодты көресіз. Әмияныңыздан өзіңіз төлемейінше ештеңе алынбайды.",
    telegram: "Telegram бар ма? Арнаның шақыру сілтемесімен кірсеңіз, бот дәл осындай рұқсатнама береді.",
    openInvite: "Шақыруды ашу",
    newTab: "жаңа қойындыда ашылады",
    guide: {
      lead: "Zcash-ті алғаш көріп тұрсыз ба?",
      link: "Нұсқаулық қадам-қадаммен көрсетеді.",
    },
    errors: {
      gone: "Бұл тариф енді сатылмайды.",
    },
  },
});

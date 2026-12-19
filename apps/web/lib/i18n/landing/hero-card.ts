// The "landing/hero-card" namespace: the sample pass card in the hero (.loop/web/landing-spec.md §2.2).
// EN, RU and KK are complete. KK needs a native proofread (Amina).
//
// Every figure here is invented and sits under the SampleTag: the channel, pass no. 1042, the amount. The chip
// words are not here: they come from lib/i18n/flow/states.ts through <StatusChip kind="pass">, the same words as
// the bot and the pay page. Facts behind the lines (docs/how-it-works.md): every pass gets its own shielded
// address; the bot says it has seen a payment at 0 confirmations (the server polls every 10 s) and approves the
// join request at 1 confirmation; the 30-day plan bought on 19 Dec runs to 18 Jan.

import { defineDict } from "../core";

export const heroCard = defineDict({
  en: {
    /** A channel name, the same in every language (ru and kk fall back to it). */
    title: "Almaty food notes",
    sub: "Pass no. 1042 · 30 days",
    /** One line under the chip, per phase. */
    line: {
      awaiting: "An address made for this pass only.",
      seen: "Seen in seconds. You’re in after 1 block.",
      youreIn: "Valid until 18 Jan. The bot lets you into the channel.",
    },
    /** Accessible name of the card. */
    aria: "Sample pass card",
  },
  ru: {
    sub: "Пропуск №1042 · 30 дней",
    line: {
      awaiting: "Адрес, созданный только для этого пропуска.",
      seen: "Виден за секунды. Доступ через 1 блок.",
      youreIn: "Действует до 18 янв. Бот впускает вас в канал.",
    },
    aria: "Пример карточки пропуска",
  },
  kk: {
    sub: "№1042 рұқсатнама · 30 күн",
    line: {
      awaiting: "Тек осы рұқсатнамаға жасалған мекенжай.",
      seen: "Бірнеше секундта көрінді. 1 блоктан кейін кіресіз.",
      youreIn: "18 қаңтарға дейін жарамды. Бот сізді арнаға кіргізеді.",
    },
    aria: "Рұқсатнама карточкасының үлгісі",
  },
});

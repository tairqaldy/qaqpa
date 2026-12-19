// The "landing/who-sees" namespace: section 05, the receipt X-ray (components/landing/sections/05-who-sees.tsx;
// .loop/web/landing-spec.md §6.2). The label cards beside the receipt have their own words (labels.ts).
//
// Truth source: docs/privacy.md, then README "Who can see what". The receipt is one sample pass payment made
// from a shielded balance in Zingo (a testnet wallet), so the chain shows only the txid and the block time; the
// Blockchain label card carries the transparent-address caveat. Every value here is invented and sits under the
// SampleTag; the txid is a short sample that matches no real transaction.
//
// EN, RU and KK are complete, so the section never mixes Kazakh and Russian beside the fully Kazakh label cards.
// KK needs a native proofread (Amina, open item O6); if a KK body line is removed, the section marks the RU
// fallback lang="ru".

import { defineDict } from "../core";

export const whoSees = defineDict({
  en: {
    label: "Who sees what",
    h2: "Every party, every field",
    lead: "Shielded payments hide a lot from the chain, not everything from everyone. Pick a viewer to see one pass payment the way they see it.",
    viewAs: "View as",
    v: {
      you: "You",
      chain: "Blockchain",
      telegram: "Telegram",
      creator: "Creator",
      ai: "Esep AI",
    },
    /** The disclosure that holds the two Kepil cards (the Kepil section tells the deal itself). */
    kepilMore: "Who sees what in a Kepil deal",
    receiptH: "Pass payment",
    /** Why the chain sees only two fields: the sample payer pays from a shielded balance. */
    receiptSub: "Paid from a shielded balance",
    /** {n} rolls through DigitRoll; {total} is the number of rows (8). */
    count: "{viewer} sees {n} of {total} fields",
    /** The payer's own view, in the second person. */
    countYou: "You see {n} of {total} fields",
    hiddenSr: "Hidden from {viewer}",
    /** After the date in the Time row when only the time of day is hidden (Esep AI is sent dates only). */
    hiddenClockSr: "time of day hidden from {viewer}",
    f: {
      plan: "Plan and price",
      amount: "Amount",
      address: "Pass address",
      txid: "Transaction ID",
      number: "Pass number",
      tg: "Telegram account",
      time: "Time",
      wallet: "Paying wallet",
    },
    val: {
      /** The sample channel (the hero card's), the same in every language. */
      title: "Almaty food notes",
      number: "no. {n}",
      /** The sample's date in each locale's short form; the time (14:32) is the same everywhere. */
      date: "19 Dec",
      wallet: "Your Zingo wallet",
    },
    keys: "Pass and deal links work like keys: anyone with the link can open that page. Don’t post them.",
    link: "Read the full privacy notes",
  },
  ru: {
    label: "Кто что видит",
    h2: "Каждая сторона, каждое поле",
    lead: "Экранированные платежи скрывают многое от блокчейна, но не всё и не от всех. Выберите, чьими глазами посмотреть на один платёж за пропуск.",
    viewAs: "Смотреть как",
    v: {
      you: "Вы",
      chain: "Блокчейн",
      telegram: "Telegram",
      creator: "Автор",
      ai: "ИИ Esep",
    },
    kepilMore: "Кто что видит в\u00A0сделке Kepil",
    receiptH: "Платёж за пропуск",
    receiptSub: "Оплачен с экранированного баланса",
    count: "{viewer}: видно {n} из {total} полей",
    countYou: "Вам видно {n} из {total} полей",
    hiddenSr: "Скрыто от: {viewer}",
    hiddenClockSr: "время суток скрыто от: {viewer}",
    f: {
      plan: "Тариф и цена",
      amount: "Сумма",
      address: "Адрес пропуска",
      txid: "ID транзакции",
      number: "Номер пропуска",
      tg: "Telegram-аккаунт",
      time: "Время",
      wallet: "Кошелёк плательщика",
    },
    val: {
      number: "№{n}",
      date: "19 дек.",
      wallet: "Ваш кошелёк Zingo",
    },
    keys: "Ссылки на пропуск и сделку работают как ключи: кто получил ссылку, тот откроет страницу. Не публикуйте их.",
    link: "Подробнее о приватности",
  },
  kk: {
    label: "Кім нені көреді",
    h2: "Әр тарап, әр өріс",
    lead: "Экрандалған төлемдер блокчейннен көп нәрсені жасырады, бірақ бәрін емес және бәрінен емес. Бір рұқсатнама төлемін кімнің көзімен қарайтыныңызды таңдаңыз.",
    viewAs: "Кім ретінде қарау",
    v: {
      you: "Сіз",
      chain: "Блокчейн",
      telegram: "Telegram",
      creator: "Автор",
      ai: "Esep ЖИ",
    },
    kepilMore: "Kepil мәмілесінде кім не көреді",
    receiptH: "Рұқсатнама төлемі",
    receiptSub: "Экрандалған баланстан төленген",
    count: "{viewer}: {total} өрістің {n} өрісі көрінеді",
    countYou: "Сізге {total} өрістің {n} өрісі көрінеді",
    hiddenSr: "{viewer} көрмейді",
    hiddenClockSr: "тәулік уақытын {viewer} көрмейді",
    f: {
      plan: "Тариф және баға",
      amount: "Сома",
      address: "Рұқсатнама мекенжайы",
      txid: "Транзакция ID",
      number: "Рұқсатнама нөмірі",
      tg: "Telegram аккаунты",
      time: "Уақыт",
      wallet: "Төлеуші әмияны",
    },
    val: {
      number: "№{n}",
      date: "19 жел.",
      wallet: "Сіздің Zingo әмияныңыз",
    },
    keys: "Рұқсатнама мен мәміле сілтемелері кілт сияқты: сілтемені алған адам сол бетті аша алады. Оларды жарияламаңыз.",
    link: "Құпиялылық туралы толығырақ",
  },
});

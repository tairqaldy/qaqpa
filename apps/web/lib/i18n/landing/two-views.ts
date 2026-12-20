// The "landing/two-views" namespace: section 04, the chain sees a payment, not the people
// (.loop/web/landing-spec.md §5.1). EN and RU are complete; KK is complete; its body text is a draft until
// Amina proofreads it (open item O6).
//
// Truth (README §2 "What works now" and §3, these win over the spec):
// - The payment is real: 0.00641309 TAZ (2 000 ₸) to pass 1001, 19 Dec 17:32 Astana, tx 67a41354…79ae30.
//   The amount, number and txid come from lib/proof.ts, never typed here.
// - The chain hides the sender and the amount only because this payment came from a shielded balance (README §3:
//   no transparent inputs or outputs); a payment from a transparent address shows that address and the amount.
//   The lead says so, next to the h2's claim.
// - No Block row: the block height is not in README §6.
// - `serverNote` keeps the left card honest (README §3 table): the creator's server also holds the member's Telegram
//   account until the pass ends, and does not see the payer's wallet, address or other transactions when the payer
//   pays from a shielded balance (the checked landing's wording).
// - f1 says watch-only for passes only, and f4 that Kepil is custodial (the operator's escrow wallet holds the money).
// - f3 does not claim every wallet opens the link: pass pages also have copy buttons (README §5, /p/<token>).
// - The lead names no sides ("left", "right"): the cards stack below 1024.
// - The explorer's "0.0001 TAZ from/to shielded pool" line is the fee (README §3: a 10,000 zat fee), not the
//   payment; `foot` says so. {fee} is <Money unit="TAZ">.
// - The Pool row and the hood's "Ironwood pool (NU6.3)" are README §3: this transaction, like the other six of 19 Dec,
//   is version 6 with an Ironwood bundle of 2 actions (docs/api-examples/ironwood/67a41354….json).
// KK: "Экрандалған" for "shielded", as the proof strip, the X-ray labels and /start say it.

import { defineDict } from "../core";

export const twoViews = defineDict({
  en: {
    label: "Built on Zcash",
    h2: "The chain sees a\u00A0payment, not the people",
    lead:
      "Our first live pass payment, 19 Dec on Zcash testnet, seen from both sides. It was paid from a shielded balance, so the explorer hides the sender and the amount; a payment from a transparent address shows that address and the amount.",
    leftH: "Creator’s server",
    rightH: "Public block explorer",
    serverNote:
      "For a pass bought in Telegram, the server also keeps the member’s Telegram account until the pass ends. It does not see the paying wallet, its address or its other payments, when the payer pays from a shielded balance.",
    r: {
      pass: "Pass",
      plan: "Plan",
      amount: "Amount",
      paidTo: "Paid to",
      seen: "Seen",
      type: "Type",
      sender: "Sender",
      receiver: "Receiver",
      fee: "Fee",
      pool: "Pool",
      tx: "Transaction ID",
      txShort: "Transaction",
    },
    v: {
      shielded: "Shielded",
      pool: "Ironwood, 2 actions",
      notShown: "not shown",
      paidTo: "Pass {number}’s own address",
      seen: "19 Dec, 17:32 (Astana)",
    },
    check: "Check it on the explorer",
    foot: "The explorer also lists {fee} leaving the shielded pool. That is the fee, not the payment.",
    f1: {
      h: "Watch-only for passes",
      b: "Pass payments go straight to the creator’s own wallet. The server reads them with a viewing key: it sees money arrive and can’t spend it.",
    },
    f2: {
      h: "One address per pass",
      b: "Each pass gets its own shielded address, so a payment can only match its own pass. The memo is never used for matching.",
    },
    f3: {
      h: "A standard payment link",
      b: "Pass pages show a ZIP-321 payment link and a QR code with the exact amount, and copy buttons for wallets that don’t open links.",
    },
    f4: {
      h: "Shielded payouts",
      b: "Kepil is custodial: the operator’s escrow wallet holds the buyer’s money, then pays out shielded to shielded, only to addresses with an Orchard receiver.",
    },
    hood: "Ironwood pool (NU6.3) · zecd (watch-only for passes) · ZIP-316 unified addresses · ZIP-321 payment links · ZIP-317 fees · Orchard receivers only",
    link: "How Qaqpa uses Zcash",
  },
  ru: {
    label: "На Zcash",
    h2: "Блокчейн видит платёж, но не людей",
    lead:
      "Наш первый живой платёж за пропуск, 19 дек., тестовая сеть Zcash, с двух сторон. Его оплатили с экранированного баланса, поэтому обозреватель скрывает отправителя и сумму; у платежа с прозрачного адреса видны этот адрес и сумма.",
    leftH: "Сервер автора",
    rightH: "Публичный обозреватель блоков",
    serverNote:
      "Для пропуска, купленного в Telegram, сервер хранит и Telegram-аккаунт участника, пока действует пропуск. Кошелёк плательщика, его адрес и другие платежи он не видит, если платят с экранированного баланса.",
    r: {
      pass: "Пропуск",
      plan: "Тариф",
      amount: "Сумма",
      paidTo: "Куда",
      seen: "Получен",
      type: "Тип",
      sender: "Отправитель",
      receiver: "Получатель",
      fee: "Комиссия",
      pool: "Пул",
      tx: "ID транзакции",
      txShort: "Транзакция",
    },
    v: {
      shielded: "Экранированная",
      pool: "Ironwood, 2 действия",
      notShown: "скрыто",
      paidTo: "Собственный адрес пропуска {number}",
      seen: "19 дек., 17:32 (Астана)",
    },
    check: "Проверить в обозревателе",
    foot: "Обозреватель также показывает {fee}, вышедшие из экранированного пула. Это комиссия, а не платёж.",
    f1: {
      h: "Пропуска: только наблюдение",
      b: "Оплата пропусков идёт прямо в кошелёк автора. Сервер читает её по ключу просмотра: видит поступления, но не может их потратить.",
    },
    f2: {
      h: "Свой адрес у каждого пропуска",
      b: "У каждого пропуска свой экранированный адрес, поэтому платёж совпадает только со своим пропуском. Мемо для сопоставления не используется.",
    },
    f3: {
      h: "Стандартная платёжная ссылка",
      b: "На странице пропуска есть платёжная ссылка ZIP-321 и QR-код с точной суммой, а для кошельков без поддержки ссылок — кнопки копирования.",
    },
    f4: {
      h: "Выплаты тоже экранированы",
      b: "Kepil — кастодиальный: эскроу-кошелёк оператора держит деньги покупателя, а выплачивает из экранированного в экранированный и только на адреса с получателем Orchard.",
    },
    hood: "Пул Ironwood (NU6.3) · zecd (для пропусков только наблюдение) · ZIP-316 единые адреса · ZIP-321 платёжные ссылки · ZIP-317 комиссии · только получатели Orchard",
    link: "Как Qaqpa использует Zcash",
  },
  kk: {
    label: "Zcash негізінде",
    h2: "Блокчейн төлемді көреді, адамдарды емес",
    lead: "Рұқсатнама үшін алғашқы нақты төлеміміз, 19 желтоқсан, Zcash тестілік желісі, екі жақтан қарағанда. Ол экрандалған баланстан төленген, сондықтан блок шолушысы жіберуші мен соманы жасырады; ашық мекенжайдан жасалған төлемде сол мекенжай мен сома көрінеді.",
    leftH: "Автор сервері",
    rightH: "Ашық блок шолушысы",
    serverNote: "Telegram-да сатып алынған рұқсатнама үшін сервер мүшенің Telegram аккаунтын да рұқсатнама біткенше сақтайды. Экрандалған баланстан төленсе, сервер төлеуші әмиянды, оның мекенжайын және басқа төлемдерін көрмейді.",
    r: {
      pass: "Рұқсатнама",
      plan: "Тариф",
      amount: "Сома",
      paidTo: "Қайда",
      seen: "Келді",
      type: "Түрі",
      sender: "Жіберуші",
      receiver: "Алушы",
      fee: "Комиссия",
      pool: "Пул",
      tx: "Транзакция ID",
      txShort: "Транзакция",
    },
    v: {
      shielded: "Экрандалған",
      pool: "Ironwood, 2 әрекет",
      notShown: "көрсетілмейді",
      paidTo: "{number} рұқсатнаманың жеке мекенжайы",
      seen: "19 жел., 17:32 (Астана)",
    },
    check: "Шолушыда тексеру",
    foot: "Блок шолушысы экрандалған пулдан шыққан {fee} сомасын да көрсетеді. Бұл төлем емес, комиссия.",
    f1: { h: "Рұқсатнамалар: тек бақылау", b: "Рұқсатнама төлемдері тікелей автордың өз әмиянына түседі. Сервер оларды көру кілтімен оқиды: ақшаның түскенін көреді, бірақ жұмсай алмайды." },
    f2: { h: "Әр рұқсатнамаға жеке мекенжай", b: "Әр рұқсатнаманың өз экрандалған мекенжайы бар, сондықтан төлем тек өз рұқсатнамасына сәйкес келеді. Сәйкестендіру үшін мемо ешқашан қолданылмайды." },
    f3: { h: "Стандартты төлем сілтемесі", b: "Рұқсатнама бетінде ZIP-321 төлем сілтемесі мен дәл сомасы бар QR-код, ал сілтеме ашпайтын әмияндар үшін көшіру батырмалары бар." },
    f4: { h: "Төлемдер де экрандалған", b: "Kepil кастодиалды: оператордың эскроу әмияны сатып алушының ақшасын ұстайды, содан кейін экрандалған баланстан экрандалған мекенжайға, тек Orchard алушысы бар мекенжайларға төлейді." },
    hood: "Ironwood пулы (NU6.3) · zecd (рұқсатнамаларды тек бақылайды) · ZIP-316 бірыңғай мекенжайлары · ZIP-321 төлем сілтемелері · ZIP-317 комиссиялары · тек Orchard алушылары",
    link: "Qaqpa Zcash-ты қалай қолданады",
  },
});

// The "labels" namespace: the privacy label cards of the landing's X-ray (05) and the two Kepil cards
// (components/landing/parts/privacy-labels.tsx; landing-spec §6.3).
//
// Truth source: docs/privacy.md, then README "Who can see what". Keep them in step.
// - docs/privacy.md assumes the payer sends from a shielded balance. A payment from a transparent address
//   shows that address and the amount on the chain, and anyone who knows the time and amount (Telegram, the
//   creator, the Kepil operator) can link it. So every "never" that depends on it sits under `shielded`, which
//   the card labels "Never sees if you pay from a shielded balance" (or "Also, if …" below a plain never-list).
// - Telegram: pass messages carry the amount, the pass address and the pass number; deal messages carry
//   payout and refund txids and the payout or refund address each side types; join timing can point to a
//   shielded transaction. So Telegram has no txid in its never-list, and its note names the deal items.
// - Creator: the server stores each received payment's txid and memo (receipts, packages/core/src/passes.ts).
// - Esep AI: buildEsepPayload sends dates, plan names, amounts in ZEC and tenge, and totals; never addresses,
//   txids, Telegram ids, memos or pass numbers. The model is OVERPAY_MODEL, openai/gpt-5-mini by default.
// - Kepil payouts go only to addresses with an Orchard receiver, so the other side never sees them.
// - The other side gets the payout or refund txid in the bot (texts.ts "deal.released", "deal.refunded"), as the
//   Kepil timeline says; its card lists it.
// Lists render in key order. Each chip is read alone, so none starts with a pronoun ("Its …"). KK is complete, so a card never mixes Kazakh and Russian; it needs a native proofread (O6).

import { defineDict } from "../core";

export const labels = defineDict({
  en: {
    sees: "Sees",
    never: "Never sees",
    neverIfShielded: "Never sees if you pay from a shielded balance",
    ifShieldedAlso: "Also, if you pay from a shielded balance",
    kepilH: "In a Kepil deal",
    name: {
      you: "You",
      chain: "Blockchain",
      telegram: "Telegram",
      creator: "Creator",
      ai: "Esep AI",
    },
    you: {
      role: "You paid. Your wallet keeps the full record.",
      sees: {
        plan: "Plan and price",
        amount: "Amount",
        address: "Pass address",
        txid: "Transaction ID",
        number: "Pass number",
        tg: "Your Telegram account",
        time: "Time",
        wallet: "Your wallet",
      },
    },
    chain: {
      role: "Anyone can read the Zcash chain.",
      sees: {
        happened: "That a payment happened",
        fee: "The transaction fee",
        txid: "Transaction ID",
        time: "Block time",
      },
      never: {
        receiver: "Receiver",
        memo: "Memo",
        address: "Pass address",
        tg: "Telegram account",
      },
      shielded: {
        sender: "Sender",
        amount: "Amount",
      },
      note: "A payment from a transparent address shows that address and the amount.",
    },
    telegram: {
      role: "Runs your chat with the bot and the channel.",
      sees: {
        price: "Price and amount in bot chats",
        address: "Pass address",
        number: "Pass number",
        account: "Your Telegram account",
        joined: "That you joined the channel, and when",
        seen: "When the payment was seen",
      },
      shielded: {
        wallet: "Which wallet paid",
        balance: "Your wallet’s balance",
      },
      note: "Bot chats aren’t end-to-end encrypted. In a Kepil deal Telegram also sees the payout or refund address you type and the payout or refund transaction ID.",
    },
    creator: {
      role: "Runs the Qaqpa server for their channel.",
      sees: {
        plan: "Plan and amount",
        address: "Pass address and number",
        txid: "Transaction ID",
        memo: "Memo",
        tg: "Your Telegram account, until the pass ends",
      },
      shielded: {
        wallet: "Which wallet paid",
        balance: "Your wallet’s balance and other payments",
      },
      note: "The dashboard shows pass numbers and totals, not Telegram accounts.",
    },
    ai: {
      role: "Overpay and the model behind it (openai/gpt-5-mini by default) write the income explanation.",
      sees: {
        dates: "Dates",
        plans: "Plan names",
        amounts: "Amounts in {unit} and tenge",
        totals: "Totals",
      },
      never: {
        addresses: "Addresses",
        txids: "Transaction IDs",
        tg: "Telegram accounts",
        memos: "Memos",
        numbers: "Pass numbers",
      },
    },
    op: {
      h: "Kepil operator",
      role: "Custodial: the operator’s escrow wallet holds the money until the deal ends.",
      sees: {
        terms: "Deal terms and amounts",
        tg: "Both Telegram accounts",
        addresses: "Payout and refund addresses",
        txids: "Transaction IDs",
      },
      shielded: {
        balance: "Either side’s balance",
        history: "Other payments from your wallet",
      },
    },
    side: {
      h: "The other side",
      role: "The person you deal with.",
      sees: {
        tg: "Your Telegram account (you agreed the deal there)",
        terms: "Terms and status",
        address: "The deal’s payment address, if they pay",
        txid: "The payout or refund transaction ID",
      },
      never: {
        address: "Your payout or refund address",
      },
    },
  },
  ru: {
    sees: "Видит",
    never: "Не видит",
    neverIfShielded: "Не видит, если платите с экранированного баланса",
    ifShieldedAlso: "Также, если платите с экранированного баланса",
    kepilH: "В сделке Kepil",
    name: {
      you: "Вы",
      chain: "Блокчейн",
      telegram: "Telegram",
      creator: "Автор",
      ai: "ИИ Esep",
    },
    you: {
      role: "Вы заплатили. Полная запись хранится в вашем кошельке.",
      sees: {
        plan: "Тариф и цену",
        amount: "Сумму",
        address: "Адрес пропуска",
        txid: "ID транзакции",
        number: "Номер пропуска",
        tg: "Ваш Telegram-аккаунт",
        time: "Время",
        wallet: "Ваш кошелёк",
      },
    },
    chain: {
      role: "Блокчейн Zcash может читать любой.",
      sees: {
        happened: "Факт платежа",
        fee: "Комиссию транзакции",
        txid: "ID транзакции",
        time: "Время блока",
      },
      never: {
        receiver: "Получателя",
        memo: "Мемо",
        address: "Адрес пропуска",
        tg: "Telegram-аккаунт",
      },
      shielded: {
        sender: "Отправителя",
        amount: "Сумму",
      },
      note: "Платёж с прозрачного адреса показывает этот адрес и сумму.",
    },
    telegram: {
      role: "Ваш чат с ботом и сам канал работают в Telegram.",
      sees: {
        price: "Цену и сумму в чате с ботом",
        address: "Адрес пропуска",
        number: "Номер пропуска",
        account: "Ваш Telegram-аккаунт",
        joined: "Что вы вступили в канал, и когда",
        seen: "Когда был замечен платёж",
      },
      shielded: {
        wallet: "Каким кошельком платили",
        balance: "Баланс вашего кошелька",
      },
      note: "Чаты с ботом не защищены сквозным шифрованием. В сделке Kepil Telegram видит и адрес выплаты или возврата, который вы вводите, и ID транзакции выплаты или возврата.",
    },
    creator: {
      role: "Держит сервер Qaqpa для своего канала.",
      sees: {
        plan: "Тариф и сумму",
        address: "Адрес и номер пропуска",
        txid: "ID транзакции",
        memo: "Мемо",
        tg: "Ваш Telegram-аккаунт, пока действует пропуск",
      },
      shielded: {
        wallet: "Каким кошельком платили",
        balance: "Баланс и другие платежи вашего кошелька",
      },
      note: "В кабинете — номера пропусков и суммы, без Telegram-аккаунтов.",
    },
    ai: {
      role: "Объяснение дохода пишут Overpay и модель за ним (по умолчанию openai/gpt-5-mini).",
      sees: {
        dates: "Даты",
        plans: "Названия тарифов",
        amounts: "Суммы в {unit} и тенге",
        totals: "Итоги",
      },
      never: {
        addresses: "Адреса",
        txids: "ID транзакций",
        tg: "Telegram-аккаунты",
        memos: "Мемо",
        numbers: "Номера пропусков",
      },
    },
    op: {
      h: "Оператор Kepil",
      role: "Кастодиально: деньги лежат на эскроу-кошельке оператора, пока сделка не закончится.",
      sees: {
        terms: "Условия и суммы",
        tg: "Оба Telegram-аккаунта",
        addresses: "Адреса выплаты и возврата",
        txids: "ID транзакций",
      },
      shielded: {
        balance: "Балансы сторон",
        history: "Другие платежи вашего кошелька",
      },
    },
    side: {
      h: "Другая сторона",
      role: "Тот, с кем вы заключаете сделку.",
      sees: {
        tg: "Ваш Telegram-аккаунт (вы договорились там)",
        terms: "Условия и статус",
        address: "Адрес оплаты сделки, если платят они",
        txid: "ID транзакции выплаты или возврата",
      },
      never: {
        address: "Ваш адрес выплаты или возврата",
      },
    },
  },
  kk: {
    sees: "Көреді",
    never: "Көрмейді",
    neverIfShielded: "Көрмейді, егер экрандалған баланстан төлесеңіз",
    ifShieldedAlso: "Экрандалған баланстан төлесеңіз, тағы",
    kepilH: "Kepil мәмілесінде",
    name: {
      you: "Сіз",
      chain: "Блокчейн",
      telegram: "Telegram",
      creator: "Автор",
      ai: "Esep ЖИ",
    },
    you: {
      role: "Сіз төледіңіз. Толық жазба әмияныңызда сақталады.",
      sees: {
        plan: "Тариф және баға",
        amount: "Сома",
        address: "Рұқсатнама мекенжайы",
        txid: "Транзакция ID",
        number: "Рұқсатнама нөмірі",
        tg: "Telegram аккаунтыңыз",
        time: "Уақыт",
        wallet: "Әмияныңыз",
      },
    },
    chain: {
      role: "Zcash блокчейнін кез келген адам оқи алады.",
      sees: {
        happened: "Төлем болғаны",
        fee: "Транзакция комиссиясы",
        txid: "Транзакция ID",
        time: "Блок уақыты",
      },
      never: {
        receiver: "Алушы",
        memo: "Мемо",
        address: "Рұқсатнама мекенжайы",
        tg: "Telegram аккаунты",
      },
      shielded: {
        sender: "Жіберуші",
        amount: "Сома",
      },
      note: "Ашық мекенжайдан жасалған төлем сол мекенжай мен соманы көрсетеді.",
    },
    telegram: {
      role: "Бот чаты мен арна Telegram арқылы жұмыс істейді.",
      sees: {
        price: "Бот чатындағы баға мен сома",
        address: "Рұқсатнама мекенжайы",
        number: "Рұқсатнама нөмірі",
        account: "Telegram аккаунтыңыз",
        joined: "Арнаға қосылғаныңыз және қашан",
        seen: "Төлем қашан көрінгені",
      },
      shielded: {
        wallet: "Қай әмиян төлегені",
        balance: "Әмияныңыздың балансы",
      },
      note: "Бот чаттары өтпелі шифрлаумен қорғалмаған. Kepil мәмілесінде Telegram сіз жазған төлем не қайтару мекенжайын және оның транзакция ID-ін де көреді.",
    },
    creator: {
      role: "Өз арнасы үшін Qaqpa серверін жүргізеді.",
      sees: {
        plan: "Тариф пен сома",
        address: "Рұқсатнама мекенжайы мен нөмірі",
        txid: "Транзакция ID",
        memo: "Мемо",
        tg: "Рұқсатнама біткенше Telegram аккаунтыңыз",
      },
      shielded: {
        wallet: "Қай әмиян төлегені",
        balance: "Әмияныңыздың балансы мен басқа төлемдері",
      },
      note: "Кабинетте Telegram аккаунттары емес, рұқсатнама нөмірлері мен қорытындылар көрінеді.",
    },
    ai: {
      role: "Табыс түсіндірмесін Overpay және оның артындағы модель (әдепкіде openai/gpt-5-mini) жазады.",
      sees: {
        dates: "Күндер",
        plans: "Тариф атаулары",
        amounts: "{unit} және теңгедегі сомалар",
        totals: "Қорытындылар",
      },
      never: {
        addresses: "Мекенжайлар",
        txids: "Транзакция ID-лері",
        tg: "Telegram аккаунттары",
        memos: "Мемо",
        numbers: "Рұқсатнама нөмірлері",
      },
    },
    op: {
      h: "Kepil операторы",
      role: "Кастодиалды: мәміле аяқталғанша ақшаны оператордың эскроу әмияны ұстайды.",
      sees: {
        terms: "Мәміле шарттары мен сомалары",
        tg: "Екі Telegram аккаунты",
        addresses: "Төлем және қайтару мекенжайлары",
        txids: "Транзакция ID-лері",
      },
      shielded: {
        balance: "Тараптардың балансы",
        history: "Әмияныңыздың басқа төлемдері",
      },
    },
    side: {
      h: "Екінші тарап",
      role: "Сіз мәміле жасасатын адам.",
      sees: {
        tg: "Telegram аккаунтыңыз (мәмілені сонда келістіңіз)",
        terms: "Шарттар мен күй",
        address: "Мәміленің төлем мекенжайы (олар төлесе)",
        txid: "Төлем немесе қайтару транзакциясының ID-і",
      },
      never: {
        address: "Төлем немесе қайтару мекенжайыңыз",
      },
    },
  },
});

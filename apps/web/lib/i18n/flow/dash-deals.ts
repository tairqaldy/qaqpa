// Words of the operator's Kepil deals (flow spec §6.6, §7.2; job B5): components/dashboard/deals-page.tsx and
// resolve-tray.tsx. EN, RU and KK are complete: `ru` and `kk` are typed as the full English shape, so a missing key is a
// type error and nothing on a Kazakh screen falls back to Russian. Product, network and bot names stay Latin (Kepil,
// Telegram, TAZ, @atd_zcash_bot); RU and KK write "Kepil №{id}" as the bot does.
// Facts behind the copy (read, not guessed):
//   packages/core/src/deals.ts resolveDispute: release moves a disputed deal to verified, and the payout job then
//     sends price − fee to the seller; refund starts a refund of what the buyer paid less the network fee, and Kepil
//     keeps no fee on it; retry_payout works only on a payout marked failed ("There is no failed payout to retry").
//   runPayouts: the escrow wallet spends money received from others once zecd counts it spendable (about 10
//     confirmations), so a decision is paid out after the deposit has 10 confirmations.
//   apps/server/src/http/app.ts adminDeals: each row may carry acceptedWithoutTelegram (packages/core/src/db.ts: that
//     side kept its address and the timers but lost its page link, and only the operator can reach it).
// Status words come from lib/i18n/flow/states.ts through StatusChip, never from here.

import { defineDict, type Strings } from "../core";

const en = {
  title: "Kepil deals",
  /** Under the title. Kepil is custodial every time it holds money (flow spec, rules). */
  sub: "Kepil is custodial: its escrow wallet holds the buyer's money until a deal ends. The two sides act in the bot; you decide disputes here.",
  openBot: "Open the bot",
  escrow: {
    /** Under the list. {spendable} and {open} are amounts with the unit. */
    line: "Kepil's wallet: {spendable} spendable, {open} in open deals",
    short: "The escrow wallet holds less than the open deals ({spendable} for {open}). Check it before releasing anything.",
    down: "The escrow wallet isn't answering. Check it before deciding anything.",
    off: "Kepil escrow is off on this server.",
    /** The line under the list when the wallet holds at least what the open deals hold. */
    covers: "Kepil's wallet covers every open deal: {spendable} spendable for {open} held in open deals.",
    /** The same line, in red, when it doesn't. {short}: the difference with the unit. */
    shortBy: "Short by {short}: Kepil's wallet has {spendable} spendable for {open} held in open deals.",
  },
  filters: {
    label: "Show deals",
    needs: "Needs you",
    open: "Open",
    finished: "Finished",
    all: "All",
  },
  kinds: { service: "Service", tg_channel: "Channel sale", tg_username: "Username sale" },
  row: {
    title: "Kepil #{id}",
    opened: "Opened {date}",
    deliverBy: "Deliver by {date}",
    /** Read before the price by screen readers. */
    price: "Price",
    fee: "Fee {fee}",
    /** Refunded, expired or cancelled: Kepil kept nothing. */
    noFee: "No fee",
    late: "Late payment {zec} will be refunded",
    disputed: "The buyer reported a problem. Kepil holds the money until you decide.",
    noTelegram: "One side accepted before the Telegram check and has no page link now. Only you can reach them.",
    release: "Release to seller",
    refund: "Refund buyer",
    more: "More for Kepil #{id}",
    retry: "Retry payout",
    /** The deal's terms were drafted by the AI (AdminDealRow.ai). {cost}: "0.41 ¢"; {fee}: Kepil's fee with the unit. */
    ai: "AI terms {cost} via Overpay, against a {fee} fee",
    aiNoFee: "AI terms {cost} via Overpay",
    /** The chip of a `verified` deal: release approved (by the buyer, or by you in a dispute); the payout comes next. */
    verified: "Release approved",
    decided: {
      release: "You released it. Kepil pays the seller once the deposit has 10 confirmations.",
      refund: "You refunded it. Kepil pays the buyer back once the deposit has 10 confirmations.",
      retry: "The payout is queued again.",
    },
  },
  empty: {
    none: { title: "No Kepil deals yet", body: "Deals start in the bot: send /deal to @atd_zcash_bot." },
    needs: { title: "Nothing needs you" },
    open: { title: "No open deals" },
    finished: { title: "No finished deals yet" },
    showOpen: "Show open deals",
    showAll: "Show all deals",
  },
  tray: {
    /** {amount}: price − fee with the unit. */
    releaseTitle: "Release {amount} to the seller of Kepil #{id}?",
    refundTitle: "Refund Kepil #{id} to the buyer?",
    retryTitle: "Retry the payout of Kepil #{id}?",
    readFirst: "Read both sides in the bot first.",
    body: "Kepil sends the money after the deposit has 10 confirmations. This can't be undone.",
    retryLine: "Use this only after a failed payout.",
    retryBody: "Kepil sends the payout again from its escrow wallet. The server refuses if this payout hasn't failed.",
    facts: {
      deal: "Deal",
      price: "Price",
      fee: "Kepil fee",
      toSeller: "To the seller",
      toBuyer: "Back to the buyer",
      toBuyerValue: "What the buyer paid, less the network fee",
      noFee: "None on a refund",
    },
    confirm: { release: "Release", refund: "Refund", retry: "Retry payout" },
    done: "Sent",
    doneSaid: "Decision sent for Kepil #{id}.",
    cancel: "Cancel",
    errors: {
      notDisputed: "Kepil #{id} isn't waiting for a decision any more. Reload the list to see where it is.",
      notFunded: "Kepil #{id} isn't fully paid, so it can't be released.",
      noRefund: "Kepil #{id} has no refund address, or nothing to refund.",
      noFailed: "Kepil #{id} has no failed payout to retry.",
      notFound: "Kepil #{id} isn't on this server.",
    },
    reload: "Reload the list",
  },
};

const ru: Strings<typeof en> = {
  title: "Сделки Kepil",
  sub: "Kepil — кастодиальный: деньги покупателя лежат в его эскроу-кошельке, пока сделка не закончится. Стороны действуют в боте, а споры решаете вы здесь.",
  openBot: "Открыть бота",
  escrow: {
    line: "Кошелёк Kepil: доступно {spendable}, в открытых сделках {open}",
    short: "В эскроу-кошельке меньше, чем в открытых сделках ({spendable} при {open}). Проверьте его, прежде чем что-то выплачивать.",
    down: "Эскроу-кошелёк не отвечает. Проверьте его, прежде чем что-то решать.",
    off: "Эскроу Kepil на этом сервере выключен.",
    covers: "Кошелёк Kepil покрывает все открытые сделки: доступно {spendable} при {open} в открытых сделках.",
    shortBy: "Не хватает {short}: в кошельке Kepil доступно {spendable} при {open} в открытых сделках.",
  },
  filters: {
    label: "Показать сделки",
    needs: "Ждут вас",
    open: "Открытые",
    finished: "Завершённые",
    all: "Все",
  },
  kinds: { service: "Услуга", tg_channel: "Продажа канала", tg_username: "Продажа юзернейма" },
  row: {
    title: "Kepil №{id}",
    opened: "Открыта {date}",
    deliverBy: "Срок {date}",
    price: "Цена",
    fee: "Комиссия {fee}",
    noFee: "Без комиссии",
    late: "Поздний платёж {zec} будет возвращён",
    disputed: "Покупатель сообщил о проблеме. Деньги остаются у Kepil, пока вы не решите.",
    noTelegram: "Одна сторона приняла сделку до проверки Telegram и теперь без ссылки на страницу. Связаться с ней можете только вы.",
    release: "Выплатить продавцу",
    refund: "Вернуть покупателю",
    more: "Ещё для Kepil №{id}",
    retry: "Повторить выплату",
    ai: "Условия от ИИ: {cost} через Overpay при комиссии {fee}",
    aiNoFee: "Условия от ИИ: {cost} через Overpay",
    verified: "Выплата одобрена",
    decided: {
      release: "Вы выплатили продавцу. Kepil отправит деньги, когда у депозита будет 10 подтверждений.",
      refund: "Вы вернули деньги покупателю. Kepil отправит их, когда у депозита будет 10 подтверждений.",
      retry: "Выплата снова в очереди.",
    },
  },
  empty: {
    none: { title: "Сделок Kepil пока нет", body: "Сделки начинаются в боте: отправьте /deal боту @atd_zcash_bot." },
    needs: { title: "Ничего не требует вашего решения" },
    open: { title: "Открытых сделок нет" },
    finished: { title: "Завершённых сделок пока нет" },
    showOpen: "Показать открытые сделки",
    showAll: "Показать все сделки",
  },
  tray: {
    releaseTitle: "Выплатить {amount} продавцу по Kepil №{id}?",
    refundTitle: "Вернуть деньги по Kepil №{id} покупателю?",
    retryTitle: "Повторить выплату по Kepil №{id}?",
    readFirst: "Сначала прочитайте обе стороны в боте.",
    body: "Kepil отправит деньги, когда у депозита будет 10 подтверждений. Отменить это нельзя.",
    retryLine: "Используйте это только после неудачной выплаты.",
    retryBody: "Kepil снова отправит выплату из эскроу-кошелька. Если эта выплата не помечена как неудачная, сервер откажет.",
    facts: {
      deal: "Сделка",
      price: "Цена",
      fee: "Комиссия Kepil",
      toSeller: "Продавцу",
      toBuyer: "Покупателю вернётся",
      toBuyerValue: "Сколько он заплатил, минус комиссия сети",
      noFee: "При возврате не берётся",
    },
    confirm: { release: "Выплатить", refund: "Вернуть", retry: "Повторить выплату" },
    done: "Отправлено",
    doneSaid: "Решение по Kepil №{id} отправлено.",
    cancel: "Отмена",
    errors: {
      notDisputed: "Kepil №{id} больше не ждёт решения. Обновите список, чтобы увидеть, где сделка сейчас.",
      notFunded: "Kepil №{id} оплачена не полностью, выплатить её нельзя.",
      noRefund: "У Kepil №{id} нет адреса возврата или нечего возвращать.",
      noFailed: "У Kepil №{id} нет неудачной выплаты, которую можно повторить.",
      notFound: "Kepil №{id} на этом сервере нет.",
    },
    reload: "Обновить список",
  },
};

const kk: Strings<typeof en> = {
  title: "Kepil мәмілелері",
  sub: "Kepil кастодиалды: мәміле аяқталғанша сатып алушының ақшасын оның эскроу әмияны сақтайды. Тараптар ботта әрекет етеді, ал дауларды осында сіз шешесіз.",
  openBot: "Ботты ашу",
  escrow: {
    line: "Kepil әмияны: жұмсауға болатыны {spendable}, ашық мәмілелерде {open}",
    short: "Эскроу әмиянындағы ақша ашық мәмілелерден аз ({open} орнына {spendable}). Бірдеңе төлемес бұрын оны тексеріңіз.",
    down: "Эскроу әмияны жауап бермей тұр. Шешім қабылдамас бұрын оны тексеріңіз.",
    off: "Бұл серверде Kepil эскроуы өшірулі.",
    covers: "Kepil әмияны барлық ашық мәмілені жабады: ашық мәмілелердегі {open} үшін жұмсауға болатыны {spendable}.",
    shortBy: "{short} жетпейді: ашық мәмілелердегі {open} үшін Kepil әмиянында жұмсауға болатыны {spendable}.",
  },
  filters: {
    label: "Мәмілелерді көрсету",
    needs: "Сізді күтеді",
    open: "Ашық",
    finished: "Аяқталған",
    all: "Барлығы",
  },
  kinds: { service: "Қызмет", tg_channel: "Арна сату", tg_username: "Юзернейм сату" },
  row: {
    title: "Kepil №{id}",
    opened: "Ашылды: {date}",
    deliverBy: "Мерзімі: {date}",
    price: "Бағасы",
    fee: "Комиссия {fee}",
    noFee: "Комиссиясыз",
    late: "Кешіккен төлем {zec} қайтарылады",
    disputed: "Сатып алушы мәселе туралы хабарлады. Сіз шешкенше ақша Kepil-де қалады.",
    noTelegram: "Бір тарап мәмілені Telegram тексерісіне дейін қабылдаған, енді оның бет сілтемесі жоқ. Оған тек сіз хабарласа аласыз.",
    release: "Сатушыға төлеу",
    refund: "Сатып алушыға қайтару",
    more: "Kepil №{id}: басқа әрекеттер",
    retry: "Төлемді қайталау",
    ai: "ЖИ шарттары: Overpay арқылы {cost}, комиссия {fee}",
    aiNoFee: "ЖИ шарттары: Overpay арқылы {cost}",
    verified: "Төлем мақұлданды",
    decided: {
      release: "Сіз сатушыға төлеуді таңдадыңыз. Депозит 10 растау жинағанда Kepil ақшаны жібереді.",
      refund: "Сіз сатып алушыға қайтаруды таңдадыңыз. Депозит 10 растау жинағанда Kepil ақшаны қайтарады.",
      retry: "Төлем қайтадан кезекке қойылды.",
    },
  },
  empty: {
    none: { title: "Kepil мәмілелері әлі жоқ", body: "Мәмілелер ботта басталады: @atd_zcash_bot ботына /deal жіберіңіз." },
    needs: { title: "Сіздің шешіміңізді күтетін ештеңе жоқ" },
    open: { title: "Ашық мәмілелер жоқ" },
    finished: { title: "Аяқталған мәмілелер әлі жоқ" },
    showOpen: "Ашық мәмілелерді көрсету",
    showAll: "Барлық мәмілелерді көрсету",
  },
  tray: {
    releaseTitle: "Kepil №{id} сатушысына {amount} төлейсіз бе?",
    refundTitle: "Kepil №{id} ақшасын сатып алушыға қайтарасыз ба?",
    retryTitle: "Kepil №{id} төлемін қайталайсыз ба?",
    readFirst: "Алдымен ботта екі тараптың да сөзін оқыңыз.",
    body: "Депозит 10 растау жинағанда Kepil ақшаны жібереді. Мұны кері қайтару мүмкін емес.",
    retryLine: "Мұны тек төлем сәтсіз болғаннан кейін қолданыңыз.",
    retryBody: "Kepil төлемді эскроу әмиянынан қайта жібереді. Бұл төлем сәтсіз болмаса, сервер бас тартады.",
    facts: {
      deal: "Мәміле",
      price: "Бағасы",
      fee: "Kepil комиссиясы",
      toSeller: "Сатушыға",
      toBuyer: "Сатып алушыға қайтады",
      toBuyerValue: "Сатып алушы төлеген сома, желі комиссиясы шегеріледі",
      noFee: "Қайтаруда алынбайды",
    },
    confirm: { release: "Төлеу", refund: "Қайтару", retry: "Төлемді қайталау" },
    done: "Жіберілді",
    doneSaid: "Kepil №{id} бойынша шешім жіберілді.",
    cancel: "Бас тарту",
    errors: {
      notDisputed: "Kepil №{id} енді шешім күтпейді. Мәміленің қазір қай кезеңде екенін көру үшін тізімді жаңартыңыз.",
      notFunded: "Kepil №{id} толық төленбеген, сондықтан оны төлеуге болмайды.",
      noRefund: "Kepil №{id} мәмілесінде қайтару мекенжайы жоқ немесе қайтаратын ештеңе жоқ.",
      noFailed: "Kepil №{id} мәмілесінде қайталайтын сәтсіз төлем жоқ.",
      notFound: "Kepil №{id} бұл серверде жоқ.",
    },
    reload: "Тізімді жаңарту",
  },
};

export const dashDeals = defineDict({ en, ru, kk });

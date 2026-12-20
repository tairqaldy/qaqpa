// Words of the operator's Kepil deals (flow spec §6.6, §7.2; job B5): components/dashboard/deals-page.tsx and
// resolve-tray.tsx. EN, RU and KK are complete: `ru` and `kk` are typed as the full English shape, so a missing key is a
// type error and nothing on a Kazakh screen falls back to Russian. Product, network and bot names stay Latin (Kepil,
// Telegram, TAZ, @atd_zcash_bot); RU and KK write "Kepil №{id}" as the bot does.
// Facts behind the copy (read, not guessed):
//   packages/core/src/deals.ts resolveDispute: release moves a disputed deal to verified, and the payout job then
//     sends price − fee to the seller; refund starts a refund of what the buyer paid less the network fee, and Kepil
//     keeps no fee on it; retry_payout works only on a payout marked failed ("There is no failed payout to retry").
//   runPayouts: the escrow wallet spends money received from others once zecd counts it spendable (10 confirmations;
//     3 on the demo server, apps/server/src/demo.ts tuneDemo), so a decision is paid out after the deposit has that
//     many. {confs} is the `confs` phrase below with that number.
//   adminPayout (GET /api/admin/deals `payout`): none · pending · sending · sent · confirmed · failed, the txid with
//     sent and confirmed, and abandonable (sent, unmined 3 hours later). retry_payout needs a failed payout;
//     abandon_payout (abandonUnminedPayout) a sent one unmined for 3 hours, and zecd must still not report it mined.
//     core marks a payout failed in six places; in three the money may not be in the wallet (a memo clash: the payout
//     may be ours already; send outcome unknown; a funding deposit left the chain), and the row has no reason, so the
//     failed line never says where the money is.
//   settleDeals: lateZat is money that came in after a payout row existed (releasing, released, refunding, refunded);
//     it "is never sent again; the operator sees it". An expired or cancelled deal that gets paid is refunded instead.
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
    /** Money that came in after the payout was decided (lateZat): core never sends it on its own (settleDeals). */
    late: "Late payment {zec}: it came after the payout was decided, and Kepil won't send it on its own. It stays in the escrow wallet for you to return.",
    disputed: "The buyer reported a problem. Kepil holds the money until you decide.",
    noTelegram: "One side accepted before the Telegram check and has no page link now. Only you can reach them.",
    release: "Release to seller",
    refund: "Refund buyer",
    more: "More for Kepil #{id}",
    retry: "Retry payout",
    /** A sent payout unmined 3 hours later: opens the abandon tray. */
    abandon: "Mark as failed",
    /** The deal's terms were drafted by the AI (AdminDealRow.ai). {cost}: "0.41 ¢"; {fee}: Kepil's fee with the unit. */
    ai: "AI terms {cost} via Overpay, against a {fee} fee",
    aiNoFee: "AI terms {cost} via Overpay",
    /** The chip of a `verified` deal: release approved (by the buyer, or by you in a dispute); the payout comes next. */
    verified: "Release approved",
    decided: {
      release: "You released it. Kepil pays the seller once the deposit has {confs}.",
      refund: "You refunded it. Kepil pays the buyer back once the deposit has {confs}.",
      retry: "The payout is queued again.",
    },
  },
  /** "10 confirmations" in the lines above and the tray (3 on the demo server). */
  confs: { one: "{n} confirmation", few: "{n} confirmations", many: "{n} confirmations", other: "{n} confirmations" },
  /** The line under a row about its payout (GET /api/admin/deals `payout`), by status and kind. */
  payout: {
    pending: {
      release: "Payout queued: Kepil sends it once the deposit can be spent.",
      refund: "Refund queued: Kepil sends it once the deposit can be spent.",
    },
    sending: {
      release: "Payout handed to the escrow wallet, waiting for its transaction.",
      refund: "Refund handed to the escrow wallet, waiting for its transaction.",
    },
    /** Followed by the transaction chip. */
    sent: { release: "Payout sent, not mined yet", refund: "Refund sent, not mined yet" },
    confirmed: { release: "Paid out", refund: "Refund paid out" },
    /**
     * With the "Payout delayed" chip and the Retry payout button. The row carries no failure reason, and in some of core's
     * failed cases the money may have left (memo clash, send outcome unknown) or never stayed (a funding deposit left the
     * chain), so the line claims nothing about where it is.
     */
    failed: {
      release: "The payout didn't go through, or its outcome is unknown. Check the escrow wallet: retry only if nothing was sent.",
      refund: "The refund didn't go through, or its outcome is unknown. Check the escrow wallet: retry only if nothing was sent.",
    },
    /** A sent payout still unmined 3 hours later (abandonable), with the Mark as failed button. */
    stuck: "Not mined 3 hours after it was sent. Check the escrow wallet: if this transaction is gone, mark the payout as failed, then retry it.",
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
    abandonTitle: "Mark the payout of Kepil #{id} as failed?",
    readFirst: "Read both sides in the bot first.",
    body: "Kepil sends the money after the deposit has {confs}. This can't be undone.",
    retryLine: "Check the escrow wallet before you send it again.",
    retryBody: "Kepil sends the payout again from its escrow wallet. The server refuses if this payout hasn't failed.",
    abandonLine: "Do this only if the escrow wallet no longer has this transaction.",
    abandonBody:
      "The server checks once more that it isn't mined, then marks the payout as failed, and you can retry it. If the old transaction is mined later anyway, the deal is paid twice and the server logs it.",
    facts: {
      deal: "Deal",
      price: "Price",
      fee: "Kepil fee",
      toSeller: "To the seller",
      toBuyer: "Back to the buyer",
      toBuyerValue: "What the buyer paid, less the network fee",
      noFee: "None on a refund",
      txid: "Transaction",
    },
    confirm: { release: "Release", refund: "Refund", retry: "Retry payout", abandon: "Mark as failed" },
    done: "Sent",
    doneSaid: "Decision sent for Kepil #{id}.",
    cancel: "Cancel",
    errors: {
      notDisputed: "Kepil #{id} isn't waiting for a decision any more. Reload the list to see where it is.",
      notFunded: "Kepil #{id} isn't fully paid, so it can't be released.",
      noRefund: "Kepil #{id} has no refund address, or nothing to refund.",
      noFailed: "Kepil #{id} has no failed payout to retry.",
      notFound: "Kepil #{id} isn't on this server.",
      notSent: "Kepil #{id} has no sent payout waiting to be mined. Reload the list to see where it is.",
      tooSoon: "The payout of Kepil #{id} was sent less than 3 hours ago. Give it time to be mined.",
      mined: "The payout of Kepil #{id} is mined, so it counts. Reload the list in a minute.",
      changed: "Kepil #{id} changed meanwhile. Reload the list.",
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
    late: "Поздний платёж {zec}: он пришёл после решения о выплате, и сам Kepil его не отправит. Он остаётся в эскроу-кошельке, вернуть его должны вы.",
    disputed: "Покупатель сообщил о проблеме. Деньги остаются у Kepil, пока вы не решите.",
    noTelegram: "Одна сторона приняла сделку до проверки Telegram и теперь без ссылки на страницу. Связаться с ней можете только вы.",
    release: "Выплатить продавцу",
    refund: "Вернуть покупателю",
    more: "Ещё для Kepil №{id}",
    retry: "Повторить выплату",
    abandon: "Отметить как неудачную",
    ai: "Условия от ИИ: {cost} через Overpay при комиссии {fee}",
    aiNoFee: "Условия от ИИ: {cost} через Overpay",
    verified: "Выплата одобрена",
    decided: {
      release: "Вы выплатили продавцу. Kepil отправит деньги, когда у депозита будет {confs}.",
      refund: "Вы вернули деньги покупателю. Kepil отправит их, когда у депозита будет {confs}.",
      retry: "Выплата снова в очереди.",
    },
  },
  confs: { one: "{n} подтверждение", few: "{n} подтверждения", many: "{n} подтверждений", other: "{n} подтверждения" },
  payout: {
    pending: {
      release: "Выплата в очереди: Kepil отправит её, когда депозит можно будет потратить.",
      refund: "Возврат в очереди: Kepil отправит его, когда депозит можно будет потратить.",
    },
    sending: {
      release: "Выплата передана эскроу-кошельку, ждём её транзакцию.",
      refund: "Возврат передан эскроу-кошельку, ждём его транзакцию.",
    },
    sent: { release: "Выплата отправлена, ещё не в блоке", refund: "Возврат отправлен, ещё не в блоке" },
    confirmed: { release: "Выплата в блоке", refund: "Возврат выплачен" },
    failed: {
      release: "Выплата не прошла, или её результат неизвестен. Проверьте эскроу-кошелёк: повторяйте, только если ничего не отправлено.",
      refund: "Возврат не прошёл, или его результат неизвестен. Проверьте эскроу-кошелёк: повторяйте, только если ничего не отправлено.",
    },
    stuck: "Не попала в блок за 3 часа после отправки. Проверьте эскроу-кошелёк: если этой транзакции там нет, отметьте выплату как неудачную и повторите её.",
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
    abandonTitle: "Отметить выплату по Kepil №{id} как неудачную?",
    readFirst: "Сначала прочитайте обе стороны в боте.",
    body: "Kepil отправит деньги, когда у депозита будет {confs}. Отменить это нельзя.",
    retryLine: "Перед повторной отправкой проверьте эскроу-кошелёк.",
    retryBody: "Kepil снова отправит выплату из эскроу-кошелька. Если эта выплата не помечена как неудачная, сервер откажет.",
    abandonLine: "Делайте это, только если в эскроу-кошельке больше нет этой транзакции.",
    abandonBody:
      "Сервер ещё раз проверит, что она не в блоке, и отметит выплату как неудачную, после чего её можно повторить. Если старая транзакция всё же попадёт в блок, сделка будет оплачена дважды, и сервер это запишет.",
    facts: {
      deal: "Сделка",
      price: "Цена",
      fee: "Комиссия Kepil",
      toSeller: "Продавцу",
      toBuyer: "Покупателю вернётся",
      toBuyerValue: "Сколько он заплатил, минус комиссия сети",
      noFee: "При возврате не берётся",
      txid: "Транзакция",
    },
    confirm: { release: "Выплатить", refund: "Вернуть", retry: "Повторить выплату", abandon: "Отметить как неудачную" },
    done: "Отправлено",
    doneSaid: "Решение по Kepil №{id} отправлено.",
    cancel: "Отмена",
    errors: {
      notDisputed: "Kepil №{id} больше не ждёт решения. Обновите список, чтобы увидеть, где сделка сейчас.",
      notFunded: "Kepil №{id} оплачена не полностью, выплатить её нельзя.",
      noRefund: "У Kepil №{id} нет адреса возврата или нечего возвращать.",
      noFailed: "У Kepil №{id} нет неудачной выплаты, которую можно повторить.",
      notFound: "Kepil №{id} на этом сервере нет.",
      notSent: "У Kepil №{id} нет отправленной выплаты, которая ждёт блока. Обновите список, чтобы увидеть, где сделка сейчас.",
      tooSoon: "Выплата по Kepil №{id} отправлена меньше 3 часов назад. Дайте ей время попасть в блок.",
      mined: "Выплата по Kepil №{id} уже в блоке, она засчитана. Обновите список через минуту.",
      changed: "Kepil №{id} тем временем изменилась. Обновите список.",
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
    late: "Кешіккен төлем {zec}: ол төлем туралы шешімнен кейін келді, Kepil оны өзі жібермейді. Ол эскроу әмиянында қалады, оны сіз қайтаруыңыз керек.", // KK: proofread
    disputed: "Сатып алушы мәселе туралы хабарлады. Сіз шешкенше ақша Kepil-де қалады.",
    noTelegram: "Бір тарап мәмілені Telegram тексерісіне дейін қабылдаған, енді оның бет сілтемесі жоқ. Оған тек сіз хабарласа аласыз.",
    release: "Сатушыға төлеу",
    refund: "Сатып алушыға қайтару",
    more: "Kepil №{id}: басқа әрекеттер",
    retry: "Төлемді қайталау",
    abandon: "Сәтсіз деп белгілеу", // KK: proofread
    ai: "ЖИ шарттары: Overpay арқылы {cost}, комиссия {fee}",
    aiNoFee: "ЖИ шарттары: Overpay арқылы {cost}",
    verified: "Төлем мақұлданды",
    decided: {
      release: "Сіз сатушыға төлеуді таңдадыңыз. Депозит {confs} жинағанда Kepil ақшаны жібереді.",
      refund: "Сіз сатып алушыға қайтаруды таңдадыңыз. Депозит {confs} жинағанда Kepil ақшаны қайтарады.",
      retry: "Төлем қайтадан кезекке қойылды.",
    },
  },
  confs: { one: "{n} растау", few: "{n} растау", many: "{n} растау", other: "{n} растау" }, // KK: proofread
  // KK: proofread (the whole payout block)
  payout: {
    pending: {
      release: "Төлем кезекте: депозитті жұмсауға болғанда Kepil оны жібереді.",
      refund: "Қайтарым кезекте: депозитті жұмсауға болғанда Kepil оны жібереді.",
    },
    sending: {
      release: "Төлем эскроу әмиянына берілді, оның транзакциясы күтілуде.",
      refund: "Қайтарым эскроу әмиянына берілді, оның транзакциясы күтілуде.",
    },
    sent: { release: "Төлем жіберілді, әлі блокқа енген жоқ", refund: "Қайтарым жіберілді, әлі блокқа енген жоқ" },
    confirmed: { release: "Төленді", refund: "Қайтарым төленді" },
    failed: {
      release: "Төлем өтпеді немесе оның нәтижесі белгісіз. Эскроу әмиянын тексеріңіз: ештеңе жіберілмесе ғана қайталаңыз.",
      refund: "Қайтарым өтпеді немесе оның нәтижесі белгісіз. Эскроу әмиянын тексеріңіз: ештеңе жіберілмесе ғана қайталаңыз.",
    },
    stuck: "Жіберілгеннен кейін 3 сағат өтсе де блокқа енбеді. Эскроу әмиянын тексеріңіз: бұл транзакция жоқ болса, төлемді сәтсіз деп белгілеп, қайталаңыз.",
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
    abandonTitle: "Kepil №{id} төлемін сәтсіз деп белгілейсіз бе?", // KK: proofread
    readFirst: "Алдымен ботта екі тараптың да сөзін оқыңыз.",
    body: "Депозит {confs} жинағанда Kepil ақшаны жібереді. Мұны кері қайтару мүмкін емес.",
    retryLine: "Қайта жібермес бұрын эскроу әмиянын тексеріңіз.", // KK: proofread
    retryBody: "Kepil төлемді эскроу әмиянынан қайта жібереді. Бұл төлем сәтсіз болмаса, сервер бас тартады.",
    abandonLine: "Мұны эскроу әмиянында бұл транзакция жоқ болса ғана жасаңыз.", // KK: proofread
    // KK: proofread
    abandonBody:
      "Сервер оның блокқа енбегенін тағы бір рет тексеріп, төлемді сәтсіз деп белгілейді, содан кейін оны қайталай аласыз. Ескі транзакция кейін блокқа енсе, мәміле екі рет төленеді және сервер оны жазып қояды.",
    facts: {
      deal: "Мәміле",
      price: "Бағасы",
      fee: "Kepil комиссиясы",
      toSeller: "Сатушыға",
      toBuyer: "Сатып алушыға қайтады",
      toBuyerValue: "Сатып алушы төлеген сома, желі комиссиясы шегеріледі",
      noFee: "Қайтаруда алынбайды",
      txid: "Транзакция", // KK: proofread
    },
    confirm: { release: "Төлеу", refund: "Қайтару", retry: "Төлемді қайталау", abandon: "Сәтсіз деп белгілеу" }, // KK: proofread
    done: "Жіберілді",
    doneSaid: "Kepil №{id} бойынша шешім жіберілді.",
    cancel: "Бас тарту",
    errors: {
      notDisputed: "Kepil №{id} енді шешім күтпейді. Мәміленің қазір қай кезеңде екенін көру үшін тізімді жаңартыңыз.",
      notFunded: "Kepil №{id} толық төленбеген, сондықтан оны төлеуге болмайды.",
      noRefund: "Kepil №{id} мәмілесінде қайтару мекенжайы жоқ немесе қайтаратын ештеңе жоқ.",
      noFailed: "Kepil №{id} мәмілесінде қайталайтын сәтсіз төлем жоқ.",
      notFound: "Kepil №{id} бұл серверде жоқ.",
      // KK: proofread (notSent, tooSoon, mined, changed)
      notSent: "Kepil №{id} мәмілесінде блокты күтіп тұрған жіберілген төлем жоқ. Мәміленің қазір қай кезеңде екенін көру үшін тізімді жаңартыңыз.",
      tooSoon: "Kepil №{id} төлемі 3 сағаттан аз уақыт бұрын жіберілді. Блокқа енуіне уақыт беріңіз.",
      mined: "Kepil №{id} төлемі блокқа енді, ол есептеледі. Бір минуттан кейін тізімді жаңартыңыз.",
      changed: "Kepil №{id} осы уақытта өзгерді. Тізімді жаңартыңыз.",
    },
    reload: "Тізімді жаңарту",
  },
};

export const dashDeals = defineDict({ en, ru, kk });

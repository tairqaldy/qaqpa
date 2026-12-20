// Words of the end of a Kepil deal (job D6, .loop/web/flow-spec.md §4.9, §4.10, W2, W32, D3): the received card,
// the payout card and its one payout line, the payout-failed card, the final cards (released, refunded, cancelled,
// expired), the deal receipt, and the kit page /styleguide/flow/kit/deal-final. EN, RU and KK are complete,
// including the cells the spec leaves as "—" or "(Amina)": `ru` and `kk` are typed as the full English shape, so a
// missing key is a type error and nothing on a Kazakh screen falls back to RU.
//
// {amount} is a whole money node (digits and the network unit, TAZ on testnet, ZEC on mainnet, kept on one line);
// {fee} the same for a fee; {date} a date and time in Almaty; {n} a block count with {word} its plural form.
//
// Facts checked in packages/core/src/deals.ts (read only):
// - a payout's memo is `Kepil {id} release #{tag}` or `Kepil {id} refund #{tag}` (payoutMemo): the wallet shows a
//   memo that *starts* with "Kepil {id} release", so the copy says "starts", not "is";
// - a refund sends what arrived minus ESCROW_NETWORK_FEE_ZAT (startRefund): Kepil's 1% fee is not taken on a refund,
//   so the refund receipt says so in the fee row;
// - `payout.status` is pending | sent | confirmed | failed ("sending" reads pending); `spendableInBlocks` is the count
//   of blocks until the deposit has ESCROW_SPEND_CONFS confirmations, sent only while the payout is pending. That
//   number is {confs} here: 10, or 3 on the demo server (lib/flow/deal-view.ts spendConfsOf). RU says it in the
//   genitive plural ("после {confs} подтверждений", "ждёт {confs} подтверждений"), right for both 3 and 10.

import { defineDict, type Strings } from "../core";

const en = {
  /** §4.9 `received` (verified, the payout not sent yet). */
  received: {
    title: "Received",
    bodyBuyer: "Kepil pays {amount} to the seller once the deposit has {confs} confirmations.",
    bodySeller: "Kepil pays you {amount} once the deposit has {confs} confirmations.",
    /** W43 */
    blocks: "Payouts wait until the deposit has {confs} confirmations: about {n} more {word}.",
  },
  /** §4.9 `payout` (releasing, refunding). */
  payout: {
    title: {
      releaseSeller: "Kepil is paying you",
      releaseBuyer: "Kepil is paying the seller",
      refundBuyer: "Kepil is refunding you",
      refundSeller: "Kepil is refunding the buyer",
    },
    amount: {
      releaseSeller: "You get {amount}: the price minus the {fee} Kepil fee (1%).",
      releaseBuyer: "The seller gets {amount}: the price minus the {fee} Kepil fee (1%).",
      /** W32, only when the network fee is above 0. */
      refundFee: "Kepil refunds {amount}: what arrived, minus a {fee} network fee.",
      refundAll: "Kepil refunds {amount}: everything that arrived.",
    },
    release: {
      pending: "Payout waiting for {confs} confirmations · about {n} {word}",
      pendingNoCount: "Payout waiting for {confs} confirmations",
      ready: "Payout going out now",
      sent: "Payout sent · final at 1 confirmation",
      confirmed: "Payout confirmed",
    },
    refund: {
      pending: "Refund waiting for {confs} confirmations · about {n} {word}",
      pendingNoCount: "Refund waiting for {confs} confirmations",
      ready: "Refund going out now",
      sent: "Refund sent · final at 1 confirmation",
      confirmed: "Refund confirmed",
    },
    word: { one: "block", few: "blocks", many: "blocks", other: "blocks" },
  },
  /** §4.9 `payoutFailed` (W2): no button for the sides. */
  failed: {
    titleRelease: "The payout didn't go through",
    titleRefund: "The refund didn't go through",
    bodyRelease: "The operator sees this and checks Kepil's escrow wallet. If nothing was sent, the payout goes out again.",
    bodyRefund: "The operator sees this and checks Kepil's escrow wallet. If nothing was sent, the refund goes out again.",
    nothing: "There is nothing for you to do here.",
  },
  /** §4.10 final cards. */
  released: {
    /** The heading as read aloud; on screen the amount is the gold hero under "Released". */
    title: "Released · {amount}",
    short: "Released",
    sellerBody: "Kepil paid you. It shows in your wallet with a memo that starts “Kepil {id} release”.",
    buyerTitle: "Done",
    buyerBody: "Kepil paid the seller {amount}.",
  },
  refunded: {
    title: "Refunded · {amount}",
    short: "Refunded",
    buyerBody: "Kepil returned your money with a memo that starts “Kepil {id} refund”.",
    fee: "What arrived, minus a {fee} network fee.",
    sellerTitle: "Refunded to the buyer",
    sellerBody: "The deal ended without a payout to you.",
  },
  /** §4.10 cancelled: the reason comes from the `cancelled` event (packages/core/src/deals.ts declineDeal, dealDeadlines). */
  cancelled: {
    title: "Cancelled",
    /** declineDeal: no note. */
    declined: "One side declined the offer. Nothing was paid.",
    /** "deadline too close to accept": the sweep closes an offer 2 h 30 min before its deadline. {date}: the event's time. */
    tooClose: "The offer wasn't accepted in time and closed on {date}. Nothing was paid.",
    /** "deadline passed" */
    passed: "The deadline passed before both sides accepted. Nothing was paid.",
    /** A note this page doesn't know. */
    other: "The offer was cancelled. Nothing was paid.",
  },
  expired: {
    title: "Expired",
    body: "Nobody paid by {date}. If a payment arrives late, Kepil refunds it to the buyer.",
    bodyNoDate: "Nobody paid in time. If a payment arrives late, Kepil refunds it to the buyer.",
  },
  /** §4.10 receipt (R17). */
  receipt: {
    title: "Receipt",
    amountRelease: "Paid to the seller",
    amountRefund: "Refunded",
    rows: {
      deal: "Deal",
      dealValue: "Kepil #{id}",
      what: "What",
      price: "Price",
      arrived: "Arrived in Kepil",
      fee: "Kepil fee (1%)",
      feeNone: "Not taken on a refund",
      networkFee: "Network fee",
      paid: "Paid to the seller",
      refunded: "Refunded",
      date: "Date",
      tx: "Transaction",
      network: "Network",
    },
    network: { testnet: "Zcash testnet", mainnet: "Zcash mainnet" },
    footer: {
      testnet: "Made from the Qaqpa server's records. Kepil is a custodial testnet service.",
      mainnet: "Made from the Qaqpa server's records. Kepil is a custodial service.",
    },
    print: "Save as PDF",
  },
  /** /styleguide/flow/kit/deal-final */
  kit: {
    eyebrow: "Style guide · Flow kit",
    title: "Payout, final cards and the deal receipt",
    lead: "The end of a Kepil deal: Kepil paying out or refunding, a payout that didn't go through, the card each side sees once the deal has ended, and the receipt. The release samples use the amounts and the payout transaction of the team's live testnet Kepil deal №1 (README §6); their terms and times are made up. The refund samples are made up, with simulated transactions. The clock is frozen at 20 Dec, 14:00 in Almaty, and nothing on this page calls the API.",
    back: "All flow previews",
    dark: "Dark",
    light: "Light",
    motion: { full: "Motion: full", reduced: "Motion: reduced (?rm=1)" },
    payout: {
      title: "Received, and the payout line",
      note: "One line with a status dot, refreshed every 3 s: waiting for 10 confirmations (about N blocks), going out, sent (final at 1 confirmation), confirmed. The transaction chip appears once there is a transaction ID. A refund names the network fee kept back only when that fee is above 0.",
    },
    failed: {
      title: "A payout that didn't go through",
      note: "The danger chip, what happened and who acts next. No buttons for either side: the operator checks and sends again.",
    },
    final: {
      title: "Final cards",
      note: "Gold only for the side the money went to: the seller's release and the buyer's refund, each with one sheen and a quiet chip. The other side and the deals that ended without money have no gold. On the deal page one card shows at a time; here both themes sit side by side.",
      replay: "Replay the sheen",
    },
    receipt: {
      title: "The receipt",
      note: "Rows in the order of the spec: deal, what, price, fee, amount paid out, date, transaction, network. Save as PDF prints this receipt alone, black on white. On a refund Kepil takes no 1% fee, only the network fee, and the fee row says so.",
    },
    /** The samples' terms, in the page's language (on a real deal `terms.what` is in the deal's own language). */
    samples: {
      service: "Logo for a coffee shop: three drafts and the final files",
      channel: "Channel @demo_channel with its username; ownership moves to the buyer",
    },
    cases: {
      received: "Seller · received · about 4 blocks left",
      pending: "Seller · releasing · waiting, about 6 blocks",
      noCount: "Buyer · releasing · waiting, no count yet",
      ready: "Seller · releasing · going out now",
      sent: "Seller · releasing · sent",
      confirmed: "Buyer · releasing · confirmed",
      refundPending: "Buyer · refunding · waiting, about 3 blocks",
      refundSent: "Buyer · refunding · sent (simulated transaction)",
      refundConfirmed: "Seller · refunding · confirmed (simulated transaction)",
      refundNoFee: "Buyer · refunding · network fee 0, so no fee line",
      failedRelease: "Seller · the release failed",
      failedRefund: "Buyer · the refund failed",
      releasedSeller: "Seller · released",
      releasedBuyer: "Buyer · released",
      refundedBuyer: "Buyer · refunded",
      refundedSeller: "Seller · refunded",
      cancelled: "Either side · cancelled: not accepted in time",
      declined: "Either side · cancelled: declined",
      expired: "Either side · expired",
      receiptRelease: "Seller · release receipt",
      receiptRefund: "Buyer · refund receipt",
    },
  },
};

const ru: Strings<typeof en> = {
  received: {
    title: "Получено",
    bodyBuyer: "Kepil выплатит продавцу {amount} после {confs} подтверждений депозита.",
    bodySeller: "Kepil выплатит вам {amount} после {confs} подтверждений депозита.",
    blocks: "Выплата возможна после {confs} подтверждений депозита: ещё около {n} {word}.",
  },
  payout: {
    title: {
      releaseSeller: "Kepil выплачивает вам",
      releaseBuyer: "Kepil выплачивает продавцу",
      refundBuyer: "Kepil возвращает вам деньги",
      refundSeller: "Kepil возвращает деньги покупателю",
    },
    amount: {
      releaseSeller: "Вы получите {amount}: цена минус комиссия Kepil {fee} (1%).",
      releaseBuyer: "Продавец получит {amount}: цена минус комиссия Kepil {fee} (1%).",
      refundFee: "Kepil вернёт {amount}: поступившую сумму минус сетевую комиссию {fee}.",
      refundAll: "Kepil вернёт {amount}: всю поступившую сумму.",
    },
    release: {
      pending: "Выплата ждёт {confs} подтверждений · около {n} {word}",
      pendingNoCount: "Выплата ждёт {confs} подтверждений",
      ready: "Выплата отправляется",
      sent: "Выплата отправлена · окончательно после 1 подтверждения",
      confirmed: "Выплата подтверждена",
    },
    refund: {
      pending: "Возврат ждёт {confs} подтверждений · около {n} {word}",
      pendingNoCount: "Возврат ждёт {confs} подтверждений",
      ready: "Возврат отправляется",
      sent: "Возврат отправлен · окончательно после 1 подтверждения",
      confirmed: "Возврат подтверждён",
    },
    // «около 1 блока, 2 блоков, 5 блоков, 21 блока»
    word: { one: "блока", few: "блоков", many: "блоков", other: "блока" },
  },
  failed: {
    titleRelease: "Выплата не прошла",
    titleRefund: "Возврат не прошёл",
    bodyRelease: "Оператор видит это и проверит эскроу-кошелёк Kepil. Если ничего не отправлено, выплата уйдёт снова.",
    bodyRefund: "Оператор видит это и проверит эскроу-кошелёк Kepil. Если ничего не отправлено, возврат уйдёт снова.",
    nothing: "Вам здесь ничего делать не нужно.",
  },
  released: {
    title: "Выплачено · {amount}",
    short: "Выплачено",
    sellerBody: "Kepil выплатил вам. В кошельке у платежа будет мемо, которое начинается с «Kepil {id} release».",
    buyerTitle: "Готово",
    buyerBody: "Kepil выплатил продавцу {amount}.",
  },
  refunded: {
    title: "Возвращено · {amount}",
    short: "Возвращено",
    buyerBody: "Kepil вернул ваши деньги; мемо платежа начинается с «Kepil {id} refund».",
    fee: "Поступившая сумма минус сетевая комиссия {fee}.",
    sellerTitle: "Возвращено покупателю",
    sellerBody: "Сделка закончилась без выплаты вам.",
  },
  cancelled: {
    title: "Отменена",
    declined: "Одна из сторон отклонила предложение. Ничего не оплачено.",
    tooClose: "Предложение не приняли вовремя, и оно закрылось {date}. Ничего не оплачено.",
    passed: "Срок прошёл раньше, чем обе стороны приняли условия. Ничего не оплачено.",
    other: "Предложение отменено. Ничего не оплачено.",
  },
  expired: {
    title: "Истекла",
    body: "Никто не оплатил до {date}. Если платёж придёт позже, Kepil вернёт его покупателю.",
    bodyNoDate: "Никто не оплатил вовремя. Если платёж придёт позже, Kepil вернёт его покупателю.",
  },
  receipt: {
    title: "Квитанция",
    amountRelease: "Выплачено продавцу",
    amountRefund: "Возвращено",
    rows: {
      deal: "Сделка",
      dealValue: "Kepil №{id}",
      what: "Предмет",
      price: "Цена",
      arrived: "Поступило в Kepil",
      fee: "Комиссия Kepil (1%)",
      feeNone: "При возврате не берётся",
      networkFee: "Сетевая комиссия",
      paid: "Выплачено продавцу",
      refunded: "Возвращено",
      date: "Дата",
      tx: "Транзакция",
      network: "Сеть",
    },
    network: { testnet: "Zcash, тестовая сеть", mainnet: "Zcash, основная сеть" },
    footer: {
      testnet: "Составлено по записям сервера Qaqpa. Kepil — кастодиальный сервис в тестовой сети.",
      mainnet: "Составлено по записям сервера Qaqpa. Kepil — кастодиальный сервис.",
    },
    print: "Сохранить в PDF",
  },
  kit: {
    eyebrow: "Стайлгайд · компоненты сценариев",
    title: "Выплата, итоговые карточки и квитанция сделки",
    lead: "Конец сделки Kepil: Kepil выплачивает или возвращает деньги, выплата не прошла, итоговая карточка каждой стороны и квитанция. В примерах выплаты — суммы и транзакция выплаты живой тестовой сделки Kepil №1 команды (README §6); условия и время придуманы. Примеры возврата придуманы, транзакции в них симулированы. Часы остановлены на 20 дек., 14:00 по Алматы; страница не обращается к API.",
    back: "Все превью",
    dark: "Тёмная",
    light: "Светлая",
    motion: { full: "Анимация: полная", reduced: "Анимация: сокращённая (?rm=1)" },
    payout: {
      title: "Получено и строка выплаты",
      note: "Одна строка с точкой статуса, обновляется каждые 3 с: ждёт 10 подтверждений (около N блоков), отправляется, отправлена (окончательно после 1 подтверждения), подтверждена. Плашка транзакции появляется, когда есть ID транзакции. Возврат называет удержанную сетевую комиссию, только если она больше 0.",
    },
    failed: {
      title: "Выплата не прошла",
      note: "Красная плашка, что случилось и кто действует дальше. Кнопок нет ни у одной стороны: оператор проверяет и отправляет снова.",
    },
    final: {
      title: "Итоговые карточки",
      note: "Золото — только у стороны, которой ушли деньги: выплата продавцу и возврат покупателю, с одним бликом и спокойной плашкой. У другой стороны и у сделок, закончившихся без денег, золота нет. На странице сделки видна одна карточка; здесь обе темы рядом.",
      replay: "Повторить блик",
    },
    receipt: {
      title: "Квитанция",
      note: "Строки в порядке спецификации: сделка, предмет, цена, комиссия, выплаченная сумма, дата, транзакция, сеть. «Сохранить в PDF» печатает только эту квитанцию, чёрным по белому. При возврате Kepil не берёт комиссию 1%, только сетевую, и строка комиссии говорит об этом.",
    },
    samples: {
      service: "Логотип для кофейни: три черновика и итоговые файлы",
      channel: "Канал @demo_channel вместе с юзернеймом; владение переходит к покупателю",
    },
    cases: {
      received: "Продавец · получено · осталось около 4 блоков",
      pending: "Продавец · выплата · ждёт, около 6 блоков",
      noCount: "Покупатель · выплата · ждёт, счёта пока нет",
      ready: "Продавец · выплата · отправляется",
      sent: "Продавец · выплата · отправлена",
      confirmed: "Покупатель · выплата · подтверждена",
      refundPending: "Покупатель · возврат · ждёт, около 3 блоков",
      refundSent: "Покупатель · возврат · отправлен (симулированная транзакция)",
      refundConfirmed: "Продавец · возврат · подтверждён (симулированная транзакция)",
      refundNoFee: "Покупатель · возврат · сетевая комиссия 0, строки о ней нет",
      failedRelease: "Продавец · выплата не прошла",
      failedRefund: "Покупатель · возврат не прошёл",
      releasedSeller: "Продавец · выплачено",
      releasedBuyer: "Покупатель · выплачено",
      refundedBuyer: "Покупатель · возвращено",
      refundedSeller: "Продавец · возвращено",
      cancelled: "Любая сторона · отменена: не приняли вовремя",
      declined: "Любая сторона · отменена: отклонили",
      expired: "Любая сторона · истекла",
      receiptRelease: "Продавец · квитанция выплаты",
      receiptRefund: "Покупатель · квитанция возврата",
    },
  },
};

const kk: Strings<typeof en> = {
  received: {
    title: "Алынды",
    bodyBuyer: "Депозит {confs} растау алғанда, Kepil сатушыға {amount} төлейді.",
    bodySeller: "Депозит {confs} растау алғанда, Kepil сізге {amount} төлейді.",
    blocks: "Төлем депозит {confs} растау алғанша күтеді: тағы шамамен {n} {word}.",
  },
  payout: {
    title: {
      releaseSeller: "Kepil сізге төлеп жатыр",
      releaseBuyer: "Kepil сатушыға төлеп жатыр",
      refundBuyer: "Kepil ақшаңызды қайтарып жатыр",
      refundSeller: "Kepil сатып алушыға ақшасын қайтарып жатыр",
    },
    amount: {
      releaseSeller: "Сіз {amount} аласыз: баға минус Kepil комиссиясы {fee} (1%).",
      releaseBuyer: "Сатушы {amount} алады: баға минус Kepil комиссиясы {fee} (1%).",
      refundFee: "Kepil {amount} қайтарады: түскен сома минус желі комиссиясы {fee}.",
      refundAll: "Kepil {amount} қайтарады: түскен соманың бәрін.",
    },
    release: {
      pending: "Төлем {confs} растауды күтуде · шамамен {n} {word}",
      pendingNoCount: "Төлем {confs} растауды күтуде",
      ready: "Төлем жіберіліп жатыр",
      sent: "Төлем жіберілді · 1 растаудан кейін түпкілікті",
      confirmed: "Төлем расталды",
    },
    refund: {
      pending: "Қайтару {confs} растауды күтуде · шамамен {n} {word}",
      pendingNoCount: "Қайтару {confs} растауды күтуде",
      ready: "Қайтару жіберіліп жатыр",
      sent: "Қайтару жіберілді · 1 растаудан кейін түпкілікті",
      confirmed: "Қайтару расталды",
    },
    word: { one: "блок", few: "блок", many: "блок", other: "блок" },
  },
  failed: {
    titleRelease: "Төлем өтпеді",
    titleRefund: "Қайтару өтпеді",
    bodyRelease: "Оператор мұны көріп тұр және Kepil эскроу әмиянын тексереді. Ештеңе жіберілмесе, төлем қайта жіберіледі.", // KK: proofread
    bodyRefund: "Оператор мұны көріп тұр және Kepil эскроу әмиянын тексереді. Ештеңе жіберілмесе, қайтару қайта жіберіледі.", // KK: proofread
    nothing: "Мұнда сізге ештеңе істеудің қажеті жоқ.",
  },
  released: {
    title: "Аударылды · {amount}",
    short: "Аударылды",
    sellerBody: "Kepil сізге төледі. Әмияныңызда бұл төлемнің мемосы «Kepil {id} release» деп басталады.",
    buyerTitle: "Дайын",
    buyerBody: "Kepil сатушыға {amount} төледі.",
  },
  refunded: {
    title: "Қайтарылды · {amount}",
    short: "Қайтарылды",
    buyerBody: "Kepil ақшаңызды қайтарды; төлемнің мемосы «Kepil {id} refund» деп басталады.",
    fee: "Түскен сома минус желі комиссиясы {fee}.",
    sellerTitle: "Сатып алушыға қайтарылды",
    sellerBody: "Мәміле сізге төлемсіз аяқталды.",
  },
  cancelled: {
    title: "Тоқтатылды",
    declined: "Тараптардың бірі ұсыныстан бас тартты. Ештеңе төленбеді.",
    tooClose: "Ұсыныс уақытында қабылданбай, {date} жабылды. Ештеңе төленбеді.",
    passed: "Екі тарап қабылдағанша мерзім өтіп кетті. Ештеңе төленбеді.",
    other: "Ұсыныс тоқтатылды. Ештеңе төленбеді.",
  },
  expired: {
    title: "Мерзімі өтті",
    body: "Мерзімге ({date}) дейін ешкім төлемеді. Төлем кешігіп келсе, Kepil оны сатып алушыға қайтарады.",
    bodyNoDate: "Ешкім уақытында төлемеді. Төлем кешігіп келсе, Kepil оны сатып алушыға қайтарады.",
  },
  receipt: {
    title: "Түбіртек",
    amountRelease: "Сатушыға төленді",
    amountRefund: "Қайтарылды",
    rows: {
      deal: "Мәміле",
      dealValue: "Kepil №{id}",
      what: "Мәміле заты",
      price: "Бағасы",
      arrived: "Kepil-ге түсті",
      fee: "Kepil комиссиясы (1%)",
      feeNone: "Қайтаруда алынбайды",
      networkFee: "Желі комиссиясы",
      paid: "Сатушыға төленді",
      refunded: "Қайтарылды",
      date: "Күні",
      tx: "Транзакция",
      network: "Желі",
    },
    network: { testnet: "Zcash тестілік желісі", mainnet: "Zcash негізгі желісі" },
    footer: {
      testnet: "Qaqpa серверінің жазбалары бойынша жасалды. Kepil — тестілік желідегі кастодиалды қызмет.",
      mainnet: "Qaqpa серверінің жазбалары бойынша жасалды. Kepil — кастодиалды қызмет.",
    },
    print: "PDF ретінде сақтау",
  },
  kit: {
    eyebrow: "Стиль нұсқаулығы · сценарий құрамдастары",
    title: "Төлем, қорытынды карталар және мәміле түбіртегі",
    lead: "Kepil мәмілесінің соңы: Kepil төлейді немесе ақшаны қайтарады, төлем өтпей қалады, мәміле біткенде әр тарап көретін карта және түбіртек. Төлем үлгілерінде команданың тестілік желідегі нақты Kepil №1 мәмілесінің сомалары мен төлем транзакциясы бар (README §6); шарттары мен уақыты ойдан алынған. Қайтару үлгілері ойдан алынған, транзакциялары симуляция. Сағат Алматы уақытымен 20 жел., 14:00-де тоқтатылған, бұл бет API-ге сұрау жібермейді.",
    back: "Барлық алдын ала көріністер",
    dark: "Қараңғы",
    light: "Ашық",
    motion: { full: "Қозғалыс: толық", reduced: "Қозғалыс: азайтылған (?rm=1)" },
    payout: {
      title: "Алынды және төлем жолы",
      note: "Күй нүктесі бар бір жол, әр 3 с сайын жаңарады: 10 растауды күтуде (шамамен N блок), жіберіліп жатыр, жіберілді (1 растаудан кейін түпкілікті), расталды. Транзакция ID пайда болғанда транзакция белгісі шығады. Қайтару ұсталған желі комиссиясын ол 0-ден асқанда ғана атайды.",
    },
    failed: {
      title: "Өтпей қалған төлем",
      note: "Қызыл белгі, не болғаны және келесі қадамды кім жасайтыны. Екі тарапта да батырма жоқ: оператор тексеріп, қайта жібереді.", // KK: proofread
    },
    final: {
      title: "Қорытынды карталар",
      note: "Алтын түс тек ақша барған тарапта: сатушыға төлем және сатып алушыға қайтару, бір жылтырмен және тыныш белгімен. Екінші тарапта және ақшасыз аяқталған мәмілелерде алтын жоқ. Мәміле бетінде бір карта ғана көрінеді; мұнда екі тақырып қатар тұр.",
      replay: "Жылтырды қайталау",
    },
    receipt: {
      title: "Түбіртек",
      note: "Жолдар спецификациядағы ретпен: мәміле, мәміле заты, баға, комиссия, төленген сома, күні, транзакция, желі. «PDF ретінде сақтау» тек осы түбіртекті ақ параққа қара түспен басып шығарады. Қайтаруда Kepil 1% комиссия алмайды, тек желі комиссиясы ұсталады, комиссия жолы осыны айтады.",
    },
    samples: {
      service: "Кофеханаға логотип: үш нобай және соңғы файлдар",
      channel: "@demo_channel арнасы юзернеймімен бірге; иелік сатып алушыға өтеді",
    },
    cases: {
      received: "Сатушы · алынды · шамамен 4 блок қалды",
      pending: "Сатушы · төлем · күтуде, шамамен 6 блок",
      noCount: "Сатып алушы · төлем · күтуде, санақ әлі жоқ",
      ready: "Сатушы · төлем · жіберіліп жатыр",
      sent: "Сатушы · төлем · жіберілді",
      confirmed: "Сатып алушы · төлем · расталды",
      refundPending: "Сатып алушы · қайтару · күтуде, шамамен 3 блок",
      refundSent: "Сатып алушы · қайтару · жіберілді (симуляция транзакциясы)",
      refundConfirmed: "Сатушы · қайтару · расталды (симуляция транзакциясы)",
      refundNoFee: "Сатып алушы · қайтару · желі комиссиясы 0, ол туралы жол жоқ",
      failedRelease: "Сатушы · төлем өтпеді",
      failedRefund: "Сатып алушы · қайтару өтпеді",
      releasedSeller: "Сатушы · аударылды",
      releasedBuyer: "Сатып алушы · аударылды",
      refundedBuyer: "Сатып алушы · қайтарылды",
      refundedSeller: "Сатушы · қайтарылды",
      cancelled: "Кез келген тарап · тоқтатылды: уақытында қабылданбады",
      declined: "Кез келген тарап · тоқтатылды: бас тартылды",
      expired: "Кез келген тарап · мерзімі өтті",
      receiptRelease: "Сатушы · төлем түбіртегі",
      receiptRefund: "Сатып алушы · қайтару түбіртегі",
    },
  },
};

export const dealFinal = defineDict({ en, ru, kk });

/** The three tables as written, for tests that compare keys across languages. */
export const DEAL_FINAL_TABLES = { en, ru, kk } as const;

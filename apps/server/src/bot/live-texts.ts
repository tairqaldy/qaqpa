// Copy for the live pay message only (live-message.ts): the one bot message per pass or deal side that is edited in
// place as the payment moves. Words follow the wallet's own (research R5): "Receiving…" while money moves, past tense
// once it lands, "Transaction ID" for the txid. Existing button labels and notification texts stay in core texts.ts.
import type { Lang } from "@qaqpa/core/texts";

const EN = {
  "pass.waiting": "Pass no. {number} · \"{title}\"\nWaiting for the payment.",
  "pass.receiving": "⏳ Pass no. {number} · \"{title}\"\nReceiving… 0 of {n} {blocks}, {eta}. I will let you in by myself.",
  "pass.receiving_link": "⏳ Pass no. {number} · \"{title}\"\nReceiving… 0 of {n} {blocks}, {eta}. The channel button comes here once it lands.",
  "pass.partial": "Pass no. {number} · \"{title}\"\nPart of the payment arrived. Tap \"{rest}\" or \"{chat}\" for the amount left and the address.",
  "pass.paid": "✓ Paid · You're in\n\"{title}\", pass no. {number}, valid until {date}.",
  "pass.paid_lifetime": "✓ Paid · You're in\n\"{title}\", pass no. {number}, yours for good.",
  "pass.paid_join": "✓ Paid\n\"{title}\", pass no. {number}, valid until {date}.\nTap \"{button}\" to join the channel.",
  "pass.paid_join_lifetime": "✓ Paid\n\"{title}\", pass no. {number}, yours for good.\nTap \"{button}\" to join the channel.",
  "pass.ended": "Pass no. {number} · \"{title}\"\nThis pass has ended.",
  "pass.stub": "Pass no. {number} · \"{title}\"\nUpdated below ↓",

  "deal.offered": "Kepil no. {id} · {what}\nWaiting for both sides to accept the terms.",
  "deal.await_buyer": "Kepil no. {id} · {what}\nPay {amount} by {payBy}. Kepil holds the money until the deal is done.",
  "deal.await_seller": "Kepil no. {id} · {what}\nWaiting for the buyer to pay {amount} (until {payBy}).",
  "deal.partial_buyer": "Kepil no. {id} · {what}\nPart of the payment arrived: {got} of {amount}. Send the remaining {rest} by {payBy}.",
  "deal.receiving": "⏳ Kepil no. {id} · {what}\nReceiving… 0 of {n} {blocks}, {eta}.",
  "deal.held_buyer": "🔒 Kepil no. {id} · {what}\nHeld by Kepil: {amount}. The seller delivers by {deliverBy}.",
  "deal.held_seller_service": "🔒 Kepil no. {id} · {what}\nHeld by Kepil: {amount}. Do the work by {deliverBy}, then tap \"{button}\".",
  "deal.held_seller_channel": "🔒 Kepil no. {id} · {what}\nHeld by Kepil: {amount}. Hand the channel to the buyer by {deliverBy}.\n\n{steps}",
  "deal.held_seller_username": "🔒 Kepil no. {id} · {what}\nHeld by Kepil: {amount}. Hand the username to the buyer by {deliverBy}.\n\n{steps}",
  "deal.held_buyer_username": "🔒 Kepil no. {id} · {what}\nHeld by Kepil: {amount}. The seller hands over the username by {deliverBy}.\n\n{steps}",
  "deal.delivered_buyer": "📦 Kepil no. {id} · {what}\nDelivered. Check it and confirm by {acceptBy}. If you do not answer by then, Kepil pays the seller.",
  "deal.delivered_seller": "📦 Kepil no. {id} · {what}\nMarked as delivered. The buyer confirms by {acceptBy}.",
  "deal.verified": "✓ Kepil no. {id} · {what}\nConfirmed. Payout sending…",
  "deal.disputed": "⚠️ Kepil no. {id} · {what}\nDisputed. Kepil keeps the money until the operator decides, and I will write here when they do.",
  "deal.released": "✓ Kepil no. {id} · {what}\nReleased · Payout sent\nTransaction ID: {txid}",
  "deal.refunding": "↩ Kepil no. {id} · {what}\nRefund sending… {refund} goes back to the buyer once the payment has {n} confirmations.",
  "deal.refunding_buyer": "↩ Kepil no. {id} · {what}\nRefund sending… {refund} goes back to your refund address ({ua}) once your payment has {n} confirmations. You do not need to do anything.",
  "deal.refunded": "↩ Kepil no. {id} · {what}\nRefunded to the buyer: {refund}\nTransaction ID: {txid}",
  "deal.refunded_buyer": "↩ Kepil no. {id} · {what}\nYour money is back: {refund} sent to your refund address ({ua}), the price minus the network fee. In your wallet it has the memo \"Kepil {id} refund\". Nothing else to do.\nTransaction ID: {txid}",
  "deal.refunded_dust": "Kepil no. {id} · {what}\nClosed. Less arrived than the network fee, so there is nothing to return.",
  "deal.expired": "Kepil no. {id} · {what}\nTime ran out, the deal is closed.",
  "deal.cancelled": "Kepil no. {id} · {what}\nCancelled.",
  "deal.stub": "Kepil no. {id} · {what}\nUpdated below ↓",
  "deal.pay_in_chat": "Kepil no. {id}. Send exactly {amount} by {payBy} to this address:\n\n{address}\n\nKepil holds the money until the deal is done.",
  "deal.pay_seen": "Kepil no. {id}: the payment is on its way. Wait until the network confirms it before you send anything more.",
  "deal.pay_closed": "Kepil no. {id} is not waiting for a payment.",

  "btn.open_channel": "Open channel",
  "btn.pay_rest": "Pay the rest",
  "btn.pay_amount": "Pay {amount}",
};

export type LiveKey = keyof typeof EN;

const RU: Record<LiveKey, string> = {
  "pass.waiting": "Пропуск №{number} · «{title}»\nЖду оплату.",
  "pass.receiving": "⏳ Пропуск №{number} · «{title}»\nПлатёж идёт… 0 из {n} {blocks}, {eta}. Я сам впущу вас в канал.",
  "pass.receiving_link": "⏳ Пропуск №{number} · «{title}»\nПлатёж идёт… 0 из {n} {blocks}, {eta}. Когда он придёт, здесь появится кнопка канала.",
  "pass.partial": "Пропуск №{number} · «{title}»\nПришла часть платежа. Нажмите «{rest}» или «{chat}», чтобы увидеть остаток и адрес.",
  "pass.paid": "✓ Оплачено · Доступ открыт\n«{title}», пропуск №{number}, действует до {date}.",
  "pass.paid_lifetime": "✓ Оплачено · Доступ открыт\n«{title}», пропуск №{number}, навсегда.",
  "pass.paid_join": "✓ Оплачено\n«{title}», пропуск №{number}, действует до {date}.\nНажмите «{button}», чтобы войти в канал.",
  "pass.paid_join_lifetime": "✓ Оплачено\n«{title}», пропуск №{number}, навсегда.\nНажмите «{button}», чтобы войти в канал.",
  "pass.ended": "Пропуск №{number} · «{title}»\nСрок пропуска закончился.",
  "pass.stub": "Пропуск №{number} · «{title}»\nОбновление ниже ↓",

  "deal.offered": "Kepil №{id} · {what}\nЖдём, пока обе стороны примут условия.",
  "deal.await_buyer": "Kepil №{id} · {what}\nОплатите {amount} до {payBy}. Kepil держит деньги, пока сделка не завершится.",
  "deal.await_seller": "Kepil №{id} · {what}\nЖдём оплату покупателя: {amount} (до {payBy}).",
  "deal.partial_buyer": "Kepil №{id} · {what}\nПришла часть платежа: {got} из {amount}. Отправьте остаток {rest} до {payBy}.",
  "deal.receiving": "⏳ Kepil №{id} · {what}\nПлатёж идёт… 0 из {n} {blocks}, {eta}.",
  "deal.held_buyer": "🔒 Kepil №{id} · {what}\nДеньги у Kepil: {amount}. Продавец выполняет до {deliverBy}.",
  "deal.held_seller_service": "🔒 Kepil №{id} · {what}\nДеньги у Kepil: {amount}. Выполните работу до {deliverBy} и нажмите «{button}».",
  "deal.held_seller_channel": "🔒 Kepil №{id} · {what}\nДеньги у Kepil: {amount}. Передайте канал покупателю до {deliverBy}.\n\n{steps}",
  "deal.held_seller_username": "🔒 Kepil №{id} · {what}\nДеньги у Kepil: {amount}. Передайте юзернейм покупателю до {deliverBy}.\n\n{steps}",
  "deal.held_buyer_username": "🔒 Kepil №{id} · {what}\nДеньги у Kepil: {amount}. Продавец передаёт юзернейм до {deliverBy}.\n\n{steps}",
  "deal.delivered_buyer": "📦 Kepil №{id} · {what}\nПередано. Проверьте и подтвердите до {acceptBy}. Если не ответить до этого срока, Kepil сам переведёт деньги продавцу.",
  "deal.delivered_seller": "📦 Kepil №{id} · {what}\nОтмечено как переданное. Покупатель подтверждает до {acceptBy}.",
  "deal.verified": "✓ Kepil №{id} · {what}\nПодтверждено. Выплата отправляется…",
  "deal.disputed": "⚠️ Kepil №{id} · {what}\nСпор. Деньги остаются у Kepil до решения оператора, о решении напишу сюда.",
  "deal.released": "✓ Kepil №{id} · {what}\nСделка завершена · Выплата отправлена\nID транзакции: {txid}",
  "deal.refunding": "↩ Kepil №{id} · {what}\nВозврат отправляется… {refund} уйдут покупателю, когда у платежа будет {n} подтверждений.",
  "deal.refunding_buyer": "↩ Kepil №{id} · {what}\nВозврат отправляется… {refund} уйдут на ваш адрес возврата ({ua}), когда у вашего платежа будет {n} подтверждений. Делать ничего не нужно.",
  "deal.refunded": "↩ Kepil №{id} · {what}\nДеньги возвращены покупателю: {refund}\nID транзакции: {txid}",
  "deal.refunded_buyer": "↩ Kepil №{id} · {what}\nДеньги вернулись: {refund} отправлено на ваш адрес возврата ({ua}), это цена минус сетевая комиссия. В кошельке у платежа мемо «Kepil {id} refund». Больше ничего делать не нужно.\nID транзакции: {txid}",
  "deal.refunded_dust": "Kepil №{id} · {what}\nСделка закрыта. Пришло меньше сетевой комиссии, возвращать нечего.",
  "deal.expired": "Kepil №{id} · {what}\nВремя вышло, сделка закрыта.",
  "deal.cancelled": "Kepil №{id} · {what}\nСделка отменена.",
  "deal.stub": "Kepil №{id} · {what}\nОбновление ниже ↓",
  "deal.pay_in_chat": "Kepil №{id}. Отправьте ровно {amount} до {payBy} на этот адрес:\n\n{address}\n\nKepil держит деньги, пока сделка не завершится.",
  "deal.pay_seen": "Kepil №{id}: платёж уже идёт. Дождитесь подтверждения сети, прежде чем отправлять ещё.",
  "deal.pay_closed": "Kepil №{id} сейчас не ждёт оплату.",

  "btn.open_channel": "Открыть канал",
  "btn.pay_rest": "Доплатить",
  "btn.pay_amount": "Оплатить {amount}",
};

const KK: Record<LiveKey, string> = {
  "pass.waiting": "№{number} рұқсатнама · «{title}»\nТөлем күтілуде.",
  "pass.receiving": "⏳ №{number} рұқсатнама · «{title}»\nҚабылдануда… 0/{n} {blocks}, {eta}. Арнаға өзім кіргіземін.",
  "pass.receiving_link": "⏳ №{number} рұқсатнама · «{title}»\nҚабылдануда… 0/{n} {blocks}, {eta}. Төлем келгенде арна батырмасы осында шығады.",
  "pass.partial": "№{number} рұқсатнама · «{title}»\nТөлемнің бір бөлігі келді. Қалған сома мен мекенжайды көру үшін «{rest}» немесе «{chat}» батырмасын басыңыз.",
  "pass.paid": "✓ Төленді · Қосылдыңыз\n«{title}», №{number} рұқсатнама, {date} дейін жарамды.",
  "pass.paid_lifetime": "✓ Төленді · Қосылдыңыз\n«{title}», №{number} рұқсатнама, мерзімсіз.",
  "pass.paid_join": "✓ Төленді\n«{title}», №{number} рұқсатнама, {date} дейін жарамды.\nАрнаға кіру үшін «{button}» батырмасын басыңыз.",
  "pass.paid_join_lifetime": "✓ Төленді\n«{title}», №{number} рұқсатнама, мерзімсіз.\nАрнаға кіру үшін «{button}» батырмасын басыңыз.",
  "pass.ended": "№{number} рұқсатнама · «{title}»\nРұқсатнаманың мерзімі бітті.",
  "pass.stub": "№{number} рұқсатнама · «{title}»\nЖаңартуы төменде ↓",

  "deal.offered": "Kepil №{id} · {what}\nЕкі тарап шарттарды қабылдауы күтілуде.",
  "deal.await_buyer": "Kepil №{id} · {what}\n{payBy} дейін {amount} төлеңіз. Мәміле аяқталғанша ақшаны Kepil сақтайды.",
  "deal.await_seller": "Kepil №{id} · {what}\nСатып алушының төлемі күтілуде: {amount} ({payBy} дейін).",
  "deal.partial_buyer": "Kepil №{id} · {what}\nТөлемнің бір бөлігі келді: {got} / {amount}. Қалған {rest} соманы {payBy} дейін жіберіңіз.",
  "deal.receiving": "⏳ Kepil №{id} · {what}\nҚабылдануда… 0/{n} {blocks}, {eta}.",
  "deal.held_buyer": "🔒 Kepil №{id} · {what}\nАқша Kepil-де: {amount}. Сатушы {deliverBy} дейін орындайды.",
  "deal.held_seller_service": "🔒 Kepil №{id} · {what}\nАқша Kepil-де: {amount}. Жұмысты {deliverBy} дейін орындап, «{button}» батырмасын басыңыз.",
  "deal.held_seller_channel": "🔒 Kepil №{id} · {what}\nАқша Kepil-де: {amount}. Арнаны сатып алушыға {deliverBy} дейін беріңіз.\n\n{steps}",
  "deal.held_seller_username": "🔒 Kepil №{id} · {what}\nАқша Kepil-де: {amount}. Юзернеймді сатып алушыға {deliverBy} дейін беріңіз.\n\n{steps}",
  "deal.held_buyer_username": "🔒 Kepil №{id} · {what}\nАқша Kepil-де: {amount}. Сатушы юзернеймді {deliverBy} дейін береді.\n\n{steps}",
  "deal.delivered_buyer": "📦 Kepil №{id} · {what}\nТапсырылды. Тексеріп, {acceptBy} дейін растаңыз. Сол мерзімге дейін жауап бермесеңіз, Kepil ақшаны сатушыға өзі аударады.",
  "deal.delivered_seller": "📦 Kepil №{id} · {what}\nТапсырылды деп белгіленді. Сатып алушы {acceptBy} дейін растайды.",
  "deal.verified": "✓ Kepil №{id} · {what}\nРасталды. Төлем жіберілуде…",
  "deal.disputed": "⚠️ Kepil №{id} · {what}\nДау ашылды. Оператор шешкенше ақша Kepil-де қалады, шешімін осында жазамын.",
  "deal.released": "✓ Kepil №{id} · {what}\nМәміле аяқталды · Төлем жіберілді\nТранзакция ID: {txid}",
  "deal.refunding": "↩ Kepil №{id} · {what}\nҚайтарылуда… Төлем {n} растау алғанда {refund} сатып алушыға қайтарылады.",
  "deal.refunding_buyer": "↩ Kepil №{id} · {what}\nҚайтарылуда… Төлеміңіз {n} растау алғанда {refund} қайтару мекенжайыңызға ({ua}) жіберіледі. Ештеңе істеудің қажеті жоқ.",
  "deal.refunded": "↩ Kepil №{id} · {what}\nАқша сатып алушыға қайтарылды: {refund}\nТранзакция ID: {txid}",
  "deal.refunded_buyer": "↩ Kepil №{id} · {what}\nАқшаңыз қайтты: {refund} қайтару мекенжайыңызға ({ua}) жіберілді, бұл баға минус желі комиссиясы. Әмиянда төлемнің мемосы «Kepil {id} refund». Басқа ештеңе істеудің қажеті жоқ.\nТранзакция ID: {txid}",
  "deal.refunded_dust": "Kepil №{id} · {what}\nМәміле жабылды. Желі комиссиясынан аз сома келді, қайтаратын ештеңе жоқ.",
  "deal.expired": "Kepil №{id} · {what}\nУақыт бітті, мәміле жабылды.",
  "deal.cancelled": "Kepil №{id} · {what}\nМәміле тоқтатылды.",
  "deal.stub": "Kepil №{id} · {what}\nЖаңартуы төменде ↓",
  "deal.pay_in_chat": "Kepil №{id}. {payBy} дейін дәл {amount} мына мекенжайға жіберіңіз:\n\n{address}\n\nМәміле аяқталғанша ақшаны Kepil сақтайды.",
  "deal.pay_seen": "Kepil №{id}: төлем жолда. Тағы жібермес бұрын желінің растауын күтіңіз.",
  "deal.pay_closed": "Kepil №{id} қазір төлем күтпейді.",

  "btn.open_channel": "Арнаны ашу",
  "btn.pay_rest": "Қалғанын төлеу",
  "btn.pay_amount": "{amount} төлеу",
};

export const LIVE_TEXTS: Record<Lang, Record<LiveKey, string>> = { en: EN, ru: RU, kk: KK };

export function lt(lang: Lang, key: LiveKey, vars: Record<string, string | number> = {}): string {
  const table = LIVE_TEXTS[lang] ?? RU;
  return table[key].replace(/\{(\w+)\}/g, (m, name: string) => (name in vars ? String(vars[name]) : m));
}

/** The noun after "0 of N" (en, ru) or "0/N" (kk): "1 block", "из 1 блока", "из 5 блоков", "1 блок". */
export function blocksWord(lang: Lang, n: number): string {
  if (lang === "en") return n === 1 ? "block" : "blocks";
  if (lang === "kk") return "блок";
  return n % 10 === 1 && n % 100 !== 11 ? "блока" : "блоков";
}

/** How long the wait is: one block takes about 75 s; with several, "per block". */
export function etaText(lang: Lang, n: number): string {
  if (lang === "en") return n === 1 ? "about 75 s" : "about 75 s per block";
  if (lang === "kk") return n === 1 ? "шамамен 75 секунд" : "әр блокқа шамамен 75 секунд";
  return n === 1 ? "около 75 с" : "около 75 с на блок";
}

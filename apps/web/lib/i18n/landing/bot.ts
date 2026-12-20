// The "landing/bot" namespace: section 03, one bot on both sides of the gate (.loop/web/landing-spec.md §4.1).
// EN and RU are complete. KK is complete: Amina read and approved it on 20 Dec.
//
// `bubble` is the bot's own final message, apps/server/src/bot/live-texts.ts "pass.paid", with the sample values
// filled in: title “Almaty food notes”, number 1042, date 18 Jan. Keep it in step with live-texts.ts by hand; the
// only changes allowed are typographic (’ and “ ” in EN) and, in KK, the dative case on the spelled-out date
// (“18 қаңтарға дейін”; the bot's template “{date} дейін” reads right only with its numeric 18.01.2027). The bot
// prints the date as dd.mm.yyyy; the sample spells it out. `btnOpen` and `btnPage` are the two inline buttons the
// bot sends under pass.paid for a plan with a join link (live-message.ts renderPass): live-texts.ts
// "btn.open_channel" and packages/core texts.ts "btn.pass_page". The bot's in-between word for a payment on its way
// never appears here (decision D1).
//
// `payMsg` is the message the bot sends on a join request, packages/core/src/texts.ts "pass.join_dm" (handlers.ts fills
// {price} as tiynToKzt + " ₸", so "2000.00 ₸"), with its two buttons "btn.pay" and "btn.pay_in_chat". It is the pass's
// live message: the bot edits that same message into "pass.paid" once the payment has one confirmation, so the phone
// shows it as the state before, a pill, and the state after; never as two separate messages.
// `sub2` names the network's unit ({unit}: TAZ on testnet, ZEC on mainnet), as the contract asks of amounts.
// `creNote` is README §2: pass payments go to the creator's own wallet (watch-only for Qaqpa), passes carry no Qaqpa
// fee, Kepil keeps 1% (ESCROW_FEE_BPS). `creCompare` is README §2's sourced comparison: Tribute keeps 10% of each
// payment; Telegram credits $0.013 per Star bought at about $0.02 in the app (about 65%) and holds it up to 21 days.
//
// RU strings keep a no-break space after one-letter words (в, и, а, с, к, о, у) so none hangs at a line end.

import { defineDict } from "../core";

export const bot = defineDict({
  en: {
    label: "In Telegram",
    h2: "One bot, both sides of the gate",
    lead: "Subscribers ask to join, pay from their own wallet and get in, with no sign-up. Creators set a price in tenge, and the bot keeps the door: it lets members in after one block and removes them if they don’t renew.",
    subH: "Subscriber",
    sub1: "Tap “Request to join” on the channel’s link.",
    sub2: "The bot replies with the price in tenge, then shows the exact {unit} amount and an address made for this pass.",
    sub3: "Pay from a shielded wallet. The bot updates the same message as the payment lands and lets you in after one block.",
    sub4: "Renew from the bot before the pass ends.",
    subLink: "How passes work",
    creH: "Creator",
    cre1: "Add the bot to your private channel as an admin.",
    cre2: "Set the price in tenge and the period in the bot.",
    cre3: "Share the join link the bot makes.",
    cre4: "See payments by pass number, and your month in tenge, on the dashboard.",
    creLink: "Set up your channel",
    creNote: "Payments go straight to your own wallet. Qaqpa takes no cut of passes; Kepil keeps 1% of a deal.",
    creCompare: "For comparison: Tribute keeps 10% of each payment. With Telegram Stars bought in the app, a creator gets about $6.50 of every $10 and waits up to 21 days.",
    phoneBar: "Qaqpa bot · sample chat",
    payMsg: "Access to “Almaty food notes” costs 2000.00 ₸. You pay in ZEC, no sign-up needed. Pay from a shielded balance and the chain shows neither who paid nor how much. Tap a button below to pay.",
    btnPay: "Pay for access",
    btnPayInChat: "Pay right here",
    /** The pill between the two states of the one message. */
    editedPill: "One block later, the same message",
    edited: "edited",
    btnOpen: "Open channel",
    btnPage: "Pass page",
    bubble: "✓ Paid · You’re in\n“Almaty food notes”, pass no. 1042, valid until 18 Jan.",
    phoneAria:
      "Sample Telegram chat. The bot’s message on a join request: access to Almaty food notes costs 2000 tenge, pay in ZEC, no sign-up. Buttons: Pay for access, Pay right here. One block after the payment the bot edits the same message: Paid, you’re in, pass no. 1042, valid until 18 January. Buttons: Open channel, Pass page.",
  },
  ru: {
    label: "В\u00A0Telegram",
    h2: "Один бот по обе стороны ворот",
    lead: "Подписчик подаёт заявку, платит из своего кошелька и\u00A0входит в\u00A0канал без регистрации. Автор задаёт цену в\u00A0тенге, а\u00A0бот стоит на входе: впускает через один блок и\u00A0удаляет, если пропуск не продлён.",
    subH: "Подписчик",
    sub1: "Нажмите «Подать заявку» по ссылке канала.",
    sub2: "Бот присылает цену в\u00A0тенге, а\u00A0затем точную сумму в\u00A0{unit} и\u00A0адрес только для этого пропуска.",
    sub3: "Оплатите из экранированного кошелька. Бот обновляет то же сообщение, пока платёж доходит, и\u00A0впускает вас через один блок.",
    sub4: "Продлите пропуск в\u00A0боте до его окончания.",
    subLink: "Как работают пропуска",
    creH: "Автор",
    cre1: "Добавьте бота в\u00A0закрытый канал администратором.",
    cre2: "Задайте в\u00A0боте цену в\u00A0тенге и\u00A0срок.",
    cre3: "Поделитесь ссылкой на вступление, которую сделает бот.",
    cre4: "Платежи по номерам пропусков и\u00A0месяц в\u00A0тенге — в\u00A0кабинете.",
    creLink: "Подключить канал",
    creNote: "Платежи приходят прямо в\u00A0ваш кошелёк. Qaqpa не берёт долю с\u00A0пропусков; Kepil оставляет себе 1% сделки.",
    creCompare: "Для сравнения: Tribute оставляет себе 10% каждого платежа. Со\u00A0Stars, купленными в\u00A0приложении, автор получает около $6,50 с\u00A0каждых $10 и\u00A0ждёт до\u00A021\u00A0дня.",
    phoneBar: "Бот Qaqpa · пример чата",
    payMsg: "Доступ в\u00A0«Almaty food notes» стоит 2000.00 ₸. Оплата в\u00A0ZEC, без регистрации. Если платить с\u00A0экранированного баланса, в\u00A0блокчейне не видно, кто заплатил и\u00A0сколько. Нажмите кнопку ниже, чтобы оплатить.",
    btnPay: "Оплатить доступ",
    btnPayInChat: "Оплатить прямо здесь",
    editedPill: "Через один блок, то же сообщение",
    edited: "изменено",
    btnOpen: "Открыть канал",
    btnPage: "Страница пропуска",
    bubble: "✓ Оплачено · Доступ открыт\n«Almaty food notes», пропуск №1042, действует до 18 янв.",
    phoneAria:
      "Пример чата в Telegram. Сообщение бота на заявку: доступ в Almaty food notes стоит 2000 тенге, оплата в ZEC, без регистрации. Кнопки: «Оплатить доступ», «Оплатить прямо здесь». Через один блок после оплаты бот меняет то же сообщение: оплачено, доступ открыт, пропуск №1042, действует до 18 января. Кнопки: «Открыть канал», «Страница пропуска».",
  },
  kk: {
    label: "Telegram-да",
    h2: "Бір бот, қақпаның екі жағында",
    lead: "Жазылушы өтінім жіберіп, өз әмиянынан төлейді де, арнаға тіркелусіз кіреді. Автор бағаны теңгемен қояды, ал бот есікті күзетеді: бір блоктан кейін кіргізеді, рұқсатнама ұзартылмаса, арнадан шығарады.",
    subH: "Жазылушы",
    sub1: "Арна сілтемесін ашып, «Кіруге өтінім беру» батырмасын басыңыз.",
    sub2: "Бот алдымен бағаны теңгемен жібереді, содан кейін {unit} түріндегі дәл соманы және тек осы рұқсатнамаға жасалған мекенжайды көрсетеді.",
    sub3: "Экрандалған әмияннан төлеңіз. Төлем келе жатқанда бот сол хабарды жаңартып отырады және бір блоктан кейін сізді кіргізеді.",
    sub4: "Рұқсатнаманы мерзімі біткенше ботта ұзартыңыз.",
    subLink: "Рұқсатнамалар қалай жұмыс істейді",
    creH: "Автор",
    cre1: "Ботты жабық арнаңызға әкімші етіп қосыңыз.",
    cre2: "Ботта бағаны теңгемен және мерзімді белгілеңіз.",
    cre3: "Бот жасаған кіру сілтемесін бөлісіңіз.",
    cre4: "Рұқсатнама нөмірлері бойынша төлемдерді және айлық табысты теңгемен кабинеттен көріңіз.",
    creNote: "Төлемдер тікелей өз әмияныңызға түседі. Qaqpa рұқсатнамадан үлес алмайды; Kepil мәміленің 1%-ын ұстап қалады.",
    creCompare: "Салыстыру үшін: Tribute әр төлемнің 10%-ын ұстап қалады. Қосымшада сатып алынған Telegram Stars арқылы автор әр $10-дан шамамен $6,50 алады және 21 күнге дейін күтеді.",
    creLink: "Арнаңызды қосу",
    phoneBar: "Qaqpa боты · чат үлгісі",
    payMsg: "«Almaty food notes» арнасына кіру 2000.00 ₸ тұрады. Төлем ZEC-пен, тіркелусіз. Экрандалған баланстан төлесеңіз, блокчейнде кім төлегені де, қанша төлегені де көрінбейді. Төлеу үшін төмендегі батырманы басыңыз.",
    btnPay: "Кіру үшін төлеу",
    btnPayInChat: "Осы жерде төлеу",
    editedPill: "Бір блоктан кейін, сол хабар",
    edited: "өзгертілді",
    btnOpen: "Арнаны ашу",
    btnPage: "Рұқсатнама беті",
    bubble: "✓ Төленді · Қосылдыңыз\n«Almaty food notes», №1042 рұқсатнама, 18 қаңтарға дейін жарамды.",
    phoneAria:
      "Telegram-дағы чат үлгісі. Кіру өтініміне бот хабары: Almaty food notes арнасына кіру 2000 теңге, төлем ZEC-пен, тіркелусіз. Батырмалар: «Кіру үшін төлеу», «Осы жерде төлеу». Төлемнен бір блок кейін бот сол хабарды өзгертеді: төленді, қосылдыңыз, №1042 рұқсатнама, 18 қаңтарға дейін жарамды. Батырмалар: «Арнаны ашу», «Рұқсатнама беті».",
  },
});

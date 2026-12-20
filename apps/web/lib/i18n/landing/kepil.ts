// The "landing/kepil" namespace: section 06, Kepil, the vault and the deal timeline (.loop/web/landing-spec.md §7.2).
// EN and RU are complete. KK is complete; its lead and step bodies are a draft until Amina proofreads them
// (open item O6).
//
// Every fact here is what the code does (checked 20 Dec in packages/core/src/config.ts and deals.ts, README §2):
// - Kepil is custodial: the operator's escrow wallet (a second zecd the server controls) holds the buyer's money.
// - Each deal and the total held are capped (ESCROW_MAX_DEAL_ZAT, ESCROW_MAX_OPEN_ZAT).
// - A channel sale counts as paid at 3 confirmations (FUND_NOTIFY_CONFS); only then is the seller told to hand over.
// - The bot reads the channel's owner and admins every 10 s (POLL_INTERVAL_SEC); it releases when the buyer owns the
//   channel and no other admin is left. For a service the buyer confirms delivery: the bot checks nothing there, so
//   the lead says so instead of "the bot checks delivery".
// - Escrow spends after 10 confirmations (ESCROW_SPEND_CONFS); the seller gets the price minus 1% (ESCROW_FEE_BPS),
//   at least 10 000 zat = 0.0001 (ESCROW_MIN_FEE_ZAT); both sides get the payout txid (texts.ts "deal.released").
// - A refund sends both sides its txid too (notifier.ts, texts.ts "deal.refunded").
// - Kepil runs on testnet only: the server refuses ESCROW_ENABLED=1 with NETWORK=mainnet (config.ts loadConfig). The
//   note says "test coins (TAZ)", not "testnet": the word is kept to the banner, proof strip, 04 lead and FAQ 1 (§1.9).
// - At the deadline Kepil refunds only when the seller still owns the channel; anything else goes to the operator as
//   a dispute. A refund is the money paid minus the network fee (ESCROW_NETWORK_FEE_ZAT); Kepil keeps no fee.
// The sample deal (Kepil no. 7, 0.5, 22 Dec) sits under the section's SampleTag. The amounts are not here: the
// section fills {price}, {sellerGets} and {minFee} with <Money>, which adds the network's unit (TAZ on testnet).
// No "smart contract", "trustless" or "guaranteed" anywhere (§1.9). Step 4's "no" title mirrors "Paid to the seller"
// ("Paid back to the buyer"), not the spec's "Refunded": the chip beside it already says Refunded.
// Step 4's two bodies are stacked in one cell (no shift on the toggle), so they are kept about the same length.
//
// - The evidence line is README §6 "What works now": the live run on 19 Dec was Deal №1, a SERVICE deal (0.02 TAZ in,
//   0.0198 TAZ to the seller after 10 confirmations, payout e06a17d9…); "Kepil channel sale with the owner check" is
//   "Demo mode and tests", not run live. The sample above is a channel sale, so the line says which ran live.
//   {in} and {out} are <Money> from lib/proof.ts; the payout link is the proof strip's (spec §12 #9: no new tx hrefs).
// replayAria starts with the button's visible word (shared.replay), so voice control finds it (WCAG 2.5.3).
//
// RU strings keep a no-break space after one-letter words (в, и, а, с, к, о, у) so none hangs at a line end.

import { defineDict } from "../core";

export const kepil = defineDict({
  en: {
    label: "Kepil, our escrow",
    h2: "Money waits in the middle until the deal is done",
    lead: "For a channel or a service sold between two Telegram users. The buyer pays Kepil, Kepil holds the money, and in a channel sale the bot checks who owns the channel before the seller is paid. For a service, the buyer confirms delivery.",
    custodial:
      "Kepil is custodial: until the deal ends, the money sits in the operator’s escrow wallet, which the Qaqpa server controls. Each deal and the total held are capped, and deals use test coins (TAZ) only.",
    dealTitle: "Kepil no. 7 · Channel “Astana design digest”",
    /** Accessible name of the outcome toggle. */
    outcomeAria: "Did the seller hand the channel over?",
    outcomeYes: "Handed over",
    outcomeNo: "Not handed over",
    /** Accessible name of the list of steps. */
    stepsAria: "Steps of the sample deal",
    s1: {
      h: "Terms agreed",
      b: "The seller describes the deal to the bot in plain words. Both sides check the terms card and give an address: the seller’s for the payout, the buyer’s for a refund.",
    },
    s2: {
      h: "Paid to Kepil",
      b: "The buyer pays {price} to the deal’s own address. After 3 confirmations, a few minutes, the bot tells the seller to hand the channel over.",
    },
    s3: {
      h: "Channel handed over",
      b: "The seller makes the buyer the owner and leaves the admins. The bot checks the channel’s owner and admins every 10 seconds.",
    },
    s4yes: {
      h: "Paid to the seller",
      b: "After 10 confirmations, the seller gets {sellerGets}: the price minus Kepil’s 1% fee (at least {minFee}). Both sides get the transaction ID.",
    },
    s3no: {
      h: "Deadline passed",
      b: "On 22 Dec, the deadline, the seller still owned the channel, so Kepil starts the refund. Unclear cases go to the operator.",
    },
    s4no: {
      h: "Paid back to the buyer",
      b: "The buyer gets {price} back to the refund address, minus the network fee; Kepil takes no fee. Both sides get the transaction ID.",
    },
    /** Read out per step while a Replay runs (the first run is silent). {status} is the step's chip. */
    live: "Step {n} of 4: {h}. {status}.",
    replayAria: "Replay the deal from step 1",
    // No-break space: "/deal" never sits alone on the second line of the button at 320.
    cta: "Open the bot and send\u00A0/deal",
    howLink: "The deal step by step",
    evidenceH: "Run live on 19 Dec",
    evidence: "Kepil no. {id}, a service deal: {in} in, {out} paid out to the seller after {confs} confirmations. Channel sales with the owner check run in demo mode and tests.",
    evidenceLink: "View payout",
    evidenceAria: "View payout {short} on a block explorer ({newTab})",
  },
  ru: {
    label: "Kepil, наш эскроу",
    h2: "Деньги ждут посередине, пока сделка не завершится",
    lead: "Для продажи канала или услуги между двумя пользователями Telegram. Покупатель платит Kepil, Kepil держит деньги, а\u00A0при продаже канала бот проверяет, кто им владеет, прежде чем продавцу заплатят. В\u00A0услуге получение подтверждает покупатель.",
    custodial:
      "Kepil\u00A0— кастодиальный: пока сделка не закончится, деньги лежат в\u00A0эскроу-кошельке оператора, которым управляет сервер Qaqpa. Сумма одной сделки и\u00A0всё, что Kepil держит одновременно, ограничены, а\u00A0сделки идут только в\u00A0тестовых монетах (TAZ).",
    dealTitle: "Kepil №7 · Канал «Astana design digest»",
    outcomeAria: "Передал ли продавец канал?",
    outcomeYes: "Передан",
    outcomeNo: "Не\u00A0передан",
    stepsAria: "Шаги сделки-примера",
    s1: {
      h: "Условия согласованы",
      b: "Продавец описывает сделку боту простыми словами. Обе стороны проверяют карточку условий и\u00A0указывают адрес: продавец\u00A0— для выплаты, покупатель\u00A0— для возврата.",
    },
    s2: {
      h: "Оплачено в\u00A0Kepil",
      b: "Покупатель платит {price} на собственный адрес сделки. Через 3\u00A0подтверждения, это несколько минут, бот просит продавца передать канал.",
    },
    s3: {
      h: "Канал передан",
      b: "Продавец делает покупателя владельцем и\u00A0выходит из администраторов. Бот проверяет владельца и\u00A0администраторов канала каждые 10\u00A0секунд.",
    },
    s4yes: {
      h: "Выплачено продавцу",
      b: "Через 10\u00A0подтверждений продавец получает {sellerGets}: цена минус комиссия Kepil 1% (не\u00A0меньше {minFee}). Обе стороны получают ID транзакции.",
    },
    s3no: {
      h: "Срок вышел",
      b: "22\u00A0дек., в\u00A0последний день срока, канал всё ещё принадлежал продавцу, и\u00A0Kepil начинает возврат. Спорные случаи решает оператор.",
    },
    s4no: {
      h: "Возвращено покупателю",
      b: "Покупатель получает {price} обратно на адрес для возврата за вычетом сетевой комиссии; Kepil комиссию не\u00A0берёт. Обе стороны получают ID транзакции.",
    },
    live: "Шаг {n} из\u00A04: {h}. {status}.",
    replayAria: "Повторить сделку с\u00A0шага 1",
    cta: "Откройте бота и\u00A0отправьте /deal",
    howLink: "Сделка по шагам",
    // Full month name: the component puts ". " after the heading, so "дек." would end in two dots.
    evidenceH: "Вживую 19\u00A0декабря",
    evidence: "Kepil №{id}, сделка на услугу: внесено {in}, продавцу выплачено {out} после {confs} подтверждений. Продажа канала с\u00A0проверкой владельца работает в\u00A0демо-режиме и\u00A0тестах.",
    evidenceLink: "Выплата",
    evidenceAria: "Выплата {short} в обозревателе блоков ({newTab})",
  },
  kk: {
    label: "Kepil, біздің эскроу",
    h2: "Мәміле аяқталғанша ақша ортада күтеді",
    lead: "Telegram-ның екі пайдаланушысы арасында арна немесе қызмет сатуға арналған. Сатып алушы Kepil-ге төлейді, Kepil ақшаны ұстайды, ал арна сатылғанда сатушыға төлемес бұрын бот арнаның иесі кім екенін тексереді. Қызметті алғанын сатып алушы растайды.",
    custodial:
      "Kepil — кастодиалды: мәміле аяқталғанша ақша оператордың эскроу әмиянында тұрады, оны Qaqpa сервері басқарады. Бір мәміленің сомасы мен Kepil бір мезгілде ұстайтын жалпы сома шектелген; мәмілелер тек тестілік монеталармен (TAZ) жүреді.",
    dealTitle: "Kepil №7 · «Astana design digest» арнасы",
    outcomeAria: "Сатушы арнаны тапсырды ма?",
    outcomeYes: "Тапсырылды",
    outcomeNo: "Тапсырылмады",
    stepsAria: "Үлгі мәміленің қадамдары",
    s1: { h: "Шарттар келісілді", b: "Сатушы мәмілені ботқа қарапайым сөзбен сипаттайды. Екі тарап шарттар карточкасын тексеріп, мекенжай береді: сатушы төлем алу үшін, сатып алушы ақша қайтару үшін." },
    s2: { h: "Kepil-ге төленді", b: "Сатып алушы мәміленің өз мекенжайына {price} төлейді. 3 растаудан кейін, яғни бірнеше минутта, бот сатушыға арнаны тапсыруды айтады." },
    s3: { h: "Арна тапсырылды", b: "Сатушы сатып алушыны арна иесі етіп, өзі әкімшілер қатарынан шығады. Бот арнаның иесі мен әкімшілерін әр 10 секунд сайын тексереді." },
    s4yes: { h: "Сатушыға төленді", b: "10 растаудан кейін сатушы {sellerGets} алады: бағадан Kepil-дің 1% комиссиясы (ең азы {minFee}) шегеріледі. Екі тарап та транзакция ID-ін алады." },
    s3no: { h: "Мерзімі өтті", b: "Мерзімнің соңғы күні, 22 желтоқсанда, арна әлі сатушыда болды, сондықтан Kepil ақшаны қайтаруды бастайды. Түсініксіз жағдайларды оператор шешеді." },
    s4no: { h: "Сатып алушыға қайтарылды", b: "Сатып алушының қайтару мекенжайына {price} қайтарылады, одан желі комиссиясы шегеріледі; Kepil комиссия алмайды. Екі тарап та транзакция ID-ін алады." },
    live: "Қадам {n}/4: {h}. {status}.",
    replayAria: "Қайталау: мәміле 1-қадамнан",
    cta: "Ботты ашып, /deal\u00A0жіберіңіз",
    howLink: "Мәміле қадам-қадаммен",
    evidenceH: "19 желтоқсанда нақты өтті",
    evidence: "Kepil №{id}, қызмет мәмілесі: {in} түсті, {confs} растаудан кейін сатушыға {out} төленді. Арна сатуы иесін тексерумен демо режимде және тесттерде жұмыс істейді.",
    evidenceLink: "Төлем",
    evidenceAria: "Төлем {short} блок шолушысында ({newTab})",
  },
});

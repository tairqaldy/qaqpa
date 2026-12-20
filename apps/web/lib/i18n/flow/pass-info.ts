// Words of the pass page's lower half (job P4, .loop/web/flow-spec.md §3.12–§3.14): the payments receipt, the
// facts about the pass, the renew tray, the §3.13 lines for late and extra payments, and the kit page
// /styleguide/flow/kit/pass-info. EN, RU and KK are complete, including the cells the spec leaves as "—" or
// "(Amina)": `ru` and `kk` are typed as the full English shape, so a missing key is a type error and nothing on a
// Kazakh screen falls back to RU. KK uses «рұқсатнама» for "pass" (D13) and the bot's «Жеңілдік кезеңі».
// Facts checked in packages/core/src/passes.ts: money above the price is kept as tenge credit for the next period;
// a payment seen after its quote expired is valued at the rate of the day it was mined; a renewal adds its time
// after the current end date, or from the moment it settles (1 confirmation) when the pass has already ended.
// The pay body inside the tray reads lib/i18n/flow/pass-pay.ts; the seen block reads pass-status.ts.
// ZEC amounts keep a dot decimal in every language (D6) and arrive as variables, as does the unit (TAZ / ZEC).

import { defineDict, type Strings } from "../core";

const en = {
  /** §3.14, one row per payment, oldest first. */
  payments: {
    title: "Payments",
    confirmed: "Confirmed",
    seen: "Seen",
    simulated: "Simulated",
    /** PaymentDTO.transparent (G24, docs/privacy.md "Known limits"). */
    transparent: "Paid from a transparent address: the chain shows the sender and the amount.",
    /** §3.13, an extra or second payment. */
    credit: "Anything above the price is kept as credit in tenge for your next period.",
  },
  /** §3.13, under the Partly paid card. */
  notes: {
    lateRate: "A payment that arrives after the price hold is valued at that day's rate.",
    /**
     * Once near the top while the pass gives access, when a payment has PaymentDTO.transparent (G24). The bot DMs the
     * same warning once per pass (apps/server/src/bot).
     */
    transparent: "A payment to this pass came from a transparent address, so its sender and amount are public on the chain. Pay from a shielded balance next time.",
  },
  /** §3.14. {price} = "2 000 ₸", {period} = "30 days". */
  facts: {
    title: "About this pass",
    plan: "Plan",
    price: "Price",
    grace: "Grace period",
    number: "Pass number",
    network: "Network",
    priceFor: "{price} per {period}",
    priceOnce: "{price}, paid once",
    graceDays: { one: "{n} day", other: "{n} days" },
    numberValue: "#{n}",
    testnet: "Zcash testnet",
    mainnet: "Zcash mainnet",
  },
  /** §3.12. {plan} = plan title; {date} = the end date the tray opened with. */
  renew: {
    title: "Renew {plan}",
    addsAfter: "The time you pay for is added after the current end date, {date}.",
    startsOnConfirm: "The time you pay for starts once the payment has 1 confirmation.",
    loading: "Getting the price",
    done: "Renewed",
  },
  /** /styleguide/flow/kit/pass-info */
  kit: {
    eyebrow: "Style guide · Flow kit",
    title: "Payments, pass facts and the renew tray",
    lead: "What sits under the pass card: the payments receipt, the facts about the pass and the tray that renews it. Sample data and a frozen clock (19 Dec, 20:00 in Almaty). The address is made up, so a wallet will refuse it, and nothing on this page calls the API.",
    back: "All flow previews",
    dark: "Dark",
    light: "Light",
    motion: { full: "Motion: full", reduced: "Motion: reduced (?rm=1)" },
    payments: {
      title: "Payments receipt",
      note: "Oldest first, in the order the API sends them. Each row: when, how much, about how much in tenge, and whether the network has confirmed it. No transaction IDs: the pass page never shows them.",
      renewed: "A renewed pass: two confirmed payments, a third on its way",
      demo: "Demo mode: a simulated payment",
    },
    facts: {
      title: "Pass facts",
      note: "One column on a phone, two from 480 px. The grace row is left out when the plan has no grace period, as on the practice plan.",
      monthly: "Monthly plan with 2 days of grace",
      practice: "Practice plan without grace",
    },
    renew: {
      title: "Renew tray",
      note: "Opening it asks for a quote for one period at once; a skeleton holds the amount's place until the quote arrives (here after 0.9 s). Inside the tray the pay body keeps the phone order at every width, and from 768 px the QR sits inline at 180 px.",
      steps: "Payment seen folds the pay body into the seen block. Renewed shows a check and “Renewed” for 1.2 s, then the tray closes and the end date on the card rolls.",
      open: "Press Renew on the card to open the tray and leave it waiting for payment.",
      play: "Play a whole renewal",
      playNote: "Opens the tray, then the quote arrives at 0.9 s, the payment is seen at 3.5 s and the renewal lands at 6 s.",
      reset: "Start again",
      state: "Tray: {state}",
      states: {
        closed: "closed",
        loading: "waiting for the quote",
        pay: "waiting for payment",
        seen: "payment seen",
        done: "renewed",
      },
      quotes: "Quotes asked for: {n}",
    },
    cases: {
      title: "Late, short, double and extra payments",
      note: "What the API shows in each case, and the line the page adds.",
      api: "The API shows",
      line: "Line on the page",
      none: "None",
      late: { title: "Paid after the price hold, still enough" },
      short: { title: "Paid after the price hold, now short", where: "Under the Partly paid card, once the API marks a payment as late. The DTO has no such mark yet, so the page leaves the line out; the help answer about the price hold says it:" },
      extra: { title: "An extra or second payment", more: "2 or more payments", where: "In the payments receipt:" },
      expired: {
        title: "Paid into an expired pass",
        line: "The gate moment plays: a pass that renews from expired counts as renewed.",
      },
    },
    sample: { plan: "Insider KZ", practice: "Practice" },
  },
};

const ru: Strings<typeof en> = {
  payments: {
    title: "Платежи",
    confirmed: "Подтверждён",
    seen: "Виден",
    simulated: "Симуляция",
    transparent: "Оплачено с прозрачного адреса: блокчейн показывает отправителя и сумму.",
    credit: "Всё сверх цены хранится как кредит в тенге на следующий период.",
  },
  notes: {
    lateRate: "Платёж после окончания фиксированной цены считается по курсу своего дня.",
    transparent: "Платёж по этому пропуску пришёл с прозрачного адреса, поэтому его отправитель и сумма видны в блокчейне. В следующий раз платите с экранированного баланса.",
  },
  facts: {
    title: "О пропуске",
    plan: "Тариф",
    price: "Цена",
    grace: "Льготный период",
    number: "Номер пропуска",
    network: "Сеть",
    priceFor: "{price} за {period}",
    priceOnce: "{price}, один платёж",
    graceDays: { one: "{n} дн.", other: "{n} дн." },
    numberValue: "№{n}",
    testnet: "Тестовая сеть Zcash",
    mainnet: "Основная сеть Zcash",
  },
  renew: {
    title: "Продлить {plan}",
    addsAfter: "Оплаченное время добавится после текущей даты окончания, {date}.",
    startsOnConfirm: "Оплаченное время начнётся, когда у платежа будет 1 подтверждение.",
    loading: "Получаем цену",
    done: "Продлено",
  },
  kit: {
    eyebrow: "Стайлгайд · Компоненты потока",
    title: "Платежи, данные пропуска и окно продления",
    lead: "Что стоит под карточкой пропуска: чек платежей, данные пропуска и окно продления. Данные-примеры и остановленные часы (19 дек., 20:00 по Алматы). Адрес выдуман, кошелёк его не примет, и эта страница не обращается к API.",
    back: "Все превью",
    dark: "Тёмная",
    light: "Светлая",
    motion: { full: "Анимация: полная", reduced: "Анимация: сокращённая (?rm=1)" },
    payments: {
      title: "Чек платежей",
      note: "Сначала старые, в том порядке, в каком их отдаёт API. В каждой строке: когда, сколько, примерно сколько в тенге и подтвердила ли платёж сеть. Без ID транзакций: страница пропуска их не показывает.",
      renewed: "Продлённый пропуск: два подтверждённых платежа, третий в пути",
      demo: "Демо-режим: симулированный платёж",
    },
    facts: {
      title: "Данные пропуска",
      note: "На телефоне одна колонка, с 480 px две. Строки льготного периода нет, если в тарифе его нет, как в пробном тарифе.",
      monthly: "Месячный тариф, 2 дня льготы",
      practice: "Пробный тариф без льготы",
    },
    renew: {
      title: "Окно продления",
      note: "При открытии сразу запрашивается цена за один период; пока она не придёт (здесь через 0,9 с), место суммы держит заготовка. Внутри окна порядок как на телефоне при любой ширине, а с 768 px QR стоит прямо в окне, 180 px.",
      steps: "«Платёж виден» сворачивает оплату в блок платежа. При продлении окно 1,2 с показывает галочку и «Продлено», затем закрывается, а дата окончания на карточке прокручивается.",
      open: "Нажмите «Продлить» на карточке: окно откроется и будет ждать оплату.",
      play: "Показать продление целиком",
      playNote: "Открывает окно; цена приходит через 0,9 с, платёж виден через 3,5 с, продление — через 6 с.",
      reset: "Сначала",
      state: "Окно: {state}",
      states: {
        closed: "закрыто",
        loading: "ждём цену",
        pay: "ждём оплату",
        seen: "платёж виден",
        done: "продлено",
      },
      quotes: "Запросов цены: {n}",
    },
    cases: {
      title: "Поздние, неполные, двойные и лишние платежи",
      note: "Что показывает API в каждом случае и какую строку добавляет страница.",
      api: "API показывает",
      line: "Строка на странице",
      none: "Нет",
      late: { title: "Оплачено после окончания фиксированной цены, суммы хватает" },
      short: { title: "Оплачено после окончания фиксированной цены, теперь не хватает", where: "Под карточкой «Оплачено частично», когда API отметит платёж как поздний. В DTO такой отметки пока нет, поэтому страница эту строку не показывает; её говорит ответ о фиксированной цене в вопросах:" },
      extra: { title: "Лишний или второй платёж", more: "2 платежа или больше", where: "В чеке платежей:" },
      expired: {
        title: "Оплата истёкшего пропуска",
        line: "Играет момент с воротами: продление после истечения считается продлением.",
      },
    },
    sample: { plan: "Insider KZ", practice: "Пробный" },
  },
};

const kk: Strings<typeof en> = {
  payments: {
    title: "Төлемдер",
    confirmed: "Расталды",
    seen: "Көрінді",
    simulated: "Симуляция",
    transparent: "Ашық мекенжайдан төленді: блокчейн жіберушіні және соманы көрсетеді.",
    credit: "Бағадан артық сома келесі кезеңге теңгемен кредит ретінде сақталады.",
  },
  notes: {
    lateRate: "Баға бекітілген уақыт өткен соң келген төлем сол күнгі бағаммен есептеледі.",
    // KK proofread (Dec 20).
    transparent: "Бұл рұқсатнамаға төлем ашық мекенжайдан келді, сондықтан жіберушісі мен сомасы блокчейнде көрінеді. Келесі жолы экрандалған баланстан төлеңіз.",
  },
  facts: {
    title: "Рұқсатнама туралы",
    plan: "Тариф",
    price: "Бағасы",
    grace: "Қосымша мерзім",
    number: "Рұқсатнама нөмірі",
    network: "Желі",
    priceFor: "{period} үшін {price}",
    priceOnce: "{price}, бір рет төленеді",
    graceDays: { one: "{n} күн", other: "{n} күн" },
    numberValue: "№{n}",
    testnet: "Zcash тестілік желісі",
    mainnet: "Zcash негізгі желісі",
  },
  renew: {
    title: "{plan} ұзарту",
    addsAfter: "Төленген уақыт қазіргі аяқталу күнінен ({date}) кейін қосылады.",
    startsOnConfirm: "Төленген уақыт төлем 1 растау алғанда басталады.",
    loading: "Баға алынуда",
    done: "Ұзартылды",
  },
  kit: {
    eyebrow: "Стиль нұсқаулығы · Ағын компоненттері",
    title: "Төлемдер, рұқсатнама деректері және ұзарту терезесі",
    lead: "Рұқсатнама карточкасының астында не тұрады: төлемдер түбіртегі, рұқсатнама деректері және оны ұзартатын терезе. Үлгі деректер және тоқтатылған сағат (19 жел., Алматы уақытымен 20:00). Мекенжай ойдан алынған, әмиян оны қабылдамайды, бұл бет API-ге сұраныс жібермейді.",
    back: "Барлық алдын ала көріністер",
    dark: "Қараңғы",
    light: "Ашық",
    motion: { full: "Анимация: толық", reduced: "Анимация: қысқартылған (?rm=1)" },
    payments: {
      title: "Төлемдер түбіртегі",
      note: "Ескілері алдымен, API жіберетін ретпен. Әр жолда: қашан, қанша, теңгемен шамамен қанша және желі оны растады ма. Транзакция ID жоқ: рұқсатнама беті оларды көрсетпейді.",
      renewed: "Ұзартылған рұқсатнама: расталған екі төлем, үшіншісі жолда",
      demo: "Демо режимі: симуляцияланған төлем",
    },
    facts: {
      title: "Рұқсатнама деректері",
      note: "Телефонда бір баған, 480 px-ден бастап екі баған. Тарифте қосымша мерзім болмаса, ол жол көрсетілмейді, сынақ тарифіндегідей.",
      monthly: "Айлық тариф, 2 күн қосымша мерзім",
      practice: "Қосымша мерзімсіз сынақ тарифі",
    },
    renew: {
      title: "Ұзарту терезесі",
      note: "Ашылғанда бір кезеңнің бағасы бірден сұралады; баға келгенше (мұнда 0,9 с кейін) соманың орнын дайындама ұстап тұрады. Терезе ішінде төлем бөлігі кез келген енде телефондағы ретін сақтайды, ал 768 px-ден бастап QR терезеде 180 px болып тұрады.",
      steps: "«Төлем табылды» төлем бөлігін төлем блогына жинайды. Ұзартылғанда терезе 1,2 с құсбелгі мен «Ұзартылды» сөзін көрсетеді, содан кейін жабылады, ал карточкадағы аяқталу күні айналып жаңарады.",
      open: "Карточкадағы «Ұзарту» батырмасын басыңыз: терезе ашылып, төлемді күтеді.",
      play: "Ұзартуды толық көрсету",
      playNote: "Терезені ашады; баға 0,9 с кейін келеді, төлем 3,5 с кейін көрінеді, ұзарту 6 с кейін түседі.",
      reset: "Басынан",
      state: "Терезе: {state}",
      states: {
        closed: "жабық",
        loading: "баға күтілуде",
        pay: "төлем күтілуде",
        seen: "төлем табылды",
        done: "ұзартылды",
      },
      quotes: "Баға сұраныстары: {n}",
    },
    cases: {
      title: "Кеш, толық емес, қайталанған және артық төлемдер",
      note: "Әр жағдайда API не көрсетеді және бет қандай жол қосады.",
      api: "API көрсетеді",
      line: "Беттегі жол",
      none: "Жоқ",
      late: { title: "Баға бекітілген уақыт өткен соң төленді, сома жетеді" },
      short: { title: "Баға бекітілген уақыт өткен соң төленді, енді жетпейді", where: "«Жартылай төленді» карточкасының астында, API төлемді кеш деп белгілегенде. DTO-да әзірге мұндай белгі жоқ, сондықтан бет бұл жолды көрсетпейді; оны бекітілген баға туралы сұрақтың жауабы айтады:" },
      extra: { title: "Артық немесе екінші төлем", more: "2 немесе одан көп төлем", where: "Төлемдер түбіртегінде:" },
      expired: {
        title: "Мерзімі өткен рұқсатнамаға төлем",
        line: "Қақпа сәті ойнайды: мерзімі өткен рұқсатнаманы ұзарту ұзарту болып саналады.",
      },
    },
    sample: { plan: "Insider KZ", practice: "Сынақ" },
  },
};

export const passInfo = defineDict({ en, ru, kk });

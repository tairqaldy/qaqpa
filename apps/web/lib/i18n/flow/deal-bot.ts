// Words of the deal page's bot step and demo controls (.loop/web/flow-spec.md §4.4a, §4.15, D11; job D3):
// components/deal/parts/bot-step.tsx, components/deal/parts/demo-actions.tsx and their kit page
// (/styleguide/flow/kit/deal-bot). EN, RU and KK are complete: `ru` and `kk` are typed as the full English shape,
// so a missing key is a type error and nothing on a Kazakh screen falls back to Russian.
//
// `bot.*` are the bot's own button labels, word for word from packages/core/src/texts.ts `btn.*` (accept, decline,
// delivered, received, problem). The step sentences quote them through {placeholders}, and DemoActions uses the same
// keys as its button labels, so the page and the bot never name a button two ways.
// KK cells the spec leaves open ("—", "(Amina)") are written here; a native proofread (Amina) is still welcome.
// Product names stay Latin in every language: Kepil, Telegram.

import { defineDict, type Strings } from "../core";

const en = {
  /** The bot's buttons (packages/core/src/texts.ts btn.accept, btn.decline, btn.delivered, btn.received, btn.problem). */
  bot: {
    accept: "Accept",
    decline: "Decline",
    delivered: "Delivered",
    received: "Received, all good",
    problem: "There's a problem",
  },
  /** §4.4a BotStep. {other} is the side this one waits for; {kind} the address this side sends; {amount} a node. */
  step: {
    label: "In the bot",
    waitOther: "Waiting for the {other} to open your invite in Telegram and accept.",
    accept: "Accept in the bot: press “{accept}” and send your {kind} address.",
    deliver: "When the work is done, press “{delivered}” in the bot.",
    verdict:
      "Check what you received, then answer in the bot: “{received}” releases {amount} to the seller; “{problem}” hands the decision to the operator.",
    /** Keyed by the side we wait for (the other side of the viewer). */
    other: { buyer: "buyer", seller: "seller" },
    /** Keyed by the viewer's side: a buyer gives a refund address, a seller a payout address. */
    kind: { buyer: "refund", seller: "payout" },
    open: "Open the bot",
    newTab: "(opens in a new tab)",
    live: "Actions happen in the bot, where your Telegram account proves it's you. With this link anyone can only look.",
    /** Instead of "Open the bot" on the demo server: its bot is simulated, so no link. {bot} is the live bot's handle. */
    demo: "Demo: the bot is simulated on this server, so the Demo controls on each side's page take its steps. On the live server this step happens in {bot}.",
    /** A demo side that answered 401: a Telegram account holds it, and the bot is simulated, so no link either. */
    demoLocked: "Demo: this side belongs to a Telegram account, so only that account can take its steps. With this link anyone can only look.",
  },
  /** §4.15 DemoActions (only when deal.demo). */
  demo: {
    title: "Demo controls",
    line: "This server runs in demo mode, so this page can act for its side. On a live server these steps happen in the bot.",
    address: { buyer: "Your refund address", seller: "Your payout address" },
    invalid: {
      testnet: "This doesn't look like a shielded testnet address.",
      mainnet: "This doesn't look like a shielded mainnet address.",
    },
    sent: "Sent",
    simulate: {
      payment: "Simulate payment",
      transfer: "Simulate ownership transfer",
      note: "Demo only: nothing real is sent or transferred.",
    },
    /** In place of the simulate button while the server's jobs take the step on (the page reads every 1.5 s). */
    waiting: {
      payment: "Payment simulated. It shows up here in a few seconds.",
      transfer: "Transfer simulated. The bot checks the new owner in a few seconds.",
    },
    error: {
      unauthorized: "This side belongs to a Telegram account. Use the bot.",
      deadline: "The deadline of this deal has passed.",
      already: "You've already accepted this deal.",
      limit: "Kepil is at its limit right now. Try again later.",
      address: "The server didn't accept this address: {message}",
      other: "This step isn't available any more. The page has been refreshed.",
      /** 409 "Already paid" on Simulate payment: the other page simulated it a moment ago; payment_seen follows. */
      paid: "The payment is already on its way. This page updates in a few seconds.",
    },
  },
  /** /styleguide/flow/kit/deal-bot */
  kit: {
    eyebrow: "Style guide · Flow kit",
    title: "The bot step and the demo controls",
    lead: "Kepil actions happen in the bot, where the person's Telegram account proves who they are. The deal page names the button to press and links to the bot. Only a server in demo mode shows controls on the page.",
    back: "Style guide",
    dark: "Dark",
    light: "Light",
    motion: { full: "Motion: full", reduced: "Motion: reduced (?rm=1)" },
    server: { label: "Server", live: "Live", demo: "Demo mode" },
    role: { buyer: "Buyer", seller: "Seller" },
    stepName: {
      waitOther: "Waiting for the other side",
      accept: "Accept",
      deliver: "Mark it delivered",
      verdict: "Answer after delivery",
    },
    steps: {
      title: "The bot step",
      note: "Four steps for two sides, as the deal's view model picks them. The block sits at the bottom of the state card, after a hairline. On a live server “Open the bot” opens Telegram in a new tab; it is secondary while this side only waits. On a demo server a line of text takes its place.",
      cell: "{step} · {role}",
      card: {
        waitOther: "Waiting for the other side",
        accept: "Review the deal",
        deliver: "Deliver by {date}",
        verdict: "The seller marked it delivered",
      },
      none: {
        deliver: "The buyer has no bot step here: only the seller marks a service delivered.",
        verdict: "The seller has no bot step here: only the buyer answers after delivery.",
      },
    },
    change: {
      title: "When the step changes",
      note: "A poll can move the deal to its next step while the page is open. The sentence crossfades in 180 ms; the label, the button and the line stay where they are.",
      next: "Next step",
    },
    demo: {
      title: "Demo controls",
      note: "Only on a server in demo mode. The labels are the bot's buttons word for word. The address is checked here before anything is sent. On this page the server's answer is simulated.",
      answer: "Server answer",
      answers: {
        ok: "Success",
        unauthorized: "401",
        deadline: "409 deadline",
        already: "409 accepted",
        limit: "409 limit",
        address: "400 address",
        other: "409 other",
        network: "No connection",
      },
      sets: {
        offeredBuyer: "Offered to the buyer",
        offeredSeller: "Offered to the seller",
        offeredMine: "Offered, the side that made it",
        inProgress: "Held by Kepil, seller",
        delivered: "Delivered, buyer",
        off: "Live server",
      },
      offNote: "Nothing renders here: on a live server the page only shows the deal.",
      reset: "Reset",
    },
    errors: {
      title: "Errors under the button",
      note: "Each server answer of the spec, under the button that caused it. The address check under the field runs before any request.",
      client: "Address check (before sending)",
      rows: {
        unauthorized: "401: the side has a Telegram account",
        deadline: "409: the deadline passed",
        already: "409: already accepted",
        limit: "409: Kepil is at its limit",
        address: "400: the server refused the address",
        other: "409: anything else",
        network: "No connection",
      },
      serverMessage: "Use a unified address (starts with utest1). Sapling-only addresses can't receive from Kepil.",
    },
  },
};

const ru: Strings<typeof en> = {
  bot: {
    accept: "Принять",
    decline: "Отклонить",
    delivered: "Передано",
    received: "Получил, всё хорошо",
    problem: "Есть проблема",
  },
  step: {
    label: "В боте",
    waitOther: "Ждём, пока {other} откроет ваше приглашение в Telegram и примет условия.",
    accept: "Примите в боте: нажмите «{accept}» и отправьте адрес для {kind}.",
    deliver: "Когда работа готова, нажмите «{delivered}» в боте.",
    verdict: "Проверьте, что получили, и ответьте в боте: «{received}» — Kepil выплатит продавцу {amount}; «{problem}» — решит оператор.",
    other: { buyer: "покупатель", seller: "продавец" },
    kind: { buyer: "возврата", seller: "выплаты" },
    open: "Открыть бота",
    newTab: "(откроется в новой вкладке)",
    live: "Действия — только в боте: там ваш Telegram подтверждает, что это вы. По этой ссылке можно только смотреть.",
    demo: "Демо: на этом сервере бот имитируется, поэтому его шаги делает демо-управление на странице каждой стороны. На рабочем сервере этот шаг делается в {bot}.",
    demoLocked: "Демо: эта сторона привязана к аккаунту Telegram, поэтому её шаги может делать только этот аккаунт. По этой ссылке можно только смотреть.",
  },
  demo: {
    title: "Демо-управление",
    line: "Сервер работает в демо-режиме, поэтому эта страница может действовать за свою сторону. На рабочем сервере эти шаги делаются в боте.",
    address: { buyer: "Ваш адрес для возврата", seller: "Ваш адрес для выплаты" },
    invalid: {
      testnet: "Это не похоже на экранированный адрес тестовой сети.",
      mainnet: "Это не похоже на экранированный адрес основной сети.",
    },
    sent: "Отправлено",
    simulate: {
      payment: "Имитировать оплату",
      transfer: "Имитировать передачу прав",
      note: "Только демо: ничего настоящего не отправляется и не передаётся.",
    },
    waiting: {
      payment: "Оплата имитирована. Она появится здесь через несколько секунд.",
      transfer: "Передача имитирована. Бот проверит нового владельца через несколько секунд.",
    },
    error: {
      unauthorized: "Эта сторона привязана к аккаунту Telegram. Действуйте в боте.",
      deadline: "Срок сделки прошёл.",
      already: "Вы уже приняли эту сделку.",
      limit: "Kepil сейчас на пределе. Попробуйте позже.",
      address: "Сервер не принял адрес: {message}",
      other: "Этот шаг больше недоступен. Страница обновлена.",
      paid: "Платёж уже в пути. Страница обновится через несколько секунд.",
    },
  },
  kit: {
    eyebrow: "Стайлгайд · Компоненты потока",
    title: "Шаг в боте и демо-управление",
    lead: "Действия Kepil делаются в боте: там аккаунт Telegram подтверждает, кто действует. Страница сделки называет нужную кнопку и ведёт в бота. Управление на самой странице есть только у сервера в демо-режиме.",
    back: "Стайлгайд",
    dark: "Тёмная",
    light: "Светлая",
    motion: { full: "Анимация: полная", reduced: "Анимация: уменьшена (?rm=1)" },
    server: { label: "Сервер", live: "Рабочий", demo: "Демо-режим" },
    role: { buyer: "Покупатель", seller: "Продавец" },
    stepName: {
      waitOther: "Ждём вторую сторону",
      accept: "Принять",
      deliver: "Отметить передачу",
      verdict: "Ответ после передачи",
    },
    steps: {
      title: "Шаг в боте",
      note: "Четыре шага для двух сторон, как их выбирает модель сделки. Блок стоит внизу карточки состояния, после тонкой линии. На рабочем сервере «Открыть бота» открывает Telegram в новой вкладке; пока эта сторона только ждёт, кнопка второстепенная. На демо-сервере на её месте — строка текста.",
      cell: "{step} · {role}",
      card: {
        waitOther: "Ждём вторую сторону",
        accept: "Проверьте условия",
        deliver: "Передайте до {date}",
        verdict: "Продавец отметил передачу",
      },
      none: {
        deliver: "У покупателя здесь нет шага в боте: передачу услуги отмечает только продавец.",
        verdict: "У продавца здесь нет шага в боте: после передачи отвечает только покупатель.",
      },
    },
    change: {
      title: "Когда шаг меняется",
      note: "Пока страница открыта, опрос может перевести сделку на следующий шаг. Фраза сменяется плавно за 180 мс; подпись, кнопка и строка остаются на месте.",
      next: "Следующий шаг",
    },
    demo: {
      title: "Демо-управление",
      note: "Только на сервере в демо-режиме. Подписи — кнопки бота слово в слово. Адрес проверяется здесь, до отправки. Ответ сервера на этой странице имитируется.",
      answer: "Ответ сервера",
      answers: {
        ok: "Успешно",
        unauthorized: "401",
        deadline: "409 срок",
        already: "409 принято",
        limit: "409 предел",
        address: "400 адрес",
        other: "409 другое",
        network: "Нет связи",
      },
      sets: {
        offeredBuyer: "Предложена покупателю",
        offeredSeller: "Предложена продавцу",
        offeredMine: "Предложена, сторона-создатель",
        inProgress: "Деньги у Kepil, продавец",
        delivered: "Передано, покупатель",
        off: "Рабочий сервер",
      },
      offNote: "Здесь ничего не показывается: на рабочем сервере страница только показывает сделку.",
      reset: "Сбросить",
    },
    errors: {
      title: "Ошибки под кнопкой",
      note: "Каждый ответ сервера из спецификации — под кнопкой, которая его вызвала. Проверка адреса под полем срабатывает до запроса.",
      client: "Проверка адреса (до отправки)",
      rows: {
        unauthorized: "401: у стороны есть аккаунт Telegram",
        deadline: "409: срок прошёл",
        already: "409: уже принято",
        limit: "409: Kepil на пределе",
        address: "400: сервер отклонил адрес",
        other: "409: всё остальное",
        network: "Нет связи",
      },
      serverMessage: "Используйте единый адрес (начинается с utest1). Адреса только Sapling не могут получать деньги от Kepil.",
    },
  },
};

const kk: Strings<typeof en> = {
  bot: {
    accept: "Қабылдау",
    decline: "Бас тарту",
    delivered: "Тапсырылды",
    received: "Алдым, бәрі дұрыс",
    problem: "Мәселе бар",
  },
  step: {
    label: "Ботта",
    waitOther: "{other} Telegram-дағы шақыруды ашып, шарттарды қабылдауын күтеміз.",
    accept: "Ботта қабылдаңыз: «{accept}» батырмасын басып, {kind} мекенжайын жіберіңіз.",
    deliver: "Жұмыс дайын болғанда, ботта «{delivered}» батырмасын басыңыз.",
    verdict: "Алғаныңызды тексеріп, ботта жауап беріңіз: «{received}» — Kepil сатушыға {amount} төлейді; «{problem}» — оператор шешеді.",
    other: { buyer: "Сатып алушы", seller: "Сатушы" },
    kind: { buyer: "қайтару", seller: "төлем" },
    open: "Ботты ашу",
    newTab: "(жаңа қойындыда ашылады)",
    live: "Әрекеттер тек ботта: онда Telegram аккаунтыңыз сіз екеніңізді растайды. Бұл сілтеме арқылы тек қарауға болады.",
    // KK: proofread
    demo: "Демо: бұл серверде бот симуляцияланады, сондықтан оның қадамдарын әр тараптың бетіндегі демо басқару жасайды. Жұмыс серверінде бұл қадам {bot} ботында жасалады.",
    // KK: proofread
    demoLocked: "Демо: бұл тарап Telegram аккаунтына байланған, сондықтан оның қадамдарын тек сол аккаунт жасай алады. Бұл сілтеме арқылы тек қарауға болады.",
  },
  demo: {
    title: "Демо басқару",
    line: "Сервер демо режимінде жұмыс істейді, сондықтан бұл бет өз тарапы үшін әрекет ете алады. Жұмыс серверінде бұл қадамдар ботта жасалады.",
    address: { buyer: "Қайтару мекенжайыңыз", seller: "Төлем мекенжайыңыз" },
    invalid: {
      testnet: "Бұл тестілік желінің экрандалған мекенжайына ұқсамайды.",
      mainnet: "Бұл негізгі желінің экрандалған мекенжайына ұқсамайды.",
    },
    sent: "Жіберілді",
    simulate: {
      payment: "Төлемді симуляциялау",
      // KK: proofread (shorter, so it fits a 320 px phone)
      transfer: "Иелікті беруді симуляциялау",
      note: "Тек демо: нақты ештеңе жіберілмейді және берілмейді.",
    },
    // KK: proofread
    waiting: {
      payment: "Төлем симуляцияланды. Ол бірнеше секундта осында көрінеді.",
      transfer: "Беру симуляцияланды. Бот жаңа иесін бірнеше секундта тексереді.",
    },
    error: {
      unauthorized: "Бұл тарап Telegram аккаунтына байланған. Ботты пайдаланыңыз.",
      deadline: "Бұл мәміленің мерзімі өтіп кетті.",
      already: "Сіз бұл мәмілені қабылдап қойғансыз.",
      limit: "Kepil қазір шегіне жетті. Кейінірек қайталап көріңіз.",
      address: "Сервер мекенжайды қабылдамады: {message}",
      other: "Бұл қадам енді қолжетімсіз. Бет жаңартылды.",
      paid: "Төлем жолда. Бет бірнеше секундтан кейін жаңарады.",
    },
  },
  kit: {
    eyebrow: "Стиль нұсқаулығы · Ағын компоненттері",
    title: "Бот қадамы және демо басқару",
    lead: "Kepil әрекеттері ботта жасалады: онда Telegram аккаунты кім әрекет етіп жатқанын растайды. Мәміле беті қай батырманы басу керегін айтып, ботқа апарады. Беттің өзіндегі басқару тек демо режиміндегі серверде болады.",
    back: "Стиль нұсқаулығы",
    dark: "Қараңғы",
    light: "Жарық",
    motion: { full: "Анимация: толық", reduced: "Анимация: азайтылған (?rm=1)" },
    server: { label: "Сервер", live: "Жұмыс", demo: "Демо режимі" },
    role: { buyer: "Сатып алушы", seller: "Сатушы" },
    stepName: {
      waitOther: "Екінші тарапты күту",
      accept: "Қабылдау",
      deliver: "Тапсырылды деп белгілеу",
      verdict: "Тапсырудан кейінгі жауап",
    },
    steps: {
      title: "Бот қадамы",
      // KK: proofread
      note: "Екі тарапқа арналған төрт қадам, мәміле моделі таңдағандай. Блок күй карточкасының төменгі жағында, жұқа сызықтан кейін тұрады. Жұмыс серверінде «Ботты ашу» Telegram-ды жаңа қойындыда ашады; бұл тарап тек күтіп тұрғанда батырма қосалқы болады. Демо серверде оның орнында бір жол тұрады.",
      cell: "{step} · {role}",
      card: {
        waitOther: "Екінші тарапты күтеміз",
        accept: "Шарттарды тексеріңіз",
        deliver: "Тапсыру мерзімі: {date}",
        verdict: "Сатушы тапсырылды деп белгіледі",
      },
      none: {
        deliver: "Мұнда сатып алушыға бот қадамы жоқ: қызметті тапсырылды деп тек сатушы белгілейді.",
        verdict: "Мұнда сатушыға бот қадамы жоқ: тапсырудан кейін тек сатып алушы жауап береді.",
      },
    },
    change: {
      title: "Қадам ауысқанда",
      note: "Бет ашық тұрғанда сұрау мәмілені келесі қадамға ауыстыруы мүмкін. Сөйлем 180 мс ішінде біркелкі ауысады; белгі, батырма және жол орнында қалады.",
      next: "Келесі қадам",
    },
    demo: {
      title: "Демо басқару",
      note: "Тек демо режиміндегі серверде. Жазулар боттың батырмаларымен сөзбе-сөз бірдей. Мекенжай жіберілмес бұрын осында тексеріледі. Бұл бетте сервердің жауабы симуляцияланады.",
      answer: "Сервер жауабы",
      answers: {
        ok: "Сәтті",
        unauthorized: "401",
        deadline: "409 мерзім",
        already: "409 қабылданған",
        limit: "409 шек",
        address: "400 мекенжай",
        other: "409 басқа",
        network: "Байланыс жоқ",
      },
      sets: {
        offeredBuyer: "Сатып алушыға ұсынылды",
        offeredSeller: "Сатушыға ұсынылды",
        offeredMine: "Ұсынылды, мәмілені бастаған тарап",
        inProgress: "Ақша Kepil-де, сатушы",
        delivered: "Тапсырылды, сатып алушы",
        off: "Жұмыс сервері",
      },
      offNote: "Мұнда ештеңе көрсетілмейді: жұмыс серверінде бет мәмілені тек көрсетеді.",
      reset: "Қалпына келтіру",
    },
    errors: {
      title: "Батырма астындағы қателер",
      note: "Спецификациядағы әр сервер жауабы оны тудырған батырманың астында. Өріс астындағы мекенжай тексерісі сұраудан бұрын жұмыс істейді.",
      client: "Мекенжай тексерісі (жіберуге дейін)",
      rows: {
        unauthorized: "401: тараптың Telegram аккаунты бар",
        deadline: "409: мерзім өтті",
        already: "409: бұрын қабылданған",
        limit: "409: Kepil шегінде",
        address: "400: сервер мекенжайды қабылдамады",
        other: "409: басқасының бәрі",
        network: "Байланыс жоқ",
      },
      serverMessage: "Бірыңғай мекенжайды пайдаланыңыз (utest1-ден басталады). Тек Sapling мекенжайлары Kepil-ден ақша ала алмайды.",
    },
  },
};

export const dealBot = defineDict({ en, ru, kk });

/** The raw tables, for a completeness test (every key in every language). */
export const DEAL_BOT_TABLES = { en, ru, kk } as const;

// Words of the Kepil deal's pay and wait cards (job D4, .loop/web/flow-spec.md §4.5, D15): the buyer's pay card,
// partly paid card and "on its way" card, the seen line under them, the seller's waiting and payment-seen cards,
// and the kit page /styleguide/flow/kit/deal-pay. EN, RU and KK are complete, including the cells the spec leaves
// as "—" or "(Amina)": `ru` and `kk` are typed as the full English shape, so a missing key is a type error and
// nothing on a Kazakh screen falls back to RU. The pay body's shared words (the button note, "or copy", the QR
// button, "Open in wallet", "Paid {paid} of {total}") are PayPanel's, in lib/i18n/flow/pass-pay.ts.
// Facts checked in packages/core/src/deals.ts:
// - deposits are matched by address, never by memo ("No memo needed"); the bot's own button is "Pay right here"
//   (texts.ts btn.pay_in_chat: «Оплатить прямо здесь», «Осы жерде төлеу");
// - Kepil counts a deposit at 1 confirmation for a service and at 3 for channel and username sales (D15);
// - a deal whose pay window ends with money short is refunded, minus ESCROW_NETWORK_FEE_ZAT (dealDeadlines,
//   startRefund), so the partial note says "minus the network fee".
// Headings that name a state use the status vocabulary (D1): the seller's "Payment seen" is «Платёж виден» /
// «Төлем табылды», like the chip above it. ZEC amounts keep a dot decimal in every language (D6) and arrive as
// variables, as does the unit (TAZ on testnet, ZEC on mainnet). "Held by Kepil" is the chip's own words.

import { defineDict, type Strings } from "../core";

const en = {
  /** §4.5 buyer `pay`: a PayPanel. {time} is "19 Dec, 20:50", {relative} a RelativeClock ("in 50 min"). */
  pay: {
    title: "Pay into Kepil",
    label: "Pay into Kepil",
    button: "Pay {amount} {unit}",
    addressNote: "Made only for this deal. No memo needed.",
    payBy: "Pay by {time} ({relative})",
    inBot: "Or press “Pay right here” in the bot.",
  },
  /** §4.5 buyer `partial` (W9): the pay link already asks for the rest. */
  partial: {
    title: "Pay the rest into Kepil",
    label: "Still to pay",
    button: "Pay the rest · {amount} {unit}",
    note: "Pay the rest by {time} ({relative}). If the time runs out, Kepil refunds what arrived, minus the network fee.",
  },
  /** §4.5 buyer `seen`, after the fold. {t} is a RelativeClock ("40 s ago"). */
  seen: {
    title: "Your payment is on its way",
    service: "Kepil holds it from 1 confirmation, usually within 2 minutes.",
    transfer: "Kepil holds it from 3 confirmations, a few minutes.",
    when: "seen {t}",
    /** The seen line (the WatchLine slot): no count, because the DTO carries none before Held (X2). */
    line: "Seen on the network · Kepil holds it at {n} {word}",
    word: { one: "confirmation", few: "confirmations", many: "confirmations", other: "confirmations" },
  },
  /** §4.5 seller `waitBuyer`: no pay controls. */
  wait: {
    title: "Waiting for the buyer to pay",
    body: "{price} {unit} by {time}. You'll be told here and in the bot when Kepil holds it.",
    bodyNoTime: "{price} {unit}. You'll be told here and in the bot when Kepil holds it.",
    partial: "Kepil has {funded} of {price} {unit} so far.",
  },
  /** §4.5 seller `seenSeller`. The fact, then what to do (or not do) until the chip says Held by Kepil. */
  seenSeller: {
    title: "Payment seen",
    channel: "A channel sale counts as paid at 3 confirmations, a few minutes.",
    username: "A username sale counts as paid at 3 confirmations, a few minutes.",
    service: "Kepil holds it from 1 confirmation, usually within 2 minutes.",
    holdOff: "Hand nothing over until this page says Held by Kepil.",
    start: "Start the work when this page says Held by Kepil.",
  },
  /** /styleguide/flow/kit/deal-pay */
  kit: {
    eyebrow: "Style guide · Flow kit",
    title: "Deal pay cards and the seller's wait",
    lead: "The Kepil deal page while it waits for money: what the buyer pays, what they see once the payment is on its way or partly there, and what the seller sees meanwhile. Sample data and a frozen clock (19 Dec, 20:00 in Almaty). The addresses are made up, so a wallet will refuse them, and nothing on this page calls the API.",
    back: "All flow previews",
    dark: "Dark",
    light: "Light",
    motion: { full: "Motion: full", reduced: "Motion: reduced (?rm=1)" },
    pay: {
      title: "The buyer pays into Kepil",
      note: "The pass page's pay panel with the deal's words. On a phone the pay button comes first under the amount, then the full address and the QR button; from 768 px the QR sits left. The tenge line is for information only, and the pay-by time turns to attention under 10 minutes.",
      channel: "Buyer · channel sale · 50 minutes left",
      soon: "Buyer · service · 8 minutes left",
    },
    partial: {
      title: "Partly paid",
      note: "The amount is what the pay link still asks for, so the bar counts money the network has seen, not only confirmed money. One button pays the rest.",
      case: "Buyer · channel sale · half arrived",
    },
    seen: {
      title: "The buyer's payment is on its way",
      note: "After the fold. A service is held at 1 confirmation, a channel sale at 3. The page has no confirmation count before Kepil holds the money, so there is no ring here, only the line under the card.",
      service: "Buyer · service",
      channel: "Buyer · channel sale",
    },
    wait: {
      title: "The seller waits for the buyer",
      note: "No address, no QR, no pay button: the seller has nothing to pay. If part of the money is held, the card says how much.",
      none: "Seller · channel sale · nothing paid yet",
      partial: "Seller · channel sale · part held",
    },
    seenSeller: {
      title: "The seller sees the payment",
      note: "A channel sale is paid only at 3 confirmations, so the seller is told to hand nothing over yet. A service seller starts the work once Kepil holds the money.",
      channel: "Seller · channel sale",
      service: "Seller · service",
    },
    fold: {
      title: "The fold",
      note: "When the payment shows up, the pay card closes and its amount moves into the new card (320 ms). Reduced motion: the pay card goes and the new card fades in.",
      play: "Payment arrives",
      reset: "Back to paying",
      case: "Buyer · channel sale",
    },
  },
};

const ru: Strings<typeof en> = {
  pay: {
    title: "Оплата в Kepil",
    label: "Внесите в Kepil",
    button: "Оплатить {amount} {unit}",
    addressNote: "Создан только для этой сделки. Мемо не нужно.",
    payBy: "Оплатите до {time} ({relative})",
    inBot: "Или нажмите «Оплатить прямо здесь» в боте.",
  },
  partial: {
    title: "Доплата в Kepil",
    label: "Осталось оплатить",
    button: "Доплатить · {amount} {unit}",
    note: "Доплатите до {time} ({relative}). Если время выйдет, Kepil вернёт поступившее за вычетом сетевой комиссии.",
  },
  seen: {
    title: "Платёж в пути",
    service: "Kepil примет его на хранение после 1 подтверждения, обычно в течение 2 минут.",
    transfer: "Kepil примет его на хранение после 3 подтверждений, это несколько минут.",
    when: "замечен {t}",
    line: "Платёж в сети · Kepil примет его после {n} {word}",
    word: { one: "подтверждения", few: "подтверждений", many: "подтверждений", other: "подтверждения" },
  },
  wait: {
    title: "Ждём оплату от покупателя",
    body: "{price} {unit} до {time}. Мы сообщим здесь и в боте, когда деньги будут у Kepil.",
    bodyNoTime: "{price} {unit}. Мы сообщим здесь и в боте, когда деньги будут у Kepil.",
    partial: "У Kepil пока {funded} из {price} {unit}.",
  },
  seenSeller: {
    title: "Платёж виден",
    channel: "Продажа канала считается оплаченной после 3 подтверждений, это несколько минут.",
    username: "Продажа юзернейма считается оплаченной после 3 подтверждений, это несколько минут.",
    service: "Kepil примет его на хранение после 1 подтверждения, обычно в течение 2 минут.",
    holdOff: "Ничего не передавайте, пока здесь не появится «Деньги у Kepil».",
    start: "Начинайте работу, когда здесь появится «Деньги у Kepil».",
  },
  kit: {
    eyebrow: "Стайлгайд · компоненты сценариев",
    title: "Оплата сделки и ожидание продавца",
    lead: "Страница сделки Kepil, пока она ждёт деньги: что платит покупатель, что он видит, когда платёж в пути или пришёл не полностью, и что всё это время видит продавец. Данные-примеры и остановленные часы (19 дек., 20:00 по Алматы). Адреса выдуманы, кошелёк их не примет, к API запросов нет.",
    back: "Все превью",
    dark: "Тёмная",
    light: "Светлая",
    motion: { full: "Анимация: полная", reduced: "Анимация: сокращённая (?rm=1)" },
    pay: {
      title: "Покупатель вносит деньги в Kepil",
      note: "Панель оплаты со страницы пропуска, со словами сделки. На телефоне сразу под суммой кнопка оплаты, затем полный адрес и кнопка QR; с 768 px QR стоит слева. Строка в тенге только для сведения, а срок оплаты меньше чем за 10 минут выделяется.",
      channel: "Покупатель · продажа канала · осталось 50 минут",
      soon: "Покупатель · услуга · осталось 8 минут",
    },
    partial: {
      title: "Оплачено частично",
      note: "Сумма — то, что ещё просит ссылка на оплату, поэтому полоса учитывает деньги, которые сеть уже видит, а не только подтверждённые. Одна кнопка оплачивает остаток.",
      case: "Покупатель · продажа канала · пришла половина",
    },
    seen: {
      title: "Платёж покупателя в пути",
      note: "После сворачивания. Услугу Kepil принимает после 1 подтверждения, продажу канала — после 3. До того как деньги у Kepil, у страницы нет счётчика подтверждений, поэтому кольца нет, только строка под карточкой.",
      service: "Покупатель · услуга",
      channel: "Покупатель · продажа канала",
    },
    wait: {
      title: "Продавец ждёт покупателя",
      note: "Ни адреса, ни QR, ни кнопки оплаты: продавцу платить нечего. Если часть денег уже у Kepil, карточка говорит сколько.",
      none: "Продавец · продажа канала · ещё ничего не оплачено",
      partial: "Продавец · продажа канала · часть у Kepil",
    },
    seenSeller: {
      title: "Продавец видит платёж",
      note: "Продажа канала оплачена только после 3 подтверждений, поэтому продавцу говорят пока ничего не передавать. Продавец услуги начинает работу, когда деньги у Kepil.",
      channel: "Продавец · продажа канала",
      service: "Продавец · услуга",
    },
    fold: {
      title: "Сворачивание",
      note: "Когда платёж появляется, карточка оплаты закрывается, а её сумма переезжает в новую карточку (320 мс). При сокращённой анимации карточка оплаты исчезает, а новая плавно появляется.",
      play: "Платёж пришёл",
      reset: "Снова к оплате",
      case: "Покупатель · продажа канала",
    },
  },
};

const kk: Strings<typeof en> = {
  pay: {
    title: "Kepil-ге төлеу",
    label: "Kepil-ге салыңыз",
    button: "{amount} {unit} төлеу",
    addressNote: "Тек осы мәміле үшін жасалған. Мемо қажет емес.",
    payBy: "Төлеу мерзімі: {time} ({relative})",
    inBot: "Немесе ботта «Осы жерде төлеу» батырмасын басыңыз.",
  },
  partial: {
    title: "Kepil-ге қалғанын төлеу",
    label: "Төлеу керек",
    button: "Қалғанын төлеу · {amount} {unit}",
    note: "Қалғанын төлеңіз, мерзімі: {time} ({relative}). Уақыт өтіп кетсе, Kepil келген соманы желі комиссиясын шегеріп қайтарады.",
  },
  seen: {
    title: "Төлеміңіз жолда",
    service: "Kepil оны 1 растаудан кейін сақтауға алады, әдетте 2 минут ішінде.",
    transfer: "Kepil оны 3 растаудан кейін сақтауға алады, бұл бірнеше минут.",
    when: "{t} көрінді",
    line: "Желіде көрінді · Kepil оны {n} {word} кейін сақтауға алады",
    word: { one: "растаудан", few: "растаудан", many: "растаудан", other: "растаудан" },
  },
  wait: {
    title: "Сатып алушының төлемін күтеміз",
    body: "Мерзімге ({time}) дейін {price} {unit}. Ақша Kepil-ге түскенде осы жерде және ботта хабарлаймыз.",
    bodyNoTime: "{price} {unit}. Ақша Kepil-ге түскенде осы жерде және ботта хабарлаймыз.",
    partial: "Әзірге Kepil-де {price} {unit} ішінен {funded} бар.",
  },
  seenSeller: {
    title: "Төлем табылды",
    channel: "Арна сатылымы 3 растаудан кейін төленген болып саналады, бұл бірнеше минут.",
    username: "Юзернейм сатылымы 3 растаудан кейін төленген болып саналады, бұл бірнеше минут.",
    service: "Kepil оны 1 растаудан кейін сақтауға алады, әдетте 2 минут ішінде.",
    holdOff: "Бұл бетте «Ақша Kepil-де» деп жазылмайынша, ештеңе бермеңіз.",
    start: "Бұл бетте «Ақша Kepil-де» деп жазылғанда, жұмысты бастаңыз.",
  },
  kit: {
    eyebrow: "Стиль нұсқаулығы · сценарий құрамдастары",
    title: "Мәміле төлемі және сатушының күтуі",
    lead: "Ақшаны күтіп тұрған Kepil мәмілесінің беті: сатып алушы не төлейді, төлем жолда немесе толық келмегенде не көреді, ал сатушы осы уақытта не көреді. Үлгі деректер және тоқтатылған сағат (19 жел., 20:00, Алматы уақыты). Мекенжайлар ойдан алынған, әмиян оларды қабылдамайды, API-ге сұраныс жоқ.",
    back: "Барлық алдын ала көріністер",
    dark: "Қараңғы",
    light: "Ашық",
    motion: { full: "Қозғалыс: толық", reduced: "Қозғалыс: азайтылған (?rm=1)" },
    pay: {
      title: "Сатып алушы Kepil-ге төлейді",
      note: "Рұқсатнама бетіндегі төлем панелі, мәміленің сөздерімен. Телефонда сомадан кейін бірден төлем батырмасы, содан кейін толық мекенжай және QR батырмасы; 768 px-ден бастап QR сол жақта тұрады. Теңгедегі жол тек ақпарат үшін, ал төлем мерзіміне 10 минуттан аз қалғанда ол ерекшеленеді.",
      channel: "Сатып алушы · арна сату · 50 минут қалды",
      soon: "Сатып алушы · қызмет · 8 минут қалды",
    },
    partial: {
      title: "Жартылай төленді",
      note: "Сома — төлем сілтемесі әлі сұрап тұрған ақша, сондықтан жолақ тек расталған ақшаны емес, желі көрген ақшаны да санайды. Бір батырма қалғанын төлейді.",
      case: "Сатып алушы · арна сату · жартысы келді",
    },
    seen: {
      title: "Сатып алушының төлемі жолда",
      note: "Жиналғаннан кейін. Қызметті Kepil 1 растаудан кейін, арна сатуды 3 растаудан кейін сақтауға алады. Ақша Kepil-ге түскенге дейін бетте растау саны жоқ, сондықтан сақина жоқ, тек карточканың астындағы жол бар.",
      service: "Сатып алушы · қызмет",
      channel: "Сатып алушы · арна сату",
    },
    wait: {
      title: "Сатушы сатып алушыны күтеді",
      note: "Мекенжай да, QR да, төлем батырмасы де жоқ: сатушы ештеңе төлемейді. Ақшаның бір бөлігі Kepil-де болса, карточка қанша екенін айтады.",
      none: "Сатушы · арна сату · әлі ештеңе төленбеді",
      partial: "Сатушы · арна сату · бір бөлігі Kepil-де",
    },
    seenSeller: {
      title: "Сатушы төлемді көреді",
      note: "Арна сату тек 3 растаудан кейін төленген болып саналады, сондықтан сатушыға әзірге ештеңе бермеу айтылады. Қызмет сатушысы ақша Kepil-ге түскенде жұмысты бастайды.",
      channel: "Сатушы · арна сату",
      service: "Сатушы · қызмет",
    },
    fold: {
      title: "Жиналу",
      note: "Төлем пайда болғанда төлем карточкасы жабылып, оның сомасы жаңа карточкаға көшеді (320 мс). Азайтылған қозғалыста төлем карточкасы жоғалып, жаңасы біртіндеп пайда болады.",
      play: "Төлем келді",
      reset: "Төлемге қайту",
      case: "Сатып алушы · арна сату",
    },
  },
};

export const dealPay = defineDict({ en, ru, kk });

/** The three tables as written, for tests that compare keys across languages. */
export const DEAL_PAY_TABLES = { en, ru, kk } as const;

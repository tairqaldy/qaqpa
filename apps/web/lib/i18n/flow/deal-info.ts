// Words of the deal page's head and lower half (job D2, .loop/web/flow-spec.md §4.3, §4.12, §4.13): the head
// label ("Kepil #7 · You are the buyer"), the terms card, the amounts, "my address", the custodial note, and the
// kit page /styleguide/flow/kit/deal-info. EN, RU and KK are complete, including the cells the spec leaves as "—"
// or "(Amina)": `ru` and `kk` are typed as the full English shape, so a missing key is a type error and nothing
// on a Kazakh screen falls back to RU. The status chip reads lib/i18n/flow/states.ts; the WhoSees tray reads
// lib/i18n/flow/trays.ts.
// Facts checked in packages/core: the fee is 1% rounded up, at least ESCROW_MIN_FEE_ZAT = 10 000 zatoshi
// (0.0001, money.ts dealFeeZat, config.ts); myAddress is the seller's payout address or the buyer's refund
// address (deals.ts buildDTO), and a release that finds money above the price sends the surplus back to the
// buyer's refund address, so "any refund" is the honest word. Kepil is custodial: the operator's escrow wallet
// holds the money while the deal runs.
// ZEC amounts keep a dot decimal in every language (D6) and arrive as variables, as does the unit (TAZ / ZEC).

import { defineDict, type Strings } from "../core";

const en = {
  /** §4.3 head: label row "Kepil #{id}" + " · " + the viewer's side. */
  head: {
    label: "Kepil #{id}",
    role: { buyer: "You are the buyer", seller: "You are the seller" },
    channel: "Channel {name}",
  },
  /** §4.12 terms card. */
  terms: {
    title: "Terms",
    what: "What",
    kind: "Kind",
    asset: "Asset",
    deliverBy: "Deliver by",
    acceptance: "How it's accepted",
    kinds: { service: "Service", tg_channel: "Channel sale", tg_username: "Username sale" },
    accept: {
      bot_owner_check: "The bot checks the new owner",
      buyer_confirms: "The buyer confirms, or 48 h pass",
      bot_username_check: "The bot checks the username",
    },
    /** Channel members (DealAssetDTO.members). {n} is grouped with thin spaces. */
    members: { one: "{n} member", few: "{n} members", many: "{n} members", other: "{n} members" },
  },
  /** §4.12 amounts. {floor} = "0.0001", {unit} = TAZ / ZEC. */
  amounts: {
    title: "Amounts",
    price: "Price",
    fee: "Kepil fee",
    feeNote: "1%, minimum {floor} {unit}",
    sellerGets: "Seller gets",
  },
  /** §4.12 my address: hidden while myAddress is null. */
  address: {
    seller: "Your payout address",
    buyer: "Your refund address",
    sellerNote: "Kepil sends your payout to this address.",
    buyerNote: "Kepil sends any refund to this address.",
  },
  /** §4.3 custodial note, always shown. The second sentence only on testnet. */
  custodial: {
    body: "Kepil is custodial: during the deal the Qaqpa operator holds the money in its own wallet.",
    testnet: "Testnet only.",
  },
  /** /styleguide/flow/kit/deal-info */
  kit: {
    eyebrow: "Style guide · Flow kit",
    title: "Deal head, terms and my address",
    lead: "The top and the bottom of the Kepil deal page: who you are in the deal, what it is about, its terms and amounts, the address Kepil pays to, who sees what, and the custodial note. Sample data and a frozen clock (19 Dec, 20:00 in Almaty). The addresses are made up, so a wallet will refuse them, and nothing on this page calls the API.",
    back: "All flow previews",
    dark: "Dark",
    light: "Light",
    motion: { full: "Motion: full", reduced: "Motion: reduced (?rm=1)" },
    head: {
      title: "Deal head",
      note: "Kepil and the deal number, the side you are, then the deal's subject as the page title: two lines at most, with the full text in the title attribute and in the terms below. Then the status chip, which changes with the chip motion.",
      channel: "Buyer · channel sale · waiting for payment",
      service: "Seller · service · held by Kepil",
      long: "Buyer · service · problem reported · a long subject, cut at two lines",
    },
    channel: {
      title: "Channel sale, the buyer's page",
      note: "The terms card names the kind, the channel with its title and members, the hand-over deadline and how the deal is accepted. Amounts use the network's unit; the tenge line is for information only. The refund address is shown in full. The pill opens who sees this deal.",
    },
    service: {
      title: "Service, the seller's page",
      note: "A service has no asset row, and the buyer accepts it (or 48 hours pass after delivery). At this price the 1% fee is below the floor, so Kepil takes the minimum.",
    },
    username: {
      title: "Username sale, before this side accepted",
      note: "Until this side sends its address in the bot, the page has no address to show, so the block is left out.",
    },
    sample: {
      channelWhat: "Channel @demo_channel with its username; ownership moves to the buyer",
      channelTitle: "Demo Channel",
      serviceWhat: "Logo for a coffee shop: three drafts and the final files",
      longWhat: "Landing page for a Kazakh language course: design, build, copy in three languages, two rounds of changes, then the code and the domain handed over",
      usernameWhat: "The username @qaqpa_demo moves to the buyer's account",
    },
  },
};

const ru: Strings<typeof en> = {
  head: {
    label: "Kepil №{id}",
    role: { buyer: "Вы покупатель", seller: "Вы продавец" },
    channel: "Канал {name}",
  },
  terms: {
    title: "Условия",
    what: "Предмет",
    kind: "Тип",
    asset: "Актив",
    deliverBy: "Срок передачи",
    acceptance: "Как принимается",
    kinds: { service: "Услуга", tg_channel: "Продажа канала", tg_username: "Продажа юзернейма" },
    accept: {
      bot_owner_check: "Бот проверяет нового владельца",
      buyer_confirms: "Покупатель подтверждает, или проходит 48 ч",
      bot_username_check: "Бот проверяет юзернейм",
    },
    members: { one: "{n} подписчик", few: "{n} подписчика", many: "{n} подписчиков", other: "{n} подписчика" },
  },
  amounts: {
    title: "Суммы",
    price: "Цена",
    fee: "Комиссия Kepil",
    feeNote: "1%, минимум {floor} {unit}",
    sellerGets: "Продавец получит",
  },
  address: {
    seller: "Ваш адрес для выплаты",
    buyer: "Ваш адрес для возврата",
    sellerNote: "Kepil отправит выплату на этот адрес.",
    buyerNote: "Любой возврат Kepil отправит на этот адрес.",
  },
  custodial: {
    body: "Kepil — кастодиальный сервис: во время сделки деньги хранятся в кошельке оператора Qaqpa.",
    testnet: "Только тестовая сеть.",
  },
  kit: {
    eyebrow: "Стайлгайд · Компоненты потока",
    title: "Шапка сделки, условия и мой адрес",
    lead: "Верх и низ страницы сделки Kepil: кто вы в сделке, о чём она, её условия и суммы, адрес, на который платит Kepil, кто что видит и строка о кастодиальном хранении. Данные-примеры и остановленные часы (19 дек., 20:00 по Алматы). Адреса выдуманы, кошелёк их не примет, и эта страница не обращается к API.",
    back: "Все превью",
    dark: "Тёмная",
    light: "Светлая",
    motion: { full: "Анимация: полная", reduced: "Анимация: сокращённая (?rm=1)" },
    head: {
      title: "Шапка сделки",
      note: "Kepil и номер сделки, ваша сторона, затем предмет сделки как заголовок страницы: не больше двух строк, полный текст — в атрибуте title и в условиях ниже. Затем статус, который меняется с анимацией статуса.",
      channel: "Покупатель · продажа канала · ждём оплату",
      service: "Продавец · услуга · деньги у Kepil",
      long: "Покупатель · услуга · есть проблема · длинный предмет, обрезан на двух строках",
    },
    channel: {
      title: "Продажа канала, страница покупателя",
      note: "Карточка условий называет тип, канал с названием и подписчиками, срок передачи и как принимается сделка. Суммы — в единице сети; строка в тенге только для информации. Адрес для возврата показан полностью. Кнопка-пилюля открывает, кто видит эту сделку.",
    },
    service: {
      title: "Услуга, страница продавца",
      note: "У услуги нет строки актива, а принимает её покупатель (или через 48 часов после передачи). При такой цене 1% меньше минимума, поэтому Kepil берёт минимальную комиссию.",
    },
    username: {
      title: "Продажа юзернейма, пока эта сторона не приняла",
      note: "Пока эта сторона не отправила адрес в боте, странице нечего показать, и блока адреса нет.",
    },
    sample: {
      channelWhat: "Канал @demo_channel вместе с юзернеймом; права владельца переходят покупателю",
      channelTitle: "Демо-канал",
      serviceWhat: "Логотип для кофейни: три эскиза и итоговые файлы",
      longWhat: "Лендинг для курса казахского языка: дизайн, вёрстка, тексты на трёх языках, два круга правок, затем передача кода и домена",
      usernameWhat: "Юзернейм @qaqpa_demo переходит на аккаунт покупателя",
    },
  },
};

const kk: Strings<typeof en> = {
  head: {
    label: "Kepil №{id}",
    role: { buyer: "Сіз сатып алушысыз", seller: "Сіз сатушысыз" },
    channel: "{name} арнасы",
  },
  terms: {
    title: "Шарттар",
    what: "Мәміле заты",
    kind: "Түрі",
    asset: "Актив",
    deliverBy: "Тапсыру мерзімі",
    acceptance: "Қалай қабылданады",
    kinds: { service: "Қызмет", tg_channel: "Арна сату", tg_username: "Юзернейм сату" },
    accept: {
      bot_owner_check: "Бот жаңа иесін тексереді",
      buyer_confirms: "Сатып алушы растайды немесе 48 сағ өтеді",
      bot_username_check: "Бот юзернеймді тексереді",
    },
    members: { one: "{n} жазылушы", few: "{n} жазылушы", many: "{n} жазылушы", other: "{n} жазылушы" },
  },
  amounts: {
    title: "Сомалар",
    price: "Бағасы",
    fee: "Kepil комиссиясы",
    feeNote: "1%, кемінде {floor} {unit}",
    sellerGets: "Сатушы алады",
  },
  address: {
    seller: "Сіздің төлем мекенжайыңыз",
    buyer: "Сіздің қайтару мекенжайыңыз",
    sellerNote: "Kepil төлемді осы мекенжайға жібереді.",
    buyerNote: "Kepil кез келген қайтарымды осы мекенжайға жібереді.",
  },
  custodial: {
    body: "Kepil — кастодиалды қызмет: мәміле кезінде ақша Qaqpa операторының әмиянында тұрады.",
    testnet: "Тек тестілік желі.",
  },
  kit: {
    eyebrow: "Стиль нұсқаулығы · Ағын компоненттері",
    title: "Мәміле тақырыбы, шарттары және менің мекенжайым",
    lead: "Kepil мәміле бетінің жоғарғы және төменгі бөлігі: мәміледе кім екеніңіз, ол не туралы, шарттары мен сомалары, Kepil төлейтін мекенжай, кім не көреді және кастодиалды сақтау туралы жол. Үлгі деректер және тоқтатылған сағат (19 жел., Алматы уақытымен 20:00). Мекенжайлар ойдан алынған, әмиян оларды қабылдамайды, бұл бет API-ге сұраныс жібермейді.",
    back: "Барлық алдын ала көріністер",
    dark: "Қараңғы",
    light: "Ашық",
    motion: { full: "Анимация: толық", reduced: "Анимация: қысқартылған (?rm=1)" },
    head: {
      title: "Мәміле тақырыбы",
      note: "Kepil және мәміле нөмірі, сіздің тарапыңыз, содан кейін мәміле заты беттің тақырыбы ретінде: ең көбі екі жол, толық мәтін title атрибутында және төмендегі шарттарда. Одан кейін күй белгісі, ол күй анимациясымен ауысады.",
      channel: "Сатып алушы · арна сату · төлем күтілуде",
      service: "Сатушы · қызмет · ақша Kepil-де",
      long: "Сатып алушы · қызмет · мәселе бар · ұзын мәміле заты, екі жолда қысқартылған",
    },
    channel: {
      title: "Арна сату, сатып алушының беті",
      note: "Шарттар карточкасы түрін, арнаның атауы мен жазылушыларын, тапсыру мерзімін және мәміле қалай қабылданатынын көрсетеді. Сомалар желінің бірлігімен; теңгедегі жол тек ақпарат үшін. Қайтару мекенжайы толық көрсетілген. Батырма мәмілені кім көретінін ашады.",
    },
    service: {
      title: "Қызмет, сатушының беті",
      note: "Қызметте актив жолы жоқ, оны сатып алушы қабылдайды (немесе тапсырғаннан кейін 48 сағат өтеді). Мұндай бағада 1% ең аз комиссиядан төмен, сондықтан Kepil ең аз комиссияны алады.",
    },
    username: {
      title: "Юзернейм сату, бұл тарап әлі қабылдамаған",
      note: "Бұл тарап ботта мекенжайын жібергенше бетте көрсететін мекенжай жоқ, сондықтан мекенжай блогы көрсетілмейді.",
    },
    sample: {
      channelWhat: "@demo_channel арнасы юзернеймімен бірге; иелік құқығы сатып алушыға өтеді",
      channelTitle: "Демо арна",
      serviceWhat: "Кофеханаға логотип: үш нобай және соңғы файлдар",
      longWhat: "Қазақ тілі курсына лендинг: дизайн, беттеу, үш тілдегі мәтін, екі рет түзету, содан кейін код пен доменді тапсыру",
      usernameWhat: "@qaqpa_demo юзернеймі сатып алушының аккаунтына өтеді",
    },
  },
};

export const dealInfo = defineDict({ en, ru, kk });

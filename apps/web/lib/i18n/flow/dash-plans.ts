// Words of the dashboard's Plans tab and its new-plan tray (flow spec §6.4, §7.2 plans empty state; job B6):
// components/dashboard/plans-page.tsx and components/dashboard/plan-tray.tsx. The tab's title is common's
// `dashboard.nav.plans`, the same word as the tab.
// EN, RU and KK are complete: `ru` and `kk` are typed as the full English shape, so a missing key is a type error
// and nothing on a Kazakh screen falls back to Russian. KK "pass" is «рұқсатнама» (D13).
// The field errors are the server's rules in the reader's words (apps/server/src/http/app.ts zod checks, then
// packages/core/src/passes.ts createPlan, which is stricter: a link name of 2–40 characters, at most 36 periods).
// {unit} is TAZ on testnet and ZEC on mainnet (useCoinUnit).

import { defineDict, type Strings } from "../core";

const en = {
  sub: "What subscribers can buy, and the links to share.",
  newPlan: "New plan",
  list: {
    label: "Your plans",
    /** {price}: "2 000 ₸"; {period}: "30 days". */
    perPeriod: "{price} / {period}",
    once: "{price} once",
    /** {days}: "2 days". */
    grace: "+{days} grace",
    days: { one: "{n} day", few: "{n} days", many: "{n} days", other: "{n} days" },
    /** Demo plans shorter than a day. */
    hours: "{n} h",
    minutes: "{n} min",
    practice: "For the guide",
    telegram: "Telegram link",
    web: "Web link",
    copied: "Copied",
    /** The buttons' names for screen readers: the visible words, then the plan. */
    name: "{link} · {plan}",
    /** Read after each copy button's name. */
    copies: "Copies the link",
    saidTelegram: "Telegram link copied",
    saidWeb: "Web link copied",
    /** The disabled Telegram link's tooltip: joinUrl is null until the bot can invite to the channel. */
    noTelegram: "The bot isn't an admin of the channel yet",
    /** The same tooltip on a plan made in the sample, where no bot runs. */
    noTelegramSample: "The sample has no bot, so a plan made here gets no Telegram link",
    copyFailed: "Couldn't copy. Select the link and copy it by hand:",
    /** Under the terms: the plan's pass payments this month (the ledger's rows with this plan). {payments}: "32 payments". */
    month: "This month: {payments} · {kzt}",
    monthNone: "No payments this month",
    /** Before the month line: the plan's members now (GET /api/admin/plans activeMembers). */
    active: "Active now: {n}",
    /** Its tooltip and screen-reader text: the server's rule (passes.ts listPlansAdmin). */
    activeHint: "Passes of this plan that give access now, grace days included",
    /** The month line is a link to the ledger filtered to the plan. */
    monthLink: "See {plan} in the ledger",
    note: "Plans can't be edited yet. To change a price, create a new plan and share its link.",
    /** Said once the tray has closed and the new row is at the top. */
    created: "Plan “{title}” created. It is at the top of the list.",
  },
  empty: {
    title: "No plans for your channel yet",
    body: "A plan sets the price and length of a pass.",
  },
  tray: {
    title: "New plan",
    optional: "Optional",
    fields: {
      title: {
        label: "Name",
        help: "Subscribers see it in the bot and on the pass page.",
        placeholder: "Insider KZ",
      },
      slug: {
        label: "Link name",
        help: "Lowercase Latin letters, digits and dashes.",
        /** Before a link name is typed. */
        empty: "…",
      },
      price: {
        label: "Price in tenge",
        help: "Subscribers pay the {unit} amount at the day's rate.",
        placeholder: "2 000",
      },
      period: {
        label: "Length",
        days30: "30 days",
        lifetime: "Lifetime",
        other: "Other",
        days: "Days",
        daysHelp: "From 1 to 3650.",
        lifetimeHelp: "One payment. The pass has no end date.",
      },
      grace: {
        label: "Grace days",
        help: "Members keep access this long after the end.",
      },
      maxPeriods: {
        label: "Longest prepay, in periods",
        help: "Subscribers can pay for up to this many periods at once. From 1 to 36.",
      },
      advanced: "Advanced",
      chatId: {
        label: "Channel ID",
        help: "Leave empty to use this server's channel.",
        placeholder: "-1001234567890",
      },
    },
    submit: "Create plan",
    done: "Created",
    errors: {
      title: "Enter a name, up to 120 characters.",
      slugFormat: "Use 2 to 40 characters: lowercase Latin letters, digits and dashes, starting with a letter or digit.",
      slugTaken: "This link name is taken. Choose another one.",
      price: "Enter a price above 0 ₸, with up to 2 decimals.",
      period: "Enter a whole number of days from 1 to 3650.",
      grace: "Enter a whole number of days from 0 to 365.",
      maxPeriods: "Enter a whole number from 1 to 36.",
      chatIdLong: "Use up to 64 characters.",
      chatIdMissing: "This server has no channel of its own. Enter the channel ID.",
      /** A 400 the page doesn't know: the server's own words follow. */
      server: "The server refused the plan: {message}",
    },
  },
};

const ru: Strings<typeof en> = {
  sub: "Что могут купить подписчики, и ссылки, которыми можно поделиться.",
  newPlan: "Новый тариф",
  list: {
    label: "Ваши тарифы",
    perPeriod: "{price} / {period}",
    once: "{price} разово",
    grace: "+{days} льготы",
    days: { one: "{n} день", few: "{n} дня", many: "{n} дней", other: "{n} дня" },
    hours: "{n} ч",
    minutes: "{n} мин",
    practice: "Для гида",
    telegram: "Ссылка Telegram",
    web: "Веб-ссылка",
    copied: "Скопировано",
    name: "{link} · {plan}",
    copies: "Копирует ссылку",
    saidTelegram: "Ссылка Telegram скопирована",
    saidWeb: "Веб-ссылка скопирована",
    noTelegram: "Бот ещё не администратор канала",
    noTelegramSample: "В примере нет бота, поэтому у созданного здесь тарифа нет ссылки Telegram",
    copyFailed: "Не получилось скопировать. Выделите ссылку и скопируйте вручную:",
    month: "В этом месяце: {payments} · {kzt}",
    monthNone: "В этом месяце платежей нет",
    active: "Активны сейчас: {n}",
    activeHint: "Пропуска этого тарифа, которые сейчас дают доступ, включая дни льготы",
    monthLink: "Открыть {plan} в журнале",
    note: "Тарифы пока нельзя изменить. Чтобы поменять цену, создайте новый тариф и поделитесь его ссылкой.",
    created: "Тариф «{title}» создан. Он в начале списка.",
  },
  empty: {
    title: "Для вашего канала тарифов пока нет",
    body: "Тариф задаёт цену и срок пропуска.",
  },
  tray: {
    title: "Новый тариф",
    optional: "Необязательно",
    fields: {
      title: {
        label: "Название",
        help: "Подписчики видят его в боте и на странице пропуска.",
        placeholder: "Insider KZ",
      },
      slug: {
        label: "Имя ссылки",
        help: "Строчные латинские буквы, цифры и дефисы.",
        empty: "…",
      },
      price: {
        label: "Цена в тенге",
        help: "Подписчики платят сумму в {unit} по курсу дня.",
        placeholder: "2 000",
      },
      period: {
        label: "Срок",
        days30: "30 дней",
        lifetime: "Навсегда",
        other: "Другой",
        days: "Дней",
        daysHelp: "От 1 до 3650.",
        lifetimeHelp: "Один платёж. У пропуска нет даты окончания.",
      },
      grace: {
        label: "Льготные дни",
        help: "Столько дней участник сохраняет доступ после окончания срока.",
      },
      maxPeriods: {
        label: "Предоплата, максимум периодов",
        help: "Столько периодов подписчик может оплатить сразу. От 1 до 36.",
      },
      advanced: "Дополнительно",
      chatId: {
        label: "ID канала",
        help: "Оставьте пустым, чтобы использовать канал этого сервера.",
        placeholder: "-1001234567890",
      },
    },
    submit: "Создать тариф",
    done: "Создан",
    errors: {
      title: "Введите название, до 120 символов.",
      slugFormat: "От 2 до 40 символов: строчные латинские буквы, цифры и дефисы, в начале буква или цифра.",
      slugTaken: "Такое имя ссылки уже занято. Выберите другое.",
      price: "Введите цену больше 0 ₸, не больше 2 знаков после запятой.",
      period: "Введите целое число дней от 1 до 3650.",
      grace: "Введите целое число дней от 0 до 365.",
      maxPeriods: "Введите целое число от 1 до 36.",
      chatIdLong: "Не больше 64 символов.",
      chatIdMissing: "У этого сервера нет своего канала. Введите ID канала.",
      server: "Сервер не принял тариф: {message}",
    },
  },
};

const kk: Strings<typeof en> = {
  sub: "Жазылушылар не сатып ала алады және қандай сілтемелермен бөлісуге болады.",
  newPlan: "Жаңа тариф",
  list: {
    label: "Тарифтеріңіз",
    perPeriod: "{price} / {period}",
    once: "{price} бір рет",
    grace: "+{days} жеңілдік",
    days: { one: "{n} күн", few: "{n} күн", many: "{n} күн", other: "{n} күн" },
    hours: "{n} сағ",
    minutes: "{n} мин",
    practice: "Нұсқаулық үшін",
    telegram: "Telegram сілтемесі",
    web: "Веб-сілтеме",
    copied: "Көшірілді",
    name: "{link} · {plan}",
    copies: "Сілтемені көшіреді",
    saidTelegram: "Telegram сілтемесі көшірілді",
    saidWeb: "Веб-сілтеме көшірілді",
    noTelegram: "Бот әлі арнаның әкімшісі емес",
    noTelegramSample: "Үлгіде бот жоқ, сондықтан мұнда жасалған тарифтің Telegram сілтемесі болмайды",
    copyFailed: "Көшіру мүмкін болмады. Сілтемені белгілеп, қолмен көшіріңіз:",
    month: "Осы айда: {payments} · {kzt}",
    monthNone: "Осы айда төлем жоқ",
    active: "Қазір белсенді: {n}", // KK: proofread
    activeHint: "Осы тарифтің қазір қолжетімділік беретін рұқсатнамалары, жеңілдік күндерімен қоса", // KK: proofread
    monthLink: "{plan} тарифін тізілімде ашу",
    note: "Тарифтерді әзірге өзгерту мүмкін емес. Бағаны өзгерту үшін жаңа тариф жасап, оның сілтемесімен бөлісіңіз.",
    created: "«{title}» тарифі жасалды. Ол тізімнің басында.",
  },
  empty: {
    title: "Арнаңызға әлі тариф жоқ",
    body: "Тариф рұқсатнаманың бағасы мен мерзімін белгілейді.",
  },
  tray: {
    title: "Жаңа тариф",
    optional: "Міндетті емес",
    fields: {
      title: {
        label: "Атауы",
        help: "Жазылушылар оны ботта және рұқсатнама бетінде көреді.",
        placeholder: "Insider KZ",
      },
      slug: {
        label: "Сілтеме атауы",
        help: "Кіші латын әріптері, сандар және сызықшалар.",
        empty: "…",
      },
      price: {
        label: "Бағасы, теңгемен",
        help: "Жазылушылар {unit} сомасын күн бағамымен төлейді.",
        placeholder: "2 000",
      },
      period: {
        label: "Мерзімі",
        days30: "30 күн",
        lifetime: "Мерзімсіз",
        other: "Басқа",
        days: "Күн саны",
        daysHelp: "1-ден 3650-ге дейін.",
        lifetimeHelp: "Бір рет төлем. Рұқсатнаманың аяқталу күні жоқ.",
      },
      grace: {
        label: "Жеңілдік күндері",
        help: "Мерзім біткеннен кейін мүше қолжетімділікті осынша күн сақтайды.",
      },
      maxPeriods: {
        label: "Алдын ала төлем, ең көбі неше кезең",
        help: "Жазылушы бір реттен осынша кезеңге дейін төлей алады. 1-ден 36-ға дейін.",
      },
      advanced: "Қосымша",
      chatId: {
        label: "Арна ID",
        help: "Осы сервердің арнасын пайдалану үшін бос қалдырыңыз.",
        placeholder: "-1001234567890",
      },
    },
    submit: "Тариф жасау",
    done: "Жасалды",
    errors: {
      title: "Атауын енгізіңіз, 120 таңбаға дейін.",
      slugFormat: "2–40 таңба: кіші латын әріптері, сандар және сызықшалар, басында әріп немесе сан.",
      slugTaken: "Бұл сілтеме атауы бос емес. Басқасын таңдаңыз.",
      price: "0 ₸-ден жоғары бағаны енгізіңіз, үтірден кейін 2 таңбаға дейін.",
      period: "1-ден 3650-ге дейінгі бүтін күн санын енгізіңіз.",
      grace: "0-ден 365-ке дейінгі бүтін күн санын енгізіңіз.",
      maxPeriods: "1-ден 36-ға дейінгі бүтін санды енгізіңіз.",
      chatIdLong: "64 таңбадан аспасын.",
      chatIdMissing: "Бұл серверде өз арнасы жоқ. Арна ID-ін енгізіңіз.",
      server: "Сервер тарифті қабылдамады: {message}",
    },
  },
};

export const dashPlans = defineDict({ en, ru, kk });

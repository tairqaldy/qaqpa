// Words of the shared states (job S1, .loop/web/flow-spec.md §7.3, §7.4): the 404 per link type (NotFoundView),
// the page error (ErrorView, app/error.tsx), the inline load error (LoadError) and the /styleguide/flow/states
// fixtures. EN, RU and KK are complete, including the 404 body, lost line and link cards that lib/i18n/content.ts
// carries only in EN and RU: `ru` and `kk` are typed as the full English shape, so a missing key is a type error and
// nothing on a Kazakh screen falls back to Russian. KK follows the bot's words: «рұқсатнама» for a pass (D13),
// «Рұқсатнама беті» for the bot's "Pass page" button. A native proofread (Amina) is welcome.
//
// Truth (packages/core/src/passes.ts forgetPass, apps/server/src/bot/handlers.ts): Delete my data retires the link
// and keeps the pass record, so the pass 404 says the link was retired, not that the pass was deleted. The bot's
// "Pass page" button sits on its message about the pass (pay details or the bind message), so only a pass paid
// through the bot has one; a pass bought on the web has its link only in the browser. No web route moves money
// (docs/security.md "Payouts only from a job"), so a broken page can't touch a payment.

import { defineDict, type Strings } from "../core";

const en = {
  /** §7.3, one block per link type. `page` is the plain 404 (app/not-found.tsx). */
  kinds: {
    page: {
      label: "404",
      title: "This gate is closed.",
      body: "The link may be old or cut short. Pass and deal links are long, so check you copied all of it.",
    },
    pass: {
      label: "Pass link",
      title: "This pass link doesn't work",
      body: "It may be mistyped, or the link was retired with \u201cDelete my data\u201d. If you paid through the bot, its message about your pass has a \u201cPass page\u201d button.",
    },
    deal: {
      label: "Deal link",
      title: "This deal link doesn't work",
      body: "Check the link in the bot: send /deals to @atd_zcash_bot to see your deals.",
    },
    plan: {
      label: "Plan link",
      title: "This plan isn't on sale",
      body: "The link may be old. Ask the channel for a new one, or try the practice pass.",
    },
  },
  /** The page 404's line above its buttons. */
  lost: "Lost your pass link? If you paid through the bot, its message about your pass has a \u201cPass page\u201d button.",
  /** The flip coin's button: a tap tosses it (heads, tails). */
  toss: "Toss the coin",
  actions: {
    openBot: "Open the bot",
    home: "Home",
    practice: "Try the practice pass",
    newTab: "opens in a new tab",
    sampleDeal: "See a finished sample deal",
  },
  /** The link cards under every 404 (the same three pages as before). */
  links: {
    title: "Or read on",
    how: { title: "How it works", body: "Passes, deals and Esep, step by step" },
    privacy: { title: "Who sees what", body: "Privacy labels for every party" },
    creators: { title: "For creators", body: "Sell access to your channel" },
  },
  /** §7.4 the page error (app/error.tsx). */
  error: {
    title: "Something broke on this page",
    body: "Your link and any payment are safe; this is the page, not the money. Try again, or check the live status.",
    retry: "Try again",
    status: "Live status",
    home: "Home",
    errorId: "Error ID",
    copy: "Copy error ID",
    copied: "Copied",
    /** "{reportLead} [reportLink ↗] {reportTail}": the link opens the repo's issues in a new tab. */
    reportLead: "If it keeps happening,",
    reportLink: "open an issue on GitHub",
    reportTail: "and include the error ID.",
    newTab: "opens in a new tab",
  },
  /** §7.4 the inline load error. {reason} is one of `reasons`. */
  load: {
    line: "Couldn't load. {reason}",
    retry: "Try again",
    stale: "The data below is from the last time it loaded and may be out of date.",
    reasons: {
      offline: "No connection to the server.",
      unavailable: "The server didn't answer.",
      rateLimited: "Too many requests. Wait a minute.",
      unauthorized: "Your sign-in has ended. Sign in again.",
      notFound: "The server doesn't have it any more.",
      generic: "Something went wrong.",
    },
  },
  /** The load-error fixture's stale data: a polled list as the dashboard shows it. */
  sample: {
    title: "Latest payments",
    pass: "Pass no.\u00A0{n}",
    plan: "Insider KZ",
  },
};

const ru: Strings<typeof en> = {
  kinds: {
    page: {
      label: "404",
      title: "Эти ворота закрыты.",
      body: "Ссылка могла устареть или обрезаться. Ссылки на пропуска и сделки длинные, проверьте, что скопировали её целиком.",
    },
    pass: {
      label: "Ссылка на пропуск",
      title: "Ссылка на пропуск не работает",
      body: "Возможно, в ссылке опечатка или её отключили через «Удалить мои данные». Если вы платили через бота, в его сообщении о пропуске есть кнопка «Страница пропуска».",
    },
    deal: {
      label: "Ссылка на сделку",
      title: "Ссылка на сделку не работает",
      body: "Проверьте ссылку в боте: отправьте /deals боту @atd_zcash_bot, чтобы увидеть свои сделки.",
    },
    plan: {
      label: "Ссылка на тариф",
      title: "Этот тариф не продаётся",
      body: "Возможно, ссылка устарела. Попросите у канала новую или попробуйте учебный пропуск.",
    },
  },
  lost: "Потеряли ссылку на пропуск? Если вы платили через бота, в его сообщении о пропуске есть кнопка «Страница пропуска».",
  toss: "Подбросить монету",
  actions: {
    openBot: "Открыть бота",
    home: "На главную",
    practice: "Попробовать учебный пропуск",
    newTab: "откроется в новой вкладке",
    sampleDeal: "Посмотреть пример завершённой сделки",
  },
  links: {
    title: "Или почитайте",
    how: { title: "Как это работает", body: "Пропуска, сделки и Esep по шагам" },
    privacy: { title: "Кто что видит", body: "Метки приватности для каждой стороны" },
    creators: { title: "Авторам", body: "Продавайте доступ к своему каналу" },
  },
  error: {
    title: "На этой странице что-то сломалось",
    body: "Ваша ссылка и платёж в порядке: сломалась страница, а не деньги. Попробуйте ещё раз или проверьте статус.",
    retry: "Попробовать снова",
    status: "Статус",
    home: "На главную",
    errorId: "ID ошибки",
    copy: "Скопировать ID ошибки",
    copied: "Скопировано",
    reportLead: "Если повторяется,",
    reportLink: "откройте issue на GitHub",
    reportTail: "и укажите ID ошибки.",
    newTab: "откроется в новой вкладке",
  },
  load: {
    line: "Не удалось загрузить. {reason}",
    retry: "Попробовать снова",
    stale: "Данные ниже — с последней удачной загрузки и могут быть устаревшими.",
    reasons: {
      offline: "Нет связи с сервером.",
      unavailable: "Сервер не ответил.",
      rateLimited: "Слишком много запросов. Подождите минуту.",
      unauthorized: "Вход истёк. Войдите снова.",
      notFound: "На сервере этого больше нет.",
      generic: "Что-то пошло не так.",
    },
  },
  sample: {
    title: "Последние платежи",
    pass: "Пропуск №\u00A0{n}",
    plan: "Insider KZ",
  },
};

const kk: Strings<typeof en> = {
  kinds: {
    page: {
      label: "404",
      title: "Бұл қақпа жабық.",
      body: "Сілтеме ескірген немесе қысқарып қалған болуы мүмкін. Рұқсатнама мен мәміле сілтемелері ұзын, сондықтан оны толық көшіргеніңізді тексеріңіз.",
    },
    pass: {
      label: "Рұқсатнама сілтемесі",
      title: "Рұқсатнама сілтемесі жұмыс істемейді",
      body: "Сілтемеде қате болуы мүмкін немесе ол «Деректерімді жою» арқылы өшірілген. Бот арқылы төлесеңіз, оның рұқсатнама туралы хабарламасында «Рұқсатнама беті» батырмасы бар.",
    },
    deal: {
      label: "Мәміле сілтемесі",
      title: "Мәміле сілтемесі жұмыс істемейді",
      body: "Сілтемені боттан тексеріңіз: мәмілелеріңізді көру үшін @atd_zcash_bot ботына /deals жіберіңіз.",
    },
    plan: {
      label: "Тариф сілтемесі",
      title: "Бұл тариф сатылмайды",
      body: "Сілтеме ескірген болуы мүмкін. Арнадан жаңасын сұраңыз немесе сынақ рұқсатнамасын байқап көріңіз.",
    },
  },
  lost: "Рұқсатнама сілтемесін жоғалттыңыз ба? Бот арқылы төлесеңіз, оның рұқсатнама туралы хабарламасында «Рұқсатнама беті» батырмасы бар.",
  toss: "Тиынды лақтыру",
  actions: {
    openBot: "Ботты ашу",
    home: "Басты бетке",
    practice: "Сынақ рұқсатнамасын байқау",
    newTab: "жаңа қойындыда ашылады",
    sampleDeal: "Аяқталған мәміле үлгісін көру",
  },
  links: {
    title: "Немесе оқып шығыңыз",
    how: { title: "Қалай жұмыс істейді", body: "Рұқсатнамалар, мәмілелер және Esep қадам бойынша" },
    privacy: { title: "Кім не көреді", body: "Әр тарапқа арналған құпиялылық белгілері" },
    creators: { title: "Авторларға", body: "Арнаңызға кіруді сатыңыз" },
  },
  error: {
    title: "Бұл бетте бір нәрсе бұзылды",
    body: "Сілтемеңіз бен төлеміңіз қауіпсіз: бет бұзылды, ақша емес. Қайталап көріңіз немесе күйін тексеріңіз.",
    retry: "Қайталау",
    status: "Күйі",
    home: "Басты бетке",
    errorId: "Қате ID",
    copy: "Қате ID көшіру",
    copied: "Көшірілді",
    reportLead: "Қайталана берсе, GitHub-та",
    reportLink: "issue ашыңыз",
    reportTail: "және қате ID-ін көрсетіңіз.",
    newTab: "жаңа қойындыда ашылады",
  },
  load: {
    line: "Жүктеу мүмкін болмады. {reason}",
    retry: "Қайталау",
    stale: "Төмендегі деректер соңғы сәтті жүктеуден алынған, ескірген болуы мүмкін.",
    reasons: {
      offline: "Сервермен байланыс жоқ.",
      unavailable: "Сервер жауап бермеді.",
      rateLimited: "Сұраныс тым көп. Бір минут күтіңіз.",
      unauthorized: "Кіру мерзімі бітті. Қайта кіріңіз.",
      notFound: "Серверде бұл енді жоқ.",
      generic: "Бірдеңе дұрыс болмады.",
    },
  },
  sample: {
    title: "Соңғы төлемдер",
    pass: "№\u00A0{n} рұқсатнама",
    plan: "Insider KZ",
  },
};

export const notFoundCopy = defineDict({ en, ru, kk });

// Words of the shared tray primitives (flow spec §1.4, §3.15, §4.13, job F4): Tray, StatefulButton,
// EmptyState, Delayed, WhoSees, and the kit page that shows them (/styleguide/flow/kit/trays).
// EN, RU and KK are complete: `ru` and `kk` are typed as the full English shape, so a missing key is a type
// error and nothing on a Kazakh screen falls back to Russian.
//
// WhoSees reads its party texts from lib/i18n/content.ts (privacy.parties, privacy.sides, privacy.links),
// word for word from docs/privacy.md. content.ts is read-only for this build and its KK block has only the
// party names and the "Links are keys" title, so `KK_PRIVACY` below carries the Kazakh summaries, the
// "Sees" and "Doesn't see" items, the sides paragraph and the "Links are keys" body. `whoSeesCopy` merges the
// two: names and titles from content.ts, the rest from here. KK follows the bot's words («рұқсатнама» for a
// pass, D13); a native proofread (Amina) is still welcome.

import { content } from "../content";
import { defineDict, type Dict, type Strings } from "../core";

const en = {
  /** §1.4 WhoSees, §3.15, §4.13. The pill and the tray titles; the party texts come from content.ts. */
  whoSees: {
    pill: "Shielded · who sees what",
    pillAfter: "Who saw this payment",
    title: {
      pass: "Who sees this payment",
      deal: "Who sees this deal",
    },
    sees: "Sees",
    never: "Doesn't see",
    full: "Privacy in full",
  },
  /** /styleguide/flow/kit/trays */
  kit: {
    eyebrow: "Style guide · Flow kit",
    title: "Trays, buttons and waiting",
    lead: "Five shared pieces of the pass and deal pages: the tray, the button that shows its work, the empty state, the skeleton delay and who sees what.",
    back: "All flow previews",
    dark: "Dark theme",
    light: "Light theme",
    tray: {
      title: "Tray",
      note: "A bottom sheet on a phone, a 480 px dialog from 768 px wide. Focus stays inside, Esc closes it and the close button is 44 px.",
      open: "Open a tray",
      sampleTitle: "This is a tray",
      sampleBody: "On a phone it rises from the bottom edge; on a wider screen it opens in the middle. Tab moves only between the controls inside it.",
      sampleBody2: "Close it with Esc, the close button or a tap outside. Focus goes back to the button that opened it.",
      sampleAction: "Got it",
    },
    button: {
      title: "Button that shows its work",
      note: "It keeps its width. While it works: a spinner and aria-busy. Once done: a check and the done label for 1.2 s. If it fails, it goes back and the page says why.",
      label: "Get a new price",
      done: "Price updated",
      failLabel: "Check again",
      failDone: "Checked",
      failError: "Couldn't reach the server. Nothing changed; try again in a moment.",
      width: "Width: {w} px",
    },
    empty: {
      title: "Empty state",
      note: "For a list with nothing in it yet: one icon, a title, one sentence and at most two actions.",
      sampleTitle: "No Kepil deals yet",
      sampleBody: "Deals start in the bot: send /deal to @atd_zcash_bot.",
      openBot: "Open the bot",
      howKepil: "How Kepil works",
    },
    delayed: {
      title: "Skeleton delay",
      note: "A skeleton shows only if loading takes longer than 200 ms, then stays at least 400 ms, so a quick answer never flashes.",
      fast: "Quick answer · 150 ms",
      slow: "Slow answer · 900 ms",
      hold: "Keep loading",
      idle: "Press a button to load.",
      waiting: "Loading…",
      loaded: "The answer is here.",
      skipped: "Answered in {ms} ms: no skeleton.",
      shown: "Skeleton from {from} ms, shown for {for} ms.",
    },
    who: {
      title: "Who sees what",
      note: "The pill under the facts opens who sees what. It reads “Who saw this payment” once the payment is in. Names and lines come from the privacy page.",
      pass: "Pass, before payment",
      passAfter: "Pass, after payment",
      deal: "Kepil deal",
    },
  },
};

const ru: Strings<typeof en> = {
  whoSees: {
    pill: "Экранировано · кто что видит",
    pillAfter: "Кто видел этот платёж",
    title: {
      pass: "Кто видит этот платёж",
      deal: "Кто видит эту сделку",
    },
    sees: "Видит",
    never: "Не видит",
    full: "Приватность полностью",
  },
  kit: {
    eyebrow: "Стайлгайд · Компоненты сценариев",
    title: "Панели, кнопки и ожидание",
    lead: "Пять общих частей страниц пропуска и сделки: панель, кнопка, которая показывает работу, пустое состояние, задержка скелетона и «кто что видит».",
    back: "Все превью",
    dark: "Тёмная тема",
    light: "Светлая тема",
    tray: {
      title: "Панель",
      note: "На телефоне — шторка снизу, от 768 px — диалог шириной 480 px. Фокус остаётся внутри, Esc закрывает, кнопка закрытия 44 px.",
      open: "Открыть панель",
      sampleTitle: "Это панель",
      sampleBody: "На телефоне она поднимается от нижнего края, на широком экране открывается по центру. Tab переходит только между элементами внутри неё.",
      sampleBody2: "Закройте её клавишей Esc, кнопкой закрытия или нажатием снаружи. Фокус вернётся к кнопке, которая её открыла.",
      sampleAction: "Понятно",
    },
    button: {
      title: "Кнопка, которая показывает работу",
      note: "Ширина не меняется. Пока идёт работа — спиннер и aria-busy. Когда готово — галочка и надпись готовности на 1,2 с. Если не вышло, кнопка возвращается, а страница объясняет почему.",
      label: "Получить новую цену",
      done: "Цена обновлена",
      failLabel: "Проверить снова",
      failDone: "Проверено",
      failError: "Не удалось связаться с сервером. Ничего не изменилось, попробуйте чуть позже.",
      width: "Ширина: {w} px",
    },
    empty: {
      title: "Пустое состояние",
      note: "Для списка, в котором пока ничего нет: одна иконка, заголовок, одно предложение и не больше двух действий.",
      sampleTitle: "Сделок Kepil пока нет",
      sampleBody: "Сделки начинаются в боте: отправьте /deal боту @atd_zcash_bot.",
      openBot: "Открыть бота",
      howKepil: "Как работает Kepil",
    },
    delayed: {
      title: "Задержка скелетона",
      note: "Скелетон появляется, только если загрузка дольше 200 мс, и держится не меньше 400 мс, поэтому быстрый ответ не мигает.",
      fast: "Быстрый ответ · 150 мс",
      slow: "Медленный ответ · 900 мс",
      hold: "Держать загрузку",
      idle: "Нажмите кнопку, чтобы загрузить.",
      waiting: "Загрузка…",
      loaded: "Ответ получен.",
      skipped: "Ответ за {ms} мс: без скелетона.",
      shown: "Скелетон с {from} мс, показан {for} мс.",
    },
    who: {
      title: "Кто что видит",
      note: "Кнопка под фактами открывает «кто что видит». Когда платёж прошёл, она говорит «Кто видел этот платёж». Названия и строки берутся со страницы о приватности.",
      pass: "Пропуск, до оплаты",
      passAfter: "Пропуск, после оплаты",
      deal: "Сделка Kepil",
    },
  },
};

const kk: Strings<typeof en> = {
  whoSees: {
    pill: "Экрандалған · кім не көреді",
    pillAfter: "Бұл төлемді кім көрді",
    title: {
      pass: "Бұл төлемді кім көреді",
      deal: "Бұл мәмілені кім көреді",
    },
    sees: "Көреді",
    never: "Көрмейді",
    full: "Құпиялық туралы толық",
  },
  kit: {
    eyebrow: "Стиль нұсқаулығы · Сценарий құрамдастары",
    title: "Панельдер, батырмалар және күту",
    lead: "Рұқсатнама мен мәміле беттерінің бес ортақ бөлігі: панель, жұмысын көрсететін батырма, бос күй, қаңқаның кідірісі және кім не көреді.",
    back: "Барлық алдын ала көріністер",
    dark: "Қараңғы тақырып",
    light: "Ашық тақырып",
    tray: {
      title: "Панель",
      note: "Телефонда — төменнен шығатын парақ, 768 px-тен бастап — ені 480 px диалог. Фокус ішінде қалады, Esc жабады, жабу батырмасы 44 px.",
      open: "Панельді ашу",
      sampleTitle: "Бұл — панель",
      sampleBody: "Телефонда ол төменгі жиектен көтеріледі, кең экранда ортасында ашылады. Tab тек оның ішіндегі басқару элементтерінің арасында жүреді.",
      sampleBody2: "Оны Esc пернесімен, жабу батырмасымен немесе сыртын басып жабыңыз. Фокус оны ашқан батырмаға қайтады.",
      sampleAction: "Түсінікті",
    },
    button: {
      title: "Жұмысын көрсететін батырма",
      note: "Ені өзгермейді. Жұмыс кезінде — спиннер және aria-busy. Дайын болғанда — белгі мен дайын жазуы 1,2 с. Сәтсіз болса, батырма бастапқы күйіне оралады, ал бет себебін айтады.",
      label: "Жаңа баға алу",
      done: "Баға жаңартылды",
      failLabel: "Қайта тексеру",
      failDone: "Тексерілді",
      failError: "Серверге қосылу мүмкін болмады. Ештеңе өзгермеді, сәлден кейін қайталаңыз.",
      width: "Ені: {w} px",
    },
    empty: {
      title: "Бос күй",
      note: "Әзірге ештеңесі жоқ тізім үшін: бір белгіше, тақырып, бір сөйлем және ең көбі екі әрекет.",
      sampleTitle: "Kepil мәмілелері әзірге жоқ",
      sampleBody: "Мәмілелер боттан басталады: @atd_zcash_bot ботына /deal жіберіңіз.",
      openBot: "Ботты ашу",
      howKepil: "Kepil қалай жұмыс істейді",
    },
    delayed: {
      title: "Қаңқаның кідірісі",
      note: "Қаңқа жүктеу 200 мс-тан ұзаққа созылса ғана шығады және кемінде 400 мс тұрады, сондықтан жылдам жауап жыпылықтамайды.",
      fast: "Жылдам жауап · 150 мс",
      slow: "Баяу жауап · 900 мс",
      hold: "Жүктеуді ұстау",
      idle: "Жүктеу үшін батырманы басыңыз.",
      waiting: "Жүктелуде…",
      loaded: "Жауап келді.",
      skipped: "Жауап {ms} мс ішінде келді: қаңқасыз.",
      shown: "Қаңқа {from} мс-тан бастап {for} мс көрсетілді.",
    },
    who: {
      title: "Кім не көреді",
      note: "Деректердің астындағы батырма «кім не көреді» панелін ашады. Төлем түскен соң ол «Бұл төлемді кім көрді» деп жазады. Атаулар мен жолдар құпиялық бетінен алынады.",
      pass: "Рұқсатнама, төлемге дейін",
      passAfter: "Рұқсатнама, төлемнен кейін",
      deal: "Kepil мәмілесі",
    },
  },
};

export const trays = defineDict({ en, ru, kk });

/** The raw tables, for a completeness test (every key in every language). */
export const TRAYS_TABLES = { en, ru, kk } as const;

// ---------- Who sees what: content.ts plus the Kazakh texts it doesn't have yet

type Privacy = (typeof content)["en"]["privacy"];
export type PrivacyParties = Privacy["parties"];
export type PartyId = keyof PrivacyParties;

/** What WhoSees reads: the parties, the sides paragraph and "Links are keys". */
export interface WhoSeesCopy {
  parties: PrivacyParties;
  sides: string;
  links: Privacy["links"];
}

/** Every party text but the name, and the "Links are keys" body: the part content.ts has no Kazakh for. */
type KkPrivacy = {
  // The assistant is on /privacy only, and content.ts has its Kazakh.
  parties: { [K in Exclude<PartyId, "assistant">]: Omit<PrivacyParties[K], "name"> };
  sides: string;
  links: Omit<Privacy["links"], "title">;
};

const KK_PRIVACY: KkPrivacy = {
  parties: {
    chain: {
      summary: "Оны кез келген адам оқи алады. Экрандалған баланстан төлегенде ғана жасырылады.",
      sees: { tx: "Экрандалған төлем болғаны", fee: "Оның комиссиясы" },
      never: { sender: "Жіберуші", receiver: "Алушы", amount: "Сома", memo: "Мемо" },
    },
    telegram: {
      summary: "Бот чаттары өтпелі шифрлаумен қорғалмаған.",
      sees: {
        join: "Кім қосылуға өтінім бергені, кім қабылданғаны не шығарылғаны",
        price: "Боттың хабарлары: баға, ZEC-тегі нақты сома, төлем мекенжайы",
        seen: "Төлем қашан көрінгені",
        deal: "Мәміле шарттары және сіз енгізген мекенжайлар",
        txid: "Аударым мен қайтару транзакцияларының ID-лері",
        links: "Рұқсатнама мен мәміле сілтемелеріңіз (олар — кілттер)",
        end: "Рұқсатнаманың аяқталу күні",
      },
      never: { wallet: "Қай әмиян төлегені (экрандалған баланстан төлегенде)" },
    },
    creator: {
      summary: "Осы сервердің әкімші беттері.",
      sees: { members: "Қатысушылар саны", payments: "Рұқсатнама нөмірі бойынша төлемдер", totals: "ZEC және теңгедегі қорытындылар" },
      never: { wallet: "Әмияныңыз не мекенжайыңыз (ашық мекенжайдан төлемесеңіз)", tg: "Telegram ID-іңіз", memo: "Мемо" },
    },
    server: {
      summary: "Оны кім жүргізсе, сол оның дерекқорын оқи алады. Esep тапсырысы үшін ол сіз жүктеген тізімді және есепті де сақтайды: есеп дайын болғаннан кейін 7 күнге дейін.",
      sees: {
        pass: "Әр рұқсатнаманың нөмірі, сомасы және уақыты",
        tg: "Рұқсатнама біткенше Telegram аккаунтыңыз",
        memo: "Келген төлемдердің мемосы",
        deal: "Мәміле шарттары, сомалары және мекенжайлары",
      },
      never: { history: "Әмияныңыздың балансы не тарихы", spend: "Рұқсатнама ақшасын жұмсайтын кілт" },
    },
    ai: {
      summary: "Esep есептері мен мәміле жобалары. Бұл деректерді Overpay те, оның артындағы модель де (әдепкіде openai/gpt-5-mini) алады.",
      sees: {
        rows: "Төлем жолдары, жүктелген тізім де: күні, ZEC, теңге",
        plan: "Тариф атаулары (арнаңыздың атауы)",
        totals: "Кезең қорытындылары",
        text: "Мәміле үшін сіз жазған мәтін",
      },
      never: { address: "Мекенжайлар", txid: "Транзакция ID-лері", memo: "Мемо", tg: "Telegram ID", pass: "Рұқсатнама нөмірлері" },
    },
    kepil: {
      summary: "Кастодиалды: ақшаны оператор ұстайды.",
      sees: { terms: "Шарттар мен сомалар", tg: "Екі жақтың Telegram аккаунттары", address: "Аударым және қайтару мекенжайлары", txid: "Транзакция ID-лері" },
      never: { balance: "Екі жақтың балансы", history: "Басқа транзакциялар не әмиян тарихы" },
    },
  },
  sides:
    "Мәміледе екі жақ бір-бірінің Telegram аккаунтын біледі, өйткені мәмілені сонда келіседі. Ешқайсысы екіншісінің әмиянын не мекенжайын көрмейді. Бағам көздері (CoinGecko, Ұлттық банк) тек сервердің IP мекенжайын және ол сұраған күндерді көреді.",
  links: {
    body: "Рұқсатнама сілтемесінде (/p/…) не мәміле сілтемесінде (/d/…) кездейсоқ 128 биттік токен бар. Сілтемесі бар кез келген адам сол бетті аша алады, сондықтан оны өзіңізде сақтаңыз, ал мәміле сілтемелерін тек боттан ашыңыз.",
  },
};

type Plain = { [k: string]: unknown };
const isPlain = (v: unknown): v is Plain => typeof v === "object" && v !== null && !Array.isArray(v);

/** Deep merge of two string trees; `over` fills what `base` leaves out. */
function merge(base: unknown, over: unknown): unknown {
  if (!isPlain(base)) return over ?? base;
  if (!isPlain(over)) return base;
  const out: Plain = { ...base };
  for (const [k, v] of Object.entries(over)) out[k] = merge(base[k], v);
  return out;
}

function pick(p: unknown) {
  if (!isPlain(p)) return {};
  return { parties: p.parties, sides: p.sides, links: p.links };
}

/** The WhoSees copy in every language: EN and RU from content.ts; KK names from content.ts, the rest from here. */
export const whoSeesCopy = {
  en: pick(content.en.privacy),
  ru: pick(content.ru.privacy),
  kk: merge(pick(content.kk.privacy), KK_PRIVACY),
} as unknown as Dict<WhoSeesCopy>;

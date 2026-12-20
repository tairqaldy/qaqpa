// Words of the pass status cards (job P3, .loop/web/flow-spec.md §3.6, §3.8–§3.11, D2): Payment seen, You're in,
// Active (and lifetime), Grace period and Expired, the head announcements the pass screen reads (§3.6, §3.8), and
// the kit page /styleguide/flow/kit/pass-cards. The chips' words come from lib/i18n/flow/states.ts (one vocabulary).
// EN, RU and KK are complete, including the cells the spec leaves as "—" or "(Amina)": `ru` and `kk` are typed as
// the full English shape, so a missing key is a type error and nothing on a Kazakh screen falls back to RU.
// KK follows the bot's words (packages/core/src/texts.ts): «рұқсатнама» (D13), «{date} дейін жарамды»,
// «Қолжетімділік {date} дейін сақталады», «бот сізді арнадан шығарды». A native proofread (Amina) is welcome.
// Placeholders that hold an element ({date} as a DigitRoll, {t} and {relative} as a RelativeClock) are filled
// with fillTemplate() below. ZEC amounts keep a dot decimal in every language (D6). Product names stay Latin.

import { createElement, Fragment, type ReactNode } from "react";
import { defineDict, type Strings } from "../core";

const en = {
  /** §3.6, the status card after the fold. {t} is a RelativeClock ("40 s ago"). */
  seen: {
    title: "Your payment is on its way",
    body: "The network has it. Access opens at 1 confirmation, usually within 2 minutes.",
    /** A renewal seen while the pass still gives access (active or grace): access is already open. */
    bodyRenew: "The network has it. Your new time is added at 1 confirmation, usually within 2 minutes.",
    when: "seen {t}",
  },
  /** §3.8. The title and the chip both say "You're in"; only the chip is gold (D3). */
  in: {
    title: "You're in",
    body: "Payment confirmed. Open the channel in Telegram.",
    button: "Open in Telegram",
    /**
     * Under "Open in Telegram" (apps/server/src/bot/handlers.ts /start <token>). Bound: a Telegram account holds the
     * pass (heldByTelegram), so the bot lets that account in. Not bound (a pass bought on /join or /start): the
     * button opens the bot, which links the pass and sends a one-time invite (an hour at most).
     */
    joinedBound: "Your pass is linked to your Telegram account, so the bot lets that account into the channel.",
    joinedBot: "Open the bot: it links this pass to your Telegram account and sends a one-time invite to the channel.",
    /**
     * Demo mode, in place of the line above (and under the Active and Grace cards' button): the server's bot is an
     * in-process fake, so the button opens the Mini App on sample data (/tg?mock=subscriber). {bot} = @atd_zcash_bot.
     */
    demo: "Demo: the bot is simulated here, so this opens the Telegram Mini App on sample data. On the live server it opens {bot} with this pass.",
    until: "Active until",
    paid: "Paid",
    noEnd: "No end date",
    keep: "Keep this link. It's your pass: renew here, or delete your data after it ends.",
  },
  /** §3.9, a later visit. {date} is the end date and time (rolls its digits after a renewal). */
  member: {
    title: "Active until {date}",
    lifetime: "Lifetime pass",
    open: "Open in Telegram",
    renew: "Renew",
  },
  /** §3.10. {endDate} = expiresAt; {accessUntil} = expiresAt + the plan's grace days; {relative} = "in 18 h". */
  grace: {
    title: "Your pass ended on {endDate}",
    body: "You keep access until {accessUntil} ({relative}). Renew to stay in the channel.",
    /** The plan no longer sells passes (a quote answered 409): no renewing, so no "Renew to stay". */
    bodyPaused: "You keep access until {accessUntil} ({relative}).",
  },
  /**
   * §3.11. {accessUntil} = expiresAt + grace days, the moment access ended. "If you were in the channel": a pass
   * paid on the web whose holder never joined was never in it, so the bot removed no one.
   */
  expired: {
    title: "This pass has ended",
    body: "Access ended on {accessUntil}. If you were in the channel, the bot removed you. Pay again to come back.",
    bodyNoDate: "If you were in the channel, the bot removed you. Pay again to come back.",
    /** The plan no longer sells passes: no "Pay again to come back". */
    bodyPaused: "Access ended on {accessUntil}. If you were in the channel, the bot removed you.",
    bodyNoDatePaused: "If you were in the channel, the bot removed you.",
  },
  /** Screen reader lines: `seen` for the head's aria-live region (§3.6), `in` for the You're in moment (§3.8). */
  announce: {
    seen: "Payment seen. Waiting for 1 confirmation.",
    in: "You're in. Open the channel in Telegram.",
  },
  newTab: "opens in a new tab",
  /** /styleguide/flow/kit/pass-cards */
  kit: {
    eyebrow: "Style guide · Flow kit",
    title: "Pass status cards",
    lead: "The card under the pass head once money is on its way: Payment seen, You're in, Active, Grace period and Expired. Sample data and a frozen clock (19 Dec, 20:00 in Almaty); nothing on this page calls the API.",
    back: "Style guide",
    dark: "Dark",
    light: "Light",
    motion: { full: "Motion: full", reduced: "Motion: reduced (?rm=1)" },
    seen: {
      title: "Payment seen",
      note: "A solid card. On the pass page the pay card folds into it and the amount moves across; its content rises 120 ms after the fold starts.",
      replay: "Replay the entry",
    },
    in: {
      title: "You're in",
      note: "The page's one glass hero card. The chip is its only gold text; the amount stays white.",
      steps: "The moment: 0 ms the card fades in · 200 the title rises · 320 the body · 520 the button, which then takes focus · 640 the facts and the screen reader line.",
      reduced: "Reduced motion: one 150 ms crossfade; focus still moves.",
      play: "Play the moment",
      period: "Pass length",
      days: "30 days",
      lifetime: "Lifetime",
    },
    member: {
      title: "Active",
      note: "A later visit: no moment, the coin is already open. Lifetime has no end date, so no Renew.",
      renew: "In this kit, Renew skips the tray and adds 30 days, so the changed digits of the date roll.",
    },
    grace: {
      title: "Grace period",
      note: "Access lasts until the end date plus the plan's grace days.",
      calc: "Ended {end} · grace {days} → access until {until}",
    },
    expired: {
      title: "Expired",
      note: "No canvas: on the pass page the coin is the closed chrome still. The payments and Delete my data stay below the card.",
    },
    renewPressed: "On the pass page, Renew opens the renew tray.",
  },
};

const ru: Strings<typeof en> = {
  seen: {
    title: "Платёж в пути",
    body: "Сеть его видит. Доступ откроется после 1 подтверждения, обычно в течение 2 минут.",
    bodyRenew: "Сеть его видит. Новое время добавится после 1 подтверждения, обычно в течение 2 минут.",
    when: "замечен {t}",
  },
  in: {
    title: "Доступ открыт",
    body: "Оплата подтверждена. Откройте канал в Telegram.",
    button: "Открыть в Telegram",
    joinedBound: "Пропуск привязан к вашему аккаунту Telegram, поэтому бот впускает этот аккаунт в канал.",
    joinedBot: "Откройте бота: он привяжет пропуск к вашему аккаунту Telegram и пришлёт одноразовое приглашение в канал.",
    demo: "Демо: бот здесь имитируется, поэтому кнопка открывает мини-приложение Telegram на примерах. На рабочем сервере она открывает {bot} с этим пропуском.",
    until: "Активен до",
    paid: "Оплачено",
    noEnd: "Без срока",
    keep: "Сохраните ссылку. Это ваш пропуск: здесь можно продлить его или удалить данные после окончания.",
  },
  member: {
    title: "Активен до {date}",
    lifetime: "Пропуск навсегда",
    open: "Открыть в Telegram",
    renew: "Продлить",
  },
  grace: {
    title: "Пропуск закончился {endDate}",
    body: "Доступ сохранится до {accessUntil} ({relative}). Продлите, чтобы остаться в канале.",
    bodyPaused: "Доступ сохранится до {accessUntil} ({relative}).",
  },
  expired: {
    title: "Пропуск закончился",
    body: "Доступ закончился {accessUntil}. Если вы были в канале, бот удалил вас из него. Оплатите снова, чтобы вернуться.",
    bodyNoDate: "Если вы были в канале, бот удалил вас из него. Оплатите снова, чтобы вернуться.",
    bodyPaused: "Доступ закончился {accessUntil}. Если вы были в канале, бот удалил вас из него.",
    bodyNoDatePaused: "Если вы были в канале, бот удалил вас из него.",
  },
  announce: {
    seen: "Платёж виден. Ждём 1 подтверждение.",
    in: "Доступ открыт. Откройте канал в Telegram.",
  },
  newTab: "откроется в новой вкладке",
  kit: {
    eyebrow: "Стайлгайд · Компоненты потока",
    title: "Карточки статуса пропуска",
    lead: "Карточка под заголовком пропуска, когда деньги уже в пути: Платёж виден, Доступ открыт, Активен, Льготный период и Истёк. Пример данных и остановленные часы (19 дек., 20:00 по Алматы); эта страница не обращается к API.",
    back: "Стайлгайд",
    dark: "Тёмная",
    light: "Светлая",
    motion: { full: "Анимация: полная", reduced: "Анимация: уменьшена (?rm=1)" },
    seen: {
      title: "Платёж виден",
      note: "Сплошная карточка. На странице пропуска карточка оплаты сворачивается в неё, а сумма переезжает; содержимое поднимается через 120 мс после начала сворачивания.",
      replay: "Повторить появление",
    },
    in: {
      title: "Доступ открыт",
      note: "Единственная стеклянная карточка-герой на странице. Метка — её единственный золотой текст; сумма остаётся белой.",
      steps: "Момент: 0 мс карточка проявляется · 200 поднимается заголовок · 320 текст · 520 кнопка, затем она получает фокус · 640 факты и строка для экранного диктора.",
      reduced: "При уменьшенной анимации: одно затухание за 150 мс; фокус всё равно переходит.",
      play: "Показать момент",
      period: "Срок пропуска",
      days: "30 дней",
      lifetime: "Навсегда",
    },
    member: {
      title: "Активен",
      note: "Следующий визит: без момента, монета уже открыта. У пропуска навсегда нет даты окончания, поэтому нет кнопки «Продлить».",
      renew: "Здесь «Продлить» пропускает окно оплаты и добавляет 30 дней, поэтому изменившиеся цифры даты прокручиваются.",
    },
    grace: {
      title: "Льготный период",
      note: "Доступ длится до даты окончания плюс льготные дни тарифа.",
      calc: "Закончился {end} · льгота {days} → доступ до {until}",
    },
    expired: {
      title: "Истёк",
      note: "Без живой 3D-монеты: на странице пропуска монета — закрытый хромовый снимок. Платежи и «Удалить мои данные» остаются под карточкой.",
    },
    renewPressed: "На странице пропуска «Продлить» открывает окно продления.",
  },
};

const kk: Strings<typeof en> = {
  seen: {
    title: "Төлеміңіз жолда",
    body: "Желі оны көріп тұр. Қолжетімділік 1 растаудан кейін ашылады, әдетте 2 минут ішінде.",
    bodyRenew: "Желі оны көріп тұр. Жаңа мерзім 1 растаудан кейін қосылады, әдетте 2 минут ішінде.",
    when: "{t} көрінді",
  },
  in: {
    title: "Қосылдыңыз",
    body: "Төлем расталды. Арнаны Telegram-да ашыңыз.",
    button: "Telegram-да ашу",
    joinedBound: "Рұқсатнама Telegram аккаунтыңызға байланған, сондықтан бот осы аккаунтты арнаға кіргізеді.",
    joinedBot: "Ботты ашыңыз: ол рұқсатнаманы Telegram аккаунтыңызға байлап, арнаға бір реттік шақыру жібереді.",
    demo: "Демо: мұнда бот симуляцияланған, сондықтан батырма Telegram мини-қосымшасын үлгі деректермен ашады. Нақты серверде ол осы рұқсатнамамен {bot} ботын ашады.",
    until: "Жарамдылық мерзімі",
    paid: "Төленді",
    noEnd: "Мерзімсіз",
    keep: "Бұл сілтемені сақтаңыз. Ол — сіздің рұқсатнамаңыз: осында ұзартасыз, ал мерзімі біткен соң деректеріңізді жоя аласыз.",
  },
  member: {
    title: "Жарамдылық мерзімі: {date}",
    lifetime: "Мерзімсіз рұқсатнама",
    open: "Telegram-да ашу",
    renew: "Ұзарту",
  },
  grace: {
    title: "Рұқсатнама мерзімі бітті: {endDate}",
    body: "Қолжетімділік әзірге сақталады, мерзімі: {accessUntil} ({relative}). Арнада қалу үшін рұқсатнаманы ұзартыңыз.",
    bodyPaused: "Қолжетімділік әзірге сақталады, мерзімі: {accessUntil} ({relative}).",
  },
  expired: {
    title: "Рұқсатнама аяқталды",
    body: "Қолжетімділік бітті ({accessUntil}). Арнада болсаңыз, бот сізді шығарды. Қайта оралу үшін қайта төлеңіз.",
    bodyNoDate: "Арнада болсаңыз, бот сізді шығарды. Қайта оралу үшін қайта төлеңіз.",
    bodyPaused: "Қолжетімділік бітті ({accessUntil}). Арнада болсаңыз, бот сізді шығарды.",
    bodyNoDatePaused: "Арнада болсаңыз, бот сізді шығарды.",
  },
  announce: {
    seen: "Төлем табылды. 1 растау күтілуде.",
    in: "Қосылдыңыз. Арнаны Telegram-да ашыңыз.",
  },
  newTab: "жаңа қойындыда ашылады",
  kit: {
    eyebrow: "Стиль нұсқаулығы · Ағын компоненттері",
    title: "Рұқсатнама күйінің карточкалары",
    lead: "Ақша жолға шыққан соң рұқсатнама тақырыбының астындағы карточка: Төлем табылды, Қосылдыңыз, Белсенді, Қосымша мерзім және Мерзімі өтті. Үлгі деректер және тоқтатылған сағат (Алматы уақытымен 19 жел., 20:00); бұл бет API-ге сұрау жібермейді.",
    back: "Стиль нұсқаулығы",
    dark: "Қараңғы",
    light: "Жарық",
    motion: { full: "Анимация: толық", reduced: "Анимация: азайтылған (?rm=1)" },
    seen: {
      title: "Төлем табылды",
      note: "Тұтас карточка. Рұқсатнама бетінде төлем карточкасы осыған жиналып, сома орнын ауыстырады; мазмұны жиналу басталғаннан кейін 120 мс өткенде көтеріледі.",
      replay: "Пайда болуын қайталау",
    },
    in: {
      title: "Қосылдыңыз",
      note: "Беттегі жалғыз шыны негізгі карточка. Белгі — ондағы жалғыз алтын мәтін; сома ақ күйінде қалады.",
      steps: "Сәт: 0 мс карточка пайда болады · 200 тақырып көтеріледі · 320 мәтін · 520 батырма, содан кейін фокус соған өтеді · 640 деректер және экран оқитын жол.",
      reduced: "Анимация азайтылса: 150 мс бір ғана ауысу; фокус бәрібір өтеді.",
      play: "Сәтті көрсету",
      period: "Рұқсатнама мерзімі",
      days: "30 күн",
      lifetime: "Мерзімсіз",
    },
    member: {
      title: "Белсенді",
      note: "Кейінгі кіру: сәт ойнатылмайды, монета ашық тұр. Мерзімсіз рұқсатнаманың аяқталу күні жоқ, сондықтан «Ұзарту» да жоқ.",
      renew: "Бұл бетте «Ұзарту» төлем терезесін өткізіп, 30 күн қосады, сондықтан күннің өзгерген цифрлары айналады.",
    },
    grace: {
      title: "Қосымша мерзім",
      note: "Қолжетімділік аяқталу күніне тарифтің қосымша күндері қосылғанға дейін сақталады.",
      calc: "{end} аяқталды · қосымша мерзім {days} → қолжетімділік мерзімі: {until}",
    },
    expired: {
      title: "Мерзімі өтті",
      note: "Тірі 3D монета жоқ: рұқсатнама бетінде монета — жабық хром суреті. Төлемдер мен «Деректерімді жою» карточканың астында қалады.",
    },
    renewPressed: "Рұқсатнама бетінде «Ұзарту» ұзарту терезесін ашады.",
  },
};

export const passStatus = defineDict({ en, ru, kk });

/** The raw tables, for a completeness test (every key in every language). */
export const PASS_STATUS_TABLES = { en, ru, kk } as const;

/**
 * Fills {name} placeholders with elements, keeping the word order of each language:
 *   fillTemplate(t("grace.body"), { accessUntil: <b>20 Dec</b>, relative: <RelativeClock … /> })
 * Unknown names stay as written. Returns React children.
 */
export function fillTemplate(template: string, nodes: Record<string, ReactNode>): ReactNode[] {
  return template.split(/(\{\w+\})/g).map((part, i) => {
    const name = /^\{(\w+)\}$/.exec(part)?.[1];
    return name !== undefined && name in nodes ? createElement(Fragment, { key: i }, nodes[name]) : part;
  });
}

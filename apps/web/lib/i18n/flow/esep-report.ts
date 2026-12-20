// Words of the Esep step loader, the report and the insights (flow spec §6.7, R30, R58; job E2):
// components/dashboard/esep-steps.tsx, esep-report.tsx and esep-insights.tsx.
// EN, RU and KK are complete: `ru` and `kk` are typed as the full English shape, so a missing key is a type error
// and nothing on a Kazakh screen falls back to Russian. Product names stay Latin in every language (Esep, Overpay,
// Kepil); "AI" stays Latin in RU and KK chips, as the spec writes it.
//
// Truth notes:
//   - The server checks every tenge amount in the AI's text and its tax base and tax against the payload
//     (checkEsepNumbers); other numbers, such as counts, are not checked (README, "Esep checks only tenge
//     amounts"). So the chip says "Tenge amounts checked against the ledger", not "numbers".
//   - The AI is paid from Overpay credits, in US cents; nothing here says it is paid in ZEC.
//   - At most two AI calls per draft (runEsepPayload); when none passes, the server's template is shown.
//   - The tax line is computed by code (tax-kz.ts computeTax); the AI only explains it.
//   - The three legal notes are ai-and-tax.md §2 (lib/esep.ts FIXED_NOTES), shown with every report.

import { defineDict, type Strings } from "../core";

const en = {
  steps: {
    /** The loader's top line; the report's meta line starts the same way. {period}: "1–30 Nov 2026". */
    label: "Esep draft · {period}",
    /** Screen readers only: the list of steps. */
    list: "Drafting steps",
    read: "Reading payments",
    convert: "Converting to tenge",
    draft: "Drafting the tax line",
    ready: "Ready",
    /** Screen readers only: each step's state. */
    state: { done: "done", current: "in progress", next: "not started" },
    /** Under the steps while they run. */
    note: "Code has computed the tax already; the AI only writes the explanation. Up to two AI calls, paid from Overpay credits.",
    error: "Esep couldn't write the draft. Try again.",
    retry: "Try again",
    /** One line under the error when the server says why. */
    reasons: {
      credits: "The Overpay credits for AI are used up. Top them up, then try again.",
      spend: "The AI spend limit is reached for now.",
      unavailable: "The AI service didn't answer.",
      rateLimited: "Too many tries. Wait a minute and try again.",
      network: "Can't reach the server. Check your connection.",
      signedOut: "Your sign-in ended. Sign in again.",
    },
  },
  report: {
    /** Screen readers only: the report's region. */
    region: "Esep draft",
    /** {period}: "1–30 Nov 2026", {regime}: the regime label. */
    meta: "Esep draft · {period} · {regime}",
    checked: "Tenge amounts checked against the ledger",
    template: "Template text: the AI service was unavailable",
    sample: "Sample AI answer",
    /** {cost}: "0.0066". The AI is paid from Overpay credits, never in ZEC. */
    cost: "AI cost {cost} USD via Overpay",
    /** The sample answer costs nothing. */
    noCost: "No AI call was made, so no credits were spent",
    tax: {
      label: "Tax to set aside",
      /** {base}, {tax}: "81 712,90 ₸"; {rate}: "4". */
      formula: "{base} × {rate}% = {tax}",
      /** {coin}: "0.2657 TAZ". */
      income: "Income {coin}, each payment valued at its day's rate",
      none: "No tax computed in this mode",
      noneBody: "Ledger only: these are totals. Use them with the regime you file under.",
    },
    highlights: "Highlights",
    flags: "Worth a look",
    next: "Next steps",
    /** ai-and-tax.md §2, shown with every report. */
    legal: {
      guidance: "There is no official guidance on how a sole proprietor records income received in crypto.",
      payment: "Unbacked crypto is not recognised as a means of payment in Kazakhstan (Law on Digital Assets, Art. 12-1(2)).",
      sale: "Selling ZEC later is property income (form 270.00). Esep doesn't compute it.",
    },
    print: "Print or save PDF",
    /** Screen readers: the print link opens a new tab. */
    newTab: "opens in a new tab",
    copy: "Copy text",
    copied: "Copied",
    copyFailed: "Couldn't copy. Select the text and copy it by hand.",
    /** The tax line in the copied text. {tax}, {formula}. */
    copyTax: "Tax to set aside: {tax} ({formula})",
    /**
     * The template (fallback) report, written here from the payload instead of the server's bare template text.
     * {month}: "November 2026" or "1–20 Dec 2026"; {income}: "81 712,90 ₸".
     */
    fallbackHeadline: "{month}: {income} of income",
    /** A template highlight per by_plan row. {plan}: the plan's title or "Kepil fees"; {income}: "66 000 ₸". */
    planLine: "{plan}: {income}",
    /** The template's disclaimer (the server's own words, without its English "AI explanation unavailable"). */
    disclaimer: "Draft for your accountant, not tax advice.",
  },
  insights: {
    title: "Insights you can check",
    lead: "Counted in your browser from what Esep sees, not taken from the AI's text.",
    /** {plan}: the plan's title; {payments} of {total} {noun}. */
    topPlan: "{plan}: {payments} of {total} {noun}",
    /** {renewals} of {payments} {noun}. */
    renewals: "{renewals} of {payments} {noun} were renewals",
    /** {range}: "16–22 Nov". */
    bestWeek: "Best week: {range}",
    /** {income}: "81 713 ₸", {limit}: "1 297 500 ₸". */
    limit: "{income} of the {limit} monthly limit for the self-employed",
    /** "payment" after a count (the plural follows the total). */
    payments: { one: "payment", few: "payments", many: "payments", other: "payments" },
    check: "Check in the ledger",
    /** → /how-it-works#esep, which explains how Esep computes income and tax (not the limit itself). */
    limitLink: "How Esep counts",
    /** Under the renewals card, in place of a link: ledger rows don't mark renewals, so the ledger can't confirm it. */
    renewalsSource: "Counted in “What Esep sees”. The ledger doesn't mark which payments were renewals.",
  },
};

const ru: Strings<typeof en> = {
  steps: {
    label: "Черновик Esep · {period}",
    list: "Шаги черновика",
    read: "Читаем платежи",
    convert: "Переводим в тенге",
    draft: "Составляем налоговую строку",
    ready: "Готово",
    state: { done: "готово", current: "выполняется", next: "ещё не начат" },
    note: "Налог уже посчитала программа; ИИ только пишет пояснение. Не больше двух обращений к ИИ, оплата из кредитов Overpay.",
    error: "Esep не смог составить черновик. Попробуйте ещё раз.",
    retry: "Попробовать снова",
    reasons: {
      credits: "Кредиты Overpay на ИИ закончились. Пополните их и попробуйте снова.",
      spend: "Лимит расходов на ИИ пока исчерпан.",
      unavailable: "ИИ-сервис не ответил.",
      rateLimited: "Слишком много попыток. Подождите минуту и попробуйте снова.",
      network: "Сервер недоступен. Проверьте подключение.",
      signedOut: "Сеанс закончился. Войдите снова.",
    },
  },
  report: {
    region: "Черновик Esep",
    meta: "Черновик Esep · {period} · {regime}",
    checked: "Суммы в тенге сверены с журналом",
    template: "Шаблонный текст: AI-сервис был недоступен",
    sample: "Пример ответа AI",
    cost: "Стоимость AI {cost} USD через Overpay",
    noCost: "К ИИ не обращались, кредиты не потрачены",
    tax: {
      label: "Отложить на налог",
      formula: "{base} × {rate}% = {tax}",
      income: "Доход {coin}, каждый платёж оценён по курсу своего дня",
      none: "В этом режиме налог не считается",
      noneBody: "Только учёт: это итоги. Используйте их с режимом, по которому вы отчитываетесь.",
    },
    highlights: "Главное",
    flags: "Обратите внимание",
    next: "Что сделать дальше",
    legal: {
      guidance: "Официальных разъяснений, как ИП учитывать доход в криптовалюте, нет.",
      payment: "Необеспеченная криптовалюта не признаётся средством платежа в Казахстане (Закон о цифровых активах, ст. 12-1 п. 2).",
      sale: "Продажа ZEC позже — имущественный доход (форма 270.00). Esep его не считает.",
    },
    print: "Печать или PDF",
    newTab: "откроется в новой вкладке",
    copy: "Скопировать текст",
    copied: "Скопировано",
    copyFailed: "Не получилось скопировать. Выделите текст и скопируйте вручную.",
    copyTax: "Отложить на налог: {tax} ({formula})",
    fallbackHeadline: "{month}: доход {income}",
    planLine: "{plan}: {income}",
    disclaimer: "Черновик для бухгалтера, не налоговая консультация.",
  },
  insights: {
    title: "Выводы, которые можно проверить",
    lead: "Посчитано в вашем браузере из того, что видит Esep, а не взято из текста ИИ.",
    topPlan: "{plan}: {payments} из {total} {noun}",
    renewals: "{renewals} из {payments} {noun} — продления",
    bestWeek: "Лучшая неделя: {range}",
    limit: "{income} из месячного лимита {limit} для самозанятых",
    payments: { one: "платежа", few: "платежей", many: "платежей", other: "платежей" },
    check: "Проверить в журнале",
    limitLink: "Как считает Esep",
    renewalsSource: "Посчитано в «Что видит Esep». Журнал не отмечает, какие платежи — продления.",
  },
};

const kk: Strings<typeof en> = {
  steps: {
    label: "Esep жобасы · {period}",
    list: "Жоба қадамдары",
    read: "Төлемдерді оқып жатыр",
    convert: "Теңгеге аударып жатыр",
    draft: "Салық жолын жазып жатыр",
    ready: "Дайын",
    state: { done: "дайын", current: "орындалуда", next: "әлі басталған жоқ" },
    note: "Салықты бағдарлама есептеп қойды; ЖИ тек түсіндірмесін жазады. ЖИ-ге ең көбі екі сұрау, ақысы Overpay кредиттерінен.",
    error: "Esep жобаны жаза алмады. Қайталап көріңіз.",
    retry: "Қайталау",
    reasons: {
      credits: "ЖИ-ге арналған Overpay кредиттері таусылды. Толтырып, қайталап көріңіз.",
      spend: "ЖИ шығынының шегіне әзірге жеттіңіз.",
      unavailable: "ЖИ қызметі жауап бермеді.",
      rateLimited: "Тым көп әрекет. Бір минут күтіп, қайталаңыз.",
      network: "Серверге қосылу мүмкін емес. Интернетті тексеріңіз.",
      signedOut: "Сеанс аяқталды. Қайта кіріңіз.",
    },
  },
  report: {
    region: "Esep жобасы",
    meta: "Esep жобасы · {period} · {regime}",
    checked: "Теңге сомалары тізіліммен салыстырылды",
    template: "Үлгі мәтін: ЖИ қызметі қолжетімсіз болды",
    sample: "ЖИ жауабының үлгісі",
    cost: "ЖИ құны {cost} USD, Overpay арқылы",
    noCost: "ЖИ-ге сұрау жіберілмеді, кредит жұмсалған жоқ",
    tax: {
      label: "Салыққа қалдыру",
      formula: "{base} × {rate}% = {tax}",
      income: "Табыс {coin}, әр төлем өз күнінің бағамымен бағаланды",
      none: "Бұл режимде салық есептелмейді",
      noneBody: "Тек есеп: бұл қорытындылар. Оларды өзіңіз есеп беретін режиммен пайдаланыңыз.",
    },
    highlights: "Негізгісі",
    flags: "Назар аударыңыз",
    next: "Келесі қадамдар",
    legal: {
      guidance: "ЖК криптовалютамен алынған табысты қалай есепке алатыны туралы ресми түсіндірме жоқ.",
      payment: "Қамтамасыз етілмеген криптовалюта Қазақстанда төлем құралы ретінде танылмайды (Цифрлық активтер туралы заң, 12-1-бап, 2-тармақ).",
      sale: "ZEC-ті кейін сату — мүліктік табыс (270.00 нысаны). Esep оны есептемейді.",
    },
    print: "Басып шығару немесе PDF",
    newTab: "жаңа қойындыда ашылады",
    copy: "Мәтінді көшіру",
    copied: "Көшірілді",
    copyFailed: "Көшіру мүмкін болмады. Мәтінді белгілеп, қолмен көшіріңіз.",
    copyTax: "Салыққа қалдыру: {tax} ({formula})",
    fallbackHeadline: "{month}: табыс {income}",
    planLine: "{plan}: {income}",
    disclaimer: "Бухгалтерге арналған жоба, салық кеңесі емес.",
  },
  insights: {
    title: "Тексеруге болатын қорытындылар",
    lead: "ЖИ мәтінінен емес, Esep көретін деректерден браузеріңізде есептелді.",
    topPlan: "{plan}: {total} {noun} ішінен {payments}",
    renewals: "{payments} {noun} ішінен {renewals} — ұзарту",
    bestWeek: "Ең табысты апта: {range}",
    limit: "Өзін-өзі жұмыспен қамтығандардың айлық шегі {limit}, табыс {income}",
    /** The genitive before «ішінен» ("out of"). */
    payments: { one: "төлемнің", few: "төлемнің", many: "төлемнің", other: "төлемнің" },
    check: "Тізілімнен тексеру",
    limitLink: "Esep қалай есептейді",
    renewalsSource: "«Esep нені көреді» бөлімінде есептелді. Тізілім қай төлемнің ұзарту екенін белгілемейді.",
  },
};

export const esepReport = defineDict({ en, ru, kk });

// Words of the Esep controls and "What Esep sees" (flow spec §6.7, R30; job E1):
// components/dashboard/esep-controls.tsx and components/dashboard/payload-tree.tsx.
// EN, RU and KK are complete: `ru` and `kk` are typed as the full English shape, so a missing key is a type error
// and nothing on a Kazakh screen falls back to Russian. Product names stay Latin in every language (Esep, Kepil).
//
// The regime labels are packages/core/src/tax-kz.ts REGIMES[id].label word for word (the server sends the same
// label in the payload, in the report language). The "Never sent to the AI" chips are not here: they are
// privacy.parties.ai.never.* from lib/i18n/content.ts, read through whoSeesCopy (lib/i18n/flow/trays.ts carries
// their Kazakh), so this page and the privacy page can never disagree.
//
// Truth notes:
//   - active_members_end is counted by the server at the moment of the request (passes giving access now), not at
//     the end of the period, so the row says "now".
//   - computed.payments counts pass payments only; Kepil fees and other income are their own rows.
//   - The payment rows are capped at 200 by the server; past that only the totals go to the AI (`capped`).

import { defineDict, type Strings } from "../core";

const en = {
  /** Full month names for the month select, January first. */
  months: "January February March April May June July August September October November December",
  controls: {
    /** Screen readers only: the controls card's heading. */
    title: "Draft settings",
    month: "Month",
    /** The current month runs to today. {month}: "December 2026", {date}: "20 Dec". */
    monthSoFar: "{month} · to {date}",
    regime: "Tax regime",
    regimes: {
      self_employed: "Self-employed (4%)",
      simplified: "Sole proprietor, simplified declaration 910 (4%)",
      general: "Ledger only, no tax",
    },
    /** One line under the regime control about the chosen regime. {limit}: "1 297 500 ₸". */
    regimeHint: {
      self_employed: "Income limit {limit} a month",
      simplified: "Form 910.00, filed twice a year",
      general: "Totals only: no tax is computed",
    },
    lang: "Report language",
    draft: "Draft with Esep",
    noIncome: "No income in this month, so there's nothing to draft.",
  },
  tree: {
    title: "What Esep sees",
    lead: "These numbers are what the AI gets for this draft. Code computes the tax first; the AI only explains it.",
    show: "Show",
    hide: "Hide",
    /** The heading's toggle on a phone, for screen readers. */
    toggle: "What Esep sees: show or hide",
    /** While a new month, regime or language loads. */
    updating: "Updating…",
    period: "Period",
    /** The payload's timezone "Asia/Almaty" (Kazakhstan has one zone, UTC+5, since March 2024). */
    almaty: "Almaty time, UTC+5",
    network: "Network",
    networks: { testnet: "Testnet", mainnet: "Mainnet" },
    valuation: "Valuation",
    valuationText: "ZEC/USD from CoinGecko × USD/KZT from the National Bank of Kazakhstan, on each payment's day",
    regime: "Regime",
    /** {rate}: "4". */
    rate: "{rate}% of income",
    noRate: "No tax rate",
    /** {limit}: "1 297 500 ₸". */
    limit: "limit {limit} a month",
    totals: {
      title: "Totals",
      income: "Income",
      /** {unit}: TAZ on testnet, ZEC on mainnet. */
      incomeCoin: "Income in {unit}",
      tax: "Tax",
      payments: "Pass payments",
      newPasses: "New passes",
      renewals: "Renewals",
      active: "Active members now",
      other: "Other income",
      fees: "Kepil fees",
      flags: "Flags",
      noFlags: "None",
    },
    flags: {
      stale_rate: "Last known rate used",
      testnet_valuation: "Testnet: TAZ has no real value",
      self_employed_limit_exceeded: "Over the self-employed monthly limit",
      ip910_limit_exceeded: "Over the 910 yearly limit",
    },
    byPlan: {
      title: "By plan",
      plan: "Plan",
      payments: "Payments",
      income: "Income",
      /** {price}: "2 000 ₸". */
      each: "{price} each",
    },
    byWeek: {
      title: "By week",
      week: "Week",
      income: "Income",
    },
    rows: {
      title: "Payments",
      date: "Date",
      plan: "Source",
      amount: "Amount",
      renewal: "Renewal",
      capped: "More than 200 payments: only the totals above are sent, not the rows.",
    },
    /** Names the server sends in English, shown in the reader's language. */
    names: {
      kepilFees: "Kepil fees",
      kepilFee: "Kepil fee",
      other: "Other income",
      pass: "Pass",
    },
    none: "Nothing in this period",
    count: {
      rows: { one: "{n} row", few: "{n} rows", many: "{n} rows", other: "{n} rows" },
      plans: { one: "{n} plan", few: "{n} plans", many: "{n} plans", other: "{n} plans" },
      weeks: { one: "{n} week", few: "{n} weeks", many: "{n} weeks", other: "{n} weeks" },
    },
    never: "Never sent to the AI:",
  },
};

const ru: Strings<typeof en> = {
  months: "Январь Февраль Март Апрель Май Июнь Июль Август Сентябрь Октябрь Ноябрь Декабрь",
  controls: {
    title: "Настройки черновика",
    month: "Месяц",
    monthSoFar: "{month} · по {date}",
    regime: "Налоговый режим",
    regimes: {
      self_employed: "Самозанятый (4%)",
      simplified: "ИП, упрощённая декларация 910 (4%)",
      general: "Только учёт, без налога",
    },
    regimeHint: {
      self_employed: "Лимит дохода {limit} в месяц",
      simplified: "Форма 910.00, сдаётся дважды в год",
      general: "Только итоги: налог не считается",
    },
    lang: "Язык отчёта",
    draft: "Составить черновик",
    noIncome: "В этом месяце дохода нет — черновик не нужен.",
  },
  tree: {
    title: "Что видит Esep",
    lead: "Эти цифры получает ИИ для черновика. Налог сначала считает программа; ИИ только объясняет его.",
    show: "Показать",
    hide: "Скрыть",
    toggle: "Что видит Esep: показать или скрыть",
    updating: "Обновляем…",
    period: "Период",
    almaty: "Время Алматы, UTC+5",
    network: "Сеть",
    networks: { testnet: "Тестовая сеть", mainnet: "Основная сеть" },
    valuation: "Оценка",
    valuationText: "ZEC/USD — CoinGecko, USD/KZT — Нацбанк РК, по курсу дня каждого платежа",
    regime: "Режим",
    rate: "{rate}% от дохода",
    noRate: "Без ставки налога",
    limit: "лимит {limit} в месяц",
    totals: {
      title: "Итоги",
      income: "Доход",
      incomeCoin: "Доход в {unit}",
      tax: "Налог",
      payments: "Оплаты пропусков",
      newPasses: "Новые пропуски",
      renewals: "Продления",
      active: "Активных подписчиков сейчас",
      other: "Прочий доход",
      fees: "Комиссии Kepil",
      flags: "Отметки",
      noFlags: "Нет",
    },
    flags: {
      stale_rate: "Взят последний известный курс",
      testnet_valuation: "Тестовая сеть: у TAZ нет реальной цены",
      self_employed_limit_exceeded: "Превышен месячный лимит самозанятого",
      ip910_limit_exceeded: "Превышен годовой лимит 910",
    },
    byPlan: {
      title: "По тарифам",
      plan: "Тариф",
      payments: "Платежи",
      income: "Доход",
      each: "{price} за пропуск",
    },
    byWeek: {
      title: "По неделям",
      week: "Неделя",
      income: "Доход",
    },
    rows: {
      title: "Платежи",
      date: "Дата",
      plan: "Источник",
      amount: "Сумма",
      renewal: "Продление",
      capped: "Платежей больше 200: отправляются только итоги выше, без строк.",
    },
    names: {
      kepilFees: "Комиссии Kepil",
      kepilFee: "Комиссия Kepil",
      other: "Прочий доход",
      pass: "Пропуск",
    },
    none: "За этот период ничего нет",
    count: {
      rows: { one: "{n} строка", few: "{n} строки", many: "{n} строк", other: "{n} строки" },
      plans: { one: "{n} тариф", few: "{n} тарифа", many: "{n} тарифов", other: "{n} тарифа" },
      weeks: { one: "{n} неделя", few: "{n} недели", many: "{n} недель", other: "{n} недели" },
    },
    never: "Никогда не отправляется в ИИ:",
  },
};

const kk: Strings<typeof en> = {
  months: "Қаңтар Ақпан Наурыз Сәуір Мамыр Маусым Шілде Тамыз Қыркүйек Қазан Қараша Желтоқсан",
  controls: {
    title: "Жоба баптаулары",
    month: "Ай",
    monthSoFar: "{month} · {date} дейін",
    regime: "Салық режимі",
    regimes: {
      self_employed: "Өзін-өзі жұмыспен қамтыған (4%)",
      simplified: "ЖК, оңайлатылған декларация 910 (4%)",
      general: "Тек есеп, салықсыз",
    },
    regimeHint: {
      self_employed: "Табыс шегі айына {limit}",
      simplified: "910.00 нысаны, жылына екі рет тапсырылады",
      general: "Тек қорытынды: салық есептелмейді",
    },
    lang: "Есеп тілі",
    draft: "Esep жобасын жасау",
    noIncome: "Бұл айда табыс жоқ, сондықтан жоба жасаудың қажеті жоқ.",
  },
  tree: {
    title: "Esep нені көреді",
    lead: "Бұл жоба үшін ЖИ осы сандарды алады. Салықты алдымен бағдарлама есептейді; ЖИ тек түсіндіреді.",
    show: "Көрсету",
    hide: "Жасыру",
    toggle: "Esep нені көреді: көрсету не жасыру",
    updating: "Жаңартылуда…",
    period: "Кезең",
    almaty: "Алматы уақыты, UTC+5",
    network: "Желі",
    networks: { testnet: "Тестілік желі", mainnet: "Негізгі желі" },
    valuation: "Бағалау",
    valuationText: "ZEC/USD — CoinGecko, USD/KZT — ҚР Ұлттық банкі, әр төлем күнінің бағамымен",
    regime: "Режим",
    rate: "табыстың {rate}%",
    noRate: "Салық мөлшерлемесі жоқ",
    limit: "айына {limit} шегі",
    totals: {
      title: "Қорытынды",
      income: "Табыс",
      incomeCoin: "{unit} түріндегі табыс",
      tax: "Салық",
      payments: "Рұқсатнама төлемдері",
      newPasses: "Жаңа рұқсатнамалар",
      renewals: "Ұзартулар",
      active: "Қазір белсенді мүшелер",
      other: "Басқа табыс",
      fees: "Kepil комиссиялары",
      flags: "Белгілер",
      noFlags: "Жоқ",
    },
    flags: {
      stale_rate: "Соңғы белгілі бағам алынды",
      testnet_valuation: "Тестілік желі: TAZ-тың нақты құны жоқ",
      self_employed_limit_exceeded: "Өзін-өзі жұмыспен қамтығандардың айлық шегінен асты",
      ip910_limit_exceeded: "910 жылдық шегінен асты",
    },
    byPlan: {
      title: "Тарифтер бойынша",
      plan: "Тариф",
      payments: "Төлемдер",
      income: "Табыс",
      each: "Бір рұқсатнама {price}",
    },
    byWeek: {
      title: "Апталар бойынша",
      week: "Апта",
      income: "Табыс",
    },
    rows: {
      title: "Төлемдер",
      date: "Күні",
      plan: "Көзі",
      amount: "Сома",
      renewal: "Ұзарту",
      capped: "Төлемдер 200-ден көп: жолдар емес, тек жоғарыдағы қорытынды жіберіледі.",
    },
    names: {
      kepilFees: "Kepil комиссиялары",
      kepilFee: "Kepil комиссиясы",
      other: "Басқа табыс",
      pass: "Рұқсатнама",
    },
    none: "Бұл кезеңде ештеңе жоқ",
    count: {
      rows: { one: "{n} жол", few: "{n} жол", many: "{n} жол", other: "{n} жол" },
      plans: { one: "{n} тариф", few: "{n} тариф", many: "{n} тариф", other: "{n} тариф" },
      weeks: { one: "{n} апта", few: "{n} апта", many: "{n} апта", other: "{n} апта" },
    },
    never: "ЖИ-ге ешқашан жіберілмейді:",
  },
};

export const esepInput = defineDict({ en, ru, kk });

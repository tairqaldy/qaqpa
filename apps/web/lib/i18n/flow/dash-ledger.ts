// Words of the creator's ledger (flow spec §6.5, §7.2, R33; job B4): components/dashboard/ledger-page.tsx,
// ledger-table.tsx, ledger-row.tsx, receipt-sheet.tsx and latest-payments.tsx. EN, RU and KK are complete: `ru` and
// `kk` are typed as the full English shape, so a missing key is a type error and nothing on a Kazakh screen falls
// back to Russian. Product and network names stay Latin (Kepil, Ironwood, CoinGecko, ZEC, TAZ).
// The wave-2 words (the pool column, the t-addr mark and its hint, the export menu) stay in lib/i18n/ledger.ts.
// Facts behind the copy: packages/core/src/ledger.ts (ledgerRows: a pass is valued at its day's rate, ZEC/USD from
// CoinGecko times USD/KZT from the National Bank; a stale rate is the last known one; a Kepil fee has no transaction
// of its own, so no pool), docs/privacy.md (the ledger holds amounts and dates, no addresses or Telegram ids).

import { defineDict, type Strings } from "../core";

const en = {
  /** The line under the page title. */
  sub: "Every payment and Kepil fee, valued in tenge at the day's rate, with the pool it arrived in. Amounts and dates only.",
  filters: {
    period: "Period",
    source: "Source",
    thisMonth: "This month",
    lastMonth: "Last month",
    custom: "Custom",
    from: "From",
    to: "To",
    all: "All",
    passes: "Passes",
    fees: "Kepil fees",
    /** Under the date inputs when the start is after the end. */
    badRange: "The start date is after the end date.",
    /** The plan filter's chip (?plan=, from Esep's top-plan insight). {plan}: the plan's title. */
    plan: "Plan: {plan}",
    /** The chip's remove button, for screen readers and as its tooltip. */
    clearPlan: "Show every plan, not only {plan}",
    /** The renewals filter's chip (?renewal=1, from Esep's renewals insight): pass payments that extended a pass. */
    renewals: "Renewals",
    clearRenewals: "Show every payment, not only renewals",
  },
  /** {count} is the plural phrase below. */
  totals: "{count} · {kzt} · {zec}",
  /** Plural forms by CLDR category (EN uses one and other). */
  payments: { one: "{n} payment", few: "{n} payments", many: "{n} payments", other: "{n} payments" },
  day: {
    today: "Today",
    yesterday: "Yesterday",
    /** Read before a day's total by screen readers. */
    total: "Total for the day",
  },
  row: {
    pass: "Pass #{n} · {plan}",
    passNoPlan: "Pass #{n}",
    fee: "Kepil #{id} fee",
    other: "Other income",
    /** {pool} is the pool's name, capitalised ("Ironwood"). */
    pool: "{pool} pool",
    /** A Kepil fee is kept from a release: no transaction, so no pool. */
    noPool: "no pool",
    noPoolHint: "A Kepil fee is kept from a release, so it has no transaction or pool of its own.",
    /** A Kepil fee row's place for the pool: the fee is kept when Kepil releases a deal (with noPoolHint as its title). */
    feeKept: "kept at release",
    /** The t-address mark's tooltip (lib/i18n/ledger.ts table.transparentHint, the same words, KK without the English term). */
    transparentHint: "Paid from a transparent address: the sender's address and the amount it moved are public on the chain. The payment still counts.",
    simulated: "Simulated",
    seen: "Seen",
    /** {date}: "19 Dec". */
    rateFrom: "Rate from {date}",
    open: "Open the receipt",
  },
  receipt: {
    title: "Payment",
    rows: {
      when: "Date and time",
      source: "Source",
      plan: "Plan",
      pass: "Pass",
      deal: "Deal",
      /** The exact amount to the zatoshi; the figure above it is rounded to 4 decimals. */
      amount: "Exact amount",
      value: "Value",
      rate: "Rate used",
      pool: "Pool",
      paidFrom: "Paid from",
      confirmations: "Confirmations",
      simulated: "Simulated",
    },
    source: {
      pass: "Pass payment",
      deal_fee: "Kepil fee",
      other: "Other income",
    },
    passNo: "#{n}",
    dealNo: "Kepil #{id}",
    /** {zecUsd}, {usdKzt}, {date}. */
    rate: "1 ZEC = {zecUsd} USD · 1 USD = {usdKzt} · {date}",
    noPool: "None: a Kepil fee has no transaction of its own",
    shielded: "A shielded balance",
    transparent: "A transparent address",
    simulatedYes: "Yes: a demo payment, no money moved",
    footer: "Valued at the rate of the payment's day: ZEC/USD from CoinGecko, USD/KZT from the National Bank of Kazakhstan.",
    stale: "The day's rate wasn't available; the last known rate was used.",
    testnet: "Testnet: TAZ has no market value; it is valued at the ZEC rate for practice.",
    /** Under the receipt from 768 px, where the arrow keys work. */
    keys: "↑ ↓ move to the next or previous payment",
    prev: "Previous payment",
    next: "Next payment",
    /** Read when the arrow keys open another payment. {title}: the payment's title. */
    moved: "Showing {title}",
  },
  empty: {
    /** {month}: "December" (with the year when it isn't this year). */
    month: "No payments in {month}",
    period: "No payments in this period",
    body: "Share your join link and payments show up here as they arrive.",
    copy: "Copy join link",
    copied: "Copied",
    copiedSaid: "Join link copied",
    /** No plan of the creator's own yet, so no join link to copy. */
    newPlan: "Create a plan",
    allTime: "Show all time",
    /** The source filter hides every row of the period. */
    filtered: "Nothing under this filter",
    filteredBody: { one: "{n} other payment in this period.", few: "{n} other payments in this period.", many: "{n} other payments in this period.", other: "{n} other payments in this period." },
    showAll: "Show all",
  },
  latest: {
    title: "Latest payments",
    all: "See all",
    none: "No payments yet. They show up here as they arrive.",
  },
  months: "January February March April May June July August September October November December",
};

const ru: Strings<typeof en> = {
  sub: "Каждый платёж и комиссия Kepil в тенге по курсу дня, с пулом, в который пришли деньги. Только суммы и даты.",
  filters: {
    period: "Период",
    source: "Источник",
    thisMonth: "Этот месяц",
    lastMonth: "Прошлый месяц",
    custom: "Свой период",
    from: "С",
    to: "По",
    all: "Все",
    passes: "Пропуски",
    fees: "Комиссии Kepil",
    badRange: "Дата начала позже даты конца.",
    plan: "Тариф: {plan}",
    clearPlan: "Показать все тарифы, не только {plan}",
    renewals: "Продления",
    clearRenewals: "Показать все платежи, не только продления",
  },
  totals: "{count} · {kzt} · {zec}",
  payments: { one: "{n} платёж", few: "{n} платежа", many: "{n} платежей", other: "{n} платежа" },
  day: {
    today: "Сегодня",
    yesterday: "Вчера",
    total: "Итого за день",
  },
  row: {
    pass: "Пропуск №{n} · {plan}",
    passNoPlan: "Пропуск №{n}",
    fee: "Комиссия Kepil №{id}",
    other: "Другой доход",
    pool: "пул {pool}",
    noPool: "без пула",
    noPoolHint: "Комиссия Kepil удерживается при выплате, поэтому у неё нет своей транзакции и пула.",
    feeKept: "удержана при выплате",
    transparentHint: "Оплачено с прозрачного адреса: адрес отправителя и переведённая сумма видны в блокчейне. Платёж всё равно засчитан.",
    simulated: "Симуляция",
    seen: "Виден",
    rateFrom: "Курс за {date}",
    open: "Открыть квитанцию",
  },
  receipt: {
    title: "Платёж",
    rows: {
      when: "Дата и время",
      source: "Источник",
      plan: "Тариф",
      pass: "Пропуск",
      deal: "Сделка",
      amount: "Точная сумма",
      value: "Стоимость",
      rate: "Курс",
      pool: "Пул",
      paidFrom: "Оплачено с",
      confirmations: "Подтверждения",
      simulated: "Симуляция",
    },
    source: {
      pass: "Оплата пропуска",
      deal_fee: "Комиссия Kepil",
      other: "Другой доход",
    },
    passNo: "№{n}",
    dealNo: "Kepil №{id}",
    rate: "1 ZEC = {zecUsd} USD · 1 USD = {usdKzt} · {date}",
    noPool: "Нет: у комиссии Kepil нет своей транзакции",
    shielded: "Экранированного баланса",
    transparent: "Прозрачного адреса",
    simulatedYes: "Да: демо-платёж, деньги не двигались",
    footer: "Оценка по курсу дня платежа: ZEC/USD — CoinGecko, USD/KZT — Нацбанк РК.",
    stale: "Курса за этот день не было; взят последний известный.",
    testnet: "Тестнет: у TAZ нет рыночной цены, он оценён по курсу ZEC для практики.",
    keys: "↑ ↓ — следующий или предыдущий платёж",
    prev: "Предыдущий платёж",
    next: "Следующий платёж",
    moved: "Открыт: {title}",
  },
  empty: {
    month: "Нет платежей за {month}",
    period: "Нет платежей за этот период",
    body: "Поделитесь ссылкой на вступление — платежи появятся здесь, как только придут.",
    copy: "Скопировать ссылку",
    copied: "Скопировано",
    copiedSaid: "Ссылка скопирована",
    newPlan: "Создать тариф",
    allTime: "Показать за всё время",
    filtered: "Под этот фильтр ничего не подходит",
    filteredBody: { one: "Других платежей за период: {n}.", few: "Других платежей за период: {n}.", many: "Других платежей за период: {n}.", other: "Других платежей за период: {n}." },
    showAll: "Показать все",
  },
  latest: {
    title: "Последние платежи",
    all: "Все платежи",
    none: "Платежей пока нет. Они появятся здесь, как только придут.",
  },
  months: "январь февраль март апрель май июнь июль август сентябрь октябрь ноябрь декабрь",
};

const kk: Strings<typeof en> = {
  sub: "Әр төлем мен Kepil комиссиясы күн бағамы бойынша теңгемен, ақша түскен пулмен бірге. Тек сомалар мен күндер.",
  filters: {
    period: "Кезең",
    source: "Көзі",
    thisMonth: "Осы ай",
    lastMonth: "Өткен ай",
    custom: "Өз кезеңі",
    from: "Басы",
    to: "Соңы",
    all: "Барлығы",
    passes: "Рұқсатнамалар",
    fees: "Kepil комиссиялары",
    badRange: "Басталу күні аяқталу күнінен кейін тұр.",
    plan: "Тариф: {plan}",
    clearPlan: "Тек {plan} емес, барлық тарифті көрсету",
    renewals: "Ұзартулар", // KK: proofread
    clearRenewals: "Тек ұзартуларды емес, барлық төлемді көрсету", // KK: proofread
  },
  totals: "{count} · {kzt} · {zec}",
  payments: { one: "{n} төлем", few: "{n} төлем", many: "{n} төлем", other: "{n} төлем" },
  day: {
    today: "Бүгін",
    yesterday: "Кеше",
    total: "Күн бойынша барлығы",
  },
  row: {
    pass: "Рұқсатнама №{n} · {plan}",
    passNoPlan: "Рұқсатнама №{n}",
    fee: "Kepil №{id} комиссиясы",
    other: "Басқа табыс",
    pool: "{pool} пулы",
    noPool: "пулсыз",
    noPoolHint: "Kepil комиссиясы төлем кезінде ұсталады, сондықтан оның өз транзакциясы да, пулы да жоқ.",
    feeKept: "төлем кезінде ұсталды",
    transparentHint: "Ашық мекенжайдан төленген: жіберушінің мекенжайы мен аударған сомасы блокчейнде көрінеді. Төлем бәрібір есептелді.",
    simulated: "Симуляция",
    seen: "Табылды",
    rateFrom: "{date} бағамы",
    open: "Түбіртекті ашу",
  },
  receipt: {
    title: "Төлем",
    rows: {
      when: "Күні мен уақыты",
      source: "Көзі",
      plan: "Тариф",
      pass: "Рұқсатнама",
      deal: "Мәміле",
      amount: "Нақты сома",
      value: "Құны",
      rate: "Қолданылған бағам",
      pool: "Пул",
      paidFrom: "Қайдан төленді",
      confirmations: "Растаулар",
      simulated: "Симуляция",
    },
    source: {
      pass: "Рұқсатнама төлемі",
      deal_fee: "Kepil комиссиясы",
      other: "Басқа табыс",
    },
    passNo: "№{n}",
    dealNo: "Kepil №{id}",
    rate: "1 ZEC = {zecUsd} USD · 1 USD = {usdKzt} · {date}",
    noPool: "Жоқ: Kepil комиссиясының өз транзакциясы жоқ",
    shielded: "Экрандалған баланстан",
    transparent: "Ашық мекенжайдан",
    simulatedYes: "Иә: демо төлем, ақша қозғалған жоқ",
    footer: "Төлем күнінің бағамымен бағаланды: ZEC/USD — CoinGecko, USD/KZT — Қазақстан Ұлттық Банкі.",
    stale: "Сол күннің бағамы болмады; соңғы белгілі бағам алынды.",
    testnet: "Тестілік желі: TAZ-тың нарықтық құны жоқ, ол жаттығу үшін ZEC бағамымен бағаланды.",
    keys: "↑ ↓ — келесі немесе алдыңғы төлем",
    prev: "Алдыңғы төлем",
    next: "Келесі төлем",
    moved: "Ашылды: {title}",
  },
  empty: {
    month: "{month} айында төлем жоқ",
    period: "Бұл кезеңде төлем жоқ",
    body: "Кіру сілтемесімен бөлісіңіз: төлемдер келген бойда осында көрінеді.",
    copy: "Кіру сілтемесін көшіру",
    copied: "Көшірілді",
    copiedSaid: "Кіру сілтемесі көшірілді",
    newPlan: "Тариф жасау",
    allTime: "Барлық уақыт",
    filtered: "Бұл сүзгіге ештеңе сәйкес келмейді",
    filteredBody: { one: "Кезеңдегі басқа төлемдер: {n}.", few: "Кезеңдегі басқа төлемдер: {n}.", many: "Кезеңдегі басқа төлемдер: {n}.", other: "Кезеңдегі басқа төлемдер: {n}." },
    showAll: "Барлығын көрсету",
  },
  latest: {
    title: "Соңғы төлемдер",
    all: "Барлығы",
    none: "Әзірге төлем жоқ. Олар келген бойда осында көрінеді.",
  },
  months: "қаңтар ақпан наурыз сәуір мамыр маусым шілде тамыз қыркүйек қазан қараша желтоқсан",
};

export const dashLedger = defineDict({ en, ru, kk });

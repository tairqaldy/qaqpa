// The "landing/esep" namespace: section 07, Esep, the tax draft and what the AI is sent (.loop/web/landing-spec.md §8.1).
// EN and RU are complete. KK is complete; its body text is a draft until Amina proofreads it (open item O6).
//
// The section fills the numbers: {n} payments, {more} rows, {income}, {tax}, {limit} (tenge through formatKzt), {rate}
// ("4%"), {min} and {max} (the 910 range). RU and KK plural forms are written for the sample's numbers (196, 193).
// Ledger only reserves the rate and tax rows' room and fills it with noTaxRows, so the card keeps one height.
//
// Every fact here is what the code does (checked 20 Dec):
// - packages/core/src/esep.ts: each payment is valued at its day's rate and the tax is computed in code; an AI model,
//   called through Overpay (openai/gpt-5-mini by default), only writes the explanation. The server checks the tenge
//   amounts in the explanation and its tax base and tax against the code (checkEsepNumbers); a number without a tenge
//   marker is not checked (README §7), so the lead names exactly those two: tenge figures and the tax.
// - buildEsepPayload sends the period, the regime and rate, the month's totals, income by plan and by week, and per-payment
//   rows (date, plan name, ZEC, tenge) only when the period has 200 rows or fewer (MAX_ROWS; docs/privacy.md). The
//   sample month therefore has 196 payments, not the spec's 206: with 206 no row would be sent, and the card would be
//   false. Never addresses, transaction IDs, Telegram accounts, pass numbers or memos (labels.ts, the AI card).
// - packages/core/src/tax-kz.ts: form 910 is 4% (the local council sets 2–6%), filed on form 910.00 twice a year;
//   self-employed is 4% with a monthly limit of 1 297 500 ₸ and is UNVERIFIED for crypto income; the general regime
//   is "Ledger only, no tax". In ledger only Esep still writes the report, so its note says no tax is worked out,
//   not that nothing is drafted.
// - The run log (docs/api-examples/overpay-live-runs.json) holds 16 live Overpay calls from 19 Dec: 14 Esep reports
//   (12 passed the number check, in Russian and English; README §2 "14 Esep reports") and 2 deal-terms drafts. The link
//   says so and that it opens raw JSON, not a formatted report.
// - The dashboard shows the exact JSON before anything is sent (README §2, "What the AI sees").
// - The disclaimer follows TAX_NOTES[0] in tax-kz.ts: no official guidance on how a sole proprietor records crypto income.
// The AI's cost is paid from Overpay credits. None of the banned words of §1.9.
// - Esep for hire (the hire* keys, the Overpay challenge product, /esep) follows README §2 item 4 and "Overpay challenge":
//   a CSV of received ZEC (up to 500 rows within 31 days), 0.001 (DEFAULT_REPORT_PRICE_ZAT) to the order's own shielded
//   address, the report at a private link, rows and report deleted 7 days after the report; order no. 1's AI call cost
//   0.77 ¢ (lib/proof.ts), each call's spend capped at 5 ¢ by default (OVERPAY_MAX_CENTS_PER_CALL); 0.001 ZEC was about
//   68 ¢ at $680.67 on 19 Dec. It does not say Esep pays for itself today: TAZ has no value and no job tops up credits.
//
// RU strings keep a no-break space after one-letter words (в, и, а, с, к, о, у) so none hangs at a line end.

import { defineDict } from "../core";

export const esep = defineDict({
  en: {
    label: "Esep, AI accountant",
    h2: "Your month in tenge, with a tax draft",
    lead: "Esep values each payment at that day’s rate, adds up the month and works out the tax in code. Then an AI model, called through Overpay, explains the result in plain words, and the server checks the explanation’s tenge figures and tax against the code before you see it.",
    draftH: "Tax draft · December 2026",
    draftChip: "Draft",
    caption: "{n} payments, each at its day’s rate",
    /** Accessible name of the regime toggle. */
    regimeAria: "Tax regime",
    /** The regimes by their ids in packages/core/src/tax-kz.ts, in the toggle's order. */
    regime: {
      simplified: "Form 910",
      self_employed: "Self-employed",
      general: "Ledger only",
    },
    income: "Income",
    rate: "Rate",
    tax: "Tax",
    /** The rate row under form 910; the part from " (" on is set smaller. */
    rate910: "{rate} ({min}–{max}%, set by your local council)",
    /** Fills the rate and tax rows' room in Ledger only. */
    noTaxRows: "No rate or tax: ledger only records income.",
    note: {
      simplified: "Filed on form 910.00 twice a year. Check your council’s rate before you file.",
      self_employed: "Limit {limit} a month. Whether this regime covers crypto income isn’t confirmed yet: ask your accountant.",
      general: "Esep still keeps the record and writes the month’s report.",
    },
    aiH: "Sample explanation",
    ai: {
      simplified: "In December you received {n} payments worth {income} at each day’s rate. Under form 910 the base rate is {rate}, so {tax}, but your local council can set it between {min}% and {max}%.",
      self_employed: "In December you received {n} payments worth {income} at each day’s rate. As self-employed you pay {rate}: {tax}. You stayed under the monthly limit of {limit}.",
      general: "In December you received {n} payments worth {income} at each day’s rate. You chose ledger only, so there is no tax figure.",
    },
    disclaimer: "A draft for you and your accountant, not tax advice. There is no official guidance yet on how a sole proprietor records crypto income.",
    seesH: "What the AI is sent",
    seesLead: "Your dashboard shows the exact data before anything is sent.",
    /** Accessible name of the sample rows table. */
    tableAria: "Sample rows sent to the AI",
    col: {
      date: "Date",
      plan: "Plan",
      zec: "Amount",
      /** The Amount header on a phone, where the cells show the number only. */
      zecUnit: "Amount, {unit}",
      kzt: "Tenge",
    },
    /** A day of December in the table. Written out, not Intl: Chrome has no Kazakh month names, so SSR and the browser would differ. */
    day: "{d}\u00A0Dec",
    plan: "Monthly",
    /** A second plan of the sample channel, so the sample rows are not all alike. */
    planWeekly: "Weekly",
    more: "and {more} more rows",
    totalsH: "Plus the month’s totals",
    payments: "Payments",
    totalsMore: "and income by plan and by week",
    neverH: "Never sent",
    never: {
      addresses: "Addresses",
      txids: "Transaction IDs",
      tg: "Telegram accounts",
      numbers: "Pass numbers",
      memos: "Memos",
    },
    realLink: "Read the 14 live Esep reports from 19 Dec (raw JSON)",
    hireLabel: "Esep for hire",
    hireH: "A tax draft for anyone who receives ZEC",
    /** {price} is <Money> in the network's unit (0.001 TAZ on testnet). */
    hireBody: "Upload a CSV of the ZEC you received, pay {price} to the order’s own shielded address, and get the tenge report and tax draft at a private link, with the same view of what the AI is sent. The rows and the report are deleted 7 days after the report.",
    hireCost: "Our live order no. {order}, 19 Dec: its AI call cost {cost}\u00A0¢, paid from Overpay credits. Each call’s spend is capped, at 5\u00A0¢ by default.",
    hireMainnet: "On mainnet, 0.001 ZEC was about 68\u00A0¢ on 19 Dec, so one report would cover its AI call many times over. Today it runs on testnet, where TAZ has no value.",
    hireCta: "Try Esep for hire",
    /** Read out after a regime switch (empty until the first one). The regime stays in: Form 910 and Self-employed
     * have the same tax, and a live region whose text does not change is not read again. */
    liveTax: "{regime}. Tax: {tax}.",
    liveNoTax: "{regime}. No tax figure.",
  },
  ru: {
    label: "Esep, ИИ-бухгалтер",
    h2: "Ваш месяц в\u00A0тенге и\u00A0черновик налога",
    lead: "Esep оценивает каждый платёж по курсу того дня, считает месяц и\u00A0налог в\u00A0коде. Затем ИИ-модель через Overpay объясняет итог простыми словами, а\u00A0сервер сверяет суммы в\u00A0тенге и\u00A0налог в\u00A0этом объяснении с\u00A0расчётом, прежде чем вы его увидите.",
    draftH: "Черновик налога · декабрь 2026",
    draftChip: "Черновик",
    caption: "{n} платежей, каждый по курсу своего дня",
    regimeAria: "Налоговый режим",
    regime: {
      simplified: "Форма 910",
      self_employed: "Самозанятый",
      general: "Только учёт",
    },
    income: "Доход",
    rate: "Ставка",
    tax: "Налог",
    rate910: "{rate} ({min}–{max}%, ставку устанавливает маслихат)",
    noTaxRows: "Без ставки и\u00A0налога: только учёт дохода.",
    note: {
      simplified: "Подаётся по форме 910.00 дважды в\u00A0год. Перед подачей проверьте ставку вашего маслихата.",
      self_employed: "Лимит {limit} в\u00A0месяц. Распространяется ли этот режим на доход в\u00A0криптовалюте, пока не\u00A0подтверждено: уточните у\u00A0бухгалтера.",
      general: "Esep всё равно ведёт учёт и\u00A0пишет отчёт за месяц.",
    },
    aiH: "Пример объяснения",
    ai: {
      simplified: "В\u00A0декабре пришло {n} платежей на {income} по курсу каждого дня. По форме 910 базовая ставка {rate}, то есть {tax}, но маслихат может установить её от {min}% до {max}%.",
      self_employed: "В\u00A0декабре пришло {n} платежей на {income} по курсу каждого дня. Как самозанятый вы платите {rate}: {tax}. Месячный лимит {limit} не превышен.",
      general: "В\u00A0декабре пришло {n} платежей на {income} по курсу каждого дня. Вы выбрали только учёт, поэтому суммы налога нет.",
    },
    disclaimer: "Черновик для вас и\u00A0вашего бухгалтера, а\u00A0не налоговая консультация. Официальных разъяснений, как ИП учитывать доход в\u00A0криптовалюте, пока нет.",
    seesH: "Что получает ИИ",
    seesLead: "Панель показывает точные данные до\u00A0отправки.",
    tableAria: "Строки-примеры, которые получает ИИ",
    col: {
      date: "Дата",
      plan: "Тариф",
      zec: "Сумма",
      zecUnit: "Сумма, {unit}",
      kzt: "Тенге",
    },
    day: "{d}\u00A0дек.",
    plan: "Месячный",
    planWeekly: "Недельный",
    more: "и\u00A0ещё {more} строки",
    totalsH: "И\u00A0итоги месяца",
    payments: "Платежи",
    totalsMore: "и\u00A0доход по тарифам и\u00A0по неделям",
    neverH: "Никогда не отправляется",
    never: {
      addresses: "Адреса",
      txids: "ID транзакций",
      tg: "Telegram-аккаунты",
      numbers: "Номера пропусков",
      memos: "Мемо",
    },
    realLink: "14 настоящих отчётов Esep от 19\u00A0дек. (JSON)",
    hireLabel: "Esep по запросу",
    hireH: "Черновик налога для всех, кому платят в\u00A0ZEC",
    hireBody: "Загрузите CSV с\u00A0полученными ZEC, оплатите {price} на собственный экранированный адрес заказа и\u00A0получите отчёт в\u00A0тенге и\u00A0черновик налога по закрытой ссылке, с\u00A0тем же видом того, что получает ИИ. Строки и\u00A0отчёт удаляются через 7\u00A0дней после отчёта.",
    hireCost: "Наш настоящий заказ №{order}, 19\u00A0дек.: вызов ИИ стоил {cost}\u00A0¢ из кредитов Overpay. Расход на один вызов ограничен, по умолчанию 5\u00A0¢.",
    hireMainnet: "В\u00A0основной сети 0.001 ZEC стоили 19\u00A0дек. около 68\u00A0¢, так что один отчёт покрыл бы свой вызов ИИ во много раз. Сейчас всё работает в\u00A0тестовой сети, где TAZ ничего не стоят.",
    hireCta: "Попробовать Esep по запросу",
    liveTax: "{regime}. Налог: {tax}.",
    liveNoTax: "{regime}. Суммы налога нет.",
  },
  kk: {
    label: "Esep, ЖИ-бухгалтер",
    h2: "Айыңыз теңгемен және салық жобасы",
    lead: "Esep әр төлемді сол күнгі бағаммен есептеп, ай қорытындысы мен салықты код арқылы шығарады. Содан кейін Overpay арқылы шақырылған ЖИ моделі нәтижені қарапайым тілмен түсіндіреді, ал сервер түсіндірмедегі теңге сомалары мен салықты сізге көрсетпес бұрын код есебімен салыстырады.",
    draftH: "Салық жобасы · 2026 ж. желтоқсан",
    draftChip: "Жоба",
    caption: "{n} төлем, әрқайсысы өз күнінің бағамымен",
    regimeAria: "Салық режимі",
    regime: {
      simplified: "910 нысаны",
      self_employed: "Өзін-өзі жұмыспен қамтыған",
      general: "Тек есеп",
    },
    income: "Табыс",
    rate: "Мөлшерлеме",
    tax: "Салық",
    rate910: "{rate} ({min}–{max}%, мәслихат белгілейді)",
    noTaxRows: "Мөлшерлеме мен салық жоқ: тек табыс есебі.",
    note: {
      simplified: "910.00 нысаны бойынша жылына екі рет тапсырылады. Тапсырар алдында мәслихатыңыз белгілеген мөлшерлемені тексеріңіз.",
      self_employed: "Айлық шек: {limit}. Бұл режим криптовалютадан түскен табысқа қолданыла ма, әзірге расталмаған: бухгалтеріңізден сұраңыз.",
      general: "Esep бәрібір есепті жүргізіп, айлық есепті жазады.",
    },
    disclaimer: "Бұл салық кеңесі емес, сізге және бухгалтеріңізге арналған жоба. ЖК криптовалютадан түскен табысты қалай есепке алуы керегі туралы ресми түсіндірме әзірге жоқ.",
    aiH: "Түсіндірме үлгісі",
    ai: {
      simplified: "Желтоқсанда {n} төлем түсті, әр күннің бағамымен барлығы {income}. 910 нысаны бойынша базалық мөлшерлеме {rate}, яғни {tax}, бірақ мәслихат оны {min}% бен {max}% аралығында белгілей алады.",
      self_employed: "Желтоқсанда {n} төлем түсті, әр күннің бағамымен барлығы {income}. Өзін-өзі жұмыспен қамтыған адам ретінде {rate} төлейсіз: {tax}. Айлық шектен ({limit}) асқан жоқсыз.",
      general: "Желтоқсанда {n} төлем түсті, әр күннің бағамымен барлығы {income}. Сіз тек есеп жүргізуді таңдадыңыз, сондықтан салық сомасы жоқ.",
    },
    seesH: "ЖИ-ге не жіберіледі",
    seesLead: "Кабинет ештеңе жіберілмей тұрып нақты деректерді көрсетеді.",
    tableAria: "ЖИ-ге жіберілетін жол үлгілері",
    col: {
      date: "Күні",
      plan: "Тариф",
      zec: "Сома",
      zecUnit: "Сома, {unit}",
      kzt: "Теңге",
    },
    day: "{d}\u00A0жел.",
    plan: "Айлық",
    planWeekly: "Апталық",
    more: "тағы {more} жол",
    totalsH: "Және ай қорытындылары",
    totalsMore: "және тарифтер мен апталар бойынша табыс",
    payments: "Төлемдер",
    neverH: "Ешқашан жіберілмейді",
    never: {
      addresses: "Мекенжайлар",
      txids: "Транзакция ID-лері",
      tg: "Telegram аккаунттары",
      numbers: "Рұқсатнама нөмірлері",
      memos: "Мемо",
    },
    realLink: "19 желтоқсандағы 14 нақты Esep есебі (JSON)",
    hireLabel: "Сұраныс бойынша Esep",
    hireH: "ZEC-пен төлем алатын кез келген адамға салық жобасы",
    hireBody: "Алған ZEC төлемдеріңіздің CSV файлын жүктеп, тапсырыстың өз экрандалған мекенжайына {price} төлеңіз. Жеке сілтеме арқылы теңгедегі есеп пен салық жобасын аласыз, ЖИ-ге не жіберілетіні де сол жерде көрінеді. Жолдар мен есеп дайын болғаннан кейін 7 күннен соң жойылады.",
    hireCost: "19 желтоқсандағы нақты №{order} тапсырысымыз: ЖИ шақыруы {cost} ¢ тұрды, Overpay кредиттерінен төленді. Әр шақырудың шығыны шектелген, әдепкіде 5 ¢.",
    hireMainnet: "Негізгі желіде 0.001 ZEC 19 желтоқсанда шамамен 68 ¢ тұрды, яғни бір есептің ақысы өз ЖИ шақыруын бірнеше есе өтер еді. Қазір бәрі тестілік желіде жұмыс істейді, онда TAZ-тың құны жоқ.",
    hireCta: "Esep-ті байқап көру",
    liveTax: "{regime}. Салық: {tax}.",
    liveNoTax: "{regime}. Салық сомасы жоқ.",
  },
});

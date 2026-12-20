// Words of the dashboard overview (flow spec §6.2, R22, R31; job B2): components/dashboard/overview.tsx,
// income-hero.tsx and six-bars.tsx. EN, RU and KK are complete: `ru` and `kk` are typed as the full English shape, so
// a missing key is a type error and nothing on a Kazakh screen falls back to Russian.
// Month names: `months` is the form a heading and a screen reader use ("Income in December", «Доход за декабрь»,
// «Желтоқсан табысы»); `compare` is the form after "vs" in the change chip (EN short, RU dative «к ноябрю»,
// KK ablative «қарашадан»). The bars' own short labels come from lib/i18n/flow/states.ts clock.months.
// Product names stay Latin in every language (Kepil, Overpay). AI cost is Overpay credit, never "paid in ZEC".

import { defineDict, type Strings } from "../core";

const en = {
  /** The page title row's line under "Overview". */
  sub: "Tenge at the rate of each payment's day: ZEC/USD from CoinGecko, USD/KZT from the National Bank of Kazakhstan.",
  /** Twelve names, space separated, January first. */
  months: "January February March April May June July August September October November December",
  /** The month after "vs" in the change chip. */
  compare: "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec",
  hero: {
    /** {month}: the current month (`months`). */
    label: "Income in {month}",
    /** No payment ever: the label instead of "Income in …". */
    empty: "No income yet",
    /** "0.2760 TAZ · 32 payments": {zec} carries its unit. */
    line: "{zec} · {payments}",
  },
  /** {n}: payments in a month (every ledger row: pass payments and Kepil fees). */
  payments: { one: "{n} payment", few: "{n} payments", many: "{n} payments", other: "{n} payments" },
  /** The change chip: this month so far against the whole of the month before ("so far" says the month isn't over). {pct}: whole percent. */
  delta: {
    up: "+{pct}% so far vs {month}",
    down: "−{pct}% so far vs {month}",
    same: "0% so far vs {month}",
    /** Read by screen readers after the chip. {month}: `months`. */
    note: "This month so far, against all of {month}",
  },
  bars: {
    /** The chart's name for screen readers. */
    title: "Income by month, the last six months",
    /** Each bar is a link: {month} full, {kzt} "36 000 ₸", {payments} "9 payments". */
    link: "{month}: {kzt}, {payments}. Show in the ledger",
    /** The tooltip on hover and focus: {month} short ("Nov"). */
    tip: "{month} · {kzt} · {payments}",
  },
  tiles: {
    active: "Active members",
    newMembers: "New this month",
    renewals: "Renewals",
    fees: "Kepil fees",
  },
  ai: {
    /** The tile counts this month; the Overpay credits tile beside it counts all time. */
    label: "AI spend this month",
    /** {pct}: AI spend as a share of this month's income, one decimal at most. */
    value: "{pct}%",
    /** AI spend above zero that rounds to 0.0%: the value instead of "{pct}%". */
    under: "< 0.1%",
    of: "of this month's income",
    /** {usd}: "$0.02", this month's spend (the credits tile below counts all time). AI is paid with Overpay credit. */
    credits: "{usd} this month, in Overpay credits",
    /** No AI run this month: instead of "0%". */
    none: "No AI spend this month",
    /** Under the dollars when AI was used in a month with no income yet (no share to show). */
    noIncome: "in Overpay credits this month; no income yet to compare",
    loading: "Loading Overpay credits…",
    failed: "Overpay credits didn't load.",
    retry: "Try again",
  },
};

const ru: Strings<typeof en> = {
  sub: "Тенге по курсу дня каждого платежа: ZEC/USD — CoinGecko, USD/KZT — Национальный банк Казахстана.",
  months: "январь февраль март апрель май июнь июль август сентябрь октябрь ноябрь декабрь",
  compare: "январю февралю марту апрелю маю июню июлю августу сентябрю октябрю ноябрю декабрю",
  hero: {
    label: "Доход за {month}",
    empty: "Дохода пока нет",
    line: "{zec} · {payments}",
  },
  payments: { one: "{n} платёж", few: "{n} платежа", many: "{n} платежей", other: "{n} платежа" },
  delta: {
    up: "+{pct}% к {month} на сегодня",
    down: "−{pct}% к {month} на сегодня",
    same: "0% к {month} на сегодня",
    note: "Сравнение: этот месяц на сегодня и весь {month}",
  },
  bars: {
    title: "Доход по месяцам за последние полгода",
    link: "{month}: {kzt}, {payments}. Показать в журнале",
    tip: "{month} · {kzt} · {payments}",
  },
  tiles: {
    active: "Активные участники",
    newMembers: "Новые за месяц",
    renewals: "Продления",
    fees: "Комиссии Kepil",
  },
  ai: {
    label: "Расходы на ИИ за месяц",
    value: "{pct}%",
    under: "< 0,1%",
    of: "от дохода за этот месяц",
    credits: "{usd} за месяц, в кредитах Overpay",
    none: "В этом месяце расходов на ИИ нет",
    noIncome: "в кредитах Overpay за месяц; дохода для сравнения пока нет",
    loading: "Загружаем кредиты Overpay…",
    failed: "Кредиты Overpay не загрузились.",
    retry: "Повторить",
  },
};

const kk: Strings<typeof en> = {
  sub: "Теңге әр төлем күнінің бағамымен: ZEC/USD — CoinGecko, USD/KZT — Қазақстан Ұлттық банкі.",
  months: "қаңтар ақпан наурыз сәуір мамыр маусым шілде тамыз қыркүйек қазан қараша желтоқсан",
  compare: "қаңтардан ақпаннан наурыздан сәуірден мамырдан маусымнан шілдеден тамыздан қыркүйектен қазаннан қарашадан желтоқсаннан",
  hero: {
    label: "{month} табысы",
    empty: "Табыс әлі жоқ",
    line: "{zec} · {payments}",
  },
  payments: { one: "{n} төлем", few: "{n} төлем", many: "{n} төлем", other: "{n} төлем" },
  delta: {
    up: "Әзірге {month} {pct}% көп",
    down: "Әзірге {month} {pct}% аз",
    same: "Әзірге {month} айырма жоқ",
    note: "Осы айдың бүгінгі табысы бүкіл {month} айымен салыстырылды",
  },
  bars: {
    title: "Соңғы алты айдағы табыс",
    link: "{month}: {kzt}, {payments}. Тізілімде көрсету",
    tip: "{month} · {kzt} · {payments}",
  },
  tiles: {
    active: "Белсенді мүшелер",
    newMembers: "Осы айдағы жаңалар",
    renewals: "Ұзартулар",
    fees: "Kepil комиссиялары",
  },
  ai: {
    label: "Осы айдағы ЖИ шығыны",
    value: "{pct}%",
    under: "< 0,1%",
    of: "осы айдағы табыстан",
    credits: "Осы айда Overpay кредитімен {usd}",
    none: "Осы айда ЖИ шығыны жоқ",
    noIncome: "осы айда Overpay кредитімен; салыстыратын табыс әзірге жоқ",
    loading: "Overpay кредиттері жүктелуде…",
    failed: "Overpay кредиттері жүктелмеді.",
    retry: "Қайталау",
  },
};

export const dashOverview = defineDict({ en, ru, kk });

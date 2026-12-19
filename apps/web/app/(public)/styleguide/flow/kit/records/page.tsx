"use client";

// /styleguide/flow/kit/records (job F5, .loop/web/flow-spec.md §1.4, §4.10, §4.11): ReceiptCard and Timeline.
// - One receipt, in the page theme (switch the site theme to see the other), so printing the page prints exactly
//   one card: Save as PDF, Ctrl+P or ⌘P, or Playwright's emulateMedia({ media: "print" }).
// - The timeline on a dark and a light panel, then a live list where each tap adds the next event (the rise
//   and the growing line of a poll).
// Sample data and a frozen clock (21 Dec 2026, 17:00 in Almaty); nothing here calls the API. The released receipt
// uses live testnet Kepil deal №1's amounts, payout transaction (docs/verify.md) and that transaction's block time,
// 19 Dec 2026 13:23:52 UTC (docs/api-examples/ironwood/README.md); its description is a sample value. No refund has run live, so the refund's transaction is a simulated one.
// Query (read by PreviewFrame): ?lang=ru|kk, ?rm=1 (reduced motion), ?receipt=released-seller|released-buyer|refunded-buyer.
// The words of this page live here (the job owns no dictionary file); the components' own words are in their files.

import { Suspense, useState, type ReactNode } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, Plus, RotateCcw } from "lucide-react";
import { Money } from "@/components/primitives/money";
import { useNetwork } from "@/components/primitives/network";
import { ReceiptCard, type ReceiptRow } from "@/components/primitives/receipt-card";
import { Timeline, type TimelineRow } from "@/components/primitives/timeline";
import { TxidChip, TxidNote } from "@/components/primitives/txid-chip";
import { PreviewFrame, useNow, usePreview } from "@/components/preview/preview-frame";
import { PublicShell } from "@/components/shell/public-shell";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import type { Network } from "@/lib/dto";
import { clockDateTime } from "@/lib/flow/time";
import { defineDict, useLang, useT, type Lang, type Strings, type TFunction } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/** 21 Dec 2026, 17:00 in Almaty. */
const FROZEN_NOW = Date.parse("2026-12-21T12:00:00Z");
/** Live testnet Kepil deal №1's payout (README §6, docs/verify.md). */
const PAYOUT_TXID = "e06a17d994250c6aed7d88694ef6a1628a8dd0cba65078877002fa1bb0481483";
/** The block time of that payout, block 4,762,522 (docs/api-examples/ironwood/README.md). */
const PAYOUT_AT = "2026-12-19T13:23:52Z";
/** Demo mode's in-memory wallet names its transactions "sim-" + 32 hex (packages/core/src/mem-zecd.ts). */
const SIM_REFUND_TXID = "sim-2b9e04c7d18f5a3360e1c9b7a4d25f80";
const SIM_PAYOUT_TXID = "sim-85abed8e8612ad0479ee51cc11febfcb";

// ---------- words

const en = {
  kit: {
    eyebrow: "Style guide · Flow kit",
    title: "Records: the receipt and the timeline",
    lead: "What a finished Kepil deal keeps on its page: a receipt that prints on its own, and a timeline of what happened, what happens now and what comes next. Sample data and a frozen clock; nothing here calls the API.",
    back: "All flow previews",
    motion: { reduced: "Motion: reduced (?rm=1)", full: "Motion: full" },
    dark: "Dark",
    light: "Light",
  },
  receipt: {
    title: "Receipt",
    note: "A solid card: the amount (no copy action, at most 4 decimals), the rows, the footer. Save as PDF prints this card alone, black on white, without the site's header and footer; Ctrl+P or ⌘P does the same on any page with a receipt. The digits are gold only when the money is the viewer's: the seller's payout, the buyer's refund.",
    which: "Which receipt",
    variant: { releasedSeller: "Released, seller", releasedBuyer: "Released, buyer", refundedBuyer: "Refunded, buyer" },
    sample: {
      released: "Live testnet: the price, the fee, the payout, its transaction and the time of its block are Kepil deal №1's (docs/verify.md, docs/api-examples/ironwood). The description is a sample.",
      refunded: "Sample: no refund has run live yet, so its transaction is a simulated one.",
    },
    card: "Receipt",
    rows: {
      deal: "Deal",
      what: "What",
      price: "Price",
      fee: "Kepil fee (1%)",
      networkFee: "Network fee",
      paid: "Paid to the seller",
      refunded: "Refunded",
      date: "Date",
      tx: "Transaction",
      network: "Network",
    },
    deal: "Kepil #{id}",
    what: {
      released: "Test service: a one-page text, delivered in the bot",
      refunded: "Logo for a coffee shop: three drafts and the final files",
    },
    net: { testnet: "Zcash testnet", mainnet: "Zcash mainnet" },
    footer: "Made from the Qaqpa server's records. Kepil is a custodial testnet service.",
  },
  timeline: {
    title: "Timeline",
    note: "Done rows have a filled circle and their time. The current step pulses three times, then holds. Steps to come sit at 60% with their due time on the right. A date prints only when the day changes from the row above.",
    heading: "What happens",
    live: {
      title: "A new event arrives",
      note: "Each tap adds the next event, as a poll would. The new row rises 8\u00A0px as it fades in, and the line to it grows from the row above in 320\u00A0ms. A step that turns current pulses three times. Under ?rm=1 the row only fades in and nothing moves.",
      add: "Add the next event",
      reset: "Start over",
      count: "{n} of {total} events",
      done: "That's every event: the deal is released.",
    },
    events: {
      offered: "Offered",
      accepted: "Both sides accepted",
      paymentSeen: "Payment seen",
      funded: "Held by Kepil",
      delivered: "Marked as delivered",
      buyerAccepted: "The buyer confirmed",
      releaseSent: "Payout sent",
      released: "Released",
    },
    steps: {
      accepted: "Accepted",
      paid: "Paid into Kepil",
      delivered: "Delivered",
      received: "Received",
      released: "Released",
    },
    due: {
      by: "by {date}",
      auto48: "auto 48\u00A0h after delivery",
      autoOn: "auto on {date}",
      confs: "after 10 confirmations",
    },
    notes: {
      funded: "after 1 confirmation",
      delivered: "Seller's note: files sent in the bot chat",
    },
  },
};

const ru: Strings<typeof en> = {
  kit: {
    eyebrow: "Стайлгайд · Компоненты сценариев",
    title: "Записи: квитанция и хронология",
    lead: "Что остаётся на странице завершённой сделки Kepil: квитанция, которая печатается отдельно, и хронология: что было, что происходит сейчас и что дальше. Данные-примеры и остановленные часы; к API запросов нет.",
    back: "Все превью",
    motion: { reduced: "Анимация: уменьшена (?rm=1)", full: "Анимация: полная" },
    dark: "Тёмная",
    light: "Светлая",
  },
  receipt: {
    title: "Квитанция",
    note: "Сплошная карточка: сумма (без копирования, не больше 4 знаков), строки, подвал. «Сохранить в PDF» печатает только эту карточку, чёрным по белому, без шапки и подвала сайта; Ctrl+P или ⌘P на странице с квитанцией делает то же. Цифры золотые, только когда деньги — того, кто смотрит: выплата продавцу, возврат покупателю.",
    which: "Какая квитанция",
    variant: { releasedSeller: "Выплачено, продавец", releasedBuyer: "Выплачено, покупатель", refundedBuyer: "Возвращено, покупатель" },
    sample: {
      released: "Тестовая сеть, вживую: цена, комиссия, выплата, её транзакция и время её блока — сделки Kepil №1 (docs/verify.md, docs/api-examples/ironwood). Описание — пример.",
      refunded: "Пример: возврат вживую ещё не проводился, поэтому его транзакция симулирована.",
    },
    card: "Квитанция",
    rows: {
      deal: "Сделка",
      what: "Предмет",
      price: "Цена",
      fee: "Комиссия Kepil (1%)",
      networkFee: "Сетевая комиссия",
      paid: "Выплачено продавцу",
      refunded: "Возвращено",
      date: "Дата",
      tx: "Транзакция",
      network: "Сеть",
    },
    deal: "Kepil №{id}",
    what: {
      released: "Тестовая услуга: текст на одну страницу, передан в боте",
      refunded: "Логотип для кофейни: три эскиза и итоговые файлы",
    },
    net: { testnet: "Тестовая сеть Zcash", mainnet: "Основная сеть Zcash" },
    footer: "Составлено по записям сервера Qaqpa. Kepil — кастодиальный сервис в тестовой сети.",
  },
  timeline: {
    title: "Хронология",
    note: "Прошедшие шаги — закрашенный круг и время. Текущий шаг мигает три раза и замирает. Будущие шаги — на 60% со сроком справа. Дата пишется, только когда день сменился по сравнению со строкой выше.",
    heading: "Как идёт сделка",
    live: {
      title: "Приходит новое событие",
      note: "Каждое нажатие добавляет следующее событие, как при опросе сервера. Новая строка поднимается на 8\u00A0px и проявляется, а линия к ней растёт от строки выше за 320\u00A0мс. Шаг, ставший текущим, мигает три раза. С ?rm=1 строка только проявляется, ничего не движется.",
      add: "Добавить следующее событие",
      reset: "Начать сначала",
      count: "Событий: {n} из {total}",
      done: "Это все события: сделка выплачена.",
    },
    events: {
      offered: "Предложена",
      accepted: "Обе стороны приняли",
      paymentSeen: "Платёж виден",
      funded: "Деньги у Kepil",
      delivered: "Отмечено как переданное",
      buyerAccepted: "Покупатель подтвердил",
      releaseSent: "Выплата отправлена",
      released: "Выплачено",
    },
    steps: {
      accepted: "Принята",
      paid: "Оплачена в Kepil",
      delivered: "Передано",
      received: "Получено",
      released: "Выплачено",
    },
    due: {
      by: "до {date}",
      auto48: "авто через 48\u00A0ч после передачи",
      autoOn: "авто {date}",
      confs: "после 10 подтверждений",
    },
    notes: {
      funded: "после 1 подтверждения",
      delivered: "Заметка продавца: файлы отправлены в чат бота",
    },
  },
};

const kk: Strings<typeof en> = {
  kit: {
    eyebrow: "Стиль нұсқаулығы · Сценарий құрамдастары",
    title: "Жазбалар: түбіртек және хронология",
    lead: "Аяқталған Kepil мәмілесінің бетінде не қалады: бөлек басып шығарылатын түбіртек және хронология: не болды, қазір не болып жатыр, әрі қарай не болады. Үлгі деректер және тоқтатылған сағат; API-ге сұраныс жоқ.",
    back: "Барлық алдын ала көріністер",
    motion: { reduced: "Анимация: азайтылған (?rm=1)", full: "Анимация: толық" },
    dark: "Қараңғы",
    light: "Жарық",
  },
  receipt: {
    title: "Түбіртек",
    note: "Тұтас карточка: сома (көшірусіз, ең көбі 4 ондық таңба), жолдар, төменгі мәтін. «PDF ретінде сақтау» тек осы карточканы ақ фонда қара түспен, сайттың жоғарғы және төменгі бөлігінсіз басып шығарады; түбіртегі бар бетте Ctrl+P немесе ⌘P да солай істейді. Цифрлар ақша қарап отырған адамдікі болғанда ғана алтын түсті: сатушыға аударым, сатып алушыға қайтарым.",
    which: "Қай түбіртек",
    variant: { releasedSeller: "Аударылды, сатушы", releasedBuyer: "Аударылды, сатып алушы", refundedBuyer: "Қайтарылды, сатып алушы" },
    sample: {
      released: "Тестілік желі, нақты: бағасы, комиссиясы, аударымы, оның транзакциясы және блогының уақыты — Kepil №1 мәмілесінікі (docs/verify.md, docs/api-examples/ironwood). Сипаттамасы — үлгі.",
      refunded: "Үлгі: қайтарым әлі нақты жүргізілмеген, сондықтан оның транзакциясы — симуляция.",
    },
    card: "Түбіртек",
    rows: {
      deal: "Мәміле",
      what: "Мәміле заты",
      price: "Бағасы",
      fee: "Kepil комиссиясы (1%)",
      networkFee: "Желі комиссиясы",
      paid: "Сатушыға аударылды",
      refunded: "Қайтарылды",
      date: "Күні",
      tx: "Транзакция",
      network: "Желі",
    },
    deal: "Kepil №{id}",
    what: {
      released: "Сынақ қызметі: бір беттік мәтін, бот арқылы тапсырылды",
      refunded: "Кофеханаға логотип: үш эскиз және соңғы файлдар",
    },
    net: { testnet: "Zcash тестілік желісі", mainnet: "Zcash негізгі желісі" },
    footer: "Qaqpa серверінің жазбалары бойынша жасалды. Kepil — тестілік желідегі кастодиалды сервис.",
  },
  timeline: {
    title: "Хронология",
    note: "Өткен қадамдарда толтырылған шеңбер мен уақыт бар. Ағымдағы қадам үш рет жыпылықтап, тоқтайды. Алдағы қадамдар 60% мөлдірлікте, мерзімі оң жақта. Күн жоғарыдағы жолмен салыстырғанда ауысқанда ғана жазылады.",
    heading: "Мәміле барысы",
    live: {
      title: "Жаңа оқиға келеді",
      note: "Әр басу келесі оқиғаны қосады, серверден сұрағандағыдай. Жаңа жол 8\u00A0px көтеріліп, біртіндеп көрінеді, ал оған апаратын сызық жоғарғы жолдан 320\u00A0мс ішінде өседі. Ағымдағыға айналған қадам үш рет жыпылықтайды. ?rm=1 кезінде жол тек біртіндеп көрінеді, ештеңе қозғалмайды.",
      add: "Келесі оқиғаны қосу",
      reset: "Басынан бастау",
      count: "Оқиғалар: {n}/{total}",
      done: "Барлық оқиға осы: мәміле аударылды.",
    },
    events: {
      offered: "Ұсынылды",
      accepted: "Екі тарап та қабылдады",
      paymentSeen: "Төлем табылды",
      funded: "Ақша Kepil-де",
      delivered: "Тапсырылды деп белгіленді",
      buyerAccepted: "Сатып алушы растады",
      releaseSent: "Аударым жіберілді",
      released: "Аударылды",
    },
    steps: {
      accepted: "Қабылданды",
      paid: "Kepil-ге төленді",
      delivered: "Тапсырылды",
      received: "Алынды",
      released: "Аударылды",
    },
    due: {
      by: "{date} дейін",
      auto48: "тапсырудан 48\u00A0сағ кейін автоматты",
      autoOn: "{date} автоматты",
      confs: "10 растаудан кейін",
    },
    notes: {
      funded: "1 растаудан кейін",
      delivered: "Сатушының жазбасы: файлдар бот чатына жіберілді",
    },
  },
};

const records = defineDict({ en, ru, kk });
type T = TFunction<Strings<typeof en>>;

// ---------- the sample service deal: its events and the steps they fulfil (§4.11, service)

type EventKey = keyof typeof en.timeline.events;
type StepKey = keyof typeof en.timeline.steps;

interface SampleEvent {
  key: EventKey;
  at: string;
  /** The steps still to come once this event has happened. */
  left: StepKey[];
  note?: "funded" | "delivered";
  txid?: string;
}

const EVENTS: SampleEvent[] = [
  { key: "offered", at: "2026-12-19T18:40:00Z", left: ["accepted", "paid", "delivered", "received", "released"] },
  { key: "accepted", at: "2026-12-19T18:52:00Z", left: ["paid", "delivered", "received", "released"] },
  { key: "paymentSeen", at: "2026-12-19T19:03:00Z", left: ["paid", "delivered", "received", "released"] },
  { key: "funded", at: "2026-12-19T19:04:00Z", left: ["delivered", "received", "released"], note: "funded" },
  { key: "delivered", at: "2026-12-20T09:10:00Z", left: ["received", "released"], note: "delivered" },
  { key: "buyerAccepted", at: "2026-12-21T04:30:00Z", left: ["released"] },
  { key: "releaseSent", at: "2026-12-21T04:34:00Z", left: ["released"], txid: SIM_PAYOUT_TXID },
  { key: "released", at: "2026-12-21T04:39:00Z", left: [] },
];

/** Deadlines of the sample: accept within 48 h of the offer, pay within 1 h of acceptance, deliver by 22 Dec 18:00. */
const DUE = {
  accepted: "2026-12-21T18:40:00Z",
  paid: "2026-12-19T19:52:00Z",
  delivered: "2026-12-22T13:00:00Z",
} as const;
const AUTO_ACCEPT_MS = 48 * 3_600_000;

function sampleRows(count: number, t: T, lang: Lang, now: number, network: Network): TimelineRow[] {
  const happened = EVENTS.slice(0, count);
  const rows: TimelineRow[] = happened.map((e) => ({
    id: `event:${e.key}`,
    state: "done",
    label: t(`timeline.events.${e.key}`),
    at: e.at,
    sub: e.txid ? (
      <TxidChip txid={e.txid} network={network} note={false} />
    ) : e.note ? (
      <span>{t(`timeline.notes.${e.note}`)}</span>
    ) : undefined,
  }));
  const last = happened[happened.length - 1];
  const delivered = happened.find((e) => e.key === "delivered");
  const date = (at: string) => clockDateTime(at, lang, now);
  (last?.left ?? []).forEach((step, i) => {
    let due: string;
    if (step === "received") due = delivered ? t("timeline.due.autoOn", { date: date(new Date(Date.parse(delivered.at) + AUTO_ACCEPT_MS).toISOString()) }) : t("timeline.due.auto48");
    else if (step === "released") due = t("timeline.due.confs");
    else due = t("timeline.due.by", { date: date(DUE[step]) });
    rows.push({ id: `step:${step}`, state: i === 0 ? "current" : "next", label: t(`timeline.steps.${step}`), due });
  });
  return rows;
}

// ---------- page

export default function RecordsKitPage() {
  return (
    <PublicShell width="landing" nav>
      <Suspense fallback={null}>
        <Frame />
      </Suspense>
    </PublicShell>
  );
}

function Frame() {
  const query = useSearchParams();
  return (
    <PreviewFrame area="kit" fixture="records" query={query} now={FROZEN_NOW}>
      <Kit />
    </PreviewFrame>
  );
}

function Kit() {
  const t = useT(records);
  const rm = usePreview()?.rm ?? false;
  return (
    <div className="mx-auto grid w-full max-w-landing min-w-0 grid-cols-1 gap-16 px-4 pt-12 pb-24 sm:px-6">
      <header className="grid max-w-[44rem] min-w-0 gap-3">
        <p className="text-label">{t("kit.eyebrow")}</p>
        <h1 className="text-h1 text-balance">{t("kit.title")}</h1>
        <p className="prose-width text-lead text-pretty">{t("kit.lead")}</p>
        <p className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <Link
            href="/styleguide/flow"
            transitionTypes={["nav-back"]}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-chip text-small underline decoration-stroke-strong underline-offset-4 hover:text-ink sm:min-h-0"
          >
            <ArrowLeft aria-hidden className="size-3.5" />
            {t("kit.back")}
          </Link>
          <span className="text-label" data-rm={rm ? "1" : "0"}>
            {t(rm ? "kit.motion.reduced" : "kit.motion.full")}
          </span>
        </p>
      </header>
      <ReceiptSection />
      <TimelineSection />
      <LiveSection />
    </div>
  );
}

// ---------- ReceiptCard

type Variant = "released-seller" | "released-buyer" | "refunded-buyer";
const VARIANTS: { value: Variant; key: "releasedSeller" | "releasedBuyer" | "refundedBuyer" }[] = [
  { value: "released-seller", key: "releasedSeller" },
  { value: "released-buyer", key: "releasedBuyer" },
  { value: "refunded-buyer", key: "refundedBuyer" },
];

function ReceiptSection() {
  const t = useT(records);
  const { lang } = useLang();
  const now = useNow();
  const { network, testnet } = useNetwork();
  const preview = usePreview();
  const fromQuery = preview?.params.receipt;
  const [variant, setVariant] = useState<Variant>(VARIANTS.some((v) => v.value === fromQuery) ? (fromQuery as Variant) : "released-seller");

  const refund = variant === "refunded-buyer";
  const amount = (zec: string) => <Money zec={zec} size="inherit" />;
  const net = t(testnet ? "receipt.net.testnet" : "receipt.net.mainnet");

  const rows: ReceiptRow[] = refund
    ? [
        { label: t("receipt.rows.deal"), value: t("receipt.deal", { id: 7 }) },
        { label: t("receipt.rows.what"), value: t("receipt.what.refunded") },
        { label: t("receipt.rows.price"), value: amount("0.02") },
        { label: t("receipt.rows.networkFee"), value: amount("0.0001") },
        { label: t("receipt.rows.refunded"), value: amount("0.0199") },
        { label: t("receipt.rows.date"), value: clockDateTime("2026-12-20T11:05:00Z", lang, now) },
        { label: t("receipt.rows.tx"), value: <TxidChip txid={SIM_REFUND_TXID} network={network} note={false} /> },
        { label: t("receipt.rows.network"), value: net },
      ]
    : [
        { label: t("receipt.rows.deal"), value: t("receipt.deal", { id: 1 }) },
        { label: t("receipt.rows.what"), value: t("receipt.what.released") },
        { label: t("receipt.rows.price"), value: amount("0.02") },
        { label: t("receipt.rows.fee"), value: amount("0.0002") },
        { label: t("receipt.rows.paid"), value: amount("0.0198") },
        { label: t("receipt.rows.date"), value: clockDateTime(PAYOUT_AT, lang, now) },
        {
          label: t("receipt.rows.tx"),
          value: <TxidChip txid={PAYOUT_TXID} network={network} note={false} />,
          printValue: <span className="font-mono text-small break-all text-ink">{PAYOUT_TXID}</span>,
        },
        { label: t("receipt.rows.network"), value: net },
      ];

  return (
    <section id="receipt" aria-labelledby="receipt-h" className="grid min-w-0 scroll-mt-24 gap-6 border-t border-stroke pt-12">
      <SectionHead id="receipt" code="ReceiptCard" title={t("receipt.title")} note={t("receipt.note")} />
      <div className="grid max-w-pay min-w-0 gap-4">
        <ToggleGroup
          type="single"
          value={variant}
          onValueChange={(v) => v && setVariant(v as Variant)}
          aria-label={t("receipt.which")}
          className="w-full flex-wrap sm:w-fit"
        >
          {VARIANTS.map((v) => (
            <ToggleGroupItem key={v.value} value={v.value} className="flex-auto max-sm:h-11">
              {t(`receipt.variant.${v.key}`)}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        <p className="text-small text-pretty">{t(refund ? "receipt.sample.refunded" : "receipt.sample.released")}</p>
        <ReceiptCard
          title={t("receipt.card")}
          amount={{
            zec: refund ? "0.0199" : "0.0198",
            label: t(refund ? "receipt.rows.refunded" : "receipt.rows.paid"),
            // Gold only for the side the money went to (D3).
            confirmed: variant !== "released-buyer",
          }}
          rows={rows}
          footer={
            <>
              {!refund && <TxidNote />}
              <p className="prose-width">{t("receipt.footer")}</p>
            </>
          }
        />
      </div>
    </section>
  );
}

// ---------- Timeline, dark and light

function TimelineSection() {
  const t = useT(records);
  const { lang } = useLang();
  const now = useNow();
  const { network } = useNetwork();
  const rows = sampleRows(5, t, lang, now, network);
  return (
    <section id="timeline" aria-labelledby="timeline-h" className="grid min-w-0 scroll-mt-24 gap-6 border-t border-stroke pt-12">
      <SectionHead id="timeline" code="Timeline" title={t("timeline.title")} note={t("timeline.note")} />
      <div className="grid min-w-0 gap-4 md:grid-cols-2">
        {(["dark", "light"] as const).map((theme) => (
          <ThemePanel key={theme} theme={theme} label={t(theme === "dark" ? "kit.dark" : "kit.light")}>
            <div className="surface grid min-w-0 gap-4 rounded-card p-5 sm:p-6">
              <h3 id={`timeline-${theme}-h`} className="text-h3">
                {t("timeline.heading")}
              </h3>
              <Timeline rows={rows} now={now} labelledBy={`timeline-${theme}-h`} />
            </div>
          </ThemePanel>
        ))}
      </div>
    </section>
  );
}

// ---------- Timeline, live

const START_COUNT = 2;

function LiveSection() {
  const t = useT(records);
  const { lang } = useLang();
  const now = useNow();
  const { network } = useNetwork();
  const [count, setCount] = useState(START_COUNT);
  const [run, setRun] = useState(0);
  const rows = sampleRows(count, t, lang, now, network);
  const finished = count >= EVENTS.length;

  return (
    <section id="live" aria-labelledby="live-h" className="grid min-w-0 scroll-mt-24 gap-6 border-t border-stroke pt-12">
      <SectionHead id="live" code="Timeline" title={t("timeline.live.title")} note={t("timeline.live.note")} />
      <div className="grid max-w-pay min-w-0 gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <Button type="button" onClick={() => setCount((n) => Math.min(n + 1, EVENTS.length))} disabled={finished}>
            <Plus aria-hidden />
            {t("timeline.live.add")}
          </Button>
          <Button
            type="button"
            variant="secondary"
            onClick={() => {
              setCount(START_COUNT);
              setRun((n) => n + 1);
            }}
          >
            <RotateCcw aria-hidden />
            {t("timeline.live.reset")}
          </Button>
        </div>
        <p role="status" aria-live="polite" className="text-label tabular-nums">
          {finished ? t("timeline.live.done") : t("timeline.live.count", { n: count, total: EVENTS.length })}
        </p>
        <div className="surface grid min-w-0 gap-4 rounded-card p-5 sm:p-6">
          <h3 id="timeline-live-h" className="text-h3">
            {t("timeline.heading")}
          </h3>
          {/* A new run remounts the list: a reset is a first render, so nothing rises. */}
          <Timeline key={run} rows={rows} now={now} labelledBy="timeline-live-h" />
        </div>
      </div>
    </section>
  );
}

// ---------- layout

function SectionHead({ id, code, title, note }: { id: string; code: string; title: string; note: string }) {
  return (
    <header className="grid max-w-[44rem] min-w-0 content-start gap-2">
      <code className="font-mono text-label">{code}</code>
      <h2 id={`${id}-h`} className="text-h2">
        {title}
      </h2>
      <p className="prose-width text-small">{note}</p>
    </header>
  );
}

/** The tokens are CSS variables set by `.dark` and `.light`, so a panel renders in its theme on either page theme. */
function ThemePanel({ theme, label, children }: { theme: "dark" | "light"; label: string; children: ReactNode }) {
  return (
    <div data-theme-panel={theme} className={cn(theme, "grid min-w-0 content-start gap-4 rounded-card border border-stroke bg-bg-2 p-4 text-ink sm:p-6")}>
      <p className="text-label">{label}</p>
      {children}
    </div>
  );
}

"use client";

// Overpay credits on the dashboard: Core credits left, the account's permanent top-up (allowance) address as a
// ZIP-321 QR with copy, and AI spend against Kepil fee revenue. Data: GET /api/admin/credits (CreditsDTO in
// packages/core/src/credits.ts; the shape is repeated here so the web build does not compile server code).
// Presentational only: the page that mounts it loads the data. The AI spend is split by what it was for (Esep drafts,
// deal terms) so it adds up to the overview's monthly figure over time; a sample (simulated) run says why there is no
// top-up address instead of "not connected".

import { GlassCard } from "@/components/primitives/glass-card";
import { QrCode } from "@/components/primitives/qr-code";
import { CopyField } from "@/components/primitives/copy-field";
import { useCoinUnit, useNetwork } from "@/components/primitives/network";
import { StatusChip } from "@/components/primitives/status-chip";
import { formatZec } from "@/lib/format";
import { clockDateTime } from "@/lib/flow/time";
import { defineDict, useLang, useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export interface CreditsView {
  simulated: boolean;
  network: "mainnet";
  balanceCents: number | null;
  allowanceLeftCents: number | null;
  resetsAt: string | null;
  topUp: { address: string; uri: string; requiredConfirmations: number | null } | null;
  ai: { cents: number; runs: number; byKind: Record<string, { cents: number; runs: number }> };
  fees: { zat: string; zec: string; usdCents: number | null; deals: number };
  aiShareOfFeesPct: number | null;
  reload: {
    enabled: boolean; minCents: number; topUpZec: string; maxTopUpZec: string; maxDayZec: string;
    sentTodayZec: string; pending: boolean; last: { at: string; zec: string; txid: string | null } | null;
  };
  fetchedAt: string;
}

const dict = defineDict({
  en: {
    title: "Overpay credits",
    demo: "Demo",
    mainnet: "Mainnet ZEC",
    left: "Credits left for AI",
    unknown: "unknown",
    allowance: "Key allowance left {amount}",
    resets: "resets {time}",
    topUp: "Top up",
    topUpHint: "Send mainnet ZEC from your own wallet. Overpay credits it after {n} confirmations (about {min} min). Credits cannot be withdrawn.",
    topUpNone: "No top-up address: Overpay is not connected on this server.",
    /** Sample data (simulated): no address is shown, so nobody sends real ZEC from a preview. */
    topUpSample: "Sample data shows no top-up address. Live, the account's shielded allowance address and its QR code are here.",
    /** byKind rows under "AI spend": {cost} "$0.0196", {n} runs. */
    kind: { esep: "Esep drafts", deal_terms: "Deal terms", other: "Other AI runs" },
    kindLine: "{cost} · {n} calls",
    address: "Allowance address (shielded)",
    qr: "QR code: top up Overpay credits with ZEC",
    spendVsFees: "AI spend vs fee revenue, all time",
    aiSpend: "AI spend",
    calls: "{n} calls",
    fees: "Kepil fees",
    deals: "{n} deals",
    share: "AI is {pct}% of fee revenue",
    /** After `share` on testnet: the fees are test coins, valued at the ZEC rate. */
    testCoins: "(test coins valued at the ZEC rate)",
    noFees: "No released deals yet, so no fee revenue to compare.",
    reloadOff: "Auto top-up: off",
    reloadOn: "Auto top-up: below {min} sends {zec} ZEC (at most {day} ZEC a day)",
    reloadPending: "a top-up is on its way",
  },
  ru: {
    title: "Кредиты Overpay",
    demo: "Демо",
    mainnet: "ZEC основной сети",
    left: "Осталось кредитов на ИИ",
    unknown: "неизвестно",
    allowance: "Лимит ключа: осталось {amount}",
    resets: "обновится {time}",
    topUp: "Пополнить",
    topUpHint: "Отправьте ZEC основной сети со своего кошелька. Overpay зачислит их после {n} подтверждений (около {min} мин). Вывести кредиты нельзя.",
    topUpNone: "Адреса для пополнения нет: Overpay на этом сервере не подключён.",
    topUpSample: "В примере адреса пополнения нет. В рабочем кабинете здесь экранированный адрес лимита и его QR-код.",
    kind: { esep: "Черновики Esep", deal_terms: "Условия сделок", other: "Другие запросы к ИИ" },
    kindLine: "{cost} · вызовов: {n}",
    address: "Адрес пополнения (экранированный)",
    qr: "QR-код: пополнить кредиты Overpay в ZEC",
    spendVsFees: "Расходы на ИИ и доход от комиссий, за всё время",
    aiSpend: "Расходы на ИИ",
    calls: "{n} вызовов",
    fees: "Комиссии Kepil",
    deals: "{n} сделок",
    share: "ИИ стоит {pct}% дохода от комиссий",
    testCoins: "(тестовые монеты по курсу ZEC)",
    noFees: "Завершённых сделок пока нет, сравнивать не с чем.",
    reloadOff: "Автопополнение: выключено",
    reloadOn: "Автопополнение: ниже {min} отправляет {zec} ZEC (не больше {day} ZEC в день)",
    reloadPending: "пополнение в пути",
  },
  kk: {
    title: "Overpay кредиттері",
    demo: "Демо",
    mainnet: "Негізгі желі ZEC",
    left: "ЖИ үшін қалған кредит",
    unknown: "белгісіз",
    allowance: "Кілт лимитінен қалғаны {amount}",
    resets: "{time} жаңарады",
    topUp: "Толтыру",
    topUpHint: "Өз әмияныңыздан негізгі желі ZEC жіберіңіз. Overpay оны {n} растаудан кейін есептейді (шамамен {min} мин). Кредиттерді шығаруға болмайды.",
    topUpNone: "Толтыру мекенжайы жоқ: бұл серверде Overpay қосылмаған.",
    topUpSample: "Үлгі деректерде толтыру мекенжайы жоқ. Нақты кабинетте мұнда лимиттің экрандалған мекенжайы мен QR-коды тұрады.",
    kind: { esep: "Esep жобалары", deal_terms: "Мәміле шарттары", other: "Басқа ЖИ сұраулары" },
    kindLine: "{cost} · {n} шақыру",
    address: "Толтыру мекенжайы (экрандалған)",
    qr: "QR-код: Overpay кредиттерін ZEC-пен толтыру",
    spendVsFees: "ЖИ шығыны мен комиссия табысы, барлық уақыт",
    aiSpend: "ЖИ шығыны",
    calls: "{n} шақыру",
    fees: "Kepil комиссиялары",
    deals: "{n} мәміле",
    share: "ЖИ комиссия табысының {pct}%-ы",
    testCoins: "(сынақ монеталары ZEC бағамымен)",
    noFees: "Аяқталған мәміле әлі жоқ, салыстыратын табыс жоқ.",
    reloadOff: "Автотолтыру: өшірулі",
    reloadOn: "Автотолтыру: {min}-дан төмен болса {zec} ZEC жібереді (күніне {day} ZEC-тен аспайды)",
    reloadPending: "толтыру жолда",
  },
});

/** "$4.12" from cents; sub-cent amounts keep two significant decimals ("$0.0064"). */
function usd(cents: number | null | undefined): string {
  if (cents === null || cents === undefined || !Number.isFinite(cents)) return "—";
  const d = cents / 100;
  return `$${d >= 0.1 || d === 0 ? d.toFixed(2) : d.toFixed(4)}`;
}

export function CreditsTile({ credits: c, className }: { credits: CreditsView; className?: string }) {
  const t = useT(dict);
  const { locale } = useLang();
  const unit = useCoinUnit();
  const { testnet } = useNetwork();
  const confs = c.topUp?.requiredConfirmations ?? 3;
  const aiUsd = c.ai.cents, feeUsd = c.fees.usdCents;
  const scale = Math.max(aiUsd, feeUsd ?? 0, 0.0001);

  return (
    <GlassCard spotlight={false} className={cn("grid content-start", className)} as="section">
      <div className="flex items-center justify-between gap-3 border-b border-stroke px-4 py-3.5">
        <h2 className="text-[15px] font-medium">{t("title")}</h2>
        <StatusChip tone={c.simulated ? "neutral" : "live"} label={c.simulated ? t("demo") : t("mainnet")} />
      </div>

      <div className="grid gap-1.5 px-4 pt-4">
        <span className="eyebrow">{t("left")}</span>
        <span className="text-h1 tabular-nums">
          {c.balanceCents === null ? t("unknown") : usd(c.balanceCents)}
        </span>
        {c.allowanceLeftCents !== null && (
          <span className="text-[12.5px] text-ink-2">
            {t("allowance", { amount: usd(c.allowanceLeftCents) })}
            {c.resetsAt ? ` · ${t("resets", { time: clockDateTime(c.resetsAt, t.lang) })}` : ""}
          </span>
        )}
      </div>

      <div className="grid gap-3 px-4 pt-4">
        <span className="eyebrow">{t("topUp")}</span>
        {c.topUp ? (
          <div className="grid gap-3 sm:grid-cols-[132px_1fr] sm:items-start">
            <QrCode value={c.topUp.uri} label={t("qr")} className="w-[132px] p-2" />
            <div className="grid min-w-0 gap-2">
              <CopyField label={t("address")} value={c.topUp.address} kind="address" />
              <p className="text-[12.5px] text-ink-2">{t("topUpHint", { n: confs, min: Math.max(1, Math.round((confs * 25) / 60)) })}</p>
            </div>
          </div>
        ) : (
          <p className="text-[12.5px] text-ink-2">{c.simulated ? t("topUpSample") : t("topUpNone")}</p>
        )}
      </div>

      <div className="grid gap-2.5 px-4 pt-4">
        <span className="eyebrow">{t("spendVsFees")}</span>
        <Bar label={t("aiSpend")} value={usd(aiUsd)} sub={t("calls", { n: c.ai.runs })} pct={(aiUsd / scale) * 100} />
        {Object.keys(c.ai.byKind).length > 0 && (
          <dl className="grid gap-1 border-l border-stroke pl-3 text-[12.5px] text-ink-2" data-slot="credits-by-kind">
            {Object.entries(c.ai.byKind).map(([kind, k]) => (
              <div key={kind} className="flex items-baseline justify-between gap-3">
                <dt>{kind === "esep" || kind === "deal_terms" ? t(`kind.${kind}`) : t("kind.other")}</dt>
                <dd className="tabular-nums">{t("kindLine", { cost: usd(k.cents), n: k.runs })}</dd>
              </div>
            ))}
          </dl>
        )}
        <Bar label={t("fees")} value={feeUsd === null ? "—" : usd(feeUsd)} sub={`${formatZec(c.fees.zec, { unit })} · ${t("deals", { n: c.fees.deals })}`} pct={((feeUsd ?? 0) / scale) * 100} />
        <p className="text-[12.5px] text-ink-2">
          {c.aiShareOfFeesPct === null
            ? t("noFees")
            : `${t("share", { pct: c.aiShareOfFeesPct.toLocaleString(locale) })}${testnet ? ` ${t("testCoins")}` : ""}`}
        </p>
      </div>

      <p className="mt-4 border-t border-stroke px-4 py-3 text-[12.5px] text-ink-2">
        {c.reload.enabled
          ? t("reloadOn", { min: usd(c.reload.minCents), zec: c.reload.topUpZec, day: c.reload.maxDayZec })
          : t("reloadOff")}
        {c.reload.pending ? ` · ${t("reloadPending")}` : ""}
      </p>
    </GlassCard>
  );
}

function Bar({ label, value, sub, pct }: { label: string; value: string; sub: string; pct: number }) {
  return (
    <div className="grid gap-1">
      <div className="flex items-baseline justify-between gap-3 text-[13px]">
        <span>{label}</span>
        <span className="tabular-nums">{value}</span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-glass-strong" aria-hidden="true">
        <div className="h-full rounded-full bg-ink" style={{ width: `${Math.max(1.5, Math.min(100, pct))}%` }} />
      </div>
      <span className="text-[12px] text-ink-3">{sub}</span>
    </div>
  );
}

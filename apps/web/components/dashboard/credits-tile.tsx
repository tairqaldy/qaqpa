"use client";

// Overpay credits on the dashboard: Core credits left, the account's permanent top-up (allowance) address as a
// ZIP-321 QR with copy, and AI spend against Kepil fee revenue. Data: GET /api/admin/credits (CreditsDTO in
// packages/core/src/credits.ts; the shape is repeated here so the web build does not compile server code).
// Presentational only: the page that mounts it loads the data.

import { GlassCard } from "@/components/primitives/glass-card";
import { QrCode } from "@/components/primitives/qr-code";
import { CopyField } from "@/components/primitives/copy-field";
import { Badge } from "@/components/ui/badge";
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
    address: "Allowance address (shielded)",
    qr: "QR code: top up Overpay credits with ZEC",
    spendVsFees: "AI spend vs fee revenue",
    aiSpend: "AI spend",
    calls: "{n} calls",
    fees: "Kepil fees",
    deals: "{n} deals",
    share: "AI is {pct}% of fee revenue",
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
    address: "Адрес пополнения (экранированный)",
    qr: "QR-код: пополнить кредиты Overpay в ZEC",
    spendVsFees: "Расходы на ИИ и доход от комиссий",
    aiSpend: "Расходы на ИИ",
    calls: "{n} вызовов",
    fees: "Комиссии Kepil",
    deals: "{n} сделок",
    share: "ИИ стоит {pct}% дохода от комиссий",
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
    address: "Толтыру мекенжайы (қорғалған)",
    qr: "QR-код: Overpay кредиттерін ZEC-пен толтыру",
    spendVsFees: "ЖИ шығыны мен комиссия табысы",
    aiSpend: "ЖИ шығыны",
    calls: "{n} шақыру",
    fees: "Kepil комиссиялары",
    deals: "{n} мәміле",
    share: "ЖИ комиссия табысының {pct}%-ы",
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
  const confs = c.topUp?.requiredConfirmations ?? 3;
  const aiUsd = c.ai.cents, feeUsd = c.fees.usdCents;
  const scale = Math.max(aiUsd, feeUsd ?? 0, 0.0001);

  return (
    <GlassCard spotlight={false} className={cn("grid content-start", className)} as="section">
      <div className="flex items-center justify-between gap-3 border-b border-stroke px-4 py-3.5">
        <h2 className="text-[15px] font-medium">{t("title")}</h2>
        <Badge variant={c.simulated ? "neutral" : "live"}>{c.simulated ? t("demo") : t("mainnet")}</Badge>
      </div>

      <div className="grid gap-1.5 px-4 pt-4">
        <span className="eyebrow">{t("left")}</span>
        <span className="font-mono text-[28px] leading-[1.05] font-medium tracking-tight num">
          {c.balanceCents === null ? t("unknown") : usd(c.balanceCents)}
        </span>
        {c.allowanceLeftCents !== null && (
          <span className="text-[12.5px] text-ink-2">
            {t("allowance", { amount: usd(c.allowanceLeftCents) })}
            {c.resetsAt ? ` · ${t("resets", { time: new Date(c.resetsAt).toLocaleString(locale, { dateStyle: "short", timeStyle: "short" }) })}` : ""}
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
          <p className="text-[12.5px] text-ink-2">{t("topUpNone")}</p>
        )}
      </div>

      <div className="grid gap-2.5 px-4 pt-4">
        <span className="eyebrow">{t("spendVsFees")}</span>
        <Bar label={t("aiSpend")} value={usd(aiUsd)} sub={t("calls", { n: c.ai.runs })} pct={(aiUsd / scale) * 100} />
        <Bar label={t("fees")} value={feeUsd === null ? "—" : usd(feeUsd)} sub={`${c.fees.zec} ZEC · ${t("deals", { n: c.fees.deals })}`} pct={((feeUsd ?? 0) / scale) * 100} gold />
        <p className="text-[12.5px] text-ink-2">
          {c.aiShareOfFeesPct === null ? t("noFees") : t("share", { pct: c.aiShareOfFeesPct.toLocaleString(locale) })}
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

function Bar({ label, value, sub, pct, gold }: { label: string; value: string; sub: string; pct: number; gold?: boolean }) {
  return (
    <div className="grid gap-1">
      <div className="flex items-baseline justify-between gap-3 text-[13px]">
        <span>{label}</span>
        <span className="font-mono num">{value}</span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-glass-strong" aria-hidden="true">
        <div className={cn("h-full rounded-full", gold ? "bg-gold" : "bg-ink")} style={{ width: `${Math.max(1.5, Math.min(100, pct))}%` }} />
      </div>
      <span className="text-[12px] text-ink-3">{sub}</span>
    </div>
  );
}

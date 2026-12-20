"use client";

// The server's health on the overview (wave 2; GET /api/admin/health): the chain watcher (zecd) for passes, Kepil's
// escrow wallet, the Overpay credit and the network. Words in EN, RU and KK; amounts in the network's coin unit,
// tabular figures (no mono: the contract keeps Geist Mono for addresses, txids, memos and code). The state is a sentence-
// case StatusChip like every other chip on the dashboard; zecd's lag carries its unit (blocks), and the escrow line
// says what the wallet can spend against what open deals need.

import type { HealthDTO } from "@/lib/dto";
import { formatZec, groupDigits } from "@/lib/format";
import { GlassCard } from "@/components/primitives/glass-card";
import { useCoinUnit } from "@/components/primitives/network";
import { StatusChip } from "@/components/primitives/status-chip";
import { StatusDot } from "@/components/primitives/stepper";
import { AlertCircle, Check } from "lucide-react";
import { defineDict, plural, useT } from "@/lib/i18n";
import { common } from "@/lib/i18n/common";

const dict = defineDict({
  en: {
    title: "Health",
    ok: "All good",
    check: "Check",
    zecd: "zecd (passes)",
    /** {lag}: `blocks` with its number, or `lagUnknown`. */
    height: "height {height} · {lag}",
    blocks: { one: "{n} block behind", few: "{n} blocks behind", many: "{n} blocks behind", other: "{n} blocks behind" },
    lagUnknown: "lag unknown",
    noHeight: "no height yet",
    escrow: "Kepil escrow",
    held: "{held} spendable · {open} in open deals",
    overpay: "Overpay credit",
    unknown: "unknown",
    network: "Network",
  },
  ru: {
    title: "Состояние",
    ok: "Всё в порядке",
    check: "Проверьте",
    zecd: "zecd (пропуска)",
    height: "высота {height} · {lag}",
    blocks: { one: "отстаёт на {n} блок", few: "отстаёт на {n} блока", many: "отстаёт на {n} блоков", other: "отстаёт на {n} блока" },
    lagUnknown: "отставание неизвестно",
    noHeight: "высоты пока нет",
    escrow: "Эскроу Kepil",
    held: "{held} доступно · {open} в открытых сделках",
    overpay: "Кредит Overpay",
    unknown: "неизвестно",
    network: "Сеть",
  },
  kk: {
    title: "Күйі",
    ok: "Бәрі дұрыс",
    check: "Тексеріңіз",
    zecd: "zecd (рұқсатнамалар)",
    height: "биіктік {height} · {lag}",
    blocks: { one: "{n} блок кешігу", few: "{n} блок кешігу", many: "{n} блок кешігу", other: "{n} блок кешігу" },
    lagUnknown: "кешігуі белгісіз",
    noHeight: "биіктік әлі жоқ",
    escrow: "Kepil эскроуы",
    held: "жұмсауға {held} · ашық мәмілелерде {open}",
    overpay: "Overpay кредиті",
    unknown: "белгісіз",
    network: "Желі",
  },
});

export function HealthCard({ health }: { health: HealthDTO }) {
  const t = useT(dict);
  const tc = useT(common);
  const unit = useCoinUnit();
  const ok = health.zecd.ok && (health.escrow?.ok ?? true) && health.overpay.ok;
  const short = health.escrow && Number(health.escrow.spendableZec) < Number(health.escrow.openDealsZec);
  const good = ok && !short;
  return (
    <GlassCard spotlight={false} as="section">
      <div className="flex items-center justify-between gap-3 border-b border-stroke px-4 py-3.5">
        <h2 className="text-h3">{t("title")}</h2>
        <StatusChip
          tone={good ? "neutral" : "problem"}
          label={good ? t("ok") : t("check")}
          icon={good ? <Check aria-hidden /> : <AlertCircle aria-hidden />}
        />
      </div>
      <dl className="grid gap-2.5 px-4 py-3.5 text-small text-ink">
        <Row label={t("zecd")} ok={health.zecd.ok}>
          {health.zecd.height === null
            ? t("noHeight")
            : t("height", {
                height: groupDigits(String(health.zecd.height)),
                lag:
                  typeof health.zecd.lag === "number"
                    ? plural(t.lang, health.zecd.lag, {
                        one: t("blocks.one", { n: health.zecd.lag }),
                        few: t("blocks.few", { n: health.zecd.lag }),
                        many: t("blocks.many", { n: health.zecd.lag }),
                        other: t("blocks.other", { n: health.zecd.lag }),
                      })
                    : t("lagUnknown"),
              })}
        </Row>
        {health.escrow && (
          <Row label={t("escrow")} ok={health.escrow.ok && !short}>
            {t("held", { held: formatZec(health.escrow.spendableZec, { unit }), open: formatZec(health.escrow.openDealsZec, { unit }) })}
          </Row>
        )}
        <Row label={t("overpay")} ok={health.overpay.ok}>
          {health.overpay.creditCents === null ? t("unknown") : `$${(health.overpay.creditCents / 100).toFixed(2)}`}
        </Row>
        <Row label={t("network")} ok>
          {health.network === "mainnet" ? tc("dashboard.mainnet") : tc("dashboard.testnet")}
        </Row>
      </dl>
    </GlassCard>
  );
}

function Row({ label, ok, children }: { label: string; ok: boolean; children: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="inline-flex items-center gap-2">
        {!ok && <StatusDot tone="warn" />}
        {label}
      </dt>
      <dd className="text-right text-ink-2 tabular-nums">{children}</dd>
    </div>
  );
}

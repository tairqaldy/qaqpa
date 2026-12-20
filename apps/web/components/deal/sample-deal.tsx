"use client";

// The finished sample deal at /d/sample (flow spec D12, §2.5 e4): live Kepil deal №1 on testnet, released to the seller,
// with its receipt, for a reader without Telegram (a judge). It is the released-seller fixture (lib/fixtures/deal.ts):
// the amounts and both transactions are deal №1's, only the description and the exact times are made up, and the
// page says so above the deal. No API call: a real deal link is a bearer key, so the sample is data in the bundle.
//
// SampleTag and LiveTxidLine are shared with the /styleguide/flow/deal/<fixture> previews.

import { useMemo } from "react";
import { Info } from "lucide-react";
import { StatusChip } from "@/components/primitives/status-chip";
import { PublicShell } from "@/components/shell/public-shell";
import { DEAL_FIXTURES, fixtureInLang, LIVE_PAYOUT_ZEC } from "@/lib/fixtures/deal";
import { defineDict, useLang, useT } from "@/lib/i18n";
import { DealScreen } from "./deal-screen";

/** The "Sample" chip and the line above a sample deal. EN, RU and KK complete; the unit is testnet's own. */
const copy = defineDict({
  en: {
    tag: "Sample",
    body: "Sample data, not a real deal: no money moved on this page.",
    bodyLive: "Sample page built from our live testnet deal №1: nothing on this page moves money.",
    live: "Sample of live Kepil deal №1 on testnet: the amounts and both transactions are real (0.02\u00a0TAZ in, {zec}\u00a0TAZ to the seller), so the explorer links open them. Only the description and the exact times are made up.",
    /** Live deal №1 before its payout went out (the `received` preview): only the funding transaction shows. */
    liveFunding: "Sample of live Kepil deal №1 on testnet: the amounts and the deposit transaction are real (0.02\u00a0TAZ in), so its explorer link opens it. Only the description and the exact times are made up.",
  },
  ru: {
    tag: "Пример",
    body: "Пример данных, а не настоящая сделка: на этой странице деньги не двигались.",
    bodyLive: "Пример страницы по нашей настоящей сделке №1 в тестовой сети: на этой странице деньги не двигаются.",
    live: "Пример по настоящей сделке Kepil №1 в тестовой сети: суммы и обе транзакции реальные (0.02\u00a0TAZ внесено, {zec}\u00a0TAZ продавцу), ссылки на обозреватель их открывают. Придуманы только описание и точное время.",
    liveFunding: "Пример по настоящей сделке Kepil №1 в тестовой сети: суммы и транзакция взноса реальные (0.02\u00a0TAZ внесено), ссылка на обозреватель её открывает. Придуманы только описание и точное время.",
  },
  kk: {
    tag: "Үлгі",
    body: "Бұл үлгі деректер, нақты мәміле емес: бұл бетте ақша қозғалған жоқ.",
    bodyLive: "Тестілік желідегі нақты №1 мәмілеміздің негізіндегі үлгі бет: бұл бетте ақша қозғалмайды.",
    live: "Тестілік желідегі нақты Kepil №1 мәмілесінің үлгісі: сомалар мен екі транзакция да нақты (0.02\u00a0TAZ салынды, сатушыға {zec}\u00a0TAZ), шолғыш сілтемелері оларды ашады. Тек сипаттамасы мен нақты уақыты ойдан алынған.",
    // KK: proofread
    liveFunding: "Тестілік желідегі нақты Kepil №1 мәмілесінің үлгісі: сомалар мен салым транзакциясы нақты (0.02\u00a0TAZ салынды), шолғыш сілтемесі оны ашады. Тек сипаттамасы мен нақты уақыты ойдан алынған.",
  },
});

/**
 * D12: "Sample" in a neutral chip in the header, beside the language switch, so it is in view without pushing the
 * screen down. Screen readers and the tooltip get the line. `live`: the sample is made from live deal №1 (its amounts
 * and transactions are real, LiveTxidLine says so), so the line doesn't call it "not a real deal".
 */
export function SampleTag({ live = false }: { live?: boolean }) {
  const t = useT(copy);
  const line = t(live ? "bodyLive" : "body");
  return (
    <span data-slot="sample" title={line} className="inline-flex shrink-0">
      <StatusChip tone="neutral" label={t("tag")} className="animate-none!" />
      <span className="sr-only">{line}</span>
    </span>
  );
}

/**
 * Above a sample made from live deal №1: what is real and what is made up (README, docs/verify.md). `payout` false:
 * the page shows the deal before its payout (only the deposit transaction), so the line names just that one.
 */
export function LiveTxidLine({ payout = true }: { payout?: boolean }) {
  const t = useT(copy);
  return (
    <p data-slot="sample-live" className="flex min-w-0 items-start gap-1.5 pt-1 text-small text-pretty text-ink-2 md:pt-7">
      <Info aria-hidden className="mt-[0.2em] size-3.5 shrink-0" />
      <span className="min-w-0">{payout ? t("live", { zec: LIVE_PAYOUT_ZEC }) : t("liveFunding")}</span>
    </p>
  );
}

const SAMPLE = DEAL_FIXTURES["released-seller"];
/** The fixture's frozen clock: the dates print as on the day (19 Dec), and nothing ticks. */
const SAMPLE_NOW = Date.parse(SAMPLE.now);

export function SampleDeal() {
  const { lang } = useLang();
  const f = useMemo(() => fixtureInLang(SAMPLE, lang), [lang]);
  return (
    <PublicShell flags={{ testnet: f.deal.testnet, demo: false }} right={<SampleTag live />}>
      <LiveTxidLine />
      <DealScreen deal={f.deal} memory={{ last: f.deal.status }} now={SAMPLE_NOW} height={f.height} pollHealth={false} />
    </PublicShell>
  );
}

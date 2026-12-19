// /d/sample: a finished Kepil deal for a reader without Telegram (flow spec D12, §2.5 e4). A fixed segment, so it wins
// over /d/[token] and never asks the API: the page is live deal №1 as sample data (components/deal/sample-deal.tsx),
// labelled "Sample", with a line naming what is real (amounts, both transactions) and what is made up.

import type { Metadata } from "next";
import { SampleDeal } from "@/components/deal/sample-deal";
import { PageTransition } from "@/components/flow/page-transition";
import { defineDict } from "@/lib/i18n/core";
import { getT } from "@/lib/i18n/server";

const titles = defineDict({
  en: { title: "Sample Kepil deal" },
  ru: { title: "Пример сделки Kepil" },
  kk: { title: "Kepil мәмілесінің үлгісі" },
});

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT(titles);
  return { title: t("title") };
}

export default function SampleDealPage() {
  return (
    <PageTransition>
      <SampleDeal />
    </PageTransition>
  );
}

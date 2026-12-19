"use client";

import { ArrowUpRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/i18n";
import { content } from "@/lib/i18n/content";
import { ContentHeader, ContentPage, KeepReading, OutLink } from "./blocks";
import { FAUCET_URL, ISSUES_URL, LAW } from "./links";

const LAW_ITEMS = ["own", "payment", "tenge", "route", "privacy"] as const;
const TOC = ["testnet", "kepil", "law", "advice", "warranty", "contact"] as const;

function Block({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="grid scroll-mt-20 gap-3 border-t border-stroke pt-8">
      <h2 id={`${id}-title`} className="text-h2">
        {title}
      </h2>
      {children}
    </section>
  );
}

/** /terms: testnet, Kepil custody, the Kazakhstan legal status (research/kazakhstan-context.md), no advice, contact. */
export function Terms() {
  const t = useT(content);
  return (
    <ContentPage>
      <div className="grid gap-16 lg:grid-cols-[minmax(0,var(--container-read))_minmax(0,1fr)]">
        <div className="grid max-w-read gap-10">
          <ContentHeader label={t("terms.label")} title={t("terms.title")} lead={t("terms.lead")}>
            <p className="text-small">{t("terms.updated")}</p>
          </ContentHeader>

          <Block id="testnet" title={t("terms.testnet.title")}>
            <p className="text-body text-ink-2">{t("terms.testnet.body")}</p>
            <OutLink href={FAUCET_URL} className="w-fit text-body">
              {t("shared.faucet")}
            </OutLink>
          </Block>

          <Block id="kepil" title={t("terms.kepil.title")}>
            <p className="text-body text-ink-2">{t("terms.kepil.body")}</p>
          </Block>

          <Block id="kazakhstan" title={t("terms.law.title")}>
            <p className="text-small">{t("terms.law.lead")}</p>
            <ol className="grid gap-3">
              {LAW_ITEMS.map((k, i) => (
                <li key={k} className="grid grid-cols-[1.75rem_minmax(0,1fr)] gap-2">
                  <span aria-hidden className="pt-px text-small font-medium text-ink-3 tabular-nums">
                    {i + 1}.
                  </span>
                  <span className="text-body text-ink-2">
                    {t(`terms.law.items.${k}`)}{" "}
                    <OutLink href={LAW[k]} className="text-small whitespace-nowrap text-ink">
                      {t(`terms.law.sources.${k}`)}
                    </OutLink>
                  </span>
                </li>
              ))}
            </ol>
          </Block>

          <Block id="advice" title={t("terms.advice.title")}>
            <p className="text-body text-ink-2">{t("terms.advice.body")}</p>
          </Block>

          <Block id="warranty" title={t("terms.warranty.title")}>
            <p className="text-body text-ink-2">{t("terms.warranty.body")}</p>
          </Block>

          <Block id="contact" title={t("terms.contact.title")}>
            <p className="text-body text-ink-2">{t("terms.contact.body")}</p>
            <Button asChild variant="secondary" className="w-fit">
              <a href={ISSUES_URL} target="_blank" rel="noopener noreferrer">
                {t("terms.contact.cta")} <ArrowUpRight aria-hidden />
              </a>
            </Button>
          </Block>
        </div>
        <nav aria-label={t("shared.onThisPage")} className="hidden lg:block">
          <div className="sticky top-24 grid gap-3 border-l border-stroke pl-6">
            <p className="text-label">{t("shared.onThisPage")}</p>
            <ul className="grid gap-2">
              {TOC.map((k) => (
                <li key={k}>
                  <a href={`#${k === "law" ? "kazakhstan" : k}`} className="text-small transition-colors hover:text-ink">
                    {t(`terms.${k}.title`)}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </nav>
      </div>

      <KeepReading keys={["privacy", "how", "status"]} />
    </ContentPage>
  );
}

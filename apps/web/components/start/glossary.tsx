"use client";

import { GlassCard } from "@/components/primitives/glass-card";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { useT } from "@/lib/i18n";
import { start } from "@/lib/i18n/start";

const TERMS = [
  ["glossary.shielded", "glossary.shieldedBody"],
  ["glossary.transparent", "glossary.transparentBody"],
  ["glossary.ua", "glossary.uaBody"],
  ["glossary.memo", "glossary.memoBody"],
  ["glossary.confirmation", "glossary.confirmationBody"],
  ["glossary.viewingKey", "glossary.viewingKeyBody"],
  ["glossary.taz", "glossary.tazBody"],
  ["glossary.zip321", "glossary.zip321Body"],
  ["glossary.custodial", "glossary.custodialBody"],
] as const;

/** The words a newcomer meets on the way, one or two sentences each. */
export function Glossary() {
  const t = useT(start);
  return (
    <section id="glossary" aria-labelledby="glossary-title" className="scroll-mt-24">
      <div className="grid gap-3">
        <h2 id="glossary-title" className="text-display-2">
          {t("glossary.title")}
        </h2>
        <p className="text-lead prose-width">{t("glossary.lead")}</p>
      </div>
      <GlassCard className="mt-8 px-5 py-1 sm:px-6">
        <Accordion type="multiple">
          {TERMS.map(([term, body]) => (
            <AccordionItem key={term} value={term}>
              <AccordionTrigger>{t(term)}</AccordionTrigger>
              <AccordionContent>
                <p>{t(body)}</p>
              </AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </GlassCard>
    </section>
  );
}

"use client";

// The facts about a pass (flow spec §3.14; job P4). Pure: props in, UI out.
//   Plan · Price ("2 000 ₸ per 30 days"; lifetime "2 000 ₸, paid once") · Grace period ("2 days", left out when the
//   plan has none, and on a lifetime pass, which never ends) · Pass number ("#1042") · Network ("Zcash testnet").
// One `dl`. Below 480 px each fact is one row, label left and value right, hairlines between, so five facts stay
// short on a phone. From 480 px it is two columns of cells, the label over the value. Labels text-small text-2,
// values text-body text-1 with tabular figures. The network comes from the pass itself (PassDTO.testnet), so a
// fixture shows what its own data says. Tenge uses thin no-break spaces (formatKzt), the period words come from
// durationLabel in the page language.

import { useId } from "react";
import type { PassDTO } from "@/lib/dto";
import { durationLabel, formatKzt } from "@/lib/format";
import { plural, useT } from "@/lib/i18n";
import { passInfo } from "@/lib/i18n/flow/pass-info";
import { cn } from "@/lib/utils";

export interface PassFactsProps {
  pass: Pick<PassDTO, "plan" | "number" | "lifetime" | "testnet">;
  /** Show the "About this pass" heading (text-h3). Off: the heading stays for screen readers only. */
  title?: boolean;
  headingAs?: "h2" | "h3";
  className?: string;
}

export function PassFacts({ pass, title = true, headingAs: Heading = "h2", className }: PassFactsProps) {
  const t = useT(passInfo);
  const id = useId();
  const { plan } = pass;
  const lifetime = pass.lifetime || plan.periodDays === null;
  const price = formatKzt(plan.price.kzt);
  const grace = Number.isFinite(plan.graceDays) ? Math.max(0, plan.graceDays) : 0;

  const graceWords = Number.isInteger(grace)
    ? plural(t.lang, grace, { one: t("facts.graceDays.one", { n: grace }), other: t("facts.graceDays.other", { n: grace }) })
    : durationLabel(grace, t.lang); // demo plans can have a grace of minutes

  const facts: { key: string; label: string; value: string }[] = [
    { key: "plan", label: t("facts.plan"), value: plan.title },
    {
      key: "price",
      label: t("facts.price"),
      value: lifetime || plan.periodDays === null ? t("facts.priceOnce", { price }) : t("facts.priceFor", { price, period: durationLabel(plan.periodDays, t.lang) }),
    },
    ...(grace > 0 && !lifetime ? [{ key: "grace", label: t("facts.grace"), value: graceWords }] : []),
    { key: "number", label: t("facts.number"), value: t("facts.numberValue", { n: pass.number }) },
    { key: "network", label: t("facts.network"), value: t(pass.testnet ? "facts.testnet" : "facts.mainnet") },
  ];

  return (
    <section aria-labelledby={id} data-slot="pass-facts" className={cn("grid min-w-0 gap-3", className)}>
      <Heading id={id} className={title ? "text-h3" : "sr-only"}>
        {t("facts.title")}
      </Heading>
      <dl className="grid min-w-0 border-t border-stroke min-[480px]:grid-cols-2 min-[480px]:gap-x-8">
        {facts.map((f) => (
          <div
            key={f.key}
            data-fact={f.key}
            className="flex min-w-0 items-baseline justify-between gap-4 border-b border-stroke py-3 min-[480px]:grid min-[480px]:content-start min-[480px]:justify-start min-[480px]:gap-1"
          >
            <dt className="shrink-0 text-small">{f.label}</dt>
            <dd className="min-w-0 text-right text-body break-words text-ink tabular-nums min-[480px]:text-left">{f.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

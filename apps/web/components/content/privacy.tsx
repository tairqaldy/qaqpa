"use client";

import { ArrowUpRight, Blocks, CircleAlert, KeyRound, Landmark, LayoutDashboard, MessageCircle, Send, Server, Sparkles, Trash2, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/i18n";
import { content } from "@/lib/i18n/content";
import { ContentHeader, ContentPage, ContentSection, KeepReading, OutLink } from "./blocks";
import { ChipGroup } from "./chips";
import { BOT_URL, DOCS, ISSUES_URL } from "./links";

/** Each party's label: the keys of its sees / never lists in lib/i18n/content.ts (source: docs/privacy.md). */
const PARTIES = [
  { key: "chain", icon: Blocks, sees: ["tx", "fee"], never: ["sender", "receiver", "amount", "memo"] },
  { key: "telegram", icon: Send, sees: ["join", "price", "seen", "end", "links", "deal", "txid"], never: ["wallet"] },
  { key: "creator", icon: LayoutDashboard, sees: ["members", "payments", "totals"], never: ["wallet", "tg", "memo"] },
  { key: "server", icon: Server, sees: ["pass", "tg", "memo", "deal"], never: ["history", "spend"] },
  { key: "ai", icon: Sparkles, sees: ["rows", "plan", "totals", "text"], never: ["address", "txid", "memo", "tg", "pass"] },
  { key: "assistant", icon: MessageCircle, sees: ["text", "pass", "deal", "totals"], never: ["address", "txid", "memo", "tg", "others"] },
  { key: "kepil", icon: Landmark, sees: ["terms", "tg", "address", "txid"], never: ["balance", "history"] },
] as const;

const RETENTION = ["passTg", "unpaid", "partial", "dealTg", "addresses", "receipts", "esep", "edge", "backups"] as const;
const LIMITS = ["telegram", "creator", "operator", "testnet", "audit"] as const;

function PartyLabel({ icon: Icon, name, summary, sees, never, seesLabel, neverLabel }: {
  icon: LucideIcon;
  name: string;
  summary: string;
  sees: string[];
  never: string[];
  seesLabel: string;
  neverLabel: string;
}) {
  return (
    <li className="surface grid content-start gap-5 p-5 last:md:col-span-full sm:p-6">
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-control border border-stroke-strong bg-glass">
          <Icon className="size-5" aria-hidden />
        </span>
        <div className="grid gap-0.5">
          <h3 className="text-h3">{name}</h3>
          <p className="text-small">{summary}</p>
        </div>
      </div>
      <div className="grid gap-4 border-t border-stroke pt-4">
        <ChipGroup label={seesLabel} items={sees} />
        <ChipGroup label={neverLabel} items={never} never />
      </div>
    </li>
  );
}

/** /privacy: "Who sees what" as privacy labels per party, retention, how data gets deleted and the limits. */
export function Privacy() {
  const t = useT(content);
  return (
    <ContentPage>
      <ContentHeader label={t("privacy.label")} title={t("privacy.title")} lead={t("privacy.lead")} />

      <section aria-labelledby="parties-title" className="grid gap-4">
        {/* Keeps the heading order h1 → h2 → h3 for the party cards. */}
        <h2 id="parties-title" className="sr-only">
          {t("privacy.title")}
        </h2>
        <ul className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
          {PARTIES.map((p) => (
            <PartyLabel
              key={p.key}
              icon={p.icon}
              name={t(`privacy.parties.${p.key}.name`)}
              summary={t(`privacy.parties.${p.key}.summary`)}
              // The key lists above are typed per party; widen them to build the dotted paths.
              sees={(p.sees as readonly string[]).map((k) => t(`privacy.parties.${p.key}.sees.${k}` as never))}
              never={(p.never as readonly string[]).map((k) => t(`privacy.parties.${p.key}.never.${k}` as never))}
              seesLabel={t("shared.sees")}
              neverLabel={t("shared.never")}
            />
          ))}
        </ul>
        <p className="text-small prose-width">{t("privacy.sides")}</p>
      </section>

      <div className="grid gap-3 md:grid-cols-2">
        <section aria-labelledby="links-title" className="surface grid content-start gap-3 p-5 sm:p-6">
          <span className="flex items-center gap-2">
            <KeyRound className="size-5" aria-hidden />
            <h2 id="links-title" className="text-h2">
              {t("privacy.links.title")}
            </h2>
          </span>
          <p className="text-body text-ink-2">{t("privacy.links.body")}</p>
        </section>
        <section id="forget" aria-labelledby="forget-title" className="surface grid scroll-mt-20 content-start gap-3 p-5 sm:p-6">
          <span className="flex items-center gap-2">
            <Trash2 className="size-5" aria-hidden />
            <h2 id="forget-title" className="text-h2">
              {t("privacy.forget.title")}
            </h2>
          </span>
          <p className="text-body text-ink-2">{t("privacy.forget.body")}</p>
          {/* Personal data is deleted in the bot (/forget) or on the pass page, never through a public issue. */}
          <Button asChild variant="secondary" className="w-fit">
            <a href={BOT_URL} target="_blank" rel="noopener noreferrer">
              {t("privacy.forget.bot")} <ArrowUpRight aria-hidden />
              <span className="sr-only"> ({t("shared.newTab")})</span>
            </a>
          </Button>
          <p className="text-small text-ink-2">{t("privacy.forget.page")}</p>
          <p className="text-small">
            <OutLink href={ISSUES_URL}>{t("privacy.forget.cta")}</OutLink>
          </p>
        </section>
      </div>

      <ContentSection id="retention" title={t("privacy.retention.title")} lead={t("privacy.retention.lead")}>
        <dl className="surface grid">
          {RETENTION.map((k) => (
            <div key={k} className="grid gap-1 border-b border-stroke px-5 py-4 last:border-b-0 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] sm:gap-6 sm:px-6">
              <dt className="text-body font-medium">{t(`privacy.retention.rows.${k}.what`)}</dt>
              <dd className="text-body text-ink-2">{t(`privacy.retention.rows.${k}.when`)}</dd>
            </div>
          ))}
        </dl>
        <p className="text-small">{t("privacy.retention.rest")}</p>
      </ContentSection>

      <ContentSection id="limits" title={t("privacy.limits.title")}>
        <ul className="glass-strong grid gap-4 p-5 sm:p-6">
          {LIMITS.map((k) => (
            <li key={k} className="flex items-start gap-3">
              <CircleAlert className="mt-0.5 size-5 shrink-0" aria-hidden />
              <span className="text-body">{t(`privacy.limits.items.${k}`)}</span>
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap gap-x-6 gap-y-2 text-body">
          <OutLink href={DOCS.privacy}>docs/privacy.md</OutLink>
          <OutLink href={DOCS.security}>docs/security.md</OutLink>
        </div>
      </ContentSection>

      <KeepReading keys={["how", "terms", "status"]} />
    </ContentPage>
  );
}

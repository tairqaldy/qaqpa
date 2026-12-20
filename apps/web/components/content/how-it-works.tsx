"use client";

import { Blocks, CalendarRange, Eye, FileDown, Landmark, LayoutDashboard, Receipt, Send, UserCheck, Wallet, type LucideIcon } from "lucide-react";
import { useT } from "@/lib/i18n";
import { content } from "@/lib/i18n/content";
import { ContentHeader, ContentPage, ContentSection, JumpNav, KeepReading, MoreLink } from "./blocks";
import { ChipGroup } from "./chips";
import { FlowSteps, PartyGlance, type FlowStep, type Lane } from "./flow";

type StepDef<K extends string, H extends string> = { key: K; holder: H; state?: FlowStep["state"]; icon?: LucideIcon | null };

// Passes have no middle holder: the money goes straight to the creator's wallet. At 0 confirmations it is on
// its way (hollow ring); at 1 confirmation it has landed (gold).
const PASS_STEPS: StepDef<"ask" | "pay" | "seen" | "in" | "renew", "you" | "creator">[] = [
  { key: "ask", holder: "you" },
  { key: "pay", holder: "you" },
  { key: "seen", holder: "creator", state: "pending" },
  { key: "in", holder: "creator", state: "confirmed", icon: Blocks },
  { key: "renew", holder: "creator" },
];

const DEAL_STEPS: StepDef<"terms" | "invite" | "pay" | "handover" | "payout", "buyer" | "kepil" | "seller">[] = [
  { key: "terms", holder: "buyer" },
  { key: "invite", holder: "buyer", icon: UserCheck },
  { key: "pay", holder: "kepil", icon: Blocks },
  { key: "handover", holder: "kepil" },
  { key: "payout", holder: "seller", state: "confirmed", icon: Blocks },
];

/** Esep steps and the icon of their chip: none of these chips is a duration, so none gets a clock. */
const ESEP_STEPS: { key: "period" | "compute" | "payload" | "write" | "export"; icon: LucideIcon }[] = [
  { key: "period", icon: CalendarRange },
  { key: "compute", icon: CalendarRange },
  { key: "payload", icon: Eye },
  { key: "write", icon: Receipt },
  { key: "export", icon: FileDown },
];
const ESEP_SENT = ["date", "plan", "zec", "kzt", "totals", "regime"] as const;
const ESEP_NOT_SENT = ["address", "txid", "memo", "tg", "pass"] as const;
// A service deal is funded at 1 confirmation; a channel sale waits for FUND_NOTIFY_CONFS (3) before the handover
// (packages/core/src/deals.ts fundingConfs), as the landing and the deal pages say.
const TIMING_ROWS = ["poll", "seen", "pass", "funded", "fundedChannel", "payout", "quote", "grace", "silence", "deadline"] as const;

/** /how-it-works: passes, Kepil deals and Esep as step sequences (source: docs/how-it-works.md, docs/zcash.md). */
export function HowItWorks() {
  const t = useT(content);

  const legend = { holds: t("how.legend.holds"), pending: t("how.legend.pending"), confirmed: t("how.legend.confirmed") };

  const passLanes: Lane[] = [
    { key: "you", label: t("how.pass.lanes.you"), icon: Wallet },
    { key: "creator", label: t("how.pass.lanes.creator"), icon: Wallet },
  ];
  const passSteps: FlowStep[] = PASS_STEPS.map((s) => ({
    key: s.key,
    title: t(`how.pass.steps.${s.key}.title`),
    body: t(`how.pass.steps.${s.key}.body`),
    time: t(`how.pass.steps.${s.key}.time`),
    timeIcon: s.icon,
    holder: s.holder,
    state: s.state,
  }));

  const dealLanes: Lane[] = [
    { key: "buyer", label: t("how.deal.lanes.buyer"), icon: Wallet },
    { key: "kepil", label: t("how.deal.lanes.kepil"), icon: Landmark },
    { key: "seller", label: t("how.deal.lanes.seller"), icon: Wallet },
  ];
  const dealSteps: FlowStep[] = DEAL_STEPS.map((s) => ({
    key: s.key,
    title: t(`how.deal.steps.${s.key}.title`),
    body: t(`how.deal.steps.${s.key}.body`),
    time: t(`how.deal.steps.${s.key}.time`),
    timeIcon: s.icon,
    holder: s.holder,
    state: s.state,
  }));

  const esepSteps: FlowStep[] = ESEP_STEPS.map(({ key, icon }) => ({
    key,
    title: t(`how.esep.steps.${key}.title`),
    body: t(`how.esep.steps.${key}.body`),
    time: t(`how.esep.steps.${key}.time`),
    timeIcon: icon,
  }));

  return (
    <ContentPage>
      <ContentHeader label={t("how.label")} title={t("how.title")} lead={t("how.lead")}>
        <JumpNav
          label={t("shared.onThisPage")}
          items={[
            { href: "#passes", text: t("how.jump.pass") },
            { href: "#kepil", text: t("how.jump.deal") },
            { href: "#esep", text: t("how.jump.esep") },
            { href: "#timings", text: t("how.jump.timing") },
          ]}
        />
      </ContentHeader>

      <ContentSection id="passes" label={t("how.pass.label")} title={t("how.pass.title")} lead={t("how.pass.lead")}>
        <FlowSteps steps={passSteps} lanes={passLanes} lanesLabel={t("how.lanesLabel")} holderLabel={t("how.holder")} legend={legend} />
        <p className="text-small prose-width">{t("how.pass.note")}</p>
        <PartyGlance
          title={t("how.seesTitle")}
          items={[
            { key: "chain", icon: Blocks, name: t("privacy.parties.chain.name"), text: t("how.pass.sees.chain") },
            { key: "telegram", icon: Send, name: t("privacy.parties.telegram.name"), text: t("how.pass.sees.telegram") },
            { key: "creator", icon: LayoutDashboard, name: t("privacy.parties.creator.name"), text: t("how.pass.sees.creator") },
          ]}
        />
      </ContentSection>

      <ContentSection id="kepil" label={t("how.deal.label")} title={t("how.deal.title")} lead={t("how.deal.lead")}>
        <FlowSteps steps={dealSteps} lanes={dealLanes} lanesLabel={t("how.lanesLabel")} holderLabel={t("how.holder")} legend={legend} />
        <p className="text-small prose-width">{t("how.deal.otherwise")}</p>
        <MoreLink href="/d/sample">{t("how.deal.sample")}</MoreLink>
        <PartyGlance
          title={t("how.seesTitle")}
          items={[
            { key: "chain", icon: Blocks, name: t("privacy.parties.chain.name"), text: t("how.deal.sees.chain") },
            { key: "telegram", icon: Send, name: t("privacy.parties.telegram.name"), text: t("how.deal.sees.telegram") },
            { key: "kepil", icon: Landmark, name: t("privacy.parties.kepil.name"), text: t("how.deal.sees.kepil") },
          ]}
        />
      </ContentSection>

      <ContentSection id="esep" label={t("how.esep.label")} title={t("how.esep.title")} lead={t("how.esep.lead")}>
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] lg:items-start">
          <FlowSteps steps={esepSteps} />
          <aside className="surface grid gap-5 p-5 sm:p-6 lg:sticky lg:top-6">
            <ChipGroup label={t("how.esep.sent")} items={ESEP_SENT.map((k) => t(`how.esep.sentItems.${k}`))} />
            <ChipGroup label={t("how.esep.notSent")} items={ESEP_NOT_SENT.map((k) => t(`how.esep.notSentItems.${k}`))} never />
          </aside>
        </div>
      </ContentSection>

      <ContentSection id="timings" label={t("how.timing.label")} title={t("how.timing.title")} lead={t("how.timing.lead")}>
        <dl className="surface grid">
          {TIMING_ROWS.map((k) => (
            <div key={k} className="grid gap-1 border-b border-stroke px-5 py-4 last:border-b-0 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] sm:gap-6 sm:px-6">
              <dt className="text-body text-ink-2">{t(`how.timing.rows.${k}.what`)}</dt>
              <dd className="text-body font-medium tabular-nums">{t(`how.timing.rows.${k}.value`)}</dd>
            </div>
          ))}
        </dl>
        <div className="flex flex-wrap gap-x-6 gap-y-3">
          <MoreLink href="/status">{t("how.timing.live")}</MoreLink>
          <MoreLink href="/privacy">{t("how.privacyLink")}</MoreLink>
        </div>
      </ContentSection>

      <KeepReading keys={["privacy", "creators", "status"]} />
    </ContentPage>
  );
}

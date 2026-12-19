"use client";

// /styleguide/flow/kit/deal-bot (job D3, .loop/web/flow-spec.md §4.4a, §4.15, D11): the bot step for four steps and
// two sides, the step change, the demo controls and every §4.15 answer, each on the dark and the light theme.
// The samples are built from mocks/deal-buyer-delivered.json and run through the real deriveDeal(), so each cell shows
// the step and the controls the deal page would pick. Nothing here calls the API: the demo server is simulated.
// Query (read by PreviewFrame): ?demo=1 starts with the demo-server line in the bot steps; ?answer=ok|401|deadline|
// already|limit|address|other|network sets the simulated answer; ?rm=1 forces reduced motion; ?lang=ru|kk switches
// every word.

import { Suspense, useState, type ReactNode } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, ChevronRight, RotateCcw } from "lucide-react";
import { BotStep } from "@/components/deal/parts/bot-step";
import { DemoActions } from "@/components/deal/parts/demo-actions";
import { GlassCard } from "@/components/primitives/glass-card";
import { PreviewFrame, usePreview } from "@/components/preview/preview-frame";
import { PublicShell } from "@/components/shell/public-shell";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { ApiError } from "@/lib/api";
import type { DealDTO, DealRole } from "@/lib/dto";
import { deriveDeal, type BotStepKind, type DemoAction } from "@/lib/flow/deal-view";
import { clockDateTime } from "@/lib/flow/time";
import { useT } from "@/lib/i18n";
import { dealBot } from "@/lib/i18n/flow/deal-bot";
import { fillTemplate } from "@/lib/i18n/flow/pass-status";
import { cn } from "@/lib/utils";
import dealDelivered from "@/mocks/deal-buyer-delivered.json";

/** 20 Dec 2026, 14:00 in Almaty: the frozen clock of this page. */
const FROZEN_NOW = Date.parse("2026-12-20T09:00:00Z");

type Theme = "dark" | "light";
type Answer = "ok" | "unauthorized" | "deadline" | "already" | "limit" | "address" | "other" | "network";
type SetId = "offeredBuyer" | "offeredSeller" | "offeredMine" | "inProgress" | "delivered" | "off";
type ErrorRow = Exclude<Answer, "ok">;

const STEPS: readonly BotStepKind[] = ["waitOther", "accept", "deliver", "verdict"];
const ROLES: readonly DealRole[] = ["buyer", "seller"];
const ANSWERS: readonly Answer[] = ["ok", "unauthorized", "deadline", "already", "limit", "address", "other", "network"];
const ANSWER_PARAM: Record<string, Answer> = {
  ok: "ok",
  "401": "unauthorized",
  unauthorized: "unauthorized",
  deadline: "deadline",
  already: "already",
  limit: "limit",
  address: "address",
  other: "other",
  network: "network",
};
const SETS: readonly SetId[] = ["offeredBuyer", "offeredSeller", "offeredMine", "inProgress", "delivered", "off"];

// ---------- sample deals (a service deal; the server's DTO shape, mocks are read only)

const BASE = dealDelivered as DealDTO;
const ZERO = { zat: "0", zec: "0" };
const OFFERED_AT = [{ at: "2026-12-19T13:00:00Z", type: "offered" as const }];
/** Not a real address: a placeholder that passes the page's own check (the server is simulated here). */
const SAMPLE_ADDRESS = "utest1PLACEHOLDERbuyerrefund";

function sample(role: DealRole, kind: "offeredMine" | "offeredTheirs" | "inProgress" | "delivered", demo = false): DealDTO {
  const base: DealDTO = { ...BASE, role, demo, payTo: null, payout: null, spendableInBlocks: null };
  switch (kind) {
    case "offeredMine":
      return { ...base, status: "offered", myAddress: SAMPLE_ADDRESS, funded: ZERO, acceptBy: null, timeline: OFFERED_AT };
    case "offeredTheirs":
      return { ...base, status: "offered", myAddress: null, funded: ZERO, acceptBy: null, timeline: OFFERED_AT };
    case "inProgress":
      return { ...base, status: "in_progress", acceptBy: null, timeline: BASE.timeline.filter((e) => e.type !== "delivered") };
    case "delivered":
      return base;
  }
}

/** The deal that puts each side on each step, if the view model ever does. */
const STEP_SAMPLE: Record<BotStepKind, (role: DealRole, demo: boolean) => DealDTO> = {
  waitOther: (role, demo) => sample(role, "offeredMine", demo),
  accept: (role, demo) => sample(role, "offeredTheirs", demo),
  deliver: (role, demo) => sample(role, "inProgress", demo),
  verdict: (role, demo) => sample(role, "delivered", demo),
};

const SET_SAMPLE: Record<SetId, DealDTO> = {
  offeredBuyer: sample("buyer", "offeredTheirs", true),
  offeredSeller: sample("seller", "offeredTheirs", true),
  offeredMine: sample("buyer", "offeredMine", true),
  inProgress: sample("seller", "inProgress", true),
  delivered: sample("buyer", "delivered", true),
  off: sample("buyer", "offeredTheirs", false),
};

/** The view model's own picks: the controls each sample gets (empty when the server isn't in demo mode). */
const SET_ACTIONS: Record<SetId, DemoAction[]> = Object.fromEntries(
  SETS.map((id) => [id, deriveDeal(SET_SAMPLE[id], null, FROZEN_NOW).demoActions]),
) as Record<SetId, DemoAction[]>;

/** Each §4.15 row: on which sample, under which button. */
const ERROR_ROWS: { row: ErrorRow; set: SetId; action: DemoAction }[] = [
  { row: "unauthorized", set: "offeredBuyer", action: "accept" },
  { row: "deadline", set: "offeredSeller", action: "accept" },
  { row: "already", set: "offeredBuyer", action: "accept" },
  { row: "limit", set: "offeredSeller", action: "accept" },
  { row: "address", set: "offeredSeller", action: "accept" },
  { row: "other", set: "delivered", action: "confirm" },
  { row: "network", set: "inProgress", action: "delivered" },
];

/** What the server says for each answer (its own English texts, packages/core/src/deals.ts). */
function serverError(answer: ErrorRow, addressMessage: string): ApiError {
  switch (answer) {
    case "unauthorized":
      return new ApiError("unauthorized", "This side of the deal belongs to a Telegram account: use the bot", 401);
    case "deadline":
      return new ApiError("conflict", "The deadline of this deal has passed", 409);
    case "already":
      return new ApiError("conflict", "Already accepted", 409);
    case "limit":
      return new ApiError("conflict", "Kepil is at its limit right now, try later", 409);
    case "address":
      return new ApiError("invalid", addressMessage, 400);
    case "other":
      return new ApiError("conflict", "This deal is no longer open", 409);
    case "network":
      return new ApiError("unavailable", "Can't reach the server. Check your connection.", 0);
  }
}

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export default function DealBotKitPage() {
  return (
    <PublicShell width="landing" nav>
      <Suspense fallback={null}>
        <Frame />
      </Suspense>
    </PublicShell>
  );
}

function Frame() {
  const query = useSearchParams();
  return (
    <PreviewFrame area="kit" fixture="deal-bot" query={query} now={FROZEN_NOW}>
      <Kit />
    </PreviewFrame>
  );
}

function Kit() {
  const t = useT(dealBot);
  const rm = usePreview()?.rm ?? false;
  return (
    <div className="mx-auto grid w-full max-w-landing min-w-0 grid-cols-1 gap-16 px-4 pt-12 pb-24 sm:px-6">
      <header className="grid max-w-[44rem] gap-3">
        <p className="text-label">{t("kit.eyebrow")}</p>
        <h1 className="text-h1">{t("kit.title")}</h1>
        <p className="prose-width text-lead">{t("kit.lead")}</p>
        <p className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <Link
            href="/styleguide"
            transitionTypes={["nav-back"]}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-chip text-small underline decoration-stroke-strong underline-offset-4 hover:text-ink sm:min-h-0"
          >
            <ArrowLeft aria-hidden className="size-3.5" />
            {t("kit.back")}
          </Link>
          <span className="text-label" data-rm={rm ? "1" : "0"}>
            {t(rm ? "kit.motion.reduced" : "kit.motion.full")}
          </span>
        </p>
      </header>
      <StepsSection />
      <ChangeSection />
      <DemoSection />
      <ErrorsSection />
    </div>
  );
}

// ---------- The bot step: 4 steps × 2 sides (§4.4a)

function StepsSection() {
  const t = useT(dealBot);
  const startDemo = usePreview()?.params.demo === "1";
  const [demo, setDemo] = useState(startDemo);
  return (
    <KitSection
      id="steps"
      code="BotStep"
      title={t("kit.steps.title")}
      note={t("kit.steps.note")}
      stack
      action={
        <>
          <span className="text-small" id="kit-server">
            {t("kit.server.label")}
          </span>
          <ToggleGroup
            type="single"
            value={demo ? "demo" : "live"}
            onValueChange={(v) => {
              if (v === "demo" || v === "live") setDemo(v === "demo");
            }}
            aria-labelledby="kit-server"
            className="w-fit max-w-full flex-wrap"
          >
            <ToggleGroupItem value="live">{t("kit.server.live")}</ToggleGroupItem>
            <ToggleGroupItem value="demo">{t("kit.server.demo")}</ToggleGroupItem>
          </ToggleGroup>
        </>
      }
    >
      {() => (
        <div className="grid min-w-0 gap-4 md:grid-cols-2">
          {STEPS.flatMap((step) =>
            ROLES.map((role) => <StepCell key={`${step}:${role}`} step={step} role={role} demo={demo} />),
          )}
        </div>
      )}
    </KitSection>
  );
}

function StepCell({ step, role, demo }: { step: BotStepKind; role: DealRole; demo: boolean }) {
  const t = useT(dealBot);
  const deal = STEP_SAMPLE[step](role, demo);
  const view = deriveDeal(deal, null, FROZEN_NOW);
  const label = t("kit.steps.cell", { step: t(`kit.stepName.${step}`), role: t(`kit.role.${role}`) });
  return (
    <Case label={label} quiet={view.botStep === null}>
      {view.botStep === null ? (
        <p className="max-w-[36ch] self-center justify-self-center py-6 text-center text-small" data-no-step={step}>
          {t(step === "deliver" ? "kit.steps.none.deliver" : "kit.steps.none.verdict")}
        </p>
      ) : (
        <StateCard step={view.botStep}>
          <BotStep step={view.botStep} role={deal.role} deal={deal} demo={deal.demo === true} />
        </StateCard>
      )}
    </Case>
  );
}

/** A stand-in for the deal page's state card: its title, then the bot step as its last block (16 px below). */
function StateCard({ step, children }: { step: BotStepKind; children: ReactNode }) {
  const t = useT(dealBot);
  const date = <span className="whitespace-nowrap tabular-nums">{clockDateTime(BASE.terms.deliverBy, t.lang, FROZEN_NOW)}</span>;
  const title = step === "deliver" ? fillTemplate(t("kit.steps.card.deliver"), { date }) : t(`kit.steps.card.${step}`);
  return (
    <GlassCard spotlight={false} className="grid min-w-0 gap-4 rounded-card p-5 sm:p-6">
      <h3 className="text-h2">{title}</h3>
      {children}
    </GlassCard>
  );
}

// ---------- The step changing while the page is open (§4.4a motion)

/** The buyer who got the invite: accept in the bot, then (after payment and delivery) answer. */
const CHANGE_PATH: readonly BotStepKind[] = ["accept", "verdict"];

function ChangeSection() {
  const t = useT(dealBot);
  const [i, setI] = useState(0);
  const step = CHANGE_PATH[i % CHANGE_PATH.length];
  const deal = sample("buyer", step === "accept" ? "offeredTheirs" : "delivered");
  return (
    <KitSection
      id="change"
      code="BotStep"
      title={t("kit.change.title")}
      note={t("kit.change.note")}
      action={
        <Button type="button" variant="secondary" onClick={() => setI((n) => n + 1)}>
          {t("kit.change.next")}
          <ChevronRight aria-hidden />
        </Button>
      }
    >
      {() => (
        <Case label={t("kit.steps.cell", { step: t(`kit.stepName.${step}`), role: t("kit.role.buyer") })}>
          <StateCard step={step}>
            <BotStep step={step} role="buyer" deal={deal} demo={false} />
          </StateCard>
        </Case>
      )}
    </KitSection>
  );
}

// ---------- Demo controls (§4.15), with a simulated server

function DemoSection() {
  const t = useT(dealBot);
  const params = usePreview()?.params ?? {};
  const [answer, setAnswer] = useState<Answer>(ANSWER_PARAM[params.answer ?? ""] ?? "ok");
  const [round, setRound] = useState(0);

  const onAction = async () => {
    await wait(700);
    if (answer !== "ok") throw serverError(answer, t("kit.errors.serverMessage"));
  };

  return (
    <KitSection
      id="demo"
      code="DemoActions"
      title={t("kit.demo.title")}
      note={t("kit.demo.note")}
      action={
        <>
          <span className="text-small" id="kit-answer">
            {t("kit.demo.answer")}
          </span>
          <ToggleGroup
            type="single"
            value={answer}
            onValueChange={(v) => {
              if (ANSWERS.includes(v as Answer)) setAnswer(v as Answer);
            }}
            aria-labelledby="kit-answer"
            className="w-fit max-w-full flex-wrap"
          >
            {ANSWERS.map((a) => (
              <ToggleGroupItem key={a} value={a}>
                {t(`kit.demo.answers.${a}`)}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          <Button type="button" variant="secondary" onClick={() => setRound((n) => n + 1)}>
            <RotateCcw aria-hidden />
            {t("kit.demo.reset")}
          </Button>
        </>
      }
    >
      {() => (
        <div className="grid min-w-0 gap-3">
          {SETS.map((id) => {
            const deal = SET_SAMPLE[id];
            return (
              <Case key={id} label={t(`kit.demo.sets.${id}`)} note={id === "off" ? t("kit.demo.offNote") : undefined}>
                <DemoActions
                  key={`${id}:${round}`}
                  demo={deal.demo === true}
                  actions={SET_ACTIONS[id]}
                  role={deal.role}
                  network="testnet"
                  headingAs="h3"
                  onAction={onAction}
                />
              </Case>
            );
          })}
        </div>
      )}
    </KitSection>
  );
}

// ---------- Every answer, inline under its button (§4.15 table)

function ErrorsSection() {
  const t = useT(dealBot);
  const noop = async () => {};
  return (
    <KitSection id="errors" code="DemoActions" title={t("kit.errors.title")} note={t("kit.errors.note")}>
      {() => (
        <div className="grid min-w-0 gap-3">
          <Case label={t("kit.errors.client")}>
            <DemoActions
              actions={SET_ACTIONS.offeredBuyer}
              role="buyer"
              network="testnet"
              headingAs="h3"
              onAction={noop}
              preview={{ address: "zs1notatestnetaddress", invalid: true }}
            />
          </Case>
          {ERROR_ROWS.map(({ row, set, action }) => {
            const deal = SET_SAMPLE[set];
            return (
              <Case key={row} label={t(`kit.errors.rows.${row}`)}>
                <DemoActions
                  actions={SET_ACTIONS[set]}
                  role={deal.role}
                  network="testnet"
                  headingAs="h3"
                  onAction={noop}
                  preview={{
                    address: action === "accept" ? SAMPLE_ADDRESS : undefined,
                    error: { action, error: serverError(row, t("kit.errors.serverMessage")) },
                  }}
                />
              </Case>
            );
          })}
        </div>
      )}
    </KitSection>
  );
}

// ---------- layout

/** One sample inside a panel: a label, then the part. */
function Case({ label, note, quiet = false, children }: { label: string; note?: string; quiet?: boolean; children: ReactNode }) {
  return (
    <div
      className={cn(
        "grid min-w-0 gap-3 rounded-card border border-stroke p-3 sm:p-4",
        quiet ? "grid-rows-[auto_1fr] border-dashed" : "content-start",
      )}
    >
      <div className="grid gap-1">
        <p className="text-label">{label}</p>
        {note && <p className="text-small">{note}</p>}
      </div>
      {children}
    </div>
  );
}

/** A section: its notes and controls on top, then the same parts on a dark and a light panel. */
function KitSection({
  id,
  code,
  title,
  note,
  action,
  stack = false,
  children,
}: {
  id: string;
  code: string;
  title: string;
  note: string;
  action?: ReactNode;
  /** The two theme panels one above the other (for wide contents), not side by side. */
  stack?: boolean;
  children: (theme: Theme) => ReactNode;
}) {
  return (
    <section id={id} aria-labelledby={`${id}-h`} className="grid min-w-0 scroll-mt-24 gap-6 border-t border-stroke pt-12">
      <header className="grid max-w-[44rem] min-w-0 content-start gap-2">
        <code className="font-mono text-label">{code}</code>
        <h2 id={`${id}-h`} className="text-h2">
          {title}
        </h2>
        <p className="prose-width text-small">{note}</p>
        {action && <div className="mt-2 flex flex-wrap items-center gap-2">{action}</div>}
      </header>
      <div className={cn("grid min-w-0 gap-4", !stack && "md:grid-cols-2")}>
        <ThemePanel theme="dark">{children("dark")}</ThemePanel>
        <ThemePanel theme="light">{children("light")}</ThemePanel>
      </div>
    </section>
  );
}

/** The tokens are CSS variables set by `.dark` and `.light`, so a panel renders in its theme on either page theme. */
function ThemePanel({ theme, children }: { theme: Theme; children: ReactNode }) {
  const t = useT(dealBot);
  return (
    <div data-theme-panel={theme} className={cn(theme, "grid min-w-0 content-start gap-3 rounded-card border border-stroke bg-bg-2 p-3 text-ink sm:p-5")}>
      <p className="text-label">{t(theme === "dark" ? "kit.dark" : "kit.light")}</p>
      {children}
    </div>
  );
}

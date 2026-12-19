"use client";

// /styleguide/flow/kit/pass-guide (job P5, .loop/web/flow-spec.md §3.16, §3.17, D8): the coach marks, "What just
// happened" and Delete my data (allowed, partly paid, the three refusal lines and the done state), each on the dark
// and the light theme. Sample passes from mocks/*.json; the server is simulated, so nothing here calls the API.
// The 204 path runs the real forgetPassMemory(): this page seeds the device memory of the two sample passes and
// shows whether it is still stored.
// Query (read by PreviewFrame): ?coach=awaiting|seen|in picks the first tip; ?unfold=1 plays the recap on load;
// ?tray=forget|partial opens that confirmation on load (in the dark panel); ?answer=204|409|offline sets the
// simulated server answer; ?rm=1 forces reduced motion; ?lang=ru|kk switches every word.

import { Suspense, useState, useSyncExternalStore, type ReactNode } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, ChevronRight, Play, RotateCcw } from "lucide-react";
import { Coach } from "@/components/pass/parts/coach";
import { DataDeleted, DeleteMyData } from "@/components/pass/parts/forget";
import { WhatHappened } from "@/components/pass/parts/what-happened";
import { PreviewFrame, usePreview } from "@/components/preview/preview-frame";
import { PublicShell } from "@/components/shell/public-shell";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { ApiError } from "@/lib/api";
import type { PassDTO } from "@/lib/dto";
import { readPassMemory, writePassMemory } from "@/lib/flow/pass-memory";
import { derivePass } from "@/lib/flow/pass-view";
import type { PassStatusKey } from "@/lib/flow/status";
import { useT } from "@/lib/i18n";
import { passGuide } from "@/lib/i18n/flow/pass-guide";
import { cn } from "@/lib/utils";
import passActive from "@/mocks/pass-active.json";
import passExpired from "@/mocks/pass-expired.json";
import passPartial from "@/mocks/pass-partial.json";

/** 19 Dec 2026, 20:00 in Almaty: the frozen clock of this page. */
const FROZEN_NOW = Date.parse("2026-12-19T15:00:00Z");

const ACTIVE = passActive as PassDTO;
const EXPIRED = passExpired as PassDTO;
const PARTIAL = passPartial as PassDTO;
const VIEW = {
  active: derivePass(ACTIVE, null, FROZEN_NOW),
  expired: derivePass(EXPIRED, null, FROZEN_NOW),
  partial: derivePass(PARTIAL, null, FROZEN_NOW),
};

type Theme = "dark" | "light";
type Step = "awaiting" | "seen" | "in";
type Answer = "ok" | "conflict" | "telegram" | "offline";
type CaseId = "expired" | "partial";

const STEPS: readonly Step[] = ["awaiting", "seen", "in"];
const STEP_KEY: Record<Step, PassStatusKey> = { awaiting: "awaiting", seen: "seen", in: "youreIn" };
const ANSWERS: readonly Answer[] = ["ok", "conflict", "telegram", "offline"];
const ANSWER_PARAM: Record<string, Answer> = { "204": "ok", "409": "conflict", "401": "telegram", offline: "offline" };
/** The refusal a pass with no access gets (the server's FORGET_REFUSED_CONFIRMING, word for word). */
const REFUSED_CONFIRMING = "A payment to this pass is still confirming. Try again in a few minutes.";
/** The 401 for a pass a Telegram account holds (the server's FORGET_REFUSED_TELEGRAM, word for word). */
const REFUSED_TELEGRAM = "This pass is linked to a Telegram account. Delete it from the bot: send /forget.";

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

const noSubscribe = () => () => {};
/** "10": the expired sample's memory is stored, the partial one's is gone. */
const memorySnapshot = () => `${readPassMemory(EXPIRED.number) ? 1 : 0}${readPassMemory(PARTIAL.number) ? 1 : 0}`;
/** Writes { last, exp, gate: 0 } for both samples; nothing on the server. Returns nothing (a useState initializer). */
function seedMemory(): null {
  if (typeof window === "undefined") return null;
  writePassMemory(EXPIRED);
  writePassMemory(PARTIAL);
  return null;
}

/** The simulated POST /api/passes/:token/forget: 204, a 409 or 401 refusal, or no connection, after 700 ms. */
function simulate(answer: Answer): () => Promise<void> {
  return async () => {
    await wait(700);
    if (answer === "conflict") throw new ApiError("conflict", REFUSED_CONFIRMING, 409);
    if (answer === "telegram") throw new ApiError("unauthorized", REFUSED_TELEGRAM, 401);
    if (answer === "offline") throw new ApiError("unavailable", "Can't reach the server. Check your connection.", 0);
  };
}

export default function PassGuideKitPage() {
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
    <PreviewFrame area="kit" fixture="pass-guide" query={query} now={FROZEN_NOW}>
      <Kit />
    </PreviewFrame>
  );
}

function Kit() {
  const t = useT(passGuide);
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
      <CoachSection />
      <HappenedSection />
      <ForgetSection />
    </div>
  );
}

// ---------- Coach marks (§3.16)

function CoachSection() {
  const t = useT(passGuide);
  const first = usePreview()?.params.coach;
  const [step, setStep] = useState<Step>(STEPS.includes(first as Step) ? (first as Step) : "awaiting");
  const next = () => setStep((s) => STEPS[(STEPS.indexOf(s) + 1) % STEPS.length]);
  return (
    <KitSection
      id="coach"
      code="Coach"
      title={t("kit.coach.title")}
      note={t("kit.coach.note")}
      action={
        <>
          <ToggleGroup
            type="single"
            value={step}
            onValueChange={(v) => {
              if (STEPS.includes(v as Step)) setStep(v as Step);
            }}
            aria-label={t("kit.coach.state")}
            className="w-fit max-w-full flex-wrap"
          >
            {STEPS.map((s) => (
              <ToggleGroupItem key={s} value={s}>
                {t(`kit.coach.${s}`)}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          <Button type="button" variant="secondary" onClick={next}>
            {t("kit.coach.next")}
            <ChevronRight aria-hidden />
          </Button>
        </>
      }
    >
      {() => <Coach state={STEP_KEY[step]} />}
    </KitSection>
  );
}

// ---------- What just happened (§3.16)

function HappenedSection() {
  const t = useT(passGuide);
  const autoplay = usePreview()?.params.unfold === "1";
  const [run, setRun] = useState(autoplay ? 1 : 0);
  return (
    <KitSection
      id="happened"
      code="WhatHappened"
      title={t("kit.happened.title")}
      note={t("kit.happened.note")}
      action={
        <Button type="button" variant="secondary" onClick={() => setRun((n) => n + 1)}>
          <Play aria-hidden />
          {t("kit.happened.play")}
        </Button>
      }
    >
      {() => <WhatHappened key={run} paidZec={VIEW.active.paidZec} unfold={run > 0} />}
    </KitSection>
  );
}

// ---------- Delete my data (§3.17, D8)

function ForgetSection() {
  const t = useT(passGuide);
  const params = usePreview()?.params ?? {};
  const [answer, setAnswer] = useState<Answer>(ANSWER_PARAM[params.answer ?? ""] ?? "ok");
  const openOnLoad = params.tray === "forget" ? "expired" : params.tray === "partial" ? "partial" : null;
  const [deleted, setDeleted] = useState<Record<CaseId, boolean>>({ expired: false, partial: false });
  const [round, setRound] = useState(0);
  // Seed the device memory of both sample passes in the first browser render (the server has no storage), the way
  // PreviewFrame's ?stored does. Every re-render reads it back, so a 204 (forgetPassMemory) shows as "removed".
  useState(seedMemory);
  const stored = useSyncExternalStore(noSubscribe, memorySnapshot, () => null);

  const reset = () => {
    seedMemory();
    setDeleted({ expired: false, partial: false });
    setRound((n) => n + 1);
  };
  const done = (id: CaseId) => () => setDeleted((d) => ({ ...d, [id]: true }));

  const forget = simulate(answer);
  const memoryLine = (id: CaseId, n: number) =>
    t("kit.forget.memory", {
      n,
      state: stored === null ? "…" : t(stored[id === "expired" ? 0 : 1] === "1" ? "kit.forget.stored" : "kit.forget.removed"),
    });

  return (
    <KitSection
      id="forget"
      code="DeleteMyData · DataDeleted"
      title={t("kit.forget.title")}
      note={t("kit.forget.note")}
      extra={
        <div className="grid gap-1 text-small text-ink" role="status" data-kit-memory="">
          <p>{memoryLine("expired", EXPIRED.number)}</p>
          <p>{memoryLine("partial", PARTIAL.number)}</p>
        </div>
      }
      action={
        <>
          <span className="text-small" id="kit-answer">
            {t("kit.forget.answer")}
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
                {t(`kit.forget.answers.${a}`)}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          <Button type="button" variant="secondary" onClick={reset}>
            <RotateCcw aria-hidden />
            {t("kit.forget.reset")}
          </Button>
        </>
      }
    >
      {(theme) => (
        <div className="grid min-w-0 gap-3">
          <Case label={t("kit.forget.expired", { n: EXPIRED.number })}>
            {deleted.expired ? (
              <DataDeleted coin={false} headingAs="h3" />
            ) : (
              <DeleteMyData
                key={`expired:${round}`}
                number={EXPIRED.number}
                canForget={VIEW.expired.canForget}
                reason={VIEW.expired.forgetReason}
                paidZec={VIEW.expired.paidZec}
                forget={forget}
                onDeleted={done("expired")}
                defaultOpen={theme === "dark" && openOnLoad === "expired"}
              />
            )}
          </Case>
          <Case label={t("kit.forget.partial", { n: PARTIAL.number })}>
            {deleted.partial ? (
              <DataDeleted coin={false} headingAs="h3" />
            ) : (
              <DeleteMyData
                key={`partial:${round}`}
                number={PARTIAL.number}
                canForget={VIEW.partial.canForget}
                reason={VIEW.partial.forgetReason}
                paidZec={VIEW.partial.paidZec}
                partial
                forget={forget}
                onDeleted={done("partial")}
                defaultOpen={theme === "dark" && openOnLoad === "partial"}
              />
            )}
          </Case>
          <Case label={t("kit.forget.refusedTitle")}>
            <div className="grid gap-4">
              {REFUSED_LINES.map(({ line, reason, held }) => (
                <div key={line} className="grid gap-1.5">
                  <p className="text-label">{t(`kit.forget.reasons.${line}`)}</p>
                  <DeleteMyData number={ACTIVE.number} canForget={false} reason={reason} held={held} paidZec={VIEW.active.paidZec} />
                </div>
              ))}
            </div>
          </Case>
          <Case label={t("kit.forget.doneTitle")} note={t("kit.forget.doneNote")}>
            <DataDeleted headingAs="h3" className="py-4" />
          </Case>
        </div>
      )}
    </KitSection>
  );
}

/** Every line shown in place of the button: the server's words for a pass a Telegram account holds, and the web's. */
const REFUSED_LINES = [
  { line: "access", reason: "access", held: true },
  { line: "accessWeb", reason: "access", held: false },
  { line: "lifetime", reason: "lifetime", held: true },
  { line: "lifetimeWeb", reason: "lifetime", held: false },
  { line: "telegram", reason: "telegram", held: true },
  { line: "confirming", reason: "confirming", held: false },
] as const;

// ---------- layout

/** One sample inside a panel: a label, then the part as it sits at the bottom of the pass page. */
function Case({ label, note, children }: { label: string; note?: string; children: ReactNode }) {
  return (
    <div className="grid min-w-0 gap-3 rounded-card border border-stroke p-4">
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
  extra,
  action,
  children,
}: {
  id: string;
  code: string;
  title: string;
  note: string;
  extra?: ReactNode;
  action?: ReactNode;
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
        {extra}
        {action && <div className="mt-2 flex flex-wrap items-center gap-2">{action}</div>}
      </header>
      <div className="grid min-w-0 gap-4 md:grid-cols-2">
        <ThemePanel theme="dark">{children("dark")}</ThemePanel>
        <ThemePanel theme="light">{children("light")}</ThemePanel>
      </div>
    </section>
  );
}

/** The tokens are CSS variables set by `.dark` and `.light`, so a panel renders in its theme on either page theme. */
function ThemePanel({ theme, children }: { theme: Theme; children: ReactNode }) {
  const t = useT(passGuide);
  return (
    <div data-theme-panel={theme} className={cn(theme, "grid min-w-0 content-start gap-3 rounded-card border border-stroke bg-bg-2 p-3 text-ink sm:p-5")}>
      <p className="text-label">{t(theme === "dark" ? "kit.dark" : "kit.light")}</p>
      {children}
    </div>
  );
}

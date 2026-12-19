"use client";

// /styleguide/flow/kit/pass-cards (job P3, .loop/web/flow-spec.md §3.6, §3.8–§3.11, D2, D3): the pass status cards
// SeenCard, YoureIn and MemberCard (member, lifetime, grace, expired), each on the dark and the light theme, with
// sample passes from mocks/*.json and a frozen clock. No API is called and there is no coin, so no canvas.
// Query (read by PreviewFrame): ?play=1 plays the You're in moment on load; ?rm=1 forces reduced motion
// (crossfades only); ?lang=ru|kk switches every word (lib/i18n/flow/pass-status.ts and states.ts).

import { Suspense, useState, type ReactNode } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, Play, RotateCcw } from "lucide-react";
import { MemberCard } from "@/components/pass/parts/member-card";
import { SeenCard } from "@/components/pass/parts/seen-card";
import { YoureIn } from "@/components/pass/parts/youre-in";
import { PreviewFrame, useNow, usePreview } from "@/components/preview/preview-frame";
import { PublicShell } from "@/components/shell/public-shell";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import type { PassDTO } from "@/lib/dto";
import { accessUntil, zatToZec } from "@/lib/flow/pass-view";
import { zecToZat } from "@/lib/flow/status";
import { clockDateTime, clockSpan } from "@/lib/flow/time";
import { useT } from "@/lib/i18n";
import { fillTemplate, passStatus } from "@/lib/i18n/flow/pass-status";
import { cn } from "@/lib/utils";
import passActive from "@/mocks/pass-active.json";
import passExpired from "@/mocks/pass-expired.json";
import passGrace from "@/mocks/pass-grace.json";
import passLifetime from "@/mocks/pass-lifetime.json";

/** 19 Dec 2026, 20:00 in Almaty: the frozen clock of every card here. */
const FROZEN_NOW = Date.parse("2026-12-19T15:00:00Z");
const DAY_MS = 86_400_000;

const ACTIVE = passActive as PassDTO;
const GRACE = passGrace as PassDTO;
const EXPIRED = passExpired as PassDTO;
const LIFETIME = passLifetime as PassDTO;
/** The payment the seen card shows: the active pass's amount, on the network 40 s before the frozen clock. */
const SEEN_PAYMENT = { at: new Date(FROZEN_NOW - 40_000).toISOString(), zec: ACTIVE.quote.zec };

/** Sum of a pass's payments, exact (PassView.paidZec does the same on the pass page). */
const paidOf = (p: PassDTO) => zatToZec(p.payments.reduce((s, x) => s + (zecToZat(x.zec) ?? BigInt(0)), BigInt(0)));

type Theme = "dark" | "light";

/*
 * Preview only. The dark panel sits inside <html class="light"> when the page theme is light, and the
 * `.light .glass-hero` rules of globals.css (light fill, dark text-2) reach into it. This restores the dark
 * recipe there, so each panel shows its own theme. The pass page has one theme and needs none of this.
 */
const PANEL_CSS = `.light [data-theme-panel="dark"] .glass-hero{background-color:color-mix(in srgb,var(--bg) 72%,transparent);background-image:radial-gradient(140% 60% at 18% -12%,rgba(255,255,255,.16),transparent 52%),radial-gradient(90% 50% at 100% 118%,rgba(255,255,255,.07),transparent 60%),linear-gradient(180deg,rgba(255,255,255,.05),transparent 30%,transparent 70%,rgba(255,255,255,.03));box-shadow:inset 0 1px 0 rgba(255,255,255,.22),inset 0 -1px 0 rgba(0,0,0,.35),inset 1px 0 0 rgba(255,255,255,.06),inset -1px 0 0 rgba(255,255,255,.04),inset 0 0 32px rgba(255,255,255,.035),var(--glass-shadow);--text-2:#d6d3d1;--text-3:#d6d3d1}
.light [data-theme-panel="dark"] .specular::after{background:radial-gradient(280px circle at var(--mx,50%) var(--my,0%),rgba(255,255,255,.075),transparent 65%)}`;

export default function PassCardsKitPage() {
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
    <PreviewFrame area="kit" fixture="pass-cards" query={query} now={FROZEN_NOW}>
      <Kit />
    </PreviewFrame>
  );
}

function Kit() {
  const t = useT(passStatus);
  const rm = usePreview()?.rm ?? false;
  return (
    <div className="mx-auto grid w-full max-w-landing min-w-0 grid-cols-1 gap-16 px-4 pt-12 pb-24 sm:px-6">
      <style>{PANEL_CSS}</style>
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
      <SeenSection />
      <InSection />
      <MemberSection />
      <GraceSection />
      <ExpiredSection />
    </div>
  );
}

// ---------- Payment seen (§3.6)

function SeenSection() {
  const t = useT(passStatus);
  const now = useNow();
  const [run, setRun] = useState(0);
  return (
    <KitSection
      id="seen"
      code="SeenCard"
      title={t("kit.seen.title")}
      note={t("kit.seen.note")}
      action={
        <Button type="button" variant="secondary" onClick={() => setRun((n) => n + 1)}>
          <RotateCcw aria-hidden />
          {t("kit.seen.replay")}
        </Button>
      }
    >
      {() => <SeenCard key={run} payment={SEEN_PAYMENT} now={now} enter={run > 0} headingAs="h3" />}
    </KitSection>
  );
}

// ---------- You're in (§3.8, D2, D3)

function InSection() {
  const t = useT(passStatus);
  const now = useNow();
  const autoplay = usePreview()?.params.play === "1";
  const [kind, setKind] = useState<"days" | "lifetime">("days");
  // `run` remounts the cards; `play` says whether that mount plays the moment (a length change doesn't).
  const [state, setState] = useState({ run: 0, play: autoplay });
  const pass = kind === "lifetime" ? LIFETIME : ACTIVE;
  return (
    <KitSection
      id="in"
      code="YoureIn"
      title={t("kit.in.title")}
      note={t("kit.in.note")}
      extra={
        <>
          <p className="prose-width text-small">{t("kit.in.steps")}</p>
          <p className="prose-width text-small">{t("kit.in.reduced")}</p>
        </>
      }
      action={
        <>
          <Button type="button" variant="secondary" onClick={() => setState((s) => ({ run: s.run + 1, play: true }))}>
            <Play aria-hidden />
            {t("kit.in.play")}
          </Button>
          <ToggleGroup
            type="single"
            value={kind}
            onValueChange={(v) => {
              if (v !== "days" && v !== "lifetime") return;
              setKind(v);
              setState((s) => ({ run: s.run + 1, play: false }));
            }}
            aria-label={t("kit.in.period")}
            className="w-fit max-w-full"
          >
            <ToggleGroupItem value="days">{t("kit.in.days")}</ToggleGroupItem>
            <ToggleGroupItem value="lifetime">{t("kit.in.lifetime")}</ToggleGroupItem>
          </ToggleGroup>
        </>
      }
    >
      {(theme) => (
        <YoureIn
          key={`${kind}:${state.run}`}
          expiresAt={pass.expiresAt}
          lifetime={pass.lifetime}
          paidZec={paidOf(pass)}
          telegramUrl={pass.telegramUrl}
          play={state.play}
          // Both panels play; only the first one moves focus and speaks, as the one card on a pass page would.
          announce={theme === "dark"}
          now={now}
          headingAs="h3"
        />
      )}
    </KitSection>
  );
}

// ---------- Active and lifetime (§3.9, §3.12 date roll)

function MemberSection() {
  const t = useT(passStatus);
  const now = useNow();
  const [exp, setExp] = useState(ACTIVE.expiresAt ?? new Date(FROZEN_NOW + 30 * DAY_MS).toISOString());
  const renew = () => setExp((e) => new Date(Date.parse(e) + 30 * DAY_MS).toISOString());
  return (
    <KitSection
      id="member"
      code={'MemberCard card="member"'}
      title={t("kit.member.title")}
      note={t("kit.member.note")}
      extra={<p className="prose-width text-small">{t("kit.member.renew")}</p>}
    >
      {() => (
        <div className="grid gap-4">
          <MemberCard card="member" pass={{ ...ACTIVE, expiresAt: exp }} onRenew={renew} now={now} headingAs="h3" />
          <MemberCard card="member" pass={LIFETIME} onRenew={renew} now={now} headingAs="h3" />
        </div>
      )}
    </KitSection>
  );
}

// ---------- Grace period (§3.10)

function GraceSection() {
  const t = useT(passStatus);
  const now = useNow();
  const [pressed, setPressed] = useState(false);
  const until = accessUntil(GRACE);
  const calc =
    GRACE.expiresAt && until
      ? fillTemplate(t("kit.grace.calc"), {
          end: <Nowrap>{clockDateTime(GRACE.expiresAt, t.lang, now)}</Nowrap>,
          days: <Nowrap>{clockSpan(GRACE.plan.graceDays * 86_400, t.lang)}</Nowrap>,
          until: <Nowrap>{clockDateTime(until, t.lang, now)}</Nowrap>,
        })
      : null;
  return (
    <KitSection
      id="grace"
      code={'MemberCard card="grace"'}
      title={t("kit.grace.title")}
      note={t("kit.grace.note")}
      extra={
        <>
          {calc && (
            <p className="prose-width text-small text-ink" data-testid="grace-calc">
              {calc}
            </p>
          )}
          <Pressed on={pressed} />
        </>
      }
    >
      {() => <MemberCard card="grace" pass={GRACE} onRenew={() => setPressed(true)} now={now} headingAs="h3" />}
    </KitSection>
  );
}

// ---------- Expired (§3.11)

function ExpiredSection() {
  const t = useT(passStatus);
  const now = useNow();
  const [pressed, setPressed] = useState(false);
  return (
    <KitSection
      id="expired"
      code={'MemberCard card="expired"'}
      title={t("kit.expired.title")}
      note={t("kit.expired.note")}
      extra={<Pressed on={pressed} />}
    >
      {() => <MemberCard card="expired" pass={EXPIRED} onRenew={() => setPressed(true)} now={now} headingAs="h3" />}
    </KitSection>
  );
}

// ---------- layout

function Nowrap({ children }: { children: ReactNode }) {
  return <span className="whitespace-nowrap tabular-nums">{children}</span>;
}

/** What Renew does on the real page; announced when pressed here. */
function Pressed({ on }: { on: boolean }) {
  const t = useT(passStatus);
  return (
    <p role="status" className="prose-width text-small text-ink">
      {on ? t("kit.renewPressed") : ""}
    </p>
  );
}

/** A section: its notes and controls on top, then the same cards on a dark and a light panel. */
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
  const t = useT(passStatus);
  return (
    <div data-theme-panel={theme} className={cn(theme, "grid min-w-0 content-start gap-3 rounded-card border border-stroke bg-bg-2 p-3 text-ink sm:p-5")}>
      <p className="text-label">{t(theme === "dark" ? "kit.dark" : "kit.light")}</p>
      {children}
    </div>
  );
}

"use client";

// Style guide, flow kit: the status vocabulary (job F1, .loop/web/flow-spec.md §1.1 and §1.2). Every chip on
// the dark and the light theme side by side, the five tones, the chip's swap motion, the pay steps and the
// clock words. All copy comes from lib/i18n/flow/states.ts, so ?lang=ru and ?lang=kk read fully translated.

import { Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { NAV_BACK } from "@/components/flow/page-transition";
import { StatusChip } from "@/components/primitives/status-chip";
import { PreviewFrame } from "@/components/preview/preview-frame";
import { PublicShell } from "@/components/shell/public-shell";
import { Button } from "@/components/ui/button";
import type { DealRole } from "@/lib/dto";
import { DEAL_KEYS, PASS_KEYS, type DealStatusKey, type PassStatusKey } from "@/lib/flow/status";
import { clockDate, clockDateTime, clockRelative, clockTimer } from "@/lib/flow/time";
import { useT } from "@/lib/i18n";
import { states } from "@/lib/i18n/flow/states";
import { cn } from "@/lib/utils";

/** A fixed clock, so the examples read the same on every visit: 19 Dec 2026, 20:00 in Almaty. */
const NOW = Date.parse("2026-12-19T15:00:00Z");
const AT = "2026-12-20T16:00:00Z";
const NEXT_YEAR = "2027-01-18T06:31:00Z";

/** Deal rows: released and refunded twice, once from the side the money is for (gold) and once from the other. */
type DealRow = { key: DealStatusKey; role?: DealRole; view?: "sellerView" | "buyerView" };
const DEAL_ROWS: DealRow[] = DEAL_KEYS.flatMap((key): DealRow[] =>
  key === "released"
    ? [{ key, role: "seller", view: "sellerView" }, { key, role: "buyer", view: "buyerView" }]
    : key === "refunded"
      ? [{ key, role: "buyer", view: "buyerView" }, { key, role: "seller", view: "sellerView" }]
      : [{ key }],
);

/** The swap demo walks the golden path of a pass. */
const SWAP: PassStatusKey[] = ["awaiting", "seen", "youreIn", "active"];

type Theme = "dark" | "light";

export default function Page() {
  return (
    <PublicShell width="landing" nav>
      <Suspense fallback={null}>
        <Frame />
      </Suspense>
    </PublicShell>
  );
}

/** The preview frame: ?rm=1 (reduced motion everywhere, CSS too), noindex and the preview label. */
function Frame() {
  const query = useSearchParams();
  return (
    <PreviewFrame area="kit" fixture="status" query={query}>
      <StatusKit />
    </PreviewFrame>
  );
}

function StatusKit() {
  const t = useT(states);
  const [step, setStep] = useState(0);
  const swapKey = SWAP[step % SWAP.length];

  return (
    <div className="mx-auto grid w-full max-w-landing min-w-0 grid-cols-1 gap-16 px-4 pt-12 pb-24 sm:px-6">
      <header className="grid max-w-[44rem] gap-3">
        <p className="text-label">{t("kit.eyebrow")}</p>
        <h1 className="text-h1">{t("kit.title")}</h1>
        <p className="prose-width text-lead">{t("kit.lead")}</p>
        <p>
          <Link
            href="/styleguide/flow"
            transitionTypes={NAV_BACK}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-chip text-small underline decoration-stroke-strong underline-offset-4 hover:text-ink sm:min-h-0"
          >
            <ArrowLeft aria-hidden className="size-3.5" />
            {t("kit.back")}
          </Link>
        </p>
      </header>

      <KitSection id="pass" title={t("kit.passTitle")} note={t("kit.passNote")}>
        {() => (
          <ChipList>
            {PASS_KEYS.map((k) => (
              <ChipRow key={k} chip={<StatusChip kind="pass" status={k} />} caption={t(`kit.when.pass.${k}`)} />
            ))}
          </ChipList>
        )}
      </KitSection>

      <KitSection id="deal" title={t("kit.dealTitle")} note={t("kit.dealNote")}>
        {() => (
          <ChipList>
            {DEAL_ROWS.map(({ key, role, view }) => (
              <ChipRow
                key={`${key}:${role ?? ""}`}
                chip={<StatusChip kind="deal" status={key} role={role} />}
                caption={view ? `${t(`kit.when.deal.${key}`)} · ${t(`kit.${view}`)}` : t(`kit.when.deal.${key}`)}
              />
            ))}
          </ChipList>
        )}
      </KitSection>

      <KitSection id="tones" title={t("kit.toneTitle")} note={t("kit.toneNote")}>
        {() => (
          <ChipList>
            <ChipRow chip={<StatusChip kind="pass" status="active" />} caption={t("kit.tone.neutral")} />
            <ChipRow chip={<StatusChip kind="pass" status="awaiting" />} caption={t("kit.tone.live")} />
            <ChipRow chip={<StatusChip kind="pass" status="grace" />} caption={t("kit.tone.attention")} />
            <ChipRow chip={<StatusChip kind="pass" status="youreIn" />} caption={t("kit.tone.money")} />
            <ChipRow chip={<StatusChip kind="deal" status="released" role="seller" quiet />} caption={t("kit.tone.quiet")} />
            <ChipRow chip={<StatusChip kind="deal" status="payoutDelayed" />} caption={t("kit.tone.danger")} />
          </ChipList>
        )}
      </KitSection>

      <KitSection
        id="swap"
        title={t("kit.swapTitle")}
        note={t("kit.swapNote")}
        action={
          <Button variant="secondary" onClick={() => setStep((s) => s + 1)} aria-controls="swap-dark swap-light">
            {t("kit.swapButton")}
            <ArrowRight aria-hidden />
          </Button>
        }
      >
        {(theme) => (
          <div id={`swap-${theme}`} className="grid min-h-16 content-center gap-2" aria-live={theme === "dark" ? "polite" : undefined}>
            <StatusChip kind="pass" status={swapKey} />
            <p className="text-small">{t(`kit.when.pass.${swapKey}`)}</p>
          </div>
        )}
      </KitSection>

      <KitSection id="steps" title={t("kit.stepsTitle")} note={t("kit.stepsNote")}>
        {() => (
          // a column in a narrow panel, one line from 28rem: a wrapped row would start a line with "·"
          <ol className="grid gap-2 text-body @md:flex @md:items-center">
            {(["send", "seen", "in"] as const).map((s, i) => (
              <li key={s} className="flex items-center gap-2">
                {i > 0 && <span aria-hidden className="hidden text-ink-3 @md:inline">·</span>}
                <span className="grid size-6 place-items-center rounded-full border border-stroke-strong text-label tabular-nums text-ink-2">{i + 1}</span>
                <span className="text-ink">{t(`steps.${s}`)}</span>
              </li>
            ))}
          </ol>
        )}
      </KitSection>

      <section id="clock" aria-labelledby="clock-h" className="grid min-w-0 scroll-mt-24 gap-6 border-t border-stroke pt-12 lg:grid-cols-12">
        <header className="grid content-start gap-2 lg:col-span-4">
          <h2 id="clock-h" className="text-h2">
            {t("kit.clockTitle")}
          </h2>
          <p className="prose-width text-small">{t("kit.clockNote")}</p>
        </header>
        <dl className="surface grid min-w-0 gap-0 p-2 sm:p-3 lg:col-span-8">
          {(
            [
              ["kit.clockRow.dateTime", clockDateTime(AT, t.lang, NOW)],
              ["kit.clockRow.otherYear", clockDate(NEXT_YEAR, t.lang, NOW)],
              [
                "kit.clockRow.future",
                [NOW + (86_400 + 23 * 3600) * 1000, NOW + 14 * 60_000, NOW + 40_000].map((to) => clockRelative(to, t.lang, NOW)).join(" · "),
              ],
              ["kit.clockRow.past", clockRelative(NOW - 180_000, t.lang, NOW)],
              ["kit.clockRow.timer", clockTimer(29 * 60 + 41)],
            ] as const
          ).map(([label, value], i) => (
            <div
              key={label}
              className={cn("grid gap-1 px-3 py-3 sm:grid-cols-[12rem_minmax(0,1fr)] sm:items-baseline sm:gap-4", i > 0 && "border-t border-stroke")}
            >
              <dt className="text-small">{t(label)}</dt>
              <dd className="text-body text-ink tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  );
}

/** A section: title and note on the left (desktop), the same content on a dark and a light panel. */
function KitSection({
  id,
  title,
  note,
  action,
  children,
}: {
  id: string;
  title: string;
  note: string;
  action?: React.ReactNode;
  children: (theme: Theme) => React.ReactNode;
}) {
  return (
    <section id={id} aria-labelledby={`${id}-h`} className="grid min-w-0 scroll-mt-24 gap-6 border-t border-stroke pt-12 lg:grid-cols-12">
      <header className="grid content-start gap-2 lg:col-span-4">
        <h2 id={`${id}-h`} className="text-h2">
          {title}
        </h2>
        <p className="prose-width text-small">{note}</p>
        {action && <div className="mt-2">{action}</div>}
      </header>
      <div className="grid min-w-0 gap-4 md:grid-cols-2 lg:col-span-8">
        <ThemePanel theme="dark">{children("dark")}</ThemePanel>
        <ThemePanel theme="light">{children("light")}</ThemePanel>
      </div>
    </section>
  );
}

/**
 * The tokens are CSS variables set by `.dark` and `.light` (app/globals.css), so a panel with either class
 * renders its content in that theme whatever the page theme is.
 */
function ThemePanel({ theme, children }: { theme: Theme; children: React.ReactNode }) {
  const t = useT(states);
  return (
    <div data-theme-panel={theme} className={cn(theme, "@container grid min-w-0 content-start gap-4 rounded-card border border-stroke bg-bg-2 p-4 text-ink sm:p-5")}>
      <p className="text-label">{t(theme === "dark" ? "kit.dark" : "kit.light")}</p>
      {children}
    </div>
  );
}

/** Chip and caption side by side once the panel is 24rem wide; the caption column starts after the widest chip. */
function ChipList({ children }: { children: React.ReactNode }) {
  return <ul className="grid gap-3 @sm:grid-cols-[max-content_minmax(0,1fr)] @sm:gap-x-4">{children}</ul>;
}

function ChipRow({ chip, caption }: { chip: React.ReactNode; caption: string }) {
  return (
    <li className="grid min-w-0 gap-1.5 @sm:col-span-2 @sm:grid-cols-subgrid @sm:items-center">
      <span className="flex">{chip}</span>
      <span className="text-small">{caption}</span>
    </li>
  );
}

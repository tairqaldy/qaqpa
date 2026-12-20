"use client";

// Intro (.loop/web/miniapp-spec.md §1.2 `intro`): shown once per device before home. The chrome gate coin,
// "Qaqpa is the gate" with one plain line of what Qaqpa does, 3 lines (pass, Kepil, Esep) and the testnet line.
// On short screens (760 px or less) the coin and the gaps shrink so it stays one screen. MainButton: "Continue".
// Pure: props in, UI out.

import { FileText, KeyRound, ShieldCheck, TestTubeDiagonal } from "lucide-react";
import { useT } from "@/lib/i18n";
import { tg } from "@/lib/i18n/tg";
import { CoinStill } from "../parts/coin-still";
import { RowMark } from "../parts/list-row";

export function IntroScreen({ testnet = true, role = null }: { testnet?: boolean; role?: "creator" | "member" | null }) {
  const t = useT(tg);
  const lines = [
    { icon: KeyRound, name: t("intro.passName"), body: t("intro.pass") },
    { icon: ShieldCheck, name: t("intro.kepilName"), body: t("intro.kepil") },
    { icon: FileText, name: t("intro.esepName"), body: t("intro.esep") },
  ];
  return (
    <div className="grid min-h-full content-center gap-8 py-4 [@media(max-height:760px)]:gap-4 [@media(max-height:760px)]:py-0">
      <div className="grid justify-items-center gap-5 text-center [@media(max-height:760px)]:gap-2">
        <div className="relative grid place-items-center">
          <span aria-hidden className="absolute inset-[-28%] rounded-full bg-[radial-gradient(closest-side,color-mix(in_srgb,var(--text)_14%,transparent),transparent)]" />
          <CoinStill size={112} className="[@media(max-height:760px)]:size-16!" />
        </div>
        <div className="grid justify-items-center gap-2">
          <h1 className="max-w-[16ch] text-h1 text-ink">{t("intro.title")}</h1>
          <p className="max-w-[34ch] text-body text-pretty text-ink-2 [@media(max-height:760px)]:text-small">{t("intro.lead")}</p>
          {role && <p className="max-w-[34ch] text-body font-medium text-pretty text-ink [@media(max-height:760px)]:text-small">{t(role === "creator" ? "intro.roleCreator" : "intro.roleMember")}</p>}
        </div>
      </div>
      <ul className="grid gap-3 [@media(max-height:760px)]:gap-2">
        {lines.map(({ icon: Icon, name, body }) => (
          <li key={name} className="glass grid grid-cols-[auto_minmax(0,1fr)] items-start gap-3 rounded-card p-4 [@media(max-height:760px)]:p-3">
            <RowMark>
              <Icon strokeWidth={1.75} />
            </RowMark>
            <span className="grid min-w-0 gap-0.5">
              <span className="text-body font-medium text-ink">{name}</span>
              <span className="text-small text-pretty text-ink-2">{body}</span>
            </span>
          </li>
        ))}
      </ul>
      {testnet && (
        <p className="flex items-start justify-center gap-2 text-center text-small text-ink-2">
          <TestTubeDiagonal aria-hidden className="mt-[0.2em] size-3.5 shrink-0 text-ink" />
          {t("intro.testnet")}
        </p>
      )}
    </div>
  );
}

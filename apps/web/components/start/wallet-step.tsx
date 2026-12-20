"use client";

import { ExternalLink, Info, KeyRound, Settings2 } from "lucide-react";
import { useT } from "@/lib/i18n";
import { start } from "@/lib/i18n/start";
import { CheckRow, Note } from "./step";

/**
 * Wallets that work on testnet (links.md, checked 19 Dec 2026; each URL re-fetched for this page).
 * `net` says where each one picks testnet (lib/i18n/start.ts header lists the sources). Platforms are
 * what each project's own page says. No logos: names only, so nothing is fetched from them.
 */
export const WALLETS = [
  {
    name: "Zingo",
    href: "https://zingolabs.org/zingo/",
    body: "wallet.zingo",
    net: "wallet.zingoNet",
    platforms: ["iOS", "Android", "desktop"],
    extra: { href: "https://github.com/zingolabs/zingo-pc", label: "wallet.zingoPc" },
  },
  {
    name: "Zkool",
    href: "https://hhanh00.github.io/zkool2/",
    body: "wallet.zkool",
    net: "wallet.zkoolNet",
    platforms: ["mobile", "desktop"],
  },
  {
    name: "Vizor",
    // /latest: the releases list has 30+ files and pre-releases; v0.0.72 has testnet builds for macOS, Windows, Linux.
    href: "https://github.com/chainapsis/vizor-wallet/releases/latest",
    body: "wallet.vizor",
    net: "wallet.vizorNet",
    platforms: ["desktop"],
  },
] as const;

/** Mainnet wallets, for later (not for this guide). */
const MAINNET = [
  { name: "Zodl", href: "https://zodl.com" },
  { name: "Unstoppable", href: "https://unstoppable.money" },
  { name: "Edge", href: "https://edge.app" },
  { name: "Cake Wallet", href: "https://cakewallet.com" },
] as const;

export function WalletStep({ checked, onCheck }: { checked: boolean; onCheck: (v: boolean) => void }) {
  const t = useT(start);
  const platform = (p: string) => (p === "mobile" ? t("wallet.mobile") : p === "desktop" ? t("wallet.desktop") : p);

  return (
    <>
      <p className="text-body text-ink-2">{t("wallet.lead")}</p>

      <ul className="grid gap-3">
        {WALLETS.map((w) => (
          <li key={w.name} className="grid gap-3 rounded-control border border-stroke bg-glass p-4">
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
              <h3 className="text-h3">{w.name}</h3>
              <ul className="flex flex-wrap gap-1.5" aria-label={w.name}>
                {w.platforms.map((p) => (
                  <li key={p} className="inline-flex h-6 items-center rounded-chip bg-glass-strong px-2 text-label text-ink-2">
                    {platform(p)}
                  </li>
                ))}
              </ul>
            </div>
            <p className="text-small">{t(w.body)}</p>
            <p className="flex items-start gap-2.5 rounded-chip bg-glass-strong px-3 py-2 text-small text-ink">
              <Settings2 aria-hidden className="mt-0.5 size-3.5 shrink-0 text-ink-2" />
              <span>
                <span className="font-medium">{t("wallet.testnet")}:</span> {t(w.net)}
              </span>
            </p>
            <div className="flex flex-wrap gap-2">
              <ExtLink href={w.href} label={t("wallet.get", { name: w.name })} newTab={t("wallet.external")} />
              {"extra" in w && <ExtLink href={w.extra.href} label={t(w.extra.label)} newTab={t("wallet.external")} quiet />}
            </div>
          </li>
        ))}
      </ul>

      <Note icon={<Info />}>{t("wallet.tip")}</Note>
      <Note icon={<KeyRound />}>{t("wallet.seed")}</Note>

      <div className="grid gap-2">
        <p className="text-label">{t("wallet.realTitle")}</p>
        <p className="text-small">{t("wallet.realBody")}</p>
        <ul className="flex flex-wrap gap-x-4 gap-y-1">
          {MAINNET.map((w) => (
            <li key={w.name}>
              <a
                href={w.href}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-11 items-center gap-1 rounded-chip text-small text-ink-2 underline decoration-stroke-strong underline-offset-4 hover:text-ink hover:decoration-ink sm:min-h-9"
              >
                {w.name === "Zodl" ? t("wallet.zodl") : w.name}
                <span className="sr-only"> ({t("wallet.external")})</span>
              </a>
            </li>
          ))}
        </ul>
      </div>

      <CheckRow checked={checked} onChange={onCheck}>
        {t("wallet.confirm")}
      </CheckRow>
    </>
  );
}

export function ExtLink({ href, label, newTab, quiet = false }: { href: string; label: string; newTab: string; quiet?: boolean }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={
        quiet
          ? "inline-flex h-11 items-center gap-1.5 rounded-control px-2.5 text-small font-medium text-ink-2 transition-colors duration-(--dur-ui) hover:bg-glass-strong hover:text-ink sm:h-9"
          : "inline-flex h-11 items-center gap-1.5 rounded-control border border-(--glass-border) bg-glass-strong px-3 text-small font-medium text-ink shadow-(--glass-rim) transition-colors duration-(--dur-ui) hover:border-stroke-strong sm:h-9"
      }
    >
      {label}
      <ExternalLink className="size-3.5 text-ink-3" aria-hidden />
      <span className="sr-only"> ({newTab})</span>
    </a>
  );
}

"use client";

// Settings sheet (.loop/web/miniapp-spec.md §1.2 `settings`): the language (EN, RU, KK), two links to the docs
// (opened in the browser) and one line with the network and the version. No MainButton. Opened by Telegram's
// SettingsButton, or the gear on clients without it.

import { ArrowUpRight, Check } from "lucide-react";
import { Tray } from "@/components/primitives/tray";
import { LANG_NAME, LANGS, useLang, useT, type Lang } from "@/lib/i18n";
import { tg } from "@/lib/i18n/tg";
import { cn } from "@/lib/utils";

export function SettingsSheet({
  open,
  onOpenChange,
  testnet,
  version,
  onLang,
  onHow,
  onPrivacy,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  testnet: boolean;
  /** Telegram's Bot API version of this client ("8.0"). */
  version: string;
  onLang: (lang: Lang) => void;
  onHow: () => void;
  onPrivacy: () => void;
}) {
  const t = useT(tg);
  const { lang } = useLang();
  return (
    <Tray open={open} onOpenChange={onOpenChange} title={t("sheets.settings.title")}>
      <div className="grid gap-6 pt-1 pb-2">
        <section aria-labelledby="tg-lang" className="grid gap-2">
          <h3 id="tg-lang" className="text-label tracking-[0.02em] text-ink-2">
            {t("sheets.settings.language")}
          </h3>
          <div role="radiogroup" aria-labelledby="tg-lang" className="surface grid divide-y divide-stroke overflow-hidden rounded-card">
            {LANGS.map((l) => {
              const on = l === lang;
              return (
                <button
                  key={l}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  lang={l}
                  onClick={() => !on && onLang(l)}
                  className="flex min-h-13 items-center justify-between gap-3 px-4 text-left text-body transition-colors duration-(--dur-press) ease-q active:bg-glass-strong"
                >
                  <span className={cn(on ? "font-medium text-ink" : "text-ink")}>{LANG_NAME[l]}</span>
                  <span
                    aria-hidden
                    className={cn(
                      "grid size-5 place-items-center rounded-full border transition-colors duration-(--dur-ui) ease-q",
                      on ? "border-ink bg-ink text-ink-inverse" : "border-stroke-strong",
                    )}
                  >
                    {on && <Check className="size-3.5" strokeWidth={3} />}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        <section aria-labelledby="tg-learn" className="grid gap-2">
          <h3 id="tg-learn" className="text-label tracking-[0.02em] text-ink-2">
            {t("sheets.settings.learn")}
          </h3>
          <div className="surface grid divide-y divide-stroke overflow-hidden rounded-card">
            {[
              { key: "sheets.settings.how" as const, on: onHow },
              { key: "sheets.settings.privacy" as const, on: onPrivacy },
            ].map(({ key, on }) => (
              <button
                key={key}
                type="button"
                onClick={on}
                className="flex min-h-13 items-center justify-between gap-3 px-4 text-left text-body text-ink transition-colors duration-(--dur-press) ease-q active:bg-glass-strong"
              >
                {t(key)}
                <ArrowUpRight aria-hidden className="size-4 shrink-0 text-ink-3" />
              </button>
            ))}
          </div>
        </section>

        <div className="grid gap-1 px-1 text-small text-ink-2">
          <p>{t(testnet ? "sheets.settings.testnet" : "sheets.settings.mainnet")}</p>
          <p className="text-ink-3">{t("sheets.settings.version", { version })}</p>
        </div>
      </div>
    </Tray>
  );
}

/** Narrowed for callers: the languages as a list, in the order the sheet shows them. */
export type { Lang };

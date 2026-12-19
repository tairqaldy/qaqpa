"use client";

import { ChevronDown, Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { common } from "@/lib/i18n/common";
import { LANG_NAME, LANG_SHORT, LANGS, useLang, useT, type Lang } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/**
 * EN · RU · KK as a small segmented control: a group of toggle buttons (aria-pressed), each one tab stop.
 * Each button's name starts with what it shows ("EN (English)"), so voice control can say "EN"
 * (WCAG 2.5.3). Choosing one sets the `qaqpa-lang` cookie, updates <html lang> and refreshes server
 * components (lib/i18n/index.tsx). 44 px tall on mobile, 36 on desktop. `langs` limits the choice.
 */
export function LangSwitch({ langs = LANGS, className }: { langs?: readonly Lang[]; className?: string }) {
  const t = useT(common);
  const { lang, setLang } = useLang();
  return (
    <div role="group" aria-label={t("nav.language")} className={cn("glass inline-flex h-11 items-center gap-0.5 rounded-full p-1 sm:h-9", className)}>
      {langs.map((l) => {
        const on = l === lang;
        return (
          <button
            key={l}
            type="button"
            aria-pressed={on}
            lang={l}
            title={LANG_NAME[l]}
            aria-label={`${LANG_SHORT[l]} (${LANG_NAME[l]})`}
            onClick={() => !on && setLang(l)}
            className={cn(
              "inline-flex h-full min-w-10 items-center justify-center rounded-full px-2.5 text-label font-medium transition-[background-color,color,box-shadow] duration-(--dur-ui) ease-q sm:min-w-9",
              on ? "bg-glass-strong text-ink shadow-(--glass-rim)" : "text-ink-2 hover:text-ink",
            )}
          >
            {LANG_SHORT[l]}
          </button>
        );
      })}
    </div>
  );
}

/**
 * Language and theme in one 44 px button, for narrow headers (pay pages on phones, where the segmented
 * switch and the theme toggle don't both fit). Shows the current language ("RU"); the menu has the
 * three languages and dark / light as radio items.
 */
export function PrefsMenu({ langs = LANGS, className }: { langs?: readonly Lang[]; className?: string }) {
  const t = useT(common);
  const { lang, setLang } = useLang();
  const { resolvedTheme, setTheme } = useTheme();
  const theme = resolvedTheme === "light" ? "light" : "dark";
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={`${LANG_SHORT[lang]}, ${t("nav.prefs")}`}
        className={cn(
          "glass inline-flex h-11 min-w-11 items-center justify-center gap-1 rounded-full pr-2.5 pl-3 text-label font-medium text-ink transition-colors duration-(--dur-ui) ease-q hover:bg-glass-strong aria-expanded:bg-glass-strong",
          className,
        )}
      >
        {LANG_SHORT[lang]}
        <ChevronDown className="size-3.5 text-ink-2" aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent>
        <DropdownMenuLabel>{t("nav.language")}</DropdownMenuLabel>
        <DropdownMenuRadioGroup value={lang} onValueChange={(v) => v !== lang && setLang(v as Lang)}>
          {langs.map((l) => (
            <DropdownMenuRadioItem key={l} value={l} lang={l}>
              <span className="w-6 text-label text-ink-3">{LANG_SHORT[l]}</span>
              {LANG_NAME[l]}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator />
        <DropdownMenuLabel>{t("nav.theme")}</DropdownMenuLabel>
        <DropdownMenuRadioGroup value={theme} onValueChange={setTheme}>
          <DropdownMenuRadioItem value="dark">
            <Moon aria-hidden />
            {t("nav.themeDark")}
          </DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="light">
            <Sun aria-hidden />
            {t("nav.themeLight")}
          </DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

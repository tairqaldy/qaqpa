"use client";

// Outside Telegram (.loop/web/miniapp-spec.md §1.2 `outside`): /tg opened in a normal browser. A polite page,
// not an error: the gate coin, "Open Qaqpa in Telegram", one sentence, the bot's link (a plain t.me link, which
// the browser hands to Telegram; inside Telegram without launch data, `onBot` opens it through Telegram instead)
// and the website. No data is asked for or shown. Pure: props in, UI out.

import Link from "next/link";
import { ArrowUpRight, Send } from "lucide-react";
import { useT } from "@/lib/i18n";
import { tg } from "@/lib/i18n/tg";
import { cn } from "@/lib/utils";
import { CoinStill } from "../parts/coin-still";

export function OutsideScreen({ bot, onBot }: { bot: { username: string; url: string }; onBot?: () => void }) {
  const t = useT(tg);
  return (
    <div className="mx-auto grid min-h-dvh w-full max-w-[420px] content-center justify-items-center gap-7 px-6 py-12 text-center">
      <div className="relative grid place-items-center">
        <span aria-hidden className="absolute inset-[-30%] rounded-full bg-[radial-gradient(closest-side,color-mix(in_srgb,var(--text)_12%,transparent),transparent)]" />
        <CoinStill size={104} />
      </div>
      <div className="grid gap-3">
        <h1 className="text-h1 text-balance text-ink">{t("states.outsideTitle")}</h1>
        <p className="text-body text-pretty text-ink-2">{t("states.outsideBody")}</p>
      </div>
      <div className="grid w-full gap-3">
        <a
          href={bot.url}
          onClick={
            onBot
              ? (e) => {
                  e.preventDefault();
                  onBot();
                }
              : undefined
          }
          className={cn(
            "inline-flex h-12 w-full items-center justify-center gap-2 rounded-control bg-ink px-5 text-ui font-semibold text-ink-inverse",
            "transition-[opacity,scale] duration-(--dur-press) ease-q active:scale-[0.98] [@media(hover:hover)]:hover:opacity-90",
          )}
        >
          <Send aria-hidden className="size-4" />
          {t("states.outsideCta", { bot: bot.username })}
        </a>
        <Link href="/" className="inline-flex min-h-11 items-center justify-center gap-1 text-small text-ink-2 underline decoration-stroke-strong underline-offset-4 hover:text-ink">
          {t("states.outsideWeb")}
          <ArrowUpRight aria-hidden className="size-3.5" />
        </Link>
      </div>
    </div>
  );
}

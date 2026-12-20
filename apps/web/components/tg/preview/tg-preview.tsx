"use client";

// /styleguide/tg (.loop/web/miniapp-spec.md §5.3): every Mini App screen on sample data. A chip picker; the
// chosen screen in two 390×844 frames, light and dark, scaled to fit; "Show all" lays every screen out in a
// grid of lazy frames. Each frame is a live /tg?mock=…&frame=1 page, so it can be tapped through. The frames
// share the page's language cookie and reload when the language changes.

import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, LayoutGrid, Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useLang, useT } from "@/lib/i18n";
import { tg } from "@/lib/i18n/tg";
import type { MockPersona } from "@/lib/tg/api";
import { cn } from "@/lib/utils";

type ItemKey = keyof (typeof tg)["en"]["preview"]["items"];
type Group = "screens" | "sheets" | "states";

interface Entry {
  key: ItemKey;
  group: Group;
  mock: MockPersona;
  screen: string;
}

export const TG_PREVIEWS: readonly Entry[] = [
  { key: "intro", group: "screens", mock: "subscriber", screen: "intro" },
  { key: "homeSubscriber", group: "screens", mock: "subscriber", screen: "home" },
  { key: "homeCreator", group: "screens", mock: "creator", screen: "home" },
  { key: "homeNewCreator", group: "screens", mock: "newcreator", screen: "home" },
  { key: "homeEmpty", group: "screens", mock: "empty", screen: "home" },
  { key: "pass1042", group: "screens", mock: "subscriber", screen: "pass-1042" },
  { key: "pass1057", group: "screens", mock: "subscriber", screen: "pass-1057" },
  { key: "pass1061", group: "screens", mock: "subscriber", screen: "pass-1061" },
  { key: "deal7", group: "screens", mock: "creator", screen: "deal-7" },
  { key: "deal5", group: "screens", mock: "creator", screen: "deal-5" },
  { key: "deal8", group: "screens", mock: "subscriber", screen: "deal-8" },
  { key: "deal9", group: "screens", mock: "subscriber", screen: "deal-9" },
  { key: "deal10", group: "screens", mock: "subscriber", screen: "deal-10" },
  { key: "creator", group: "screens", mock: "creator", screen: "creator" },
  { key: "creatorNew", group: "screens", mock: "newcreator", screen: "creator" },
  { key: "settings", group: "sheets", mock: "subscriber", screen: "settings" },
  { key: "problem", group: "sheets", mock: "subscriber", screen: "problem-8" },
  { key: "delivered", group: "sheets", mock: "creator", screen: "delivered-7" },
  { key: "decline", group: "sheets", mock: "subscriber", screen: "decline-10" },
  { key: "received", group: "sheets", mock: "subscriber", screen: "received-8" },
  { key: "loading", group: "states", mock: "subscriber", screen: "loading" },
  { key: "error", group: "states", mock: "subscriber", screen: "error" },
  { key: "expired", group: "states", mock: "subscriber", screen: "expired" },
  { key: "outside", group: "states", mock: "subscriber", screen: "outside" },
  { key: "notFound", group: "states", mock: "subscriber", screen: "not-found" },
];

const GROUPS: readonly Group[] = ["screens", "sheets", "states"];
const W = 390;
const H = 844;

export function tgFrameSrc(e: Pick<Entry, "mock" | "screen">, theme: "light" | "dark", frame = true): string {
  return `/tg?mock=${e.mock}&screen=${e.screen}&theme=${theme}${frame ? "&frame=1" : ""}`;
}

/** A 390×844 frame scaled down to its column (never up). */
function PhoneFrame({ src, title, lazy = false, max = W }: { src: string; title: string; lazy?: boolean; max?: number }) {
  const box = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setScale(Math.min(1, max / W, entry.contentRect.width / W)));
    ro.observe(el);
    return () => ro.disconnect();
  }, [max]);
  return (
    <div ref={box} className="w-full min-w-0">
      <div
        className="relative mx-auto overflow-hidden rounded-[18px] border border-stroke-strong shadow-[0_24px_60px_-30px_rgb(0_0_0/0.6)]"
        style={{ width: W * scale, height: H * scale }}
      >
        <iframe
          src={src}
          title={title}
          loading={lazy ? "lazy" : "eager"}
          width={W}
          height={H}
          className="absolute top-0 left-0 origin-top-left border-0"
          style={{ width: W, height: H, transform: `scale(${scale})` }}
        />
      </div>
    </div>
  );
}

export function TgPreview({ initial }: { initial?: string | null }) {
  const t = useT(tg);
  const { lang } = useLang();
  const [current, setCurrent] = useState<ItemKey>(() => TG_PREVIEWS.find((e) => e.key === initial)?.key ?? "homeSubscriber");
  const [all, setAll] = useState(false);
  const [gridTheme, setGridTheme] = useState<"light" | "dark">("dark");
  const entry = TG_PREVIEWS.find((e) => e.key === current) ?? TG_PREVIEWS[1];

  const pick = (key: ItemKey) => {
    setCurrent(key);
    setAll(false);
    const url = new URL(window.location.href);
    url.searchParams.set("s", key);
    window.history.replaceState(null, "", url);
  };

  return (
    <div className="grid gap-8">
      <header className="grid max-w-[68ch] gap-3">
        <h1 className="text-h1">{t("preview.title")}</h1>
        <p className="text-body text-pretty text-ink-2">{t("preview.lead")}</p>
      </header>

      <div className="grid gap-4">
        {GROUPS.map((g) => (
          <div key={g} className="grid gap-2 sm:grid-cols-[7rem_minmax(0,1fr)] sm:items-start">
            <p className="pt-1.5 text-label tracking-[0.02em] text-ink-2">{t(`preview.${g}`)}</p>
            <div role="group" aria-label={t(`preview.${g}`)} className="flex flex-wrap gap-2">
              {TG_PREVIEWS.filter((e) => e.group === g).map((e) => {
                const on = !all && e.key === current;
                return (
                  <button
                    key={e.key}
                    type="button"
                    aria-pressed={on}
                    onClick={() => pick(e.key)}
                    className={cn(
                      "inline-flex min-h-9 items-center rounded-full border px-3.5 text-small transition-colors duration-(--dur-ui) ease-q",
                      on ? "border-ink bg-ink text-ink-inverse" : "border-stroke text-ink hover:border-stroke-strong hover:bg-glass",
                    )}
                  >
                    {t(`preview.items.${e.key}`)}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
        <div className="flex flex-wrap items-center gap-2 sm:pl-[7.5rem]">
          <Button variant={all ? "primary" : "secondary"} size="sm" onClick={() => setAll((a) => !a)}>
            {all ? <Square aria-hidden /> : <LayoutGrid aria-hidden />}
            {t(all ? "preview.showOne" : "preview.showAll")}
          </Button>
          {all && (
            <div role="radiogroup" aria-label={`${t("preview.dark")} / ${t("preview.light")}`} className="inline-flex rounded-full border border-stroke p-0.5">
              {(["dark", "light"] as const).map((th) => (
                <button
                  key={th}
                  type="button"
                  role="radio"
                  aria-checked={gridTheme === th}
                  onClick={() => setGridTheme(th)}
                  className={cn("h-8 rounded-full px-3 text-small", gridTheme === th ? "bg-ink text-ink-inverse" : "text-ink-2 hover:text-ink")}
                >
                  {t(`preview.${th}`)}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {all ? (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(240px,1fr))] gap-x-6 gap-y-8">
          {TG_PREVIEWS.map((e) => {
            const name = t(`preview.items.${e.key}`);
            return (
              <figure key={`${e.key}-${gridTheme}-${lang}`} className="grid gap-2">
                <PhoneFrame src={tgFrameSrc(e, gridTheme)} title={t("preview.frame", { name, theme: t(`preview.${gridTheme}`) })} lazy max={300} />
                <figcaption className="text-center text-small text-ink-2">{name}</figcaption>
              </figure>
            );
          })}
        </div>
      ) : (
        <div className="grid gap-6 md:grid-cols-2">
          {(["light", "dark"] as const).map((th) => {
            const name = t(`preview.items.${entry.key}`);
            return (
              <figure key={`${entry.key}-${th}-${lang}`} className="grid gap-3">
                <PhoneFrame src={tgFrameSrc(entry, th)} title={t("preview.frame", { name, theme: t(`preview.${th}`) })} />
                <figcaption className="flex items-center justify-center gap-3 text-small text-ink-2">
                  {t(`preview.${th}`)}
                  <a
                    href={tgFrameSrc(entry, th, false)}
                    className="inline-flex min-h-9 items-center gap-1 text-ink underline decoration-stroke-strong underline-offset-4"
                  >
                    {t("preview.open")}
                    <ArrowUpRight aria-hidden className="size-3.5" />
                  </a>
                </figcaption>
              </figure>
            );
          })}
        </div>
      )}
    </div>
  );
}

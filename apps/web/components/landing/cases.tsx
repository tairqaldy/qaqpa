"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, ChevronLeft, ChevronRight } from "lucide-react";
import { stageStill } from "@/components/coin/coin-stage";
import { useT } from "@/lib/i18n";
import { landing } from "@/lib/i18n/landing";
import { cn } from "@/lib/utils";

const CASES = [
  { key: "pass", href: "/how-it-works#passes", art: stageStill("edge-spin", "in") },
  { key: "deal", href: "/how-it-works#kepil", art: stageStill("vault", "held") },
  { key: "esep", href: "/how-it-works#esep", art: stageStill("rain-stack", "stacked") },
] as const;

/** "What we've built": an inverted panel with a native scroll-snap carousel (swipe, buttons, arrow keys). */
export function Cases() {
  const t = useT(landing);
  const track = useRef<HTMLUListElement>(null);
  const [active, setActive] = useState(0);

  useEffect(() => {
    const el = track.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => entries.forEach((e) => e.isIntersecting && setActive(Number((e.target as HTMLElement).dataset.i))),
      { root: el, threshold: 0.6 },
    );
    [...el.children].forEach((c) => io.observe(c));
    return () => io.disconnect();
  }, []);

  function go(i: number) {
    const el = track.current;
    const item = el?.children[i] as HTMLElement | undefined;
    if (!el || !item) return;
    const smooth = !matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollTo({ left: item.offsetLeft - (el.clientWidth - item.offsetWidth) / 2, behavior: smooth ? "smooth" : "auto" });
  }

  return (
    <section aria-labelledby="built-title" className="px-2 sm:px-4">
      <div className="ld-panel mx-auto grid max-w-[1400px] grid-cols-[minmax(0,1fr)] gap-10 overflow-hidden py-16 md:py-24">
        <header className="grid justify-items-center gap-3 px-6 text-center">
          <h2 id="built-title" className="text-display-2">
            {t("cases.title")}
          </h2>
          <p className="ld-soft text-base">{t("cases.lead")}</p>
        </header>

        <ul
          ref={track}
          tabIndex={0}
          aria-label={t("cases.title")}
          className="ld-track relative"
          onKeyDown={(e) => {
            if (e.target !== e.currentTarget || (e.key !== "ArrowRight" && e.key !== "ArrowLeft")) return;
            e.preventDefault();
            go(Math.max(0, Math.min(CASES.length - 1, active + (e.key === "ArrowRight" ? 1 : -1))));
          }}
        >
          {CASES.map(({ key, href, art }, i) => (
            <li key={key} data-i={i} data-active={i === active} className="ld-case">
              <div className="ld-case__art">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={art} alt="" loading="lazy" draggable={false} />
              </div>
              <div className="flex min-w-0 flex-col gap-4 p-6 md:p-8">
                <h3 className="text-h1">{t(`cases.${key}.title`)}</h3>
                <p className="ld-soft text-base">{t(`cases.${key}.body`)}</p>
                <Link href={href} className="inline-flex min-h-11 items-center gap-2 self-start font-medium underline underline-offset-4">
                  {t("cases.more")} <ArrowRight className="size-4" aria-hidden />
                </Link>
                <dl className="mt-auto grid grid-cols-3 gap-3 border-t border-(--p-line) pt-5">
                  {(["1", "2", "3"] as const).map((n) => (
                    <div key={n} className="flex flex-col-reverse justify-end gap-1">
                      <dt className="ld-soft text-[0.8125rem] leading-snug">{t(`cases.${key}.l${n}`)}</dt>
                      <dd className="num text-h2 whitespace-nowrap">{t(`cases.${key}.s${n}`)}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            </li>
          ))}
        </ul>

        <div className="flex items-center justify-center gap-4 px-6">
          <button type="button" className="ld-round" aria-label={t("cases.prev")} disabled={active === 0} onClick={() => go(active - 1)}>
            <ChevronLeft className="size-5" aria-hidden />
          </button>
          <div className="flex">
            {CASES.map(({ key }, i) => (
              <button
                key={key}
                type="button"
                aria-label={t("cases.go", { name: t(`parts.${key}.name`) })}
                aria-current={i === active ? "true" : undefined}
                onClick={() => go(i)}
                className="grid h-11 min-w-8 place-items-center"
              >
                <span
                  className={cn(
                    "h-2 rounded-full bg-(--p-ink) transition-[width,opacity] duration-(--dur-enter)",
                    i === active ? "w-7" : "w-2 opacity-25",
                  )}
                />
              </button>
            ))}
          </div>
          <button
            type="button"
            className="ld-round"
            aria-label={t("cases.next")}
            disabled={active === CASES.length - 1}
            onClick={() => go(active + 1)}
          >
            <ChevronRight className="size-5" aria-hidden />
          </button>
        </div>
      </div>
    </section>
  );
}

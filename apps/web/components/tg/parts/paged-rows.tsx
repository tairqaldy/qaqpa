"use client";

import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * A long list as pages you swipe sideways, with dots under the card (team feedback, 20 Dec: "people swipe with a
 * finger, they don't press arrows"). Native scroll snapping does the swipe, so it feels like the platform; the
 * dots show where you are and jump to a page. The card takes the height of the page in view, so a short last page
 * leaves no empty space.
 */
export function PagedRows({ pages, pageLabel }: { pages: ReactNode[][]; pageLabel: (n: number, of: number) => string }) {
  const track = useRef<HTMLDivElement>(null);
  const [page, setPage] = useState(0);
  const [height, setHeight] = useState<number | undefined>(undefined);

  useLayoutEffect(() => {
    const ul = track.current?.children[page] as HTMLElement | undefined;
    if (ul) setHeight(ul.offsetHeight);
  }, [page, pages]);

  const onScroll = () => {
    const el = track.current;
    if (el && el.clientWidth > 0) setPage(Math.round(el.scrollLeft / el.clientWidth));
  };
  const goTo = (i: number) => {
    const el = track.current;
    el?.scrollTo({ left: i * el.clientWidth, behavior: "smooth" });
  };

  return (
    <div className="grid min-w-0 gap-2">
      <div className="surface min-w-0 overflow-hidden rounded-card">
        <div
          ref={track}
          onScroll={onScroll}
          style={{ height }}
          className="flex items-start snap-x transition-[height] duration-200 snap-mandatory overflow-x-auto overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {pages.map((rows, i) => (
            <ul key={i} aria-label={pageLabel(i + 1, pages.length)} className="grid w-full min-w-0 shrink-0 snap-start content-start divide-y divide-stroke">
              {rows}
            </ul>
          ))}
        </div>
      </div>
      <div className="flex items-center justify-center">
        {pages.map((_, i) => (
          <button
            key={i}
            type="button"
            onClick={() => goTo(i)}
            aria-label={pageLabel(i + 1, pages.length)}
            aria-current={i === page ? "page" : undefined}
            className="grid h-6 min-w-6 place-items-center"
          >
            <span className={cn("block h-1.5 rounded-full transition-all duration-200", i === page ? "w-4 bg-ink" : "w-1.5 bg-ink/30")} />
          </button>
        ))}
      </div>
    </div>
  );
}

/** Rows in pages of `size`; one page when they fit. */
export function chunk<T>(rows: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < rows.length; i += size) out.push(rows.slice(i, i + size));
  return out;
}

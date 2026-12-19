"use client";

// The preview harness, its React half (.loop/web/flow-spec.md §1.6, D9; job F6). The pure half (the query,
// the replay timer, the memory entry, the catalog and the words) is lib/flow/preview.ts.
//
// Use in an area's route, app/(public)/styleguide/flow/<area>/[fixture]/page.tsx:
//   export default async function Page({ params, searchParams }) {
//     const { fixture } = await params;
//     const f = FIXTURES[fixture] ?? notFound();
//     return (
//       <PublicShell flags={{ testnet: true }}>
//         <PreviewFrame area="pass" fixture={fixture} query={await searchParams} now={f.now}
//                       memory={{ kind: "pass", number: f.pass.number, exp: f.storedExp }}>
//           <PassFixture name={fixture} />      // a client component: useNow(), usePreview(), useReplay()
//         </PreviewFrame>
//       </PublicShell>
//     );
//   }
// What the frame does:
//   - the clock: useNow() returns ?now, else the fixture's `now`, frozen (no timer runs);
//   - ?rm=1: MotionConfig reducedMotion="always", data-rm on <html>, and the reduced-motion CSS of
//     globals.css applied to the page (so CSS loops stop too). Coin and CoinStage read the OS setting, so a
//     screen passes reducedMotion={useReducedMotionConfig() ?? undefined} to them;
//   - ?prev=<status>: usePreview().phase is "prev" on mount and "fixture" 600 ms later; useReplay(prevValue,
//     value) returns the right one, so the screen plays the change by itself;
//   - ?stored=<status> with a `memory` prop: writes localStorage before the children mount, and mounts them
//     only in the browser (their first render may read the memory without a hydration mismatch);
//   - robots noindex, and the label "Preview · {area}/{fixture}" (12 px, text-3, data-preview): fixed bottom-left
//     from 1024 px, where the gutter beside the column is empty; below that it sits in the page flow after the
//     screen, so it never covers content (an address, a heading, the facts).

import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { MotionConfig } from "motion/react";
import { useT } from "@/lib/i18n";
import {
  browserStorage,
  initialPhase,
  memoryEntry,
  parsePreviewQuery,
  previewCopy,
  previewNow,
  seedStorage,
  startReplay,
  type MemoryEntry,
  type PreviewArea,
  type PreviewMemory,
  type QueryInput,
  type ReplayPhase,
} from "@/lib/flow/preview";

export interface PreviewState {
  area: PreviewArea;
  fixture: string;
  /** The frozen clock in ms; null when the preview has no clock (then useNow() runs live). */
  now: number | null;
  rm: boolean;
  /** ?prev, the status the replay starts from. */
  prev: string | null;
  /** "prev" for 600 ms after mount when ?prev is set, then "fixture". */
  phase: ReplayPhase;
  /** ?stored, the status written to the device memory before the children mounted. */
  stored: string | null;
  /** ?from (start: coach marks). */
  from: string | null;
  /** Every single-valued query parameter, for an area's own flags. */
  params: Record<string, string>;
}

const PreviewContext = createContext<PreviewState | null>(null);

/** The preview's state; null outside a PreviewFrame (a live page). */
export function usePreview(): PreviewState | null {
  return useContext(PreviewContext);
}

const wallClock = () => Date.now();

/**
 * The time screens compute with. In a preview: ?now, else the fixture's `now`, frozen. Elsewhere: the
 * wall clock, updated every `tickMs` while the tab is visible (and at once when it is shown again).
 */
export function useNow(tickMs: number = 1000): number {
  const frozen = useContext(PreviewContext)?.now ?? null;
  const [live, setLive] = useState(wallClock);
  useEffect(() => {
    if (frozen !== null) return;
    const tick = () => {
      if (!document.hidden) setLive(wallClock());
    };
    const id = setInterval(tick, tickMs);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [frozen, tickMs]);
  return frozen ?? live;
}

/**
 * ?prev: the previous value while the replay is in its "prev" phase, then `value`. Outside a preview, or
 * without ?prev, or with no previous value, always `value`.
 *   const pass = useReplay(prev ? withStatus(fixture.pass, prev) : null, fixture.pass);
 */
export function useReplay<T>(prevValue: T | null | undefined, value: T): T {
  const phase = useContext(PreviewContext)?.phase;
  return phase === "prev" && prevValue !== null && prevValue !== undefined ? prevValue : value;
}

const noSubscribe = () => () => {};
/** false on the server and in the hydrating render, true after: children that must not render on the server. */
function useInBrowser(): boolean {
  return useSyncExternalStore(
    noSubscribe,
    () => true,
    () => false,
  );
}

/**
 * Writes the memory entry in its first render, so it lands before any child renders or runs an effect
 * (effects run child first, so a parent's effect would be too late). Writing twice (Strict Mode) is harmless.
 * PreviewFrame mounts it only in the browser; exported for the unit test.
 */
export function SeedMemory({ entry, children }: { entry: MemoryEntry; children?: ReactNode }) {
  useState(() => seedStorage(browserStorage(), entry));
  return children;
}

/** The reduced-motion block of app/globals.css, for ?rm=1 (the media query can't be forced from a page). */
const RM_CSS = `:root{--rise:0px}
*,*::before,*::after{animation-iteration-count:1!important;scroll-behavior:auto!important;--tw-enter-scale:1!important;--tw-exit-scale:1!important;--tw-enter-translate-x:0!important;--tw-enter-translate-y:0!important;--tw-exit-translate-x:0!important;--tw-exit-translate-y:0!important;--tw-enter-rotate:0!important;--tw-exit-rotate:0!important}
.specular::after{display:none}
[data-slot="button"]{scale:none!important}
.animate-spin{animation-name:q-breathe!important;animation-duration:1.6s!important;animation-timing-function:ease-in-out!important;animation-iteration-count:infinite!important}`;

export interface PreviewFrameProps {
  area: PreviewArea;
  /** The fixture's name, as in the spec's tables ("awaiting-hold-ending"). */
  fixture: string;
  /** The route's searchParams (await them in page.tsx), or URLSearchParams in a client page. */
  query: QueryInput;
  /** The fixture's clock (ISO or ms). ?now replaces it. Without both, useNow() runs live. */
  now?: string | number | null;
  /** The memory slot ?stored writes to: a pass number (and the `exp` it remembers), or a deal side. */
  memory?: PreviewMemory;
  children?: ReactNode;
}

export function PreviewFrame({ area, fixture, query, now, memory, children }: PreviewFrameProps) {
  const t = useT(previewCopy);
  const q = useMemo(() => parsePreviewQuery(query), [query]);
  const frozen = previewNow(q, now);

  // ?prev: start in "prev" (the server HTML and the hydrating render agree), swap 600 ms after mount.
  const [replay, setReplay] = useState<{ prev: string | null; phase: ReplayPhase }>(() => ({ prev: q.prev, phase: initialPhase(q.prev) }));
  if (replay.prev !== q.prev) setReplay({ prev: q.prev, phase: initialPhase(q.prev) }); // a new ?prev restarts it
  const phase = replay.prev === q.prev ? replay.phase : initialPhase(q.prev);
  useEffect(() => {
    if (!q.prev) return;
    return startReplay(() => setReplay((r) => (r.prev === q.prev ? { prev: r.prev, phase: "fixture" } : r)));
  }, [q.prev]);

  // ?rm=1: data-rm on <html> for CSS, before the browser paints.
  useLayoutEffect(() => {
    if (!q.rm) return;
    const html = document.documentElement;
    html.dataset.rm = "1";
    return () => {
      delete html.dataset.rm;
    };
  }, [q.rm]);

  // ?stored: the children wait for the browser and the write.
  const entry = memory ? memoryEntry(memory, q.stored) : null;
  const inBrowser = useInBrowser();

  const value = useMemo<PreviewState>(
    () => ({ area, fixture, now: frozen, rm: q.rm, prev: q.prev, phase, stored: q.stored, from: q.from, params: q.params }),
    [area, fixture, frozen, q, phase],
  );

  return (
    <PreviewContext.Provider value={value}>
      <MotionConfig reducedMotion={q.rm ? "always" : "user"}>
        <meta name="robots" content="noindex, nofollow" />
        {q.rm && <style>{RM_CSS}</style>}
        {entry ? inBrowser ? <SeedMemory entry={entry}>{children}</SeedMemory> : null : children}
        <p
          data-preview={`${area}/${fixture}`}
          className="no-print pointer-events-none mt-10 w-fit max-w-full justify-self-start truncate rounded-chip border border-stroke bg-bg-2 px-2 py-1 text-label lg:fixed lg:bottom-[max(0.75rem,env(safe-area-inset-bottom))] lg:left-[max(0.75rem,env(safe-area-inset-left))] lg:z-30 lg:mt-0 lg:max-w-[calc(100vw-1.5rem)]"
        >
          {t("label")} · {area}/{fixture}
        </p>
      </MotionConfig>
    </PreviewContext.Provider>
  );
}

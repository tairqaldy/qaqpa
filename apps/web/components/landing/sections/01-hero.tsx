"use client";

// Section 01: the hero, the gate opens onto a pass (.loop/web/landing-spec.md §2). One signature moment: about
// 2.6 s after hydration the sample pass turns "You’re in", the chrome gate coin turns face-on and opens, and the
// amount turns gold with one sheen. Then everything holds, and a text "Replay" button plays it once more.
//
// Layout: from 1024 a 12-column grid, the copy in columns 1–6 and the stage (coin over the pass card) in 7–12
// (RU and KK: 1–7 and 8–12, for their longer headings), centred vertically. Below 1024 one column, centred at
// 680: label, h1, lead, the two buttons stacked full width, the note, then the stage. The h1 is in the server
// HTML with no entrance motion. The section clips sideways (overflow-x: clip, which makes no scroll container):
// the coin's canvas is wider than its column and must never widen the page.
//
// State machine (§2.4), the section's data-phase is the testing hook:
//   first run, from its start:  awaiting 0 · seen 1200 · youreIn 2600 (+ the sheen) · hold 5600 (Replay shows)
//   Replay:                     awaiting 0 · seen 1400 · youreIn 2800 (no sheen)    · hold 5800
// The first run starts at hydration from 1024, as §2.4 says, where the stage is in the first viewport. Below 1024 the
// stage sits under the fold (§2.3: only the copy and "Open the bot" are above it), so the first run waits until half
// of the pass card is in view, and a phone visitor scrolls onto the moment, not onto its end; until then the coin
// turns slowly in "waiting" (coin.js pauses it while it is off screen). Either way it waits for a visible tab (a link
// opened in a background tab waits until it is shown).
// The card's line is aria-live="off" on the first run, so a screen reader is not interrupted on load, and
// "polite" from the first Replay on. A keyboard Replay parks focus on the card while the button is hidden and
// hands it back to the button when the run ends. Under reduced motion the page starts and stays on "You’re in":
// no timers, no Replay, and the coin is one still frame of the open gate (no canvas, no spinner and its strips).
//
// The coin: <Coin> with pointerTilt 0.3 and no float, 300 px from 1024 and 200 below, a 12 s turn while waiting
// (TIMING.turnHero in lib/coin/coin.js, written out here so three.js stays out of this file's bundle). It is mounted
// only while its box is within one and a half viewports (useNearViewport); farther away the closed-gate still
// takes its box. A coin that arrives late, or comes back after scrolling, is synced in onHandle to the phase and,
// once the run is over, snapped to the settled pose, so the gate never opens a second time on its own.

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { flushSync } from "react-dom";
import Link from "next/link";
import { useInView } from "motion/react";
import { ArrowRight, ArrowUpRight, Languages, RotateCcw, Send } from "lucide-react";
import { Coin } from "@/components/coin/coin";
import { usePrefersReducedMotion } from "@/components/coin/use-coin-env";
import { BOT_URL } from "@/components/content/links";
import { HeroPassCard, type Phase } from "@/components/landing/parts/hero-pass-card";
import { useNearViewport } from "@/components/landing/parts/scene-slot";
import { Button } from "@/components/ui/button";
import type { CoinHandle, CoinState } from "@/lib/coin/coin";
import { useLang, useT } from "@/lib/i18n";
import { hero } from "@/lib/i18n/landing/hero";
import { shared } from "@/lib/i18n/landing/shared";
import { cn } from "@/lib/utils";

const COIN: Record<Phase, CoinState> = { awaiting: "waiting", seen: "seen", youreIn: "confirmed" };

/** Which run plays: the first one on load, a Replay, or none (holding on "You’re in"). */
type Run = "first" | "replay" | "hold";

/** Milliseconds from the start of a run to each step (§2.4); the gaps between them are what the timers wait. */
const FIRST = { seen: 1200, youreIn: 2600, hold: 5600 } as const;
const REPLAY = { seen: 1400, youreIn: 2800, hold: 5800 } as const;

/** Seconds per turn while waiting: TIMING.turnHero in lib/coin/coin.js. */
const TURN_HERO = 12;

const REDUCED_MQ = "(prefers-reduced-motion: reduce)";
/** Tailwind's lg in rem, as the layout's breakpoint: from here the stage is in the first viewport (§2.3). */
const DESKTOP_MQ = "(min-width: 64rem)";

/**
 * The closed gate at rest, for a coin box far from the viewport: the same file as Coin's own still (STILLS in
 * components/coin/coin.tsx), so the page fetches it once. Change both together.
 */
const COIN_STILL = "/coin/turn-00.png";

/** The coin's box: 200 below 1024, 300 from 1024 (§2.3). Everything in it fills it, so nothing shifts on load. */
const COIN_BOX = "relative size-[200px] shrink-0 lg:size-[300px]";

// The live coin's canvas is 1.75 times the box (37.5% more on each side), as in the finale, so the light that floods
// through the open gate (a halo of about 2.2 coin radii) fades out inside the canvas instead of ending at a square
// edge. The coin stays 80% of the box, Coin's own framing, through `diameter`; Coin's still (scaled 1.095 to its
// own box) is scaled back to the box: 1.095 / 1.75. The canvas paints under the card (z-10) and takes no pointer.
const CANVAS_CLASS = "pointer-events-none absolute -inset-[37.5%] [&_img]:scale-[0.6257]";
const COIN_IN_BOX = 0.8;

// The open gate as a still: the last frame of the CSS spinner's opening strip (16 frames of 384 px, the coin 142/192
// of a frame), framed like the live coin (80% of the box, so the frame is 0.8 × 192/142 = 108.2% of the box). It
// stands in for Coin's own still (the closed gate at rest) whenever the pass is "You’re in" and the canvas is not on
// screen yet: a coin that comes back after scrolling far away, a slow first frame, or no WebGL at all. So the hero
// never shows a closed gate next to "You’re in". It is mounted only from the first time it is needed, so a page
// whose canvas was ready in time never fetches the strip (201 KB), and it dissolves into the canvas over 320 ms.
// Under reduced motion the same frame is the hero's coin, static: one image, where the CSS spinner would also fetch
// its turning and light strips (about 310 KB more) for a frame it never plays.
const OPEN_FRAME_CLASS = "pointer-events-none absolute -inset-[4.08%] bg-no-repeat";
const OPEN_STILL_CLASS = `${OPEN_FRAME_CLASS} transition-opacity duration-(--dur-enter) ease-q starting:opacity-0`;
const OPEN_STILL_STYLE: React.CSSProperties = {
  backgroundImage: "url(/coin/coin-open@2x.webp)",
  backgroundSize: "1600% 100%",
  backgroundPosition: "100% 0",
};

// Light pages only: the light through the open gate is premultiplied white, so on a light page the doorway reads as
// a hole. A pool of ink inside the doorway, shown while the pass is "You’re in" (it follows the gate in 640 ms),
// gives that light something to show against. It stays inside the coin's rim (the middle 70% of the box, the coin
// being 80%), so no grey haze rings the coin on the light page. Never gold.
const INK_POOL_CLASS =
  "pointer-events-none absolute inset-[15%] hidden transition-opacity duration-(--dur-coin) ease-q motion-reduce:transition-none light:block";
const INK_POOL_STYLE: React.CSSProperties = {
  backgroundImage:
    "radial-gradient(closest-side, var(--color-ink) 45%, color-mix(in oklab, var(--color-ink) 55%, transparent) 75%, transparent)",
};

/**
 * Whether the live coin's canvas is on screen. Coin keeps its canvas at opacity-0 until WebGL is ready (the studio
 * loaded and the shaders compiled), then fades it in over its still; Coin has no ready callback of its own yet, so
 * this watches the canvas in the box, as the finale does. The box outlives every coin in it.
 */
function useCanvasShown(box: RefObject<HTMLElement | null>) {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const mo = new MutationObserver(() => {
      const c = el.querySelector("canvas");
      setShown(!!c && !c.classList.contains("opacity-0"));
    });
    mo.observe(el, { subtree: true, childList: true, attributes: true, attributeFilter: ["class"] });
    return () => mo.disconnect();
  }, [box]);
  return shown;
}

export function Hero() {
  const t = useT(hero);
  const ts = useT(shared);
  const { lang } = useLang();
  const reduced = usePrefersReducedMotion();

  const [phase, setPhase] = useState<Phase>("awaiting");
  const [run, setRun] = useState<Run>("first");
  const [sheen, setSheen] = useState(false);
  const [live, setLive] = useState<"off" | "polite">("off");
  // The same two values for onHandle, which runs outside render (a coin that arrives late).
  const phaseRef = useRef<Phase>("awaiting");
  const runRef = useRef<Run>("first");

  const coinBoxRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const replayRef = useRef<HTMLButtonElement>(null);
  const { far } = useNearViewport(coinBoxRef);
  const canvasShown = useCanvasShown(coinBoxRef);
  // The box in CSS px, measured, for the coin's diameter (0 until measured: Coin then frames itself, and its
  // canvas only fades in once WebGL is ready, long after the first measurement).
  const [boxPx, setBoxPx] = useState(0);

  useEffect(() => {
    const el = coinBoxRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => setBoxPx(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const toPhase = useCallback((p: Phase) => {
    phaseRef.current = p;
    setPhase(p);
  }, []);
  const toRun = useCallback((r: Run) => {
    runRef.current = r;
    setRun(r);
  }, []);

  // Whether the first run may start: from 1024 at hydration (§2.4), below 1024 once half of the pass card is in view
  // (the stage is under the fold there), and in both cases once the tab is visible (a link opened in a background
  // tab, where nothing paints, waits until it is shown). Reduced motion is read here from the media query itself,
  // because the hook reads false while hydrating: so under reduced motion no run is ever armed and no timer is set.
  const cardInView = useInView(cardRef, { once: true, amount: 0.5 });
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (armed || reduced || window.matchMedia(REDUCED_MQ).matches) return;
    if (!cardInView && !window.matchMedia(DESKTOP_MQ).matches) return;
    const check = () => {
      if (document.visibilityState === "visible") setArmed(true);
    };
    document.addEventListener("visibilitychange", check);
    check();
    return () => document.removeEventListener("visibilitychange", check);
  }, [armed, reduced, cardInView]);

  // One timer at a time, timed from the moment the previous step reached the DOM (stamped in a layout effect), and
  // each step committed synchronously when its timer fires (flushSync): so a step lasts its gap to within a timer's
  // jitter even while the main thread is busy (hydration, the coin's shaders, a slow dev build), and "seen" stays
  // 1400 ms. The first run waits for `armed`. Under reduced motion nothing is scheduled, and a step already
  // scheduled before the setting was read is dropped.
  const stepAt = useRef(0);
  useLayoutEffect(() => {
    stepAt.current = performance.now();
  }, [phase, run, armed]);

  useEffect(() => {
    if (reduced || run === "hold" || (run === "first" && !armed)) return;
    const at = run === "first" ? FIRST : REPLAY;
    const gap = phase === "awaiting" ? at.seen : phase === "seen" ? at.youreIn - at.seen : at.hold - at.youreIn;
    const next = () => {
      if (phase === "awaiting") toPhase("seen");
      else if (phase === "seen") {
        toPhase("youreIn");
        // The sheen runs on the first "You’re in" of the page view only.
        if (run === "first") setSheen(true);
      } else toRun("hold");
    };
    const id = window.setTimeout(() => {
      flushSync(next);
      // The run is over and Replay shows again: hand keyboard focus back to it from the card, where a keyboard
      // Replay parked it, so the next Tab stays in the hero.
      if (runRef.current === "hold" && document.activeElement === cardRef.current) replayRef.current?.focus();
    }, Math.max(0, gap - (performance.now() - stepAt.current)));
    return () => window.clearTimeout(id);
  }, [reduced, armed, run, phase, toPhase, toRun]);

  function replay(e: React.MouseEvent<HTMLButtonElement>) {
    if (runRef.current !== "hold") return;
    // The button hides while the run plays; park keyboard focus on the card (with a visible ring), whose line now
    // announces each step. The timer above hands it back to the button at the end.
    if (document.activeElement === e.currentTarget) cardRef.current?.focus();
    setLive("polite");
    setSheen(false);
    toPhase("awaiting");
    toRun("replay");
  }

  const onHandle = useCallback((c: CoinHandle | null) => {
    if (!c) return;
    c.setState(COIN[phaseRef.current]);
    if (runRef.current === "hold") c.snap();
  }, []);

  // Reduced motion shows the end of the story and holds there.
  const shownPhase: Phase = reduced ? "youreIn" : phase;
  const holding = reduced || run === "hold";
  const youreIn = shownPhase === "youreIn";
  const openStill = youreIn && !canvasShown;
  // The open still is mounted from the first moment it is needed and kept (it fades out under the canvas), so its
  // strip is fetched only on a page that needs it. Set during render: React's pattern for state derived from a change.
  const [openStillUsed, setOpenStillUsed] = useState(false);
  if (openStill && !openStillUsed) setOpenStillUsed(true);
  // A KK lead that falls back to RU is marked so a screen reader switches voice (WCAG 3.1.2).
  const leadLang = lang === "kk" && !hero.kk.lead ? "ru" : undefined;
  // Cyrillic headings run longer than the English pair, even at their smaller display-1 (globals.css): from 1024
  // the copy takes 7 columns and the stage 5 (486 at 1440; the card is 400, or the column's width below that), so
  // the KK h1 keeps two lines and the RU h1 three.
  const wideCopy = lang !== "en";

  return (
    <section
      id="top"
      aria-labelledby="top-title"
      data-phase={shownPhase}
      className="scroll-mt-20 overflow-x-clip px-4 pt-8 pb-8 sm:px-6 lg:pt-12 lg:pb-12"
    >
      <div className="mx-auto grid w-full max-w-read gap-8 lg:max-w-landing lg:grid-cols-12 lg:items-center lg:gap-x-6">
        <div className={cn("min-w-0", wideCopy ? "lg:col-span-7" : "lg:col-span-6")}>
          <p className="text-label">{t("label")}</p>
          <h1 id="top-title" className="mt-4 text-display-1">
            <span className="block text-ink">{t("h1a")}</span>
            <span className="block text-ink-2">{t("h1b")}</span>
          </h1>
          <p lang={leadLang} className="mt-6 max-w-[520px] text-lead">
            {t("lead")}
          </p>

          <div className="mt-8 grid gap-3 sm:flex sm:flex-wrap">
            <Button asChild size="xl" className="w-full sm:w-auto">
              <a href={BOT_URL} target="_blank" rel="noopener noreferrer">
                <Send aria-hidden className="size-4" />
                {t("ctaBot")}
                <ArrowUpRight aria-hidden className="size-3.5 opacity-60" />
                <span className="sr-only"> ({ts("newTab")})</span>
              </a>
            </Button>
            <Button asChild variant="secondary" size="xl" className="w-full sm:w-auto">
              <Link href="/start">
                {t("ctaStart")}
                <ArrowRight aria-hidden className="size-4" />
              </Link>
            </Button>
          </div>
          <p className="mt-3 text-small text-ink-3">{t("note")}</p>
          {/* KK headings and buttons are Kazakh, but part of the body text below still falls back to RU (landing-spec
              open item O6): say so once, as the content pages do (components/content/blocks.tsx). */}
          {lang === "kk" && (
            <p className="mt-2 flex items-center gap-2 text-small text-ink-3">
              <Languages aria-hidden className="size-4 shrink-0" />
              {ts("kkNote")}
            </p>
          )}
        </div>

        <div className={cn("flex min-w-0 flex-col items-center", wideCopy ? "lg:col-span-5" : "lg:col-span-6")}>
          <div ref={coinBoxRef} aria-hidden className={COIN_BOX}>
            {!far && <span className={cn(INK_POOL_CLASS, youreIn ? "opacity-100" : "opacity-0")} style={INK_POOL_STYLE} />}
            {reduced ? (
              // A still open gate under reduced motion, no canvas: the opening strip's last frame, the coin 80% of
              // the box as the live coin (240 px from 1024, 160 below).
              <span className={OPEN_FRAME_CLASS} style={OPEN_STILL_STYLE} />
            ) : far ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={COIN_STILL}
                width={300}
                height={300}
                alt=""
                fetchPriority="low"
                decoding="async"
                draggable={false}
                className="pointer-events-none absolute inset-0 size-full object-contain"
              />
            ) : (
              <>
                {/* Mounted only once needed (the strip loads then, if ever); fades out under the canvas. */}
                {youreIn && openStillUsed && (
                  <span className={cn(OPEN_STILL_CLASS, !openStill && "opacity-0")} style={OPEN_STILL_STYLE} />
                )}
                <Coin
                  state={COIN[shownPhase]}
                  pointerTilt={0.3}
                  turnPeriod={TURN_HERO}
                  diameter={boxPx ? Math.round(boxPx * COIN_IN_BOX) : undefined}
                  className={cn(CANVAS_CLASS, openStill && "[&_img]:opacity-0")}
                  onHandle={onHandle}
                />
              </>
            )}
          </div>

          {/* tabIndex -1: where keyboard focus waits while a Replay plays (the button is hidden meanwhile), with the
              focus ring around the card. 400 wide, or the stage column's width where that is narrower (1024). */}
          <div
            ref={cardRef}
            tabIndex={-1}
            className="relative z-10 -mt-14 w-full max-w-100 rounded-card outline-none focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-(--focus) lg:-mt-16"
          >
            <HeroPassCard
              phase={shownPhase}
              sheen={sheen}
              live={live}
              className="lg:w-full"
              action={
                reduced ? undefined : (
                  <Button
                    ref={replayRef}
                    variant="ghost"
                    size="sm"
                    onClick={replay}
                    aria-label={t("replayAria")}
                    // 36 visible, 44+ to the touch (§2.3): Button sm's hit area (its ::before, 4 px out from the
                    // padding box) reaches 42 across its 1 px border; 6 px out makes it 46.
                    className={cn("-mr-3 before:-inset-y-1.5", holding ? "visible opacity-100" : "invisible opacity-0")}
                  >
                    <RotateCcw aria-hidden className="size-3.5" />
                    {ts("replay")}
                  </Button>
                )
              }
            />
          </div>
        </div>
      </div>
    </section>
  );
}

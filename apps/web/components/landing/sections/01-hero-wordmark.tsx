"use client";

// Section 01, variant B: the wordmark hero, after Amina's "peak" mockup (Dec 19). A drop-in alternative to
// <Hero /> (sections/01-hero.tsx): <HeroWordmark /> takes no props.
//
//   QAQPA in Geist 900 across the whole frame, a chrome gate coin standing on its edge in front of it, a
//   field of liquid chrome behind (parts/chrome-field.tsx), the tagline top left, the lead and two buttons
//   bottom left, a dark glass card bottom right that says what the name means. The small text sits on the
//   header's 1200 px grid; only the field and the word bleed wider.
//
// Motion (all under 1.5 s on load, transform and opacity only, nothing blocks reading):
//   - Load: the field fades up and its droplets condense (1.3 s); the letters rise out of a clip at the
//     baseline, one by one (65 ms apart, 1.05 s each); in the third letter's slot the coin drops in on the
//     contract spring. All three are CSS from the first paint: the coin enters as a still (coin-edge.webp, the
//     live coin's first frame, inlined into chrome-field.css so it arrives with the stylesheet and the drop
//     can never play before it), and the live coin crossfades in over it once three.js has drawn its first
//     frame, at the same pose (yaw EDGE, snapped), so the late arrival never shows.
//   - Scroll (--p, 0..1 over the hero's height, set on the section): the field sinks at 72% speed, grows and
//     defocuses; the wordmark sinks a little slower than the page, opens gently around the coin and fades.
//     The coin runs on its own progress (--pc, coinProgress below: 1 when its centre reaches the header), so
//     its story plays while it is on screen on a phone as on a desktop: it drops out of the letters and steps
//     back (70%), turns face-on below them clear of the glass card, rests there, then rolls to the right along
//     its edge (travel = angle x radius) behind the card and fades out as it reaches the header.
//   - Pointer: the field's highlights follow it with a slow ripple; the coin leans toward it.
//   - Idle: 6 s without pointer, scroll or keys, the field and the coin hold their last frame (landing spec
//     §1.6); any input resumes both.
//   - Reduced motion: no animation, no scroll effects; the field and the coin are stills.
//
// The coin: the chrome gate coin (mark "gate", never gold, never the ZEC coin), made here with createCoin
// rather than <Coin>, so that no face-on still is fetched behind it and a failed context shows the edge still
// at once. To hold it on its edge it is driven through its public API: setDrive({ faceOn }) pulls it toward
// face-on with a spring while its waiting turn pushes it on; with faceOn 0.5 the two balance at an angle that
// turnPeriod sets (see periodFor). Raising faceOn on scroll turns it face-on.
//
// Budget: the coin and the field are the page's two live WebGL canvases (landing spec §1.4 counted one for
// the hero); both unmount when the hero is more than one and a half viewports away (useNearViewport), and
// both stop while off screen, in a hidden tab, and after 6 s idle; the coin also holds its frame once it has
// faded out on scroll.
//
// The header: on dark pages the stage runs up under the shell's header, which is clear at the top and smoked
// glass while the stage scrolls under it (chrome-field.css). The hero says which, through data-hw on <html>.

import "../parts/chrome-field.css";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { useMotionValue, useMotionValueEvent, useScroll } from "motion/react";
import { usePrefersReducedMotion } from "@/components/coin/use-coin-env";
import { NAV_FORWARD } from "@/components/flow/page-transition";
import { Button } from "@/components/ui/button";
import type { CoinHandle } from "@/lib/coin/coin";
import { useT } from "@/lib/i18n";
import { heroWordmark } from "@/lib/i18n/landing/hero-wordmark";
import { cn } from "@/lib/utils";
import { ChromeField } from "../parts/chrome-field";
import { hasWebGL2, useNearViewport } from "../parts/scene-slot";

/**
 * QAQPA, one span per letter. kern: the Geist 900 pair kerning after this letter (em, measured), applied as a
 * margin because separate boxes lose the font's kerning. dx: how far the letter moves away from the coin when
 * the hero scrolls away (em at --p = 1), proportional to its distance from the coin.
 */
const LETTERS = [
  { ch: "Q", kern: -0.06, dx: -0.18 },
  { ch: "A", kern: -0.05, dx: -0.1 },
  { ch: "Q", kern: 0.004, dx: -0.015 },
  { ch: "P", kern: -0.092, dx: 0.07 },
  { ch: "A", kern: 0, dx: 0.14 },
] as const;

/**
 * The cropped edge-on still (coin-edge.webp: the live coin's first frame at EDGE, rendered at 2x, inlined as
 * .hw-coin-still in chrome-field.css): its box inside the coin box, in %.
 */
const EDGE_STILL = { left: 40.86, top: 8.83, width: 16.09, height: 82.34 };

// Holding the coin on its edge (coin.js: the yaw spring k = (2 / TIMING.faceOn * 2.3)², the waiting turn's
// pull 2.4). With faceOn = W0 the yaw settles at delta = (1 - W0)² * 2.4 * S / (W0 * k) from face-on, where
// S = 2π / turnPeriod. EDGE is the rest angle (75°: a slim ellipse with the rim catching light), SWAY the slow
// turn either side of it.
const W0 = 0.5;
const K_YAW = (2 / 0.55 * 2.3) ** 2;
const EDGE = 1.47;
const SWAY = 0.05;
const SWAY_S = 11;
/** Input-free time after which the coin holds its frame (the field keeps its own count, chrome-field.tsx). */
const IDLE_MS = 6000;
/** No live coin this long after asking for one (a very slow device or network): the still stays for good. */
const COIN_TIMEOUT_MS = 8000;
function periodFor(delta: number) {
  const s = (delta * W0 * K_YAW) / ((1 - W0) ** 2 * 2.4);
  return (2 * Math.PI) / s;
}
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
/**
 * Face-on weight for the coin at its own progress pc (--pc, see coinProgress): on its edge at rest; it turns
 * while it drops out of the letters (chrome-field.css, .hw-coin-roll --turn, 0.06 to 0.32), face-on by 0.4,
 * then holds the face clear of the card until the roll starts at 0.52. Its face never shows over the white
 * letters (the gate's door seam would let them through).
 */
const faceOnAt = (pc: number) => W0 + 0.47 * smooth(0.2, 0.4, pc);
/** Past this the coin has faded out (.hw-coin-roll opacity): it holds its frame instead of drawing unseen. */
const COIN_GONE = 0.98;
/**
 * The live coin holds its first frame (the snapped rest pose, the same render as the still) this long after it
 * is ready, so the crossfade (400 ms) runs between two identical pictures; it starts to sway only after.
 */
const SWAP_HOLD_MS = 520;
/**
 * The hero coin's studio: the shared HDR tipped down 0.4 rad and exposed 1.25x, so the coin at rest shows a
 * bright line down both rims (polished chrome next to the white letters) and the face-on doors carry a
 * reflection instead of a flat grey. coin.js reads both (constructor, makeRenderer); CoinOptions does not list them.
 * The still (coin-edge.webp) is exported with the same studio.
 */
const STUDIO = { envPitch: -0.4, exposure: 1.25 };

/**
 * coin.js has no public way to pause a coin that is on screen (a waiting coin always turns, and its tilt
 * wobbles), so the idle hold uses the flag its own IntersectionObserver sets: a coin that is not "visible"
 * skips its frames and the shared ticker sleeps; the canvas keeps the last frame. Returns false when the
 * internals are not there (then the coin simply keeps running).
 */
type CoinInternals = { visible?: boolean; _dirty?: boolean };
function holdCoin(c: CoinHandle, hold: boolean, inView: boolean): boolean {
  const k = (c as CoinHandle & { _coin?: CoinInternals })._coin;
  if (!k || typeof k.visible !== "boolean") return false;
  k.visible = hold ? false : inView;
  if (!hold) k._dirty = true;
  return true;
}

/**
 * Where the coin's story plays, measured from the layout (doc px; none of the measured boxes is transformed):
 *  - end: the scroll at which the coin's centre reaches the header's lower edge. --pc = scrollY / end. On a
 *    desktop that is about 0.8 of the hero's height (the coin sits low); on a phone, where the coin sits just
 *    under the word, about a third, so the turn plays mid-screen instead of under the header.
 *  - s, dodge: the coin's scale once it has turned face-on (it steps back from the word) and how far it moves
 *    left meanwhile (px; negative: right). Where the face shares a row with the lead and the glass card (lg),
 *    it rests in the gap between the lead's longest line and the card, clear of both: as large as fits there
 *    (at most 0.7, at least 0.4) and centred in it. Elsewhere (the card below the coin) 0.7 and no move.
 */
function coinGeometry(cell: HTMLElement, lead: HTMLElement | null, card: HTMLElement | null, fs: number, heroH: number, hdr: number) {
  const r = cell.getBoundingClientRect();
  const box = r.height || 1;
  const sy = window.scrollY;
  const drop = Math.max(0, fs * 0.2 - box * 0.12); // .hw-coin-roll: the drop at --turn = 1
  const cy = r.top + sy + box / 2;
  const end = Math.max(120, cy + drop + 0.45 * fs * 0.34 - hdr);
  let s = 0.7;
  let dodge = 0;
  if (card && lead) {
    const k = card.getBoundingClientRect();
    const range = document.createRange();
    range.selectNodeContents(lead);
    const lines = [...range.getClientRects()];
    const leadRight = lines.length ? Math.max(...lines.map((l) => l.right)) : lead.getBoundingClientRect().right;
    const leadTop = lead.getBoundingClientRect().top;
    const pFace = Math.min(0.45, (0.46 * end) / heroH); // the hero's --p while the coin rests face-on
    const fy = cy + drop + pFace * fs * 0.34;
    const fx = r.left + box / 2;
    const face = 0.41 * s * box;
    const rowTop = Math.min(k.top, leadTop) + sy;
    const rowBottom = k.bottom + sy;
    if (fy + face > rowTop && fy - face < rowBottom && k.left > leadRight) {
      const room = k.left - leadRight - 2 * 20;
      s = Math.min(0.7, Math.max(0.4, room / (0.82 * box)));
      dodge = fx - (leadRight + k.left) / 2;
    }
  }
  return { end, s, dodge };
}

type Props = {
  /** Override prefers-reduced-motion (the preview page's switch). */
  reducedMotion?: boolean;
};

export function HeroWordmark({ reducedMotion }: Props = {}) {
  const t = useT(heroWordmark);
  const sectionRef = useRef<HTMLElement>(null);
  const wordRef = useRef<HTMLHeadingElement>(null);
  const coinCellRef = useRef<HTMLDivElement>(null);
  const leadRef = useRef<HTMLParagraphElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const prefersReduced = usePrefersReducedMotion();
  const reduced = reducedMotion ?? prefersReduced;
  const { far } = useNearViewport(sectionRef);
  const [gl2, setGl2] = useState<boolean | null>(null);
  const [coinReady, setCoinReady] = useState(false);
  const [coinFailed, setCoinFailed] = useState(false);
  const [awake, setAwake] = useState(true);
  const coinRef = useRef<CoinHandle | null>(null);
  const coinInView = useRef(true);
  const swayPhase = useRef(0);
  const geo = useRef({ top: 0, h: 800, hdr: 65, end: 600 });
  const progress = useMotionValue(0);
  // The coin's progress and what its hold depends on, in refs (scroll and pointer never re-render the hero).
  const pc = useRef(0);
  const hold = useRef({ live: false, awake: true, gone: false, swap: false });
  const swapTimer = useRef(0);
  useEffect(() => () => window.clearTimeout(swapTimer.current), []);

  useEffect(() => {
    const id = requestAnimationFrame(() => setGl2(hasWebGL2()));
    return () => cancelAnimationFrame(id);
  }, []);

  const coinLive = !reduced && !far && gl2 === true && !coinFailed;
  const liveShown = coinLive && coinReady;

  /** The coin holds its frame while the page is idle or once it has faded out on scroll; draws otherwise. */
  const syncHold = useCallback(() => {
    const c = coinRef.current;
    const h = hold.current;
    if (c && h.live) holdCoin(c, !h.awake || h.gone || h.swap, coinInView.current);
  }, []);

  // Scroll progress: custom properties on the section drive every scroll effect in CSS (chrome-field.css):
  // --p for the field and the word, --pc for the coin. The field reads the motion value, the coin gets its
  // face-on weight, the header its state (data-hw).
  const apply = useCallback(
    (y: number) => {
      const g = geo.current;
      const hw = y <= 8 ? "top" : y < g.top + g.h - g.hdr ? "under" : "past";
      const root = document.documentElement;
      if (root.dataset.hw !== hw) root.dataset.hw = hw;
      const p = reduced ? 0 : clamp01(y / g.h);
      const c = reduced ? 0 : clamp01(y / g.end);
      const el = sectionRef.current;
      if (p === progress.get() && c === pc.current && el?.style.getPropertyValue("--p")) return;
      progress.set(p);
      pc.current = c;
      el?.style.setProperty("--p", p.toFixed(4));
      el?.style.setProperty("--pc", c.toFixed(4));
      const gone = c >= COIN_GONE;
      if (gone !== hold.current.gone) {
        hold.current.gone = gone;
        syncHold();
      }
      coinRef.current?.setDrive({ faceOn: faceOnAt(c), open: 0 }); // also wakes coin.js's ticker
    },
    [reduced, progress, syncHold],
  );
  const { scrollY } = useScroll();
  useMotionValueEvent(scrollY, "change", apply);
  useEffect(
    () => () => {
      delete document.documentElement.dataset.hw;
    },
    [],
  );

  // Geometry: the hero's place and height (progress, the header's state), the header's height, the page's
  // width without a classic scrollbar (full bleed out of a narrower <main>), and where the coin's story plays
  // (coinGeometry). Before this runs the section uses 100vw; with overlay scrollbars (macOS, phones) that is
  // the same width, and elsewhere the shell's root clips the difference (chrome-field.css).
  useLayoutEffect(() => {
    const el = sectionRef.current;
    if (!el) return;
    const measure = () => {
      el.style.setProperty("--hw-vw", `${document.documentElement.clientWidth}px`);
      const r = el.getBoundingClientRect();
      const hdr = document.querySelector("header")?.offsetHeight ?? 65;
      const h = Math.max(1, r.height);
      const cell = coinCellRef.current;
      const fs = parseFloat(getComputedStyle(wordRef.current ?? el).fontSize) || 100;
      const cg = cell ? coinGeometry(cell, leadRef.current, cardRef.current, fs, h, hdr) : { end: h, s: 0.7, dodge: 0 };
      geo.current = { top: r.top + window.scrollY, h, hdr, end: cg.end };
      el.style.setProperty("--coin-s", cg.s.toFixed(3));
      el.style.setProperty("--coin-dodge", `${Math.round(cg.dodge)}px`);
      el.style.removeProperty("--p"); // re-apply even when the scroll has not changed
      apply(window.scrollY);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    window.addEventListener("resize", measure);
    let live = true;
    document.fonts?.ready.then(() => live && measure()); // the lead's longest line sets the coin's resting place
    return () => {
      live = false;
      ro.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [apply]);

  // Idle: no pointer, scroll, key or resize for IDLE_MS. A ref keeps the pointer's stream from re-rendering.
  useEffect(() => {
    if (reduced) return;
    let timer = 0;
    let isAwake = true;
    const poke = () => {
      window.clearTimeout(timer);
      if (!isAwake) {
        isAwake = true;
        setAwake(true);
      }
      timer = window.setTimeout(() => {
        isAwake = false;
        setAwake(false);
      }, IDLE_MS);
    };
    const onVis = () => !document.hidden && poke();
    const opts = { passive: true } as const;
    poke();
    window.addEventListener("pointermove", poke, opts);
    window.addEventListener("pointerdown", poke, opts);
    window.addEventListener("scroll", poke, opts);
    window.addEventListener("keydown", poke, opts);
    window.addEventListener("resize", poke, opts);
    document.addEventListener("visibilitychange", onVis);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("pointermove", poke);
      window.removeEventListener("pointerdown", poke);
      window.removeEventListener("scroll", poke);
      window.removeEventListener("keydown", poke);
      window.removeEventListener("resize", poke);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [reduced]);

  // Where the coin's canvas really is (the same margin coin.js uses), for resuming after a hold.
  useEffect(() => {
    const el = coinCellRef.current;
    if (!el) return;
    const io = new IntersectionObserver((es) => (coinInView.current = es[es.length - 1]?.isIntersecting ?? true), { rootMargin: "120px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const onCoin = useCallback((c: CoinHandle | null) => {
    coinRef.current = c;
    if (c) c.setDrive({ faceOn: faceOnAt(pc.current), open: 0 });
    else setCoinReady(false);
    if (process.env.NODE_ENV !== "production") (window as Window & { __hwCoin?: CoinHandle | null }).__hwCoin = c;
  }, []);
  // Ready: hold the first frame through the crossfade (before coin.js's ticker draws a second one), then let go.
  const onCoinReady = useCallback(() => {
    const c = coinRef.current;
    if (c) {
      hold.current.swap = true;
      holdCoin(c, true, coinInView.current);
      window.clearTimeout(swapTimer.current);
      swapTimer.current = window.setTimeout(() => {
        hold.current.swap = false;
        syncHold();
        coinRef.current?.setDrive({ faceOn: faceOnAt(pc.current), open: 0 }); // wakes the ticker
      }, SWAP_HOLD_MS);
    }
    setCoinReady(true);
  }, [syncHold]);
  const onCoinFail = useCallback(() => setCoinFailed(true), []);

  // While awake: the slow sway around the edge (a new turn period eight times a second; the coin's spring
  // smooths the steps; the phase only advances while awake and the coin is shown, so a resume continues where
  // the hold stopped). Idle: the coin holds its frame.
  useEffect(() => {
    const c = coinRef.current;
    hold.current.live = liveShown && !!c;
    hold.current.awake = awake;
    if (!liveShown || !c) return;
    syncHold();
    if (!awake) return;
    c.setDrive({ faceOn: faceOnAt(pc.current), open: 0 }); // wakes coin.js's ticker
    let last = performance.now();
    const id = window.setInterval(() => {
      const now = performance.now();
      const dt = (now - last) / 1000;
      last = now;
      if (hold.current.gone) return;
      swayPhase.current += dt;
      c.setOptions({ turnPeriod: periodFor(EDGE + SWAY * Math.sin((2 * Math.PI * swayPhase.current) / SWAY_S)) });
    }, 125);
    return () => window.clearInterval(id);
  }, [liveShown, awake, syncHold]);

  // No live coin COIN_TIMEOUT_MS after asking for one: the still keeps its place and the context is given back.
  useEffect(() => {
    if (!coinLive || coinReady) return;
    const id = window.setTimeout(() => setCoinFailed(true), COIN_TIMEOUT_MS);
    return () => window.clearTimeout(id);
  }, [coinLive, coinReady]);

  return (
    <section
      ref={sectionRef}
      id="top"
      aria-labelledby="hw-title"
      data-hero="wordmark"
      data-reduced={reduced ? "" : undefined}
      className="hw dark relative isolate scroll-mt-20 overflow-clip bg-[#060606] text-ink"
    >
      <div aria-hidden className="hw-field-mask absolute inset-0 -z-10">
        <div className="hw-field absolute inset-0">
          <ChromeField progress={progress} reducedMotion={reduced} />
        </div>
      </div>
      {/* Dark pages: a little smoke at the top, under the clear header, so the nav reads over any glint. */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[calc(var(--hw-hdr)+5rem)] bg-linear-to-b from-[rgba(6,6,6,0.72)] to-transparent light:hidden"
      />

      <div className="hw-frame relative mx-auto flex w-full max-w-[1840px] flex-col">
        {/* The h1 comes first for assistive tech; the tagline is drawn above it (order). */}
        <h1 ref={wordRef} id="hw-title" className="hw-word relative z-10 -mt-[0.06em] mb-0 select-none">
          <span className="sr-only">{t("name")}</span>
          <span aria-hidden className="block">
            {LETTERS.map((l, i) => (
              <span key={i} className="hw-letter" style={{ "--dx": l.dx, marginRight: `${l.kern}em` } as CSSProperties}>
                <span className="hw-glyph" style={{ "--i": i } as CSSProperties}>
                  {l.ch}
                </span>
              </span>
            ))}
          </span>
        </h1>
        <div className="hw-col relative z-10 order-first mb-[clamp(0.25rem,1vw,1rem)]">
          <p className="relative max-w-[24ch] text-[clamp(1.0625rem,0.82rem+0.95vw,1.75rem)] leading-[1.18] font-semibold tracking-[-0.022em] text-ink sm:max-w-none">
            {/* Its own scrim, the size of the line: the rest of the field keeps its texture. */}
            <span
              aria-hidden
              className="pointer-events-none absolute -inset-x-8 -inset-y-6 -z-10 bg-[radial-gradient(closest-side,rgba(6,6,6,0.7),rgba(6,6,6,0.4)_60%,transparent)] sm:-inset-x-12"
            />
            <span className="whitespace-nowrap">{t("tagline.a")}</span> <span className="whitespace-nowrap">{t("tagline.b")}</span>
          </p>
        </div>

        <div className="hw-col hw-stage grid flex-1 grid-cols-1 gap-y-6 sm:gap-y-8 md:grid-cols-2 md:gap-x-6 lg:grid-rows-[1fr_auto] lg:gap-y-0">
          {/* The coin: below the wordmark and over its lower fifth, centred on the second Q's tail. */}
          <div ref={coinCellRef} aria-hidden className="hw-coin-cell relative z-20 col-span-full lg:col-start-1 lg:row-span-2 lg:row-start-1">
            <div className="hw-coin-roll absolute inset-0">
              <div className="hw-coin-in absolute inset-0">
                <span
                  className={cn("hw-coin-still pointer-events-none absolute transition-opacity duration-400 ease-out", liveShown && "opacity-0")}
                  style={{ left: `${EDGE_STILL.left}%`, top: `${EDGE_STILL.top}%`, width: `${EDGE_STILL.width}%`, height: `${EDGE_STILL.height}%` }}
                />
                {coinLive && (
                  <HeroCoin
                    onHandle={onCoin}
                    onReady={onCoinReady}
                    onFail={onCoinFail}
                    className={cn("absolute inset-0 size-full transition-opacity duration-400 ease-out", liveShown ? "opacity-100" : "opacity-0")}
                  />
                )}
              </div>
            </div>
          </div>

          <div className="relative z-30 grid max-w-[30rem] content-end gap-5 self-end lg:col-start-1 lg:row-start-2 lg:gap-6 lg:pr-8">
            {/* Its own scrim: on phones the lead sits mid-field, where the droplets are in focus. */}
            <div
              aria-hidden
              className="pointer-events-none absolute -inset-x-10 -inset-y-16 -z-10 bg-[radial-gradient(closest-side,rgba(6,6,6,0.9),rgba(6,6,6,0.66)_60%,transparent)] sm:-inset-y-12 sm:bg-[radial-gradient(closest-side,rgba(6,6,6,0.82),rgba(6,6,6,0.58)_60%,transparent)]"
            />
            <p ref={leadRef} className="text-[clamp(1rem,0.9rem+0.36vw,1.25rem)] leading-[1.5] tracking-[-0.006em] text-pretty text-ink/85">
              {t("lead")}
            </p>
            {/* One row from 640 px: the secondary shrinks rather than drop to a line of its own. */}
            <div className="flex flex-wrap gap-3 sm:flex-nowrap">
              <Button asChild size="lg" className="grow basis-auto sm:grow-0 xl:h-12 xl:px-6 xl:text-base xl:tracking-[-0.01em]">
                <Link href="/start" transitionTypes={NAV_FORWARD}>
                  {t("see")}
                  <ArrowRight aria-hidden className="size-4" />
                </Link>
              </Button>
              <Button
                asChild
                variant="secondary"
                size="lg"
                className="hw-glass-btn min-w-0 grow basis-auto sm:shrink sm:grow-0 xl:h-12 xl:px-6 xl:text-base xl:tracking-[-0.01em]"
              >
                <Link href="/creators" transitionTypes={NAV_FORWARD}>
                  <span className="min-w-0 truncate">{t("creators")}</span>
                </Link>
              </Button>
            </div>
          </div>

          <div
            ref={cardRef}
            role="note"
            aria-label={t("cardAria")}
            className="hw-glass relative z-30 grid w-full max-w-[27.5rem] content-start gap-3 self-end rounded-card p-5 sm:p-6 md:justify-self-end lg:col-start-2 lg:row-start-2 lg:max-w-[24rem] xl:max-w-[27.5rem]"
          >
            <p className="text-[0.9375rem] leading-[1.55] text-pretty text-ink sm:text-base">{t("card.body")}</p>
            <Link
              href="/how-it-works"
              transitionTypes={NAV_FORWARD}
              className="-mx-1.5 -my-2 inline-flex min-h-11 items-center gap-1.5 justify-self-start rounded-chip px-1.5 text-[0.9375rem] font-medium text-ink underline decoration-ink/40 underline-offset-4 transition-colors duration-(--dur-ui) hover:decoration-ink"
            >
              {t("card.link")}
              <ArrowRight aria-hidden className="size-4" />
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}

/**
 * The live chrome gate coin on its own canvas (createCoin from lib/coin, loaded on demand). Unlike <Coin> it
 * renders no still of its own (the hero's edge still stands in), starts at the rest pose (yaw EDGE, snapped,
 * so the crossfade from the still is seamless), and reports a failure at once: no WebGL, no free context
 * (MAX_CONTEXTS), a failed load, or a lost context.
 */
function HeroCoin({
  onHandle,
  onReady,
  onFail,
  className,
}: {
  onHandle: (c: CoinHandle | null) => void;
  onReady: () => void;
  onFail: () => void;
  className?: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const cb = useRef({ onHandle, onReady, onFail });
  useLayoutEffect(() => {
    cb.current = { onHandle, onReady, onFail };
  });

  useEffect(() => {
    let cancelled = false;
    let coin: CoinHandle | null = null;
    const fail = () => !cancelled && cb.current.onFail();
    // No second WebGL probe here: the hero mounts this only after scene-slot's cached hasWebGL2() said yes.
    import("@/lib/coin/coin")
      .then(({ createCoin }) => {
        if (cancelled || !ref.current) return;
        try {
          coin = createCoin(ref.current, {
            ...STUDIO,
            mark: "gate",
            state: "waiting",
            pointerTilt: 0.5,
            turnPeriod: periodFor(EDGE),
            yaw: EDGE,
            reducedMotion: false,
            onReady: () => !cancelled && cb.current.onReady(),
            onLost: () => {
              if (cancelled) return;
              cb.current.onHandle(null);
              coin?.dispose();
              coin = null;
              fail();
            },
          });
        } catch {
          return fail(); // two live canvases already, or no context after all
        }
        coin.snap(); // the first frame at the settled pose, the same as the still
        cb.current.onHandle(coin);
      })
      .catch(fail);
    const move = (e: PointerEvent) => coin?.setPointer((e.clientX / innerWidth) * 2 - 1, (e.clientY / innerHeight) * 2 - 1);
    const leave = () => coin?.setPointer(0, 0);
    window.addEventListener("pointermove", move, { passive: true });
    document.documentElement.addEventListener("pointerleave", leave);
    return () => {
      cancelled = true;
      window.removeEventListener("pointermove", move);
      document.documentElement.removeEventListener("pointerleave", leave);
      if (coin) {
        cb.current.onHandle(null);
        coin.dispose();
      }
    };
  }, []);

  return <canvas ref={ref} className={className} />;
}

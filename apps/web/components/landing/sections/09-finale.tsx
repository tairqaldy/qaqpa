"use client";

// Section 09: the finale, the last call to action (.loop/web/landing-spec.md §10, reworked on 19 Dec). The coin
// lab cut the scene where 24 coins form the gate (lib/coin/scenes.js header) and its stills, so the signature is one
// chrome gate coin, the Qaqpa mark, whose doors open. Nothing here is gold: the doorway light is the coin's own
// white light, the same one the hero coin shows, and there are no chips or amounts.
//
// ≥ 1024 (motion allowed): the section is 160vh tall and its content sits in a sticky box under the 64 px header,
// so the page scrolls normally and the extra height only gives the doors room. The coin rests face-on and still
// (turnPeriod Infinity: no turn of its own, so coin.js stops drawing once the doors settle); scroll progress through
// the section (useScroll, "start start" to "end end") drives the doors through toDoors(), with no spring of ours
// (coin.js already eases the doors toward the target). Scrolling back closes them.
// < 1024: natural height, no sticky. The doors open once and hold, 400 ms after the coin box is fully in view above
// the bottom 10% of the screen and the live coin shows (so the opening plays on screen, not under the fold or the
// browser's toolbar, and not before the shaders are ready).
// Reduced motion: no canvas and no timers; the closed-gate still (STILL below) in the same box, natural height.
//
// Light pages: the doorway light is premultiplied white, so it vanishes on a light page. Until the coin lab gives
// Coin an ink tint, a soft ink pool sits under the canvas and follows the doors (0 shut, 1 open), so the same white
// light reads against it. It is never gold.
//
// The live coin is mounted only near the viewport (useNearViewport from scene-slot: within one viewport, gone past
// one and a half), else the same still shows, so with the hero far away the page holds at most this one canvas.
// The coin box has a fixed size, so nothing shifts when the coin loads. The copy is in the server HTML and never
// waits for scroll.

import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type RefObject } from "react";
import Link from "next/link";
import { ArrowRight, ArrowUpRight, Send } from "lucide-react";
import { useInView, useMotionValueEvent, useScroll } from "motion/react";
import { Coin } from "@/components/coin/coin";
import { usePrefersReducedMotion } from "@/components/coin/use-coin-env";
import { BOT_URL, REPO_URL } from "@/components/content/links";
import { useNearViewport } from "@/components/landing/parts/scene-slot";
import { Button } from "@/components/ui/button";
import type { CoinHandle } from "@/lib/coin/coin";
import { useT } from "@/lib/i18n";
import { finale } from "@/lib/i18n/landing/finale";
import { shared } from "@/lib/i18n/landing/shared";
import { DEMO_VIDEO_URL, PROOF } from "@/lib/proof";

/**
 * The chrome gate coin at rest, doors closed: what Coin itself shows until WebGL is ready, the same file as its
 * STILLS in components/coin/coin.tsx, so the page fetches it once. Change both together.
 */
const STILL = "/coin/turn-00.png";
/** Coin's own still classes: the render fills 73% of its frame and the live coin 80% of the box, hence the scale. */
const STILL_CLASS = "pointer-events-none absolute inset-0 size-full scale-[1.095] object-contain";

// The coin's canvas is 1.75 times its box (37.5% more on each side), so the doorway's halo, which reaches about
// 2.2 coin radii, fades out inside the canvas instead of ending at a square edge. The coin stays 80% of the box
// (Coin's own framing), set through `diameter`, and Coin's still (scaled 1.095 to its own, larger box) is scaled
// back to the box: 1.095 / 1.75.
const CANVAS_CLASS = "pointer-events-none absolute -inset-[37.5%] [&_img]:scale-[0.6257]";
const COIN_IN_BOX = 0.8;

// Light pages only: a soft pool of ink under the canvas, as strong as the doors are open (--doors, 0..1, set by
// drive()), so the doorway's white light has something to show against. The transition stands in for coin.js's
// own easing of the doors.
// Eased stops, so the pool has no visible rim. The pool is the coin's box (the coin is 80% of it), and it fades out
// by 90% of its radius, just past the coin's rim: the ink sits behind the doorway and the open doors, not as a grey
// halo round the coin on the light page.
const INK_POOL_CLASS =
  "pointer-events-none absolute inset-0 hidden opacity-[var(--doors,0)] transition-opacity duration-300 ease-out light:block";
const INK_POOL_STYLE = {
  backgroundImage:
    "radial-gradient(closest-side, var(--color-ink) 30%, color-mix(in oklab, var(--color-ink) 58%, transparent) 52%, " +
    "color-mix(in oklab, var(--color-ink) 18%, transparent) 72%, color-mix(in oklab, var(--color-ink) 4%, transparent) 84%, transparent 92%)",
};

/** Scroll progress through the section to the doors: shut for the first 15%, open from 75% on. */
const toDoors = (p: number) => Math.min(1, Math.max(0, (p - 0.15) / 0.6));

// The desktop layout's breakpoint (lg), live. The server and the hydrating render read false (the mobile
// behaviour); the layout itself is CSS, so the server HTML is already right at every width.
// 64rem, as Tailwind's lg, so the two agree when the browser's default font size is not 16 px.
const DESKTOP = "(min-width: 64rem)";
function subscribeDesktop(cb: () => void) {
  const m = window.matchMedia(DESKTOP);
  m.addEventListener("change", cb);
  return () => m.removeEventListener("change", cb);
}
const useDesktop = () => useSyncExternalStore(subscribeDesktop, () => window.matchMedia(DESKTOP).matches, () => false);

// Whether the live coin is on screen. Coin keeps its canvas at opacity-0 until WebGL is ready (the studio loaded and
// the shaders compiled), then fades it in over its still. Coin has no ready callback of its own yet (coin lab), so
// this watches the canvas in the box. If Coin ever stops marking the hidden canvas this way, it reads as shown at
// once and the doors simply open on the old timing.
function useCoinShown(box: RefObject<HTMLElement | null>) {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    // The box outlives every coin in it, so one observer sees each canvas come, fade in and go.
    const mo = new MutationObserver(() => {
      const c = el.querySelector("canvas");
      setShown(!!c && !c.classList.contains("opacity-0"));
    });
    mo.observe(el, { subtree: true, childList: true, attributes: true, attributeFilter: ["class"] });
    return () => mo.disconnect();
  }, [box]);
  return shown;
}

export function Finale() {
  const t = useT(finale);
  const ts = useT(shared);
  const sectionRef = useRef<HTMLElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const { near } = useNearViewport(boxRef);
  const reduced = usePrefersReducedMotion();
  const desktop = useDesktop();
  // The box's size in CSS px (240 below 1024, up to 320 above), measured, for the coin's diameter.
  const [boxPx, setBoxPx] = useState(0);
  const live = near && !reduced && boxPx > 0;
  const shown = useCoinShown(boxRef);
  const coinShown = live && shown;

  useEffect(() => {
    const el = boxRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => setBoxPx(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // The live coin (null until WebGL is ready, and again once it unmounts) and the doors' target, kept apart so a
  // coin that arrives late, or comes back after scrolling far away, starts where the page already is.
  const coin = useRef<CoinHandle | null>(null);
  const doors = useRef(0);

  const drive = useCallback((open: number) => {
    doors.current = open;
    coin.current?.setDrive({ faceOn: 1, open });
    // The light-page ink pool follows the doors (CSS, no re-render).
    boxRef.current?.style.setProperty("--doors", open.toFixed(3));
    // Kept on purpose for checks and screenshots: where the doors are headed (0 shut, 1 open).
    sectionRef.current?.setAttribute("data-doors", open.toFixed(3));
  }, []);

  const onHandle = useCallback((h: CoinHandle | null) => {
    coin.current = h;
    if (!h) return;
    h.setDrive({ faceOn: 1, open: doors.current });
    // Start in the settled pose (face-on, doors where the page is) so the canvas fades in over the still with
    // no turn of its own.
    h.snap();
  }, []);

  // Release the drive when the section goes.
  useEffect(
    () => () => {
      const h = coin.current;
      coin.current = null;
      h?.setDrive(null);
    },
    [],
  );

  // ≥ 1024: scroll is the state.
  const { scrollYProgress } = useScroll({ target: sectionRef, offset: ["start start", "end end"] });
  useMotionValueEvent(scrollYProgress, "change", (p) => {
    if (desktop && !reduced) drive(toDoors(p));
  });
  useEffect(() => {
    if (desktop && !reduced) drive(toDoors(scrollYProgress.get()));
  }, [desktop, reduced, drive, scrollYProgress]);

  // < 1024: once, 400 ms after the coin box is fully in view above the bottom 10% of the screen and the live coin
  // shows; then the doors hold (a coin that unmounts and comes back starts open).
  const inView = useInView(boxRef, { once: true, amount: 1, margin: "0px 0px -10% 0px" });
  useEffect(() => {
    if (desktop || reduced || !inView || !coinShown) return;
    const id = window.setTimeout(() => drive(1), 400);
    return () => window.clearTimeout(id);
  }, [desktop, reduced, inView, coinShown, drive]);

  return (
    <section
      ref={sectionRef}
      id="start"
      aria-labelledby="start-title"
      className="relative scroll-mt-20 section-y overflow-x-clip px-4 sm:px-6 lg:motion-safe:-mt-12 lg:motion-safe:h-[160vh] lg:motion-safe:py-0"
    >
      {/* Stuck, the content sits 6vh under the header rather than centred, and from 1024 the section starts 48 px into
          the FAQ's empty bottom padding: centred, half the box's spare height showed as an empty band between the FAQ
          and the coin before the stage began. */}
      <div className="mx-auto flex w-full max-w-read flex-col items-center text-center lg:max-w-landing lg:motion-safe:sticky lg:motion-safe:top-16 lg:motion-safe:h-[calc(100vh-4rem)] lg:motion-safe:justify-start lg:motion-safe:pt-[6vh]">
        <div
          ref={boxRef}
          role="img"
          aria-label={reduced ? t("stillLabel") : t("sceneLabel")}
          data-live={live ? "" : undefined}
          className="relative size-60 shrink-0 lg:size-[clamp(200px,36vh,320px)]"
        >
          {coinShown ? <div aria-hidden className={INK_POOL_CLASS} style={INK_POOL_STYLE} /> : null}
          {live ? (
            // Face-on under the drive with no turn (turnPeriod Infinity), so coin.js stops drawing once the doors settle.
            <Coin
              state="waiting"
              turnPeriod={Infinity}
              diameter={Math.round(boxPx * COIN_IN_BOX)}
              className={CANVAS_CLASS}
              onHandle={onHandle}
            />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={STILL} alt="" loading="lazy" decoding="async" draggable={false} className={STILL_CLASS} />
          )}
        </div>

        {/* relative: the copy paints over the coin's canvas, which reaches past the box. */}
        <h2 id="start-title" className="relative mt-6 text-display-2">
          {t("h2")}
        </h2>
        <p className="relative mt-4 max-w-[560px] text-lead tabular-nums">{t("lead")}</p>

        <div className="relative mt-8 grid w-full max-w-[400px] gap-3 lg:flex lg:w-auto lg:max-w-none lg:justify-center">
          <Button asChild size="xl" className="w-full lg:w-auto">
            <Link href="/start">
              {t("ctaStart")}
              <ArrowRight aria-hidden className="size-4" />
            </Link>
          </Button>
          <Button asChild variant="secondary" size="xl" className="w-full lg:w-auto">
            <a href={BOT_URL} target="_blank" rel="noopener noreferrer">
              <Send aria-hidden className="size-4" />
              {t("ctaBot")}
              <ArrowUpRight aria-hidden className="size-3.5 text-ink-2" />
              <span className="sr-only"> ({ts("newTab")})</span>
            </a>
          </Button>
        </div>

        {/* The quiet path for a judge: the source, the claims check (docs/verify.md) and, once it is set, the video. */}
        <nav aria-label={t("linksAria")} className="relative mt-6">
          <ul role="list" className="flex flex-wrap items-center justify-center gap-x-5 gap-y-1 text-small">
            {[
              { href: REPO_URL, label: t("source") },
              { href: PROOF.ironwood.verify, label: t("claims") },
              ...(DEMO_VIDEO_URL ? [{ href: DEMO_VIDEO_URL, label: t("video") }] : []),
            ].map((l) => (
              <li key={l.href}>
                <a
                  href={l.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-11 items-center gap-1 rounded-chip text-ink-2 underline decoration-stroke-strong underline-offset-4 transition-colors duration-150 hover:text-ink hover:decoration-ink lg:min-h-0"
                >
                  {l.label}
                  <ArrowUpRight aria-hidden className="size-3.5 shrink-0" />
                  <span className="sr-only"> ({ts("newTab")})</span>
                </a>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </section>
  );
}

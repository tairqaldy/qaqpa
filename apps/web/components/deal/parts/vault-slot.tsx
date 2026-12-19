"use client";

// The vault stage of the Kepil deal page (flow spec §4.3, §4.6, §4.10, D4; job D8). Props in, UI out.
//
//   slot    full column width, 16:9, at most 220 px tall (200 below 480 px). Its overflow is clipped. While
//           nothing moves, a window shows only its lower 62% (the vault and the coin; WINDOW_REST below).
//   stage   a box with the stills' own aspect (16:10 from 480 px, 3:4 below), centred and larger than the slot, so
//           the empty sky and floor of the export fall outside and the coin reads bigger. The whole hop of the
//           coin (apex included) stays inside the slot. The live canvas uses the same box, so its camera frames
//           the scene exactly as the still does and the swap does not jump.
//
// What it shows:
//   - by default a still, stageStill("vault", state, orient, light): the portrait set below 480 px (a <picture>
//     source, so no script decides it), the light set on the light theme. Offered, cancelled and expired draw it
//     faded (`ghost`: nothing was ever held).
//   - when the vault changes while this device watches (`play`, from deriveDeal's vault.live: a poll or a stored
//     `last`), one CoinStage canvas plays the move into the new state (buyer → held, held → released or refunded).
//     While three.js loads it shows the still the move starts from. Once the move is over (and the end pose's still
//     has loaded) the canvas fades out over the matching still in 180 ms and is disposed: no render loop runs while
//     nothing changes (only the waiting coin loops, §1.3). A later change mounts a new canvas, whose intro starts
//     from the previous pose. The window stays open (tall) for the rest of the visit, so nothing below moves twice.
//     A canvas still up when the tab has been hidden for 60 s is disposed too.
//   - reduced motion: no canvas; the still of the new state crossfades in over 150 ms, once its image has loaded
//     (the old still stays under it until then). The stills a change can lead to are preloaded on mount.
// `onPlayed` fires when the move (or the crossfade) is over: the screen turns the released or refunded amount gold
// then. A polite live region says "Kepil holds the money." 900 ms into a move into the vault (150 ms reduced).

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotionConfig } from "motion/react";
import { CoinStage, stageStill, type StageHandle } from "@/components/coin/coin-stage";
import { useLightPage } from "@/components/coin/use-coin-env";
import type { DealVault, VaultState } from "@/lib/flow/deal-view";
import { defineDict, useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";

const copy = defineDict({
  en: { held: "Kepil holds the money." },
  ru: { held: "Деньги у Kepil." },
  kk: { held: "Ақша Kepil-де." },
});

/** §4.6: the announcement lands as the coin settles in the vault. */
const SAY_MS = 900;
/** Reduced motion: the still crossfades (150 ms) and that is the whole moment. */
const REDUCED_MS = 150;
/** §1.3 state change, for a still that changes without a moment. */
const STATE_MS = 180;
/** CoinStage holds the move's first pose this long after its first frame (its INTRO_DELAY_MS). */
const INTRO_DELAY_MS = 170;
/** How often to ask the stage whether it has drawn its first frame. */
const READY_POLL_MS = 100;
/** No first frame by then (WebGL missing, two canvases already, a slow device): the moment ends anyway. */
const READY_TIMEOUT_MS = 6000;
/** §4.6: dispose the canvas once the tab has been hidden this long. */
const HIDDEN_DISPOSE_MS = 60_000;
/** Below this the portrait stills and the portrait box (§4.3 mobile). Keep in step with the classes below. */
const PORTRAIT_MEDIA = "(max-width: 479.98px)";
/** After the move ends, the canvas holds its end pose this long before it fades out over the still. */
const SETTLE_MS = 300;
/** The states a vault can change into next: their stills are fetched on mount, so a swap never waits on the network. */
const NEXT: Record<VaultState, readonly VaultState[]> = { buyer: ["held"], held: ["released", "refunded"], released: [], refunded: [] };

/** Still URLs already fetched (or failed) on this page, and the fetches in flight. */
const stillLoads = new Map<string, Promise<void>>();

/** Fetch a vault still in the orientation the <picture> will pick; resolves once it is in the cache (or failed). */
function preloadStill(state: VaultState, light: boolean): Promise<void> {
  if (typeof window === "undefined") return Promise.resolve();
  const orient = window.matchMedia(PORTRAIT_MEDIA).matches ? "port" : "land";
  const url = stageStill("vault", state, orient, light);
  let done = stillLoads.get(url);
  if (!done) {
    done = new Promise<void>((resolve) => {
      const img = new Image();
      img.decoding = "async";
      img.onload = img.onerror = () => resolve();
      img.src = url;
    });
    stillLoads.set(url, done);
  }
  return done;
}

/**
 * The stage box, in the slot's coordinates. Landscape (16:10, view 6.4 × 3.3 world units): the export puts the
 * hop's apex at 9% of its height and the vault's foot at 84%, so a box 125% of the slot's height, raised by 8.1%,
 * keeps both inside with about 3% to spare. Portrait (3:4, view 4.4 × 3.6): apex 24.5%, foot 76%, hence 178.6%
 * and −39.7%. The box is centred; the stills fill it exactly (same aspect).
 */
const STAGE_BOX =
  "absolute left-1/2 -translate-x-1/2 max-[479.98px]:top-[-39.7%] max-[479.98px]:h-[178.6%] max-[479.98px]:aspect-[3/4] min-[480px]:top-[-8.125%] min-[480px]:h-[125%] min-[480px]:aspect-[16/10]";

/**
 * The window onto that frame. The frame is the full stage (16:9, at most 220 px, 200 below 480 px); the window shows
 * all of it only while the canvas is up (the coin's hop needs the sky above the vault, §4.6) and otherwise only its
 * lower 62%, where the vault and the coin rest (their tops sit at about 44% of the frame), so a still state doesn't
 * push the card down by 76 px of empty sky. The frame stays bottom-anchored and never resizes, so the camera never
 * re-fits: when a change plays, the window opens upwards (320 ms) as the coin leaves. Container units (cqw) give the
 * frame's height in CSS, so the height can transition.
 */
const WINDOW_TALL = "h-[min(200px,56.25cqw)] min-[480px]:h-[min(220px,56.25cqw)]";
const WINDOW_REST = "h-[calc(min(200px,56.25cqw)*0.62)] min-[480px]:h-[calc(min(220px,56.25cqw)*0.62)]";

export interface VaultSlotProps {
  /** deriveDeal(...).vault: the state, whether it is a ghost, and the state a live change plays from. */
  vault: DealVault;
  /** A change of the vault is playing now (the screen's moment, started by vault.live). */
  play: boolean;
  /** The move, or the reduced-motion crossfade, is over. Called once per change; the caller may ignore repeats. */
  onPlayed?: () => void;
  className?: string;
}

export function VaultSlot({ vault, play, onPlayed, className }: VaultSlotProps) {
  const t = useT(copy);
  const reduced = useReducedMotionConfig() === true;
  const light = useLightPage();

  // ---- the canvas: mounted when a change starts playing, disposed once the move is over (or after 60 s hidden).
  const [canvas, setCanvas] = useState(play && !reduced);
  // The window opened for a move on this visit: it stays open, so the column doesn't move again when the canvas goes.
  const [opened, setOpened] = useState(play && !reduced);
  const [seenPlay, setSeenPlay] = useState(play);
  if (seenPlay !== play) {
    setSeenPlay(play);
    if (play && !reduced) {
      setCanvas(true);
      setOpened(true);
    }
  }
  const live = canvas && !reduced;

  // ---- the stills this vault can show next, fetched once (the current one is on the page already).
  useEffect(() => {
    for (const s of NEXT[vault.state]) void preloadStill(s, light);
  }, [vault.state, light]);

  // ---- the move is over (the screen stopped `play`): hold the end pose, wait for its still, then drop the canvas.
  useEffect(() => {
    if (play || !live) return;
    let cancelled = false;
    const id = setTimeout(() => {
      void preloadStill(vault.state, light).then(() => {
        if (!cancelled) setCanvas(false);
      });
    }, SETTLE_MS);
    return () => {
      cancelled = true;
      clearTimeout(id);
    };
  }, [play, live, vault.state, light]);

  useEffect(() => {
    if (!live) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onVisibility = () => {
      if (document.hidden) timer ??= setTimeout(() => setCanvas(false), HIDDEN_DISPOSE_MS);
      else {
        clearTimeout(timer);
        timer = undefined;
      }
    };
    onVisibility();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [live]);

  // ---- the stage's first frame: the move starts INTRO_DELAY_MS after it (stats().frames counts drawn frames).
  const handleRef = useRef<StageHandle | null>(null);
  const [ready, setReady] = useState(false);
  const onHandle = useCallback((h: StageHandle | null) => {
    handleRef.current = h;
    setReady(false);
    if (!h) return;
    const started = Date.now();
    const check = () => {
      if (handleRef.current !== h || Date.now() - started > READY_TIMEOUT_MS) return;
      let frames = 0;
      try {
        frames = h.stats().frames;
      } catch {
        return; // disposed meanwhile
      }
      if (frames > 0) setReady(true);
      else setTimeout(check, READY_POLL_MS);
    };
    setTimeout(check, READY_POLL_MS);
  }, []);
  if (!live && ready) setReady(false);

  // ---- the end of the moment
  const playedRef = useRef(onPlayed);
  useLayoutEffect(() => {
    playedRef.current = onPlayed;
  });
  useEffect(() => {
    if (!play) return;
    let ms: number;
    if (reduced) ms = REDUCED_MS;
    else if (!live) ms = 0; // the canvas went away (hidden for a minute): the still already shows the end
    else if (!ready) ms = READY_TIMEOUT_MS;
    else ms = INTRO_DELAY_MS + Math.round((handleRef.current?.duration ?? 2) * 1000);
    let id: ReturnType<typeof setTimeout> | undefined;
    let cancelled = false;
    if (reduced) {
      // The crossfade starts once the new still has loaded: the amount turns gold when the vault shows it, not before.
      void preloadStill(vault.state, light).then(() => {
        if (!cancelled) id = setTimeout(() => playedRef.current?.(), ms);
      });
    } else id = setTimeout(() => playedRef.current?.(), ms);
    return () => {
      cancelled = true;
      clearTimeout(id);
    };
  }, [play, reduced, live, ready, vault.state, light]);

  // ---- "Kepil holds the money." as the coin settles in the vault: 900 ms into the move (counted from the
  // canvas's first frame, so a slow first draw doesn't announce a coin still in the air), 150 ms reduced.
  const heldText = t("held");
  const [said, setSaid] = useState("");
  if (said && vault.state !== "held") setSaid("");
  useEffect(() => {
    if (!play || vault.state !== "held") return;
    const ms = reduced ? REDUCED_MS : !live || ready ? SAY_MS + (live ? INTRO_DELAY_MS : 0) : READY_TIMEOUT_MS;
    const id = setTimeout(() => setSaid(heldText), ms);
    return () => clearTimeout(id);
  }, [play, vault.state, reduced, live, ready, heldText]);

  // ---- the still. Reduced motion with a change to play on mount (a reload after the wallet hand-off): show the
  // state it comes from for one frame, then crossfade to the new one.
  const [holdFrom, setHoldFrom] = useState(() => play && reduced && vault.from !== null && vault.from !== vault.state);
  useEffect(() => {
    if (!holdFrom) return;
    let id = requestAnimationFrame(() => {
      id = requestAnimationFrame(() => setHoldFrom(false));
    });
    return () => cancelAnimationFrame(id);
  }, [holdFrom]);
  const stillState: VaultState = holdFrom && vault.from ? vault.from : vault.state;

  return (
    <div
      data-slot="vault"
      data-vault={vault.state}
      data-live={live || undefined}
      data-ready={ready || undefined}
      data-ghost={vault.ghost || undefined}
      className={cn("relative min-w-0", className)}
    >
      <div aria-hidden className="@container w-full">
        <div
          data-slot="vault-window"
          data-tall={live || opened || undefined}
          className={cn(
            "relative w-full overflow-hidden transition-[height] duration-(--dur-enter) ease-q",
            live || opened ? WINDOW_TALL : WINDOW_REST,
          )}
        >
          {/* mx-auto: the frame's width comes from its aspect and max height, so it is centred, not left-aligned. */}
          <div className="absolute inset-x-0 bottom-0 mx-auto aspect-video max-h-[200px] min-[480px]:max-h-[220px]">
            <div data-slot="vault-stage" className={STAGE_BOX}>
              {!live && <Stills state={stillState} light={light} ghost={vault.ghost} reduced={reduced} />}
              <AnimatePresence initial={false}>
                {live && (
                  <motion.div
                    key="canvas"
                    data-slot="vault-canvas"
                    className="absolute inset-0"
                    exit={{ opacity: 0, transition: { duration: STATE_MS / 1000, ease: "linear" } }}
                  >
                    <CoinStage scene="vault" state={vault.state} intro reducedMotion={false} onHandle={onHandle} className="absolute inset-0" />
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </div>
      </div>
      <p role="status" aria-live="polite" aria-atomic="true" className="sr-only">
        {said}
      </p>
    </div>
  );
}

/**
 * The exported still of a vault state. A new state fades in over the old one (150 ms reduced, 180 otherwise) once
 * its image has loaded; the old one stays opaque underneath until the new one is fully in, so the vault never shows
 * through itself halfway and never goes blank while an image loads. The first still shows at once (it is in the
 * server's HTML). A <picture> picks the portrait export below 480 px.
 */
function Stills({ state, light, ghost, reduced }: { state: VaultState; light: boolean; ghost: boolean; reduced: boolean }) {
  const duration = reduced ? REDUCED_MS / 1000 : STATE_MS / 1000;
  const key = `${state}${light ? "-light" : ""}`;
  const [layers, setLayers] = useState<readonly Layer[]>(() => [{ key, state, light, first: true }]);
  if (layers[layers.length - 1].key !== key) setLayers([...layers.filter((l) => l.key !== key), { key, state, light, first: false }]);
  // A layer is fully in: the ones under it can go.
  const onShown = useCallback((k: string) => {
    setLayers((ls) => {
      const i = ls.findIndex((l) => l.key === k);
      return i > 0 ? ls.slice(i) : ls;
    });
  }, []);
  return (
    <>
      {layers.map((l) => (
        <Still key={l.key} layer={l} ghost={ghost} duration={duration} onShown={onShown} />
      ))}
    </>
  );
}

interface Layer {
  key: string;
  state: VaultState;
  light: boolean;
  /** The still the slot mounted with: shown at once, without waiting for its load event (it may have fired already). */
  first: boolean;
}

function Still({ layer, ghost, duration, onShown }: { layer: Layer; ghost: boolean; duration: number; onShown: (key: string) => void }) {
  const [loaded, setLoaded] = useState(layer.first);
  return (
    <motion.picture
      data-still={layer.state}
      data-loaded={loaded || undefined}
      className="absolute inset-0"
      initial={layer.first ? false : { opacity: 0 }}
      animate={{ opacity: loaded ? (ghost ? 0.45 : 1) : 0 }}
      transition={{ duration, ease: "linear" }}
      onAnimationComplete={() => {
        if (loaded) onShown(layer.key);
      }}
    >
      <source media={PORTRAIT_MEDIA} srcSet={stageStill("vault", layer.state, "port", layer.light)} />
      {/* eslint-disable-next-line @next/next/no-img-element -- a fixed export of the scene (D4: no canvas unless it moves) */}
      <img
        src={stageStill("vault", layer.state, "land", layer.light)}
        alt=""
        draggable={false}
        decoding="async"
        onLoad={() => setLoaded(true)}
        onError={() => setLoaded(true)}
        className="pointer-events-none absolute inset-0 h-full w-full object-contain select-none"
      />
    </motion.picture>
  );
}

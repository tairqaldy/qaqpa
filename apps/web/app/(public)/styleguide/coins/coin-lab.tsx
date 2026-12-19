"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Coin } from "@/components/coin/coin";
import { CoinSpinner, type CoinSpinnerState } from "@/components/coin/coin-spinner";
import { CoinStage } from "@/components/coin/coin-stage";
import type { CoinHandle, CoinMark, CoinState } from "@/lib/coin/coin";
import { SCENE_META } from "@/lib/coin/scene-meta";
import type { SceneInfo, StageAnchors, StageHandle, StageScene, StageStats } from "@/lib/coin/stage";
import { cn } from "@/lib/utils";

const COIN_STATES: CoinSpinnerState[] = ["waiting", "seen", "confirmed"];

type Params = {
  scene?: StageScene;
  state?: string;
  still: boolean;
  bare: boolean;
  rm: boolean;
  value?: number;
  progress?: number;
  /** bare=1&coin=zec&size=280[&state=waiting][&silver=1]: only the live coin, for exporting its still (window.__coin). */
  coin?: CoinMark;
  size?: number;
  silver: boolean;
  mark?: CoinMark;
  /** profile=0: no GPU timer queries (they can stall a frame on some drivers). */
  profile: boolean;
};
function readParams(search: string): Params {
  const q = new URLSearchParams(search);
  const num = (k: string) => (q.has(k) ? Number(q.get(k)) : undefined);
  return {
    scene: (q.get("scene") as StageScene) || undefined,
    state: q.get("state") || undefined,
    still: q.get("still") === "1",
    bare: q.get("bare") === "1",
    rm: q.get("rm") === "1",
    value: num("value"),
    progress: num("progress"),
    coin: (q.get("coin") as CoinMark) || undefined,
    size: num("size"),
    silver: q.get("silver") === "1",
    mark: (q.get("mark") as CoinMark) || undefined,
    profile: q.get("profile") !== "0",
  };
}

function Pill({ on, children, onClick, title }: { on?: boolean; children: React.ReactNode; onClick: () => void; title?: string }) {
  return (
    <button
      type="button"
      title={title}
      onClick={onClick}
      aria-pressed={on}
      className={cn(
        "h-9 rounded-full border px-3.5 text-small transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink",
        on ? "border-stroke-strong bg-glass-strong text-ink" : "border-stroke text-ink-2 hover:text-ink",
      )}
    >
      {children}
    </button>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-2">
      <span className="text-label">{label}</span>
      {children}
    </div>
  );
}

/** Every coin move and scene with controls, for review and for Amina. */
const noSubscribe = () => () => {};
const INFOS: SceneInfo[] = (Object.keys(SCENE_META) as StageScene[]).map((name) => ({ name, ...SCENE_META[name] }));

export function CoinLab() {
  // The query string, read on the client only (the page prerenders without it).
  const search = useSyncExternalStore(noSubscribe, () => window.location.search, () => null);
  const params = useMemo(() => (search == null ? null : readParams(search)), [search]);
  const infos = INFOS;
  if (!params) return null;
  if (params.bare && params.coin) return <BareCoin p={params} />;
  if (params.bare && params.scene) return <Bare p={params} />;
  return <Lab p={params} infos={infos} />;
}

/** Only the canvas, for exporting stills: window.__coinStage is the handle once ready. */
function Bare({ p }: { p: Params }) {
  return (
    <div className="fixed inset-0 bg-transparent" style={{ background: "transparent" }}>
      <CoinStage
        scene={p.scene!}
        state={p.state}
        still={p.still}
        value={p.value}
        progress={p.progress}
        mark={p.mark}
        reducedMotion={p.rm || undefined}
        stillSrc={null}
        profile={p.profile}
        className="h-full w-full"
        onHandle={(h) => {
          const w = window as unknown as { __coinStage?: StageHandle | null };
          w.__coinStage = h;
        }}
      />
    </div>
  );
}

/**
 * Only the live coin, for exporting its still (made with createCoin, not <Coin>: under reduced motion <Coin>
 * shows the still itself and loads no WebGL). silver=1: the ZEC coin as pending money.
 */
function BareCoin({ p }: { p: Params }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const size = p.size ?? 280;
  useEffect(() => {
    let coin: CoinHandle | null = null;
    let cancelled = false;
    const w = window as unknown as { __coin?: CoinHandle | null };
    import("@/lib/coin/coin").then(({ createCoin }) => {
      if (cancelled || !ref.current) return;
      coin = createCoin(ref.current, { mark: p.coin, size, state: (p.state as CoinState) || "waiting", pendingSilver: p.silver });
      w.__coin = coin;
    });
    return () => {
      cancelled = true;
      coin?.dispose();
      w.__coin = null;
    };
  }, [p.coin, p.state, p.silver, size]);
  return (
    <div className="fixed inset-0 grid place-items-center" style={{ background: "transparent" }}>
      <canvas ref={ref} style={{ width: size, height: size }} />
    </div>
  );
}

function Lab({ p, infos }: { p: Params; infos: SceneInfo[] }) {
  const [coinState, setCoinState] = useState<CoinSpinnerState>("waiting");
  const [name, setName] = useState<StageScene>(p.scene ?? "vault");
  const info = infos.find((i) => i.name === name) ?? null;

  // For tests: how many WebGL canvases the page holds (coin.js counts them; at most MAX_CONTEXTS).
  useEffect(() => {
    import("@/lib/coin/coin").then(({ liveContextCount }) => {
      (window as unknown as { __coinContexts?: () => number }).__coinContexts = liveContextCount;
    });
  }, []);

  const select = (n: StageScene) => {
    setName(n);
    const u = new URL(window.location.href);
    u.searchParams.set("scene", n);
    u.searchParams.delete("state");
    window.history.replaceState(null, "", u);
  };

  return (
    <main className="mx-auto grid max-w-[1120px] gap-12 px-6 py-14">
      <header className="grid gap-2">
        <h1 className="text-h1">Coin lab</h1>
        <p className="text-small max-w-[64ch]">
          Every coin move and scene from lib/coin/stage.js, with its controls. Each move is a function of time, so the scrub
          slider shows exactly what a still shows at that moment; with reduced motion on, a scene is the exported still of its
          final pose (no WebGL), except edge roll and the pile, which follow a number. At most two live WebGL canvases run on a
          page: this one and the ZEC coin below. Gold appears only for confirmed money.
        </p>
      </header>

      <section className="grid gap-5">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
          {(["move", "scene"] as const).map((kind) => (
            <div key={kind} className="flex flex-wrap items-center gap-2">
              <span className="text-label w-14">{kind === "move" ? "Moves" : "Scenes"}</span>
              {infos
                .filter((i) => i.kind === kind)
                .map((i) => (
                  <Pill key={i.name} on={i.name === name} onClick={() => select(i.name)}>
                    {i.title}
                  </Pill>
                ))}
            </div>
          ))}
        </div>
        {info ? (
          <ScenePanel
            key={info.name}
            info={info}
            initialState={p.scene === info.name ? p.state : undefined}
            initialReduced={p.rm}
            profile={p.profile}
          />
        ) : null}
      </section>

      <section className="grid gap-5">
        <div className="grid gap-1">
          <h2 className="text-h2">ZEC coin</h2>
          <p className="text-small max-w-[64ch]">
            The Zcash brandmark (disc with the Z knocked out, traced from the official SVG) as a 0.6 mm plateau on a polished
            coin. It shows coin amounts and is never the Qaqpa logo. Silver while the payment is waiting or seen, gold once it is
            confirmed (gold means confirmed money).
          </p>
        </div>
        <div className="flex gap-2">
          {COIN_STATES.map((s) => (
            <Pill key={s} on={coinState === s} onClick={() => setCoinState(s)}>
              {s}
            </Pill>
          ))}
        </div>
        <div className="grid gap-6 sm:grid-cols-2">
          <figure className="glass grid place-items-center rounded-[20px] p-8">
            <Coin state={coinState} size={280} pointerTilt={0.6} mark="zec" label="The ZEC coin" />
            <figcaption className="text-small mt-4">Live 3D, 280 px, its own WebGL canvas</figcaption>
          </figure>
          <figure className="glass grid place-items-center gap-6 rounded-[20px] p-8">
            <div className="flex items-end gap-8">
              <CoinSpinner state={coinState} size={24} decorative />
              <CoinSpinner state={coinState} size={48} decorative />
              <CoinSpinner state={coinState} size={96} showLabel />
            </div>
            <figcaption className="text-small">CSS sprite spinner (Qaqpa gate coin), 24 / 48 / 96 px</figcaption>
          </figure>
        </div>
      </section>
    </main>
  );
}

function ScenePanel({
  info,
  initialState,
  initialReduced = false,
  profile = true,
}: {
  info: SceneInfo;
  initialState?: string;
  initialReduced?: boolean;
  /** GPU timer queries (?profile=0 turns them off: they can stall a frame on some drivers). */
  profile?: boolean;
}) {
  const [state, setState] = useState(initialState && info.states.includes(initialState) ? initialState : info.initial);
  const [progress, setProgress] = useState(info.progress?.initial ?? 0);
  const [value, setValue] = useState(info.value?.initial ?? 0);
  const [mark, setMark] = useState<CoinMark>(info.mark);
  const [reduced, setReduced] = useState(initialReduced);
  const [scrub, setScrub] = useState<number | null>(null);
  const [handle, setHandle] = useState<StageHandle | null>(null);
  const [stats, setStats] = useState<StageStats | null>(null);
  const [duration, setDuration] = useState(2);
  const boxRef = useRef<HTMLDivElement>(null);
  const fromRef = useRef<HTMLDivElement>(null);
  const toRef = useRef<HTMLDivElement>(null);
  const [anchors, setAnchors] = useState<StageAnchors | null>(null);

  // Frame-time readout.
  useEffect(() => {
    if (!handle) return;
    const id = setInterval(() => {
      setStats(handle.stats());
      setDuration(handle.duration);
    }, 400);
    return () => clearInterval(id);
  }, [handle]);

  useEffect(() => {
    handle?.setScrub(scrub);
  }, [handle, scrub]);

  // slide: measure the two demo anchors relative to the canvas box.
  const measure = useCallback(() => {
    if (info.name !== "slide" || !boxRef.current || !fromRef.current || !toRef.current) return;
    const b = boxRef.current.getBoundingClientRect();
    const a = (el: HTMLElement, k: number) => {
      const r = el.getBoundingClientRect();
      return { x: r.left - b.left + r.width / 2, y: r.top - b.top + r.height / 2, d: Math.min(r.width, r.height) * k };
    };
    setAnchors({ from: a(fromRef.current, 0.62), to: a(toRef.current, 0.5) });
  }, [info.name]);
  useLayoutEffect(() => {
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [measure]);

  const go = (s: string) => {
    setScrub(null);
    if (s === state) handle?.replay();
    setState(s);
  };

  const s = stats;
  return (
    <div className="grid gap-5">
      <div
        ref={boxRef}
        className="glass relative aspect-[16/10] w-full overflow-hidden rounded-[28px] max-sm:aspect-[390/520]"
      >
        {info.name === "slide" ? (
          <>
            <div ref={fromRef} className="absolute left-[8%] top-[30%] grid h-[40%] w-[26%] place-items-center rounded-[20px] border border-stroke">
              <span className="text-label absolute bottom-3 left-4">Wallet</span>
            </div>
            <div ref={toRef} className="absolute right-[8%] top-[18%] grid h-[64%] w-[36%] place-items-center rounded-[20px] border border-stroke">
              <span className="text-label absolute bottom-3 left-4">Pay panel</span>
            </div>
          </>
        ) : null}
        <CoinStage
          scene={info.name}
          state={state}
          progress={progress}
          value={value}
          mark={mark}
          anchors={info.name === "slide" ? anchors : undefined}
          reducedMotion={reduced}
          profile={profile}
          className="absolute inset-0 text-ink"
          onHandle={setHandle}
          onClick={info.name === "flip" ? () => go(state === "heads" ? "tails" : "heads") : undefined}
          label={`${info.title}, ${state}`}
        />
        <div className="text-mono pointer-events-none absolute right-4 top-3 text-right text-[11px] leading-4 text-ink-3">
          {s ? (
            <>
              <div>
                cpu {s.avgMs.toFixed(2)} ms · gpu {s.gpuMs == null ? "n/a" : `${s.gpuMs.toFixed(2)} ms (max ${s.gpuMaxMs?.toFixed(1)})`}
              </div>
              <div>
                frame gap {s.frameGapMs.toFixed(1)} ms · {s.dropped} dropped of {s.gapCount}
              </div>
              <div>
                {s.drawCalls} draws · {(s.triangles / 1000).toFixed(0)}k tris
              </div>
            </>
          ) : (
            <div>{reduced && !info.live ? "still image (reduced motion)" : "loading"}</div>
          )}
        </div>
      </div>

      <p className="text-small max-w-[64ch]">
        <span className="text-label mr-2 rounded-full border border-stroke px-2 py-0.5">
          {info.ship === "yes" ? "In the product" : info.ship === "optional" ? "Optional" : "Lab only"}
        </span>
        {info.use}
      </p>

      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="State">
          <div className="flex flex-wrap gap-2">
            {info.states.map((x) => (
              <Pill key={x} on={x === state} onClick={() => go(x)} title={x === state ? "Replay" : undefined}>
                {x}
              </Pill>
            ))}
            <Pill onClick={() => { setScrub(null); handle?.replay(); }}>Replay</Pill>
          </div>
        </Field>

        <Field label="Options">
          <div className="flex flex-wrap gap-2">
            <Pill on={reduced} onClick={() => setReduced((r) => !r)}>
              Reduced motion
            </Pill>
            {info.marks.length > 1
              ? info.marks.map((m) => (
                  <Pill key={m} on={m === mark} onClick={() => setMark(m)}>
                    {m === "zec" ? "Gold ZEC" : "Chrome"}
                  </Pill>
                ))
              : null}
          </div>
        </Field>

        <Field label={`Time in the move: ${scrub == null ? "live" : `${scrub.toFixed(2)} s`} of ${duration.toFixed(1)} s`}>
          <div className="flex items-center gap-3">
            <input
              type="range"
              min={0}
              max={duration}
              step={0.01}
              value={scrub ?? duration}
              onChange={(e) => setScrub(Number(e.target.value))}
              className="w-full accent-[currentColor]"
              aria-label="Scrub the move"
            />
            <Pill on={scrub == null} onClick={() => setScrub(null)}>
              Live
            </Pill>
          </div>
        </Field>

        {info.progress ? (
          <Field label={`${info.progress.label ?? "Progress"}: ${progress.toFixed(2)}`}>
            <input
              type="range"
              min={0}
              max={1}
              step={0.001}
              value={progress}
              onChange={(e) => setProgress(Number(e.target.value))}
              className="w-full accent-[currentColor]"
              aria-label={info.progress.label ?? "Progress"}
            />
          </Field>
        ) : null}

        {info.value ? (
          <Field label={`${info.value.label ?? "Value"}: ${value}`}>
            <input
              type="range"
              min={info.value.min ?? 0}
              max={info.value.max ?? 10}
              step={info.value.step ?? 1}
              value={value}
              onChange={(e) => setValue(Number(e.target.value))}
              className="w-full accent-[currentColor]"
              aria-label={info.value.label ?? "Value"}
            />
          </Field>
        ) : null}
      </div>
    </div>
  );
}

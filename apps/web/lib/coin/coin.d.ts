// Types for coin.js (the three.js coin, copied from brand/motion/web/coin.js).
import type * as THREE from "three";

export type CoinState = "waiting" | "seen" | "confirmed";
export type CoinMark = "gate" | "q" | "zec";

export interface CoinOptions {
  mark?: CoinMark;
  state?: CoinState;
  /** CSS px of a square canvas. Leave out to fill the canvas's CSS box. */
  size?: number;
  /** Coin diameter in CSS px (default 80% of the smaller side). */
  diameter?: number;
  /** Render through the one shared WebGL context (default: size <= 64). */
  shared?: boolean;
  /** Seconds per turn while waiting. */
  turnPeriod?: number;
  /** Gentle up-down float (hero). */
  float?: boolean;
  /** 0..1, tilt toward setPointer(). */
  pointerTilt?: number;
  /** Mark "zec": silver while waiting or seen, gold over 0.35 s on "confirmed" (gold means confirmed money). Default false. */
  pendingSilver?: boolean;
  envUrl?: string;
  reducedMotion?: boolean;
  yaw?: number;
  /** Ignore the MAX_CONTEXTS limit (tests only). */
  force?: boolean;
  /** The studio is loaded and the shaders are compiled: fade the canvas in. */
  onReady?: (coin: unknown) => void;
  /** The WebGL context was lost: show the still again (make a new coin on a new canvas to retry). */
  onLost?: () => void;
}

export interface CoinHandle {
  setState(state: CoinState): void;
  setMark(mark: CoinMark): void;
  /** Pointer in -1..1 (x right, y down). */
  setPointer(x: number, y: number): void;
  /** Scroll-driven control: faceOn and open in 0..1; null to release. */
  setDrive(drive: { faceOn?: number; open?: number } | null): void;
  /** Coin centre offset from the canvas centre and its diameter, CSS px; null to reset. */
  setLayout(layout: { x?: number; y?: number; d: number } | null): void;
  /** Change options after creation (size keeps the shared or own-canvas choice made at creation). */
  setOptions(options: Pick<CoinOptions, "pointerTilt" | "float" | "turnPeriod" | "diameter" | "size" | "pendingSilver">): void;
  /** Jump to where the current state settles, with no motion. */
  snap(): void;
  /** Render now and return a data URL of the frame (transparent background). */
  snapshot(type?: string, quality?: number): string;
  dispose(): void;
  readonly state: CoinState;
  readonly mark: CoinMark;
}

export const TIMING: {
  turnHero: number;
  turnLoader: number;
  turnSmall: number;
  seenSpeed: number;
  pulse: number;
  faceOn: number;
  gateOpenDeg: number;
  springOmega: number;
  springZeta: number;
  lightPeak: number;
  lightSettle: number;
  close: number;
  ui: number;
};

/** Throws when WebGL is missing or MAX_CONTEXTS canvases already run: keep the still. */
export function createCoin(canvas: HTMLCanvasElement, options?: CoinOptions): CoinHandle;
/** True when this browser can make a WebGL context (checked once). */
export function hasWebGL(): boolean;
/** Live WebGL canvases per page (coins with their own canvas, the shared small-coin renderer, stages). */
export const MAX_CONTEXTS: number;
/** Claim one of MAX_CONTEXTS; returns release(). Throws when none is left (unless force). */
export function claimContext(force?: boolean): () => void;
export function liveContextCount(): number;
/** Tone mapping per mark: PBR Neutral for gold, ACES for chrome. */
export function toneFor(mark?: CoinMark): THREE.ToneMapping;
export function gateSpring(t: number, omega?: number, zeta?: number): number;

export const COIN: { MM: number; R: number; HALF_T: number; EDGE_R: number; RELIEF: number; EXTENT: number };
export const MARKS: CoinMark[];
export const GOLD: { body: [number, number, number]; relief: [number, number, number]; gain: number; bodyRough: number; reliefRough: number };
/** The ZEC coin while its money is pending (goldBlend at w = 0). */
export const SILVER: { body: [number, number, number]; relief: [number, number, number]; gain: number; bodyRough: number; reliefRough: number };
/** Calls cb when the device pixel ratio changes (another screen, page zoom); returns stop(). */
export function watchDPR(cb: () => void): () => void;
export const ENV_ROTATION: { yaw: number; pitch: number };

export interface CoinGeometries {
  gate(): { body: THREE.BufferGeometry; walls: THREE.BufferGeometry; leaf: THREE.BufferGeometry; core: THREE.BufferGeometry };
  q(): { body: THREE.BufferGeometry; walls: THREE.BufferGeometry; relief: THREE.BufferGeometry; floor: THREE.BufferGeometry };
  /** lod 1: a lighter build for coins that are small on screen. */
  zec(lod?: 0 | 1): { body: THREE.BufferGeometry; relief: THREE.BufferGeometry; reliefBack: THREE.BufferGeometry; merged: THREE.BufferGeometry; z: [number, number][] };
  /** Plain disc; nSeg (default 128) sets the segments around the rim. */
  blank(nSeg?: number): THREE.BufferGeometry;
}
export const geometries: CoinGeometries;

export interface CoinMaterials {
  mirror: THREE.MeshPhysicalMaterial;
  satin: THREE.MeshPhysicalMaterial;
  gold: THREE.MeshPhysicalMaterial;
  goldSatin: THREE.MeshPhysicalMaterial;
  gateBody: THREE.MeshPhysicalMaterial;
  qBody: THREE.MeshPhysicalMaterial;
}
export function materials(): CoinMaterials;

export interface CoinRig {
  mark: CoinMark;
  root: THREE.Group;
  pivots: THREE.Group[] | null;
  coreMat: THREE.ShaderMaterial | null;
  floodMat: THREE.ShaderMaterial | null;
  floodGroup: THREE.Group | null;
  light: THREE.PointLight | null;
  dispose(): void;
}
export function buildCoinRig(mark?: CoinMark, options?: { glow?: boolean; reflect?: { strength?: number; depth?: number } | null }): CoinRig;
/** A body + plateau material pair that blends silver (0) to gold (1); owned by the caller. reflect: for a floor reflection. */
export function goldBlend(options?: { reflect?: { strength?: number; depth?: number } | null }): {
  body: THREE.MeshPhysicalMaterial;
  relief: THREE.MeshPhysicalMaterial;
  set(w: number): void;
  readonly w: number;
  /** Put the pair on a ZEC rig in place of the shared gold. */
  wear(rig: CoinRig): void;
  dispose(): void;
};
export function applyRig(
  rig: CoinRig,
  pose?: { open?: number; faceSign?: number; seen?: number; flood?: number; openDeg?: number; tint?: THREE.Color | null },
): void;
export function makeRenderer(canvas: HTMLCanvasElement, options?: { toneMapping?: "aces" | "agx" | "neutral"; exposure?: number; mark?: CoinMark }): THREE.WebGLRenderer;
export function loadEnvironment(renderer: THREE.WebGLRenderer, url?: string): Promise<THREE.Texture>;

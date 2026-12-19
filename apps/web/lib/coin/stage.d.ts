// Types for stage.js (coin moves and multi-coin scenes) and motion.js.
import type * as THREE from "three";
import type { CoinMark } from "./coin";

export type StageScene = "flip" | "edge-spin" | "edge-roll" | "slide" | "pop" | "rain-stack" | "vault" | "shield";

/** A DOM anchor in CSS px from the canvas's top-left: centre x, y and coin diameter d. */
export interface StageAnchor {
  x: number;
  y: number;
  d: number;
}
export interface StageAnchors {
  from?: StageAnchor;
  to?: StageAnchor;
}

export interface StageOptions {
  scene: StageScene;
  /** A state of the scene (see sceneInfo(scene).states); the move into it plays on mount unless intro is false. */
  state?: string;
  /** 0..1 for progress-driven scenes (edge-roll). */
  progress?: number;
  /** A number for value-driven scenes (rain-stack: coins in the pile; edge-roll: ticks). */
  value?: number;
  mark?: CoinMark;
  intro?: boolean;
  /** ms to hold the first pose after the first frame, so a canvas fade-in does not hide the start of the move. */
  introDelay?: number;
  /** Render the settled pose once, no motion. */
  still?: boolean;
  anchors?: StageAnchors | null;
  /** Override prefers-reduced-motion. */
  reducedMotion?: boolean;
  envUrl?: string;
  /** Measure GPU time and frame gaps (the lab). */
  profile?: boolean;
  /** Ignore the MAX_LIVE limit (tests only). */
  force?: boolean;
  /** The studio is loaded, every shader compiled and the first frame drawn. */
  onReady?: () => void;
  /** The WebGL context was lost: show the still again (build a new stage on a new canvas to retry). */
  onLost?: () => void;
  onFrame?: (ms: number) => void;
}

export interface StageStats {
  /** Average CPU ms per frame (pose + render submit) over the last 90 frames. */
  avgMs: number;
  maxMs: number;
  frames: number;
  /** GPU ms per frame (EXT_disjoint_timer_query_webgl2; null where the browser does not offer it). */
  gpuMs: number | null;
  gpuMaxMs: number | null;
  /** Median gap between animation frames while moving, and how many gaps were over 1.6x that (dropped frames). */
  frameGapMs: number;
  dropped: number;
  gapCount: number;
  drawCalls: number;
  triangles: number;
}

export interface StageHandle {
  setState(state: string): void;
  setProgress(p: number): void;
  setValue(v: number): void;
  setAnchors(a: StageAnchors | null): void;
  /** Freeze at t seconds into the current move; null resumes. */
  setScrub(t: number | null): void;
  setReducedMotion(r: boolean): void;
  setMark(m: CoinMark): void;
  /** Play the move into the current state again. */
  replay(): void;
  stats(): StageStats;
  snapshot(type?: string, quality?: number): string;
  dispose(): void;
  readonly state: string;
  /** Seconds of the current move. */
  readonly duration: number;
}

export interface SceneInfo {
  name: StageScene;
  title: string;
  kind: "move" | "scene";
  use: string;
  states: string[];
  initial: string;
  /** prev[state]: the state the intro into `state` starts from. */
  prev: Record<string, string>;
  marks: CoinMark[];
  mark: CoinMark;
  progress?: { initial: number; label?: string };
  value?: { initial: number; min?: number; max?: number; step?: number; label?: string };
  /** Keeps the live stage under reduced motion (its pose follows progress or value). */
  live?: boolean;
  /** Draws in the page's ink colour: its stills come per theme. */
  ink?: boolean;
  /** Fraction of the canvas height that fades in from the top (a CSS mask). */
  fadeTop?: number;
  /** "yes": use it in the product; "optional"; "lab": kept for review only. */
  ship?: "yes" | "optional" | "lab";
}

/** Throws when WebGL is missing or MAX_LIVE stages already run on the page: show the still instead. */
export function createStage(canvas: HTMLCanvasElement, options: StageOptions): StageHandle;
export function sceneInfo(name: string): SceneInfo | null;
export const SCENE_NAMES: StageScene[];
export const MAX_LIVE: number;
export const COIN: { MM: number; R: number; HALF_T: number; EDGE_R: number; RELIEF: number; EXTENT: number };

// motion.js (re-exported)
export const TAU: number;
export function clamp(x: number, a?: number, b?: number): number;
export function lerp(a: number, b: number, t: number): number;
export function smooth(a: number, b: number, x: number): number;
export function smoother(a: number, b: number, x: number): number;
export function rad(deg: number): number;
export function spring(t: number, omega?: number, zeta?: number, v0?: number): number;
export function springVel(t: number, omega?: number, zeta?: number, v0?: number): number;
export function osc(x0: number, v0: number, omega: number, zeta: number, t: number): number;
export function drop(t: number, h0: number, g: number, e?: number, bounces?: number): { y: number; tc: number; v: number };
export function rand(seed: number): () => number;
export function quat(x?: number, y?: number, z?: number, order?: string, out?: THREE.Quaternion): THREE.Quaternion;

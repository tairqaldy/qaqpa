// Types for stage.js (coin moves and multi-coin scenes) and motion.js.
import type * as THREE from "three";
import type { CoinMark } from "./coin";

export type StageScene =
  | "flip"
  | "edge-spin"
  | "edge-roll"
  | "slide"
  | "pop"
  | "form-gate"
  | "rain-stack"
  | "vault"
  | "split"
  | "orbit"
  | "counter"
  | "shield";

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
  /** 0..1 for progress-driven scenes (edge-roll, form-gate). */
  progress?: number;
  /** A number for value-driven scenes (rain-stack: coins in the pile; counter: the figure; edge-roll: ticks). */
  value?: number;
  mark?: CoinMark;
  intro?: boolean;
  /** Render the settled pose once, no motion. */
  still?: boolean;
  anchors?: StageAnchors | null;
  /** Override prefers-reduced-motion. */
  reducedMotion?: boolean;
  envUrl?: string;
  /** Ignore the MAX_LIVE limit (tests only). */
  force?: boolean;
  onReady?: () => void;
  onFrame?: (ms: number) => void;
  onFocus?: (i: number | null) => void;
}

export interface StageStats {
  /** Average CPU ms per frame (pose + render submit) over the last 90 frames. */
  avgMs: number;
  maxMs: number;
  frames: number;
  drawCalls: number;
  triangles: number;
}

export interface StageHandle {
  setState(state: string): void;
  setProgress(p: number): void;
  setValue(v: number): void;
  setFocus(i: number | null): void;
  setAnchors(a: StageAnchors | null): void;
  /** Freeze at t seconds into the current move; null resumes. */
  setScrub(t: number | null): void;
  setReducedMotion(r: boolean): void;
  setMark(m: CoinMark): void;
  /** Play the move into the current state again. */
  replay(): void;
  /** Index of the coin under a CSS px point (orbit), or null. */
  pick(x: number, y: number): number | null;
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
  marks: CoinMark[];
  mark: CoinMark;
  progress: { initial: number; label?: string } | null;
  value: { initial: number; min?: number; max?: number; step?: number; label?: string } | null;
  hover: boolean;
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

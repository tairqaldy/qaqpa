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
  envUrl?: string;
  reducedMotion?: boolean;
  yaw?: number;
  onReady?: (coin: unknown) => void;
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
  /** Jump to where the current state settles, with no motion. */
  snap(): void;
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

export function createCoin(canvas: HTMLCanvasElement, options?: CoinOptions): CoinHandle;
export function hasWebGL(): boolean;
export function gateSpring(t: number, omega?: number, zeta?: number): number;

export const COIN: { MM: number; R: number; HALF_T: number; EDGE_R: number; RELIEF: number; EXTENT: number };
export const MARKS: CoinMark[];
export const GOLD: { body: [number, number, number]; relief: [number, number, number]; gain: number; bodyRough: number; reliefRough: number };
export const ENV_ROTATION: { yaw: number; pitch: number };

export interface CoinGeometries {
  gate(): { body: THREE.BufferGeometry; walls: THREE.BufferGeometry; leaf: THREE.BufferGeometry; core: THREE.BufferGeometry };
  q(): { body: THREE.BufferGeometry; walls: THREE.BufferGeometry; relief: THREE.BufferGeometry; floor: THREE.BufferGeometry };
  zec(): { body: THREE.BufferGeometry; relief: THREE.BufferGeometry; reliefBack: THREE.BufferGeometry; merged: THREE.BufferGeometry; z: [number, number][] };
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
export function buildCoinRig(mark?: CoinMark, options?: { glow?: boolean }): CoinRig;
export function applyRig(rig: CoinRig, pose?: { open?: number; faceSign?: number; seen?: number; flood?: number }): void;
export function makeRenderer(canvas: HTMLCanvasElement, options?: { toneMapping?: "aces" | "agx" | "neutral"; exposure?: number }): THREE.WebGLRenderer;
export function loadEnvironment(renderer: THREE.WebGLRenderer, url?: string): Promise<THREE.Texture>;

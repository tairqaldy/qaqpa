/*
  motion.js: the physics used by the coin moves (springs, gravity, rotations,
  seeded random numbers). Pure functions of time, so every move is scrubbable.
*/
import * as THREE from 'three';

export const TAU = Math.PI * 2;
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const smoother = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * t * (t * (t * 6 - 15) + 10);
};
export const rad = (d) => (d * Math.PI) / 180;

/**
 * Damped spring from 0 to 1 that may start with a kick: v0 is the initial
 * velocity in units of the full distance per second (0 = starts at rest).
 */
export function spring(t, omega = 9, zeta = 0.7, v0 = 0) {
  if (t <= 0) return 0;
  if (zeta >= 1) {
    const a = Math.exp(-omega * t);
    return 1 - a * (1 + (omega - v0) * t);
  }
  const wd = omega * Math.sqrt(1 - zeta * zeta);
  return 1 - Math.exp(-zeta * omega * t) * (Math.cos(wd * t) + ((zeta * omega - v0) / wd) * Math.sin(wd * t));
}
/**
 * Damped oscillator that settles to 0 from offset x0 with velocity v0
 * (zeta < 1 overshoots, 1 is critical). Used to catch a moving thing on a spring.
 */
export function osc(x0, v0, omega, zeta, t) {
  if (t <= 0) return x0;
  if (zeta >= 1) return Math.exp(-omega * t) * (x0 + (v0 + omega * x0) * t);
  const wd = omega * Math.sqrt(1 - zeta * zeta);
  return Math.exp(-zeta * omega * t) * (x0 * Math.cos(wd * t) + ((v0 + zeta * omega * x0) / wd) * Math.sin(wd * t));
}

/** Velocity of spring() (distance per second). */
export function springVel(t, omega = 9, zeta = 0.7, v0 = 0) {
  const h = 1 / 240;
  if (t <= 0) return v0;
  return (spring(t + h, omega, zeta, v0) - spring(Math.max(0, t - h), omega, zeta, v0)) / (t >= h ? 2 * h : t + h);
}

/**
 * Height above the rest plane of something dropped from h0 under gravity g,
 * bouncing `bounces` times with restitution e. Returns { y, tc } where tc is
 * the time since first contact (negative while still falling).
 */
export function drop(t, h0, g, e = 0.2, bounces = 1) {
  const tf = Math.sqrt((2 * h0) / g);
  if (t < tf) return { y: h0 - 0.5 * g * t * t, tc: t - tf, v: -g * t };
  let tau = t - tf;
  let v = g * tf;
  for (let k = 0; k < bounces; k++) {
    v *= e;
    const dur = (2 * v) / g;
    if (tau < dur) return { y: v * tau - 0.5 * g * tau * tau, tc: t - tf, v: v - g * tau };
    tau -= dur;
  }
  return { y: 0, tc: t - tf, v: 0 };
}

const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _v = new THREE.Vector3();
/** Quaternion from Euler angles (radians, order XYZ unless given). */
export function quat(x = 0, y = 0, z = 0, order = 'XYZ', out = new THREE.Quaternion()) {
  return out.setFromEuler(_e.set(x, y, z, order));
}
export function axisAngle(ax, ay, az, angle, out = new THREE.Quaternion()) {
  _v.set(ax, ay, az).normalize();
  return out.setFromAxisAngle(_v, angle);
}
export const qx = (a, out) => axisAngle(1, 0, 0, a, out);
export const qy = (a, out) => axisAngle(0, 1, 0, a, out);
export const qz = (a, out) => axisAngle(0, 0, 1, a, out);
/** Product of quaternions, left to right (the rightmost applies first). */
export function qmul(...qs) {
  const out = new THREE.Quaternion();
  for (const q of qs) out.multiply(q);
  return out;
}

/** Deterministic pseudo-random numbers in 0..1 from an integer seed. */
export function rand(seed) {
  let s = (seed * 2654435761) >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}


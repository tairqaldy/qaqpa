/*
  scenes.js: the coin moves and multi-coin scenes that stage.js plays.

  A scene is SCENE_META[name] (scene-meta.js: title, states, prev, marks, controls) plus:
    view              { w, h, x, y, elev, fov, margin } in world units (or ctx => view): what the camera frames
    duration          seconds of the move into a state (number or (from, to) => number), for the scrub slider
    envRot            studio rotation { pitch, yaw } (or mark => rotation)
    setup(ctx) -> S   builds the objects; pose(ctx, S, f) -> busy poses them for frame f
    onChange, onValue, onReplay, setMark, dispose   optional hooks

  pose() is a function of f = { from, to, t, clock, p, value, reduced, memo }: the same t gives the same
  pose, so a move can be scrubbed and rendered as a still. Only the rain-stack plan (when coins were
  added) is kept between frames.

  Units: 1 = 20 mm, a coin has radius 1 and is 0.17 thick. Physics is "film scale": gravity and springs are
  slowed so a 40 mm coin moves like a hero object on screen, not like a real coin (which falls 5 cm in 0.1 s).

  Cut after review (Dec 19): form-gate (read as loading dots; the Coin hero with its scroll drive is
  stronger), split (the fee belongs in text), counter (fought the 600 ms number ticker), orbit (clip art
  that looped forever).
*/
import * as THREE from 'three';
import { COIN, ENV_ROTATION, gateSpring, goldBlend, TIMING } from './coin.js';
import { SCENE_META } from './scene-meta.js';
import { TAU, clamp, lerp, smooth, smoother, rad, spring, springVel, osc, drop, rand } from './motion.js';

const { R, HALF_T, EDGE_R } = COIN;
// Rest pose of a coin facing the camera (pitch: top leans back; yaw): where the polished field picks up
// the studio's light band, so gold reads as gold and chrome as chrome (checked on renders).
const REST = { zec: { pitch: -0.3, yaw: 0.3 }, gate: { pitch: -0.14, yaw: 0.58 }, q: { pitch: -0.14, yaw: 0.58 } };
const AX = { x: new THREE.Vector3(1, 0, 0), y: new THREE.Vector3(0, 1, 0), z: new THREE.Vector3(0, 0, 1) };
const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();

// ------------------------------------------------------------------ helpers
/** Centre height of a coin standing on its rim with its face at angle a to the floor (0 flat, pi/2 upright). */
function rimHeight(a, s = 1) {
  return s * ((R - EDGE_R) * Math.sin(a) + (HALF_T - EDGE_R) * Math.cos(a) + EDGE_R);
}

/** Coin on a floor: precession phi about +Y, face tilted a from the floor, spin psi about its own axis. */
function floorQ(out, phi, a, psi) {
  out.setFromAxisAngle(AX.y, phi);
  out.multiply(_q.setFromAxisAngle(AX.x, a - Math.PI / 2));
  return out.multiply(_q.setFromAxisAngle(AX.z, psi));
}

/** Euler angles in radians (order YXZ: yaw, then pitch, then roll) into a quaternion. */
const _e = new THREE.Euler();
function eul(out, x, y, z, order = 'YXZ') {
  return out.setFromEuler(_e.set(x, y, z, order));
}

function place(obj, x, y, z, q, s = 1) {
  obj.position.set(x, y, z);
  if (q) obj.quaternion.copy(q);
  obj.scale.setScalar(s);
}

/**
 * Turn a coin at (x, y, z) by half the angle between its view ray and the frame's central ray. A mirror
 * reflects the direction 2N - V, so turning the face by half the change of V keeps the reflected part of
 * the studio the same: a coin at the left edge of the frame shows the same gold as one in the middle
 * (fixed world poses went bronze on one side and cream on the other).
 */
const _comp = { yaw: 0, pitch: 0 };
function viewComp(ctx, x, y, z) {
  const c = ctx.camera.position, v = ctx.stage.viewBox;
  const h = (px, pz) => Math.atan2(px - c.x, c.z - pz);
  const vt = (px, py, pz) => Math.atan2(py - c.y, Math.hypot(px - c.x, c.z - pz));
  const lx = v.x ?? 0, ly = v.y ?? 0;
  _comp.yaw = -0.5 * (h(x, z) - h(lx, 0));
  _comp.pitch = 0.5 * (vt(x, y, z) - vt(lx, ly, 0));
  return _comp;
}

/** A single coin that can change mark (kept in S[key]). */
function slot(ctx, mark, opts) {
  const c = ctx.coin(mark, opts);
  ctx.track(c.obj);
  return c;
}
function swap(ctx, S, key, mark, opts) {
  const old = S[key];
  const c = ctx.coin(mark, opts);
  c.obj.position.copy(old.obj.position);
  c.obj.quaternion.copy(old.obj.quaternion);
  c.obj.scale.copy(old.obj.scale);
  const tr = ctx.stage.tracked;
  const i = tr.indexOf(old.obj);
  if (i >= 0) tr[i] = c.obj;
  ctx.discard(old); // out of the scene, its glow materials freed (it used to live until dispose)
  S[key] = c;
}

/** Move the camera on a vertical arc around (x, y, 0) at the fitted distance (elevation in degrees). */
function craneCamera(ctx, elevDeg, lookY, lookX = 0, distK = 1) {
  const cam = ctx.camera, d = ctx.stage.dist * distK, el = rad(elevDeg);
  cam.position.set(lookX, lookY + d * Math.sin(el), d * Math.cos(el));
  cam.lookAt(lookX, lookY, 0);
}

/** Time of a move in seconds, scrub-safe: now relative to the start of the current move. */
const moveTime = (stage) => (stage.scrub != null ? stage.scrub : Math.max(0, (performance.now() - stage.t0) / 1000));

// ================================================================== single-coin moves

// ------------------------------------------------------------------ flip
// A toss: thrown up with a spin kick, the spin decays (critically damped) and the coin is caught on a
// spring where it started. 1.5 turns, so heads becomes tails. Peak spin 3 pi x 2.2 = 21 rad/s, about 40
// degrees per frame of a 30 fps video (2.5 turns at 48 rad/s strobed there).
const FLIP = { h: 1.1, T: 0.8, spin: 3 * Math.PI, kick: 2.2, w: 6.4, catchW: 19, catchZ: 0.6 };
const flip = {
  ...SCENE_META.flip,
  view: { w: 2.9, h: 4.1, y: 0.6, elev: 0 },
  duration: 1.5,
  setup(ctx) {
    return { c: slot(ctx, ctx.mark) };
  },
  setMark(ctx, S, m) { swap(ctx, S, 'c', m); },
  pose(ctx, S, f) {
    const { h, T, spin, kick, w, catchW, catchZ } = FLIP;
    const t = f.t;
    const g = (8 * h) / (T * T);
    const from = f.from === 'tails' ? Math.PI : 0;
    // Tails is half a turn about X and half a turn about the coin's own axis (= half a turn about Y),
    // so the back face reads upright, as it is built to; the axial half-turn rides along with the toss.
    let th = f.to === 'tails' ? Math.PI : 0, y = 0, z = 0, lean = 0, roll = th;
    if (f.from !== f.to) {
      // Spin: kicked to kick * spin rad/s at t = 0, settling on the far face.
      const k = 1 - Math.exp(-w * t) * (1 + (w - kick) * t);
      th = from + spin * k;
      roll = from + Math.PI * k;
      const air = clamp(t / T);
      y = t < T ? 0.5 * g * t * (T - t) : osc(0, -0.5 * g * T, catchW, catchZ, t - T);
      z = 0.45 * Math.sin(Math.PI * air);
      lean = 0.2 * Math.sin(Math.PI * air);
    }
    const r0 = REST[ctx.mark];
    _q2.setFromAxisAngle(AX.y, lean + r0.yaw);
    _q2.multiply(_q.setFromAxisAngle(AX.x, r0.pitch + th));
    _q2.multiply(_q.setFromAxisAngle(AX.z, roll));
    place(S.c.obj, 0, y, z, _q2);
    return f.from !== f.to && t < 1.5;
  },
};

// ------------------------------------------------------------------ edge-spin (Euler's disk)
// 'confirming': the coin spins upright on its rim. 'in': it settles like Euler's disk (the tilt falls as
// (T - t)^0.42, the wobble rate rises as 1/sqrt(sin tilt)), lands face-up with a short chatter, then the gate
// opens. Rolling without slipping fixes the spin about its own axis (psi' = -omega cos tilt); the rates are
// scaled by a few percent so the mark lands upright for the camera. A low camera with a floor reflection
// and a faint pool of light keeps the coin standing on something while it settles; the camera then cranes
// up to look straight down, so the landed coin reads like the hero Coin face-on (at 64 degrees the open
// leaves were two dark half-shells round a white arch).
// The ZEC coin spins in silver (the money is not confirmed yet) and turns gold as it lands.
const ES = { w0: TAU * 1.6, a0: rad(83), wob: rad(2.5), T: 1.7, wMax: TAU * 3.6, open: 0.2, phi0: 0.35, openDeg: 48 };
const ES_REFLECT = { strength: 0.16, depth: 0.55 };
// The doorway light on a light page: white light over white disappears, so it is gold there ("You're in"
// is one of the three places gold may appear). Display-space values (the glow is not tone mapped), scaled
// so the doorway's stacked layers (core, flood, halo: about 1.2x) sum to #F4B728 (they read lemon at 1x).
const GOLD_LIGHT = new THREE.Color().setRGB(0.8, 0.6, 0.13);
function esLoop(t, fromFlat, base) {
  // Ramp from rest when the coin stands up from flat (only when going back to 'confirming'); base is the
  // flat pose it stands up from, so the mark does not snap round.
  const rT = 0.7;
  let Rt = t, ramp = 1;
  if (fromFlat) {
    const u = clamp(t / rT);
    Rt = t < rT ? rT * (u * u * u - (u * u * u * u) / 2) : rT / 2 + (t - rT);
    ramp = smooth(0, rT, t);
  }
  const a = (ES.a0 - ES.wob * (0.5 - 0.5 * Math.cos(2.3 * t))) * ramp;
  const b = base ?? { phi: ES.phi0, psi: 0 };
  return { phi: b.phi + ES.w0 * Rt, psi: b.psi - ES.w0 * Math.cos(ES.a0) * Rt, a };
}
function esPlan(c) {
  // Integrate the settle for start c = { phi, psi, a }; pick the rate scale that lands the mark upright.
  const N = 720, T = ES.T, dt = T / N;
  const tilt = (u) => c.a * Math.pow(Math.max(1 - u / T, 0), 0.42);
  const rate = (a) => Math.min(ES.w0 * Math.sqrt(Math.sin(c.a) / Math.max(Math.sin(a), 1e-4)), ES.wMax);
  const ramp = (u) => smooth(0, 0.5 * T, u);
  let J0 = 0, J1 = 0;
  for (let i = 0; i < N; i++) {
    const u = (i + 0.5) * dt, a = tilt(u), w = rate(a) * (1 - Math.cos(a)) * dt;
    J0 += w;
    J1 += w * ramp(u);
  }
  const th0 = c.phi + c.psi;
  let best = 0, bestErr = Infinity;
  for (let k = -40; k <= 400; k++) {
    const m = (TAU * k - th0 - J0) / J1;
    if (Math.abs(m) < bestErr) { bestErr = Math.abs(m); best = m; }
  }
  const phi = new Float64Array(N + 1), psi = new Float64Array(N + 1);
  phi[0] = c.phi;
  psi[0] = c.psi;
  for (let i = 0; i < N; i++) {
    const u = (i + 0.5) * dt, a = tilt(u), w = rate(a) * (1 + best * ramp(u));
    phi[i + 1] = phi[i] + w * dt;
    psi[i + 1] = psi[i] - w * Math.cos(a) * dt;
  }
  return { tilt, phi, psi, N, T, wEnd: rate(tilt(T * 0.999)) * (1 + best) };
}
const edgeSpin = {
  ...SCENE_META['edge-spin'],
  // The camera cranes up as the coin settles (see pose).
  view: (ctx) => (ctx.portrait ? { w: 3.1, h: 3.7, y: 0.6, elev: 18 } : { w: 3.9, h: 3.2, y: 0.6, elev: 18 }),
  cam: { low: 18, high: 86, lowY: 0.62, highY: 0.0, highK: 0.92 },
  duration: (from, to) => (to === 'in' ? ES.T + ES.open + 1.3 : 2.5),
  envIntensity: 1.0,
  // Gold standing on its rim needs the studio tilted back (pitch -0.45: measured dE 5 to #F4B728, it was
  // cream at L* 86 with the studio level). The pitch follows the crane in pose(), while the coin is still
  // spinning; so does the chrome studio, turned away from the softbox overhead (looking straight down at
  // a level studio, the face mirrored the softbox and went flat white, like a plastic button).
  envRot: (mark) => (mark === 'zec' ? { pitch: -0.45, yaw: 0 } : undefined),
  envUp: { zec: { pitch: 0, yaw: 0 }, gate: { pitch: -0.7, yaw: -Math.PI / 2 } },
  setup(ctx) {
    const S = {
      c: slot(ctx, ctx.mark, { glow: true }),
      pool: ctx.shadows(1, ctx.scene, 0.07, { glow: true }),
      sh: ctx.shadows(1, ctx.scene, 0.75),
    };
    ctx.add(S.pool.mesh, S.sh.mesh);
    S.mirror = edgeSpin.mirror(ctx, ctx.mark);
    edgeSpin.dress(ctx, S, ctx.mark);
    S.now = { phi: 0, psi: 0, a: ES.a0 };
    return S;
  },
  /** The floor reflection: the same coin mirrored under the floor, faded by depth (coin.js reflect rig). */
  mirror(ctx, mark) {
    const c = ctx.coin(mark, { glow: true, reflect: ES_REFLECT });
    c.obj.scale.y = -1;
    return c;
  },
  /** The ZEC coin and its reflection wear a silver -> gold blend (gold only once the money is confirmed). */
  dress(ctx, S, mark) {
    if (mark !== 'zec') return;
    S.gold ??= ctx.own(goldBlend());
    S.goldR ??= ctx.own(goldBlend({ reflect: ES_REFLECT }));
    S.gold.wear(S.c.rig);
    S.goldR.wear(S.mirror.rig);
  },
  setMark(ctx, S, m) {
    swap(ctx, S, 'c', m, { glow: true });
    ctx.discard(S.mirror);
    S.mirror = edgeSpin.mirror(ctx, m);
    edgeSpin.dress(ctx, S, m);
  },
  onChange(ctx, S, from, to, memo) {
    memo.c = { ...S.now };
  },
  pose(ctx, S, f) {
    let phi = 0, psi = 0, a = 0, open = 0, flood = 0, gold = 1, busy = false;
    if (f.to === 'confirming') {
      const back = f.from === 'in' && !f.reduced;
      const L = esLoop(f.reduced ? 0 : f.t, back, back ? f.memo.c : null);
      ({ phi, psi, a } = L);
      // Back from 'in': the gate closes and the gold goes before the coin stands up again.
      open = back ? 1 - smooth(0, TIMING.close, f.t) : 0;
      flood = back ? 0.7 * (1 - smooth(0, 0.25, f.t)) : 0;
      gold = back ? 1 - smoother(0, 0.35, f.t) : 0;
      busy = !f.reduced;
    } else {
      // Settle, chatter, open.
      if (f.reduced || f.from === 'in') {
        a = 0; phi = 0; psi = 0;
        open = 1; flood = 0.7;
      } else {
        const c = f.memo.c && f.memo.c.a > 0.5 ? f.memo.c : esLoop(0, false);
        const P = (f.memo.plan ??= esPlan(c));
        const t = f.t;
        if (t < P.T) {
          const x = (t / P.T) * P.N, i = Math.min(Math.floor(x), P.N - 1), fr = x - i;
          phi = lerp(P.phi[i], P.phi[i + 1], fr);
          psi = lerp(P.psi[i], P.psi[i + 1], fr);
          a = P.tilt(t);
        } else {
          const v = t - P.T;
          // Chatter: the rim taps the floor a few times as the last energy goes.
          const spinLeft = (P.wEnd / 6) * (1 - Math.exp(-6 * v));
          phi = P.phi[P.N] + spinLeft;
          psi = P.psi[P.N] - spinLeft;
          a = rad(1.1) * Math.exp(-8 * v) * Math.abs(Math.sin(36 * v));
          const u = v - ES.open;
          open = gateSpring(u);
          flood = smooth(0, TIMING.lightPeak, u) * (1 - 0.3 * smooth(TIMING.lightPeak + 0.2, TIMING.lightSettle, u));
        }
        // Silver to gold as it lands (a timed turn, not a blend that follows the tilt).
        gold = smoother(ES.T - 0.5, ES.T + 0.15, t);
        busy = t < P.T + ES.open + TIMING.lightSettle + 0.3;
      }
    }
    // Crane: low while the coin stands, up over the last second of the settle.
    const C = edgeSpin.cam;
    let up = 0;
    if (f.to === 'in') up = f.reduced || f.from === 'in' ? 1 : smoother(ES.T - 1.0, ES.T + 0.5, f.t);
    else if (f.from === 'in' && !f.reduced) up = 1 - smoother(0, 0.8, f.t);
    craneCamera(ctx, lerp(C.low, C.high, up), lerp(C.lowY, C.highY, up), 0, lerp(1, C.highK, up));
    // The studio turns a little ahead of the crane, so it has its final turn by the time the coin lies flat.
    let envK = up;
    if (f.to === 'in' && !f.reduced && f.from !== 'in') envK = smoother(ES.T - 1.0, ES.T - 0.1, f.t);
    const e0 = edgeSpin.envRot(ctx.mark) ?? ENV_ROTATION;
    const e1 = edgeSpin.envUp[ctx.mark] ?? edgeSpin.envUp.gate;
    ctx.scene.environmentRotation.set(lerp(e0.pitch ?? 0, e1.pitch, envK), lerp(e0.yaw ?? 0, e1.yaw, envK), 0);
    S.now = { phi, psi, a };
    floorQ(_q2, phi, a, psi);
    const y = rimHeight(a);
    place(S.c.obj, 0, y, 0, _q2);
    const tint = ctx.stage.inkIsLight ? null : GOLD_LIGHT;
    S.c.apply({ open, faceSign: 1, flood, seen: 0, openDeg: ES.openDeg, tint });
    // The reflection: mirrored through the floor (scale.y = -1 on its group, so y and the quaternion's
    // x and z parts flip).
    S.mirror.obj.position.set(0, -y, 0);
    S.mirror.obj.quaternion.set(-_q2.x, _q2.y, -_q2.z, _q2.w);
    S.mirror.apply({ open, faceSign: 1, flood, seen: 0, openDeg: ES.openDeg, tint });
    S.gold?.set(gold);
    S.goldR?.set(gold);
    const ca = Math.cos(a);
    S.sh.set(0, 0, 0.002, 0, 2.15, 2.15 * Math.max(ca, 0.16), phi, 0.45 + 0.55 * ca);
    S.sh.commit();
    // The pool of ink light grounds the live coin; a still leaves it out (8-bit stills band it into rings).
    S.pool.set(0, 0, 0.001, 0, 5.2, 4.2, 0, ctx.stage.still ? 0 : 1);
    S.pool.commit();
    return busy;
  },
};

// ------------------------------------------------------------------ edge-roll
// Rolls upright along a line; its position is the progress (confirmations seen / needed). One tick per
// confirmation; the travelled part of the line is brighter. The ZEC coin rolls in silver while the money
// is pending and turns gold in 0.35 s once the last tick lands (gold means confirmed money only; a blend
// that followed the position passed through a dull beige). It lands with the Z upright.
// Lab only: in the product "2 of 3 confirmations" with CoinSpinner says the same (Dec 19 review).
const ROLL = { land: { x: 2.55, s: 0.62 }, port: { x: 2.05, s: 0.7 }, goldT: 0.35 };
const rollLayout = (ctx) => (ctx.portrait ? ROLL.port : ROLL.land);
function rollCoin(ctx, S, mark) {
  ctx.discard(S.c);
  S.c = slot(ctx, mark);
  if (mark === 'zec') {
    S.gold ??= ctx.own(goldBlend());
    S.gold.wear(S.c.rig);
  }
}
const edgeRoll = {
  ...SCENE_META['edge-roll'],
  envRot: { pitch: -0.45, yaw: Math.PI }, // upright gold reads warm with this turn of the studio
  view: (ctx) => (ctx.portrait ? { w: 5.9, h: 3.4, y: 0.6, elev: 16 } : { w: 7.0, h: 2.3, y: 0.55, elev: 14 }),
  duration: 1,
  setup(ctx) {
    const S = { sh: ctx.shadows(1) };
    rollCoin(ctx, S, ctx.mark);
    ctx.add(S.sh.mesh);
    const X = ROLL.land.x;
    S.line = ctx.add(ctx.path({ x0: -X, x1: X, ticks: ctx.stage.value, width: 0.02, tickR: 0.07, fade: 0.0, depth: 0.4 }));
    return S;
  },
  setMark(ctx, S, m) { rollCoin(ctx, S, m); },
  pose(ctx, S, f) {
    const { x: X, s } = rollLayout(ctx);
    const x0 = -X, x1 = X;
    const n = Math.max(1, Math.round(f.value));
    const p = clamp(f.p);
    const x = lerp(x0, x1, p);
    // Rolling without slipping: turn by -distance / radius about the face axis, counted from the end of
    // the line, so the mark is upright when the last confirmation lands (the gold moment).
    const yaw = 0.22 + viewComp(ctx, x, rimHeight(Math.PI / 2, s), 0).yaw;
    _q2.setFromAxisAngle(AX.y, yaw);
    _q2.multiply(_q.setFromAxisAngle(AX.z, -(x - x1) / (R * s)));
    place(S.c.obj, x, rimHeight(Math.PI / 2, s), 0, _q2, s);
    // Gold: a timed turn that starts when the coin arrives at the last tick (f.clock is the stage's clock).
    let turning = false;
    if (S.gold && ctx.mark === 'zec') {
      const done = p >= 1 - 1e-3;
      // Already at the end on the first frame (a page opened after the payment confirmed): gold, no turn.
      if (S.goldAt === undefined) S.goldAt = done ? -1e3 : null;
      if (!done) S.goldAt = null;
      else if (S.goldAt == null) S.goldAt = f.reduced ? -1e3 : f.clock;
      const w = S.goldAt == null ? 0 : smoother(S.goldAt, S.goldAt + ROLL.goldT, f.clock);
      S.gold.set(f.reduced ? (done ? 1 : 0) : w);
      turning = S.goldAt != null && !f.reduced && f.clock < S.goldAt + ROLL.goldT + 0.05;
    }
    S.sh.set(0, x, 0.002, 0, 2.2 * s, 0.42 * s, yaw, 0.9);
    S.sh.commit();
    const u = S.line.material.uniforms;
    u.uX0.value = x0;
    u.uX1.value = x1;
    u.uHead.value = x;
    u.uTail.value = x0;
    u.uTicks.value = n;
    u.uTrail.value = 0.85;
    u.uAhead.value = 0.3;
    return turning;
  },
};

// ------------------------------------------------------------------ slide
// Travels between two anchors (CSS px of the canvas, from the page's DOM) on the contract spring, on a
// slight arc, leaning into the direction of travel and turning a little toward it.
// zeta 0.85: the contract's 0.7 overshoots visibly over a trip across the screen (it read as bouncy).
const SLIDE = { w: 9, zeta: 0.85, z: 0.7, lean: 0.22 };
function slideAnchors(ctx) {
  const W = ctx.cssW, H = ctx.cssH, m = Math.min(W, H);
  const a = ctx.anchors;
  // Defaults keep the whole coin inside the canvas: across on landscape, up and across on portrait.
  const dA = m * 0.3, dB = m * 0.46, pad = 8;
  const inX = (x, d) => clamp(x, d / 2 + pad, W - d / 2 - pad);
  const inY = (y, d) => clamp(y, d / 2 + pad, H - d / 2 - pad);
  const port = W / H < 0.85;
  return {
    from: a?.from ?? { x: inX(W * (port ? 0.3 : 0.2), dA), y: inY(H * (port ? 0.72 : 0.56), dA), d: dA },
    to: a?.to ?? { x: inX(W * (port ? 0.62 : 0.8), dB), y: inY(H * (port ? 0.32 : 0.44), dB), d: dB },
  };
}
const slide = {
  ...SCENE_META.slide,
  view: { w: 6, h: 3.4, elev: 0, fov: 18 },
  duration: 1.3,
  setup(ctx) {
    return { c: slot(ctx, ctx.mark) };
  },
  setMark(ctx, S, m) { swap(ctx, S, 'c', m); },
  pose(ctx, S, f) {
    const an = slideAnchors(ctx);
    const A = an[f.from], B = an[f.to];
    const pa = ctx.px(A.x, A.y), pb = ctx.px(B.x, B.y);
    const ra = (A.d / 2) * ctx.wpp, rb = (B.d / 2) * ctx.wpp;
    const t = f.t, same = f.from === f.to;
    const k = same ? 1 : spring(t, SLIDE.w, SLIDE.zeta);
    const kv = same ? 0 : springVel(t, SLIDE.w, SLIDE.zeta);
    const dx = pb.x - pa.x, dy = pb.y - pa.y, L = Math.hypot(dx, dy) || 1;
    const arc = Math.sin(Math.PI * clamp(k)) * 0.1 * L;
    const x = pa.x + dx * k, y = pa.y + dy * k + arc;
    const vx = (dx * kv) / L; // in "path lengths per second", sign = direction
    const lean = clamp(vx * 0.085, -SLIDE.lean, SLIDE.lean);
    const rest = REST[ctx.mark];
    const z = Math.sin(Math.PI * clamp(k)) * SLIDE.z;
    const vc = viewComp(ctx, x, y, z);
    // The lean is a roll in the coin's own plane, into the travel. Any turn of the face (yaw or pitch) swept
    // it through the studio's light band: even 0.1 rad made the gold face cream with the Z washed out.
    eul(_q2, rest.pitch + vc.pitch, rest.yaw + vc.yaw, -lean * 0.8);
    place(S.c.obj, x, y, z, _q2, lerp(ra, rb, clamp(k, 0, 1.08)));
    return !same && t < 1.3;
  },
};

// ------------------------------------------------------------------ pop
// Scale in on the contract spring with a turn that sweeps a highlight across the face.
const pop = {
  ...SCENE_META.pop,
  view: { w: 3, h: 3 },
  duration: 1.1,
  setup(ctx) {
    return { c: slot(ctx, ctx.mark) };
  },
  setMark(ctx, S, m) { swap(ctx, S, 'c', m); },
  pose(ctx, S, f) {
    const t = f.t;
    const rest = REST[ctx.mark];
    let s = 1, yaw = rest.yaw, y = 0;
    if (f.to === 'hidden') {
      const k = f.from === 'hidden' ? 1 : smooth(0, 0.2, t);
      s = 1 - k;
      yaw = rest.yaw - 0.5 * k;
    } else if (f.from !== 'shown') {
      s = spring(t, TIMING.springOmega, TIMING.springZeta);
      // A smaller sweep than before (-1.25 swept the face through the studio's top light: a cream flash).
      yaw = rest.yaw + osc(-0.7, 0, 7.5, 0.78, t);
      y = osc(-0.18, 0, 9, 0.8, t);
    }
    eul(_q2, rest.pitch, yaw, 0);
    place(S.c.obj, 0, y, 0, _q2, Math.max(s, 0));
    return f.from !== f.to && t < 1.1;
  },
};

// ================================================================== multi-coin scenes

// ------------------------------------------------------------------ rain-stack
// ZEC coins drop one by one, bounce once and settle into a neat pile; setValue(n) sets the pile size
// (more coins fall in, extra ones lift away, the top one first). Each landing ends with a small rim
// chatter; a coin pivots on its low edge, so its centre rises and it never cuts into the coin below.
// Every coin lies with its Z nearly upright for the camera, so whichever is on top reads as the Zcash
// mark. Past 8 coins the camera eases back so the top coin stays in the frame; the canvas fades out at
// its top (SCENE_META fadeTop), so a falling coin never shows a hard cut at the edge.
const RS = { max: 14, g: 26, e: 0.14, h: 1.8, stagger: 0.17, first: 0, rot: 0, jitter: 0.16, lift: 0.04 };
const rsCount = (v) => clamp(Math.round(v ?? 0), 0, RS.max);
/** How much bigger the view gets for a pile of n coins, and how much higher it looks. */
function rsFrame(n) {
  const e = Math.max(0, n - 8);
  return { k: 1 + (0.17 * e) / 3.3, dy: 0.085 * e };
}
const rainStack = {
  ...SCENE_META['rain-stack'],
  // The camera looks down at 22 degrees, so a level studio puts its dark back wall in the top coin (L* 50,
  // bronze); tilted forward a radian the top face reads L* 78 gold (measured Dec 19).
  envRot: { pitch: -1.0, yaw: 0 },
  view: (ctx) => {
    const { k, dy } = rsFrame(ctx.stage.S?.camN ?? rsCount(ctx.stage.value));
    return ctx.portrait ? { w: 3.6 * k, h: 3.9 * k, y: 1.05 + dy, elev: 22 } : { w: 4.6 * k, h: 3.3 * k, y: 1.05 + dy, elev: 22 };
  },
  duration: (from, to, stage) => {
    const n = Math.max(1, rsCount(stage?.value ?? 7));
    return to === 'stacked' ? RS.first + RS.stagger * (n - 1) + 1.3 : RS.lift * (n - 1) + 0.6;
  },
  setup(ctx) {
    const S = {
      inst: ctx.instanced('zec', RS.max),
      sh: ctx.shadows(1, ctx.scene, 0.85),
      // On a dark page the black shadow is invisible: a faint pool of ink light is the floor there.
      pool: ctx.shadows(1, ctx.scene, 0.07, { glow: true }),
      coins: [],
      pos: new THREE.Vector3(),
      q: new THREE.Quaternion(),
      tiltV: new THREE.Vector3(),
    };
    ctx.add(S.sh.mesh, S.pool.mesh);
    const rnd = rand(11);
    for (let i = 0; i < RS.max; i++) {
      S.coins.push({
        x: (rnd() - 0.5) * 0.08,
        z: (rnd() - 0.5) * 0.08,
        rot: RS.rot + (rnd() - 0.5) * RS.jitter,
        tiltAx: rnd() * TAU,
        tilt: 0.18 + rnd() * 0.22,
        dropAt: null,
        leaveAt: null,
      });
    }
    S.count = rsCount(ctx.stage.value);
    S.camN = S.count;
    // plan(t0): drop the first `count` coins one after another from move time t0.
    S.plan = (t0) => {
      S.coins.forEach((c, i) => {
        c.dropAt = i < S.count ? t0 + RS.first + i * RS.stagger : null;
        c.leaveAt = null;
      });
    };
    // lift(): the pile is there at t = 0 and lifts away, the top coin first. (Keeping each coin's old
    // dropAt replayed the drop of the bottom coin from the top of the frame when the move restarted.)
    S.lift = () => {
      S.coins.forEach((c, i) => {
        c.dropAt = i < S.count ? -1e3 : null;
        c.leaveAt = i < S.count ? (S.count - 1 - i) * RS.lift : null;
      });
    };
    if (ctx.stage.state === 'stacked') S.plan(0);
    else if (ctx.stage.from === 'stacked') S.lift();
    return S;
  },
  onChange(ctx, S, from, to) {
    if (to === 'stacked') S.plan(0);
    else S.lift();
  },
  // Replay restarts the whole sequence for the current pile (not the plan made when coins were added).
  onReplay(ctx, S, stage) {
    if (stage.state === 'stacked') S.plan(0);
    else S.lift();
  },
  onValue(ctx, S, old, v, stage) {
    const n = rsCount(v), o = S.count;
    S.count = n;
    if (stage.state !== 'stacked') return;
    const now = moveTime(stage);
    for (let i = 0; i < RS.max; i++) {
      const c = S.coins[i];
      if (i < n && (c.dropAt == null || c.leaveAt != null)) {
        c.dropAt = now + RS.first + (i - Math.min(o, n)) * RS.stagger;
        c.leaveAt = null;
      } else if (i >= n && c.dropAt != null && c.leaveAt == null) c.leaveAt = now + (o - 1 - i) * 0.05;
    }
  },
  pose(ctx, S, f) {
    const { pos, q } = S;
    const thick = 2 * HALF_T;
    let busy = false, top = -1;
    // The frame follows the pile size (eased; exact for stills, scrubbing and reduced motion).
    if (f.reduced || f.scrubbing) S.camN = S.count;
    else if (f.dt) S.camN += (S.count - S.camN) * (1 - Math.exp(-3 * f.dt));
    if (Math.abs(S.camN - S.count) < 2e-3) S.camN = S.count;
    else busy = true;
    if (S.camN !== S.fitN) {
      S.fitN = S.camN;
      ctx.stage._fit();
    }
    for (let i = 0; i < RS.max; i++) {
      const c = S.coins[i];
      const rest = HALF_T + i * thick;
      let y = rest, s = 1, tilt = 0;
      if (c.dropAt == null) { S.inst.set(i, pos, q, 0); continue; }
      const t = f.reduced ? 1e4 : f.t - c.dropAt;
      if (t < 0) { S.inst.set(i, pos, q, 0); busy = true; continue; }
      const d = drop(t, RS.h, RS.g, RS.e, 1);
      y = rest + d.y;
      // Falls a little tilted, levels just before contact, then chatters on its rim.
      if (d.tc < 0) tilt = c.tilt * smooth(0, 0.35, -d.tc);
      else {
        const u = d.tc;
        tilt = 0.032 * Math.exp(-7.5 * u) * Math.abs(Math.sin(30 * u));
        if (u < 0.9) busy = true;
      }
      if (d.tc < 0) busy = true;
      y += R * Math.sin(tilt);
      if (c.leaveAt != null) {
        const u = f.reduced ? 1e4 : f.t - c.leaveAt;
        if (u > 0) {
          const k = smooth(0, 0.45, u);
          y += 1.2 * k * k;
          s = 1 - k;
          if (u < 0.45) busy = true;
        } else busy = true;
      }
      if (s > 0.001 && (c.leaveAt == null || f.t < c.leaveAt)) top = Math.max(top, i);
      q.setFromAxisAngle(S.tiltV.set(Math.cos(c.tiltAx), 0, Math.sin(c.tiltAx)), tilt);
      q.multiply(_q2.setFromAxisAngle(AX.y, c.rot + (d.tc < 0 ? d.tc * 1.4 : 0)));
      q.multiply(_q.setFromAxisAngle(AX.x, -Math.PI / 2));
      pos.set(c.x, y, c.z);
      S.inst.set(i, pos, q, s);
    }
    S.inst.commit();
    const base = S.coins[0];
    const on = (base.dropAt == null ? 0 : smooth(-0.3, 0.05, (f.reduced ? 1e4 : f.t - base.dropAt) - Math.sqrt((2 * RS.h) / RS.g))) * (top >= 0 ? 1 : 0);
    S.sh.set(0, 0, 0.002, 0, 2.5, 2.5, 0, on);
    S.sh.commit();
    // (live only: 8-bit stills band a faint pool into rings)
    S.pool.set(0, 0, 0.001, 0, 4.0, 3.2, 0, ctx.stage.still ? 0 : on);
    S.pool.commit();
    return busy;
  },
};

// ------------------------------------------------------------------ vault
// Kepil deal: the buyer's ZEC coin hops up, over and down through a slot in the lid of a frosted glass
// vault (it never passes through a wall), turns slowly on its edge while held (two turns, then it rests:
// a deal page can stay open for hours), then hops out of the slot to the seller (released) or back to the
// buyer (refunded). Before leaving, the turn is caught on a spring so the coin faces the camera. Each hop
// turns the coin half a turn, edge-on over the vault (a flat face-on hop read as a 2D sprite on a parabola:
// the view compensation took the depth out); a half turn shows the other face, which reads the same.
const VAULT = {
  s: 0.56, w: 1.6, h: 1.46, d: 1.34,
  land: { x: 2.35 }, port: { x: 1.45 },
  g: 10, apex: 1.75, e: 0.25,
  // the held turn: speed up over `acc`, cruise, slow down over `dec`, two turns in all
  spin: TAU / 5.5, acc: 0.9, dec: 2.6, turns: 2,
  rest: 0.3,
};
VAULT.v0 = Math.sqrt(2 * VAULT.g * VAULT.apex);
VAULT.air = (2 * VAULT.v0) / VAULT.g;
VAULT.bounce = (2 * VAULT.v0 * VAULT.e) / VAULT.g;
VAULT.cruise = (VAULT.turns * TAU) / VAULT.spin - VAULT.acc / 2 - VAULT.dec / 2;
const vaultEnd = (ctx) => (ctx.portrait ? VAULT.port.x : VAULT.land.x);
const vaultX = (ctx, st) => (st === 'held' ? 0 : st === 'released' ? vaultEnd(ctx) : -vaultEnd(ctx));
/** Height above the resting centre of a hop that left the floor t seconds ago (one small bounce after). */
function hopY(t) {
  const { v0, g, air, e, bounce } = VAULT;
  if (t <= 0) return 0;
  if (t < air) return v0 * t - 0.5 * g * t * t;
  const u = t - air, v = v0 * e;
  return u < bounce ? v * u - 0.5 * g * u * u : 0;
}
/** Angle turned while held, u seconds into the hold: ramps up, cruises, ramps down, stops at two turns. */
function heldTurn(u) {
  const { spin: w, acc: a, dec: d, cruise: C } = VAULT;
  if (u <= 0) return 0;
  if (u < a) return (w * u * u) / (2 * a);
  if (u < a + C) return w * (a / 2 + (u - a));
  const v = u - a - C;
  if (v < d) return w * (a / 2 + C + v - (v * v) / (2 * d));
  return w * (a / 2 + C + d / 2);
}
const vault = {
  ...SCENE_META.vault,
  // Upright gold beside the vault read L* 46 (bronze) in the default studio. Tilted back 0.3 it reads
  // dE 9 to #F4B728 and keeps the Z dark against the plateau (pitch -0.45 with the studio turned round
  // reached dE 3 but washed the Z out; measured Dec 19 on the released still).
  envRot: { pitch: -0.3, yaw: 0 },
  // Portrait: width binds, so the view is tall; centred between the floor and the top of the hop.
  view: (ctx) => (ctx.portrait ? { w: 4.4, h: 3.6, y: 1.4, elev: 12 } : { w: 6.4, h: 3.3, y: 1.25, elev: 12 }),
  duration: (from, to) => (from === 'held' && to !== 'held' ? 0.42 : 0) + VAULT.air + VAULT.bounce + 0.2 + (to === 'held' ? 2 : 0),
  frost: { blur: 0.55, passes: 1, clamp: 1.6 },
  setup(ctx) {
    const S = { c: slot(ctx, 'zec'), sh: ctx.shadows(1, ctx.scene, 0.7) };
    ctx.add(S.sh.mesh);
    S.glass = ctx.glass({ w: VAULT.w, h: VAULT.h, d: VAULT.d, r: 0.2 });
    S.glass.position.set(0, VAULT.h / 2, 0);
    ctx.add(S.glass);
    S.slot = ctx.add(vaultSlot(ctx));
    S.slot.position.set(0, VAULT.h + 0.002, 0);
    const X = VAULT.land.x;
    S.line = ctx.add(ctx.path({ x0: -X, x1: X, ticks: 1, width: 0.012, tickR: 0.045, fade: 0, depth: 0.3 }));
    S.spin = 0;
    S.spinVel = 0;
    S.x = -X;
    return S;
  },
  onChange(ctx, S, from, to, memo) {
    memo.spin = S.spin;
    memo.spinVel = S.spinVel;
    memo.x = S.x;
  },
  pose(ctx, S, f) {
    const { s, rest, air } = VAULT;
    const t = f.t, same = f.from === f.to;
    const end = vaultEnd(ctx);
    const leaving = f.from === 'held' && f.to !== 'held' && !same;
    const entering = f.to === 'held' && !same;
    const xA = same ? vaultX(ctx, f.to) : f.memo.x ?? vaultX(ctx, f.from), xB = vaultX(ctx, f.to);
    const tc = leaving ? 0.42 : 0; // time to catch the held turn before hopping out
    const u = t - tc;
    let x = xB, h = 0, vx = 0, hopTurn = 0;
    if (!same && u > 0) {
      // x lags the hop so the coin clears the walls before it moves over the vault, and is over the slot
      // before it drops into it (entering); leaving is the same hop played backwards.
      const a0 = entering ? 0.21 * air : leaving ? 0.32 * air : 0.15 * air;
      const a1 = entering ? 0.68 * air : leaving ? 0.79 * air : 0.85 * air;
      const k = smoother(a0, a1, u);
      if (!f.reduced) hopTurn = Math.PI * k;
      x = lerp(xA, xB, k);
      const k2 = smoother(a0, a1, u + 1 / 120);
      vx = ((k2 - k) * 120) * (xB - xA);
      h = hopY(u);
    } else if (!same) x = xA;
    // The turn, about the coin's own vertical axis (any whole half turn then looks exactly like the rest
    // pose, the other face reading the same; a half turn about the world's vertical flipped the coin's
    // lean, and it landed darker than its still): caught to the nearest half turn before leaving; while
    // held it turns two times and rests.
    let spin = 0, spinVel = 0;
    if (leaving) {
      const y0 = f.memo.spin ?? 0;
      const tgt = Math.ceil(y0 / Math.PI - 0.05) * Math.PI;
      spin = tgt + osc(y0 - tgt, f.memo.spinVel ?? 0, 9, 0.9, t);
    }
    spin += hopTurn;
    let holding = false;
    if (f.to === 'held' && !f.reduced) {
      const us = t - (same ? 0 : air + VAULT.bounce + 0.15);
      spin += heldTurn(us);
      spinVel = heldTurn(us + 1 / 120) * 120 - heldTurn(us) * 120;
      holding = us < VAULT.acc + VAULT.cruise + VAULT.dec;
    }
    const yaw = rest + spin;
    const y = rimHeight(Math.PI / 2, s) + h;
    const lean = clamp(-vx * 0.06, -0.25, 0.25);
    const vc = viewComp(ctx, x, y, 0);
    eul(_q2, -0.06 + vc.pitch, rest + vc.yaw, lean);
    _q2.multiply(_q.setFromAxisAngle(AX.y, spin));
    place(S.c.obj, x, y, 0, _q2, s);
    const fade = 1 - smooth(0, 1.6, h);
    S.sh.set(0, x, 0.002, 0, 2.15 * s * (1 + 0.3 * smooth(0, 1.6, h)), (0.5 * s + 0.8 * s * Math.abs(Math.sin(yaw))) * (1 + 0.3 * smooth(0, 1.6, h)), yaw, 0.9 * fade);
    S.sh.commit();
    const lu = S.line.material.uniforms;
    lu.uX0.value = -end;
    lu.uX1.value = end;
    lu.uHead.value = x;
    lu.uTail.value = -end;
    S.spin = spin;
    S.spinVel = spinVel;
    S.x = x;
    const moveEnd = tc + air + VAULT.bounce + 0.05;
    return (!same && t < moveEnd) || holding;
  },
};
/** The slot in the vault's lid: a rounded slit outlined in the page's ink colour. */
const SLOT_FS = `uniform vec3 uInk; varying vec2 vUv;
float sdRound(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
void main() {
  vec2 p = (vUv - 0.5) * vec2(1.32, 0.2);
  float d = sdRound(p, vec2(0.6, 0.045), 0.045);
  float aa = fwidth(d) * 1.2;
  float line = 1.0 - smoothstep(0.006 - aa, 0.006 + aa, abs(d));
  float hole = 1.0 - smoothstep(-aa, aa, d);
  float a = max(line * 0.55, hole * 0.35);
  vec3 c = mix(vec3(0.0), uInk, line / max(a, 1e-4) * 0.55);
  gl_FragColor = vec4(c * a, a);
}`;
function vaultSlot(ctx) {
  const geo = ctx.own(new THREE.PlaneGeometry(1.32, 0.2));
  geo.rotateX(-Math.PI / 2);
  const mat = ctx.own(new THREE.ShaderMaterial({
    uniforms: { uInk: { value: ctx.ink } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: SLOT_FS,
    transparent: true,
    depthWrite: false,
    blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.OneFactor,
    blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    extensions: { derivatives: true },
  }));
  const m = new THREE.Mesh(geo, mat);
  m.layers.set(1); // drawn over the glass, not into its blurred backdrop
  m.renderOrder = 7;
  return m;
}

// ------------------------------------------------------------------ shield
// /start explainer: a coin rolls along a visible line, goes behind a frosted glass pane and the line it
// travelled fades out behind it: past the pane there is no trail to follow. Portrait boxes get a tighter
// layout (in the landscape one the coin was 14% of a phone's width).
const SH = {
  s: 0.52,
  T: 2.3,
  pane: { w: 2.2, h: 1.8, d: 0.32, z: 0.95 },
  land: { x0: -3.0, xA: -2.5, xB: 1.55, paneX: 1.45, paneW: 2.2 },
  port: { x0: -2.3, xA: -1.9, xB: 1.15, paneX: 1.15, paneW: 1.7 },
};
const shLayout = (ctx) => (ctx.portrait ? SH.port : SH.land);
const shield = {
  ...SCENE_META.shield,
  view: (ctx) => (ctx.portrait ? { w: 4.9, h: 3.6, x: -0.15, y: 0.75, elev: 16 } : { w: 7.0, h: 2.7, x: 0, y: 0.8, elev: 15 }),
  envRot: { pitch: -0.3, yaw: 0 }, // as the vault: gold plateau with the Z kept dark (Dec 19)
  duration: SH.T + 0.9,
  frost: { blur: 1.0, passes: 2, clamp: 1.6 },
  setup(ctx) {
    const S = { c: slot(ctx, ctx.mark), sh: ctx.shadows(1, ctx.scene, 0.7) };
    ctx.add(S.sh.mesh);
    const P = SH.pane;
    S.pane = ctx.glass({ w: P.w, h: P.h, d: P.d, r: 0.12 });
    S.pane.position.set(SH.land.paneX, P.h / 2, P.z);
    ctx.add(S.pane);
    // A line thick enough to survive video compression (it was a 0.018-unit hairline). Built to cover both
    // layouts; pose() sets its ends.
    const x1 = Math.max(SH.land.paneX - SH.land.paneW / 2, SH.port.paneX - SH.port.paneW / 2) + 0.05;
    S.line = ctx.add(ctx.path({ x0: Math.min(SH.land.x0, SH.port.x0), x1, width: 0.024, fade: 0.35, ticks: 0, depth: 0.4 }));
    return S;
  },
  setMark(ctx, S, m) { swap(ctx, S, 'c', m); },
  pose(ctx, S, f) {
    const L = shLayout(ctx);
    // The pane: placed and sized for the layout (scaled along x; its rounded corners barely change).
    S.pane.position.x = L.paneX;
    S.pane.scale.x = L.paneW / SH.pane.w;
    const t = f.t, same = f.from === f.to;
    const xa = f.from === 'shielded' ? L.xB : L.xA, xb = f.to === 'shielded' ? L.xB : L.xA;
    const k = same ? 1 : smoother(0, SH.T, t);
    const x = lerp(xa, xb, k);
    const y = rimHeight(Math.PI / 2, SH.s);
    const yaw = 0.2 + viewComp(ctx, x, y, 0).yaw;
    _q2.setFromAxisAngle(AX.y, yaw);
    // Upright at the start of the line (the 'public' still), where the coin is in plain view.
    _q2.multiply(_q.setFromAxisAngle(AX.z, -(x - L.xA) / (R * SH.s)));
    place(S.c.obj, x, y, 0, _q2, SH.s);
    S.sh.set(0, x, 0.002, 0, 2.2 * SH.s, 0.42 * SH.s, yaw, 0.9);
    S.sh.commit();
    // The line: bright behind the coin while it is in the open; once the coin is behind the pane the
    // whole visible path fades out.
    const edge = L.paneX - L.paneW / 2;
    const hidden = f.to === 'shielded' ? smooth(edge - 0.2, edge + 0.9, x) : 0;
    const u = S.line.material.uniforms;
    u.uX0.value = L.x0;
    u.uX1.value = edge + 0.05;
    u.uHead.value = Math.min(x, edge);
    u.uTail.value = L.x0;
    u.uTrail.value = 0.7 * (1 - hidden);
    u.uAhead.value = 0.22 * (1 - hidden * 0.75);
    return !same && t < SH.T + 0.2;
  },
};

export const DEFS = {
  flip,
  'edge-spin': edgeSpin,
  'edge-roll': edgeRoll,
  slide,
  pop,
  'rain-stack': rainStack,
  vault,
  shield,
};

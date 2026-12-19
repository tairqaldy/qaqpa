/*
  scenes.js: the coin moves and multi-coin scenes that stage.js plays.

  A scene is a plain object:
    title, use        what it is and where it goes (shown in the lab)
    kind              'move' (one coin) | 'scene' (several)
    states, initial   the states it can show; prev[state] is the state its intro starts from
    mark, marks       default coin and the ones it accepts
    view              { w, h, x, y, elev, fov, margin } in world units (or ctx => view): what the camera frames
    duration          seconds of the move into a state (number or (from, to) => number), for the scrub slider
    progress, value   controls the scene reads (setProgress / setValue)
    setup(ctx) -> S   builds the objects; pose(ctx, S, f) -> busy poses them for frame f
    onChange, onValue, setMark, pick, dispose   optional hooks

  pose() is a function of f = { from, to, t, clock, p, value, focus, reduced, memo }: the same t gives
  the same pose, so a move can be scrubbed and rendered as a still. Only the orbit's hover easing and the
  rain-stack plan (when coins were added) are kept between frames.

  Units: 1 = 20 mm, a coin has radius 1 and is 0.17 thick. Physics is "film scale": gravity and springs are
  slowed so a 40 mm coin moves like a hero object on screen, not like a real coin (which falls 5 cm in 0.1 s).
*/
import * as THREE from 'three';
import { COIN, gateSpring, TIMING } from './coin.js';
import { TAU, clamp, lerp, smooth, smoother, rad, spring, springVel, osc, drop, rand } from './motion.js';

const { R, HALF_T, EDGE_R } = COIN;
// Rest pose of a coin facing the camera (pitch: top leans back; yaw): where the polished field picks up
// the studio's light band, so gold reads as gold and chrome as chrome (checked on renders).
const REST = { zec: { pitch: -0.3, yaw: 0.3 }, gate: { pitch: -0.14, yaw: 0.58 }, q: { pitch: -0.14, yaw: 0.58 } };
const AX = { x: new THREE.Vector3(1, 0, 0), y: new THREE.Vector3(0, 1, 0), z: new THREE.Vector3(0, 0, 1) };
const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();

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

/** Euler XYZ in radians into a quaternion. */
const _e = new THREE.Euler();
function eul(out, x, y, z, order = 'YXZ') {
  return out.setFromEuler(_e.set(x, y, z, order));
}

function place(obj, x, y, z, q, s = 1) {
  obj.position.set(x, y, z);
  if (q) obj.quaternion.copy(q);
  obj.scale.setScalar(s);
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
  old.obj.parent?.remove(old.obj);
  const tr = ctx.stage.tracked;
  const i = tr.indexOf(old.obj);
  if (i >= 0) tr[i] = c.obj;
  S[key] = c;
}

/** Move the camera on a vertical arc around (x, y, 0) at the fitted distance (elevation in degrees). */
function craneCamera(ctx, elevDeg, lookY, lookX = 0, distK = 1) {
  const cam = ctx.camera, d = ctx.stage.dist * distK, el = rad(elevDeg);
  cam.position.set(lookX, lookY + d * Math.sin(el), d * Math.cos(el));
  cam.lookAt(lookX, lookY, 0);
}

/** Time of a move in seconds, scrub-safe: now relative to the start of the current move. */
const moveTime = (stage) => (stage.scrub != null ? stage.scrub : (performance.now() - stage.t0) / 1000);

// ================================================================== single-coin moves

// ------------------------------------------------------------------ flip
// A toss: thrown up with a hard spin kick, the spin decays (critically damped) and the coin is caught
// on a spring where it started. 1.5 turns, so heads becomes tails.
const FLIP = { h: 1.1, T: 0.62, spin: 3 * Math.PI, kick: 3.1, w: 6.4, catchW: 19, catchZ: 0.6 };
const flip = {
  title: 'Flip',
  kind: 'move',
  use: '404 page: tap the coin to toss it (heads, tails).',
  states: ['heads', 'tails'],
  initial: 'heads',
  prev: { heads: 'tails', tails: 'heads' },
  mark: 'gate',
  marks: ['gate', 'zec'],
  view: { w: 2.9, h: 4.1, y: 0.6, elev: 0 },
  duration: 1.4,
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
    return f.from !== f.to && t < 1.4;
  },
};

// ------------------------------------------------------------------ edge-spin (Euler's disk)
// 'confirming': the coin spins upright on its rim. 'in': it settles like Euler's disk (the tilt falls as
// (T - t)^0.42, the wobble rate rises as 1/sqrt(sin tilt)), lands face-up with a short chatter, then the gate
// opens. Rolling without slipping fixes the spin about its own axis (psi' = -omega cos tilt); the rates are
// scaled by a few percent so the mark lands upright for the camera.
const ES = { w0: TAU * 1.15, a0: rad(83), wob: rad(2.5), T: 2.7, wMax: TAU * 3.4, open: 0.38, s: 1 };
function esLoop(t, fromFlat) {
  // Ramp from rest when the coin stands up from flat (only when going back to 'confirming').
  const rT = 0.7;
  let Rt = t, ramp = 1;
  if (fromFlat) {
    const u = clamp(t / rT);
    Rt = t < rT ? rT * (u * u * u - (u * u * u * u) / 2) : rT / 2 + (t - rT);
    ramp = smooth(0, rT, t);
  }
  const a = (ES.a0 - ES.wob * (0.5 - 0.5 * Math.cos(2.3 * t))) * ramp;
  return { phi: ES.w0 * Rt, psi: -ES.w0 * Math.cos(ES.a0) * Rt, a };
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
  title: 'Edge spin',
  kind: 'move',
  use: '"Confirming" -> "You\'re in": spins on its rim, settles like Euler\'s disk, lands face-up, then the gate opens.',
  states: ['confirming', 'in'],
  initial: 'in',
  prev: { confirming: 'confirming', in: 'confirming' },
  mark: 'gate',
  marks: ['gate', 'zec'],
  // The camera cranes up as the coin settles, so the gate opens toward the viewer (see pose).
  view: (ctx) => (ctx.portrait ? { w: 3.1, h: 3.7, y: 0.6, elev: 34 } : { w: 3.9, h: 3.2, y: 0.6, elev: 34 }),
  cam: { low: 32, high: 64, lowY: 0.72, highY: 0.08, highK: 0.86 },
  duration: (from, to) => (to === 'in' ? ES.T + ES.open + 1.9 : 2.5),
  envIntensity: 1.0,
  setup(ctx) {
    const S = { c: slot(ctx, ctx.mark, { glow: true }), sh: ctx.shadows(1, ctx.scene, 0.75) };
    ctx.add(S.sh.mesh);
    S.now = { phi: 0, psi: 0, a: ES.a0 };
    return S;
  },
  setMark(ctx, S, m) { swap(ctx, S, 'c', m, { glow: true }); },
  onChange(ctx, S, from, to, memo) {
    memo.c = { ...S.now };
  },
  pose(ctx, S, f) {
    const s = ES.s;
    let phi = 0, psi = 0, a = 0, open = 0, flood = 0, busy = false;
    if (f.to === 'confirming') {
      const L = f.reduced ? { phi: 0.35, psi: 0, a: Math.PI / 2 } : esLoop(f.t, f.from === 'in');
      ({ phi, psi, a } = L);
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
        busy = t < P.T + ES.open + TIMING.lightSettle + 0.3;
      }
    }
    // Crane: low while the coin stands, up over the last second of the settle.
    const C = edgeSpin.cam;
    let up = 0;
    if (f.to === 'in') up = f.reduced || f.from === 'in' ? 1 : smoother(ES.T - 1.0, ES.T + 0.5, f.t);
    craneCamera(ctx, lerp(C.low, C.high, up), lerp(C.lowY, C.highY, up), 0, lerp(1, C.highK, up));
    S.now = { phi, psi, a };
    floorQ(_q2, phi, a, psi);
    place(S.c.obj, 0, rimHeight(a, s), 0, _q2, s);
    S.c.apply({ open, faceSign: 1, flood, seen: 0 });
    const ca = Math.cos(a);
    S.sh.set(0, 0, 0.002, 0, 2.15 * s, 2.15 * s * Math.max(ca, 0.16), phi, 0.45 + 0.55 * ca);
    S.sh.commit();
    return busy;
  },
};

// ------------------------------------------------------------------ edge-roll
// Rolls upright along a line; its position is the progress (confirmations seen / needed). One tick per
// confirmation; the travelled part of the line is brighter.
const ROLL = { x0: -3.1, x1: 3.1, s: 0.62 };
const edgeRoll = {
  title: 'Edge roll',
  kind: 'move',
  use: 'Confirmations 0..N: position = progress, one tick per confirmation.',
  states: ['rolling'],
  initial: 'rolling',
  prev: {},
  mark: 'zec',
  marks: ['zec', 'gate'],
  progress: { initial: 0.34, label: 'Confirmations' },
  envRot: { pitch: -0.45, yaw: Math.PI }, // upright gold reads warm with this turn of the studio
  value: { initial: 3, min: 1, max: 12, step: 1, label: 'Ticks (N)' },
  view: (ctx) => (ctx.portrait ? { w: 7.0, h: 3.4, y: 0.55, elev: 16 } : { w: 7.2, h: 2.3, y: 0.55, elev: 14 }),
  duration: 1,
  setup(ctx) {
    const S = { c: slot(ctx, ctx.mark), sh: ctx.shadows(1) };
    ctx.add(S.sh.mesh);
    S.line = ctx.add(ctx.path({ x0: ROLL.x0, x1: ROLL.x1, ticks: ctx.stage.value, width: 0.009, tickR: 0.038, fade: 0.0 }));
    return S;
  },
  setMark(ctx, S, m) { swap(ctx, S, 'c', m); },
  onValue(ctx, S, old, v) { S.line.material.uniforms.uTicks.value = Math.max(1, Math.round(v)); },
  pose(ctx, S, f) {
    const { x0, x1, s } = ROLL;
    const x = lerp(x0, x1, clamp(f.p));
    // Rolling without slipping: turn by -distance / radius about the face axis.
    _q2.setFromAxisAngle(AX.y, 0.22);
    _q2.multiply(_q.setFromAxisAngle(AX.z, -(x - x0) / (R * s)));
    place(S.c.obj, x, rimHeight(Math.PI / 2, s), 0, _q2, s);
    S.sh.set(0, x, 0.002, 0, 2.2 * s, 0.42 * s, 0.22, 0.9);
    S.sh.commit();
    const u = S.line.material.uniforms;
    u.uHead.value = x;
    u.uTail.value = x0;
    u.uTicks.value = Math.max(1, Math.round(f.value));
    return false;
  },
};

// ------------------------------------------------------------------ slide
// Travels between two anchors (CSS px of the canvas, from the page's DOM) on the contract spring, on a
// slight arc, leaning into the direction of travel and turning a little toward it.
const SLIDE = { w: 9, z: 0.7 };
function slideAnchors(ctx) {
  const W = ctx.cssW, H = ctx.cssH, m = Math.min(W, H);
  const a = ctx.anchors;
  return {
    from: a?.from ?? { x: W * 0.2, y: H * 0.56, d: m * 0.3 },
    to: a?.to ?? { x: W * 0.8, y: H * 0.44, d: m * 0.46 },
  };
}
const slide = {
  title: 'Slide',
  kind: 'move',
  use: 'From a wallet card to the pay panel: travels between two DOM anchors.',
  states: ['from', 'to'],
  initial: 'to',
  prev: { from: 'to', to: 'from' },
  mark: 'zec',
  marks: ['zec', 'gate'],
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
    const k = same ? 1 : spring(t, SLIDE.w, 0.7);
    const kv = same ? 0 : springVel(t, SLIDE.w, 0.7);
    const dx = pb.x - pa.x, dy = pb.y - pa.y, L = Math.hypot(dx, dy) || 1;
    const arc = Math.sin(Math.PI * clamp(k)) * 0.1 * L;
    const x = pa.x + dx * k, y = pa.y + dy * k + arc;
    const vx = (dx * kv) / L; // in "path lengths per second", sign = direction
    const lean = clamp(vx * 0.085, -0.3, 0.3);
    const rest = REST[ctx.mark];
    eul(_q2, rest.pitch + Math.abs(lean) * 0.25, rest.yaw + lean * 1.4, -lean);
    const z = Math.sin(Math.PI * clamp(k)) * SLIDE.z;
    place(S.c.obj, x, y, z, _q2, lerp(ra, rb, clamp(k, 0, 1.08)));
    return !same && t < 1.3;
  },
};

// ------------------------------------------------------------------ pop
// Scale in on the contract spring with a turn that sweeps a highlight across the face.
const pop = {
  title: 'Pop',
  kind: 'move',
  use: 'A coin appears (amount confirmed, a new pass): scale in on the spring.',
  states: ['hidden', 'shown'],
  initial: 'shown',
  prev: { shown: 'hidden', hidden: 'shown' },
  mark: 'zec',
  marks: ['zec', 'gate'],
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
      yaw = rest.yaw + osc(-1.25, 0, 7.5, 0.78, t);
      y = osc(-0.18, 0, 9, 0.8, t);
    }
    eul(_q2, rest.pitch, yaw, 0);
    place(S.c.obj, 0, y, 0, _q2, Math.max(s, 0));
    return f.from !== f.to && t < 1.1;
  },
};

// ================================================================== multi-coin scenes

// ------------------------------------------------------------------ form-gate
// About two dozen small chrome coins fly in from the edges, each on its own curve with a spin that dies
// out on arrival, and settle into the outline of the gate arch (a pointed doorway). Progress (scroll)
// swings the two halves open like doors and brings the one big coin forward through the opening.
const FG = { n: 12, w: 1.25, side: 1.45, mini: 0.158, hinge: 0.22, swing: rad(78), out: 1.1, fly: 1.05, stagger: 0.034 };
function archSide(n, w, side) {
  const r = 2 * w, tipA = Math.atan2(Math.sqrt(r * r - w * w), -w);
  const arcL = r * (Math.PI - tipA), L = side + arcL, gap = L / (n - 0.5);
  const pts = [];
  for (let k = 0; k < n; k++) {
    const s = k * gap;
    if (s <= side) pts.push([-w, -side + s]);
    else {
      const a = Math.PI - (s - side) / r;
      pts.push([w + r * Math.cos(a), r * Math.sin(a)]);
    }
  }
  return pts;
}
const formGate = {
  title: 'Form the gate',
  kind: 'scene',
  use: 'Landing hero: coins fly in and form the gate arch; on scroll the halves part like doors and reveal the coin.',
  states: ['scattered', 'formed'],
  initial: 'formed',
  prev: { formed: 'scattered', scattered: 'formed' },
  mark: 'gate',
  marks: ['gate'],
  progress: { initial: 0, label: 'Scroll (doors)' },
  view: (ctx) => (ctx.portrait ? { w: 3.5, h: 5.2, y: 0.22, elev: 0, fov: 26 } : { w: 6.4, h: 4.7, y: 0.22, elev: 0, fov: 26 }),
  duration: (from, to) => (to === 'formed' ? 2.2 : 1.0),
  setup(ctx) {
    const n = FG.n;
    const S = { inst: ctx.instanced('mini', 2 * n), coins: [] };
    const left = archSide(n, FG.w, FG.side);
    const rnd = rand(7);
    for (let side = 0; side < 2; side++) {
      for (let k = 0; k < n; k++) {
        const [x, y] = left[k];
        const sx = side ? -x : x;
        const ang = (side ? 0 : Math.PI) + (rnd() - 0.5) * 2.2;
        const start = new THREE.Vector3(Math.cos(ang) * 7.5, Math.sin(ang) * 5 + 0.3, -1.5 + rnd() * 4.5);
        const target = new THREE.Vector3(sx, y, 0);
        const mid = start.clone().lerp(target, 0.5);
        const ctrl = mid.add(new THREE.Vector3((rnd() - 0.5) * 3, 1.2 + rnd() * 2.2, 1.5 + rnd() * 2));
        const axis = new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize();
        S.coins.push({
          side, k, start, ctrl, target, axis,
          turns: 1 + Math.floor(rnd() * 2),
          delay: k * FG.stagger + side * 0.017 + rnd() * 0.05,
          // One rest pose for all (chrome flickers between black and white with random angles), with a
          // gentle sweep up the arch so the highlight travels from the floor to the tip.
          yaw: REST.gate.yaw + (side ? -1 : 1) * 0.03 * k,
        });
      }
    }
    S.big = slot(ctx, 'gate');
    return S;
  },
  pose(ctx, S, f) {
    const t = f.t, formed = f.to === 'formed';
    const p = clamp(f.p);
    const doors = smoother(0, 1, p);
    let busy = false;
    const q = new THREE.Quaternion(), pos = new THREE.Vector3(), hingeQ = new THREE.Quaternion();
    for (let i = 0; i < S.coins.length; i++) {
      const c = S.coins[i];
      // Flight parameter: 0 at the edge, 1 settled (the spring overshoots a little, which reads as arrival).
      let s;
      if (f.from === f.to) s = formed ? 1 : 0;
      else if (formed) {
        const u = t - c.delay;
        s = u <= 0 ? 0 : spring(u / FG.fly, 6.4, 0.74);
        if (u < FG.fly * 1.6) busy = true;
      } else {
        const u = t - c.delay * 0.5;
        s = 1 - smooth(0, 0.7, u) ** 2;
        if (u < 0.75) busy = true;
      }
      const sc = clamp(s);
      // Quadratic Bezier start -> ctrl -> target, extrapolated past the target for the overshoot.
      const a = 1 - sc;
      pos.set(0, 0, 0)
        .addScaledVector(c.start, a * a)
        .addScaledVector(c.ctrl, 2 * a * sc)
        .addScaledVector(c.target, sc * sc);
      if (s > 1) pos.addScaledVector(_v.subVectors(c.target, c.ctrl).normalize(), (s - 1) * 0.9);
      // Spin about a random axis that dies out on arrival, over a rest pose facing the camera.
      q.setFromAxisAngle(c.axis, (1 - s) * c.turns * TAU);
      q.multiply(eul(_q2, REST.gate.pitch, c.yaw, 0));
      // Doors: each half swings about a vertical hinge at its outer edge and slides out.
      const sign = c.side ? 1 : -1;
      const hx = sign * (FG.w + FG.hinge);
      hingeQ.setFromAxisAngle(AX.y, -sign * FG.swing * doors);
      _v2.set(pos.x - hx, pos.y, pos.z).applyQuaternion(hingeQ);
      pos.set(hx + _v2.x + sign * FG.out * doors, _v2.y, _v2.z);
      q.premultiply(hingeQ);
      S.inst.set(i, pos, q, s <= 0.001 ? 0 : FG.mini * (0.55 + 0.45 * sc));
    }
    S.inst.commit();
    // The big coin comes through the opening as the doors part.
    const b = smooth(0.08, 0.92, p);
    const bz = lerp(-3.2, 0, b);
    eul(_q2, REST.gate.pitch + 0.25 * (1 - b), REST.gate.yaw + 1.2 * (1 - b), 0);
    place(S.big.obj, 0, 0.12 + 0.18 * (1 - b), bz, _q2, b <= 0.001 ? 0 : 0.98 * smooth(0.0, 0.35, p));
    return busy;
  },
};

// ------------------------------------------------------------------ rain-stack
// ZEC coins drop one by one, bounce once and settle into a neat pile; setValue(n) sets the pile size
// (more coins fall in, extra ones lift away). Each landing ends with a small rim chatter; a coin pivots on
// its low edge, so its centre rises and it never cuts into the coin below.
const RS = { max: 14, g: 26, e: 0.14, h: 3.2, stagger: 0.17, first: 0.12 };
const rainStack = {
  title: 'Rain and stack',
  kind: 'scene',
  use: '"You\'re in" and dashboard income: coins fall, bounce once and stack; the pile follows an amount.',
  states: ['empty', 'stacked'],
  initial: 'stacked',
  prev: { stacked: 'empty', empty: 'stacked' },
  mark: 'zec',
  marks: ['zec'],
  value: { initial: 7, min: 0, max: RS.max, step: 1, label: 'Coins in the pile' },
  envRot: { pitch: 0, yaw: 0 },
  view: (ctx) => (ctx.portrait ? { w: 3.6, h: 3.9, y: 1.05, elev: 22 } : { w: 4.6, h: 3.3, y: 1.05, elev: 22 }),
  duration: (from, to) => (to === 'stacked' ? RS.first + RS.stagger * 7 + 1.2 : 0.8),
  setup(ctx) {
    const S = { inst: ctx.instanced('zec', RS.max), sh: ctx.shadows(1, ctx.scene, 0.85), coins: [] };
    ctx.add(S.sh.mesh);
    const rnd = rand(11);
    for (let i = 0; i < RS.max; i++) {
      S.coins.push({
        x: (rnd() - 0.5) * 0.08,
        z: (rnd() - 0.5) * 0.08,
        rot: rnd() * TAU,
        tiltAx: rnd() * TAU,
        tilt: 0.18 + rnd() * 0.22,
        dropAt: null,
        leaveAt: null,
      });
    }
    S.count = clamp(Math.round(ctx.stage.value), 0, RS.max);
    // plan(t0): drop the first `count` coins one after another from move time t0.
    S.plan = (t0) => {
      S.coins.forEach((c, i) => {
        c.dropAt = i < S.count ? t0 + RS.first + i * RS.stagger : null;
        c.leaveAt = null;
      });
    };
    if (ctx.stage.state === 'stacked') S.plan(0);
    return S;
  },
  onChange(ctx, S, from, to) {
    if (to === 'stacked') S.plan(0);
    else S.coins.forEach((c) => { c.leaveAt = c.dropAt != null ? 0 : null; });
  },
  onValue(ctx, S, old, v, stage) {
    const n = clamp(Math.round(v), 0, RS.max), o = S.count;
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
    const pos = new THREE.Vector3(), q = new THREE.Quaternion();
    const thick = 2 * HALF_T;
    let busy = false, top = -1;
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
        }
      }
      if (s > 0.001 && (c.leaveAt == null || f.t < c.leaveAt)) top = Math.max(top, i);
      q.setFromAxisAngle(_v.set(Math.cos(c.tiltAx), 0, Math.sin(c.tiltAx)), tilt);
      q.multiply(_q2.setFromAxisAngle(AX.y, c.rot + (d.tc < 0 ? d.tc * 1.4 : 0)));
      q.multiply(_q.setFromAxisAngle(AX.x, -Math.PI / 2));
      pos.set(c.x, y, c.z);
      S.inst.set(i, pos, q, s);
    }
    S.inst.commit();
    const base = S.coins[0];
    const on = base.dropAt == null ? 0 : smooth(-0.3, 0.05, (f.reduced ? 1e4 : f.t - base.dropAt) - Math.sqrt((2 * RS.h) / RS.g));
    S.sh.set(0, 0, 0.002, 0, 2.5, 2.5, 0, on * (top >= 0 ? 1 : 0));
    S.sh.commit();
    return busy;
  },
};

// ------------------------------------------------------------------ vault
// Kepil deal: the buyer's ZEC coin slides into a frosted glass vault, spins slowly on its edge while
// held, then slides to the seller (released) or back to the buyer (refunded). Before leaving the vault
// the spin is caught on a spring so the coin turns face-on first.
const VAULT = { xB: -2.35, xS: 2.35, s: 0.56, w: 1.6, h: 1.46, d: 1.34, spin: TAU / 5.5, rest: 0.3 };
const vaultX = (st) => (st === 'held' ? 0 : st === 'released' ? VAULT.xS : VAULT.xB);
const vault = {
  title: 'Vault',
  kind: 'scene',
  use: 'Kepil deal page, driven by the deal status: buyer -> held -> released or refunded.',
  states: ['buyer', 'held', 'released', 'refunded'],
  initial: 'held',
  prev: { buyer: 'buyer', held: 'buyer', released: 'held', refunded: 'held' },
  mark: 'zec',
  marks: ['zec'],
  view: (ctx) => (ctx.portrait ? { w: 6.0, h: 3.0, y: 0.6, elev: 14 } : { w: 6.5, h: 2.3, y: 0.62, elev: 12 }),
  duration: (from, to) => (from === 'held' && to !== 'held' ? 0.45 : 0) + 1.35 + (to === 'held' ? 1.6 : 0),
  frost: { blur: 0.9, passes: 1, clamp: 1.6 },
  setup(ctx) {
    const S = { c: slot(ctx, 'zec'), sh: ctx.shadows(1, ctx.scene, 0.7) };
    ctx.add(S.sh.mesh);
    S.glass = ctx.glass({ w: VAULT.w, h: VAULT.h, d: VAULT.d, r: 0.2, roughness: 0.36 });
    S.glass.position.set(0, VAULT.h / 2, 0);
    ctx.add(S.glass);
    S.line = ctx.add(ctx.path({ x0: VAULT.xB, x1: VAULT.xS, ticks: 2, width: 0.008, tickR: 0.034, fade: 0, depth: 0.3 }));
    S.yaw = VAULT.rest;
    S.x = VAULT.xB;
    return S;
  },
  onChange(ctx, S, from, to, memo) {
    memo.yaw = S.yaw;
    memo.x = S.x;
  },
  pose(ctx, S, f) {
    const { s, spin, rest } = VAULT;
    const t = f.t, same = f.from === f.to;
    const leaving = f.from === 'held' && f.to !== 'held' && !same;
    const xA = same ? vaultX(f.to) : f.memo.x ?? vaultX(f.from), xB = vaultX(f.to);
    const t0 = leaving ? 0.42 : 0;
    const u = t - t0;
    const k = same ? 1 : u <= 0 ? 0 : spring(u, 7.2, 0.8);
    const kv = same || u <= 0 ? 0 : springVel(u, 7.2, 0.8);
    const x = lerp(xA, xB, k);
    const vx = (xB - xA) * kv;
    let yaw = rest;
    if (leaving) {
      const y0 = f.memo.yaw ?? rest;
      const tgt = rest + Math.ceil((y0 - rest) / Math.PI + 0.2) * Math.PI;
      yaw = tgt + osc(y0 - tgt, spin, 9, 0.9, t);
    }
    if (f.to === 'held' && !f.reduced) {
      const us = t - (same ? 0 : 0.7), tau = 0.7;
      if (us > 0) yaw += spin * (us - tau * (1 - Math.exp(-us / tau)));
    }
    const lean = clamp(-vx * 0.05, -0.22, 0.22);
    eul(_q2, -0.06, yaw, lean);
    place(S.c.obj, x, rimHeight(Math.PI / 2, s), 0, _q2, s);
    S.sh.set(0, x, 0.002, 0, 2.15 * s, 0.5 * s + 1.6 * s * Math.abs(Math.sin(yaw)) * 0.5, yaw, 0.9);
    S.sh.commit();
    const lu = S.line.material.uniforms;
    lu.uHead.value = x;
    lu.uTail.value = VAULT.xB;
    S.yaw = yaw;
    S.x = x;
    const end = (leaving ? 0.42 : 0) + 1.35;
    return (!same && t < end) || (f.to === 'held' && !f.reduced);
  },
};

// ------------------------------------------------------------------ split
// The Kepil fee: a 1% chip comes out of the coin's rim (it travels inside the coin first, so it seems
// to split off), turns once and settles to the side. The coin recoils a little.
const SPLIT = { x: -0.45, yaw: 0.4, pitch: -0.3, chip: 0.3, to: new THREE.Vector3(1.85, -0.38, 0.35) };
const split = {
  title: 'Split',
  kind: 'scene',
  use: 'Kepil fee: one coin splits into the payment and a small 1% chip that slides to the side.',
  states: ['whole', 'split'],
  initial: 'split',
  prev: { split: 'whole', whole: 'split' },
  mark: 'zec',
  marks: ['zec'],
  view: (ctx) => (ctx.portrait ? { w: 3.7, h: 3.4, x: 0.55, elev: 6 } : { w: 4.4, h: 2.7, x: 0.55, elev: 6 }),
  duration: 1.4,
  setup(ctx) {
    return { big: slot(ctx, 'zec'), chip: slot(ctx, 'zec') };
  },
  pose(ctx, S, f) {
    const t = f.t, same = f.from === f.to;
    let k;
    if (f.to === 'split') k = same ? 1 : spring(t - 0.08, 6.2, 0.82);
    else k = same ? 0 : 1 - smoother(0, 0.6, t);
    const kc = clamp(k);
    // Path in the big coin's plane out through its rim, then to the rest spot.
    const qb = eul(new THREE.Quaternion(), SPLIT.pitch, SPLIT.yaw, 0);
    const P0 = _v.set(SPLIT.x, 0, 0);
    const P1 = new THREE.Vector3(1.45, -0.1, 0).applyQuaternion(qb).add(P0);
    const P2 = SPLIT.to;
    const a = 1 - kc;
    const pos = new THREE.Vector3().addScaledVector(P0, a * a).addScaledVector(P1, 2 * a * kc).addScaledVector(P2, kc * kc);
    if (k > 1) pos.addScaledVector(_v2.subVectors(P2, P1).normalize(), (k - 1) * 0.6);
    const qc = eul(new THREE.Quaternion(), SPLIT.pitch, SPLIT.yaw + TAU * (kc * kc * (3 - 2 * kc)) - 0.2 * kc, 0);
    place(S.chip.obj, pos.x, pos.y, pos.z, qc, SPLIT.chip);
    // Recoil: a short kick of the big coin's yaw as the chip leaves the rim.
    const kick = f.to === 'split' && !same ? osc(0, -0.5, 10, 0.5, Math.max(0, t - 0.28)) : 0;
    eul(_q2, SPLIT.pitch, SPLIT.yaw + kick, 0);
    place(S.big.obj, SPLIT.x - kick * 0.05, 0, 0, _q2, 1);
    return !same && t < 1.4;
  },
};

// ------------------------------------------------------------------ orbit
// Landing "three parts": three small chrome coins on tilted rings around the gate coin. Hover one
// (pick) and it glides to the front of its ring and grows; the others keep going.
const ORB = [
  { r: 1.75, tilt: 0.0, lean: 0.36, period: 18, phase: 0.3 },
  { r: 2.1, tilt: 0.5, lean: 0.34, period: 23, phase: 2.4 },
  { r: 2.45, tilt: -0.5, lean: 0.32, period: 28, phase: 4.4 },
];
const orbit = {
  title: 'Orbit',
  kind: 'scene',
  use: 'Landing "three parts": three coins orbit the gate coin; hover one to bring it to the front.',
  states: ['orbit'],
  initial: 'orbit',
  prev: {},
  mark: 'gate',
  marks: ['gate'],
  view: (ctx) => (ctx.portrait ? { w: 5.4, h: 5.6, elev: 8 } : { w: 6.0, h: 4.4, elev: 8 }),
  duration: 3,
  setup(ctx) {
    const S = { big: slot(ctx, 'gate'), inst: ctx.instanced('mini', 3), rings: [], w: [0, 0, 0], pts: [] };
    for (const o of ORB) {
      const q = eul(new THREE.Quaternion(), o.lean, 0, o.tilt, 'ZXY');
      const ring = ctx.ring(o.r, 0.13);
      ring.quaternion.copy(q).multiply(_q.setFromAxisAngle(AX.x, Math.PI / 2));
      ctx.add(ring);
      let best = 0, bz = -Infinity;
      for (let i = 0; i < 256; i++) {
        const a = (i / 256) * TAU;
        const z = _v.set(o.r * Math.cos(a), 0, o.r * Math.sin(a)).applyQuaternion(q).z;
        if (z > bz) { bz = z; best = a; }
      }
      S.rings.push({ q, front: best, ring });
    }
    return S;
  },
  pick(ctx, S, x, y) {
    let hit = null, bd = Infinity;
    for (let i = 0; i < 3; i++) {
      const p = S.pts[i];
      if (!p) continue;
      _v.copy(p).project(ctx.camera);
      const sx = ((_v.x + 1) / 2) * ctx.cssW, sy = ((1 - _v.y) / 2) * ctx.cssH;
      const d = Math.hypot(sx - x, sy - y);
      const rpx = (0.3 / ctx.wpp) * 1.6 + 12;
      if (d < rpx && d < bd) { bd = d; hit = i; }
    }
    return hit;
  },
  pose(ctx, S, f) {
    const clock = f.reduced ? 0 : f.clock;
    let busy = !f.reduced;
    const q = new THREE.Quaternion();
    for (let i = 0; i < 3; i++) {
      const o = ORB[i], rg = S.rings[i];
      const tgt = f.focus === i ? 1 : 0;
      S.w[i] = f.reduced ? tgt : S.w[i] + (tgt - S.w[i]) * (1 - Math.exp(-f.dt * 5));
      if (Math.abs(S.w[i] - tgt) > 1e-3) busy = true;
      const free = o.phase + (TAU / o.period) * clock;
      let d = (rg.front - free) % TAU;
      if (d > Math.PI) d -= TAU;
      if (d < -Math.PI) d += TAU;
      const w = smooth(0, 1, S.w[i]);
      const a = free + d * w;
      const p = new THREE.Vector3(o.r * Math.cos(a), 0, o.r * Math.sin(a)).applyQuaternion(rg.q);
      S.pts[i] = p;
      eul(q, REST.gate.pitch, REST.gate.yaw + 0.25 * Math.sin(a) * (1 - w), 0);
      S.inst.set(i, p, q, 0.3 * (1 + 0.32 * w));
    }
    S.inst.commit();
    const yaw = f.reduced ? 0.22 : 0.22 + 0.16 * Math.sin((clock * TAU) / 11);
    eul(_q2, -0.1, yaw, 0);
    place(S.big.obj, 0, 0, 0, _q2, 1);
    return busy;
  },
};

// ------------------------------------------------------------------ counter
// Esep totals: a row of coins, each carrying a digit, flips one after another like a split-flap until it
// lands on the figure. A flip turns the coin half a turn about its horizontal axis (top toward you); each
// face shows the next digit as it comes round. The last flap slaps past the stop and settles.
const CNT = { max: 7, s: 0.44, gap: 1.0, group: 0.28, delay: 0.1 };
function digitAtlas(ctx) {
  const c = document.createElement('canvas');
  const cell = 128;
  c.width = cell * 10;
  c.height = cell;
  const g = c.getContext('2d');
  const tex = new THREE.CanvasTexture(c);
  const draw = () => {
    let fam = 'system-ui, sans-serif';
    try { fam = getComputedStyle(ctx.stage.canvas).fontFamily || fam; } catch { /* default */ }
    g.clearRect(0, 0, c.width, c.height);
    g.fillStyle = '#fff';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `600 ${cell * 0.74}px ${fam}`;
    for (let d = 0; d < 10; d++) g.fillText(String(d), cell * d + cell / 2, cell * 0.54);
    tex.needsUpdate = true;
    ctx.stage.dirty = true;
  };
  draw();
  document.fonts?.ready?.then(() => { draw(); ctx.stage.wake?.(); });
  tex.anisotropy = 4;
  return tex;
}
const counter = {
  title: 'Counter',
  kind: 'scene',
  use: 'Esep totals: a row of coins flips like a split-flap and lands on the figure.',
  states: ['shown'],
  initial: 'shown',
  prev: { shown: 'shown' },
  replayOnSame: false,
  mark: 'gate',
  marks: ['gate', 'zec'],
  value: { initial: 12450, min: 0, max: 9999999, step: 1, label: 'Figure' },
  // A long lens (fov 12): every coin in the row sees the same part of the studio, so the chrome reads
  // the same on all of them instead of flickering black and white across the row.
  // Both boxes hold the widest row (7 coins and two group gaps = 7.44 units) with air, so a long figure never clips.
  view: (ctx) => (ctx.portrait ? { w: 8.3, h: 2.6, elev: 5, fov: 12 } : { w: 8.3, h: 2.0, elev: 5, fov: 12 }),
  duration: 2.4,
  setup(ctx) {
    const M = ctx.materials;
    const S = { coins: [], atlas: ctx.own(digitAtlas(ctx)), from: '0', to: String(Math.round(ctx.stage.value)), at: 0 };
    const plane = ctx.own(new THREE.PlaneGeometry(1.34, 1.34));
    const back = ctx.own(plane.clone().rotateX(Math.PI));
    plane.translate(0, 0, HALF_T + 0.004);
    back.translate(0, 0, -(HALF_T + 0.004));
    const mk = () => {
      const tex = ctx.own(S.atlas.clone());
      tex.repeat.set(0.1, 1);
      // Satin numerals with a faint enamel fill (emissive), so they read even where the field mirrors black.
      const m = new THREE.MeshPhysicalMaterial({ color: 0xf2f2f2, metalness: 1, roughness: 0.55, alphaMap: tex, transparent: true, depthWrite: false });
      m.emissive.setRGB(0.1, 0.1, 0.1, THREE.LinearSRGBColorSpace);
      ctx.own(m);
      return m;
    };
    for (let i = 0; i < CNT.max; i++) {
      const obj = new THREE.Group();
      const disc = new THREE.Mesh(ctx.geometries.blank(), M.mirror);
      obj.add(disc);
      const fm = mk(), bm = mk();
      const front = new THREE.Mesh(plane, fm), backM = new THREE.Mesh(back, bm);
      front.renderOrder = 2;
      backM.renderOrder = 2;
      obj.add(front, backM);
      ctx.add(obj);
      S.coins.push({ obj, disc, fm, bm });
    }
    counter.setMark(ctx, S, ctx.mark);
    S.from = '0'.repeat(S.to.length);
    return S;
  },
  setMark(ctx, S, m) {
    const M = ctx.materials;
    const gold = m === 'zec';
    for (const c of S.coins) {
      c.disc.material = gold ? M.gold : M.mirror;
      for (const dm of [c.fm, c.bm]) {
        dm.color.copy(gold ? M.goldSatin.color : M.satin.color);
        dm.roughness = gold ? 0.42 : 0.55;
        if (gold) dm.emissive.setRGB(0.12, 0.07, 0.01, THREE.LinearSRGBColorSpace);
        else dm.emissive.setRGB(0.1, 0.1, 0.1, THREE.LinearSRGBColorSpace);
      }
    }
  },
  onValue(ctx, S, old, v, stage) {
    S.from = S.shown ?? S.to;
    S.to = String(Math.max(0, Math.round(v)));
    S.at = moveTime(stage);
  },
  onChange(ctx, S) {
    S.from = '0'.repeat(S.to.length);
    S.at = 0;
  },
  pose(ctx, S, f) {
    const to = S.to, L = Math.min(to.length, CNT.max);
    const from = S.from.padStart(L, '0').slice(-L);
    // Layout centred, with a gap between groups of three from the right.
    const xs = [];
    let x = 0;
    for (let i = 0; i < L; i++) {
      if (i > 0 && (L - i) % 3 === 0) x += CNT.group;
      xs.push(x);
      x += CNT.gap;
    }
    const mid = (xs[0] + xs[L - 1]) / 2;
    let busy = false;
    const shown = [];
    for (let i = 0; i < CNT.max; i++) {
      const c = S.coins[i];
      if (i >= L) { c.obj.visible = false; continue; }
      c.obj.visible = true;
      const d0 = +from[i], d1 = +to[to.length - L + i];
      const n = (d1 - d0 + 10) % 10;
      const T = 0.32 + 0.075 * n;
      const u = f.reduced ? 1e4 : f.t - S.at - i * CNT.delay;
      let th, k;
      if (n === 0 || u >= 1e3) { th = n * Math.PI; k = n; }
      else if (u <= 0) { th = 0; k = 0; busy = true; }
      else if (u < T) {
        const r = u / T;
        th = n * Math.PI * r * (1.6 - 0.6 * r);
        k = Math.floor(th / Math.PI);
        busy = true;
      } else {
        const vLand = (n * Math.PI * 0.4) / T;
        th = n * Math.PI + osc(0, vLand, 26, 0.5, u - T);
        k = n;
        if (u < T + 0.6) busy = true;
      }
      k = clamp(k, 0, n);
      // During flip k -> k+1 the front shows the even step and the back the odd one.
      const lo = Math.min(k, Math.max(n - 1, 0)), hi = Math.min(lo + 1, n);
      const even = lo % 2 === 0 ? lo : hi, odd = lo % 2 === 0 ? hi : lo;
      const dFront = (d0 + even) % 10, dBack = (d0 + odd) % 10;
      c.fm.alphaMap.offset.x = dFront / 10;
      c.bm.alphaMap.offset.x = dBack / 10;
      shown.push(n === 0 || u >= T ? d1 : (d0 + Math.round(th / Math.PI)) % 10);
      eul(_q2, -0.1 + th, 0.16, 0, 'YXZ');
      place(c.obj, xs[i] - mid, 0, 0, _q2, CNT.s);
    }
    S.shown = shown.join('');
    return busy;
  },
};

// ------------------------------------------------------------------ shield
// /start explainer: a coin rolls along a visible line, goes behind a frosted glass pane and the line it
// travelled fades out behind it: past the pane there is no trail to follow.
const SH = { x0: -3.0, x1: 3.0, s: 0.52, xA: -2.5, xB: 1.55, pane: { x: 1.45, w: 2.2, h: 1.8, d: 0.32, z: 0.95 }, T: 2.3 };
const shield = {
  title: 'Shield',
  kind: 'scene',
  use: '/start explainer: the coin travels a visible line into frosted glass, and its path disappears.',
  states: ['public', 'shielded'],
  initial: 'shielded',
  prev: { shielded: 'public', public: 'shielded' },
  mark: 'zec',
  marks: ['zec', 'gate'],
  view: (ctx) => (ctx.portrait ? { w: 6.6, h: 3.6, x: -0.2, y: 0.75, elev: 16 } : { w: 7.0, h: 2.7, x: -0.25, y: 0.8, elev: 15 }),
  envRot: { pitch: -0.45, yaw: Math.PI },
  duration: SH.T + 0.9,
  frost: { blur: 1.2, passes: 2, clamp: 1.6 },
  setup(ctx) {
    const S = { c: slot(ctx, ctx.mark), sh: ctx.shadows(1, ctx.scene, 0.7) };
    ctx.add(S.sh.mesh);
    const P = SH.pane;
    S.pane = ctx.glass({ w: P.w, h: P.h, d: P.d, r: 0.12, roughness: 0.42 });
    S.pane.position.set(P.x, P.h / 2, P.z);
    ctx.add(S.pane);
    S.line = ctx.add(ctx.path({ x0: SH.x0, x1: P.x - P.w / 2 + 0.05, width: 0.009, fade: 0.35, ticks: 0 }));
    return S;
  },
  setMark(ctx, S, m) { swap(ctx, S, 'c', m); },
  pose(ctx, S, f) {
    const t = f.t, same = f.from === f.to;
    const xa = f.from === 'shielded' ? SH.xB : SH.xA, xb = f.to === 'shielded' ? SH.xB : SH.xA;
    const k = same ? 1 : smoother(0, SH.T, t);
    const x = lerp(xa, xb, k);
    _q2.setFromAxisAngle(AX.y, 0.2);
    _q2.multiply(_q.setFromAxisAngle(AX.z, -(x - SH.xA) / (R * SH.s)));
    place(S.c.obj, x, rimHeight(Math.PI / 2, SH.s), 0, _q2, SH.s);
    S.sh.set(0, x, 0.002, 0, 2.2 * SH.s, 0.42 * SH.s, 0.2, 0.9);
    S.sh.commit();
    // The line: bright behind the coin while it is in the open; once the coin is behind the pane the
    // whole visible path fades out.
    const edge = SH.pane.x - SH.pane.w / 2;
    const hidden = f.to === 'shielded' ? smooth(edge - 0.2, edge + 0.9, x) : 0;
    const u = S.line.material.uniforms;
    u.uHead.value = Math.min(x, edge);
    u.uTail.value = SH.x0;
    u.uTrail.value = 0.55 * (1 - hidden);
    u.uAhead.value = 0.16 * (1 - hidden * 0.75);
    return !same && t < SH.T + 0.2;
  },
};

export const DEFS = {
  flip,
  'edge-spin': edgeSpin,
  'edge-roll': edgeRoll,
  slide,
  pop,
  'form-gate': formGate,
  'rain-stack': rainStack,
  vault,
  split,
  orbit,
  counter,
  shield,
};

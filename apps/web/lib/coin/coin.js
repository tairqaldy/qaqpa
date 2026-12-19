/*
  coin.js: the Qaqpa coin as a live three.js object.

  Copied from brand/motion/web/coin.js (keep the two in step). In the web app
  use components/coin/coin.tsx rather than calling this directly.

  One import, one call per canvas:

    import { createCoin } from './coin.js';
    const coin = createCoin(canvas, { mark: 'gate', size: 96, state: 'waiting' });
    coin.setState('seen');       // 'waiting' | 'seen' | 'confirmed'
    coin.setMark('q');           // 'gate' (B-10) | 'q' (C-2) | 'zec' (gold Zcash coin)
    coin.dispose();

  The coin is built in code, so the gate leaves can move:
  - body: a 40 mm x 3.4 mm disc with a 1.15 mm rounded edge, mirror chrome
    (roughness 0.05). For the gate it is two halves that swing on hinges at
    the rim; for the Q it is one disc with a lit doorway recess on each face.
  - mark: 74% of the diameter, raised 0.6 mm, satin chrome (roughness 0.3),
    on both faces (the back copy turned so it reads correctly from behind).
  - light: an emissive core seen through the slit and doorway, a soft flood
    in front and a halo behind, plus one point light when the gate opens.
  Proportions follow brand/3d/notes.md; shapes are ported from
  brand/explore/gate/B-10.svg and brand/explore/monogram/C-2.svg.

  Sizes up to 64 px (or { shared: true }) render through ONE shared WebGL
  context and are copied into a 2D canvas, so a page can have many small
  spinners without running out of WebGL contexts.

  The 'zec' mark is the gold ZEC coin: the official Zcash brandmark (a disc
  with the Z and its two stems knocked out) as a 0.6 mm raised plateau on a
  polished gold coin. It shows coin amounts and is never the Qaqpa logo.
  The builders (geometry, materials, rigs, renderer, environment) are exported
  for stage.js, which plays the multi-coin scenes.
*/
import * as THREE from 'three';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import { toCreasedNormals, mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// ------------------------------------------------------------------ sizes
// 1 unit = 20 mm, so the coin radius is 1 (same as coin.glb).
const MM = 1 / 20;
const R = 1;
const HALF_T = 1.7 * MM;       // 3.4 mm thick
const EDGE_R = 1.15 * MM;      // rounded rim
const RELIEF = 0.6 * MM;       // raised mark
const MARK_BEVEL = 0.12 * MM;  // rounded shoulder on the mark, catches light
const EMBED = MARK_BEVEL;      // the mark's base sinks this far into the face
const RECESS = 1.2 * MM;       // depth of the Q's lit doorway on each face
const EXTENT = 0.74;           // mark half-width as a fraction of the radius

/** Coin dimensions in scene units (1 unit = 20 mm, radius 1). */
export const COIN = { MM, R, HALF_T, EDGE_R, RELIEF, EXTENT };

// ------------------------------------------------------------------ motion
// Exported so the page (and Amina) can read the real numbers.
export const TIMING = {
  turnHero: 12,        // s per full turn, landing hero
  turnLoader: 4.8,     // s per full turn, loaders (96 px)
  turnSmall: 3.6,      // s per full turn, 48 and 24 px
  seenSpeed: 0.45,     // turn speed while the payment is seen (x waiting)
  pulse: 2.6,          // s per glow pulse while seen
  faceOn: 0.55,        // s, critically damped turn to face-on
  gateOpenDeg: 62,     // how far each gate leaf swings
  springOmega: 9,      // rad/s, the one spring (zeta 0.7, about 4.6% overshoot)
  springZeta: 0.7,
  lightPeak: 0.5,      // s after the gate starts: light at its brightest
  lightSettle: 1.8,    // s: light has settled to 70%
  close: 0.35,         // s, back to waiting (ease-out)
  ui: 180,             // ms, ease-out cubic-bezier(0.2, 0.8, 0.2, 1) for text and chips
};

const ENV_YAW = -Math.PI / 2;  // turns studio-env.hdr so a face-on coin shows the bright band over black
const ENV_PITCH = 0.0;

// ------------------------------------------------------------------ marks
// B-10 "coin gate" (viewBox 512, centre 256): two leaves of radius 192 around a
// pointed doorway (arcs of radius 144 centred at x = 256 +- 72, y = 330), with a
// 14-unit slit up to the rim. Ported to coin units, y up.
const SB = EXTENT / 192;
const GATE = (() => {
  const g = 7 * SB, a = 72 * SB, floor = -178 * SB, spring = -74 * SB, r = 144 * SB, outer = 192 * SB;
  const tip = spring + Math.sqrt(r * r - (a + g) ** 2);
  return { g, a, floor, spring, r, outer, tip, doorX: 0, doorY: (floor + tip) / 2 };
})();

// C-2 "coin Q": translate(256 256) scale(.92) translate(-22 0) of a disc r 168
// with a round-arched doorway (x +-88, floor y 90, arch r 88 at y -8) and a
// tail rect (x 64..212, y 90..146). Its extent is +-174.8 units.
const SQ = EXTENT / 174.8;
const QM = (() => {
  const k = 0.92 * SQ;
  const cx = -22 * k, R0 = 168 * k;
  const x0 = (-88 - 22) * k, x1 = (88 - 22) * k, floor = -90 * k, spring = 8 * k, r = 88 * k;
  const tx0 = (64 - 22) * k, tx1 = (212 - 22) * k, ty0 = -90 * k, ty1 = -146 * k;
  return { cx, R0, x0, x1, floor, spring, r, tx0, tx1, ty0, ty1, doorX: cx, doorY: (floor + spring + r) / 2 };
})();

// Zcash brandmark: a disc with the Z knocked out. Traced from the official
// "Brandmark Yellow" SVG (viewBox 1080, disc r 270 at 540,540); the same outline
// is simple-icons' zcash.svg in a 24 grid (disc r 12 at 12,12), used here.
// The Z: two 2.01-wide stems, bars 1.83 tall at the outer end and 2.42 at the
// diagonal end, point-symmetric. y down in the SVG.
const ZEC_Z = [
  [10.992, 4.418], [13.006, 4.418], [13.006, 6.432], [16.281, 6.430], [16.281, 8.256],
  [11.201, 15.145], [16.281, 15.145], [16.281, 17.568], [13.006, 17.568], [13.006, 19.574],
  [10.994, 19.574], [10.994, 17.568], [7.72, 17.568], [7.72, 15.742], [12.794, 8.854],
  [7.719, 8.854], [7.719, 6.432], [10.992, 6.432],
];

// ------------------------------------------------------------------ helpers
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const approach = (cur, tgt, dt, rate) => cur + (tgt - cur) * (1 - Math.exp(-dt * rate));

/** Damped spring 0 -> 1 (the same character as --ease-spring in tokens.css). */
export function gateSpring(t, omega = TIMING.springOmega, zeta = TIMING.springZeta) {
  if (t <= 0) return 0;
  const wd = omega * Math.sqrt(1 - zeta * zeta);
  return 1 - Math.exp(-zeta * omega * t) * (Math.cos(wd * t) + (zeta * omega / wd) * Math.sin(wd * t));
}

function arc(cx, cy, r, a0, a1, n, out = []) {
  for (let i = 0; i <= n; i++) {
    const a = a0 + (a1 - a0) * (i / n);
    out.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
  }
  return out;
}

function dedupe(pts, closed = true) {
  const out = [];
  for (const p of pts) {
    const q = out[out.length - 1];
    if (!q || Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-6) out.push(p);
  }
  if (closed && out.length > 2) {
    const f = out[0], l = out[out.length - 1];
    if (Math.hypot(f[0] - l[0], f[1] - l[1]) < 1e-6) out.pop();
  }
  return out;
}

function halfThickness(rho) {
  const inner = R - EDGE_R;
  if (rho <= inner) return HALF_T;
  const d = Math.min(rho - inner, EDGE_R);
  return HALF_T - EDGE_R + Math.sqrt(Math.max(EDGE_R * EDGE_R - d * d, 0));
}

// ------------------------------------------------------------------ geometry
/** Rounded-edge disc (or a sector of it) turned about +Z, analytic normals. */
function latheGeometry(phi0, phi1, nSeg) {
  const inner = R - EDGE_R, zc = HALF_T - EDGE_R, arcN = 12;
  const prof = [];
  for (const r of [0, 0.3, 0.55, 0.75, 0.88]) prof.push([r, HALF_T, 0, 1]);
  for (let i = 0; i <= arcN; i++) {
    const a = (Math.PI / 2) * (1 - i / arcN);
    prof.push([inner + EDGE_R * Math.cos(a), zc + EDGE_R * Math.sin(a), Math.cos(a), Math.sin(a)]);
  }
  for (let i = 0; i <= arcN; i++) {
    const a = -(Math.PI / 2) * (i / arcN);
    prof.push([inner + EDGE_R * Math.cos(a), -zc + EDGE_R * Math.sin(a), Math.cos(a), Math.sin(a)]);
  }
  for (const r of [0.88, 0.75, 0.55, 0.3, 0]) prof.push([r, -HALF_T, 0, -1]);

  const pos = [], nor = [], idx = [];
  const cols = nSeg + 1;
  for (const [r, z, nr, nz] of prof) {
    for (let i = 0; i <= nSeg; i++) {
      const ph = phi0 + (phi1 - phi0) * (i / nSeg);
      const c = Math.cos(ph), s = Math.sin(ph);
      pos.push(r * c, r * s, z);
      nor.push(nr * c, nr * s, nz);
    }
  }
  for (let j = 0; j < prof.length - 1; j++) {
    for (let i = 0; i < nSeg; i++) {
      const a = j * cols + i, b = (j + 1) * cols + i, c = a + 1, d = b + 1;
      idx.push(a, b, c, c, b, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setIndex(idx);
  return geo;
}

/** Vertical walls along a 2D path; normals point to the left of the travel direction. */
function wallGeometry(path, zRange, closed, creaseDeg = 35) {
  const n = path.length, segs = closed ? n : n - 1;
  const segN = [];
  for (let k = 0; k < segs; k++) {
    const p = path[k], q = path[(k + 1) % n];
    const dx = q[0] - p[0], dy = q[1] - p[1], L = Math.hypot(dx, dy);
    segN.push([-dy / L, dx / L]);
  }
  const cosC = Math.cos((creaseDeg * Math.PI) / 180);
  const blend = (a, b) => {
    if (!b) return a;
    if (a[0] * b[0] + a[1] * b[1] < cosC) return a;
    const x = a[0] + b[0], y = a[1] + b[1], L = Math.hypot(x, y);
    return [x / L, y / L];
  };
  const pos = [], nor = [], idx = [];
  for (let k = 0; k < segs; k++) {
    const p0 = path[k], p1 = path[(k + 1) % n];
    const prev = k > 0 || closed ? segN[(k - 1 + segs) % segs] : null;
    const next = k < segs - 1 || closed ? segN[(k + 1) % segs] : null;
    const n0 = blend(segN[k], prev), n1 = blend(segN[k], next);
    const [b0, t0] = zRange(p0), [b1, t1] = zRange(p1);
    const base = pos.length / 3;
    pos.push(p0[0], p0[1], b0, p0[0], p0[1], t0, p1[0], p1[1], b1, p1[0], p1[1], t1);
    nor.push(n0[0], n0[1], 0, n0[0], n0[1], 0, n1[0], n1[1], 0, n1[0], n1[1], 0);
    idx.push(base, base + 1, base + 2, base + 2, base + 1, base + 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setIndex(idx);
  return geo;
}

/** Raised mark: extruded outline with a rounded shoulder, sitting on the +Z face. */
function reliefGeometry(contour, holes = []) {
  const shape = new THREE.Shape(contour.map(([x, y]) => new THREE.Vector2(x, y)));
  for (const h of holes) shape.holes.push(new THREE.Path(h.map(([x, y]) => new THREE.Vector2(x, y))));
  const total = RELIEF + EMBED;
  let geo = new THREE.ExtrudeGeometry(shape, {
    depth: total - 2 * MARK_BEVEL,
    bevelEnabled: true,
    bevelThickness: MARK_BEVEL,
    bevelSize: MARK_BEVEL,
    bevelOffset: -MARK_BEVEL, // keeps the silhouette exactly on the outline
    bevelSegments: 3,
    curveSegments: 1,
  });
  geo.deleteAttribute('uv');
  geo.translate(0, 0, HALF_T - EMBED + MARK_BEVEL);
  geo = toCreasedNormals(geo, (40 * Math.PI) / 180);
  flattenCaps(geo);
  return geo;
}

/** Flat faces keep exactly flat normals (the cap has no inner vertices, so
    averaged edge normals would streak across it). */
function flattenCaps(geo) {
  const p = geo.attributes.position.array, n = geo.attributes.normal.array;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < p.length; i += 9) {
    a.set(p[i], p[i + 1], p[i + 2]);
    b.set(p[i + 3], p[i + 4], p[i + 5]).sub(a);
    c.set(p[i + 6], p[i + 7], p[i + 8]).sub(a);
    b.cross(c);
    if (b.lengthSq() < 1e-14) continue;
    b.normalize();
    if (Math.abs(b.z) > 0.9999) for (let k = 0; k < 9; k += 3) { n[i + k] = 0; n[i + k + 1] = 0; n[i + k + 2] = Math.sign(b.z); }
  }
  geo.attributes.normal.needsUpdate = true;
}

function seamSamples(yA, yB) {
  const g = GATE.g, ys = [];
  for (let i = 0; i <= 6; i++) ys.push(yA + (yB - yA) * (i / 6));
  for (let i = 0; i <= 18; i++) {
    const rho = R - EDGE_R + EDGE_R * Math.sin((Math.PI / 2) * (i / 18));
    const y = Math.sqrt(Math.max(rho * rho - g * g, 0));
    for (const s of [y, -y]) if ((s - yA) * (s - yB) <= 0) ys.push(s);
  }
  ys.sort((p, q) => (yB > yA ? p - q : q - p));
  return ys;
}

const GEO = {};
function gateGeometry() {
  if (GEO.gate) return GEO.gate;
  const { g, a, floor, spring, r, outer, tip } = GATE;
  // Left leaf of the mark.
  const leaf = [];
  const top = Math.atan2(Math.sqrt(outer * outer - g * g), -g);
  const bot = Math.atan2(floor, -a) + Math.PI * 2;
  arc(0, 0, outer, top, bot, 128, leaf);
  const aTip = Math.atan2(tip - spring, -g - a);
  arc(a, spring, r, Math.PI, aTip, 56, leaf);
  // Cut line of the left half of the body: slit, arch, doorway side, floor, slit.
  const yTop = Math.sqrt(R * R - g * g);
  const cut = [];
  for (const y of seamSamples(yTop, tip)) cut.push([-g, y]);
  arc(a, spring, r, aTip, Math.PI, 56, cut);
  cut.push([-a, floor], [-g, floor]);
  for (const y of seamSamples(floor, -yTop)) cut.push([-g, y]);
  const through = ([x, y]) => { const h = halfThickness(Math.hypot(x, y)); return [-h, h]; };
  GEO.gate = {
    body: latheGeometry(Math.PI / 2, (3 * Math.PI) / 2, 128),
    walls: wallGeometry(dedupe(cut, false), through, false),
    leaf: reliefGeometry(dedupe(leaf)),
    core: new THREE.PlaneGeometry(2, 2),
  };
  return GEO.gate;
}

function qGeometry() {
  if (GEO.q) return GEO.q;
  const { cx, R0, x0, x1, floor, spring, r, tx1, ty0, ty1 } = QM;
  // Outline: disc united with the tail.
  const yA = ty0, yB = ty1;
  const xA = cx + Math.sqrt(R0 * R0 - yA * yA), xB = cx + Math.sqrt(R0 * R0 - yB * yB);
  const aA = Math.atan2(yA, xA - cx), aB = Math.atan2(yB, xB - cx) + Math.PI * 2;
  const outline = arc(cx, 0, R0, aA, aB, 180);
  outline.push([tx1, ty1], [tx1, ty0]);
  // Doorway, counter-clockwise: floor, right side, arch, left side.
  const door = [[x0, floor], [x1, floor]];
  arc(cx, spring, r, 0, Math.PI, 64, door);
  const doorPath = dedupe(door);
  const recess = () => [HALF_T - RECESS, HALF_T + 0.0005];
  const w = x1 - x0 + 0.08, h = spring + r - floor + 0.08;
  const floorGeo = new THREE.PlaneGeometry(w, h);
  floorGeo.translate(cx, (floor + spring + r) / 2, HALF_T - RECESS);
  GEO.q = {
    body: latheGeometry(0, Math.PI * 2, 192),
    walls: wallGeometry(doorPath, recess, true),
    relief: reliefGeometry(dedupe(outline), [doorPath]),
    floor: floorGeo,
  };
  return GEO.q;
}

function zecGeometry() {
  if (GEO.zec) return GEO.zec;
  const k = EXTENT / 12;
  const z = ZEC_Z.map(([x, y]) => [(x - 12) * k, -(y - 12) * k]);
  const disc = dedupe(arc(0, 0, EXTENT, 0, Math.PI * 2, 160));
  const relief = reliefGeometry(disc, [z]);
  const back = relief.clone();
  back.rotateY(Math.PI); // reads correctly from behind
  const body = latheGeometry(0, Math.PI * 2, 192).toNonIndexed();
  GEO.zec = {
    body: latheGeometry(0, Math.PI * 2, 192),
    relief,
    reliefBack: back,
    /** Body + both reliefs in one geometry with groups [body, relief, relief]: one draw per instance batch. */
    merged: mergeGeometries([body, relief, back], true),
    z,
  };
  return GEO.zec;
}

/** Plain disc (no mark), for small coins in scenes and digit coins; fewer segments for tiny coins. */
function blankGeometry(nSeg = 128) {
  const key = `blank${nSeg}`;
  if (!GEO[key]) GEO[key] = latheGeometry(0, Math.PI * 2, nSeg);
  return GEO[key];
}

/** Geometry builders, shared by every coin and stage (do not dispose). */
export const geometries = {
  gate: () => gateGeometry(),
  q: () => qGeometry(),
  zec: () => zecGeometry(),
  blank: (nSeg) => blankGeometry(nSeg),
};

// ------------------------------------------------------------------ shaders
const f6 = (x) => x.toFixed(6);
const SD_BOX = 'float sdBox(vec2 p, vec2 c, vec2 h) { vec2 d = abs(p - c) - h; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0); }\n';
function doorGLSL(mark) {
  if (mark === 'gate') {
    const { a, floor, spring, r, g } = GATE;
    return `${SD_BOX}#define SLIT_G ${f6(g)}
#define DOOR_Y0 ${f6(floor)}
#define DOOR_Y1 ${f6(GATE.tip)}
float doorD(vec2 p) {
  float dr = sdBox(p, vec2(0.0, ${f6((floor + spring) / 2)}), vec2(${f6(a)}, ${f6((spring - floor) / 2)}));
  float d1 = length(p - vec2(${f6(a)}, ${f6(spring)})) - ${f6(r)};
  float d2 = length(p - vec2(${f6(-a)}, ${f6(spring)})) - ${f6(r)};
  // The arch is clamped halfway down the rectangle, not at the spring line, so
  // the union has no seam inside the doorway (the shape itself is unchanged).
  return min(dr, max(max(d1, d2), ${f6((floor + spring) / 2)} - p.y));
}\n`;
  }
  const { cx, floor, spring, r } = QM;
  return `${SD_BOX}#define DOOR_Y0 ${f6(floor)}
#define DOOR_Y1 ${f6(spring + r)}
float doorD(vec2 p) {
  float dr = sdBox(p, vec2(${f6(cx)}, ${f6((floor + spring) / 2)}), vec2(${f6(r)}, ${f6((spring - floor) / 2)}));
  return min(dr, max(length(p - vec2(${f6(cx)}, ${f6(spring)})) - ${f6(r)}, ${f6((floor + spring) / 2)} - p.y));
}\n`;
}

const GLOW_VS = `varying vec2 vXY;
void main() { vXY = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

const GLOW_FS = `uniform float uCore; uniform float uHalo; uniform float uSlit; uniform float uBase;
varying vec2 vXY;
void main() {
  float d = doorD(vXY);
  float inside = 1.0 - smoothstep(-0.006, 0.006, d - DILATE);
  float od = max(d, 0.0);
  float halo = exp(-od * HALO_K) * (1.0 - smoothstep(0.2, 0.9, od));
  // Light is brightest at the top of the doorway and a little softer at its edges.
  float lift = mix(0.62, 1.0, smoothstep(DOOR_Y0, DOOR_Y1, vXY.y));
  float edge = mix(0.82, 1.0, smoothstep(0.0, 0.07, -d));
  float v = inside * uCore * lift * edge + halo * uHalo;
#ifdef SLIT
  float ds = sdBox(vXY, vec2(0.0), vec2(SLIT_G + 0.012, 1.2));
  v += (1.0 - smoothstep(-0.004, 0.008, ds)) * uSlit;
#endif
  v *= 1.0 - smoothstep(0.84, 0.95, length(vXY));
#ifdef GLOW_SOLID
  gl_FragColor = vec4(vec3(uBase + v), 1.0);
#else
  gl_FragColor = vec4(vec3(v), clamp(v, 0.0, 1.0));
#endif
}`;

function glowMaterial(mark, { opaque = false, depthTest = true, dilate = 0.04, haloK = 7.0, slit = false } = {}) {
  const defines = { DILATE: f6(dilate), HALO_K: f6(haloK) };
  if (opaque) defines.GLOW_SOLID = 1;
  if (slit) defines.SLIT = 1;
  return new THREE.ShaderMaterial({
    uniforms: { uCore: { value: 0 }, uHalo: { value: 0 }, uSlit: { value: 0 }, uBase: { value: 0.012 } },
    vertexShader: GLOW_VS,
    fragmentShader: doorGLSL(mark) + GLOW_FS,
    defines,
    side: THREE.DoubleSide,
    transparent: !opaque,
    depthWrite: opaque,
    depthTest,
    blending: opaque ? THREE.NormalBlending : THREE.CustomBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneFactor,
    blendSrcAlpha: THREE.OneFactor,
    blendDstAlpha: THREE.OneFactor,
    toneMapped: false,
  });
}

function haloMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { uI: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform float uI; varying vec2 vUv;
void main() { float r = length(vUv); float v = uI * exp(-r * r * 4.2) * (1.0 - smoothstep(0.85, 1.0, r));
  gl_FragColor = vec4(vec3(v), clamp(v, 0.0, 1.0)); }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneFactor,
    blendSrcAlpha: THREE.OneFactor,
    blendDstAlpha: THREE.OneFactor,
    toneMapped: false,
  });
}

// Linear output is capped (studio highlights can pass half-float range in the stage's frost render
// target; ACES maps anything above ~16 to white, so the cap changes nothing on screen) and an optional
// gain is applied after lighting (gold, see GOLD).
const capGLSL = (gain = 1) => `#include <opaque_fragment>
  gl_FragColor.rgb = clamp(gl_FragColor.rgb * ${gain.toFixed(4)}, vec3(0.0), vec3(32.0));
  if (any(isnan(gl_FragColor))) gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);`;
const CAP_GLSL = capGLSL(1);
function capped(m, key, gain = 1) {
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', capGLSL(gain));
  };
  m.customProgramCacheKey = () => `qaqpa-cap-${key}-${gain}`;
  return m;
}

/** Chrome with a 2D cut (discard) so the lathe disc can have a slit, a doorway or a recess. */
function cutMaterial(base, key, glsl) {
  const m = base.clone();
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', CAP_GLSL);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vCoinP;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCoinP = position;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vCoinP;\n${glsl}`)
      .replace('void main() {', 'void main() {\n  if (coinCut(vCoinP)) discard;');
  };
  m.customProgramCacheKey = () => `qaqpa-coin-cut-${key}`;
  return m;
}

// Gold: tuned so the lit face reads as #F4B728 after ACES (checked on renders against photos of
// polished gold bullion). Polished body, satin plateau. The base colour is a real metal reflectance
// (each channel <= 1: above 1, three's multiscatter term 1 - Ems * Favg goes negative at grazing
// angles and the rims turn green and red). The studio is mostly black, so the reflection is then
// lifted by `gain` after lighting to match the chrome's exposure; scene.environmentIntensity is shared
// with the chrome and material.envMapIntensity is ignored with scene.environment.
export const GOLD = { body: [1, 0.589, 0.047], relief: [1, 0.621, 0.068], gain: 1.9, bodyRough: 0.18, reliefRough: 0.35 };

let MAT = null;
/** Shared materials (do not dispose): mirror, satin, gold, goldSatin, gateBody, qBody. */
export function materials() {
  if (MAT) return MAT;
  const lin = (r, g, b) => new THREE.Color().setRGB(r, g, b, THREE.LinearSRGBColorSpace);
  const mirror = new THREE.MeshPhysicalMaterial({ color: lin(0.9, 0.9, 0.91), metalness: 1, roughness: 0.05 });
  const satin = new THREE.MeshPhysicalMaterial({ color: lin(0.95, 0.95, 0.95), metalness: 1, roughness: 0.3 });
  const gold = new THREE.MeshPhysicalMaterial({ color: lin(...GOLD.body), metalness: 1, roughness: GOLD.bodyRough });
  const goldSatin = new THREE.MeshPhysicalMaterial({ color: lin(...GOLD.relief), metalness: 1, roughness: GOLD.reliefRough });
  const gateCut = `${doorGLSL('gate')}
bool coinCut(vec3 p) { return p.x > -SLIT_G || doorD(p.xy) < 0.0; }`;
  const qCut = `${doorGLSL('q')}
bool coinCut(vec3 p) {
  if (abs(p.z) < ${f6(HALF_T - 0.002)}) return false;
  vec2 q = p.z > 0.0 ? p.xy : vec2(-p.x, p.y);
  return doorD(q) < 0.0;
}`;
  MAT = {
    mirror: capped(mirror, 'mirror'),
    satin: capped(satin, 'satin'),
    gold: capped(gold, 'gold', GOLD.gain),
    goldSatin: capped(goldSatin, 'goldSatin', GOLD.gain),
    gateBody: cutMaterial(mirror, 'gate', gateCut),
    qBody: cutMaterial(mirror, 'q', qCut),
  };
  return MAT;
}

// ------------------------------------------------------------------ environment
// In the web app the environment map is served from public/coin/.
const DEFAULT_ENV = '/coin/studio-env.hdr';
const hdrCache = new Map();
function loadHDR(url) {
  if (!hdrCache.has(url)) {
    const load = url.endsWith('.txt') ? loadHDRText(url) : new RGBELoader().loadAsync(url);
    hdrCache.set(url, load.then((t) => {
      t.mapping = THREE.EquirectangularReflectionMapping;
      return t;
    }));
  }
  return hdrCache.get(url);
}
// The same .hdr as base64 text, for hosts that refuse to serve .hdr files (the published mock).
async function loadHDRText(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`env ${res.status}`);
  const bin = atob((await res.text()).trim());
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const d = new RGBELoader().parse(bytes.buffer);
  const t = new THREE.DataTexture(d.data, d.width, d.height, THREE.RGBAFormat, d.type);
  t.colorSpace = THREE.LinearSRGBColorSpace;   // what RGBELoader.load sets
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = false;
  t.flipY = true;
  t.needsUpdate = true;
  return t;
}
const envCache = new WeakMap();
/** The studio environment for a renderer (PMREM, cached per renderer). */
export async function loadEnvironment(renderer, url = DEFAULT_ENV) {
  return envFor(renderer, await loadHDR(url));
}
/** Rotation that makes studio-env.hdr light a face-on coin like the renders. */
export const ENV_ROTATION = { yaw: ENV_YAW, pitch: ENV_PITCH };
function envFor(renderer, hdr) {
  let e = envCache.get(renderer);
  if (!e) {
    const pm = new THREE.PMREMGenerator(renderer);
    e = pm.fromEquirectangular(hdr).texture;
    pm.dispose();
    envCache.set(renderer, e);
  }
  return e;
}

// ------------------------------------------------------------------ renderers
const TONE = { aces: THREE.ACESFilmicToneMapping, agx: THREE.AgXToneMapping, neutral: THREE.NeutralToneMapping };
/** A transparent WebGL renderer with the coin's tone mapping. */
export function makeRenderer(canvas, opts = {}) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true,
    premultipliedAlpha: true,
    powerPreference: 'high-performance',
  });
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = TONE[opts.toneMapping] ?? THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = opts.exposure ?? 1.0;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  return renderer;
}

let SHARED = null;
function sharedRenderer() {
  if (!SHARED) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 8;
    SHARED = { canvas, renderer: makeRenderer(canvas), w: 8, h: 8, users: 0 };
    SHARED.renderer.setPixelRatio(1);
  }
  return SHARED;
}

/** True when this browser can make a WebGL context. */
export function hasWebGL() {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}

// ------------------------------------------------------------------ ticker
const live = new Set();
let raf = 0;
let last = 0;
function wake() {
  if (raf || document.hidden) return;
  last = performance.now();
  raf = requestAnimationFrame(loop);
}
function loop(now) {
  raf = 0;
  const dt = Math.min(Math.max((now - last) / 1000, 0), 1 / 20);
  last = now;
  let more = false;
  for (const c of live) more = c._tick(now, dt) || more;
  if (more) raf = requestAnimationFrame(loop);
}
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      cancelAnimationFrame(raf);
      raf = 0;
    } else {
      for (const c of live) c._dirty = true;
      wake();
    }
  });
}

// ------------------------------------------------------------------ rigs
export const MARKS = ['gate', 'q', 'zec'];

/**
 * One coin as a scene graph: rig.root holds the parts (and, for the chrome
 * marks, the doorway glow and its point light). Drive it with applyRig().
 * Geometry and materials are shared; rig.dispose() frees only the glow.
 */
export function buildCoinRig(mark = 'gate', { glow = true } = {}) {
  const M = materials();
  const root = new THREE.Group();
  const rig = { mark, root, pivots: null, coreMat: null, floodMat: null, floodGroup: null, light: null, door: null, glowMats: [] };

  if (mark === 'zec') {
    const G = zecGeometry();
    root.add(new THREE.Mesh(G.merged, [M.gold, M.goldSatin, M.goldSatin]));
  } else if (mark === 'gate') {
    const G = gateGeometry();
    const half = new THREE.Group();
    half.add(new THREE.Mesh(G.body, M.gateBody));
    half.add(new THREE.Mesh(G.walls, M.mirror));
    half.add(new THREE.Mesh(G.leaf, M.satin));
    const back = new THREE.Mesh(G.leaf, M.satin);
    back.scale.z = -1; // the other leaf, seen from behind
    half.add(back);
    const left = new THREE.Group();
    left.position.x = -R; // hinge at the rim
    half.position.x = R;
    left.add(half);
    const halfR = half.clone();
    halfR.scale.x = -1;
    halfR.position.x = -R;
    const right = new THREE.Group();
    right.position.x = R;
    right.add(halfR);
    root.add(left, right);
    rig.pivots = [left, right];
    rig.door = GATE;
    if (glow) {
      rig.coreMat = glowMaterial('gate', { dilate: 0.05, slit: true, haloK: 5.5 });
      const core = new THREE.Mesh(G.core, rig.coreMat);
      core.renderOrder = 2;
      root.add(core);
    }
  } else {
    const G = qGeometry();
    root.add(new THREE.Mesh(G.body, M.qBody));
    rig.coreMat = glowMaterial('q', { opaque: true, dilate: 0.03 });
    const face = new THREE.Group();
    face.add(new THREE.Mesh(G.relief, M.satin));
    face.add(new THREE.Mesh(G.walls, M.mirror));
    face.add(new THREE.Mesh(G.floor, rig.coreMat));
    const back = face.clone();
    back.rotation.y = Math.PI;
    root.add(face, back);
    rig.door = QM;
  }

  if (rig.coreMat) {
    rig.glowMats.push(rig.coreMat);
    // Soft light that spills out of the doorway, in front of the face.
    rig.floodGroup = new THREE.Group();
    rig.floodMat = glowMaterial(mark, { depthTest: false, dilate: 0.0, haloK: 4.2 });
    const flood = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), rig.floodMat);
    flood.position.z = HALF_T + RELIEF + 0.02;
    flood.renderOrder = 3;
    rig.floodGroup.add(flood);
    rig.light = new THREE.PointLight(0xffffff, 0, 4, 2);
    rig.light.position.set(rig.door.doorX, rig.door.doorY + 0.05, 0.55);
    rig.floodGroup.add(rig.light);
    root.add(rig.floodGroup);
    rig.glowMats.push(rig.floodMat);
    rig.floodGeo = flood.geometry;
  }
  rig.dispose = () => {
    rig.glowMats.forEach((m) => m.dispose());
    rig.floodGeo?.dispose();
    rig.light?.dispose?.();
  };
  return rig;
}

/** Pose a rig: gate leaves open 0..1 (faceSign: which face looks at the camera), doorway glow. */
export function applyRig(rig, { open = 0, faceSign = 1, seen = 0, flood = 0 } = {}) {
  const ang = ((TIMING.gateOpenDeg * Math.PI) / 180) * open * faceSign;
  if (rig.pivots) {
    rig.pivots[0].rotation.y = ang;
    rig.pivots[1].rotation.y = -ang;
  }
  if (!rig.coreMat) return;
  const gate = rig.mark === 'gate';
  rig.floodGroup.rotation.y = faceSign > 0 ? 0 : Math.PI;
  rig.coreMat.uniforms.uCore.value = Math.max(seen, flood * (gate ? 1.3 : 1.7));
  rig.coreMat.uniforms.uSlit.value = gate ? Math.max(seen * 1.05, flood * (1 - open) * 1.6) : 0;
  rig.coreMat.uniforms.uHalo.value = gate ? flood * 0.55 : 0;
  rig.floodMat.uniforms.uHalo.value = flood * (gate ? 0.3 : 0.26) + seen * 0.22;
  rig.light.intensity = flood * (gate ? 1.4 : 0.45);
}

// ------------------------------------------------------------------ the coin
const STATES = ['waiting', 'seen', 'confirmed'];

class Coin {
  constructor(canvas, opts) {
    this.canvas = canvas;
    this.opts = opts;
    this.mark = MARKS.includes(opts.mark) ? opts.mark : 'gate';
    this.state = STATES.includes(opts.state) ? opts.state : 'waiting';
    this.reduced = opts.reducedMotion ?? matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.size = opts.size || 0;
    this.shared = opts.shared ?? (this.size > 0 && this.size <= 64);
    this.turnPeriod = opts.turnPeriod ?? (this.size && this.size <= 64 ? TIMING.turnSmall : TIMING.turnLoader);
    this.diameter = opts.diameter || 0;
    this.layout = null;
    this.pointer = { x: 0, y: 0 };
    this.tiltCur = { x: 0, y: 0 };
    this.drive = null;
    this.visible = true;
    this.ready = false;
    this._dirty = true;

    // Motion state.
    this.yaw = opts.yaw ?? 0.6;
    this.yawVel = 0;
    this.open = 0;
    this.flood = 0;
    this.seen = 0;
    this.faceSign = 1;
    this.gateStart = null;
    this.stateStart = performance.now();
    this.clock = 0;

    // Scene: root (layout) > tilt > spin (yaw) > coin parts.
    this.scene = new THREE.Scene();
    this.scene.environmentRotation.set(opts.envPitch ?? ENV_PITCH, opts.envYaw ?? ENV_YAW, 0);
    this.scene.environmentIntensity = opts.envIntensity ?? 1.0;
    this.camera = new THREE.PerspectiveCamera(opts.fov ?? 28, 1, 0.1, 100);
    this.camera.position.set(0, 0, opts.distance ?? 7.5);
    this.root = new THREE.Group();
    this.tilt = new THREE.Group();
    this.spin = new THREE.Group();
    this.root.add(this.tilt);
    this.tilt.add(this.spin);
    this.scene.add(this.root);

    this.halo = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), haloMaterial());
    this.halo.scale.setScalar(opts.haloSize ?? 4.4);
    this.halo.position.z = -1.6;
    this.halo.renderOrder = -1;
    this.tilt.add(this.halo);

    // Output: own WebGL canvas, or a 2D canvas fed by the shared renderer.
    if (this.shared) {
      this.ctx = canvas.getContext('2d');
      if (!this.ctx) throw new Error('2D canvas unavailable');
      const s = sharedRenderer();
      s.users++;
      this.renderer = s.renderer;
    } else {
      this.renderer = makeRenderer(canvas, opts);
    }
    if (this.size) {
      canvas.style.width = `${this.size}px`;
      canvas.style.height = `${this.size}px`;
    }
    this._measure();

    this.build();

    this.ro = new ResizeObserver(() => { this._measure(); this._dirty = true; wake(); });
    this.ro.observe(canvas);
    this.io = new IntersectionObserver((entries) => {
      for (const e of entries) this.visible = e.isIntersecting;
      if (this.visible) { this._dirty = true; wake(); }
    }, { rootMargin: '120px' });
    this.io.observe(canvas);

    const envUrl = opts.envUrl || DEFAULT_ENV;
    loadHDR(envUrl).then((hdr) => {
      if (this.disposed) return;
      this.scene.environment = envFor(this.renderer, hdr);
      this.ready = true;
      this._dirty = true;
      opts.onReady?.(this);
      wake();
    }).catch((err) => {
      console.warn('[coin] environment failed to load, rendering without it', err);
      this.ready = true;
      this._dirty = true;
      wake();
    });

    live.add(this);
  }

  _measure() {
    const rect = this.canvas.getBoundingClientRect();
    this.cssW = Math.max(1, this.size || rect.width || this.canvas.clientWidth || 1);
    this.cssH = Math.max(1, this.size || rect.height || this.canvas.clientHeight || 1);
    this.pr = Math.min(window.devicePixelRatio || 1, 2);
    this.pxW = Math.max(1, Math.round(this.cssW * this.pr));
    this.pxH = Math.max(1, Math.round(this.cssH * this.pr));
    if (this.shared) {
      this.canvas.width = this.pxW;
      this.canvas.height = this.pxH;
    } else {
      this.renderer.setPixelRatio(this.pr);
      this.renderer.setSize(this.cssW, this.cssH, false);
    }
    this.camera.aspect = this.cssW / this.cssH;
    this.camera.updateProjectionMatrix();
  }

  build() {
    if (this.rig) {
      this.spin.remove(this.rig.root);
      this.rig.dispose();
    }
    this.rig = buildCoinRig(this.mark);
    this.spin.add(this.rig.root);
  }

  // ---------------------------------------------------------------- public
  setState(s) {
    if (!STATES.includes(s)) return;
    if (s === this.state && s !== 'confirmed') return;
    if (s === 'confirmed' && this.state === 'confirmed') {
      // Replay: close and open again.
      this.gateStart = null;
      this.open = 0;
      this.flood = 0;
      this.yaw += this.reduced ? 0 : 0.9;
    }
    this.state = s;
    this.stateStart = performance.now();
    if (s !== 'confirmed') this.gateStart = null;
    this._dirty = true;
    wake();
  }

  setMark(m) {
    const mark = MARKS.includes(m) ? m : 'gate';
    if (mark === this.mark) return;
    this.mark = mark;
    this.build();
    this.gateStart = null;
    this._dirty = true;
    wake();
  }

  /** Pointer in -1..1 (x right, y down) for a gentle tilt toward the cursor. */
  setPointer(x, y) {
    this.pointer.x = clamp(x, -1, 1);
    this.pointer.y = clamp(y, -1, 1);
    if (!this.reduced) wake();
  }

  /** Scroll-driven control for the landing hero: faceOn and open in 0..1; null to release. */
  /** Jump to where the current state settles, with no motion (stills, tests). */
  snap() {
    this._snap = true;
    this._dirty = true;
    wake();
  }

  setDrive(d) {
    this.drive = d ? { faceOn: clamp(d.faceOn ?? 0), open: clamp(d.open ?? 0) } : null;
    this._dirty = true;
    wake();
  }

  /** Place the coin: x, y offset of its centre from the canvas centre and its diameter d, all CSS px. */
  setLayout(l) {
    this.layout = l ? { x: l.x || 0, y: l.y || 0, d: l.d } : null;
    this._dirty = true;
    wake();
  }

  dispose() {
    this.disposed = true;
    live.delete(this);
    this.ro?.disconnect();
    this.io?.disconnect();
    this.rig?.dispose();
    this.halo.material.dispose();
    this.halo.geometry.dispose();
    if (this.shared) {
      SHARED.users--;
    } else {
      this.renderer.dispose();
      this.renderer.forceContextLoss?.();
    }
  }

  // ---------------------------------------------------------------- frame
  _tick(now, dt) {
    if (this.disposed || !this.visible || !this.ready) return false;
    const moving = this._update(now, dt);
    if (moving || this._dirty) {
      this._render();
      this._dirty = false;
    }
    return moving;
  }

  _update(now, dt) {
    const t = now / 1000;
    this.clock += dt;
    const snap = this._snap;
    this._snap = false;
    const reduced = this.reduced || snap;
    const S = this.state;
    let moving = !!snap;

    // Face-on weight: the scroll drive, or 1 once confirmed.
    const w = this.drive ? this.drive.faceOn : S === 'confirmed' ? 1 : 0;
    const nearest = Math.round(this.yaw / Math.PI) * Math.PI;
    const turn = (2 * Math.PI) / this.turnPeriod;
    const spinTarget = reduced ? 0 : S === 'seen' ? turn * TIMING.seenSpeed : S === 'confirmed' ? 0 : turn;

    if (reduced) {
      const rest = this.opts.yaw ?? 0.6;
      const tgt = w > 0.5 ? nearest : rest;
      if (Math.abs(this.yaw - tgt) > 1e-4) { this.yaw = tgt; this._dirty = true; }
      this.yawVel = 0;
    } else {
      const k = (2 / TIMING.faceOn * 2.3) ** 2; // critically damped, settles in about faceOn seconds
      const c = 2 * Math.sqrt(k);
      const acc = w * (k * (nearest - this.yaw) - c * this.yawVel) + (1 - w) * 2.4 * ((spinTarget) * (1 - w) - this.yawVel);
      this.yawVel += acc * dt;
      this.yaw += this.yawVel * dt;
      if (Math.abs(this.yawVel) > 1e-4 || Math.abs(nearest - this.yaw) * w > 1e-4) moving = true;
    }

    // Gate / flood.
    let flood = 0;
    if (this.drive) {
      const o = this.drive.open;
      this.open = reduced ? (o > 0.5 ? 1 : 0) : approach(this.open, o, dt, 9);
      this.faceSign = Math.cos(this.yaw) >= 0 ? 1 : -1;
      flood = smooth(0.0, 0.85, this.open);
      if (Math.abs(this.open - o) > 1e-4 && !reduced) moving = true;
    } else if (S === 'confirmed') {
      const settled = Math.abs(this.yaw - nearest) < 0.03 && Math.abs(this.yawVel) < 0.4;
      if (this.gateStart == null && (reduced || settled)) {
        this.gateStart = snap ? now - 6e4 : now;
        this.faceSign = Math.cos(this.yaw) >= 0 ? 1 : -1;
      }
      if (this.gateStart != null) {
        const tg = (now - this.gateStart) / 1000;
        if (reduced) {
          this.open = 1;
          flood = 0.7;
        } else {
          this.open = gateSpring(tg);
          flood = smooth(0, TIMING.lightPeak, tg) * (1 - 0.3 * smooth(TIMING.lightPeak + 0.2, TIMING.lightSettle, tg));
          if (tg < TIMING.lightSettle + 0.2) moving = true;
        }
      } else {
        moving = true;
      }
    } else {
      const k = reduced ? 1 : 1 - Math.exp(-dt / (TIMING.close / 3));
      this.open += (0 - this.open) * k;
      if (this.open < 1e-4) this.open = 0;
      flood = 0;
      if (this.open > 0) moving = true;
    }
    if (reduced) this.flood = flood;
    else {
      const prev = this.flood;
      this.flood = this.drive || S === 'confirmed' ? flood : approach(this.flood, 0, dt, 8);
      if (Math.abs(prev - this.flood) > 1e-4) moving = true;
    }

    // Seen glow: a slow pulse (static under reduced motion).
    let seenTgt = 0;
    if (S === 'seen' || (S === 'confirmed' && this.gateStart == null)) {
      const ts = (now - this.stateStart) / 1000;
      seenTgt = reduced ? 0.8 : 0.45 + 0.55 * (0.5 - 0.5 * Math.cos((2 * Math.PI * ts) / TIMING.pulse));
      if (!reduced) moving = true;
    }
    const prevSeen = this.seen;
    this.seen = reduced ? seenTgt : approach(this.seen, seenTgt, dt, 5);
    if (Math.abs(prevSeen - this.seen) > 1e-4) moving = true;

    // Tilt: a slight lean back (so the face catches the top light), a slow
    // wobble while idle, and the pointer.
    const baseTilt = this.opts.tilt ?? 0.14;
    const faceW = Math.max(w, this.open > 0 ? 1 : 0);
    const wob = reduced ? 0 : 0.03 * Math.sin(t * 0.7) * (1 - faceW);
    const pt = reduced ? 0 : (this.opts.pointerTilt ?? 0) * (1 - 0.6 * faceW);
    const tx = baseTilt * (1 - 0.55 * faceW) + wob - this.pointer.y * 0.16 * pt; // + = top leans back
    const ty = this.pointer.x * 0.24 * pt;
    this.tiltCur.x = reduced ? tx : approach(this.tiltCur.x, tx, dt, 4);
    this.tiltCur.y = reduced ? ty : approach(this.tiltCur.y, ty, dt, 4);
    if (Math.abs(this.tiltCur.x - tx) > 1e-4 || Math.abs(this.tiltCur.y - ty) > 1e-4) moving = true;

    // Apply.
    this.spin.rotation.y = this.yaw;
    this.tilt.rotation.set(-this.tiltCur.x, this.tiltCur.y, 0);
    applyRig(this.rig, { open: this.open, faceSign: this.faceSign, seen: this.seen, flood: this.flood });
    this.halo.material.uniforms.uI.value = this.rig.coreMat ? this.flood * 0.3 : 0;

    // Layout and float.
    const visH = 2 * this.camera.position.z * Math.tan((this.camera.fov * Math.PI) / 360);
    const ppu = this.cssH / visH;
    const lay = this.layout || { x: 0, y: 0, d: this.diameter || 0.8 * Math.min(this.cssW, this.cssH) };
    const bump = this.mark === 'q' ? 1 + 0.035 * this.open : 1;
    const scale = (lay.d / (2 * ppu)) * bump;
    const fl = this.opts.float && !reduced ? 0.035 * Math.sin((t * 2 * Math.PI) / 6.5) * (1 - 0.7 * faceW) : 0;
    this.root.position.set(lay.x / ppu, -lay.y / ppu + fl * scale, 0);
    this.root.scale.setScalar(scale);
    if (this.opts.float && !reduced) moving = true;
    if (!reduced && spinTarget > 0) moving = true;
    return moving;
  }

  _render() {
    if (!this.shared) {
      this.renderer.render(this.scene, this.camera);
      return;
    }
    const s = SHARED;
    const w = this.pxW, h = this.pxH;
    if (s.w < w || s.h < h) {
      s.w = Math.max(s.w, w);
      s.h = Math.max(s.h, h);
      s.renderer.setSize(s.w, s.h, false);
    }
    const r = s.renderer;
    r.setViewport(0, 0, w, h);
    r.setScissor(0, 0, w, h);
    r.setScissorTest(true);
    r.render(this.scene, this.camera);
    r.setScissorTest(false);
    this.ctx.clearRect(0, 0, w, h);
    this.ctx.drawImage(s.canvas, 0, s.h - h, w, h, 0, 0, w, h);
  }
}

/**
 * createCoin(canvas, options) -> { setState, setMark, setPointer, setDrive, setLayout, snap, dispose }
 *
 * options
 *   mark        'gate' (B-10, default) | 'q' (C-2) | 'zec' (gold Zcash coin, for amounts)
 *   state       'waiting' (default) | 'seen' | 'confirmed'
 *   size        CSS px of a square canvas. Leave out to fill the canvas's CSS box.
 *   diameter    coin diameter in CSS px (default 80% of the smaller side)
 *   shared      render through the one shared context (default: size <= 64)
 *   turnPeriod  seconds per turn while waiting
 *   float       gentle up-down float (hero)
 *   pointerTilt 0..1, tilt toward setPointer()
 *   envUrl      URL of studio-env.hdr (default: DEFAULT_ENV, see "environment" above)
 *   reducedMotion  override prefers-reduced-motion
 * Throws if WebGL is not available: catch it and show a still image.
 */
export function createCoin(canvas, options = {}) {
  const coin = new Coin(canvas, options);
  wake();
  return {
    setState: (s) => coin.setState(s),
    setMark: (m) => coin.setMark(m),
    setPointer: (x, y) => coin.setPointer(x, y),
    setDrive: (d) => coin.setDrive(d),
    setLayout: (l) => coin.setLayout(l),
    snap: () => coin.snap(),
    dispose: () => coin.dispose(),
    get state() { return coin.state; },
    get mark() { return coin.mark; },
    _coin: coin,
  };
}

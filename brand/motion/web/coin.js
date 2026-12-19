/*
  coin.js: the Qaqpa coin as a live three.js object.

  The web app keeps a copy at apps/web/lib/coin/coin.js (keep the two in step;
  only DEFAULT_ENV differs). Multi-coin scenes are apps/web/lib/coin/stage.js.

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
  Gold renders with Khronos PBR Neutral tone mapping (ACES turns saturated
  orange yellow and cream); chrome keeps ACES (see toneFor).
  The builders (geometry, materials, rigs, renderer, environment) are exported
  for stage.js, which plays the multi-coin scenes.

  WebGL contexts: every coin canvas with its own renderer, every stage and the
  shared small-coin renderer claim one of MAX_CONTEXTS (claimContext); past
  that createCoin and createStage throw and the caller keeps its still.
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
const smoother = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * t * (t * (t * 6 - 15) + 10); };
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

/** The ZEC coin; lod 1 is a lighter build (96 segments) for coins that are small on screen (piles). */
function zecGeometry(lod = 0) {
  const key = lod ? 'zecLod' : 'zec';
  if (GEO[key]) return GEO[key];
  const k = EXTENT / 12;
  const z = ZEC_Z.map(([x, y]) => [(x - 12) * k, -(y - 12) * k]);
  const disc = dedupe(arc(0, 0, EXTENT, 0, Math.PI * 2, lod ? 72 : 160));
  const relief = reliefGeometry(disc, [z]);
  const back = relief.clone();
  back.rotateY(Math.PI); // reads correctly from behind
  const body = latheGeometry(0, Math.PI * 2, lod ? 96 : 192);
  GEO[key] = {
    body,
    relief,
    reliefBack: back,
    /** Body + both reliefs in one geometry with groups [body, relief, relief]: one draw per instance batch. */
    merged: mergeGeometries([body.toNonIndexed(), relief, back], true),
    z,
  };
  return GEO[key];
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
  zec: (lod) => zecGeometry(lod),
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

const GLOW_FS = `uniform float uCore; uniform float uHalo; uniform float uSlit; uniform float uBase; uniform float uMax;
uniform vec3 uTint;
varying vec2 vXY;
void main() {
  float d = doorD(vXY);
  // A soft edge (the light blooms past the doorway a little) so the door reads as light, not a flat sticker.
  float inside = 1.0 - smoothstep(-0.03, 0.01, d - DILATE);
  float od = max(d, 0.0);
  float halo = exp(-od * HALO_K) * (1.0 - smoothstep(0.2, 0.9, od));
  // Light is brightest at the top of the doorway and a little softer at its edges.
  float lift = mix(0.62, 1.0, smoothstep(DOOR_Y0, DOOR_Y1, vXY.y));
  float edge = mix(0.78, 1.0, smoothstep(0.0, 0.09, -d));
  float v = inside * uCore * lift * edge + halo * uHalo;
#ifdef SLIT
  float ds = sdBox(vXY, vec2(0.0), vec2(SLIT_G + 0.012, 1.2));
  v += (1.0 - smoothstep(-0.004, 0.008, ds)) * uSlit;
#endif
  // Capped below white (the output is not tone mapped), so the gradient stays visible instead of clipping.
  v = min(v, uMax);
  v *= 1.0 - smoothstep(0.84, 0.95, length(vXY));
#ifdef GLOW_SOLID
  gl_FragColor = vec4(vec3(uBase) + uTint * v, 1.0);
#else
  // Premultiplied light: white light vanishes on a light page; a tinted light (uTint) still shows there.
  gl_FragColor = vec4(uTint * v, clamp(v, 0.0, 1.0));
#endif
}`;

function glowMaterial(mark, { opaque = false, depthTest = true, dilate = 0.04, haloK = 7.0, slit = false } = {}) {
  const defines = { DILATE: f6(dilate), HALO_K: f6(haloK) };
  if (opaque) defines.GLOW_SOLID = 1;
  if (slit) defines.SLIT = 1;
  return new THREE.ShaderMaterial({
    uniforms: { uCore: { value: 0 }, uHalo: { value: 0 }, uSlit: { value: 0 }, uBase: { value: 0.012 }, uMax: { value: 0.92 }, uTint: { value: new THREE.Color(1, 1, 1) } },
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
// Gold's gain is one shared uniform (GOLD_GAIN.value), so it can be tuned live against measurements.
export const GOLD_GAIN = { value: 1 };
function goldCapped(m, key) {
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uGain = GOLD_GAIN;
    sh.fragmentShader = `uniform float uGain;\n${sh.fragmentShader.replace('#include <opaque_fragment>', `#include <opaque_fragment>
  gl_FragColor.rgb = clamp(gl_FragColor.rgb * uGain, vec3(0.0), vec3(32.0));
  if (any(isnan(gl_FragColor))) gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);`)}`;
  };
  m.customProgramCacheKey = () => `qaqpa-gold-${key}`;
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

// Gold: tuned so a face-on plateau reads within about dE 10 of #F4B728 under PBR Neutral tone mapping
// (measured Dec 19 on the pop still: lit half dE 3, shaded half dE 16, nothing above L* 88; ACES moved it
// to mustard and cream). Body roughness 0.18 keeps the Z (cut to the body) readable against the
// plateau; plateau roughness 0.4 keeps its shaded half gold instead of bronze. The base colour is a
// real metal reflectance (each channel <= 1: above 1, three's multiscatter term 1 - Ems * Favg goes
// negative at grazing angles and the rims turn green and red). The studio is mostly black, so the
// reflection is lifted by `gain` after lighting; scene.environmentIntensity is shared with the chrome
// and material.envMapIntensity is ignored with scene.environment.
export const GOLD = { body: [0.95, 0.5, 0.025], relief: [0.96, 0.53, 0.03], gain: 3.0, bodyRough: 0.18, reliefRough: 0.4 };

let MAT = null;
/** Shared materials (do not dispose): mirror, satin, gold, goldSatin, gateBody, qBody. */
export function materials() {
  if (MAT) return MAT;
  GOLD_GAIN.value = GOLD.gain;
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
    gold: goldCapped(gold, 'body'),
    goldSatin: goldCapped(goldSatin, 'relief'),
    gateBody: cutMaterial(mirror, 'gate', gateCut),
    qBody: cutMaterial(mirror, 'q', qCut),
  };
  return MAT;
}

// Silver for a ZEC coin whose money is still pending: bright polished metal under the same Neutral tone
// mapping as gold (the chrome values, 0.9 and roughness 0.05 with no gain, read as grey plastic there).
export const SILVER = { body: [0.97, 0.97, 0.98], relief: [0.96, 0.96, 0.97], gain: 1.8, bodyRough: 0.08, reliefRough: 0.22 };

/**
 * A fresh body + plateau pair for a ZEC coin that turns from silver (w = 0) to gold (w = 1): pending
 * money is silver, confirmed money is gold. set(w) blends colour, roughness and the gain. Turn it
 * with a timed ease (0.35 s), not with a position: halfway the blend is a dull beige.
 * reflect: { strength, depth } makes the pair for a floor reflection (see reflectMaterial).
 * Owned by the caller (dispose()).
 */
export function goldBlend({ reflect = null } = {}) {
  const gain = { value: 1 };
  const mk = () => {
    const m = new THREE.MeshPhysicalMaterial({ metalness: 1 });
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uGain = gain;
      sh.fragmentShader = `uniform float uGain;\n${sh.fragmentShader.replace('#include <opaque_fragment>', `#include <opaque_fragment>
  gl_FragColor.rgb = clamp(gl_FragColor.rgb * uGain, vec3(0.0), vec3(32.0));
  if (any(isnan(gl_FragColor))) gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);`)}`;
    };
    m.customProgramCacheKey = () => 'qaqpa-gold-blend';
    return reflect ? reflectify(m, reflect) : m;
  };
  const body = mk(), relief = mk();
  const mix3 = (a, b, w) => [0, 1, 2].map((i) => a[i] + (b[i] - a[i]) * w);
  let cur = -1;
  const set = (w) => {
    w = clamp(w);
    if (w === cur) return;
    cur = w;
    body.color.setRGB(...mix3(SILVER.body, GOLD.body, w), THREE.LinearSRGBColorSpace);
    relief.color.setRGB(...mix3(SILVER.relief, GOLD.relief, w), THREE.LinearSRGBColorSpace);
    body.roughness = SILVER.bodyRough + (GOLD.bodyRough - SILVER.bodyRough) * w;
    relief.roughness = SILVER.reliefRough + (GOLD.reliefRough - SILVER.reliefRough) * w;
    gain.value = SILVER.gain + (GOLD.gain - SILVER.gain) * w;
  };
  set(0);
  return {
    body,
    relief,
    set,
    get w() { return cur; },
    /** Put the pair on a ZEC rig (buildCoinRig('zec')) in place of the shared gold. */
    wear(rig) { rig.root.children[0].material = [body, relief, relief]; },
    dispose() { body.dispose(); relief.dispose(); },
  };
}

// ------------------------------------------------------------------ environment
// In the web app the environment map is served from public/coin/.
const DEFAULT_ENV = new URL('./assets/studio-env.hdr', import.meta.url).href;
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
/**
 * Resolves once the GPU has finished everything submitted so far (a WebGL2 fence, polled; at most maxMs).
 * Drivers build a shader's pipeline at its first real draw (ANGLE on Metal, SwiftShader), so the first
 * frame after compileAsync can take far longer than the rest: wait for it before showing the canvas or
 * starting a move, or the move skips its first second.
 */
export function gpuSettled(renderer, maxMs = 2500) {
  const gl = renderer.getContext();
  const gl2 = typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext;
  const sync = gl2 ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
  gl.flush();
  const start = performance.now();
  return new Promise((resolve) => {
    const poll = () => {
      const lost = gl.isContextLost();
      const done = lost || !sync || gl.getSyncParameter(sync, gl.SYNC_STATUS) === gl.SIGNALED || performance.now() - start > maxMs;
      if (!done) return void setTimeout(poll, 16);
      if (sync && !lost) gl.deleteSync(sync);
      resolve();
    };
    // WebGL1: two animation frames are the best available guess.
    if (sync) poll();
    else requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
  });
}

/** Tone mapping per mark: PBR Neutral keeps gold's hue (#F4B728 stays orange-gold); ACES gives chrome its contrast. */
export function toneFor(mark) {
  return mark === 'zec' ? THREE.NeutralToneMapping : THREE.ACESFilmicToneMapping;
}

// Live WebGL contexts on the page: every renderer this module or stage.js makes claims one.
export const MAX_CONTEXTS = 2;
let liveContexts = 0;
/** Claim one of MAX_CONTEXTS contexts; returns release(). Throws when none is left (unless force). */
export function claimContext(force = false) {
  if (!force && liveContexts >= MAX_CONTEXTS) throw new Error('[coin] too many live WebGL canvases on this page');
  liveContexts++;
  let done = false;
  return () => {
    if (!done) { done = true; liveContexts--; }
  };
}
/** Contexts in use now (for the lab). */
export const liveContextCount = () => liveContexts;

/** A transparent WebGL renderer with the coin's tone mapping (opts.toneMapping, else by opts.mark). */
export function makeRenderer(canvas, opts = {}) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true,
    premultipliedAlpha: true,
    powerPreference: 'high-performance',
  });
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = TONE[opts.toneMapping] ?? toneFor(opts.mark);
  renderer.toneMappingExposure = opts.exposure ?? 1.0;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  return renderer;
}

let SHARED = null;
function sharedRenderer() {
  if (!SHARED) {
    const release = claimContext();
    try {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 8;
      SHARED = { canvas, renderer: makeRenderer(canvas), w: 8, h: 8, users: 0, release };
    } catch (err) {
      release();
      throw err;
    }
    SHARED.renderer.setPixelRatio(1);
    SHARED.canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      for (const c of live) if (c.shared) c._lose();
    });
  }
  return SHARED;
}
function releaseShared() {
  if (!SHARED || --SHARED.users > 0) return;
  // Nobody draws through it any more: give the context back.
  const s = SHARED;
  SHARED = null;
  s.renderer.dispose();
  try { s.renderer.forceContextLoss(); } catch { /* already lost */ }
  s.release();
}

let webgl = null;
/** True when this browser can make a WebGL context (checked once). */
export function hasWebGL() {
  if (webgl != null) return webgl;
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2') || c.getContext('webgl');
    webgl = !!gl;
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
  } catch {
    webgl = false;
  }
  return webgl;
}

/**
 * Calls cb when the device pixel ratio changes (the window moved to a screen with another density, or
 * the page was zoomed); ResizeObserver does not see that. Returns stop().
 */
export function watchDPR(cb) {
  if (typeof window === 'undefined' || !window.matchMedia) return () => {};
  let mq = null;
  let stopped = false;
  const on = () => {
    if (stopped) return;
    cb();
    arm();
  };
  const arm = () => {
    mq = window.matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
    mq.addEventListener('change', on, { once: true });
  };
  arm();
  return () => {
    stopped = true;
    mq?.removeEventListener('change', on);
  };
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
export function buildCoinRig(mark = 'gate', { glow = true, reflect = null } = {}) {
  const M0 = materials();
  // A floor reflection uses faded copies of the shared materials (see reflectMaterial).
  const M = reflect ? new Proxy(M0, { get: (o, k) => reflectMaterial(o[k], reflect) }) : M0;
  const root = new THREE.Group();
  const rig = { mark, root, pivots: null, coreMat: null, floodMat: null, floodGroup: null, light: null, door: null, glowMats: [], reflect };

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
    rig.floodMat = glowMaterial(mark, { depthTest: !!reflect, dilate: 0.0, haloK: 4.2 });
    const flood = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), rig.floodMat);
    flood.position.z = HALF_T + RELIEF + 0.02;
    flood.renderOrder = 3;
    rig.floodGroup.add(flood);
    if (!reflect) {
      // (a reflection must not light the real coin from under the floor)
      rig.light = new THREE.PointLight(0xffffff, 0, 4, 2);
      rig.light.position.set(rig.door.doorX, rig.door.doorY + 0.05, 0.55);
      rig.floodGroup.add(rig.light);
    }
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

/**
 * Pose a rig: gate leaves open 0..1 (faceSign: which face looks at the camera), doorway glow.
 * openDeg: how far each leaf swings at open = 1 (default TIMING.gateOpenDeg); tint: the colour of the
 * doorway light (a THREE.Color; default white, which disappears on a light page).
 */
export function applyRig(rig, { open = 0, faceSign = 1, seen = 0, flood = 0, openDeg = TIMING.gateOpenDeg, tint = null } = {}) {
  const ang = ((openDeg * Math.PI) / 180) * open * faceSign;
  if (rig.pivots) {
    rig.pivots[0].rotation.y = ang;
    rig.pivots[1].rotation.y = -ang;
  }
  if (!rig.coreMat) return;
  for (const m of rig.glowMats) {
    if (tint) m.uniforms.uTint.value.copy(tint);
    else m.uniforms.uTint.value.setRGB(1, 1, 1);
  }
  const gate = rig.mark === 'gate';
  // The gate's light comes out only once the leaves have parted a little; before that a closed coin
  // would show a ghost of the doorway and a grey film over its face.
  const o = gate ? smooth(0.04, 0.18, open) : 1;
  rig.floodGroup.rotation.y = faceSign > 0 ? 0 : Math.PI;
  const floodHalo = flood * (gate ? 0.3 : 0.26) * o + seen * 0.22;
  rig.coreMat.uniforms.uCore.value = Math.max(seen, flood * (gate ? 1.3 : 1.7) * o);
  // Light through the crack between the leaves: a short flash as they part, gone once they are apart (it
  // drew a bar across the whole face, above and below the doorway, while the gate stood open).
  rig.coreMat.uniforms.uSlit.value = gate ? Math.max(seen * 1.05, flood * (1 - smooth(0.06, 0.3, open)) * 1.6 * o) : 0;
  rig.coreMat.uniforms.uHalo.value = gate ? flood * 0.55 * o : 0;
  // The flood plane adds its own light over the doorway: together they stay just below white.
  rig.coreMat.uniforms.uMax.value = Math.max(0.35, 0.92 - floodHalo);
  rig.floodMat.uniforms.uHalo.value = floodHalo;
  if (rig.light) {
    rig.light.intensity = flood * (gate ? 1.4 : 0.45) * o;
    if (tint) rig.light.color.copy(tint);
    else rig.light.color.setRGB(1, 1, 1);
  }
  if (rig.reflect) {
    const k = rig.reflect.strength;
    for (const m of rig.glowMats) for (const u of ['uCore', 'uSlit', 'uHalo']) m.uniforms[u].value *= k;
  }
}

// A floor reflection: the shared material, faded by depth below the floor (world y < 0) and drawn as
// premultiplied light, so it fades into whatever page is behind the canvas. Cached per material.
const reflectCache = new Map();
function reflectMaterial(base, opts = {}) {
  const key = `${base.uuid}-${opts.strength ?? 0.16}-${opts.depth ?? 0.55}`;
  let m = reflectCache.get(key);
  if (m) return m;
  m = reflectify(base.clone(), opts, base);
  reflectCache.set(key, m);
  return m;
}
/** Turn material m (a clone of base, or a fresh one) into a floor reflection in place. */
function reflectify(m, { strength = 0.16, depth = 0.55 } = {}, base = m) {
  const prev = base.onBeforeCompile;
  const baseKey = base.customProgramCacheKey();
  m.transparent = true;
  m.depthWrite = true;
  m.blending = THREE.CustomBlending;
  m.blendEquation = THREE.AddEquation;
  m.blendSrc = THREE.OneFactor;
  m.blendDst = THREE.OneMinusSrcAlphaFactor;
  m.blendSrcAlpha = THREE.OneFactor;
  m.blendDstAlpha = THREE.OneMinusSrcAlphaFactor;
  m.onBeforeCompile = (sh, r) => {
    prev(sh, r);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vReflY;')
      .replace('#include <project_vertex>', '#include <project_vertex>\n  vReflY = (modelMatrix * vec4(transformed, 1.0)).y;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vReflY;')
      .replace('#include <dithering_fragment>', `#include <dithering_fragment>
  float reflK = ${strength.toFixed(4)} * (1.0 - smoothstep(0.0, ${depth.toFixed(4)}, -vReflY));
  gl_FragColor = vec4(gl_FragColor.rgb * reflK, reflK);`);
  };
  m.customProgramCacheKey = () => `${baseKey}-reflect-${strength}-${depth}`;
  return m;
}

// ------------------------------------------------------------------ the coin
const STATES = ['waiting', 'seen', 'confirmed'];

class Coin {
  constructor(canvas, opts) {
    this.canvas = canvas;
    this.opts = opts;
    this.mark = MARKS.includes(opts.mark) ? opts.mark : 'gate';
    this.state = STATES.includes(opts.state) ? opts.state : 'waiting';
    // ZEC coin: silver while the money is pending (waiting, seen), gold once confirmed (opt-in, see createCoin).
    this.pendingSilver = !!opts.pendingSilver;
    this.goldLin = this.state === 'confirmed' ? 1 : 0;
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

    // Output: own WebGL canvas (claims a context), or a 2D canvas fed by the shared renderer.
    if (this.shared) {
      this.ctx = canvas.getContext('2d');
      if (!this.ctx) throw new Error('2D canvas unavailable');
      const s = sharedRenderer();
      s.users++;
      this.renderer = s.renderer;
    } else {
      this.release = claimContext(opts.force);
      try {
        this.renderer = makeRenderer(canvas, { ...opts, mark: this.mark });
      } catch (err) {
        this.release();
        throw err;
      }
      this.onLost = (e) => { e.preventDefault(); this._lose(); };
      canvas.addEventListener('webglcontextlost', this.onLost);
    }
    if (this.size) {
      canvas.style.width = `${this.size}px`;
      canvas.style.height = `${this.size}px`;
    }
    this._measure();

    this.build();

    this.ro = new ResizeObserver(() => { this._measure(); this._dirty = true; wake(); });
    this.ro.observe(canvas);
    this.stopDPR = watchDPR(() => { this._measure(); this._dirty = true; wake(); });
    this.io = new IntersectionObserver((entries) => {
      for (const e of entries) this.visible = e.isIntersecting;
      if (this.visible) { this._dirty = true; wake(); }
    }, { rootMargin: '120px' });
    this.io.observe(canvas);

    const envUrl = opts.envUrl || DEFAULT_ENV;
    const go = async () => {
      if (this.disposed) return;
      // Draw the first frame and let the GPU finish it before the canvas fades in (no blank frame).
      if (!this.shared && !this.lost) {
        try {
          this._update(performance.now(), 0);
          this._render();
          await gpuSettled(this.renderer);
        } catch { /* the loop draws it */ }
        if (this.disposed || this.lost) return;
      }
      this.ready = true;
      this._dirty = true;
      opts.onReady?.(this);
      wake();
    };
    loadHDR(envUrl).then(async (hdr) => {
      if (this.disposed) return;
      this.scene.environment = envFor(this.renderer, hdr);
      // Compile the shaders before the first frame, so the first moves do not stall.
      this._prepTone();
      try { await this.renderer.compileAsync(this.scene, this.camera); } catch { /* compiles on first render */ }
      go();
    }).catch((err) => {
      console.warn('[coin] environment failed to load, rendering without it', err);
      go();
    });

    live.add(this);
  }

  _prepTone() {
    this.renderer.toneMapping = toneFor(this.mark);
  }

  /** The WebGL context was lost: stop drawing and tell the owner (who shows the still). */
  _lose() {
    if (this.lost || this.disposed) return;
    this.lost = true;
    this.ready = false;
    this.opts.onLost?.();
  }

  /** Render now and return a data URL of the frame (transparent background). */
  snapshot(type = 'image/png', quality) {
    this._update(performance.now(), 0);
    this._render();
    return this.canvas.toDataURL(type, quality);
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
    this.goldMix?.dispose();
    this.goldMix = null;
    this.rig = buildCoinRig(this.mark);
    if (this.mark === 'zec' && this.pendingSilver) {
      this.goldMix = goldBlend();
      this.goldMix.wear(this.rig);
      this.goldMix.set(smoother(0, 1, this.goldLin));
    }
    this.spin.add(this.rig.root);
    if (!this.shared) this._prepTone();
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

  /**
   * Change options after creation: pointerTilt, float, turnPeriod, diameter, size (keeps the shared or
   * own-canvas choice made at creation), pendingSilver.
   */
  setOptions(o = {}) {
    for (const k of ['pointerTilt', 'float']) if (k in o) this.opts[k] = o[k];
    if (o.turnPeriod != null) this.turnPeriod = o.turnPeriod;
    if ('diameter' in o) this.diameter = o.diameter || 0;
    if (o.size && o.size !== this.size) {
      this.size = o.size;
      this.canvas.style.width = `${this.size}px`;
      this.canvas.style.height = `${this.size}px`;
      this._measure();
    }
    if ('pendingSilver' in o && !!o.pendingSilver !== this.pendingSilver) {
      this.pendingSilver = !!o.pendingSilver;
      this.goldLin = this.state === 'confirmed' ? 1 : 0;
      this.build();
    }
    this._dirty = true;
    wake();
  }

  /** Jump to where the current state settles, with no motion (stills, tests). */
  snap() {
    this._snap = true;
    this._dirty = true;
    wake();
  }

  /** Scroll-driven control for the landing hero: faceOn and open in 0..1; null to release. */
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
    if (this.disposed) return;
    this.disposed = true;
    live.delete(this);
    this.ro?.disconnect();
    this.io?.disconnect();
    this.stopDPR?.();
    this.rig?.dispose();
    this.goldMix?.dispose();
    this.halo.material.dispose();
    this.halo.geometry.dispose();
    if (this.shared) {
      releaseShared();
    } else {
      this.canvas.removeEventListener('webglcontextlost', this.onLost);
      this.renderer.dispose();
      try { this.renderer.forceContextLoss(); } catch { /* already lost */ }
      this.release();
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

    // ZEC silver -> gold: a timed 0.35 s turn when the payment is confirmed (back to silver the same way).
    if (this.goldMix) {
      const tgt = S === 'confirmed' ? 1 : 0;
      if (reduced) this.goldLin = tgt;
      else if (this.goldLin !== tgt) {
        this.goldLin = clamp(this.goldLin + (tgt > this.goldLin ? 1 : -1) * (dt / 0.35));
        moving = true;
      }
      this.goldMix.set(smoother(0, 1, this.goldLin));
    }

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
    r.toneMapping = toneFor(this.mark);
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
 *   pendingSilver  mark 'zec' only: silver while waiting or seen, gold over 0.35 s on 'confirmed'
 *               (gold means confirmed money). Default false (gold in every state) for older callers;
 *               components/coin/coin.tsx turns it on.
 *   envUrl      URL of studio-env.hdr (default: DEFAULT_ENV, see "environment" above)
 *   reducedMotion  override prefers-reduced-motion
 *   onReady     called once the studio is loaded and the shaders are compiled (fade the canvas in)
 *   onLost      called when the WebGL context is lost (show the still again; make a new coin to retry)
 * Throws if WebGL is not available or MAX_CONTEXTS canvases already run: catch it and show a still image.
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
    setOptions: (o) => coin.setOptions(o),
    snap: () => coin.snap(),
    snapshot: (type, quality) => coin.snapshot(type, quality),
    dispose: () => coin.dispose(),
    get state() { return coin.state; },
    get mark() { return coin.mark; },
    _coin: coin,
  };
}

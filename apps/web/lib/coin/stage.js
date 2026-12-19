/*
  stage.js: coin moves and multi-coin scenes, one WebGL renderer per canvas.

    import { createStage } from './stage.js';
    const stage = createStage(canvas, { scene: 'vault', state: 'buyer' });
    stage.setState('held');      // plays the move into that state
    stage.setProgress(0.4);      // scenes driven by progress (scroll, confirmations)
    stage.setValue(12450);       // scenes driven by a number (pile size, a figure)
    stage.setScrub(0.8);         // freeze at 0.8 s into the current move (null to resume)
    stage.dispose();

  Every move is a deterministic function of (from, to, t): the same t always
  gives the same pose, so a move can be scrubbed and rendered as a still.
  Geometry, materials, the environment and the rigs come from coin.js.

  Rules kept here: DPR capped at 2; the loop stops when nothing moves, when the
  canvas is off-screen and when the tab is hidden; dispose() frees everything
  this stage made; at most MAX_LIVE stages render at once (createStage throws
  past that, so the caller shows the still); prefers-reduced-motion shows the
  final pose of the current state, with no motion.
*/
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import {
  COIN,
  ENV_ROTATION,
  applyRig,
  buildCoinRig,
  geometries,
  loadEnvironment,
  makeRenderer,
  materials,
} from './coin.js';
import { DEFS } from './scenes.js';
import { clamp, qy, rad, smooth } from './motion.js';

export const MAX_LIVE = 2;
let liveCount = 0;

export * from './motion.js';

// ------------------------------------------------------------------ shared geometry
function flipWinding(geo) {
  // Non-indexed: swap the 2nd and 3rd vertex of every triangle in every attribute.
  for (const name of Object.keys(geo.attributes)) {
    const a = geo.attributes[name];
    const n = a.itemSize;
    const arr = a.array;
    for (let i = 0; i < a.count; i += 3) {
      for (let k = 0; k < n; k++) {
        const p = (i + 1) * n + k, q = (i + 2) * n + k;
        const tmp = arr[p];
        arr[p] = arr[q];
        arr[q] = tmp;
      }
    }
    a.needsUpdate = true;
  }
  return geo;
}
function mirrored(geo, sx, sy, sz) {
  const g = (geo.index ? geo.toNonIndexed() : geo.clone());
  g.scale(sx, sy, sz);
  if (sx * sy * sz < 0) flipWinding(g);
  return g;
}

const GEO = {};
/** Small chrome coin with the gate leaves (no cut doorway): disc (mirror) + four leaves (satin). */
function gateMiniGeometry() {
  if (GEO.mini) return GEO.mini;
  const leaf = geometries.gate().leaf;
  // Mini coins are 20-40 px on screen: 56 segments are enough and cut the form-gate scene from ~530k to ~250k triangles.
  const disc = geometries.blank(56).toNonIndexed();
  const leaves = mergeGeometries([leaf.clone(), mirrored(leaf, -1, 1, 1), mirrored(leaf, 1, 1, -1), mirrored(leaf, -1, 1, -1)]);
  GEO.mini = mergeGeometries([disc, leaves], true);
  return GEO.mini;
}
function shadowGeometry() {
  if (!GEO.shadow) {
    GEO.shadow = new THREE.PlaneGeometry(1, 1);
    GEO.shadow.rotateX(-Math.PI / 2);
  }
  return GEO.shadow;
}

// ------------------------------------------------------------------ shaders
const SHADOW_VS = `varying vec2 vUv; varying float vA;
void main() {
  vUv = uv * 2.0 - 1.0;
#ifdef USE_INSTANCING_COLOR
  vA = instanceColor.r;
#else
  vA = 1.0;
#endif
  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
}`;
const SHADOW_FS = `uniform float uOpacity; varying vec2 vUv; varying float vA;
void main() {
  float r = length(vUv);
  float a = (0.55 * exp(-r * r * 9.0) + 0.45 * exp(-r * r * 3.2)) * (1.0 - smoothstep(0.82, 1.0, r)) * vA * uOpacity;
  gl_FragColor = vec4(0.0, 0.0, 0.0, a);
}`;

// A path on the floor (local x along the path, z across): a hairline, a
// brighter travelled part, a faint part ahead, optional tick dots.
const TRACK_VS = `varying vec3 vP; void main() { vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const TRACK_FS = `uniform vec3 uInk; uniform float uX0; uniform float uX1; uniform float uHead; uniform float uTail;
uniform float uTrail; uniform float uAhead; uniform float uW; uniform float uTicks; uniform float uTickR; uniform float uFade;
varying vec3 vP;
void main() {
  float x = vP.x, z = vP.z;
  float aa = fwidth(z) * 1.2 + 1e-5;
  float line = 1.0 - smoothstep(uW - aa, uW + aa, abs(z));
  float inside = step(uX0, x) * step(x, uX1);
  float ax = fwidth(x) * 1.2 + 1e-5;
  float trail = smoothstep(uTail - ax, uTail + ax, x) * (1.0 - smoothstep(uHead - ax, uHead + ax, x));
  float ahead = smoothstep(uHead - ax, uHead + ax, x);
  // a soft fade at both ends of the drawn path
  float ends = smoothstep(uX0, uX0 + uFade, x) * (1.0 - smoothstep(uX1 - uFade, uX1, x));
  float a = line * inside * ends * (trail * uTrail + ahead * uAhead);
  if (uTicks > 0.5) {
    float step_ = (uX1 - uX0) / uTicks;
    float k = floor((x - uX0) / step_ + 0.5);
    float cx = uX0 + k * step_;
    float d = length(vec2(x - cx, z));
    float dot_ = (1.0 - smoothstep(uTickR - aa, uTickR + aa, d)) * step(-0.5, k) * step(k, uTicks + 0.5);
    float passed = step(cx, uHead + 1e-3);
    a = max(a, dot_ * mix(uAhead * 1.6, uTrail * 1.4, passed));
  }
  gl_FragColor = vec4(uInk, clamp(a, 0.0, 1.0));
}`;

// Frosted glass (premultiplied colour in, premultiplied out; replaces what is behind the pane).
const FROST_VS = `varying vec3 vN; varying vec3 vV;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vN = normalize(normalMatrix * normal);
  vV = -mv.xyz;
  gl_Position = projectionMatrix * mv;
}`;
const FROST_FS = `uniform sampler2D uBackdrop; uniform vec2 uRes; uniform float uFrost; uniform float uRefract; uniform float uTint;
varying vec3 vN; varying vec3 vV;
void main() {
  vec3 n = normalize(vN);
  float ndv = clamp(abs(dot(n, normalize(vV))), 0.0, 1.0);
  vec2 uv = gl_FragCoord.xy / uRes - n.xy * uRefract * (1.0 + 3.0 * (1.0 - ndv));
  vec4 b = texture2D(uBackdrop, clamp(uv, vec2(0.001), vec2(0.999)));
  float fres = pow(1.0 - ndv, 3.0);
  // A milky film: a little light scattered by the frost, more at grazing angles (the slab's edges).
  float film = uFrost * (1.0 + 2.5 * fres);
  vec3 col = b.rgb * uTint + vec3(film * 0.9);
  float a = clamp(b.a + film * (1.0 - b.a), 0.0, 1.0);
  gl_FragColor = vec4(col, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
// Separable Gaussian (5 taps with linear filtering, 9-tap quality); clamps HDR highlights on the first pass.
const BLUR_FS = `uniform sampler2D tSrc; uniform vec2 uDir; uniform float uClamp; varying vec2 vUv;
vec4 tap(vec2 o) {
  vec4 c = texture2D(tSrc, vUv + o);
  c = mix(vec4(0.0), c, vec4(equal(c, c)));   // NaN -> 0 (NaN != NaN)
  return clamp(c, vec4(0.0), vec4(uClamp));
}
void main() {
  vec2 o1 = uDir * 1.3846153846, o2 = uDir * 3.2307692308;
  gl_FragColor = tap(vec2(0.0)) * 0.2270270270 + (tap(o1) + tap(-o1)) * 0.3162162162 + (tap(o2) + tap(-o2)) * 0.0702702703;
}`;

// ------------------------------------------------------------------ the stage
class Stage {
  constructor(canvas, opts) {
    const def = DEFS[opts.scene];
    if (!def) throw new Error(`[stage] unknown scene ${opts.scene}`);
    if (liveCount >= MAX_LIVE && !opts.force) throw new Error('[stage] too many live coin stages on this page');
    liveCount++;
    this.canvas = canvas;
    this.opts = opts;
    this.def = def;
    this.name = opts.scene;
    this.mark = def.marks?.includes(opts.mark) ? opts.mark : def.mark;
    this.reduced = opts.reducedMotion ?? matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.still = !!opts.still;
    this.state = def.states.includes(opts.state) ? opts.state : def.initial;
    this.from = opts.intro === false ? this.state : def.prev?.[this.state] ?? this.state;
    this.t0 = performance.now();
    this.clock0 = this.t0;
    this.scrub = null;
    this.progressTarget = clamp(opts.progress ?? def.progress?.initial ?? 0);
    this.progress = this.progressTarget;
    this.progressVel = 0;
    this.value = opts.value ?? def.value?.initial ?? 0;
    this.focus = null;
    this.anchors = opts.anchors ?? null;
    this.memo = {};
    this.visible = true;
    this.ready = false;
    this.dirty = true;
    this.disposed = false;
    this.raf = 0;
    this.last = 0;
    this.times = [];
    this.owned = []; // disposables made by this stage
    this.glasses = []; // frosted panes (see _renderBackdrop)
    this.frost = null;
    this.tracked = [];
    this.blend = null;

    this.renderer = makeRenderer(canvas, { exposure: def.exposure ?? 1 });
    this.scene = new THREE.Scene();
    // def.envRot turns the studio for scenes where coins lie flat (the overhead box would wash them out).
    const er = def.envRot ?? ENV_ROTATION;
    this.scene.environmentRotation.set(er.pitch ?? 0, er.yaw ?? 0, 0);
    this.scene.environmentIntensity = def.envIntensity ?? 1;
    this.camera = new THREE.PerspectiveCamera(def.fov ?? 28, 1, 0.1, 200);
    this.camera.layers.enable(1); // layer 1: glass, left out of the frost backdrop
    this.ink = new THREE.Color(1, 1, 1);
    this._readInk();
    this.ctx = this._context();
    this.measure();
    this.S = def.setup(this.ctx) || {};

    this.ro = new ResizeObserver(() => { this.measure(); this.wake(); });
    this.ro.observe(canvas);
    this.io = new IntersectionObserver((entries) => {
      for (const e of entries) this.visible = e.isIntersecting;
      if (this.visible) this.wake();
    }, { rootMargin: '80px' });
    this.io.observe(canvas);
    this.onVis = () => { if (!document.hidden) this.wake(); };
    document.addEventListener('visibilitychange', this.onVis);

    loadEnvironment(this.renderer, opts.envUrl).then((env) => {
      if (this.disposed) return;
      this.scene.environment = env;
      this.ready = true;
      this.t0 = performance.now();
      this.clock0 = this.t0;
      this.wake();
      opts.onReady?.();
    }).catch((err) => {
      console.warn('[stage] environment failed to load, rendering without it', err);
      this.ready = true;
      this.wake();
      opts.onReady?.();
    });
  }

  _readInk() {
    try {
      const c = getComputedStyle(this.canvas).color;
      const m = c.match(/[\d.]+/g);
      if (m && m.length >= 3) this.ink.setRGB(+m[0] / 255, +m[1] / 255, +m[2] / 255, THREE.SRGBColorSpace);
    } catch { /* keep white */ }
  }

  measure() {
    const rect = this.canvas.getBoundingClientRect();
    this.cssW = Math.max(1, rect.width || this.canvas.clientWidth || 1);
    this.cssH = Math.max(1, rect.height || this.canvas.clientHeight || 1);
    this.pr = Math.min(window.devicePixelRatio || 1, 2);
    this.renderer.setPixelRatio(this.pr);
    this.renderer.setSize(this.cssW, this.cssH, false);
    this.camera.aspect = this.cssW / this.cssH;
    this.portrait = this.camera.aspect < 0.85;
    this.dirty = true;
    this._fit();
  }

  /** Point the camera so the scene's view box (world units) fits the canvas. */
  _fit() {
    const v = typeof this.def.view === 'function' ? this.def.view(this.ctx) : this.def.view;
    const fov = v.fov ?? this.def.fov ?? 28;
    this.camera.fov = fov;
    const tanH = Math.tan(rad(fov) / 2);
    const dist = Math.max(v.h / 2 / tanH, v.w / 2 / (tanH * this.camera.aspect)) * (v.margin ?? 1);
    const el = rad(v.elev ?? 0);
    const cx = v.x ?? 0, cy = v.y ?? 0;
    this.camera.position.set(cx, cy + dist * Math.sin(el), dist * Math.cos(el));
    this.camera.lookAt(cx, cy, 0);
    this.camera.updateProjectionMatrix();
    this.dist = dist;
    this.wpp = (2 * dist * tanH) / this.cssH; // world units per CSS px at the look-at plane
    this.viewBox = v;
  }

  _context() {
    const stage = this;
    const M = materials();
    return {
      THREE,
      get stage() { return stage; },
      get scene() { return stage.scene; },
      get camera() { return stage.camera; },
      get portrait() { return stage.portrait; },
      get aspect() { return stage.camera.aspect; },
      get wpp() { return stage.wpp; },
      get cssW() { return stage.cssW; },
      get cssH() { return stage.cssH; },
      get anchors() { return stage.anchors; },
      get mark() { return stage.mark; },
      get ink() { return stage.ink; },
      get memo() { return stage.memo; },
      materials: M,
      geometries,
      add(...objs) { stage.scene.add(...objs); return objs[0]; },
      own(x) { stage.owned.push(x); return x; },
      /** Objects whose pose is blended when a move is interrupted. */
      track(...objs) { stage.tracked.push(...objs); return objs[0]; },
      /** One coin: { obj (pose this group), rig }. */
      coin(mark = stage.mark, { glow = false, parent = stage.scene } = {}) {
        const rig = buildCoinRig(mark, { glow });
        const obj = new THREE.Group();
        obj.add(rig.root);
        parent.add(obj);
        stage.owned.push(rig);
        return { obj, rig, apply: (p) => applyRig(rig, p) };
      },
      /** Many coins in one draw batch: kind 'zec' | 'mini' (chrome with gate leaves) | 'blank' (chrome disc). */
      instanced(kind, count, parent = stage.scene) {
        const geo = kind === 'zec' ? geometries.zec().merged : kind === 'mini' ? gateMiniGeometry() : geometries.blank();
        const mat = kind === 'zec' ? [M.gold, M.goldSatin, M.goldSatin] : kind === 'mini' ? [M.mirror, M.satin] : M.mirror;
        const mesh = new THREE.InstancedMesh(geo, mat, count);
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        mesh.frustumCulled = false;
        parent.add(mesh);
        stage.owned.push(mesh);
        const m = new THREE.Matrix4();
        const s = new THREE.Vector3();
        return {
          mesh,
          set(i, pos, q, scale = 1) {
            if (scale <= 0) m.makeScale(0, 0, 0);
            else m.compose(pos, q, s.setScalar(scale));
            mesh.setMatrixAt(i, m);
          },
          commit() { mesh.instanceMatrix.needsUpdate = true; },
        };
      },
      /** Soft contact shadows lying in the parent's XZ plane. set(i, x, y, z, sx, sz, rotY, alpha). */
      shadows(count, parent = stage.scene, opacity = 0.6) {
        const mat = new THREE.ShaderMaterial({
          uniforms: { uOpacity: { value: opacity } },
          vertexShader: SHADOW_VS,
          fragmentShader: SHADOW_FS,
          transparent: true,
          depthWrite: false,
        });
        const mesh = new THREE.InstancedMesh(shadowGeometry(), mat, count);
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        mesh.frustumCulled = false;
        mesh.renderOrder = -2;
        const c = new THREE.Color();
        for (let i = 0; i < count; i++) mesh.setColorAt(i, c.setRGB(0, 0, 0));
        parent.add(mesh);
        stage.owned.push(mesh, mat);
        const m = new THREE.Matrix4(), p = new THREE.Vector3(), s = new THREE.Vector3(), q = new THREE.Quaternion();
        return {
          mesh,
          mat,
          set(i, x, y, z, sx, sz, rotY = 0, alpha = 1) {
            m.compose(p.set(x, y, z), qy(rotY, q), s.set(sx, 1, sz));
            mesh.setMatrixAt(i, m);
            mesh.setColorAt(i, c.setRGB(alpha, 0, 0));
          },
          commit() {
            mesh.instanceMatrix.needsUpdate = true;
            if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
          },
        };
      },
      /**
       * Frosted glass: a rounded slab. Its front faces show the scene behind them blurred (the frost
       * pass, see _renderBackdrop) and replace what was drawn there; a second shell adds the studio's
       * reflections (Fresnel, bright on the rounded edges). No transmission pass: we control the blur,
       * clamp HDR highlights before blurring, and keep the canvas transparent.
       */
      glass({ w, h, d, r = 0.12, frost = 0.045, refract = 0.012, tint = 0.92 } = {}) {
        const geo = new RoundedBoxGeometry(w, h, d, 6, Math.min(r, d / 2 - 1e-3, w / 2, h / 2));
        const F = stage._frost();
        const mat = new THREE.ShaderMaterial({
          uniforms: {
            uBackdrop: { value: F.c.texture },
            uRes: F.res,
            uFrost: { value: frost },
            uRefract: { value: refract },
            uTint: { value: tint },
          },
          vertexShader: FROST_VS,
          fragmentShader: FROST_FS,
          transparent: true,
          depthWrite: false,
          blending: THREE.CustomBlending,
          blendEquation: THREE.AddEquation,
          blendSrc: THREE.OneFactor,
          blendDst: THREE.ZeroFactor,
          blendSrcAlpha: THREE.OneFactor,
          blendDstAlpha: THREE.ZeroFactor,
        });
        const shell = new THREE.MeshPhysicalMaterial({
          color: 0x000000,
          metalness: 0,
          roughness: 0.1,
          ior: 1.5,
          specularIntensity: 1,
          transparent: true,
          depthWrite: false,
          blending: THREE.CustomBlending,
          blendEquation: THREE.AddEquation,
          blendSrc: THREE.OneFactor,
          blendDst: THREE.OneFactor,
          blendSrcAlpha: THREE.ZeroFactor,
          blendDstAlpha: THREE.OneFactor,
        });
        const group = new THREE.Group();
        const body = new THREE.Mesh(geo, mat);
        const gloss = new THREE.Mesh(geo, shell);
        body.renderOrder = 5;
        gloss.renderOrder = 6;
        for (const m of [body, gloss]) { m.layers.set(1); }
        group.add(body, gloss);
        stage.glasses.push(group);
        stage.owned.push(geo, mat, shell);
        return group;
      },
      /** A path on the floor plane along x from x0 to x1 (see TRACK_FS). */
      path({ x0, x1, width = 0.012, ticks = 0, tickR = 0.035, depth = 0.2, fade = 0.4 } = {}) {
        const len = x1 - x0;
        const geo = new THREE.PlaneGeometry(len, depth);
        geo.rotateX(-Math.PI / 2);
        geo.translate((x0 + x1) / 2, 0, 0);
        const mat = new THREE.ShaderMaterial({
          uniforms: {
            uInk: { value: stage.ink },
            uX0: { value: x0 }, uX1: { value: x1 }, uHead: { value: x0 }, uTail: { value: x0 },
            uTrail: { value: 0.5 }, uAhead: { value: 0.16 }, uW: { value: width },
            uTicks: { value: ticks }, uTickR: { value: tickR }, uFade: { value: fade },
          },
          vertexShader: TRACK_VS,
          fragmentShader: TRACK_FS,
          transparent: true,
          depthWrite: false,
          extensions: { derivatives: true },
        });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.renderOrder = -3;
        stage.owned.push(geo, mat);
        return mesh;
      },
      /** A hairline ring (orbit paths). */
      ring(radius, opacity = 0.16) {
        const geo = new THREE.TorusGeometry(radius, 0.005, 6, 220);
        const mat = new THREE.MeshBasicMaterial({ color: stage.ink, transparent: true, opacity, depthWrite: false });
        stage.owned.push(geo, mat);
        return new THREE.Mesh(geo, mat);
      },
      /** CSS px (from the canvas's top-left) to world x, y on the look-at plane. */
      px(x, y) {
        const v = stage.viewBox;
        return { x: (v.x ?? 0) + (x - stage.cssW / 2) * stage.wpp, y: (v.y ?? 0) - (y - stage.cssH / 2) * stage.wpp };
      },
    };
  }

  // ---------------------------------------------------------------- control
  setState(s) {
    if (!this.def.states.includes(s)) return;
    if (s === this.state && !this.def.replayOnSame) return;
    this._change(this.state, s);
  }
  replay() {
    const from = this.def.prev?.[this.state] ?? this.state;
    this.memo = {};
    this.blend = null;
    this.from = from;
    this.t0 = performance.now();
    this.def.onReplay?.(this.ctx, this.S);
    this.wake();
  }
  _change(from, to) {
    // Remember where the tracked objects are, so an interrupted move blends instead of jumping.
    const busy = this._lastBusy;
    if (busy && !this.reduced) {
      this.blend = {
        start: performance.now(),
        dur: (this.def.blend ?? 0.32) * 1000,
        poses: this.tracked.map((o) => ({ o, p: o.position.clone(), q: o.quaternion.clone(), s: o.scale.clone() })),
      };
    } else this.blend = null;
    this.memo = {};
    this.def.onChange?.(this.ctx, this.S, from, to, this.memo);
    this.from = from;
    this.state = to;
    this.t0 = performance.now();
    if (this.scrub != null) this.scrub = 0;
    this.wake();
  }
  setProgress(p) {
    this.progressTarget = clamp(p);
    this.wake();
  }
  setValue(v) {
    if (v === this.value) return;
    const old = this.value;
    this.value = v;
    this.def.onValue?.(this.ctx, this.S, old, v, this);
    this.wake();
  }
  setFocus(i) {
    if (i === this.focus) return;
    this.focus = i;
    this.opts.onFocus?.(i);
    this.wake();
  }
  setAnchors(a) {
    this.anchors = a;
    this.dirty = true;
    this.wake();
  }
  setScrub(t) {
    this.scrub = t == null ? null : Math.max(0, t);
    if (t == null) this.t0 = performance.now() - (this._lastT ?? 0) * 1000;
    this.dirty = true;
    this.wake();
  }
  setReducedMotion(r) {
    this.reduced = !!r;
    this.dirty = true;
    this.wake();
  }
  setMark(m) {
    if (!this.def.marks?.includes(m) || m === this.mark) return;
    this.mark = m;
    this.def.setMark?.(this.ctx, this.S, m);
    this.dirty = true;
    this.wake();
  }
  /** Index of the coin under a CSS px point (scenes that support it), or null. */
  pick(x, y) {
    return this.def.pick ? this.def.pick(this.ctx, this.S, x, y) : null;
  }
  /** Duration of the current move in seconds (for the scrub slider). */
  get duration() {
    const d = this.def.duration;
    return typeof d === 'function' ? d(this.from, this.state, this) : d ?? 2;
  }
  stats() {
    const n = this.times.length;
    const avg = n ? this.times.reduce((a, b) => a + b, 0) / n : 0;
    const max = n ? Math.max(...this.times) : 0;
    return { avgMs: avg, maxMs: max, frames: n, drawCalls: this.renderer.info.render.calls, triangles: this.renderer.info.render.triangles };
  }
  /** Render now and return a data URL of the frame (transparent background); type 'image/webp' for stills. */
  snapshot(type = 'image/png', quality) {
    this._frame(performance.now(), true);
    return this.canvas.toDataURL(type, quality);
  }

  /** Render targets and the blur for frosted glass (made on first use). */
  _frost() {
    if (this.frost) return this.frost;
    const rt = () => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: true, colorSpace: THREE.LinearSRGBColorSpace });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      uniforms: { tSrc: { value: null }, uDir: { value: new THREE.Vector2() }, uClamp: { value: 5 } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: BLUR_FS,
      depthTest: false,
      depthWrite: false,
      blending: THREE.NoBlending,
    }));
    quad.frustumCulled = false;
    const scene = new THREE.Scene();
    scene.add(quad);
    this.frost = { a: rt(), b: rt(), c: rt(), quad, scene, cam: new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), res: { value: new THREE.Vector2(1, 1) } };
    this.frost.b.depthBuffer = false;
    this.owned.push(this.frost.a, this.frost.b, this.frost.c, quad.geometry, quad.material);
    return this.frost;
  }

  /** The frost pass: everything but the glass at half size, clamped and blurred at quarter size. */
  _renderBackdrop() {
    const F = this._frost();
    const r = this.renderer;
    const W = Math.max(2, Math.round((this.cssW * this.pr) / 2)), H = Math.max(2, Math.round((this.cssH * this.pr) / 2));
    const w = Math.max(1, W >> 1), h = Math.max(1, H >> 1);
    if (F.a.width !== W || F.a.height !== H) F.a.setSize(W, H);
    if (F.b.width !== w || F.b.height !== h) { F.b.setSize(w, h); F.c.setSize(w, h); }
    F.res.value.set(this.cssW * this.pr, this.cssH * this.pr);
    const prevTarget = r.getRenderTarget();
    const prevAlpha = r.getClearAlpha();
    const cc = r.getClearColor(new THREE.Color());
    r.setClearColor(0x000000, 0);
    this.camera.layers.set(0);
    r.setRenderTarget(F.a);
    r.clear();
    r.render(this.scene, this.camera);
    this.camera.layers.enable(1);
    // Two separable Gaussian passes at quarter size: a -> b (x), b -> c (y), c -> b (x, wider), b -> c (y, wider).
    const m = F.quad.material;
    const pass = (src, dst, dx, dy, clampV) => {
      m.uniforms.tSrc.value = src.texture;
      m.uniforms.uDir.value.set(dx, dy);
      m.uniforms.uClamp.value = clampV;
      r.setRenderTarget(dst);
      r.render(F.scene, F.cam);
    };
    // def.frost: { blur (texel spread of the first pair), passes (1 or 2 pairs), clamp (HDR cap) }.
    const fd = this.def.frost ?? {};
    const k = fd.blur ?? 1, cap = fd.clamp ?? 2;
    pass(F.a, F.b, k / W, 0, cap);
    pass(F.b, F.c, 0, k / h, 1e4);
    if ((fd.passes ?? 2) > 1) {
      pass(F.c, F.b, (2 * k) / w, 0, 1e4);
      pass(F.b, F.c, 0, (2 * k) / h, 1e4);
    }
    r.setRenderTarget(prevTarget);
    r.setClearColor(cc, prevAlpha);
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    liveCount--;
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
    this.io.disconnect();
    document.removeEventListener('visibilitychange', this.onVis);
    this.def.dispose?.(this.ctx, this.S);
    for (const x of this.owned) x.dispose?.();
    this.renderer.dispose();
    this.renderer.forceContextLoss?.();
  }

  // ---------------------------------------------------------------- frame
  wake() {
    if (this.raf || this.disposed || document.hidden) return;
    this.last = performance.now();
    this.raf = requestAnimationFrame((now) => this._loop(now));
  }
  _loop(now) {
    this.raf = 0;
    if (this.disposed || !this.ready || !this.visible || document.hidden) return;
    const more = this._frame(now, false);
    if (more) this.raf = requestAnimationFrame((n) => this._loop(n));
  }
  _frame(now, force) {
    const t0 = performance.now();
    const dt = Math.min(Math.max((now - this.last) / 1000, 0), 1 / 20);
    this.last = now;
    const settled = this.reduced || this.still;

    // Progress follows its target on a near-critical spring (exact while scrubbing or reduced).
    if (settled || this.scrub != null) {
      this.progress = this.progressTarget;
      this.progressVel = 0;
    } else {
      const k = 60, c = 2 * 0.86 * Math.sqrt(k);
      const a = k * (this.progressTarget - this.progress) - c * this.progressVel;
      this.progressVel += a * dt;
      this.progress += this.progressVel * dt;
    }
    const pMoving = Math.abs(this.progress - this.progressTarget) > 1e-4 || Math.abs(this.progressVel) > 1e-4;

    const t = settled ? 1e4 : this.scrub != null ? this.scrub : (now - this.t0) / 1000;
    const clock = settled ? 0 : this.scrub != null ? this.scrub : (now - this.clock0) / 1000;
    this._lastT = t;
    const f = {
      from: settled ? this.state : this.from,
      to: this.state,
      t,
      clock,
      dt: settled ? 0 : dt,
      p: this.progress,
      value: this.value,
      focus: this.focus,
      reduced: settled,
      scrubbing: this.scrub != null,
      memo: this.memo,
    };
    let busy = !!this.def.pose(this.ctx, this.S, f);
    this._lastBusy = busy;

    // Blend from where things were when the move was interrupted.
    if (this.blend && !settled && this.scrub == null) {
      const w = smooth(0, 1, (now - this.blend.start) / this.blend.dur);
      for (const { o, p, q, s } of this.blend.poses) {
        o.position.lerpVectors(p, o.position, w);
        o.quaternion.slerpQuaternions(q, o.quaternion, w);
        o.scale.lerpVectors(s, o.scale, w);
      }
      if (w >= 1) this.blend = null;
      else busy = true;
    }

    if (this.glasses.length) this._renderBackdrop();
    this.renderer.render(this.scene, this.camera);
    const ms = performance.now() - t0;
    if (!force) {
      this.times.push(ms);
      if (this.times.length > 90) this.times.shift();
    }
    this.dirty = false;
    this.opts.onFrame?.(ms);
    return !settled && this.scrub == null && (busy || pMoving);
  }
}

/**
 * createStage(canvas, options) -> handle
 *   scene     one of SCENE_NAMES
 *   state     a state of that scene (see sceneInfo(name).states)
 *   progress  0..1 for progress-driven scenes; value: a number for value-driven ones
 *   mark      'zec' | 'gate' where the scene allows both
 *   intro     play the move into the first state (default true)
 *   still     render the settled pose once, no motion
 *   anchors   slide: { from: {x, y, d}, to: {x, y, d} } in CSS px from the canvas's top-left
 *   reducedMotion  override prefers-reduced-motion
 * Throws when WebGL is missing or MAX_LIVE stages already run: show the still.
 */
export function createStage(canvas, options = {}) {
  const s = new Stage(canvas, options);
  return {
    setState: (x) => s.setState(x),
    setProgress: (p) => s.setProgress(p),
    setValue: (v) => s.setValue(v),
    setFocus: (i) => s.setFocus(i),
    setAnchors: (a) => s.setAnchors(a),
    setScrub: (t) => s.setScrub(t),
    setReducedMotion: (r) => s.setReducedMotion(r),
    setMark: (m) => s.setMark(m),
    replay: () => s.replay(),
    pick: (x, y) => s.pick(x, y),
    stats: () => s.stats(),
    snapshot: (type, quality) => s.snapshot(type, quality),
    dispose: () => s.dispose(),
    get state() { return s.state; },
    get duration() { return s.duration; },
    _stage: s,
  };
}

/** Static facts about a scene, for controls. */
export function sceneInfo(name) {
  const d = DEFS[name];
  if (!d) return null;
  return {
    name,
    title: d.title,
    kind: d.kind,
    use: d.use,
    states: d.states,
    initial: d.initial,
    marks: d.marks ?? [d.mark],
    mark: d.mark,
    progress: d.progress ?? null,
    value: d.value ?? null,
    hover: !!d.pick,
  };
}
export const SCENE_NAMES = Object.keys(DEFS);
export { COIN };

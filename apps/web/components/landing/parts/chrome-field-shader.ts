// The liquid chrome field behind the wordmark hero (chrome-field.tsx): one full-screen triangle and one
// fragment shader, WebGL2, no three.js.
//
// What it draws: a bed of glossy black droplets (metaballs) with a few silver ones, seen from slightly
// above, lit by a dark studio (two softboxes and a strip) and by a small light that follows the pointer.
//
//   1. Screen to surface: q is the pixel in units of the shorter side, y up. A perspective (z) makes the
//      droplets smaller toward the top, so the bed recedes in rows, then a slow domain warp keeps the grid
//      from showing.
//   2. Droplets: one droplet per unit cell, jittered and wobbling; the field sums the 3 x 3 neighbouring
//      cells with a kernel of finite reach ((1 - d²/R²)³, R < 1.2), so no cell border ever shows.
//   3. Surface: the field above the iso level T becomes a height (a square root, so each droplet's edge
//      is steep like a real drop's), and its analytic gradient gives the normal. No extra field samples.
//   4. Light: Fresnel mixes a near-black base with the studio reflected about the normal; silver droplets
//      reflect most of it, black glass only at grazing angles and in the bright softboxes. The softboxes
//      only show where the surface curves (a flat plateau would mirror a whole box as a hard-edged plate),
//      and their edges are never razor sharp. About 8% of the droplets are silver at the edges of the frame
//      and about 40% in the focus, so the field reads as mercury around the coin and the card. On landscape
//      screens the droplets shrink away toward the left third and the top left, so the tagline and the lead
//      sit on a quiet gradient, as in the mockup.
//   5. Depth of field, faked: away from the focus (lower right) and toward the top, the iso edge softens,
//      the normals flatten and the highlights widen and dim, which reads as out of focus: out of focus only
//      the broad key lobe lights a droplet (a filled disc, like a real bokeh highlight), the crisp softboxes
//      fade out (mirrored in a flattened top they drew a ring with a dark centre). Scrolling the hero away
//      defocuses and dims the whole field.
//   6. ACES tone map, a faint warm tint (the site's stone greys), sRGB and one 8-bit step of dither, so the
//      dark gradients never band.
//
// Uniforms are set by chrome-field.tsx each frame; their meaning is next to each one below.

export const FIELD_VERT = /* glsl */ `#version 300 es
// A full-screen triangle from gl_VertexID: no buffers, no attributes.
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}
`;

export const FIELD_FRAG = /* glsl */ `#version 300 es
precision highp float;

uniform vec2 uRes;      // drawing buffer, px
uniform float uTime;    // s
uniform vec2 uPtr;      // pointer light, in q units (see below); rests top right without a pointer
uniform float uPtrOn;   // 0..1, the pointer is over the page (smoothed)
uniform float uRipple;  // 0..1, ring energy from recent pointer movement (decays)
uniform float uScroll;  // 0..1, how far the hero has scrolled away
uniform float uIntro;   // 0..1, the droplets condense on load
uniform float uDensity; // droplets per unit of the shorter side at the focus depth

out vec4 fragColor;

const float T = 0.22;      // iso level of the droplet edge
const float H0 = 0.46;     // droplet height scale (surface units)

// Hashes without sin (stable across GPUs): Dave Hoskins, "Hash without Sine".
vec2 hash22(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}
float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

// Screen (q) to surface coordinates: perspective, density, slow drift and warp.
vec2 surface(vec2 q, float hh, float t) {
  float z = 1.0 / (1.0 - 0.45 * q.y / hh);
  vec2 P = q * z * uDensity;
  P.x += t * 0.035;
  P += 0.14 * vec2(sin(P.y * 0.47 + t * 0.13), sin(P.x * 0.41 - t * 0.11 + 1.7));
  return P;
}

// Rectangular softbox seen in direction R: centre direction K, half sizes w (across) and h (along up),
// edge softness e (rounded corners, so even a large mirrored box has no straight cut). Returns 0..1.
float softbox(vec3 R, vec3 K, float w, float h, float e) {
  float d = dot(R, K);
  if (d <= 0.0) return 0.0;
  vec3 ku = normalize(cross(vec3(0.0, 1.0, 0.0), K));
  vec3 kv = cross(K, ku);
  vec3 l = R / d - K;
  vec2 a = abs(vec2(dot(l, ku), dot(l, kv)));
  float r = min(min(w, h), 2.0 * e);
  vec2 qd = a - vec2(w, h) + r;
  float sd = length(max(qd, 0.0)) + min(max(qd.x, qd.y), 0.0) - r;
  return 1.0 - smoothstep(-e, e, sd);
}

// The studio: near black, a key up left (soft lobe and crisp softbox), a tall strip right, a thin strip on top.
// curv (0..1): how much the surface curves here; the softboxes fade out on flat plateaus.
vec3 studio(vec3 R, float bl, float curv) {
  float e = 0.035 + 0.3 * bl;
  // The crisp boxes only in focus; out of focus the lobe alone (widening) lights the droplet.
  float dim = (1.0 - smoothstep(0.35, 0.75, bl)) / (1.0 + 4.0 * bl);
  float c = 0.0015 + 0.006 * smoothstep(-0.3, 1.0, R.y);
  // The key: a broad soft lobe up left (a crescent of light on each droplet's upper left) around a crisp
  // softbox (the sharp highlight inside it).
  vec3 K = normalize(vec3(-0.5, 0.62, 0.6));
  c += 1.5 / (1.0 + 1.5 * bl) * pow(max(dot(R, K), 0.0), mix(3.0, 1.4, bl));
  c += 40.0 * dim * curv * softbox(R, K, 0.12, 0.07, e);
  // A faint bounce from the lower right keeps the far side of each droplet from vanishing.
  c += 0.025 * pow(1.0 - clamp(R.z, 0.0, 1.0), 4.0) * smoothstep(0.1, 0.8, 0.6 * R.x - 0.8 * R.y);
  c += 8.0 * dim * curv * softbox(R, normalize(vec3(0.78, 0.15, 0.61)), 0.045, 0.36, e * 1.6);
  c += 8.0 * dim * curv * softbox(R, normalize(vec3(0.10, 0.90, 0.42)), 0.5, 0.016, e);
  return vec3(c);
}

vec3 aces(vec3 x) {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}

void main() {
  float m = min(uRes.x, uRes.y);
  vec2 q = (gl_FragCoord.xy - 0.5 * uRes) / m;
  float hh = 0.5 * uRes.y / m;
  float hw = 0.5 * uRes.x / m;
  float t = uTime;

  // Depth of field: sharp around the lower right (behind the coin and the card), soft toward the edges
  // and the top. Portrait screens focus higher, behind the coin under the wordmark, on a shorter band, so
  // the lead and the buttons below it sit on a soft field.
  float land = smoothstep(0.7, 1.4, hw / hh);
  vec2 fc = vec2(mix(0.05, 0.32, land) * hw * 2.0, mix(0.15, -0.22, land) * hh * 2.0);
  float bl = smoothstep(0.16, 0.95, length((q - fc) * vec2(0.72 / max(hw, 0.5), mix(1.25, 0.62, land) / hh)));
  bl = max(bl, smoothstep(0.15, 0.95, q.y / hh) * 0.85);
  bl = clamp(bl + 0.55 * uScroll, 0.0, 1.0);

  // Surface position of this pixel and of the pointer, then the pointer's ripple ring.
  vec2 P = surface(q, hh, t);
  vec2 Pp = surface(uPtr, hh, t);
  vec2 dp = P - Pp;
  float dl = length(dp);
  // The ring and the pointer's swell keep their size on screen whatever the density (tuned at 8.4).
  float ds = 8.4 / uDensity;
  if (uRipple > 0.002) {
    P += dp / (dl + 1e-3) * uRipple * (0.2 / ds) * sin(dl * ds * 4.2 - t * 5.0) * exp(-dl * ds * 0.5);
  }

  // The droplets: 3 x 3 cells, finite kernel, analytic gradient.
  vec2 ip = floor(P), fp = P - ip;
  float F = 0.0, wsum = 0.0, metal = 0.0;
  // Share of silver droplets: 8% out of focus, 40% in it (a soft threshold: no droplet switches at a line).
  float thr = mix(0.6, 0.92, smoothstep(0.0, 0.6, bl));
  // Landscape: a calm left third and top left (droplets shrink below the iso level there; the skirt leaves a
  // soft gradient). Portrait keeps its bed: the lead has its own scrim, and the focus is under the word.
  float calm = mix(0.1, 1.0, smoothstep(-0.6, 0.15, q.x / hw - 0.2 * q.y / hh));
  calm = mix(1.0, calm, land);
  vec2 dF = vec2(0.0);
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 g = vec2(float(i), float(j));
      vec2 id = ip + g;
      vec2 h = hash22(id);
      float h2 = hash12(id + 17.31);
      vec2 c = g + 0.5 + 0.25 * vec2(sin(t * (0.21 + 0.17 * h.x) + 6.2832 * h.y), sin(t * (0.19 + 0.15 * h.y) + 6.2832 * h.x));
      vec2 d = fp - c;
      float R = mix(0.62, 1.02, h2 * h2);
      float grow = smoothstep(h.x * 0.55, h.x * 0.55 + 0.45, uIntro);
      vec2 wc = ip + c - Pp;
      float A = calm * grow * (1.0 + uPtrOn * 0.5 * exp(-dot(wc, wc) * 0.3 * ds * ds)) * (0.82 + 0.18 * sin(t * 0.5 + 6.2832 * h2));
      float x = dot(d, d) / (R * R);
      if (x < 1.0) {
        float k = 1.0 - x;
        float k2 = k * k;
        float v = A * k2 * k;
        F += v;
        dF += A * 3.0 * k2 * (-2.0 * d / (R * R));
        metal += v * smoothstep(thr - 0.04, thr + 0.04, fract(h2 * 7.13));
        wsum += v;
      }
    }
  }
  metal = wsum > 1e-4 ? metal / wsum : 0.0;

  // Height and normal. The smooth max with 0 softens the drop edge as the focus goes.
  float wb = 0.075 + 0.22 * bl;
  float e = F - T;
  float sq = sqrt(e * e + wb * wb);
  float s = 0.5 * (e + sq) + 1e-4;
  float dsdF = 0.5 * (1.0 + e / sq);
  vec2 gH = H0 * 0.5 / sqrt(s) * dsdF * dF;
  float gLen = length(gH);
  gH /= 1.0 + gLen / 6.0;  // soft limit: the steep rim keeps a gradient instead of a flat collar
  gH *= 1.0 - 0.55 * bl;
  // Curvature: how fast the slope turns, per droplet width (screen derivatives; this is uniform control
  // flow). Where two droplets merge into a flat plateau it is near 0, and the softboxes fade out there.
  float kd = (length(dFdx(gH)) + length(dFdy(gH))) * m / uDensity;
  float curv = smoothstep(0.25, 1.2, kd);
  vec3 N = normalize(vec3(-gH, 1.0));
  vec3 V = vec3(0.0, 0.0, 1.0);
  vec3 Rv = reflect(-V, N);
  float ndv = max(dot(N, V), 0.0);

  // Reflection: the studio plus the pointer light (a small round source above the surface).
  vec3 refl = studio(Rv, bl, curv);
  vec3 L = normalize(vec3((uPtr - q) * 1.5, 0.42));
  vec3 Hh = normalize(L + V);
  float shin = mix(1400.0, 36.0, bl);
  float spec = pow(max(dot(N, Hh), 0.0), shin) * mix(90.0, 2.5, bl) * (0.35 + 0.65 * uPtrOn);
  refl += vec3(spec);
  // Only the droplets reflect. Outside them (the soft skirt below the iso level, which exists to blur the
  // edges out of focus) the slope flips along the straight valley between two droplets; lit, it would draw
  // grey plates with polygon edges. The skirt fades to the dark floor over the same softness instead.
  refl *= smoothstep(-wb, 0.5 * wb, e);

  float F0 = mix(0.045, 0.5, metal);
  float fres = F0 + (1.0 - F0) * pow(1.0 - ndv, 5.0);
  vec3 base = vec3(mix(0.0035, 0.0, metal));
  vec3 col = base * (1.0 - fres) + refl * fres;

  // Exposure: vignette, the scroll dim, a soft lift toward the lower right where the field is in focus.
  float vig = mix(1.0, 0.5, smoothstep(0.35, 1.35, length(q * vec2(0.62 / max(hw, 0.5), 0.9 / hh))));
  col *= vig * mix(1.0, 0.55, bl) * (1.0 - 0.45 * uScroll) * (0.55 + 0.45 * smoothstep(0.0, 0.6, uIntro));

  col = aces(col);
  col *= vec3(1.0, 0.988, 0.972);
  col = pow(col, vec3(1.0 / 2.2));
  col += (hash12(gl_FragCoord.xy + fract(t) * 91.7) - 0.5) / 255.0;
  fragColor = vec4(col, 1.0);
}
`;

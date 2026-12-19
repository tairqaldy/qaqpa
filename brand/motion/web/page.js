/* page.js: wires the motion mock. Three WebGL contexts at most: the hero,
   the 96 px loader, and the shared one behind the 48 and 24 px coins. */
import { createCoin, hasWebGL, TIMING } from './coin.js';

const qs = new URLSearchParams(location.search);
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;

let mark = qs.get('mark') === 'q' ? 'q' : 'gate';

// ?at=<id>: drop the sections above <id> so it starts at the top. Headless
// Chrome screenshots of a scrolled page come out blank, so stills use this
// instead of #app.
const atEl = qs.get('at') && document.getElementById(qs.get('at'));
if (atEl) {
  for (let el = atEl.previousElementSibling; el; el = el.previousElementSibling) {
    if (el.tagName === 'SECTION') el.style.display = 'none';
  }
}
const webgl = !qs.has('nowebgl') && hasWebGL();
const coins = [];

function fallback(canvas, kind = '') {
  const fig = document.createElement('figure');
  fig.className = `fallback ${kind}`;
  fig.innerHTML = '<img src="assets/turn-00.png" alt="The Qaqpa coin"><figcaption>3D preview needs WebGL</figcaption>';
  canvas.replaceWith(fig);
  return null;
}

function make(canvas, opts, kind) {
  if (!canvas) return null;
  if (!webgl) return fallback(canvas, kind);
  try {
    const c = createCoin(canvas, { mark, ...opts });
    coins.push(c);
    return c;
  } catch (err) {
    console.warn('[mock] WebGL coin failed', err);
    return fallback(canvas, kind);
  }
}

// ------------------------------------------------------------ 1. hero
const heroSec = document.getElementById('top');
const heroCanvas = document.getElementById('hero-canvas');
const heroCopy = document.getElementById('hero-copy');
const heroEnd = document.getElementById('hero-end');
const heroHint = document.getElementById('hero-hint');
const hero = heroSec.style.display === 'none' ? null : make(heroCanvas, {
  turnPeriod: TIMING.turnHero,
  float: true,
  pointerTilt: 1,
  fov: 30,
  distance: 7,
  haloSize: 5.4,
  yaw: -0.7,
}, 'fallback--hero');

const forcedHero = qs.has('hero') ? clamp(parseFloat(qs.get('hero')) || 0) : null;

function heroProgress() {
  if (forcedHero != null) return forcedHero;
  const r = heroSec.getBoundingClientRect();
  const total = heroSec.offsetHeight - window.innerHeight;
  return total > 0 ? clamp(-r.top / total) : 0;
}

function layoutHero() {
  const p = heroProgress();
  const W = heroCanvas.clientWidth || window.innerWidth;
  const H = heroCanvas.clientHeight || window.innerHeight;
  const wide = W >= 900;
  const start = wide
    ? { x: 0.205 * W, y: 0.015 * H, d: Math.min(0.6 * H, 0.42 * W) }
    : { x: 0, y: -0.2 * H, d: Math.min(0.64 * W, 0.34 * H) };
  const end = wide
    ? { x: 0, y: -0.055 * H, d: Math.min(0.62 * H, 0.5 * W) }
    : { x: 0, y: -0.075 * H, d: Math.min(0.84 * W, 0.46 * H) };
  // Reduced motion: the coin jumps between the two places instead of moving.
  const m = reduced ? (p > 0.25 ? 1 : 0) : smooth(0.0, 0.42, p);
  if (hero) {
    hero.setLayout({ x: lerp(start.x, end.x, m), y: lerp(start.y, end.y, m), d: lerp(start.d, end.d, m) });
    hero.setDrive({ faceOn: smooth(0.04, 0.4, p), open: smooth(0.46, 0.8, p) });
  }
  const out = smooth(0.02, 0.2, p);
  heroCopy.style.opacity = String(1 - out);
  heroCopy.style.transform = reduced ? '' : `translateY(${-40 * out}px)`;
  heroCopy.style.visibility = out > 0.99 ? 'hidden' : '';
  heroEnd.style.opacity = String(smooth(0.76, 0.9, p));
  heroEnd.style.transform = reduced ? '' : `translateY(${16 * (1 - smooth(0.76, 0.9, p))}px)`;
  heroHint.style.opacity = String(1 - smooth(0, 0.05, p));
}

let layoutQueued = false;
function queueLayout() {
  if (layoutQueued) return;
  layoutQueued = true;
  requestAnimationFrame(() => { layoutQueued = false; layoutHero(); });
}
addEventListener('scroll', queueLayout, { passive: true });
addEventListener('resize', queueLayout);
layoutHero();

if (hero && !reduced) {
  addEventListener('pointermove', (e) => {
    hero.setPointer((e.clientX / innerWidth) * 2 - 1, (e.clientY / innerHeight) * 2 - 1);
  }, { passive: true });
  document.documentElement.addEventListener('pointerleave', () => hero.setPointer(0, 0));
}

document.getElementById('open-bot').addEventListener('click', (e) => e.preventDefault());

// ------------------------------------------------------------ 2. in the app
const COPY = {
  waiting: { chip: 'Waiting for payment', dot: '', caption: 'Send the exact amount. This page updates by itself.' },
  seen: { chip: 'Payment seen', dot: 'live', caption: 'Seen, 0 of 1 confirmations. Usually about a minute.' },
  confirmed: { chip: 'Confirmed', dot: 'solid', caption: 'Received. The bot has let you into the channel.' },
};
const card = document.getElementById('checkout');
const chip = document.getElementById('chip');
const chipText = document.getElementById('chip-text');
const caption = document.getElementById('caption');
const tLabel = document.getElementById('t-label');
const tIn = document.getElementById('t-in');
const stateBtns = [...document.querySelectorAll('[data-state].q-seg__btn')];
const legend = [...document.querySelectorAll('#legend li')];

let state = ['waiting', 'seen', 'confirmed'].includes(qs.get('state')) ? qs.get('state') : 'waiting';
const loader = make(document.getElementById('loader'), {
  size: 176,
  diameter: 96,
  state,
  turnPeriod: TIMING.turnLoader,
  haloSize: 3.3,
});

function applyState(s) {
  state = s;
  loader?.setState(s);
  const c = COPY[s];
  card.dataset.state = s;
  chip.dataset.dot = c.dot;
  chipText.textContent = c.chip;
  caption.textContent = c.caption;
  tLabel.hidden = s === 'confirmed';
  tIn.hidden = s !== 'confirmed';
  for (const b of stateBtns) b.setAttribute('aria-pressed', String(b.dataset.state === s));
  for (const li of legend) li.setAttribute('aria-current', String(li.dataset.state === s));
}

let playTimers = [];
function stopPlay() { playTimers.forEach(clearTimeout); playTimers = []; }
for (const b of stateBtns) b.addEventListener('click', () => { stopPlay(); applyState(b.dataset.state); });
document.getElementById('play').addEventListener('click', () => {
  stopPlay();
  applyState('waiting');
  playTimers.push(setTimeout(() => applyState('seen'), 2600));
  playTimers.push(setTimeout(() => applyState('confirmed'), 6800));
});
applyState(state);

// ------------------------------------------------------------ 3. small sizes
make(document.getElementById('c48'), { size: 48, diameter: 45, turnPeriod: TIMING.turnSmall, haloSize: 2.4 });
make(document.getElementById('c24'), { size: 24, diameter: 23, turnPeriod: TIMING.turnSmall, haloSize: 2.4, tilt: 0.2 });

// ------------------------------------------------------------ 4. mark toggle
const markBtns = [...document.querySelectorAll('[data-mark]')];
const logoUse = document.getElementById('logo-use');
function applyMark(m) {
  mark = m;
  for (const c of coins) c.setMark(m);
  for (const b of markBtns) b.setAttribute('aria-pressed', String(b.dataset.mark === m));
  logoUse.setAttribute('href', m === 'q' ? '#m-q' : '#m-gate');
  document.documentElement.dataset.mark = m;
}
for (const b of markBtns) {
  b.addEventListener('click', () => {
    applyMark(b.dataset.mark);
    const u = new URL(location.href);
    if (mark === 'q') u.searchParams.set('mark', 'q'); else u.searchParams.delete('mark');
    history.replaceState(null, '', u);
  });
}
applyMark(mark);

window.__qaqpaMock = { coins, applyState, applyMark };
// ?still: jump every coin to where its state settles (stills and screenshots).
if (qs.has('still')) for (const c of coins) c.snap();

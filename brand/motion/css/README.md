# Coin loader (no WebGL)

The B-10 coin gate as a payment status, for the web app and the Telegram in-app browser. Open `loader.html` (serve `brand/` over http so it can load `../../system/*.css`; add `?play` to run the story once, or `?state=seen`).

| State | `data-state` | What the coin does | Label |
| --- | --- | --- | --- |
| Payment not seen | `waiting` | Turns slowly, 6 s a revolution; the studio light slides over the chrome | Waiting for payment |
| In the mempool | `seen` | Turns slower (0.6×); light rises in the doorway, brightest at the floor, breathing 0.35 to 1 every 2.4 s | Payment seen |
| 1 confirmation | `confirmed` | Keeps turning, frame by frame, to the next face-on frame; then the two leaves swing open on the one spring while the coin drifts 12° on, and the doorway stands in light behind them | You're in |

One build: real Blender frames played with CSS `steps()`. The chrome and the studio light match `brand/3d/renders/hero.png`.

## Files

| File | What |
| --- | --- |
| `loader.css` | The component, about 100 lines. Reads `tokens.css` if it is loaded; every token has a fallback |
| `loader.html` | Demo: live coin with a state switch, every state at 48 px, sizes, inline use in a button |
| `coin-turn.webp`, `coin-turn@2x.webp` | 36 frames of half a turn, 5° apart, the coin closed (192 px and 384 px frames) |
| `coin-light.webp` | The same 36 frames of the doorway light alone: white, alpha = light. Soft, so the 192 px strip serves every size |
| `coin-open.webp`, `coin-open@2x.webp` | 16 frames, the leaves open on the `--ease-spring` curve, the pointed doorway lit behind |
| `sprite.py` | Renders the frames and packs the strips (Blender, reuses `brand/3d/coin.py`) |
| `frames/` | The 384 px frames as transparent PNGs. A build product, not kept in git: `sprite.py` remakes it. Do not copy it to the app |

B-10 is mirror-symmetric, so half a turn looks like a whole one and the strip loops every 180°: frame 0 is face-on, frame 18 edge-on.

## Markup

```html
<div class="qcoin qcoin--48" data-state="waiting">
  <div class="qcoin__art" aria-hidden="true">
    <i class="qcoin__strip qcoin__strip--turn"></i>
    <i class="qcoin__glow"><i class="qcoin__strip qcoin__strip--light"></i></i>
    <i class="qcoin__strip qcoin__strip--open"></i>
  </div>
  <p class="qcoin__label" role="status" aria-live="polite">
    <span data-for="waiting">Waiting for payment</span><span data-for="seen">Payment seen</span><span data-for="confirmed">You're in</span>
  </p>
</div>
```

- **Size:** `.qcoin--24`, `.qcoin--48`, `.qcoin--96`, or any `style="--coin-size: 64px"`. The coin's diameter is `--coin-size`.
- **Sharpness:** 48 px and less use the 192 px frames, which stay sharp up to 3× screens. `.qcoin--96` loads the @2x (384 px) turn and opening; add `.qcoin--hd` to any other coin over 48 px.
- **Speed:** `--coin-turn` is one revolution, 6 s (the strip plays half of it, 36 frames in 3 s).
- **Quiet:** `.qcoin--quiet` hides the label visually but keeps it for screen readers, for a coin that stands alone without visible words.
- **Inside a button:** drop the label and put `aria-hidden="true"` on the `.qcoin`; the button text speaks ("Checking payment"). One live region per screen is enough.

## Changing state

Call this helper instead of setting `data-state` by hand. It reads the frame the coin is on, so "confirmed" keeps the turn going to the next face-on frame (up to 1.1 s) before the gate opens, and it slows the turn while the payment is seen. Without it, CSS still switches states, but "confirmed" cuts straight to the face-on coin.

```js
const COIN_FRAMES = 36;
export function setCoinState(el, state) {
  if (el.dataset.state === state) return;
  const turns = el.getAnimations({ subtree: true }).filter((a) => a.animationName === "qcoin-frames");
  if (state === "confirmed") {
    const p = turns[0]?.effect.getComputedTiming().progress;
    let k = p == null ? 0 : Math.floor(p * COIN_FRAMES);
    if (k === 0) k = COIN_FRAMES;                 // face-on now: open straight away
    const n = Math.max(1, COIN_FRAMES - k);
    const settle = k === COIN_FRAMES ? 0 : n * Math.min(50, 1100 / n);
    el.style.setProperty("--k", k);
    el.style.setProperty("--n", n);
    el.style.setProperty("--settle", `${Math.round(settle)}ms`);
  } else {
    turns.forEach((a) => a.updatePlaybackRate(state === "seen" ? 0.6 : 1));
  }
  el.dataset.state = state;
}
```

In React, keep the markup in a component that never re-mounts on a state change (the turn and light strips stay in step only while they keep running), and call `setCoinState(ref.current, state)` in an effect instead of binding `data-state`.

## Timing

| Step | How |
| --- | --- |
| Waiting | 36 frames in 3 s, 12 frames a second, 5° a frame |
| Seen | Same strips at 0.6× through `updatePlaybackRate` (changing `animation-duration` would jump frames); light pulse 2.4 s ease-in-out |
| Turn to face-on | The frames left to the next face-on frame, 50 ms each (faster if more than 22 are left, 1.1 s at most). The turn strip steps off its end as the opening's frame 0, the same face-on coin, appears |
| Gate opens | 16 frames over `--dur-gate` (640 ms) after that, spring and the 12° drift baked into the frames |
| "You're in" | Fades up 400 ms into the opening. The label keeps one height (32 px) in every state, so nothing below it moves |

## Accessibility

- The art is `aria-hidden`; the label is a polite live region, and only the span for the current state is displayed, so each new state is announced once.
- `prefers-reduced-motion: reduce`: nothing turns. A still, face-on coin; "seen" shows the doorway light at a steady 80%; "confirmed" crossfades to the open gate.
- "You're in" has no check mark; the words say it.

## Notes for the app

- The WebP URLs in `loader.css` are relative to the CSS file. In Next.js put the five `.webp` files in `public/brand/` and change the `url()` lines to `/brand/coin-*.webp`.
- Weight: a 48 px coin loads `coin-turn.webp` (100 KB) and `coin-light.webp` (72 KB) at first paint and `coin-open.webp` (78 KB) once the payment is seen. A 96 px coin loads `coin-turn@2x.webp` (240 KB), the same light, and `coin-open@2x.webp` (196 KB).
- **Open question for Tair:** `tokens.css` says nothing loops forever on screens where people pay, and the waiting coin turns until the payment is seen. Either add an exception for the waiting coin to `tokens.css`, or stop the turn face-on after about 20 s of waiting (call `setCoinState` logic with a still frame). Not decided here.
- On a light background the frames still work (transparent), but the white doorway light has little contrast. The loader is designed for the dark theme.
- Checking the demo: headless Chrome on this Mac lays pages out at least 500 px wide whatever `--window-size` says. Check 390 px with device emulation (DevTools, or CDP `Emulation.setDeviceMetricsOverride`) or inside a 390 px iframe.
- A pure-CSS 3D build (stacked layers masked by the B-10 path) was tried and dropped: it read as grey plastic, not chrome, and its slices showed edge-on. One build keeps one look for the brand object.

## Re-render the frames

```
/Applications/Blender.app/Contents/MacOS/Blender -b -t 6 -P \
  /Users/tairkaldybayev/codespace/zcash-hackathon/qaqpa/brand/motion/css/sprite.py -- --samples 128 --open-samples 512
```

About 2 minutes on the M5 GPU. `--test` renders a few frames into `frames/test/` for a quick look. The coin is B-10 extruded to the brand coin's size (40 × 3.4 mm, 1.15 mm rounded edge), so the leaves are the coin and the doorway goes right through it. It uses `coin.py`'s studio, with fill boxes in the turntable ring's gaps so the silhouette holds at 24 px, and it spins the coin about its own tilted axis so the back face catches the same light as the front. The light behind the doorway is a plane whose emission has B-10's pointed-arch shape, brightest at the floor. If the team picks C-2, point `B10` in `sprite.py` at the C-2 SVG and change the arch numbers in `door_emission()`; C-2 has no leaves, so its "confirmed" needs light flooding the doorway instead of the opening.

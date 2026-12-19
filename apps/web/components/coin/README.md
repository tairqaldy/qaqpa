# Coin components

The Qaqpa coin in React: one live coin, the coin moves and scenes, and a CSS spinner. The three.js code is in
`lib/coin/` (`coin.js` is the coin, `stage.js` and `scenes.js` the moves and scenes, `scene-meta.js` the
static facts about each scene). `coin.js` is a copy of `brand/motion/web/coin.js`; keep the two in step (only
`DEFAULT_ENV` and the header differ). Every move and scene, with its controls and a scrub slider, is in the
coin lab at `/styleguide/coins`.

Two rules decide the look everywhere:

- **Gold means confirmed money.** The ZEC coin is silver while a payment is waiting or seen, and turns gold
  only once it is confirmed. The chrome gate coin is the Qaqpa mark and never turns gold.
- **The ZEC coin shows amounts and is never the Qaqpa logo.** Use `mark="gate"` (the default) for the brand.

| File | What it is |
| --- | --- |
| `coin.tsx` | `Coin`: one live coin, chrome gate or ZEC |
| `coin-stage.tsx` | `CoinStage`: a coin move or multi-coin scene; `stageStill()` |
| `coin-spinner.tsx`, `coin-spinner.css` | `CoinSpinner`: CSS sprite loader, no WebGL |
| `use-coin-env.ts` | `usePrefersReducedMotion()`, `useLightPage()` |

## Coin

```tsx
<Coin state="waiting" size={120} float className="size-[120px]" />
<Coin mark="zec" state={paid ? "confirmed" : "waiting"} size={160} />
```

| Prop | Default | Notes |
| --- | --- | --- |
| `state` | `"waiting"` | `waiting`, `seen`, `confirmed`. The gate opens on `seen`/`confirmed`. |
| `mark` | `"gate"` | `gate` (Qaqpa), `zec` (amounts). |
| `size` | fills its box | CSS px. Coins of 64 px or less share one WebGL context. |
| `float` | `false` | Gentle float, for heroes. |
| `pointerTilt` | `0` | 0..1, leans toward the pointer. |
| `turnPeriod` | per size | Seconds per turn. |
| `diameter` | | Coin diameter in scene units, for tight framing. |
| `pendingSilver` | `true` | `mark="zec"`: silver while waiting or seen, gold over 0.35 s on `confirmed`. `false` keeps it gold. |
| `reducedMotion` | system | `true`: the still image only, no three.js at all. |
| `label` | | Accessible name; leave out when text next to it says the same. |
| `onHandle` | | Gets the live coin (or null): `setState`, `setDrive`, `setLayout`, `setPointer`, `setOptions`. |

Size, float, turn period, diameter, pointer tilt and pendingSilver change in place; a new mark rebuilds the
coin. It shows a still (`/coin/turn-00.png`, `/coin/zec-00.webp`, or `/coin/zec-silver-00.webp` for a
pending ZEC coin) until WebGL is ready, and keeps it when WebGL is missing, two live canvases already run, or
the user prefers reduced motion.

`createCoin()` from `lib/coin/coin.js` keeps `pendingSilver: false` by default so older direct callers
(for example `components/start/zec-coin.tsx`) stay gold until they opt in.

Where it belongs: the landing hero and the 404 page (gate coin, `float`), the gate mark next to the wordmark
(small, shared context), and any amount that is being paid (`mark="zec"`).

## CoinStage

```tsx
<CoinStage scene="vault" state={vaultState} className="aspect-[8/5] w-full" />
```

| Prop | Default | Notes |
| --- | --- | --- |
| `scene` | required | See the scenes below. |
| `state` | the scene's `initial` | A change plays the move into the new state. |
| `progress` | | 0..1, `edge-roll` only. |
| `value` | | `rain-stack`: coins in the pile (0..14); `edge-roll`: number of ticks. |
| `mark` | per scene | `gate` or `zec` where the scene accepts both. |
| `anchors` | | `slide` only: `{ from: { x, y, d }, to: { x, y, d } }` in CSS px from the canvas's top-left. |
| `intro` | `true` | Play the move into the first state on mount. Set `false` when the page loads straight into a settled state (a pass that is already "in", a deal already released). |
| `still` | `false` | Render the settled pose once, no motion. |
| `stillSrc` | exported still | Image shown while loading or without WebGL; `null` for none. |
| `reducedMotion` | system | Override, for the lab. |
| `label` | | Accessible name. |
| `onHandle`, `onClick`, `className` | | Size the stage with `className`. |

The box decides the framing: narrower than 0.85:1 is portrait (its own camera and its own `-p` stills).
Scenes with `ink` draw lines or glows in the page's ink colour and have a light-page still set.

`stageStill(scene, state, orient, light)` returns the exported still's path:
`/coin/stage/<scene>-<state>[-p][-light].webp` (landscape 1920x1200, portrait 780x1040, both 2x).

## Scenes

Ship status comes from `SCENE_META[scene].ship` and is shown as a badge in the lab.

### Edge spin (ship)

`confirming` -> `in`. The coin spins on its rim, settles like Euler's disk, lands face-up while the camera
cranes over it, then the gate opens 48 degrees with light behind it (white on dark pages, gold on light
pages). With `mark="zec"` it spins in silver and turns gold as it lands; it never shows gold while
confirming. Going back to `confirming` closes the gate and cranes down.

Pass page, the "You're in" moment:

```tsx
const inNow = pass.status === "active" || pass.status === "grace";
<CoinStage scene="edge-spin" state={inNow ? "in" : "confirming"} intro={!loadedIn} className="aspect-[8/5] w-full" label={inNow ? "You're in" : "Confirming payment"} />
```

`pass.status` is a `PassStatus` (`lib/dto.ts`). `loadedIn` is `inNow` as it was on the first render, so a
page that loads with the pass already active opens on the settled pose instead of replaying the spin. Before
the payment is seen (`awaiting`), show `CoinSpinner` rather than the stage.

### Vault (ship)

`buyer` -> `held` -> `released` or `refunded`. The coin hops into the vault through its slot, turns twice
inside the frosted glass, then hops out to the seller (`released`) or back to the buyer (`refunded`).

Kepil deal page, driven by the deal status:

```tsx
function vaultState(s: DealStatus) {
  if (s === "released" || s === "releasing") return "released";
  if (s === "refunded" || s === "refunding") return "refunded";
  if (s === "offered" || s === "awaiting_payment" || s === "cancelled" || s === "expired") return "buyer";
  return "held"; // funded, awaiting_transfer, in_progress, delivered, verified, disputed
}
<CoinStage scene="vault" state={vaultState(deal.status)} intro={vaultState(firstStatus) !== "released" && vaultState(firstStatus) !== "refunded"} className="aspect-[8/5] w-full" />
```

`DealStatus` is in `lib/dto.ts`; `firstStatus` is the status on the first render, so a deal that loads
already released or refunded opens on the settled pose (`intro={false}`).

### Rain and stack (ship)

`empty` <-> `stacked`, `value` = coins in the pile (0..14). Coins fall from above, bounce once and stack;
the camera eases back as the pile grows. The top 22% of the canvas fades in (CSS mask), so a falling coin is
never cut by a hard edge. Reduced motion keeps a still WebGL pile that follows the value.

Dashboard income:

```tsx
<CoinStage scene="rain-stack" state={coins > 0 ? "stacked" : "empty"} value={Math.min(coins, 14)} className="aspect-[8/5] w-full" />
```

### Pop (ship)

`hidden` -> `shown`: a ZEC coin scales in on the spring. A confirmed amount appearing (checkout receipt,
dashboard row).

```tsx
<CoinStage scene="pop" state={confirmed ? "shown" : "hidden"} className="size-40" />
```

### Shield (optional)

`public` -> `shielded`: the coin rolls along a visible line into frosted glass and its path disappears.
The /start explainer, desktop first; it has a portrait layout but reads best wide.

```tsx
<CoinStage scene="shield" state={shielded ? "shielded" : "public"} className="aspect-[8/5] w-full" />
```

### Edge roll (lab only)

`rolling`, `progress` 0..1, `value` = ticks. The coin rolls one tick per confirmation, upright at the end,
silver until the last confirmation lands, then gold over 0.35 s. Kept for review: it competes with edge
spin. The product says "2 of 3 confirmations" next to `CoinSpinner` instead.

```tsx
<CoinStage scene="edge-roll" progress={confirmations / needed} value={needed} className="aspect-[8/5] w-full" />
```

### Slide (lab only)

`from` <-> `to`: the coin travels between two DOM anchors with a small roll into the travel.

```tsx
<CoinStage scene="slide" state="to" anchors={{ from: walletCoin, to: payPanelCoin }} className="absolute inset-0" />
```

### Flip (lab only)

`heads` <-> `tails`: a toss with three half turns. Was meant for the 404 page; nobody sees it in the demo.

```tsx
<CoinStage scene="flip" state={side} onClick={() => setSide(side === "heads" ? "tails" : "heads")} className="size-64" />
```

## CoinSpinner

```tsx
<CoinSpinner state="waiting" size={24} decorative />
<CoinSpinner state={status} size={96} showLabel />
```

| Prop | Default | Notes |
| --- | --- | --- |
| `state` | `"waiting"` | `waiting`, `seen` (slower turn), `confirmed` (the gate opens). |
| `size` | `48` | 24, 48 and 96 are tuned. Sizes of 32 or less are brightened on dark pages so the chrome reads. |
| `labels`, `showLabel` | | Status text; the label is always there for screen readers. |
| `decorative` | `false` | Inside a button or next to live text: no live region of its own. |

Use it wherever a status waits on the chain (buttons, list rows, the pass page before edge spin takes over).
It is pure CSS, so it costs no WebGL context. `brand/motion/css/loader.css` does not have the small-size
brightening yet.

## Hooks

- `usePrefersReducedMotion()`: the system setting, updates live.
- `useLightPage()`: true when the page is in the light theme (the `light` class on `html`).

## Performance rules

- **At most two live WebGL canvases per page** (`MAX_CONTEXTS` in `coin.js`, shared by `Coin` and
  `CoinStage`). Past that the still stays. Plan pages so the two are the ones that matter (for example the
  pass page: edge spin plus one coin). Coins of 64 px or less share one context.
- **Device pixel ratio is capped at 2**, and a DPR change (moving the window to another screen) re-measures.
- **The frosted glass blurs at half the CSS size**, not the device size, so it looks the same at DPR 1 and 2
  and costs the same.
- **Off screen or in a hidden tab nothing renders** (IntersectionObserver and visibility). A settled scene
  stops rendering until its state, value or size changes.
- **Stills first.** Every component shows an exported still until the first compiled frame, then fades the
  canvas in; the move starts after the fade. Live scenes that follow a number show no still unless the
  number matches the exported one, so the page never flashes a wrong amount.
- **Reduced motion** shows the final still with no three.js loaded, except `edge-roll` and `rain-stack`,
  which keep a still WebGL stage because their pose follows a number.
- **A lost WebGL context** shows the still again and rebuilds (twice at most for a stage, once for a coin).
- Record the demo at DPR 2 and 60 fps; check the lab's profile line (`cpu`, `frame gap`, `draws`) on the
  target machine first.

## Re-exporting stills

After changing a scene, re-export its stills from the lab page (the dev server must run):

- Scenes: open `/styleguide/coins?bare=1&scene=<scene>&state=<state>&still=1` at 960x600 (landscape) and
  390x520 (portrait), device scale 2, in the dark theme and, for `ink` scenes, the light one. Wait for
  `window.__coinStage._stage.ready`, then save `window.__coinStage.snapshot("image/webp", 0.86)` as
  `public/coin/stage/<scene>-<state>[-p][-light].webp`.
- ZEC coin: open `/styleguide/coins?bare=1&coin=zec&size=280` (gold) and the same with `&silver=1` at
  400x400, device scale 2, reduced motion on; save `window.__coin.snapshot("image/webp", 0.88)` as
  `public/coin/zec-00.webp` and `public/coin/zec-silver-00.webp`.

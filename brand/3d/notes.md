# Qaqpa coin: notes

## Re-render (one command)

```
/Applications/Blender.app/Contents/MacOS/Blender -b -t 6 -P \
  /Users/tairkaldybayev/codespace/zcash-hackathon/qaqpa/brand/3d/coin.py -- \
  --svg /Users/tairkaldybayev/codespace/zcash-hackathon/qaqpa/brand/mark-mono.svg \
  --out /Users/tairkaldybayev/codespace/zcash-hackathon/qaqpa/brand/3d
```

When the final mark is ready, point `--svg` at it. Add `--quick` for a half-size check in about 10 s. Other flags are listed at the top of `coin.py` (`--finish satin`, `--relief deboss`, `--mark-size`, `--shots`, `--suffix`).

## What it makes

| File | What |
| --- | --- |
| `renders/hero.png` | 1600×1000, 3/4 view, coin right of centre, #0a0a0a background (checked: the corner pixel is exactly 10,10,10) |
| `renders/avatar.png` | 1024×1024, front-on, coin about 73% of the width, so it sits inside Telegram's circle crop with margin |
| `renders/turn-00.png` … `turn-11.png` | 512×512, 30° apart, **transparent** background (RGBA), so they work on any page background |
| `coin.glb` | 244 KB. +Y up, the face looks at +Z, radius 1 unit (= 20 mm), node transforms are identity. Two meshes and materials: `coin_body` / `chrome_mirror` (metallic 1, roughness 0.045, base 0.90) and `coin_mark` / `chrome_satin` (metallic 1, roughness 0.30, base 0.95). No UVs or textures, single-sided. |
| `studio-env.hdr` | The turntable light rig as a 1024×512 equirect HDR (320 KB), so the live coin can see the same boxes as the renders: `<Environment files="/studio-env.hdr" />`. Its yaw may need `environmentRotation` to match the hero. |
| `renders/iterations/` | Earlier rounds, kept for the record |

## Geometry and look

- 40 mm × 3.4 mm disc with a 1.15 mm rounded edge, no reeding. A reeded edge reads as "money coin" clip art; a smooth, rounded edge reads as an object (like an AirTag or the back of a watch).
- Mark is 74% of the diameter, raised 0.6 mm, with a 0.09 mm rounded shoulder so the edges catch light. It is on both faces; the back copy is turned so it reads correctly from behind.
- Finish is "proof": a mirror field with a satin (bead-blasted) mark. In a black studio the mirror field goes deep black wherever there is no light box to reflect, and the satin mark catches light from a wide angle. That gives the most legible mark in black and white. The brief's suggestion (satin field, mirror mark) is still available as `--finish satin`. It reads as pewter or brushed aluminium, and the mirror gate breaks up into black and white streaks (see `iterations/*_r3satin.png`).
- Studio: black world, only emission planes with soft smoothstep edges (no HDRI downloaded). There is an overhead box, two thin vertical rim strips behind, a broad soft wall on the right, a dim floor fill and, for the turntable, a ring of five boxes with dark gaps. The "sweep" box is placed by the script along the face's mirror direction for each shot (`aim_sweep`). Its soft edge crosses the face, so the field shows the chrome band (bright to black), however the coin is posed.
- Cycles on the Metal GPU: 160 samples (adaptive), OpenImageDenoise, AgX with the Medium High Contrast look, glossy filter 0.5, film transparent. The background is put on afterwards in display space, so it is exactly #0a0a0a.

## Render times (Apple M5, Metal GPU, `-t 6`)

| Shot | Time |
| --- | --- |
| hero 1600×1000 | 3.9 s |
| avatar 1024×1024 | 3.6 s |
| 12 turn frames 512×512 | 12.9 s (about 1.1 s each) |
| env HDR | 0.3 s |
| whole run, with geometry and GLB | 21 s |

## Rounds and critique

**r0** (`iterations/hero_r0.png`)
1. Looks like black obsidian or plastic, not metal: almost nothing bright to reflect.
2. The relief is about 4 mm tall, not 0.6 mm. `Curve.transform()` also scales the point radius, which multiplies extrude and bevel. Fixed by resetting the radius to 1.
3. The mark is legible only as a silhouette.
4. No interesting reflections; the lights were placed by guess and missed every mirror direction.
5. Not premium yet: it looks like a dark plastic button.

**r1** (`hero_r1`, `avatar_r1`)
1. The geometry is right now: the 0.6 mm relief, the 0.85 mm gap between the gate leaves, the ring.
2. Still dark grey plastic: the face mirrors a black part of the studio.
3. The satin mark is mid-grey and dull.
4. The edge shows one thin rim line and nothing else.
5. No aliasing problem, but nothing to look at.

**r2** (`hero_r2`, `avatar_r2`): the sweep box is now aimed from the mirror direction.
1. It reads as polished metal for the first time.
2. The sweep is too large and too soft: the field looks like brushed aluminium, not chrome.
3. Mark and field are both light grey in the upper half, so contrast is low there.
4. The right edge (the thickness) is still black.
5. The avatar is too evenly grey; at 64 px the mark would merge into the field.

**r3** (`hero_r3`, `avatar_r3`, plus the `*_r3satin` variants)
1. A harder sweep edge (feather 0.2) gives real chrome contrast.
2. The field is still too bright overall; the band covers about 70% of the face.
3. The broad right wall now draws the edge thickness: better.
4. The satin finish looks like pewter, and its mirror gate breaks into streaks. Proof wins.
5. The avatar's diagonal sweep is good, but the band sits behind the mark, so contrast is weak there.

**r4** (`hero_r4`, `avatar_r4`, `turn-sheet_r4`)
1. Hero and avatar now look like a proof coin: a white band, deep black below it, a white satin gate on black.
2. Turntable frames other than frame 0 are almost all black: the fixed rig has nothing in most of the mirror directions.
3. The coin fills only about 45% of the turn frames, too small for a sprite.
4. In the avatar, the black lower-right field meets the near-black background; only the bevel line separates them. It is acceptable because the top-left is bright.
5. The double ring (mark ring plus the coin edge) looks slightly like a target. It comes from the mark itself; a final mark without a ring will fix it.

**r5** (`turn-sheet_r5`): a ring of five boxes for the turntable, and the camera closer.
1. Every frame now shows chrome: bands, rim lines, and the gate legible.
2. Reflections change from frame to frame the way a real turning object's do; frames 4 and 10 are the most striking.
3. Frame 7 (210°) is the darkest, with a dim mark. It is still readable.
4. The edge-on frames (3, 9) show the rounded edge well.
5. The coin fills about 76% of the frame: good for a sprite.

**Final** (`hero.png`, `avatar.png`, `turn-sheet_final`): full size, 160 samples.
1. It reads as real polished metal: hard reflection bands, true blacks, crisp rim lines, no grey-plastic look.
2. In the hero, the band's edge crosses the middle of the gate, so the top of the gate is light on light. It stays legible through the dark centre gap and the shoulders. If the final mark is thinner, move the band up (`aim_sweep(... 19 ...)` → 22).
3. No visible noise or aliasing at full size; the gradients are clean after denoising.
4. Premium rather than crypto stock art: no gold, no glow, no particles, no reeding, a calm floating object with lots of empty dark space for the headline.
5. Still open: a faint contact shadow or reflection floor would ground it more like a product shot, but the live web coin floats, so the static fallback floats too, for consistency.

## For the web (r3f)

- `useGLTF('/coin.glb')`, then spin the root about Y. The materials load as MeshStandardMaterial with the values above; they look right with `studio-env.hdr` or a dark studio preset. The spec's roughness 0.15 works for the body if the HDR is busy; keep the mark rougher than the field so it reads.
- `turn-*.png` (transparent) is the reduced-motion and low-end fallback; `hero.png` is the static hero.

## Licences

Nothing downloaded. The geometry, lights and HDR are procedural and come from `coin.py`. The mark is the team's own `mark-mono.svg` (a placeholder).

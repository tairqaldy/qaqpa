# Qaqpa coin: motion film

Short MP4 clips of the chrome coin, rendered in Blender, made to send in Telegram. They tell the payment story in three states: **waiting** (the coin turns), **seen** (the slit glows, "Payment seen") and **confirmed** (the gate opens, "You're in").

## Clips

| File | Size | What it is |
| --- | --- | --- |
| `loader-loop.mp4` | 512×512, 3.0 s loop, 167 KB | **Waiting.** The B-10 coin makes a half turn per loop (B-10 is symmetric, so it loops), eased so it lingers face-on and passes edge-on quickly: about 60°/s on average, calm rather than a coin flip. One glint per loop. Frame 1 is face-on in the shared state pose. |
| `seen-loop.mp4` | 512×512, 2.4 s loop, 32 KB | **Payment seen.** Face-on in the same pose, camera and lights as the loader's frame 1. A thin filament of light in the slit breathes on a 2.4 s cosine (0.10 to 0.42). The last frame equals the first. Play it for as long as the payment waits for its first confirmation (usually about a minute). |
| `confirm.mp4` | 512×512, 2.4 s, 80 KB | **You're in.** Starts on exactly `seen-loop`'s frame 1, then the leaves open on one spring (single overshoot) nearly edge-on to the rim, and a soft round light fills the whole doorway, fading up over about 0.6 s instead of flashing. Ends on a hold. |
| `hero-loop.mp4` | 1080×1350 (4:5), 6.0 s loop, 727 KB | Landing hero. The coin floats (a slow bob and a 2° tilt sway) and makes a half turn per loop. The turn is slow near the 3/4 view and quicker through edge-on. One tall light band crosses the face during the slow part. |
| `youre-in.mp4` | 1080×1080, 3.5 s, 282 KB | Demo reel with B-10, with captions: turn to face-on, "Payment seen" with the slit filament, then the gate opens fully onto the light and "You're in" fades in. For a chat bubble or the demo video, not for the app (the app chains the three state clips). |
| `youre-in-c2.mp4` | 1080×1080, 3.5 s, 286 KB | The same timing with C-2, the "coin Q": the doorway fills with light, grey while seen and white when confirmed. |
| `*-poster.png` | same size as the clip | One still per clip. Show the poster instead of autoplaying under `prefers-reduced-motion`, and as the first frame while the video loads. |
| `frames/*.png` | | Key frames for review, not kept in git: `--keyframes` renders them again. |

All MP4s are fast-start (the index is in front, so a browser can play before the whole file arrives; `faststart.py` does this without ffmpeg and was checked to leave every pixel the same). They are H.264 High profile, 4:2:0, 8-bit, 30 fps, no audio, written by Blender's built-in FFMPEG output (MPEG-4 container, `constant_rate_factor = HIGH`). The background is #0a0a0a and decodes as 10,10,10.

## Using the state clips in the app

`loader-loop` → `seen-loop` → `confirm` share one pose, one camera and one light set, so cutting between them shows no jump. Loop the first two; play `confirm` once and hold its last frame. Switch on the server's pass status (`pending` → `seen` → `active`), not on a timer. Under `prefers-reduced-motion`, show each state's poster and crossfade between them in 200 ms. The captions in `youre-in*.mp4` are English; the app sets its own text (RU and EN from `texts.ts`), so the state clips carry no text.

## Re-render

From the repo root:

```
/Applications/Blender.app/Contents/MacOS/Blender -b -t 6 -P \
  "$PWD/brand/motion/film/motion.py"
```

Flags go after `--`:

- `--clips loader,hero,youre-in,youre-in-c2` picks which clips to render.
- `--keyframes` renders only the review PNGs into `frames/` (about 20 s for all four).
- `--no-video` renders the posters only.
- `--samples 40` sets the Cycles samples.
- `--rough 0.08` sets the chrome roughness.
- `--edge-mm 0.5` sets the edge radius.
- `--swing out|in` makes the leaves swing toward the viewer (`out`, the default) or away (`in`).
- `--no-text` renders without the captions.

`motion.py` loads `../../3d/coin.py` as a library: it runs the file without its final `main()` call, and `coin.py` itself is not modified. From it, `motion.py` reuses the chrome material (`metal`), the soft-box studio (`build_studio`, `softbox`, `sph`, `aim_sweep`), the camera and the render setup: Cycles on the Metal GPU, adaptive sampling, OpenImageDenoise, and AgX with the Medium High Contrast look. The coin geometry is new: the B-10 and C-2 outlines are computed from the SVG numbers (each `<path>` is written out in the code), then extruded to 3.4 mm with a rounded 0.5 mm edge. Each B-10 leaf is its own object, hinged on the outer rim.

Fonts: Instrument Serif and Geist, from the copies in `fonts/` (both SIL Open Font License 1.1; the licence texts are `fonts/LICENSE-InstrumentSerif.txt` and `fonts/OFL.txt`). The search order is at the top of `motion.py`. If a font is missing, the script falls back to Iowan Old Style or Georgia for the serif and Helvetica for the sans.

## Render times and sizes (Apple M5, Metal, `-t 6`, 40 samples)

| Clip | Frames | Render | MP4 |
| --- | --- | --- | --- |
| loader-loop | 60 | 13–21 s (0.2–0.35 s/frame) | 143 KB |
| hero-loop | 180 | 151–296 s (0.8–1.6 s/frame, slower when the Mac is busy) | 745 KB |
| youre-in | 105 | 84 s (0.8 s/frame) | 331 KB |
| youre-in-c2 | 105 | 107 s (1.0 s/frame) | 318 KB |
| all four | 450 | about 6–9 min | 1.5 MB |

The first render after a Blender update compiles the Metal kernels once (about 2.5 min); later renders skip this step.

## How it was checked

- Each MP4 was decoded back through Blender's sequencer (the build machine had no ffmpeg), checking size, frame count, fps, the background pixel and the frames themselves:
  - loader: 512×512, 60 frames, 2.00 s
  - hero: 1080×1350, 180 frames, 6.00 s
  - both you're-in clips: 1080×1080, 105 frames, 3.50 s
  - the background decodes as 10 in all four
  - no visible banding or blocking in the decoded chrome gradients
- The H.264 SPS was parsed from the `avcC` box: High profile, `chroma_format_idc = 1` (4:2:0), 8-bit.
- Loop seams were measured as the mean pixel difference between the last and first frames, compared with the difference between ordinary neighbouring frames:
  - hero: 1.29 at the seam against 1.28 per frame
  - loader: 11.5 at the seam against 12–18 per frame
  - Keys run from frame 0 to N+1, so motion blur at the seam is continuous.
- Every key frame and poster was looked at during the rounds below.

## Rounds

1. **Coin.py edge (1.15 mm).** On the parted leaves it reads as a thick dark outline around every piece, like a toy, and the acute corners at the door's feet showed small bevel spikes. The edge is now 0.5 mm, which gives crisp chrome lines and no spikes.
2. **Glint.** A fixed light crosses a flat mirror turning at 180°/s in about one frame, which shows as a flash, not a sweep. The strip light now rides the face's measured mirror direction and slides across at a set speed.
3. **"You're in", first version.** A disc of light behind the coin lit the door and the slit together, which drew a **wine bottle**: the exact misreading the gate notes warn about. The light is now a band that matches the B-10 idea. It is a filament in the slit while seen, and it widens with the gap as the leaves part. The doorway stays negative space, and its rims catch the light.
4. **Leaves after opening.** Once swung, the leaves mirrored black. Two "door" boxes on the horizon at ±71° fix this: the leaves end on a gradient, and the spring's overshoot carries a glint across them. Swinging toward the viewer (`out`) won over `in`, because only `out` lights the door rims.
5. **C-2.** Leaning back turned the face as bright as the lit door. Leaning toward the viewer makes the doorway the brightest thing in frame.
6. **Hero seam.** `coin.py`'s `pose()` tilts and then turns about the world vertical, so a tilted coin wobbles and leans forward at 180°. That broke the half-turn loop (seam difference 19 against 1.3 per frame). The spin now happens inside the tilt: the coin turns about its own axis.

7. **Round two (critique score 6/10).** The "You're in" light read as a wine bottle at Telegram bubble size, so the gate now opens fully and the light is a soft round disc. The loader turned 360° in 2 s (a casino coin flip); it is now an eased half turn in 3 s. SEEN existed only inside the demo clip, so `seen-loop` and `confirm` were added and all state clips share one pose. A hard horizontal line across every face-on frame turned out to be smooth shading across the flat face's border edges, not a light: marking those edges sharp gives a curved, graded highlight, and the sweep light was aimed 12° up. The confirm light fades up over about 0.6 s and is capped so it no longer clips to a flat white bar.

## Still weak

- **B-10, confirmed.** The fully open gate with a round light no longer reads as a bottle to us; test it on someone who hasn't seen the mark.
- **Loader at small sizes.** Mid-turn, one leaf goes almost black on black, so below about 64 px the loader is mostly a moving glint and a rim line. For tiny spinners, the web coin or a flat SVG may read better.
- **Hero.** Not re-rendered in round two (it was the one clip the critique would ship). It may still show the hard face line that the state clips lost; re-render it with the current `motion.py` if so.
- **C-2.** The tail is a dark bar that only its rim lines define, and the clip's spring is subtle next to B-10's opening.
- **Captions.** The captions are rendered into the video, so changing the copy means re-rendering. Run `--no-text` if the app will set the text itself.

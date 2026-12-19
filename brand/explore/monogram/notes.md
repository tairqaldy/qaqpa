# Monogram (C) and wordmark (D): notes

Renders: `renders/sheet-round-1.png`, `-2`, `-3`, `avatar-C-2.png`, `avatar-C-6.png`, `banner.png`. Contact sheet: `sheet.html` (loads Instrument Serif, Geist and Noto Serif Display from Google Fonts). Generator: `src/` (`python3 src/gen.py 3`; it writes into this folder).

Wordmarks are live `<text>` with an `@import` of Google Fonts, not outlines: no font file was available offline, and the brief ruled out installs. Outline D-9 and the lockups before any print or app-icon use (see weaknesses).

## Round 1: wide (C-1 to C-8, D-1 to D-6)

1. **C-1 arch Q** reads as an upside-down P or a doorway with a ledge. A flat tail on the floor line is a foot, not a Q tail. Dropped.
2. **C-8 door ajar** reads as "c" plus "l". Dropped. **C-7 Q with қ drop** is a plain geometric q; the Kazakh story is invisible. Dropped.
3. **C-5 qp doors** is legible, but it is a ligature, not a mark, and at 16 px it turns into ear muffs. Its idea (q and p are mirror images) moved into C-6.
4. **C-6 gate qp** is the most iconic, but two round holes over a solid base read as a skull at 16 px. **C-2 coin Q** is the clearest Q, but its tail vanishes at 16 px.
5. **Wordmarks:** the drawn module letters (D-5, D-6) are generic geometric, and the doorway a's read as stamps. D-2 (mirrored p) is invisible. D-1 Instrument Serif is the most premium and matches the UI headlines. **Instrument Serif has no Cyrillic:** "Қақпа" falls back to the system serif (verified by metrics). The lockup sizing was broken.

Changes: narrowed to C-2, C-6, C-9 (C-3 and C-4 merged), C-10 (a serif-proportioned Q). Started a wordmark detail built on real glyph geometry: the Q tail ends at descender depth (y ≈ 94 at 100 px), the same depth as the q and p feet.

## Round 2: narrow to four, refine

1. **C-2:** an even ring around a doorway counter now reads as a Q from 512 down to 16 px. The tail (44) was too thin against a ring of about 84.
2. **C-6:** taller leaves fixed the skull, but with a 20-unit seam the mark closes into a Cyrillic **Ф** at 32 px. That is a real risk for a Kazakh audience.
3. **C-9 doorway seam q** is crisp at every size, but it is a stencil q: industrial, not premium. Kept as a fallback only.
4. **C-10 serif Q** is elegant at 128 px; its thin corners and hairline tail fall apart at 16 px. It repeats C-2's idea, more weakly.
5. **D-7** (Q tail run on as a hairline under the whole word) reads as a hyperlink underline. **D-8** (stopping at p) is less so, but it is still an underline. Noto Serif Display at 72% width is the closest free Cyrillic match (the viewBox was clipped; fixed).

Changes: C-2 tail 44 → 56 and a wider counter. C-6 seam 20 → 28, posts lengthened to descender depth. D-9: the hairline only joins the Q tail to the foot of the first q, so it reads as a swash, not an underline. Lockups rebuilt as single SVGs on real metrics.

## Round 3: polish the top two

1. **Chrome** first version: stroking the sub-paths showed seams where the tail and stems overlap. Replaced with an erode-filter rim that follows the true union outline. Mask ids collided between inline SVGs in the sheet (C-6 tiles showed C-2); made them unique.
2. **C-2 chrome** reads as a real coin: the horizon band crosses the doorway's spring line, which looks intentional. At 16 px the tail is a 1-pixel nub but still says Q.
3. **C-6 chrome** is the most "gate" image of the set, and the avatar is calm and premium. Below 24 px the seam fills in and the Ф or mushroom reading returns.
4. **D-9 at 170 px:** the Q tail flows into the hairline and lands cleanly in the q foot; the tail's end flick rises just above the line, which reads as a calligraphic join. At 20 px the 2.6-unit line is about half a pixel and fades.
5. **Lockups:** in L-2 the gate's posts drop exactly to the q/p descender depth, so mark and word share one baseline system. L-1 sits slightly large; the coin needs the overshoot.

## Result

**Top 1: C-2 "Coin Q, threshold tail"** (`C-2.svg`, `C-2-chrome.svg`, `renders/avatar-C-2.png`). A doorway cut into a coin; the door's floor runs out through the rim as the Q tail. It is the only mark that stays a clear Q at 16 px. It fits the existing coin motif (design.md §4.2) and works in the Telegram circle crop. It is our own coin face, not ⓩ.
Weaknesses: heavy; the counter can read as a tunnel or mouse hole; the tail is close to the circle's safe edge (fine at 80% in the avatar).

**Top 2: C-6 "Gate qp"** (`C-6.svg`, `C-6-chrome.svg`, `renders/avatar-C-6.png`). One arch split into two leaves: q on the left, p mirrored on the right (the q|p pair at the heart of q-a-q-p-a). The seam is the gap of an opening gate. It fits the hero "doors slide apart" animation directly.
Weaknesses: needs 24 px or more. At 16 px it can read as Ф, and Latin readers see "qp" before "Q". Use C-2 for favicons.

**Wordmark: D-9 "Qaqpa, Q joined to q"** (`D-9.svg`; lockups `lockup-L-1.svg` with C-2, `lockup-L-2.svg` with C-6; `renders/banner.png`). Instrument Serif, tracked -1%. The one custom detail: the Q tail runs under the a and lands in the foot of the first q, so the two q sounds of the name are joined by a threshold. It is quiet at 20 px and visible from 48 px.
Weaknesses:
- The join is a rectangle placed on the font's metrics: if the font version, tracking or size rounding changes, it drifts. Outline the whole word once the font file is in the repo.
- Below 32 px use D-1 (no line).
- Cyrillic needs a pairing (Noto Serif Display at 72% width) or hand-drawn Қ, қ and п; the Қ descender is the natural place for the same join.

Recommendation: C-2 as the primary mark (avatar, favicon, coin face), C-6 as the gate graphic for the landing hero and the "you're in" moment, D-9 as the wordmark.

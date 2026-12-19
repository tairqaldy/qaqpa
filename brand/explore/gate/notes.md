# Gate marks: notes

Directions explored here: A, the gate itself (two leaves about to part), and B, the coin is the gate. Every file is a 512 × 512 SVG built from circles, arcs and straight lines. Mono files use `currentColor`; chrome files use greys only. Renders are in `renders/`; `sheet.html` shows every variant (top 2 first).

Sheet columns: large on black; 64, 32 and 16 px; true 16 px and 32 px rasters, blown up with hard pixels; the same on white; Telegram avatar at 120, 40 and 24 px plus a raw circle crop; lockup with "Qaqpa" in Instrument Serif.

## Round 1: wide (13 variants) — `renders/sheet-round-1.png`

A-1 arch slab split by a gap · A-2 portal with a round arch · A-3 pishtaq (pointed-arch portal, after the Yasawi mausoleum) · A-4 pointed arch parted at the apex · A-5 round arch broken at the keystone · A-6 double door in plan view · B-1 split coin · B-2 coin with a doorway · B-3 coin parted around a doorway · B-4 coin parted by a wedge · B-5 one leaf swinging open · B-6 both leaves swung open · B-7 coin rim with a doorway of light.

Critique:
1. A-1 is the draft's problem again: two round-topped slabs read as tombstones or the Ten Commandments tablets. Killed.
2. A-3 looks like a pair of trousers (two legs under a waistband), and A-2 is a boxy "П" pictogram. The 12-unit hairline vanishes below 64 px, so both turn into a plain "n". Killed.
3. A-5 (round arch) reads as a horseshoe magnet and A-6 reads as "ш" or a moustache. Killed. A-4's pointed arch escapes the magnet reading and is the only A form worth keeping.
4. B-1, B-5 and B-6 are clean at 16 px but say "split coin" or "( )", not "gate". B-4's wedge looks like a cracked coin, which is the wrong message for a payment product. B-7 has too many parts and becomes a target at 16 px. All killed.
5. B-3 is the one idea that does both jobs: the coin parts along a slit that rises out of a doorway. At 16 px it degrades to a disc with an arch notch, which still reads as a gate. B-2's door is too small and becomes a dot (a donut) at 16 px.

Changed for round 2: kept A-4 and B-3. Drew two children of each: A-7 (re-proportioned monoline), A-8 (heavy stems that thin toward the parting, echoing Instrument Serif's contrast), B-8 (bigger round door, 18-unit slit) and B-9 (pointed door whose apex rises into the slit, which joins directions A and B).

## Round 2: four candidates — `renders/sheet-round-2.png`

1. A-7 and A-8 are too light at 16 px. The arch fills only about 45% of the square, so the favicon is a 7-px "∩" with 3-px legs. It needs more width and weight.
2. A-8's contrast doesn't pay off. The heavy stems and bladed tips read as a bishop's mitre or a pen nib. A-7, the monoline, is calmer. A-8 dropped.
3. In the lockup, the narrow arch reads as an extra letter: "∩ Qaqpa". The coin forms sit beside the word as a symbol instead.
4. B-8's round door plus the slit makes a bottle silhouette (shoulders and a neck), and at 32 px the round notch looks like a molar. B-9's pointed door is more portal than bottle, and the apex flowing into the slit gives a single line of meaning: the door opens, and the coin parts.
5. The B forms have the best small-size presence of anything here: a full disc with a clear notch. The 18-unit slit is 2 px at 64 px and disappears at 16 px, as intended. At that size the mark becomes a "disc with a door".

Changed for round 3: A-9 is wider (span 188, stems 62) with a 30-unit parting that still shows at 32 px. B-10 polishes B-9. I tested four door proportions (`renders/round-3-door-proportions.png`): a narrow, tall door reads as a wine bottle every time, and a wider, lower door (half-width 72, springing at y 330, apex at y 210) reads as a portal. The slit is now 14 units, a line of light rather than a neck. Chrome versions were made for B-10, A-9 and B-8, plus Telegram avatars.

## Round 3: polish — `renders/sheet-round-3.png`, `renders/avatar-B-10.png`, `renders/avatar-A-9.png`

1. B-10 chrome: one diagonal reflection runs across both leaves, so the coin reads as one object that has parted, not two pieces. The thin top-lit edge stroke gives a bevel without a glow. Good.
2. A-9 chrome: the vertical sky/horizon/ground reflection on the legs is classic chrome. At 44 px in the lockup it can tip toward 1980s chrome lettering. Keep the reflection band soft when it's used in 3D.
3. Avatars: B-10 is centred 6 units low to balance the empty door at the bottom (its mass sits high). A-9 sits 4 units high because its mass sits low. Both stay well inside the circle crop (coin at 70% scale, 52% of the avatar's width), so they hold at Telegram's 40-px list size.
4. Neither mark needs a threshold line or a glow, and dropping both is what removed the draft's fridge and mailbox readings. The opening is carried by negative space alone.
5. At 16 px the slit and the parting are gone, and each mark becomes its silhouette (a disc with a pointed notch; a pointed "∩"). That is acceptable for favicons. Don't draw a separate small-size cut with a wider slit, because it would look like a crack.

Geometry for reproduction:
- B-10: coin r 192 at (256, 256). Pointed door: half-width 72, springing at y 330, each arc of radius 144 centred on the opposite jamb. Slit 14 units wide.
- A-9: springing lines x 162 and 350 at y 272, feet at y 420, stems 62. Outer arcs have radius 219, centred on the opposite springing point. Parting 30 units.

## Top 2

1. **B-10, coin gate** (`B-10.svg`, `B-10-chrome.svg`, `renders/avatar-B-10.png`). This is the only form that is the coin and the gate at once: a coin that parts around a pointed doorway, with a line of light rising from the door. It has the strongest silhouette at 16 px, sits beside the wordmark as a symbol rather than a letter, and becomes the chrome coin of design.md §4.2 directly, with no extra emblem needed. **Weakness:** the white-on-dark reading (black disc, white door) can still suggest a bottle or a pen nib to some eyes. Show it chrome-on-black or white-on-black first, and test it on three people who haven't seen it.
2. **A-9, lancet gate** (`A-9.svg`, `A-9-chrome.svg`, `renders/avatar-A-9.png`). It's the clearest "gate" of the set: two leaves of a pointed arch, just parted, with a pointed arch that nods to Turkestan's Yasawi portal without ornament. It also maps directly onto the §4.1 animation, where the two leaves slide apart. **Weakness:** it's a narrow, generic arch. It's light at 16 px, and next to the wordmark it reads as an extra letter ("∩ Qaqpa"). Arch pictograms are common, so it's less ownable than B-10.

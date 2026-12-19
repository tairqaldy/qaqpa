# Critique log

Three render → critique → fix rounds, each compared against Amina's PNGs in `design/mockups/png/`.

## Round 1 (first renders)

1. **Plan tiles: four empty radio circles.** Noise on the busiest card. Fix: only the chosen tile shows its check; the others are bare. Also two columns instead of four, so "12 months" no longer wraps (it did in the mockup).
2. **₸ figures in mono look gappy.** In Geist Mono the thousands space is a full cell, so "2 000 ₸" reads as two numbers. Fix: tenge in Geist with tabular figures (`q-amount--tenge`, `q-plan__price`, `q-stat__value`); mono stays for ZEC, addresses and pass numbers.
3. **QR caption squeezed into an 8-line column.** Fix: QR 152 px, a one-line heading and a short caption.
4. **Dashboard hero undersized and every ledger row doubled (₸ over ZEC).** Twelve numbers in the ledger alone. Fix: one 56 px gold tenge figure (`q-amount--2xl`), ledger in one currency (the ₸ | ZEC switch exists for the other).
5. **Styleguide stages stretched to the description column**, leaving dead space under icon buttons, badges and the timer; the hero's file badges orphaned onto a second line; the gate was a white void in light mode; the pass stub's "₸ paid" was 9 px. Fix: stages align to start; one mono line instead of badges; the gate is a dark object in both themes (like the QR is always white); `q-pass__paid` with a caption label.

## Round 2

1. **Primary action below the fold on a 375 × 812 phone.** The QR came first, but a subscriber on a phone pays with the wallet on that phone. Fix: "Open in wallet" sits right under the anchor amount; QR and copy fields become the "Scan or copy" fallback card. Same ZIP-321 URI in both.
2. **Ledger dates wrapped** ("19 Dec," / "17:06"). Fix: first column never wraps and is text-2.
3. **Stale-rate badge doubled its row's height.** Fix: `q-cluster--nowrap`, badge inline after the source.
4. **Long toast overflowed its pane** in the styleguide. Fix: max width relative to the viewport minus 32 px; shorter demo copy.
5. **Light scrim was muddy grey** behind the dialog. Fix: scrim 0.32 → 0.2 in light.

## Round 3

1. **The nowrap badge pushed the ledger past its card edge.** Fix: inner cells get 12 px side padding, edge cells keep 24 px.
2. **QR heading wrapped again ("Wallet on another device?") and the caption grew to five lines.** Fix: "Scan or copy" plus one short line.
3. Checked against the mockups: same content model and the same black, white and gold, but one primary action per screen, four gold numbers on the dashboard down to one, decimal dot everywhere (the mockup mixed `0,00632766` and `0.00632766`), and an honest status line ("Seen, 0 of 1 confirmations").
4. Checked glass count: checkout has exactly two glass surfaces (header and status dock); dashboard one (the ₸ | ZEC switch). Amounts, address, QR and ledger are all solid.
5. Checked contrast in code: text-3 is 5.0:1 on surface-2; on default glass over pure white, text-1 is 8.0:1 and secondary text 4.8:1.

## Open issues

- The mark is the draft from `brand/mark-mono.svg`; at 24 px its gate reads as a tombstone. Swap `#q-mark` in `assets/icons.svg` when the new mark lands.
- The QR is a placeholder pattern, not scannable.
- The status dock's stickiness and the gate spring are only visible live, not in a static render.
- Geist's coverage of Kazakh letters (ә ғ қ ң ө ұ ү һ і) and of ₸ is unverified; the renders may be showing a fallback ₸.
- "Forever" (15 000 ₸) costs less than "12 months" (24 000 ₸) because that is what `plans.json` returns; worth a product decision.

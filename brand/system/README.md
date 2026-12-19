# Qaqpa design system

Black, white and one gold. Glass for the frame, solid for the money. Open `index.html` for every token and component in dark and light, and `examples/` for a 375 px checkout and a 1280 px dashboard built only from these classes.

| File | What it holds |
| --- | --- |
| `tokens.css` | Colours (dark default, `.light`), type scale, 4-pt spacing, radii, borders, shadows, glass levels, motion, z-index |
| `glass.css` | The material: `.glass`, `--raised`, `--inset`, rim, grain, fallbacks, `.q-ambient` page light |
| `components.css` | All `q-` components, in `@layer components` |
| `tailwind-theme.css` | Tailwind v4 `@theme inline` and the shadcn/ui variable mapping |
| `assets/icons.svg` | Lucide icon sprite plus the draft mark (`#q-mark`) |
| `assets/qr-placeholder.svg` | Not scannable; replace with a real QR of the ZIP-321 URI |

## Use it in Next.js

1. Fonts with `next/font` (no runtime request to Google):

```tsx
// app/layout.tsx
import { Instrument_Serif } from "next/font/google";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
const serif = Instrument_Serif({ weight: "400", subsets: ["latin", "latin-ext"], display: "swap", variable: "--font-instrument" });

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ru" className={`${serif.variable} ${GeistSans.variable} ${GeistMono.variable}`}>
      <body className="q-app q-ambient">{children}</body>
    </html>
  );
}
```

Then point the tokens at those variables once, after the imports below:
`:root { --font-display: var(--font-instrument), Georgia, serif; --font-sans: var(--font-geist-sans), system-ui, sans-serif; --font-mono: var(--font-geist-mono), ui-monospace, monospace; }`
Check Cyrillic and Kazakh letters (ә ғ қ ң ө ұ ү һ і) in each font before launch; the system stack is the fallback.

2. Import order in `app/globals.css` (order matters):

```css
@import "tailwindcss";
@import "./system/tokens.css";
@import "./system/glass.css";
@import "./system/components.css";
@import "./system/tailwind-theme.css";
```

Copy `brand/system/` into the web app (or point the paths at it). Components sit in `@layer components`, so a Tailwind utility on the same element still wins.

3. shadcn/ui: keep its components, delete the colour block in its generated `globals.css` and the `--radius-sm/md/lg` derivations; `tailwind-theme.css` maps `--background`, `--foreground`, `--card`, `--primary`, `--ring` and the rest to our roles. shadcn's `accent` is a hover grey, never gold.

4. Theme: dark is the default. Add `className="light"` (or `data-theme="light"`) to `<html>` or to any subtree.

5. Icons: `lucide-react` with `strokeWidth={1.75}` and `className="q-icon"`. Never emoji.

## Class list

Layout `q-page` (mobile column), `q-shell` `__side` `__main` `__foot`, `q-split`, `q-stack--1…12`, `q-cluster`, `q-spread`.
Type `q-display-xl` `q-display` `q-title-1` `q-title-2` `q-heading` `q-body` `q-body-sm` `q-caption` `q-eyebrow` `q-mono` `q-num` `q-text-2` `q-text-3` `q-money`.
Frame `q-header` + `glass`, `q-dock` + `glass glass--raised`, `q-logo`.
Actions `q-btn` `--primary --secondary --ghost --danger --sm --lg --block .is-loading`, `q-icon-btn --ghost`, `q-link`.
Forms `q-field` `q-label` `q-input --mono` `q-hint` `q-error`, `q-seg` `__btn[aria-pressed]`, `q-plans` `q-plan` `__input __period __price __check`.
Money `q-amount --2xl --xl --lg --sm --tenge --confirmed`, `q-copy` `__value(--amount) __mid __btn .is-copied`, `q-qr --lg`, `q-qr-block`, `q-timer --low --expired`.
Status `q-stepper` `q-step .is-done .is-current .is-money`, `q-status`, `q-dot --live --money --danger`, `q-timeline` `__item __node __title __meta __sub`, `q-badge --solid --strong --warn --money --danger`.
Content `q-card --lg --flush __head __titles __title __heading __section`, `q-note`, `q-list` `q-row --lead`, `q-kv`, `q-table .is-num`, `q-stats` `q-stat`, `q-nav` `__item[aria-current]`, `q-disclosure`, `q-empty`, `q-skeleton`.
Objects `q-pass` `__main __top __title __grid __stub __number __paid`, `q-flap`, `q-gate .is-open`.
Overlays `q-toast` + `glass glass--raised`, `q-overlay --sheet`, `q-dialog`, `q-sheet` (both + `glass glass--raised`).

## Do

- One primary button per screen. Everything else is secondary or ghost.
- Glass only on the frame: header, status dock, segmented control, toast, dialog, sheet. At most two glass surfaces on a payment screen.
- Amounts, addresses, the QR, forms and tables on solid surfaces.
- ZEC exactly as the API sends it, decimal dot, mono. Tenge in sans with tabular figures and a narrow space: `2 000 ₸`.
- Gold only for confirmed money, and only once per view on the dashboard.
- Say where a payment is: "Seen, 0 of 1 confirmations". "Received" only at Confirmed.
- The QR and "Open in wallet" use the same ZIP-321 URI; the address and amount are always copyable text next to the QR.
- Multiply every translate by `--motion-distance` so reduced motion becomes a crossfade.

## Don't

- No glow, neon, purple or blue gradients, hexagons, 3D crypto coins, shields or padlocks as decoration.
- No SVG refraction, no blur over scrolling lists, no third glass level.
- No loops on payment screens (the live dot pulses three times, skeletons four, then stop).
- No warning yellow: a warning is a dashed line and an icon (`q-badge--warn`, `q-timer--low`).
- No truncated addresses, no rounded ZEC, no decimal comma in anything a wallet reads.

## Accessibility

Text on surfaces passes AA (text-3 is 5.0:1 on surface-2). Glass tints are set so text-1 and secondary text keep 4.5:1 even over pure white; inside `.glass`, `--text-2/3` switch to `--glass-text-2` automatically. Focus is a 2px ring with a 2px offset. Every tap target is 44 px (small buttons extend their hit area). `prefers-reduced-motion`, `prefers-reduced-transparency`, `prefers-contrast: more` and browsers without `backdrop-filter` all fall back to solid, readable surfaces.

## Licences of external pieces

The full list for the whole repo is in `docs/licenses.md`.

- Instrument Serif: SIL Open Font License 1.1 (Google Fonts).
- Geist and Geist Mono: SIL Open Font License 1.1 (Vercel; Google Fonts). The copy committed for the film renders has its licence in `brand/motion/film/fonts/OFL.txt`.
- Lucide icons: ISC licence (lucide.dev); some icons are MIT via Feather (© Cole Bemis). The sprite copies their paths; both notices are in `assets/LICENSE-lucide.txt`.
- Liquid-glass approach: plain CSS written by the team from public write-ups on liquid glass on the web; no third-party code.
- The mark is the team's draft (`brand/mark-mono.svg`), not the Zcash logo. The QR is a generated placeholder.

## Renders

`renders/index.png` (1440, full page), `renders/checkout.png` (375), `renders/dashboard.png` (1280), and `renders/critique.md` with three rounds of critique and fixes.

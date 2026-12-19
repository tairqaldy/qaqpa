# Design: Qaqpa

> Planning document written on 19 Dec 2026 before the build; where it differs from the code, the code and README win.

Owner: Amina. Built from her references and Tair's notes. The screens below are for `apps/web`, which is a separate pull request and not in this commit. The full link catalogue, with every component and reference, is in our design reference list (private). This page holds the **decisions**.

## 1. Direction in one paragraph

**Black and white, liquid glass, chrome.**
- Dark by default: near-black background, frosted glass cards with a soft spotlight that follows the cursor (Amina's pick, [React Bits Spotlight Card](https://reactbits.dev/components/spotlight-card)), and silver or chrome 3D objects, like her "silver coins on black" and "white spheres" references.
- Headlines in a serif, as on buildz.cash. UI text in a clean sans; numbers and addresses in mono.
- One accent only, a warm Zcash-like gold, used **only** where money is confirmed (the "paid" state, the ₸ total). buildz.cash is black and white on purpose, and Zcash's own colour is brown or yellow; the gold accent serves both.

## 2. Anti-slop rules (anything crypto tends to be neon everywhere)

- No neon gradients, purple–blue glows, cyberpunk grids, floating hexagons or "blockchain cubes".
- No stock 3D crypto coins with other chains' logos. Our coin carries our own mark.
- No emoji as icons. One icon set only (lucide, as shadcn uses).
- Animation must mean something:
  - addresses and amounts "decrypt" when they become yours (privacy metaphor);
  - the gate opens when you're in;
  - numbers count up when money lands.
- Nothing loops forever on screens where people pay.
- Grain and noise are allowed (subtle, about 3% opacity). Gradients only in grey and chrome.

## 3. Tokens

```css
:root {                       /* dark is the default theme */
  --bg: #0a0a0a;  --bg-2: #111111;
  --glass: rgba(255,255,255,0.06);  --glass-strong: rgba(255,255,255,0.10);
  --stroke: rgba(255,255,255,0.12); --stroke-strong: rgba(255,255,255,0.22);
  --text: #f5f5f4; --text-2: #a8a29e; --text-3: #78716c;
  --accent: #f4b728;           /* gold: confirmed money only */
  --ok: #e7e5e4; --warn: #fbbf24; --danger: #f87171;
  --radius-sm: 10px; --radius: 18px; --radius-lg: 28px;
  --blur: 24px;                /* backdrop-filter on glass */
  --shadow: 0 1px 0 rgba(255,255,255,0.06) inset, 0 20px 60px rgba(0,0,0,0.55);
  --ease: cubic-bezier(.2,.8,.2,1); --dur-1: 160ms; --dur-2: 320ms; --dur-3: 700ms;
}
.light { --bg:#fafaf9; --bg-2:#f5f5f4; --glass:rgba(0,0,0,0.04); --stroke:rgba(0,0,0,0.10); --text:#0c0a09; --text-2:#57534e; }
```

| Role | Font | Where it comes from |
| --- | --- | --- |
| Display (hero, section titles, report headline) | **Instrument Serif** | [Google Fonts](https://fonts.google.com/specimen/Instrument+Serif) |
| UI | **Geist Sans** | `next/font` (Vercel, free) |
| Numbers, addresses, the JSON panel | **Geist Mono** | `next/font` |

Type scale: 64/48 (display), 32, 24, 18, 16 (body), 14, 12. Amounts are tabular numerals (`font-variant-numeric: tabular-nums`).

## 4. Signature elements

1. **The gate (қақпа).** The landing hero shows two tall chrome panels that slide apart on scroll and reveal the coin. The same motif, small, is the "you're in" moment on checkout. Built with CSS transforms and `motion`; no 3D needed for it.
2. **The coin.** A chrome coin with the Qaqpa mark slowly turns in the hero.
   - Built with `@react-three/fiber` + `drei` (`MeshPhysicalMaterial`, metalness 1, roughness 0.15, an `Environment` HDR).
   - Either model it in Blender (it's on Tair's Mac) and export a GLB under 500 KB, or use a procedural cylinder with an embossed normal map.
   - Landing page only. On low-end devices or with `prefers-reduced-motion`, show a static render.
   - Reference: React Bits [Fluid Glass](https://reactbits.dev/components/fluid-glass) and [Model Viewer](https://reactbits.dev/components/model-viewer).
3. **Decrypting numbers.** On checkout, the ZEC amount and the address "decrypt" in once (React Bits [Decrypted Text](https://reactbits.dev/text-animations/decrypted-text)). On the pass page, the expiry date uses a split-flap board ([Split-Flap Text](https://reactbits.dev/text-animations/split-flap-text)).
4. **The pass as an object.** On the pass page, the active pass is a holographic, reflective glass card or a ticket you can tilt, showing the plan, the expiry and a short pass number. Options: [Holo Card](https://reactbits.dev/components/holo-card), [Reflective Card](https://reactbits.dev/components/reflective-card), [Lanyard](https://reactbits.dev/components/lanyard) (a 3D badge), or the Micro *TearTicket* for the moment of joining.

## 5. Screens

**Mobile-first for subscribers** (checkout and pass page at 375 px). Desktop-first for the creator (dashboard and Esep at 1280 px).

| Screen | Content | Components (see the catalogue for links) |
| --- | --- | --- |
| **Landing** `/` | Hero: serif headline "Private access. Provable income." (RU: «Доступ — приватно. Доход — доказуемо.») + gate + coin; 3 steps (Request → Pay → You're in); a who-sees-what table as glass rows; a creators section (Esep); FAQ; footer "Built on Zcash testnet" | Spotlight Card, Fluid Glass / Model Viewer, Liquid Chrome or Grainient background (subtle), 21st.dev "how it works" / Stepper, Pill Nav |
| **Checkout** `/p/[token]` | Plan card (title, ₸ price, ZEC amount, 30:00 countdown); QR; copy address and copy amount; "Open in wallet"; live status stepper (Waiting → Seen → Confirmed → You're in); the "how to get ZEC" FAQ fold | Spotlight Card, 21st.dev QR code, Stepper, Count Up, flip countdown, Specular Button, Decrypted Text, Star Border on the active step |
| **You're in** (same page) | The gate opens; "Open Telegram" button; the pass card; "Save this page to renew" | Gate animation, Holo or Reflective Card, Click Spark on the button |
| **Pass page** `/p/[token]` (active) | Pass card, expiry (split-flap), renewal QR (same address), payment history (no addresses), "Delete my data" | Holo Card / Lanyard, Split-Flap Text, Animated List |
| **Dashboard** `/dashboard` | Tiles: members, revenue ₸ and ZEC, renewals, AI spend vs revenue (a small bar); ledger table; plans; health (zecd height, Overpay credits) | Magic Bento, number ticker / Sliding Number, shadcn Data Table, shadcn Chart |
| **Esep** `/dashboard/esep` | Left: period, regime and language pickers, and the "What the AI sees" JSON panel. Right: the report card (headline in serif, summary, tax block, flags, next steps, disclaimer). Buttons: Generate, Export CSV, Print | Glass Surface, Decrypted Text (payload reveal), 21st.dev thinking orbs (loading), shadcn Tabs |
| **Print view** | White paper, serif, black text, a table and a footer note: rates and sources, "draft for your accountant" | Plain HTML + `@media print` |
| **Deal page** `/d/[token]` (Kepil, mobile) | One page, two roles. Top: the **terms card** (what, @channel with its title and members, price in ZEC and ₸, deadline, fee). Middle: for the buyer, the QR and copy fields; for the seller, "money held" with an amount that counts up. Bottom: a vertical **timeline** (Agreed → Paid → Held → Ownership moved → Released), each step with time and, at the end, the txid. A clear note: "Testnet demo. Kepil holds the money until the deal ends." | Spotlight Card (terms), 21st.dev QR, Stepper / Animated List (timeline), Count Up, Decrypted Text for the txid, a lock icon that opens on release |
| **Deal moment** (same page) | When the bot confirms the new owner: the lock opens, the coin moves from the middle to the seller's side, then "Released". On refund the coin goes back to the buyer | Motion, one short animation; static with reduced motion |
| **Deals** `/dashboard/deals` | The operator's list: status, price, fee, deadline; disputes with the AI summary and Release / Refund buttons (P1); the escrow wallet's balance against open deals | shadcn Data Table, Badge, Dialog |

## 6. Copy tone

Short, calm, exact. Say "shielded payment", and never suggest the payer cannot be identified at all. For deals, say "Kepil holds the money" (honest about custody), and never suggest Kepil needs no trust or is a smart contract. Say "draft for your accountant", not "tax return". Never claim a payment cannot be traced or is invisible to the government. The point of the product is that the creator *can* prove income.

## 7. Accessibility and performance

- Contrast AA for text on glass; add a `--glass-strong` fill behind small text.
- Everything works with `prefers-reduced-motion: reduce` (animations off, static coin).
- Checkout ships no three.js. Load fonts with `display: swap`; the QR is SVG.
- Every QR has the address and the amount as copyable text next to it.

## 8. Licenses and brand

- **React Bits** is "MIT + Commons Clause": free to use inside an app or website, not to resell the components themselves ([LICENSE](https://github.com/DavidHDev/react-bits/blob/main/LICENSE.md)). Keep its notice, and list it in the README's "Existing work".
- **21st.dev** components each carry their own author and license. Check each one before copying it, and list it in the README.
- **Don't use the Zcash logo as our logo.** The word "Zcash" and the ⓩ symbol in text are fine. Zcash's brand guidelines are **UNVERIFIED** (we haven't found the official page yet).

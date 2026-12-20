# Licences

Qaqpa's own code, docs and brand assets are under the MIT licence in [LICENSE](../LICENSE). Everything below was written by someone else and keeps its own licence. Versions and licences were read from each package's `package.json` in `node_modules` on 19 Dec 2026 (the exact versions are pinned in `pnpm-lock.yaml`). Nothing in this list was modified unless the table says so.

## Copied into this repo

| What | Licence | Where | How it is used |
| --- | --- | --- | --- |
| [shadcn/ui](https://ui.shadcn.com) components | MIT | `apps/web/components/ui/*.tsx` | Generated with the shadcn CLI (`apps/web/components.json`, style `radix-nova`) and then edited to our design: accordion, alert dialog, badge, button, card, dialog, dropdown menu, input, label, select, separator, sheet, skeleton, sonner, table, tabs, toggle, toggle group, tooltip. `field-error.tsx` in the same folder is ours. They wrap Radix UI primitives. |
| [Lucide](https://lucide.dev) icon paths | ISC; the icons derived from Feather are MIT (© Cole Bemis) | `brand/system/assets/icons.svg`, licence in `brand/system/assets/LICENSE-lucide.txt` | An SVG sprite of Lucide paths for the static brand pages (check, clock, info, x, chevron-down, plus, lock, download, arrow-up-right, loader and trash are among the Feather-derived ones). The app itself uses the `lucide-react` package (below). |
| [Geist](https://github.com/vercel/geist-font) Regular font file | SIL Open Font License 1.1, © 2024 The Geist Project Authors | `brand/motion/film/fonts/Geist-Regular.ttf`, licence in `brand/motion/film/fonts/OFL.txt` | Caption text in the Blender film renders (`brand/motion/film/motion.py`). The file is byte for byte the copy Next.js ships in `next/dist/compiled/@vercel/og/`. |
| [Instrument Serif](https://github.com/Instrument/instrument-serif) font file (Latin subset) | SIL Open Font License 1.1, © 2022 The Instrument Serif Project Authors | `brand/motion/film/fonts/InstrumentSerif-Regular-latin.woff`, licence in `brand/motion/film/fonts/LICENSE-InstrumentSerif.txt` | Serif captions in the same film renders. |
| Zcash brandmark (the Z in a disc), outline only | Not ours: the Zcash name and logo are trademarks of their owners. Outline numbers from [Simple Icons](https://simpleicons.org) zcash.svg (CC0-1.0), checked against the official "Brandmark Yellow" SVG | `ZEC_Z` in `apps/web/lib/coin/coin.js` and `brand/motion/web/coin.js`; `apps/web/components/start/zec-coin.tsx`; the gold-coin stills in `apps/web/public/coin/stage/` (rain-stack, vault and the other ZEC scenes) | The gold ZEC coin that stands for amounts in ZEC, never the Qaqpa logo; used only to refer to the Zcash currency. |

## Web app (`apps/web`)

| Package | Version | Licence | How it is used |
| --- | --- | --- | --- |
| [Next.js](https://nextjs.org) (`next`) | 16.5.3 | MIT | App framework: routing, server rendering, build. |
| [React](https://react.dev) (`react`, `react-dom`) | 19.3.1 | MIT | UI library. |
| [Tailwind CSS](https://tailwindcss.com) (`tailwindcss`, `@tailwindcss/turbopack`) | 4.3.3 | MIT | Styling; the theme maps our tokens in `app/globals.css`. |
| [Radix UI](https://www.radix-ui.com) (`radix-ui`) | 1.9.1 | MIT | Accessible primitives under the shadcn/ui components (dialogs, menus, tabs, tooltips). |
| `shadcn` | 4.24.1 | MIT | The CLI that generated `components/ui`, and its `shadcn/tailwind.css` imported in `app/globals.css`. |
| [motion](https://motion.dev) | 15.0.3 | MIT | Animations: the pass gate, the deal moment, count-ups, the shield explainer. |
| [qrcode](https://github.com/soldair/node-qrcode) | 1.5.4 | MIT | Draws the ZIP-321 payment link as a QR code (`components/primitives/qr-code.tsx`). |
| [three.js](https://threejs.org) (`three`) | 0.170.0 | MIT | The 3D coin (`lib/coin/`), including the `three/addons` RGBELoader, BufferGeometryUtils and RoundedBoxGeometry. |
| [lucide-react](https://lucide.dev) | 1.94.0 | ISC | Icons. |
| [sonner](https://sonner.emilkowal.ski) | 2.0.8 | MIT | Toast messages. |
| [next-themes](https://github.com/pacocoursey/next-themes) | 0.4.6 | MIT | Light and dark theme switch. |
| [class-variance-authority](https://cva.style) | 0.7.1 | Apache-2.0 | Component variants in `components/ui`. |
| [clsx](https://github.com/lukeed/clsx), [tailwind-merge](https://github.com/dcastil/tailwind-merge) | 2.1.1, 3.7.3 | MIT | Joining class names (`lib/utils.ts`). |
| [tw-animate-css](https://github.com/Wombosvideo/tw-animate-css) | 1.5.0 | MIT | Enter and exit animations used by the shadcn/ui components. |
| Geist and Geist Mono fonts | — | SIL Open Font License 1.1 | Loaded with `next/font/google` in `app/layout.tsx`. Next downloads them at build time and serves them from the app's own origin; they are not committed. |

## Server and core (`apps/server`, `packages/core`)

| Package | Version | Licence | How it is used |
| --- | --- | --- | --- |
| [Hono](https://hono.dev) (`hono`) | 4.13.27 | MIT | HTTP API routes. |
| `@hono/node-server` | 1.19.20 | MIT | Runs Hono on Node.js. |
| [grammY](https://grammy.dev) (`grammy`) | 1.48.0 | MIT | The Telegram bot and its calls to the Bot API. |
| [Zod](https://zod.dev) (`zod`) | 4.6.7 | MIT | Validates request bodies, configuration and the model's structured output (Esep, deal terms). |
| `@overpay/sdk` | 0.0.2 | MIT | Overpay client for the AI calls (Esep income explanation, deal terms card); `packages/core/src/overpay.ts`. |
| [BIP-39 English word list](https://github.com/bitcoin/bips/blob/master/bip-0039/english.txt) | 2048 words, unchanged | MIT (BIP-39) | Spots a seed phrase before a message goes to the AI; copied into `packages/core/src/bip39-en.ts`. |
| `node:sqlite` | built into Node.js 22.13 or later | MIT (Node.js); SQLite itself is in the public domain | The database (`packages/core/src/db.ts`). No separate package. |

## Development tools (not shipped)

| Package | Version | Licence |
| --- | --- | --- |
| TypeScript (`typescript`) | 5.9.3 | Apache-2.0 |
| Vitest (`vitest`) | 3.2.7 | MIT |
| tsx | 4.23.16 | MIT |
| ESLint (`eslint`, `eslint-config-next`) | 10.17.0, 16.5.3 | MIT |
| `@types/node`, `@types/react`, `@types/react-dom`, `@types/three`, `@types/qrcode` | see `pnpm-lock.yaml` | MIT |

Transitive dependencies keep their own licences (see `pnpm-lock.yaml`). The only non-permissive ones are sharp's libvips binary (LGPL-3.0-or-later; Next's image optimizer, unmodified), lightningcss (MPL-2.0, build only), axe-core (MPL-2.0, lint only) and caniuse-lite data (CC-BY-4.0, build only).

## Container images (run next to the app, not modified)

| Image | Licence | How it is used |
| --- | --- | --- |
| [zecd](https://github.com/zecrocks/zecd) `ghcr.io/zecrocks/zecd:0.11.0-rc1` | MIT or Apache-2.0, at your choice (`license` in its `Cargo.toml`) | The two wallet daemons, `zecd-watch` (watch-only, for passes) and `zecd-escrow` (Kepil deals), reached over JSON-RPC. Pulled as published. |
| `node:22-slim` (`infra/Dockerfile`, `infra/web.Dockerfile`) | Node.js: MIT; the Debian packages inside keep their own licences | Base image for the server. |
| `caddy:2.11.9-alpine` (`compose.yaml`) | Apache-2.0 | Reverse proxy in the production compose file. |

## Brand assets

- The marks (`brand/mark.svg`, `brand/mark-mono.svg`), the explorations in `brand/explore/`, the coin model and renders in `brand/3d/`, the clips and posters in `brand/motion/film/`, the sprite strips in `brand/motion/css/` and their copies in `apps/web/public/coin/` were made by the team for this project and are under the MIT licence with the rest of the repo. The Qaqpa mark is ours, not the Zcash logo. The exception is the gold ZEC coin: its Z is the Zcash brandmark (see the table above), which the MIT licence does not cover.
- They were rendered with [Blender](https://www.blender.org) (GPL-2.0-or-later) from the scripts in `brand/`. Blender is a tool here; its licence does not cover what it renders, and no Blender code is in this repo.
- `brand/3d/studio-env.hdr` (and its copy in `apps/web/public/coin/`) is generated by `brand/3d/coin.py`, not downloaded.
- The static design pages (`brand/system/**/*.html`, `brand/motion/*/*.html`, `brand/explore/*/sheet.html`, and the D-series and lockup SVGs in `brand/explore/monogram/`) load Instrument Serif, Geist, Geist Mono and Noto Serif Display from Google Fonts (all SIL Open Font License 1.1) and three.js 0.170.0 from jsDelivr (MIT). They are design references, not part of the app.

## External services and data

No code from these is in the repo, and their own terms apply. Recorded responses are kept only as test fixtures and examples: `packages/core/test/fixtures/rates/` (one NBK rate file, two CoinGecko price files) and `docs/api-examples/overpay-live-runs.json`.

- Zcash testnet lightwalletd (`testnet.zec.rocks`), read by zecd.
- National Bank of Kazakhstan USD/KZT rate and CoinGecko ZEC/USD price, fetched at run time.
- Overpay (model `openai/gpt-5-mini`), through `@overpay/sdk`.
- OpenAI API (model `gpt-4.1-mini`), for the bot's assistant when `OPENAI_API_KEY` is set.
- Telegram Bot API, through grammY.

## Licence texts

MIT asks for its notice to travel with copies. The shadcn/ui components in `apps/web/components/ui` are under this licence (from `shadcn/LICENSE.md`):

```text
MIT License

Copyright (c) 2023 shadcn

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

The Lucide and Feather notices are in `brand/system/assets/LICENSE-lucide.txt`; the font licences are next to the font files in `brand/motion/film/fonts/`.

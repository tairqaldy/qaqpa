# Build plan: roles, timeline, tasks, demo video, submission

All times are Astana time (UTC+5). The deadline is **Sun 20 Dec, 23:59**, and nothing is accepted after it. Our own internal deadline is **Sun 21:30**.

> Planning document written on 19 Dec 2026 before the build; where it differs from the code, the code and README win.

Deals (Kepil, [deals.md](deals.md)) and lifetime plans were added during planning, with tasks T11–T13, D8–D10 and A7–A8, and the video script has a deal scene. The video script as recorded is [../demo-script.md](../demo-script.md).

## 1. Roles (to confirm on the call)

| Person | Owns | Also |
| --- | --- | --- |
| **Tair** | Backend core (zecd, payments, money rules, API), the escrow wallet and payouts, Overpay, deploy, costs, the final commit and submission | Reviews every merge into `main` |
| **Amina** | Design system and all web screens (landing, checkout and pass page, deal page, dashboard, Esep) | Video visuals (title and end cards, screen polish) |
| **Dameli** | Not active since the morning of Dec 19: the D tasks below are unowned since Dec 19, 21:15 and open to anyone | — |

Everyone uses Claude Code or another AI tool as a **tool**. People are the authors: no AI co-author lines in commits, and AI is named only in the README's AI section.

## 2. Timeline

| When | What | Done when |
| --- | --- | --- |
| Sat 15:45–16:05 | **Decision call** (our proposal, §5, private) | Idea, roles, network and hosting agreed |
| 16:05–17:00 | Setup in parallel: T1 smoke test, T2 scaffold, D1 bot and channel, A1 tokens | zecd sees a faucet payment to index 1001 |
| **by 20:00** | T11: the escrow wallet sends `z_sendmany` to Zingo with a memo | A txid, and the memo shows in Zingo. If not, deals use labelled DEMO_MODE payouts |
| 17:00–23:30 | Build P0 blocks (tasks below); deals start after the pass flow works | Each block has its unit tests |
| **Sat 23:30** | **Checkpoint 1**: request to join → pay on testnet → admitted, end to end | One real join on video (a rough take) |
| Sun 00:00–09:00 | Sleep (seriously). Anyone still up only fixes bugs | — |
| Sun 09:00–11:00 | Deals end to end: channel sale with the ownership check, service auto-accept, timeout refund | S6, S7 pass ([deals.md §5](deals.md)). If not by 11:00, deals ship in DEMO_MODE only |
| Sun 11:00–13:00 | Finish P0: Esep, dashboard, landing; P1 if green | S1–S5 pass ([tz.md §5](tz.md)) |
| **Sun 13:00** | **Feature freeze for the video** | Demo instance stable, demo data seeded |
| 13:00–16:00 | Record the video in segments, edit, compress under 15 MB | `demo.mp4` < 15 MB, ≤ 3:00 |
| 16:00–20:00 | README, docs, tests, fresh-clone check, small fixes only | Definition of done ([tz.md §8](tz.md)) |
| 20:00–21:30 | Final commit; post the video in the Submit topic; **two forms** (Category I, Overpay) | Both confirmation screens saved |
| 21:30–23:59 | Buffer. Don't touch `main` | — |

## 3. Task board

P = priority, h = estimated hours with AI help. Task IDs match requirement IDs in [tz.md](tz.md). **Every task below was an issue** in our private planning repo, with the ID in its title (how to work them: [workflow.md](workflow.md)). Extra issues not in this table: Q1 organizer questions, V2 and V3 recording and editing, X1 competitor check, S1 submission, and P1 items D11, T14 and A9. The issue was the live version; this table is the plan.

### Tair

| ID | Task | P | h | Depends on |
| --- | --- | --- | --- | --- |
| T0 | Create the Overpay developer key with a **daily spend limit** ($3), put it in `.env` only | P0 | 0.2 | — |
| T1 | Smoke test (our stack report, §11, private): Zingo testnet wallets ×2, UFVK + birthday, zecd init, faucet → index 1001, a paid memo → index 1002 | P0 | 1 | — |
| T2 | Scaffold: code repo `qaqpa` (private until submission), invite Amina and Dameli, pnpm workspaces, `packages/core` with `dto.ts` from [api-contract.md](api-contract.md) and the Drizzle schema, `apps/worker` (built instead: hand-written SQL on `node:sqlite` and one `apps/server` process), CI, `.env.example`, `.gitignore` (incl. `.env`, `data/`). `apps/web` is created by Amina in A1 | P0 | 1 | — |
| T3 | `zecd.ts` client, `poll` job, receipts upsert, idempotency, fake-zecd test server | P0 | 1.5 | T1, T2 |
| T4 | Quotes, `settle` (money rules §5), state machine, unit tests (under/over/late/prepay) | P0 | 2 | T3 |
| T5 | Rates: NBK XML + CoinGecko live/history, cache, stale fallback, tests with fixtures | P0 | 1 | T2 |
| T6 | API routes (passes, admin, demo simulate, health), ADMIN_TOKEN auth, rate limit | P0 | 1.5 | T4, T5 |
| T7 | Overpay client, Esep endpoint (payload → call → validate → store), FakeOverpay | P0 | 1.5 | D4 |
| T8 | docker compose (web, worker, zecd profile; built as `infra/docker-compose.yml` and `infra/docker-compose.chain.yml`), home-server deploy, seed script for demo data | P0 | 1 | T6 |
| T9 | P1: allowance-address QR and credit balance on the dashboard; mainnet switch if agreed | P1 | 1 | T7 |
| T10 | P1: hands-off top-up (F-DASH-6) from a small capped mainnet spending wallet, if Tair accepts a hot wallet | P1 | 1.5 | T9 |
| T11 | Escrow wallet: `zecd-escrow` container, `zecd init` (seed written down offline, never in the repo), faucet → index 1001, spendability setting for testnet, `z_sendmany` smoke test ([deals.md §10](deals.md)) | P0 | 1 | T1 |
| T12 | `deals.ts`: schema, state machine, `deal_poll`/`deal_settle` on the escrow wallet, caps, fee math, unit tests ([deals.md §6–8, §13](deals.md)) | P0 | 2 | T3, T4 |
| T13 | `payouts.ts` (built inside `deals.ts` as `runPayouts`): one payout per deal, `z_sendmany` → opid → txid, solvency check, crash-safe resume, fake-zecd tests; deal API routes and demo simulate | P0 | 2 | T11, T12 |

### D tasks (planned for Dameli; unowned since Dec 19, 21:15)

| ID | Task | P | h | Depends on |
| --- | --- | --- | --- | --- |
| D1 | @BotFather bot, private test channel (+ linked discussion group), bot as admin (invite, ban) | P0 | 0.3 | — |
| D2 | Worker: grammY long polling; `chat_join_request` → create pass → DM; approve on `pass.activated`; `/start <token>` fallback with single-use invite | P0 | 2 | T2, T4 |
| D3 | `lifecycle` job: reminders, grace, kick + unban, forget Telegram ID; demo plan 10 min / grace 2 min | P0 | 1.5 | D2 |
| D4 | Esep: `tax-kz.ts`, `buildEsepPayload`, system prompt, zod schema, number check, tests ([ai-and-tax.md](ai-and-tax.md)) | P0 | 2 | T5 |
| D5 | Texts: bot messages, disclaimers, checkout FAQ, accountant guide (RU + EN; KZ by a native speaker, P1) | P0 | 1.5 | — |
| D6 | README in the official template, `docs/privacy.md` (who sees what), `docs/demo.md` (manual test; built as [../demo-script.md](../demo-script.md) and the README's demo steps), prior-art section | P0 | 2 | everything |
| D7 | P1: "Ask the channel" (posts table, mention handler, pass check, rate limit) | P1 | 2 | D2, T7 |
| D8 | Bot deal flow: `/deal`, role, free text → AI terms card (D10) → confirm → link for the other side; `/start d_<token>`; addresses; Delivered / Received buttons; DMs on funded, released, refunded | P0 | 2.5 | T12 |
| D9 | `deal_verify`: channel pre-check (bot is admin, owner is the seller) and post-check (owner is the buyer) with `getChatAdministrators`; the ownership-transfer guide for the seller. Test channel `@<demo>` owned by a demo seller account with 2FA on | P0 | 1.5 | D8 |
| D10 | AI terms card: prompt, zod schema, price and date checks ([ai-and-tax.md §9](ai-and-tax.md)); deal texts in RU and EN | P0 | 1 | T7 |

### Amina

| ID | Task | P | h | Depends on |
| --- | --- | --- | --- | --- |
| A0 | Wireframes or mockups of the three mobile screens (checkout, pass, deal) and the dashboard, in Figma or any tool; no code needed, so it can start now | P0 | 1 | — |
| A1 | Create `apps/web` (Next.js App Router, TypeScript, Tailwind, shadcn), tokens, fonts, glass card and button primitives, layout shell, dark/light, mock fixtures from [api-contract.md](api-contract.md) | P0 | 1.5 | T2 (repo exists) |
| A2 | Checkout and pass page `/p/[token]` (mobile): QR, copy fields, countdown, live status stepper, "you're in" state, pass card | P0 | 3 | A1, T6 (mock the API first) |
| A3 | Dashboard: tiles, ledger table, plans form, health | P0 | 2.5 | A1, T6 |
| A4 | Esep page: pickers, "What the AI sees" panel, report card, print view | P0 | 2 | A1, T7 |
| A5 | Landing: hero with gate + coin, 3 steps, who-sees-what, FAQ | P0 (simple) / P1 (3D polish) | 3 | A1 |
| A6 | Video title and end cards; screenshot polish | P0 | 0.5 | — |
| A7 | Deal page `/d/[token]`: terms card, buyer QR, "money held", timeline with txids, the lock-opens moment ([design.md §5](design.md)) | P0 | 2.5 | A1, T13 (mock first) |
| A8 | `/dashboard/deals`: list, fees, escrow balance against open deals; dispute view (P1) | P0 (list) / P1 | 1 | A3 |

| V1 | Launch video: references, storyboard and shot list (Tair's TikTok refs, FOMO, landscape B-roll), based on §5 | P0 | 1 | — |

**Mock first.** Amina builds against a typed mock of the API ([api-contract.md](api-contract.md), later `packages/core/src/dto.ts`) so she isn't blocked on Tair. The bot uses the same `core` functions.

## 4. Working rules

- Branch per task (`t4-settle`, `a2-checkout`). Open a PR to `main`; Tair merges. Keep PRs small.
- Never commit `.env`, keys, seed phrases, the UFVK, the bot token or the Overpay key. CI fails if the `.env` pattern appears.
- Everyone pins versions (`zecd:0.11.0-rc1`, `@overpay/sdk@0.0.2`). Don't upgrade mid-weekend.
- Post blockers in the team chat in one line: *what's blocked, what you tried, what you need*.

## 5. Demo video (≤ 3:00, < 15 MB)

Record in **segments**, not one take: phone screen via iPhone Mirroring or QuickTime, and the desktop with Cmd+Shift+5. Voice-over in **English** (international judges) with the UI in Russian or English; subtitles optional. Pre-record the expiry segment (it needs 10 minutes of real time) and the deal: the escrow money becomes spendable only after several blocks, so cut the wait between "held" and "released" and say so on screen. *As built:* the payout waits for 10 confirmations, and we measured testnet blocks at about 26 s each on 19 Dec (84 blocks in 2,206 s), so the label is "+4 min" ([demo-script.md](../demo-script.md)).

| Time | Shot | Voice-over (draft) |
| --- | --- | --- |
| 0:00–0:12 | Fast cuts: scam DMs about a channel and a username ("гарант?", "pay first"), a card-declined screen. Staged, no real data | "In Telegram, people sell channels, usernames and services every day. Paying a stranger first is how you get scammed, and paying by card from Kazakhstan often doesn't work at all." |
| 0:12–0:20 | Landing hero: the gate opens on the coin; three words: Access · Deals · Esep | "Qaqpa is Telegram commerce on shielded Zcash. Private for everyone in the chat, provable for the people who need to declare income." |
| 0:20–0:55 | Phone: Request to join → bot DM → checkout (₸ and ZEC; "1 month · 3 months · forever") → Zingo pays → "payment seen" → "you're in" | "Paid channels: no account, no card. The pass is a shielded address, and the server only holds a viewing key. It knows pass 1042 was paid, never from which wallet." |
| 0:55–1:55 | **The deal, two phones side by side.** Seller: `/deal` "продаю канал @demo за 0.05" → AI terms card → buyer accepts and pays → "money held by Kepil" → the seller taps Transfer ownership in Telegram → the bot: "new owner confirmed" → the lock opens → the seller's Zingo shows +0.0495 with the memo "Kepil 7 release" (*as built:* "Kepil 7 release #a1b2c3", where the last six characters are the install's tag) | "Kepil makes deals safe. The AI turns one sentence into terms both sides accept. The buyer pays into the deal, not to the stranger. The bot checks Telegram itself, and the moment the channel's owner changes, the money is released. Real testnet transactions, end to end. Miss the deadline and the buyer is refunded automatically." |
| 1:55–2:10 | Who-sees-what table: chain, Kepil, buyer, seller, Telegram, AI | "The chain shows only that a shielded transaction happened, and its fee. The buyer never sees the seller's wallet, and the seller never sees the buyer's." |
| 2:10–2:45 | Dashboard in ₸ (passes and deal fees) → Esep: "What the AI sees" → Generate → report in Russian, tax at 4% → Export CSV | "Esep turns shielded income into tenge at the National Bank rate for each day. The AI sees amounts and dates, never addresses or names, and the tax numbers come from our code." |
| 2:45–2:55 | Tile "AI spend vs revenue"; the Overpay QR | "All the AI runs on Overpay, paid in ZEC from the fees it earns: under 1% of revenue." |
| 2:55–3:00 | End card: Qaqpa, the repo URL, "Zcash testnet" | "Qaqpa. Private deals, provable income." |

Style (Tair's TikTok reference): fast cuts with app screenshots between the phone shots; one sound cue when the lock opens. The renewal and removal segment moves to the README as a GIF if there's no room.

Compress with the two-pass ffmpeg commands in our submission checklist, §3 (private), then check it's under 15 MB and readable.

## 6. Submission

Follow our submission checklist (private). Specific to us:

- Repo: the new **public** `qaqpa` repo (Tair creates it). The commit hash is the final one on `main` after the README.
- Form 1: **Category I: Payments, Finance & Commerce**. Form 2: **Challenge: Overpay**. Same repo, commit and video.
- README must state:
  - what existed before the weekend (nothing of ours; reused zecd, Overpay SDK, grammY, shadcn, React Bits, 21st.dev components);
  - prior art and what we add;
  - who sees what (passes and deals);
  - the legal note (Kazakhstan, Telegram rule, and custody for deals: testnet only, licence or FROST needed for real use);
  - AI tools used, as tools.

## 7. Questions to ask the organizers (Builders topic), by Tair

1. "For the Overpay challenge, do customer payments on Zcash **testnet** count, or should the demo take real mainnet ZEC?" This decides decision 3 in our proposal (private).
2. "Is an English voice-over fine for the demo video?"
3. If unsure: "Is a Telegram-gated product fine for Category I, or would you see it as Category II (Access)?"

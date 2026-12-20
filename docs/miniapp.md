# Telegram Mini App

Written 20 Dec 2026 from the code. The Mini App is the web app's `/tg` page, opened inside Telegram from @atd_zcash_bot. It shows a Telegram account its own passes and Kepil deals, and the creator's month to the creator.

**Status.** Built, with tests for the sign-in check and every route, and a sample-data mode for clicking through. Registered: @atd_zcash_bot's menu button ("Qaqpa") opens https://qaqpa.vercel.app/tg, checked with the Bot API `getChatMenuButton` on 20 Dec. The device checks in section 10 are not recorded yet.

Telegram facts come from [Telegram Mini Apps](https://core.telegram.org/bots/webapps) and the [Bot API](https://core.telegram.org/bots/api), read on 20 Dec 2026. **UNVERIFIED** marks what those pages do not say or what we have not seen on a device.

| Part | Where |
| --- | --- |
| Sign-in check | `packages/core/src/tg-webapp.ts` |
| What one account may see | `packages/core/src/miniapp.ts` |
| API, `/api/tg/*` | `apps/server/src/http/miniapp-routes.ts`, mounted by `createApp` in `app.ts` |
| The page | `apps/web/app/tg/`, `apps/web/components/tg/`, `apps/web/lib/tg/`, strings in `apps/web/lib/i18n/tg.ts` |
| Headers | `apps/web/next.config.ts` |
| Launch data for local tests | `scripts/tg-initdata.ts` |
| Tests | `packages/core/test/tg-webapp.test.ts`, `packages/core/test/miniapp.test.ts`, `apps/server/test/miniapp-routes.test.ts`, `apps/server/test/miniapp-routes.actor.test.ts`, `apps/web/lib/tg/*.test.ts` |

## 1. What it does

- **Passes.** The passes bound to this Telegram account: status, plan and expiry. One pass shows its payments (amount, tenge value, confirmations, a warning for a payment from a transparent address), "Get an invite link" (the bot sends a one-time link in the chat), and "Delete my data" once the pass no longer gives access.
- **Kepil deals.** This account's side of each deal: terms, the next step, the payout and its transaction, its own payout or refund address, and the timeline. Steps that need no payment run in the Mini App: "Mark delivered" (the seller of a service), "Received, all good" and "Report a problem" (the buyer), and "Decline" (either side, before the deal starts). Accepting goes to the bot, which asks for the address in the chat. Paying goes to the web.
- **Esep for hire.** A link to `/esep` in the browser.
- **Creator.** The account set in `CREATOR_TG_ID` also sees this month's income in ZEC and tenge, active and new members, renewals, Kepil fees, the last 10 payments, and each plan with its join link (Share, Copy link), plus a button to the dashboard.

It does not take payments, show a payment address or QR code, create passes or deals, set up channels, or send messages. The bot and the web pages still do all of that.

## 2. Why it takes no payment

Telegram's [Bot Payments](https://core.telegram.org/bots/payments-stars) page says: "Payments for digital goods and services must be carried out exclusively in Telegram Stars." Its FAQ adds that the rule holds even when the seller has its own website or another payment provider, that cryptocurrency is no exception, and that Telegram may not show a bot or Mini App to mobile users if it sells digital goods some other way. A channel pass and a Kepil service deal are digital goods, so the Mini App sells nothing:

- It never shows a payment address, a QR code, a ZIP-321 URI or an amount to send. The deal API removes `payTo` and says only whether this side still has to pay (`awaitingYourPayment`).
- "Pay on the web" and "Renew on the web" open the pass or deal page in the browser (`Telegram.WebApp.openLink`). Paying happens there, the same page the bot's messages link to.
- The wording stays neutral ("Pay on the web"), never a buy button with a price.

**Open risk, a decision for Tair:** the FAQ's wording may also cover linking out to a web checkout, which the bot already does. For the same reason the Mini App does not use Bot API 10.1's join-request Mini Apps (`sendChatJoinRequestWebApp`).

## 3. Screens

One route, `/tg`. Screens are a stack in client state (`lib/tg/nav.ts`), so the launch data in the URL fragment stays intact. Telegram draws the header and the bottom bar; the page drives Telegram's buttons:

- **Back** (Bot API 6.1): shown while a sheet or a screen can close. Back closes a sheet first, then the screen.
- **Settings** (7.0): opens the settings sheet.
- **Main button:** the screen's one primary action, or hidden.
- **Second button** (7.10): only "Report a problem" on a deal.

Each call checks the client's version first. On an older client the page shows its own back link, settings gear, problem button, and a sheet instead of Telegram's confirm window (6.2).

**First screen:** a signed start parameter `p_<pass number>`, `d_<deal id>` or `creator` (from a link `https://t.me/atd_zcash_bot?startapp=…`, which needs the Main Mini App, section 6); else the same value in `?open=`; else home, after a one-time intro on this device. `?open=` is not signed, but it only picks a screen: the server still checks whose pass or deal it is.

| Screen | Shows | Main button |
| --- | --- | --- |
| Intro (first run) | One line each for passes, Kepil and Esep; the testnet line | Continue |
| Home | "Hi, {first name}"; the "Your channel" card (creator only); My passes; My deals with a "Needs you" tag; Esep for hire | none |
| Pass {number} | Status and plan; expiry or grace end; "Paid {paid} of {price}" while partial; payments; Delete my data or why it is not offered | Pay on the web (not paid, or partly paid); Renew on the web (grace, or 3 days or fewer left); Get an invite link (active with more than 3 days left, or lifetime); none while a payment confirms |
| Kepil #{id} | Role and status; the next step; terms; channel facts for a channel sale; payout; own address with Copy; timeline | The side's first step: Mark delivered, Received all good (asks first: it releases the money), Accept in the bot, or Pay on the web. Decline and Open in the bot are links on the page |
| Your channel | Income this month (counts up once per launch); members, new, renewals, Kepil fees; recent payments; plans with Share and Copy link | Open dashboard |

Sheets: Settings (language EN, RU or KK; How it works; Who sees what; network and Telegram version), Mark delivered (an optional note up to 200 characters), Report a problem (10 to 1000 characters), Decline (red button), and Release the money (on clients without Telegram's confirm window). While a written problem or note is open, closing the Mini App asks first (6.2).

States on every screen: loading skeletons; empty lists; "Nothing is linked to this account yet" with a button to the bot; "Can't load this" with Try again; a "No connection" banner; "Not found, or it isn't yours"; "Only the channel's creator sees this"; "This session is old" (close and reopen from the bot); "Can't check your Telegram sign-in"; "Open Qaqpa in Telegram" when the page has no launch data; and a "Sample data" tag in mock mode.

A pass screen checks every 3 seconds while a payment is awaited or confirming, a deal screen while the deal can still change, never while Telegram is in the background. Coming back to the front (after paying in the browser) reloads the screen.

Look: the web's black-and-white glass design. Telegram's header, background and bottom bar are painted `#0a0a0a` (dark) or `#fafaf9` (light), and the scheme follows Telegram's. No 3D under `/tg`. Language: the one chosen in settings (the `qaqpa-lang` cookie), else the Telegram app's language once, else the browser's, else English. Every string exists in EN, RU and KK; KK waits for a native proofread.

## 4. How sign-in works

There are no accounts, sessions or sign-in cookies. When Telegram opens the Mini App it passes launch data (`initData`) signed with the bot's token. The page sends it with every API call and the server checks it every time.

### 4.1 In the page

- Telegram's script (`https://telegram.org/js/telegram-web-app.js`) loads as an async tag in the page's head, and the app waits for it (up to 5 seconds) before it reads anything. The raw launch data is `Telegram.WebApp.initData`. The fragment Telegram opened the page with is also copied to `sessionStorage` (`qaqpa:tg:launch`), so a reload inside the same Mini App still signs in.
- Every call to `/api/tg/*` except `GET /api/tg/bot` carries it in the `X-Telegram-Init-Data` header and nowhere else: never in a URL, a body, `localStorage` or a log. Without launch data the page sends no request.

### 4.2 On the server

Checked in this order (`validateInitData`, then the middleware in `miniapp-routes.ts`):

1. **A key exists** (4.3), else 503 "The Mini App is not configured".
2. **The header is there**, else 401 `missing`.
3. **At most 4,096 characters**, checked before any parsing, else 401 `too_long`.
4. **Well formed:** no repeated key, no line break in a value, keys of `a-z` and `_`, a hash of 64 lowercase hex characters, a whole-number `auth_date`. Else 401 `invalid`.
5. **The hash**, by Telegram's rule ([Validating data received via the Mini App](https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app)): every field except `hash` as `key=value`, sorted by key, joined with line breaks; the secret key is HMAC-SHA-256 of the bot token with the key `WebAppData`; the expected hash is HMAC-SHA-256 of that string with the secret key, compared in constant time. Else 401 `invalid`.
   - The `signature` field (added in Bot API 8.0 for third-party checks) stays in the string, because the bot-token rule covers all received fields. **UNVERIFIED** against a real launch: section 5.3 settles it. If this reading is wrong, every real sign-in fails with 401; nobody gets in wrongly.
6. **Age:** `auth_date` no older than `MINIAPP_MAX_AGE_SEC` (else 401 `expired`) and at most 60 seconds ahead (else `invalid`).
7. **A user** with a positive whole-number id and a first name, else `invalid`.
8. **This account's limits** (4.5). A POST also needs launch data under an hour old, else 401 `stale_for_action`.

Then the server reads the user's id, first name and language, answers, and forgets them. Nothing about the launch data is logged; the only log line is a 500's method and error name.

| Limit | Value | Set by |
| --- | --- | --- |
| Age, every request | 1 day | `MINIAPP_MAX_AGE_SEC`, 60 to 604,800 seconds, 86,400 when empty |
| Age, a POST (a deal step, Delete my data) | 1 hour | `DEFAULT_ACTION_MAX_AGE_SEC` in `miniapp-routes.ts` |
| Clock skew | 60 seconds ahead | `MAX_FUTURE_SEC` in `tg-webapp.ts` |

Telegram signs fresh launch data each time the Mini App opens, so an old session is fixed by closing and reopening it.

### 4.3 Which key

`miniAppKey` in `miniapp.ts`, worked out on every request:

- `TELEGRAM_BOT_TOKEN` set: that token. Data signed with the demo key never passes.
- No token, demo mode, and in-memory wallets only: the demo key `0:qaqpa-demo-miniapp`. It is public on purpose, so anyone can sign as anyone; it exists only where no real money is.
- Otherwise the Mini App is off: 503 on every route except `GET /api/tg/bot`, which answers `enabled: false`.

### 4.4 What the server returns, and to whom

| Route | Who | Answer |
| --- | --- | --- |
| `GET /api/tg/bot` | Anyone, no sign-in | The bot's username and `t.me` link, and whether the Mini App is on |
| `GET /api/tg/me` | The signed-in account | Its own id and first name as Telegram sent them, its language (EN, RU, KK or none); whether it is the creator; counts of its passes and deals; links to the bot, Esep, How it works and Who sees what |
| `GET /api/tg/passes` | The account | Its passes, newest 50: number, status, plan, expiry. No page links |
| `GET /api/tg/passes/:number` | The pass's owner | Plan, payments (no txids, memos or addresses), whether Delete my data is allowed, and two links that carry the pass token, a bearer key: the pass page, and while the pass gives access, the bot link that sends an invite |
| `POST /api/tg/passes/:number/forget` | The pass's owner | 204; 409 while it gives access or a payment is confirming |
| `GET /api/tg/deals` | A side | Its deals, newest 50: role, status, what, price, deliver-by, "needs you". No page links |
| `GET /api/tg/deals/:id` | A side | The deal as that side's page shows it, without the payment address, URI or memo; its own address; the payout or refund txid; its next steps; its own deal page link and bot link |
| `POST /api/tg/deals/:id/delivered`, `/received`, `/problem`, `/decline` | The side whose step it is | The deal after the step; 409 when the step is not this side's now |
| `GET /api/tg/creator` | Only `CREATOR_TG_ID` (in demo-key mode, the demo channel's owner) | The month: income, members, renewals, Kepil fees, the last 10 payments (date, plan, pass number, amounts, confirmations), plans with member counts, the dashboard link. Everyone else gets 403 |
| `POST /api/tg/demo/seed` | Demo-key mode only (else 404) | Gives the calling persona a paid pass, and the buyer persona a paid service deal |

Another account's pass number or deal id gets the same 404 as one that does not exist, so ids cannot be probed. Deal steps and Delete my data also pass the account to core (`checkActor` in `deals.ts`, `forgetPass` in `passes.ts`), which checks it again. The bot's own claim to the creator role (the first channel owner to finish setup while `CREATOR_TG_ID` is empty) does not open the creator screen.

### 4.5 Rate limits

In memory, reset on restart.

- 120 requests and 20 POSTs a minute per Telegram account.
- After 30 failed sign-ins in a minute from one client address, further failures from it get 429 instead of 401 until the minute ends. Valid launch data is never refused for its address, and a missing header or an old session does not count.
- Request bodies up to 4 KB. The API's own limits apply too: 30 POSTs a minute per client address and 16 KB bodies.

## 5. Run it locally

### 5.1 Sample data, no server

Any build of the web app, including the dev server on http://127.0.0.1:3100:

- `/tg?mock=subscriber`: Aru (100002), three passes (active, partly paid, not paid) and three deals as the buyer.
- `/tg?mock=creator`: Dana (100001), the creator screen and two deals as the seller.
- `/tg?mock=empty`: Timur (100003), nothing linked yet.
- Add `&screen=` to open a screen or state: `intro`, `home`, `creator`, `settings`, `loading`, `error`, `expired`, `outside`, `bad-sign-in`, `not-found`, `pass-<n>`, `deal-<id>`, `problem-<id>`, `delivered-<id>`, `decline-<id>`, `received-<id>`. Add `&theme=light` or `&theme=dark`.
- `/styleguide/tg` shows every screen in light and dark, side by side, at phone size.

Mock mode never calls the server. A fake Telegram draws the header and bottom bar in the page, so the main, back and settings buttons work; "Pay on the web" pays the sample pass in place, so the click-through reaches "You're in".

### 5.2 The real API with demo-signed launch data

1. Start the API in demo mode and the web app against it: `pnpm demo:all`. It uses ports 3100 and 3101; if they are taken (the live copy on the Mac uses them), run `WEB_PORT=3200 API_PORT=3201 pnpm demo:all`.
2. Sign launch data for a persona, from the repo root and without `--env-file`, so it uses the demo key:

   ```sh
   node --import tsx scripts/tg-initdata.ts sign --user 100002 --lang ru
   # with other ports: PUBLIC_BASE_URL=http://127.0.0.1:3200 node --import tsx scripts/tg-initdata.ts sign --user 100002
   ```

   It prints the raw launch data and a `/tg#tgWebAppData=…` URL that carries it the way Telegram does. Personas: `100001` creator and seller, `100002` subscriber and buyer, `100003` nobody. `--start p_<n>` or `--start d_<id>` adds a start parameter; `--age <seconds>` makes it older.
3. Give the persona something to see, then open the URL in a browser:

   ```sh
   RAW="$(node --import tsx scripts/tg-initdata.ts sign --user 100002 | head -1)"
   curl -s -X POST http://127.0.0.1:3101/api/tg/demo/seed -H "X-Telegram-Init-Data: $RAW"
   ```

   `pnpm demo:deal` (in a second terminal) also gives 100001 and 100002 a deal each.

In a plain browser (no Telegram client around the page) the Mini App opens at home with no intro and draws Telegram's controls in the page: Back at the top of a screen, the settings gear on home, the main button pinned to the bottom of the screen (and in a sheet's footer), and "Report a problem" as a page button. Links open in a new tab; there is no "Close Qaqpa". Mock mode (5.1) draws Telegram's own header and bottom bar instead; there too a sheet's action sits in the sheet's footer, and the main button hides while the sheet is open. With the demo key the bot is the demo API's fake, @qaqpa_demo_bot, which is not on Telegram, so the buttons that hand over to the bot ("Get an invite link", "Open in the bot", "Open the bot") show a short note saying where Telegram would go instead of opening it. Share opens Telegram's share page as usual.

`node --env-file=.env --import tsx scripts/tg-initdata.ts sign --user <your Telegram id>` signs with the real bot token instead. That string works as your account on that instance for a day, like the token itself: keep it local and never paste it anywhere.

### 5.3 Check real launch data (the `signature` question)

Once the Mini App opens in Telegram (section 6):

1. Turn on Telegram's [debug mode for Mini Apps](https://core.telegram.org/bots/webapps#debug-mode-for-mini-apps). iOS: tap Settings 10 times, turn on Allow Web View Inspection, then use Safari's Develop menu on a Mac. Android: Enable WebView Debug in Telegram's debug settings, then `chrome://inspect`. In Telegram Web, the browser's own developer tools work on the Mini App's frame (**UNVERIFIED**).
2. Open the Mini App from the bot, run `copy(Telegram.WebApp.initData)` in its console (or select and copy the value), then on the Mac:

   ```sh
   pbpaste | node --env-file=.env --import tsx scripts/tg-initdata.ts check
   ```

3. It prints one line and never the token. `valid`: the code is right. `valid only without signature`: leave `signature` out of `dataCheckString` (`tg-webapp.ts`) and change its test. `invalid: <reason>`: wrong token or a copy error. The age is not checked here.

The copied launch data is a credential for that account until it is a day old: clear the clipboard afterwards.

### 5.4 Tests

```sh
npx vitest run --maxWorkers=2 packages/core/test/tg-webapp.test.ts packages/core/test/miniapp.test.ts apps/server/test/miniapp-routes.test.ts apps/server/test/miniapp-routes.actor.test.ts
npx vitest run --maxWorkers=2 apps/web/lib/tg
```

The server tests cover Telegram's algorithm on fixed vectors, every refusal in 4.2, another account's pass or deal, the wrong step, the creator screen, the limits, the demo seed, and that no log line holds the launch data, its hash, the user's id or name. On 20 Dec all 68 server tests passed.

## 6. Register it with BotFather (owner)

**Before:** the instance that runs the bot must be reachable at a public HTTPS `PUBLIC_BASE_URL`. The Bot API takes only an HTTPS URL for a Mini App (`WebAppInfo`); plain HTTP works only in Telegram's separate test environment, which needs its own account and bot. In our plan that is the home server behind Tailscale Funnel ([production.md](production.md), section 2, gate 7 "Go public"). Register it after the cutover (gates 5 to 8), when the server is the only copy and holds the new bot token: the Mini App checks launch data with the token of the instance it points to.

1. **Menu button** (required). In @BotFather send `/setmenubutton`, choose @atd_zcash_bot, and when asked give the URL `https://<public host>/tg` and the button text `Qaqpa`. The same setting is under `/mybots` → @atd_zcash_bot → Bot Settings → Menu Button. The order of BotFather's questions is **UNVERIFIED**. With port 8443 the URL is `https://<public host>:8443/tg`; whether Telegram accepts a port is **UNVERIFIED**.
2. **Main Mini App** (recommended). `/mybots` → @atd_zcash_bot → Bot Settings → Configure Mini App → Enable Mini App, with the same URL. The bot's profile then gets a Launch app button, and links like `https://t.me/atd_zcash_bot?startapp=p_1042` (a pass), `?startapp=d_7` (a deal) or `?startapp=creator` open that screen. Nothing sends these links yet. The loading screen's icon and colours are set in the same menu.
3. **`/newapp`** (optional). It makes a separately named Mini App with its own link, `https://t.me/atd_zcash_bot/<short name>`, and asks for a title, a description, a picture and the URL. The Main Mini App already gives direct links. **UNVERIFIED:** `/newapp` is in BotFather but not on the pages we read.
4. **The creator screen.** Set `CREATOR_TG_ID` in the server's env file to the Telegram id of the account that set up the channel (the same variable also limits who may set up paid channels), then restart the server. Your id is `Telegram.WebApp.initDataUnsafe.user.id` in the debug console (5.3).
5. **Check** on a phone: open the bot, tap Qaqpa next to the message field, and see "Hi, {your name}". Then run 5.3 and the list in section 10.

The bot's code never touches the menu button (`apps/server/src/bot/profile.ts` sets only the commands and descriptions on each start), so the BotFather settings stay as set.

When the public address changes (our own domain later, [production.md](production.md) section 8), rebuild the web image with the new `PUBLIC_BASE_URL` and change the URL in steps 1 and 2. The menu button belongs to the bot, not the token, so a token revoke keeps it. Launch data signed with the old token stops passing, though: a Mini App left open shows "Can't check your Telegram sign-in" until it is reopened (our inference from the signing rule).

## 7. Headers: CSP and framing

| Paths | Content-Security-Policy | X-Frame-Options |
| --- | --- | --- |
| `/tg`, `/tg/…` | The site's policy, with `https://telegram.org` added to `script-src` (Telegram's script) and `frame-ancestors 'self' https://web.telegram.org` | none (it cannot name an origin) |
| Every other path | `frame-ancestors 'none'`, or `'self'` plus the origins in `FRAME_ANCESTORS` | `DENY` while `FRAME_ANCESTORS` is empty |

- The `/tg` rule is fixed in `next.config.ts`. Telegram's phone and desktop apps open a Mini App in a webview (Telegram's debug steps inspect it as one), which needs no frame rule. Telegram Web shows it in a frame on `https://web.telegram.org`, which this rule allows; Telegram's pages do not say so, and it is **UNVERIFIED** on Telegram Web itself.
- **`FRAME_ANCESTORS`** (space-separated `https://` origins; anything else is dropped) applies only to the other pages. The Mini App does not need it: pages it opens with `openLink` go to the browser, not into a frame. Leave it empty. The comment in `next.config.ts` that ties it to the Mini App was written before the `/tg` rule.
- Next fixes these headers at `next build` (they go into the routes manifest, as the `/api` rewrite does), so changing `FRAME_ANCESTORS` needs a rebuild. The Docker build passes none.
- `/styleguide/tg` frames `/tg` from the same origin, which `'self'` allows.
- The edge (Caddy, `infra/homeserver/Caddyfile`) passes these headers on and removes only HSTS on the shared ts.net name. `/tg` is not among the paths it hides from Funnel, and `/api/tg/*` goes straight to the server.

Check after a deploy: `curl -sI https://<public host>/tg | grep -i -e content-security -e x-frame` should show `https://telegram.org`, `frame-ancestors 'self' https://web.telegram.org` and no `X-Frame-Options`.

## 8. Privacy

See also the Mini App section of [privacy.md](privacy.md).

- **Telegram learns** that this account opened @atd_zcash_bot's Mini App, when and from which app, and the start parameter of a link it followed, as for any Mini App. It made the launch data, so it knows what is in it. Its script loads from telegram.org on each launch. The page and its API calls go from the device to our server over HTTPS; Telegram does not carry them.
- **Our server receives** the whole launch data on each request: the account's id, first and last name, username, language, photo link and Premium flag, the time, the hash and the signature, and depending on how the Mini App was opened, the chat type and the start parameter. It reads the id, first name and language, stores none of it, and logs nothing about it. Rate-limit counters, keyed by Telegram id and client address, live in memory.
- **Our edge and Funnel see the visitor's address.** The edge passes it to the API for rate limits; its access log keeps each request's method, status and duration, with no URL, no headers and no client address. Tailscale's Funnel relays see the address too ([production.md](production.md), section 4).
- **Answers go only to their owner** (4.4): no other account's Telegram id, address or page link, no deal invite codes, no memos, no pass-payment txids. The creator's numbers go to `CREATOR_TG_ID` alone and carry no Telegram ids, addresses, memos or txids.
- **On the device:** `sessionStorage` holds the launch fragment while the Mini App is open; `localStorage` holds only whether the intro was seen; the `qaqpa-lang` cookie holds the language. No analytics and no scripts besides our own and Telegram's.

## 9. Limits

- **No payment** (section 2). The policy risk of linking out stays open.
- **Fresh launch data is a bearer credential.** Whoever copies it from a device can read that account's passes and deals for up to `MINIAPP_MAX_AGE_SEC` (1 day) and take deal steps for an hour.
- **The creator screen needs `CREATOR_TG_ID`.** Without it nobody gets the screen.
- **"Open dashboard"** opens `/dashboard` in the browser: a sign-in card that asks for the admin token and always offers "Look around with sample data". On the Funnel deployment the page opens anywhere, but the admin API it signs in to answers only tailnet devices: from the internet, signing in gets a 404 and the card then says the dashboard is private.
- **Lists show the newest 50** passes and 50 deals. Expired and forgotten passes are not listed: they no longer carry a Telegram id.
- **Accepting a deal and paying** happen in the bot and on the web.
- **Shared addresses.** Mini App POSTs also count toward the API's 30 POSTs a minute per client address. Behind the edge with `TRUST_PROXY=1` that is per visitor; with `TRUST_PROXY=0` behind a proxy, everyone shares one budget.
- **Limits reset on restart** (they live in memory).
- **No notifications from the Mini App**: the bot sends them.
- **KK strings** wait for a native proofread (`lib/i18n/tg.ts`).

## 10. Not yet tested inside real Telegram

| What | If it is wrong | How to check |
| --- | --- | --- |
| `signature` kept in the signed string (4.2) | Every real sign-in fails with 401 | 5.3 |
| Our test URL matches Telegram's (`Telegram.WebApp.initData` equals the signed string) | Only the local test path breaks | Open a 5.2 URL and compare in the console |
| Safe areas, and whether Telegram's bottom bar covers the page (iOS, Android) | The last row hides under the button | Scroll to the end of a long deal |
| Vertical swipes turned off (7.7) | A swipe in a list closes the app | Swipe down in a long list |
| Telegram's header, background and bottom bar in our colours, light and dark | Mismatched colours | Look in both schemes |
| `openTelegramLink` keeps the Mini App open (7.0) | Get an invite link or Accept in the bot closes it | Tap both |
| The share link `https://t.me/share/url?url=…&text=…` on iOS, Android and desktop | The creator cannot share a join link | Tap Share |
| Telegram's confirm window before "Received" (6.2) and the closing confirmation | Money released without asking; a written problem lost | Try both |
| Telegram Web: the frame, `sessionStorage`, the `SameSite=Lax` language cookie and the clipboard in a cross-site frame | The app does not load, forgets the language, or Copy does nothing | Open it in web.telegram.org |
| A start parameter from `?startapp=` | The link opens home instead of the pass | After the Main Mini App is set |
| Haptics | No vibration | Feel it |

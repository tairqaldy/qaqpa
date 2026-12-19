# Qaqpa

Paid private Telegram channels, safe deals and a tax helper, paid in shielded ZEC. Built at Zcash Build Weekend 2026 (Kazakhstan), on testnet.

- **Passes:** a subscriber taps "Request to join" on a private channel, pays a ZIP-321 request from any shielded wallet, and the bot lets them in. The creator's watch-only wallet sees the payment; nobody else does.
- **Kepil deals:** two people agree a deal in Telegram (a channel sale or a service). The buyer pays into escrow, the bot checks the channel really changed owner, then the seller is paid. Testnet only.
- **Esep:** an AI accountant (through Overpay) that explains the month's income in tenge at the National Bank rate, with every number computed in code.

> Work in progress. The submission README (official template, what existed before the weekend, AI usage) comes before the deadline. The spec is in [docs/spec](docs/spec/README.md).

## Run the demo (no wallet, no bot, no AI key)

```bash
corepack enable
pnpm install
cp .env.example .env
pnpm demo            # API on http://127.0.0.1:3101 with an in-memory wallet, bot and AI
```

Then, in another terminal:

```bash
curl -s localhost:3101/api/plans
curl -s -X POST localhost:3101/api/passes -H 'content-type: application/json' -d '{"planSlug":"insider"}'
curl -s -X POST localhost:3101/api/demo/simulate -H 'content-type: application/json' -d '{"token":"<token>"}'
curl -s localhost:3101/api/passes/<token>      # seen, then active within about 15 s
curl -s -X POST localhost:3101/api/demo/deals  # a deal with both sides' links
```

The web app (`apps/web`) runs on port 3100 and proxies `/api/*` to the server.

## Layout

| Path | What |
| --- | --- |
| `packages/core` | Money rules, passes, deals, receipts, rates, zecd client, Overpay, Esep, the SQLite schema, in-memory fakes and the tests |
| `apps/server` | One process: HTTP API (Hono), Telegram bot (grammY), jobs |
| `apps/web` | Next.js front end |
| `infra` | Dockerfile and compose (server; zecd wallets under the `chain` profile) |
| `docs/spec` | The specification we build against |
| `docs/privacy.md` | Who sees what: passes, deals, the AI, and the known limits |
| `docs/api-examples` | Real API responses from the demo (`pnpm --filter @qaqpa/server examples`), for the web mocks |

## Checks

```bash
pnpm test
pnpm typecheck
```

## Configuration

Copy `.env.example` to `.env`. An empty service setting means "use the in-memory fake", so the same build runs the demo and the real testnet setup. Never put a seed phrase, spending key or bot token in the repo.

# Qaqpa

Private paid access to Telegram channels, safe deals (Kepil) and an AI accountant (Esep), paid in shielded ZEC. Built for Zcash Build Weekend 2026 (testnet).

Work in progress: the full README in the official template comes before submission. The spec is in [docs/spec](docs/spec/README.md).

## Run the demo (no wallet, no bot needed)

```bash
corepack enable && pnpm install
cp .env.example .env
pnpm demo        # API on http://127.0.0.1:3101, DEMO_MODE=1
pnpm test
```

## Layout

- `packages/core`: money rules, passes, deals, receipts, rates, Esep (TypeScript, SQLite via node:sqlite).
- `apps/server`: one process with the HTTP API, the Telegram bot and the jobs.
- `apps/web`: the Next.js site (checkout, pass page, deal page, dashboard). It proxies `/api/*` to the server.

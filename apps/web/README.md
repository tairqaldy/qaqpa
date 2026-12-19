# apps/web

The Qaqpa web app: checkout and pass pages, the Kepil deal page, the creator dashboard and Esep.
Next.js 16 (App Router, Cache Components), Tailwind 4, shadcn/ui (Radix), `motion`, `qrcode`.

## Run

```bash
pnpm install
pnpm --filter web dev        # http://localhost:3000, on mock data
pnpm --filter web test       # vitest
pnpm --filter web typecheck
pnpm --filter web build
```

`next dev` uses mock data unless `NEXT_PUBLIC_USE_MOCKS=0` is set. Production builds use the real `/api`
unless `NEXT_PUBLIC_USE_MOCKS=1` is set. Every page shows a banner when it runs on sample data.

## Where things are

| Path | What |
| --- | --- |
| `app/(public)/` | Landing, `/p/[token]`, `/d/[token]`, `/styleguide` |
| `app/dashboard/` | Creator and operator pages (Bearer `ADMIN_TOKEN`, F-DASH-1) |
| `components/primitives/` | GlassCard, MoneyText, Stepper, banners, QR, copy field, countdown, logo |
| `components/shell/` | Public (mobile-first) and dashboard (desktop) layouts |
| `components/ui/` | shadcn components |
| `lib/dto.ts` | Copy of the API contract types (spec/api-contract.md §2). Change only through a `contract` issue |
| `lib/api.ts` | The only module that calls the backend; answers from `lib/mock-server.ts` in mock mode |
| `mocks/*.json` | Fixtures from spec/api-contract.md §3 |

## Demo links (mock mode)

Open `/styleguide` for the full list. `/p/demo` and `/d/demo-buyer` run the whole flow with the
"Simulate" buttons; the other `demo-*` tokens show one fixed state each.

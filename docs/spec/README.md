# Spec (ТЗ) for Qaqpa: passes, deals and Esep

> Planning document written on 19 Dec 2026 before the build; where it differs from the code, the code and README win.

**Qaqpa** (қақпа, "gate") is one product for Telegram commerce paid in shielded ZEC, with three parts:

- **Passes:** paid access to private channels; no card, no account, no KYC.
- **Kepil** (кепіл, "guarantee"): safe private deals between two people, such as a channel sale or a service. The bot checks the channel transfer itself.
- **Esep** (есеп, "account"): an AI accountant that turns shielded income and deal fees into a tenge ledger, a report and a tax draft. The AI runs on Overpay and is paid in ZEC.

Entries: **Category I (Payments, Finance & Commerce)** + **Overpay challenge**. Why this idea won the stress test: our proposal (private).

**What was built.** One server process (`apps/server`: HTTP API on Hono, the grammY bot and the jobs) on Node's built-in `node:sqlite` with hand-written SQL (`packages/core/src/schema.sql`); no separate worker, no ORM. The web app (`apps/web`, Next.js 16) has the pass page, the deal page, the creator dashboard with Esep and the public pages ([README](../../README.md), section 5). For the system as built, read [how-it-works.md](../how-it-works.md), [zcash.md](../zcash.md), [privacy.md](../privacy.md), [security.md](../security.md) and [deploy.md](../deploy.md).

| File | Read it when | Owner |
| --- | --- | --- |
| [tz.md](tz.md) | You need to know *what* to build and how we check it: requirements with IDs, user stories, acceptance criteria, non-functional rules, definition of done | Tair |
| [deals.md](deals.md) | You're working on deals (escrow): requirements F-DEAL-*, stories S6–S8, the state machine, the escrow wallet, payouts, security, law | Tair (wallet, payouts), Amina (deal page); the bot is unowned |
| [api-contract.md](api-contract.md) | You're building a screen, the bot or an API route: the shared TypeScript types and example JSON to mock against | Tair |
| [workflow.md](workflow.md) | Before your first task: issues, labels, branches, PRs, file ownership, rules and a starter prompt for AI agents | everyone |
| [architecture.md](architecture.md) | You're writing code: components, flows (Mermaid), SQLite schema, money rules, who sees what, API, jobs, env, deploy, tests | Tair |
| [ai-and-tax.md](ai-and-tax.md) | You're working on Esep: Kazakh tax regimes as data, the exact AI payload, the prompt, the output schema and checks, cost math | Unowned |
| [design.md](design.md) | You're building any screen: direction, anti-slop rules, tokens, fonts, signature elements, screen-by-screen components | Amina |
| [plan.md](plan.md) | You want to know who does what by when: roles, timeline, task board, demo video script, submission | everyone |
| Our design reference list (private; the links we chose are in [design.md](design.md)) | You need a component or reference link | Amina |

**For AI coding tools:** read the team's `AGENTS.md` (private), then this folder.

This folder is a copy of `spec/` from our planning repo, which is private. Files marked "(private)" are in that repo and are not published here.

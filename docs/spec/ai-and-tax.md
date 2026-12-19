# Esep: AI accountant and Kazakh tax rules

Owner: Dameli (prompts, tax rules, texts), with Tair (Overpay integration). Requirements: F-ESEP-1…8 in [tz.md](tz.md). The sources for the tax facts are in [research/kazakhstan-context.md §4.3](../research/kazakhstan-context.md). **UNVERIFIED** marks what we couldn't confirm.

## 1. What Esep does and doesn't do

**Does:**
- turns the creator's confirmed shielded income for a period into a tenge ledger, valued at official rates per payment day;
- computes the tax for the regime the creator picks, **in code**;
- explains it in plain Russian, Kazakh or English through the AI;
- flags anything unusual;
- exports CSV and a print view for the accountant.

**Doesn't:**
- give legal or tax advice. Every output says "draft for your accountant";
- see addresses, transaction ids, Telegram IDs or memos, unless the creator opts in for memos;
- compute numbers in the model. The model copies them, and the code checks it did.

## 2. Tax rules as data (`packages/core/src/tax-kz.ts`)

| Regime id | Who | Rate | Limit | Form or filing | Source |
| --- | --- | --- | --- | --- | --- |
| `self_employed` | Individual on the 2026 self-employed regime: no ИП registration, and the activity must be on the approved list | 4% of income (taxes and contributions together) | 300 MRP a month = **1,297,500 ₸** (MRP 2026 = 4,325 ₸) | Through the regime's app or bank (**UNVERIFIED** for crypto income) | [Kaspi Guide, updated 1 Jan 2026](https://guide.kaspi.kz/partner/ru/tax/code/q4563) |
| `ip_910` | Sole proprietor (ИП) on the simplified declaration | 4% by default; the local council (маслихат) may set 2–6%, so it's editable | 600,000 MRP a year ≈ 2.595 bn ₸ | ФНО 910.00, twice a year (half-years) | [finance.kz 2026 guide](https://finance.kz/articles/uproshchyonnaya-deklaratsiya-kazakhstan-2026) (undated) |
| `ledger_only` | Anyone who just wants the ledger | — | — | — | — |

**Fixed notes, shown with every report:**
- There is no official guidance on how an ИП records income received in crypto. A tax expert calls it a "правовой вакуум" (legal vacuum) ([DigitalBusiness, 15 Apr 2026](https://digitalbusiness.kz/2026-04-15/oplata-tovarov-i-uslug-v-kripte-priznana-nezakonnoy-v-kazahstane/)).
- Unbacked crypto "не признаются средством платежа" (is not recognized as a means of payment) (Law on Digital Assets, Art. 12-1(2)).
- **Selling** ZEC later is property income on form 270.00 (10%; whether the 15% band applies above 8,500 MRP is **UNVERIFIED** for crypto). Esep doesn't compute this; it only mentions it.

**Calculation, which unit tests pin down:**

```ts
// all amounts in tiyn (1 ₸ = 100 tiyn); receipts = final (≥ 3 conf) receipts in the period
const base = sum(receipts.map(r => r.value_tiyn)) + (includeOther ? sum(other.map(r => r.value_tiyn)) : 0);
const rate = regime === 'self_employed' ? 0.04 : regime === 'ip_910' ? settings.ip910Rate /* 0.04 */ : 0;
const tax = Math.round(base * rate);            // tiyn, rounded half-up to the tiyn; display rounds to whole ₸
flags: per calendar month in the period, if self_employed and monthBase > 300 * MRP * 100 → 'self_employed_limit_exceeded'
       if ip_910 and yearToDate > 600_000 * MRP * 100 → 'ip910_limit_exceeded'
       if any receipt has rate.stale → 'stale_rate'
       if network === 'testnet' → 'testnet_valuation'
```

## 3. What the AI sees (payload)

The payload is built by `buildEsepPayload(period, regime, lang)`. The dashboard shows it verbatim before sending (F-ESEP-1). Rows are capped at 200, and if there are more, only the aggregates go. Example with demo data:

```json
{
  "lang": "ru",
  "period": { "from": "2026-12-01", "to": "2026-12-31", "timezone": "Asia/Almaty" },
  "network": "testnet",
  "valuation": "ZEC/USD (CoinGecko, daily) × USD/KZT (National Bank of Kazakhstan, official) on each payment's day",
  "regime": { "id": "self_employed", "rate": 0.04, "monthly_limit_kzt": 1297500, "filing": "self-employed regime" },
  "computed": {
    "income_kzt": 74000, "income_zec": "0.23421", "tax_kzt": 2960,
    "payments": 37, "new_passes": 12, "renewals": 25, "active_members_end": 31,
    "other_income_kzt": 0,
    "flags": ["testnet_valuation"]
  },
  "by_plan": [{ "plan": "Design club, monthly", "price_kzt": 2000, "payments": 37, "income_kzt": 74000 }],
  "by_week": [{ "week": "2026-W49", "income_kzt": 16000 }, { "week": "2026-W50", "income_kzt": 22000 }],
  "payments": [{ "date": "2026-12-03", "plan": "Design club, monthly", "zec": "0.00633", "kzt": 2000, "renewal": false }]
}
```

Never in the payload: addresses, txids, address indexes, pass tokens, Telegram IDs or usernames, memos (unless the creator opts in), the server URL, or the creator's name.

## 4. Prompt

System message (English; the model answers in `lang`):

```
You are Esep, a careful bookkeeping assistant for a creator in Kazakhstan who is paid in shielded Zcash (ZEC).
You receive JSON. Income is already converted to tenge and tax is already computed by code.
Rules:
1. Never compute, round or change a number. Copy numbers exactly from "computed", "by_plan" and "by_week".
2. Write in the language given by "lang": ru = Russian, kk = Kazakh, en = English. Plain words, short sentences, no jargon.
3. Say what was earned, from which plan, how many new subscribers versus renewals, and what the chosen regime means in practice.
4. Explain every flag in "computed.flags". You may add observations about the rows (for example one payment far above the plan price, or renewals falling week to week), phrased as questions for the creator, not conclusions.
5. Do not give legal certainty. Do not tell the user to hide income. If "network" is "testnet", say the tenge values are illustrative.
6. Reply with JSON only, matching this schema: {headline, summary, highlights[], tax:{base_kzt, tax_kzt, regime_label, explanation}, flags[{level, text}], next_steps[], disclaimer}.
```

User message: the payload JSON, nothing else. Settings: `max_tokens` 900, `authorizationCents` = `OVERPAY_MAX_CENTS_PER_CALL` (5).

## 5. Output schema and checks (`packages/core/src/esep.ts`)

```ts
const EsepReport = z.object({
  headline: z.string().max(140),
  summary: z.string().max(900),
  highlights: z.array(z.string().max(200)).max(5),
  tax: z.object({ base_kzt: z.number(), tax_kzt: z.number(), regime_label: z.string(), explanation: z.string().max(600) }),
  flags: z.array(z.object({ level: z.enum(['info', 'warn']), text: z.string().max(300) })).max(6),
  next_steps: z.array(z.string().max(200)).max(4),
  disclaimer: z.string().max(300),
});
```

1. Parse the JSON, falling back to the first `{…}` block. Validate with zod.
2. **Number check:** `tax.base_kzt === computed.income_kzt` and `tax.tax_kzt === computed.tax_kzt`. Also, every number in `highlights` and `summary` that looks like ₸ must appear somewhere in the payload.
3. On failure, retry once with: "Your numbers did not match `computed`. Copy them exactly." If it fails again, render the deterministic template (the code's numbers plus fixed text) and label it "AI explanation unavailable".
4. Store `ai_runs` with `cost_cents = charged_cents`, the payload's SHA-256 and the output.

## 6. Cost and "pays for itself"

| Item | Number |
| --- | --- |
| gpt-5-mini via Overpay | $0.25 / $2.00 per million input/output tokens, plus 20% markup ([overpay.md §3](../research/overpay.md)) |
| One Esep report (≈ 2,000 tokens in, 700 out) | ≈ $0.0023 |
| One "Ask the channel" answer (P1, ≈ 6,000 in, 500 out) | ≈ $0.003 |
| One 2,000 ₸ pass at today's price | 0.00633 ZEC ≈ $4.30 |
| AI cost per member per month, with a weekly report plus 100 questions | ≈ $0.31, about **7% of revenue** |
| AI cost per member per month, with reports only | < 0.1% of revenue |
| The $50 claimed credits | ≈ 20,000 reports |

The dashboard tile "AI spend vs revenue" shows the real `charged_cents` sum against revenue in USD and ₸, so the Overpay judges see the business cover its own costs. P1: a "Top up AI" QR for the Overpay allowance address, so revenue in ZEC flows straight back into credits.

## 7. P1: "Ask the channel" (subscriber-facing AI)

- The bot stores the **text** of channel posts (`channel_post` updates) in a `posts` table: date and text only.
- In the channel's linked discussion group, a member writes `@qaqpa_bot <question>`. The bot checks that the member has an active pass, then sends the last 30 posts (≤ 6,000 tokens) plus the question.
- System prompt: "Answer only from these posts; cite post dates; if the posts don't cover it, say so."
- Per-member rate limit: 20 questions a day. Each call goes into `ai_runs`.
- This makes the AI part of what subscribers pay for, which is the strongest framing for the Overpay challenge.

## 8. Texts to write (Dameli)

- Report disclaimer in RU, EN and KZ. Kazakh is to be written or checked by a native speaker, not machine-translated.
- Bot messages: the join-request DM, welcome, reminders (3 days, 1 day), the grace notice and the removal notice. RU and EN for P0, KZ for P1.
- The accountant guide (F-ESEP-6): how to export a UIVK in Zingo, what it shows (all incoming payments of that account, forever, with no revocation) and what it doesn't (spending, payer identity).
- The checkout FAQ: how to get ZEC in Kazakhstan (buy USDT on a licensed exchange → swap to ZEC in Zodl; [kazakhstan-context.md §2.3](../research/kazakhstan-context.md)); why there's no account; what the creator sees.
- Deal texts (Kepil): the terms card, the acceptance message, "why we need your refund address", the ownership-transfer steps, the release and refund notices, and the custody warning ("testnet demo; Kepil holds the money until the deal ends").

## 9. AI in deals (Kepil, [deals.md](deals.md))

**Terms card (P0).** The user writes the deal in plain words, and the AI returns structured terms. The code then checks them, and both sides confirm them before anything is binding.

- Model: `openai/gpt-5-mini` through Overpay, like Esep.
- Input: the free text, the initiator's role (buyer or seller), today's date in Asia/Almaty, the network (testnet), and the allowed kinds (`tg_channel`, `service`; `tg_username` when P1 is on).
- Output (zod):

```json
{
  "kind": "tg_channel",
  "asset_ref": "@demo_channel",
  "what": "Channel @demo_channel with its username, ownership transferred to the buyer",
  "price_zec": "0.05",
  "deliver_by": "2026-12-20T20:00:00+05:00",
  "acceptance": "bot_owner_check",
  "missing": [],
  "lang": "ru"
}
```

- System prompt (short): "Extract deal terms. Never invent a price, date or username. If one is missing, put the field name in `missing` and write a one-line question. Kinds allowed: …. Reply with JSON only."
- **Checks in code:**
  - `price_zec` must equal a number the user typed (after normalising `,` and `.`). Otherwise reject it and ask.
  - `deliver_by` must be in the future and at most 14 days away.
  - `asset_ref` must match `^@[A-Za-z0-9_]{5,32}$` for the Telegram kinds.
  - The price must be within the caps (F-DEAL-13).
  - If `missing` isn't empty, the bot asks the question and doesn't show Accept.
- Cost: about 600 tokens in and 150 out, so ≈ $0.0005 with the markup; two calls a deal at most.

**Dispute summary (P1).** Input: the terms, the timeline (state changes with times, the bot's ownership checks, "delivered" notes) and each side's text, up to 1,000 characters. Output: `{ "facts": [...], "buyer_says": "...", "seller_says": "...", "unclear": [...] }`. There is **no verdict field**: the operator decides. The prompt says to quote, not judge. Cost ≈ $0.002.

**Economics (for the Overpay story).**

| Item | Number |
| --- | --- |
| Fee on a 0.32 ZEC (≈ 100 000 ₸) channel sale at 1% | 0.0032 ZEC ≈ $2.17 |
| AI per deal (terms + one retry + a rare dispute summary) | ≈ $0.001–0.004 |
| AI cost as a share of the fee | < 0.2% |

The dashboard tile "AI spend vs revenue" counts deal fees as revenue next to pass income, so both sides of the business show they cover their AI.

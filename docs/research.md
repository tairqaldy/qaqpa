# Research summary

Collected on 19 Dec 2026 while planning the build. Sources are public; links are given where we rely on a claim. This is background, not legal or tax advice. A Kazakh lawyer should check it before any real launch.

## 1. The problem in Kazakhstan

- Creators sell access to private Telegram channels, and sell channels and services to each other. Telegram had about 12.5 million monthly users in Kazakhstan in October 2024 ([Astana Times](https://astanatimes.com/2024/10/telegram-to-open-office-in-kazakhstan/)).
- Card payments abroad are common and fragile. Kazakh cards made 2.31 trillion tenge of internet and mobile payments abroad in January to September 2026 ([Zakon.kz, citing National Bank data](https://www.zakon.kz/finansy/6538024-kazakhstantsy-sovershili-rekordnoe-chislo-platezhey-za-granitsey-oborot-prevysil-4-trln-tenge.html)), yet a bank can refuse them: online payments switched off, recurring charges blocked, a Visa country block ([Kaspi Guide](https://guide.kaspi.kz/client/ru/gold/shopping/Internet/q95)).
- Deals between strangers rely on a human "guarantor" in a chat or on a custodial bot ([Habr](https://habr.com/ru/articles/1001526/)).
- Telegram's rules push digital goods in bots to Stars and say bots cannot take crypto for them ([Bot Payments](https://core.telegram.org/bots/payments-stars)). That is a risk for Qaqpa's in-chat payment message; the web pass page is the safe path ([README, section 7](../README.md#7-project-limitations)).

## 2. Competitors and how Qaqpa differs

| Tool | What it does | Where Qaqpa differs |
| --- | --- | --- |
| Tribute | Paid channels on cards; 10% fee ([fees](https://wiki.tribute.tg/for-content-creators/fees-limits-currencies)); creator verification ([setup](https://wiki.tribute.tg/for-content-creators/how-to-connect-the-bot)) | No creator verification step, no card, no cut on passes, tenge prices |
| Telegram Stars subscriptions | Fixed 30-day period ([API](https://core.telegram.org/api/subscriptions)); rewards held 21 days and paid through Fragment ([terms](https://telegram.org/tos/content-creator-rewards?setln=en)) | Payment goes straight to the creator's wallet; any period, including a single payment |
| Crypto Bot and other TON or USDT tools | Custodial or public-chain subscriptions ([guide](https://dev.to/ton-adoption/crypto-bot-2026-a-guide-to-telegram-payments-3he5)) | Shielded: the chain does not show who paid or how much, when paid from a shielded wallet |
| [CipherPay](https://www.cipherpay.app/en/docs/subscriptions) | Shielded ZEC checkout, an address per invoice, subscriptions | No tenge, no Telegram |
| [Sotto](https://github.com/ABCharlieEth/sotto) | Shielded payment links | No subscriptions |

Qaqpa uses the same address-per-payment idea where these creators already sell, and adds escrow (Kepil) and a tenge tax view (Esep). None of the paid-channel tools we reviewed had a tax view; that is the absence of evidence we found, not proof.

## 3. Legal and tax notes (with caveats)

- **Payments.** Law No. 193-VII "On digital assets", Art. 12-1(2): unbacked digital assets are not recognised as a means of payment ([text with 2026 amendments](https://zakon.uchet.kz/rus/docs/Z2300000193)). Owning and trading crypto through licensed providers is allowed. A direct payment in ZEC for access would be outside the law, which is why Qaqpa runs on testnet.
- **Possible routes.** Settlement in tenge through a licensed provider, or a project in the National Bank's [regulatory sandbox](https://nationalbank.kz/ru/page/Regulatory-Sandbox). No licensed venue we checked lists ZEC, and the AIFC rules ban regulated activity involving privacy tokens ([Rule 2.15.1](https://aifc.kz/wp-content/uploads/2024/06/daa_v5_01.01.2026.pdf)).
- **Custody.** Kepil holds other people's money. We did not check the custody rules; a real service would need a licence or a non-custodial design.
- **Tax.** Esep's draft follows the regimes the code lists (for example a sole proprietor on the simplified declaration at 4%). There is no official guidance on how a sole proprietor records income received in crypto, and we could not confirm every 2026 Tax Code rate for crypto income. Esep is a draft for an accountant, not a filing.

## 4. Why Zcash

- Shielded transactions hide the receiver and memo, and the sender and amount when paid from a shielded balance. Creators and subscribers get privacy that card and public-chain payments do not give.
- A viewing key gives the creator an honest way to show income to an accountant or tax office without a spending key on the server: the server is watch-only for passes.
- Per-pass unified addresses (ZIP-316) with an Orchard receiver let the server match a payment to a pass by address, and ZIP-321 links carry the amount and memo into wallets. Details: [zcash.md](zcash.md).
- Privacy is not anonymity from the tax authority. The product's pitch is "private access, provable income".

Further detail is in [how-it-works.md](how-it-works.md), [privacy.md](privacy.md) and [verify.md](verify.md).

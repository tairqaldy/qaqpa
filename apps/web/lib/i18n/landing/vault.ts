// The "landing/vault" namespace: the Kepil vault scene and its numbers row (.loop/web/landing-spec.md §7.3).
// EN, RU and KK are complete. KK needs a native proofread (Amina).
//
// The figures are the section's sample deal (Kepil no. 7, under the section's SampleTag): price 0.5, Kepil's fee
// 1% (ESCROW_FEE_BPS 100 in packages/core/src/config.ts, at least 10 000 zat), so the seller gets 0.495. The
// amounts are not here: VaultPanel shows them through <Money>, which adds the network's unit (TAZ on testnet).
// `scene.*` is the accessible name of the vault scene, one per VaultState; the coin is the deal's money, which
// Kepil holds in its own (custodial) wallet while the coin is in the vault.

import { defineDict } from "../core";

export const vault = defineDict({
  en: {
    price: "Price",
    /** No-break space before 1%: a narrow column wraps before "Kepil", never before the rate. */
    fee: "Kepil fee,\u00A01%",
    sellerGets: "Seller gets",
    /** Accessible name of the scene, per state. */
    scene: {
      buyer: "The coin is with the buyer.",
      held: "The coin is held in the vault.",
      released: "The coin is with the seller.",
      refunded: "The coin is back with the buyer.",
    },
    /** Accessible name of the numbers row: the figures are the sample deal's (§1.9), so the name says so. */
    numbers: "Sample deal amounts",
  },
  ru: {
    price: "Цена",
    fee: "Комиссия Kepil,\u00A01%",
    sellerGets: "Продавец получит",
    scene: {
      buyer: "Монета у покупателя.",
      held: "Монета в хранилище Kepil.",
      released: "Монета у продавца.",
      refunded: "Монета вернулась к покупателю.",
    },
    numbers: "Суммы сделки, пример",
  },
  kk: {
    price: "Баға",
    fee: "Kepil комиссиясы,\u00A01%",
    sellerGets: "Сатушы алады",
    scene: {
      buyer: "Монета сатып алушыда.",
      held: "Монета Kepil қоймасында.",
      released: "Монета сатушыда.",
      refunded: "Монета сатып алушыға қайтты.",
    },
    numbers: "Мәміле сомалары, үлгі",
  },
});
